'use strict'
function sameCard(a,b){
 if(a===b)return true
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
 const keys=Object.keys(a)
 return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&sameCard(a[k],b[k]))
}
// Keep nested checklist edits separate from the baseline and any in-flight request.
const copyCards=cards=>JSON.parse(JSON.stringify(cards))
function mergeChecklistTicks(before,here,there){
 if(!before?.checklists?.length||!here||!there)return
 const lists=before.checklists
 const sameShape=other=>other?.length===lists.length&&lists.every((list,i)=>
  list.title===other[i].title&&list.items.length===other[i].items.length&&
  list.items.every((item,j)=>item.text===other[i].items[j].text))
 if(!sameShape(here.checklists)||!sameShape(there.checklists))return
 // Merge independent ticks only if neither side changed checklist structure.
 const {checklists:_,...base}=before,{checklists:mine,...local}=here,{checklists:host,...remote}=there
 if(!sameCard(base,local)&&!sameCard(base,remote)&&!sameCard(local,remote))return
 const card=sameCard(base,local)?remote:local
 return {...card,checklists:lists.map((list,i)=>({title:list.title,items:list.items.map((item,j)=>({
  text:item.text,done:item.done===mine[i].items[j].done?host[i].items[j].done:mine[i].items[j].done
 }))}))}
}
function mergeCards(original,local,remote,choices={}){
 const [base,mine,host]=[original,local,remote].map(list=>new Map(list.map(card=>[card.id,card])))
 const cards=[],conflicts=[]
 for(const id of new Set([...mine.keys(),...host.keys(),...base.keys()])){
  const before=base.get(id),here=mine.get(id),there=host.get(id)
  if(sameCard(here,there)||sameCard(there,before)){
   if(here)cards.push(here)
  }else if(sameCard(here,before)){
   if(there)cards.push(there)
  }else if(choices[id]==='here'){
   if(here)cards.push(here)
  }else if(choices[id]==='host'){
   if(there)cards.push(there)
  }else{
   const merged=mergeChecklistTicks(before,here,there)
   if(merged)cards.push(merged)
   else{
    conflicts.push({id,here,there,before})
    if(here)cards.push(here)
   }
  }
 }
 // A concurrent deletion or reparenting must never strand a subcard.
 const roots=new Set(cards.filter(t=>!t.parentId).map(t=>t.id))
 return {cards:cards.map(t=>{
  if(!t.parentId||roots.has(t.parentId))return t
  const copy={...t};delete copy.parentId;return copy
 }),conflicts}
}
function validHttps(link,provider=false){
 try{
  const u=new URL(link)
  return /^https:\/\/[^/]/i.test(link)&&!/[\s\\]/.test(link)&&!u.username&&!u.password&&!link.split('/')[2].includes('@')&&u.port!=='0'&&(!provider||['github.com','bitbucket.org'].includes(u.host))
 }catch{return false}
}
function localDay(date=new Date()){
 return [String(date.getFullYear()).padStart(4,'0'),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
}
function nextCardId(){
 let id=Date.now()
 while(tasks.some(t=>t.id===id))id++
 return id
}
let deferredBoard=null
const pending={base:[],epoch:0,dirty:false,error:'',other:null,message:''}
function protectEdits(e){
 if(pending.dirty){e.preventDefault();e.returnValue=true}
}
function saveState(){
 if(pending.other)return action('conflict',ic('info',16)+'Review board changes','saveissue')
 if(pending.error)return action('recover',ic('info',16)+'Unsaved changes · Review','saveissue')
 if(pending.dirty)return '<span class="saving">Saving…</span>'
 return ''
}
function updateSaveState(){
 if(pending.dirty)window.addEventListener('beforeunload',protectEdits)
 else window.removeEventListener('beforeunload',protectEdits)
 const host=$('#saveState')
 if(host)host.innerHTML=saveState()
}
function save(message=''){
 pending.epoch++
 pending.dirty=true
 pending.message=message
 if(!live){
  try{
   localStorage.setItem(key,JSON.stringify(tasks))
   pending.error='';pending.dirty=false
   if(message)toast(message)
  }catch{pending.error='Could not save to browser storage. Keep this tab open. Free up space, then retry or download a copy.'}
  updateSaveState()
  return
 }
 updateSaveState()
 if(staleHost){pending.error='The host restarted. Download a copy before reloading.';updateSaveState();return}
 if(!pending.other&&!boardBusy&&!pending.error)return saveBoard()
}
async function loadBoard(initial=false,watch=false){
 if(boardBusy||pending.dirty)return 'protected'
 const epoch=pending.epoch
 const data=await api(watch?'board?version='+boardVersion:'board')
 if(watch&&(data.unchanged||busy))return 'unchanged'
 if(!Array.isArray(data.tasks)||!Number.isInteger(data.version))throw new Error('Invalid board')
 if(!initial&&panel.open){
  deferredBoard={epoch,data}
  return 'deferred'
 }
 const changed=data.version!==boardVersion
 if(!receiveBoard(epoch,data))return 'protected'
 return changed?'updated':'unchanged'
}
let checkingCards=false
async function checkCards(){
 if(checkingCards||page!=='work'||document.hidden||panel.open||busy||staleHost||pending.dirty||boardBusy)return
 checkingCards=true
 try{
  if(await loadBoard(false,true)==='updated')render()
 }catch{/* The next local check retries when the Mac is reachable again. */}
 finally{checkingCards=false}
}
function watchCards(){
 setInterval(checkCards,10000)
 document.addEventListener('visibilitychange',checkCards)
}
function applyDeferredBoard(){
 if(!deferredBoard)return false
 const {epoch,data}=deferredBoard
 deferredBoard=null
 return receiveBoard(epoch,data)
}
function receiveBoard(epoch,data){
 if(epoch!==pending.epoch||boardBusy||pending.dirty||staleHost)return false
 pending.base=data.tasks
 tasks=copyCards(data.tasks)
 boardVersion=data.version
 pending.epoch++
 return true
}
function adoptBoard(remote,merged){
 pending.base=remote.tasks
 boardVersion=remote.version
 pending.other=null
 tasks=copyCards(merged.cards)
 pending.epoch++
 render()
}
async function saveBoard(){
 if(boardBusy||pending.other||staleHost)return
 boardBusy=true
 pending.error=''
 updateSaveState()
 let retries=0
 try{
  while(pending.dirty){
   const epoch=pending.epoch
   const sent=copyCards(tasks)
   try{
    const result=await api('board',{tasks:sent,version:boardVersion})
    if(result.version!==boardVersion+1)throw new Error('Invalid version')
    boardVersion=result.version
    pending.base=sent
    if(epoch===pending.epoch)pending.dirty=false
    retries=0
   }catch(e){
    if(e.message!=='409'||++retries>2)throw e
    const remote=await api('board')
    const merged=mergeCards(pending.base,tasks,remote.tasks)
    if(merged.conflicts.length||panel.open){
     pending.other=remote
     toast('Review changes from another device before saving.')
     return
    }
    adoptBoard(remote,merged)
   }
  }
  if(pending.message)toast(pending.message)
 }catch(e){
  pending.error=staleHost?'The host restarted. Download your edits before reloading.':['400','413'].includes(e.message)?'The host rejected this board. Check your links, card fields and board size. You can edit the cards and retry.':'The host did not confirm this save. Your edits are still in this tab. Reconnect and retry or download a copy.'
 }finally{
  boardBusy=false
  updateSaveState()
 }
}
function saveRecovery(){
 return '<div class="pad"><p>'+esc(pending.error)+'</p><div class="tags">'+(staleHost?'':action('retry','Retry save','primary'))+action('backup','Download board','outline')+'</div><p>A backup contains your cards, notes and saved links. Store it privately.</p></div>'
}
function summarizeCard(t){
 if(!t)return 'Removed'
 const lists=(t.checklists||[]).map(list=>[list.title,...list.items.map(item=>(item.done?'☑ ':'☐ ')+item.text)].join(' ')).join(' · ')
 return [t.title,t.topic,t.labels?.join(', '),lists,t.archived?'Archived':'',t.listId,
  t.position!==undefined?'Position '+t.position:'',t.parentId?'Under '+(tasks.find(x=>x.id===t.parentId)?.title||t.parentId):'',taskLane(t),t.type,t.note,t.due,t.priority,t.url].filter(Boolean).join(' · ')
}
function reviewConflicts(){
 const list=mergeCards(pending.base,tasks,pending.other.tasks).conflicts
 return '<div class="pad"><p>Another device changed the board. '+(list.length?'Independent changes will merge automatically. Select the version to keep for each conflicting card.':'No conflicts. Merge to keep changes from both devices.')+'</p><form id="resolveCards">'+list.map(({id,here,there,before})=>'<fieldset><legend>'+esc((before||here||there).title)+'</legend>'+[['here','This tab',here],['host','Host',there]].map(([key,label,card])=>'<label class="compare"><input type="radio" name="'+id+'" value="'+key+'" required><span><b>'+label+'</b>'+esc(summarizeCard(card))+'</span></label>').join('')+'</fieldset>').join('')+'<div class="tags"><button class="primary" type="submit">Merge and save</button>'+action('backup','Download my copy','outline')+'</div></form></div>'
}
function resolveCards(form){
 const choices=Object.fromEntries(new FormData(form))
 const merged=mergeCards(pending.base,tasks,pending.other.tasks,choices)
 if(merged.conflicts.length){show('conflict',true);return}
 panel.close()
 adoptBoard(pending.other,merged)
 save('Board merged and saved')
}
function backup(){downloadJSON('Branchview-board-'+localDay()+'.json',{date:localDay(),tasks})}
