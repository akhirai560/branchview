const lanes=['To do','In progress','On hold','Done']
const resources=[['HackerTube','https://hackertube.org/'],['web.dev blog','https://web.dev/blog/'],['GitHub Engineering','https://github.blog/engineering/']]
let prOnly=false,cadence=0,scopes=[],read={},queue='mine',boardFilter='all',schedule,updated=Date.now(),recent=[],repoTab='tracked',aiEnabled=false,boardVersion=0,boardBusy=false
const localRead=(k,d)=>{try{return JSON.parse(localStorage.getItem(key+k))??d}catch{return d}}
function remember(k,v){try{localStorage.setItem(key+k,JSON.stringify(v));return true}catch{return false}}
function initScopes(defaults){
 // This flag describes the displayed snapshot. Each new refresh chooses its own scope.
 prOnly=live
 updated=localRead('.since',updated);remember('.since',updated)
 const saved=Object.fromEntries(Object.entries(localRead('.scopes',{})).map(([k,v])=>[k.toLowerCase(),v]))
 scopes=repos.map(([name,s],i)=>saved[repoKey(i).toLowerCase()]||defaults[i]||'quiet')
 let slots=0
 scopes=scopes.map(v=>tracking(v)&&++slots>100?'quiet':v)
 const favourites=new Set(localRead('.stars',[]).map(k=>k.toLowerCase()))
 stars=new Set(repos.map((_,i)=>repoKey(i)).filter((id,i)=>favourites.has(id.toLowerCase())&&tracking(scopes[i])))
 read=localRead('.read',{})
 cadence=Number(localRead('.interval',0))
 if(![0,10,30,60].includes(cadence))cadence=0
}
function setupSample(){
 const extra=['design-system','ui-shell','billing','gateway','auth','search','audit-log','mobile-app','charts','build-tools','user-profile','settings','onboarding','notifications','docs','data-pipeline','sdk','export-service','telemetry','data-store','cli','integrations']
 for(let i=3;i<500;i++)repos.push([extra[i-3]||'service-'+String(i+1).padStart(3,'0'),i%3===0?'bb':'gh'])
 events.find(e=>e.ref==='pr482').reason='Review requested'
 events.find(e=>e.ref==='pr217').reason='Assigned to you'
 for(let i=3;i<25;i++){
  let t=topics.length
  topics.push(extra[i-3].replaceAll('-',' '))
  briefs.push({summary:'Update '+topics[t]+' to support the next release.',why:'A single PR for this repository.'})
  add('pr',i%6,t,i,'Update '+topics[t]+' release checks',500+i,'Open',i*7)
 }
 events.sort((a,b)=>b.time-a.time)
 tasks.forEach(t=>{if(t.id===1&&!t.lane)Object.assign(t,{lane:'On hold'});if(t.id===2&&!t.lane)Object.assign(t,{lane:'In progress'})})
 if(!localRead('.readingSeed',false)&&!tasks.some(t=>t.type==='Read')){
 tasks.push({id:7,title:'Optimize Interaction to Next Paint',type:'Read',url:'https://web.dev/articles/optimize-inp',lane:'To do'})
 remember('.readingSeed',true);save()
 }
 initScopes(repos.map((_,i)=>i===1?'watch':i<3?'brief':'quiet'))
 last=new Date()
}
const tracked=()=>scopes.filter(tracking).length
const isMine=e=>!!e.reason||e.status==='Review requested'
const isOpen=e=>!['Merged','Declined','Closed','Superseded'].includes(e.status)
const actionable=()=>events.filter(e=>visible(e)&&e.kind==='pr'&&isOpen(e)&&(isMine(e)||scopes[e.r]==='watch'))
const noticeId=e=>e.ref+'|'+(isMine(e)?(e.reason||'request')+'|'+(live?e.time:e.status):'watch')
const notices=()=>events.filter(e=>visible(e)&&e.kind==='pr'&&((isMine(e)&&isOpen(e))||scopes[e.r]==='watch')&&!read[noticeId(e)]&&(isOpen(e)||(e.created||e.time)>updated))
function markRead(e){read[noticeId(e)]=Date.now();storeRead()}
function counter(){
 const n=notices().length
 $('#bell').innerHTML=ic('bell',21)+(n?'<em>'+n+'</em>':'')
 $('#bell').setAttribute('aria-label',n+' unread PR alerts')
}
function queues(){
 const groups={mine:actionable().filter(isMine),watch:actionable().filter(e=>scopes[e.r]==='watch'),all:subset().filter(e=>e.kind==='pr')}
 return `<section class="card"><div class="cardtop reviewtop"><div class="switch">${Object.entries({mine:'For me',watch:'Watching',all:'All PRs'}).map(([k,v])=>action('queue:'+k,v+' '+groups[k].length,queue===k?'selected':'')).join('')}</div>${action('repos',ic('repo',16)+'Repositories','outline compact')}</div>
 <p class="help">${queue==='mine'?'Open requests and assignments updated in this period, including quiet repos.':queue==='watch'?'Open PRs updated in this period in watched repositories, including drafts.':'PRs in watched and brief repositories for this period.'}</p>
 ${groups[queue].slice(0,limit).map(reviewRow).join('')||empty('No pull requests here.')}${groups[queue].length>limit?action('more','Show more','more'):''}</section>`
}
function reviewRow(e){
 const why=e.reason|| (scopes[e.r]==='watch'?'Watching':'')
 return action('event:'+e.ref,`${avatar(e.p)}<span class="ecopy"><b>${esc(e.title)}</b><small>${esc(repos[e.r][0])} #${esc(e.id)} · ${esc(people[e.p])} · ${esc(e.status==='Review requested'?'Open':e.status)}</small></span>${why?'<span class="reason">'+esc(why)+'</span>':''}`,'event reviewrow')
}
const tracking=v=>v==='watch'||v==='brief'
const visible=e=>scopes[e.r]!=='hidden'&&(!prOnly||e.kind==='pr')
const repoKey=i=>repos[i][1]+':'+repos[i][0]
let stars=new Set(),repoLimit=50
const starred=i=>stars.has(repoKey(i))
function changeScope(i,v,favourite=starred(i)){
 if(!tracking(scopes[i])&&tracking(v)&&tracked()>=100){
  $('[data-scope="'+i+'"]').value=scopes[i]
  $('#trackcount').textContent='At the limit. Set another repository to Quiet first.'
  $('#trackcount').scrollIntoView({block:'nearest'})
  return
 }
 scopes[i]=v
 if(favourite&&tracking(v))stars.add(repoKey(i));else stars.delete(repoKey(i))
 if(!stars.size&&source==='stars')source='all'
 const saved=saveScopes()
 $('#trackcount').textContent=saved?tracked()+' of 100 tracking slots used':'Not saved. These settings last only until you reload this page.'
 const target=document.activeElement?.dataset.do?'[data-do="star:'+i+'"]':'[data-scope="'+i+'"]'
 $('#repoRows').innerHTML=repoRows()
 const next=$(target)
 if(next){
  next.focus({preventScroll:true})
  if(favourite)next.classList.add('popped')
 }else $('#repoQuery').focus({preventScroll:true})
 if(v==='hidden')warnings=warnings.filter(w=>!w.includes(repos[i][0]))
 render()
}
function repoRows(){
 const q=repoQuery.trim().toLowerCase()
 const active=new Set(recent.length?recent:events.filter(e=>e.day===0).map(e=>e.r))
 const ids=repos.map((_,i)=>i).filter(i=>repos[i][0].toLowerCase().includes(q)&&(repoTab==='hidden'?scopes[i]==='hidden':scopes[i]!=='hidden'&&(repoTab==='all'||(repoTab==='active'?active.has(i):repoTab==='stars'?starred(i):tracking(scopes[i])))))
 return ids.slice(0,repoLimit).map(i=>{
  const name=esc(repos[i][0])
  const star=scopes[i]==='hidden'?ic('hidden',17):'<button class="iconbtn favourite" data-do="star:'+i+'" aria-pressed="'+starred(i)+'" title="Favourite '+name+'" aria-label="Favourite '+name+'">'+ic('star',18)+'</button>'
  const options=[['watch','Watch PRs'],['brief','Brief only'],['quiet','Quiet'],['hidden','Hidden']].map(([k,v])=>'<option value="'+k+'" '+(k===scopes[i]?'selected':'')+'>'+v+'</option>').join('')
  return '<div class="repoline">'+star+ic(repos[i][1])+'<b>'+name+'</b><select data-scope="'+i+'" aria-label="Tracking for '+name+'">'+options+'</select></div>'
 }).join('')+(ids.length>repoLimit?action('repoMore','Show more · '+repoLimit+' of '+ids.length,'more'):'')||empty('No matching repositories.')
}
function repoSettings(){
 return `<div class="pad"><b id="trackcount" role="status">${tracked()} of 100 tracking slots used</b>
 <p>Star a repo to pin it and include it in Favourites. Starring a quiet repo switches it to Brief only.</p>
 <details class="scopehelp"><summary>What do these settings mean?</summary><p>Watch PRs adds alerts. Brief only shows activity silently. Quiet keeps direct requests when available. Hidden removes everything, even assignments, except saved cards.</p></details>
 <div class="switch repotabs">${['all','tracked','stars','active','hidden'].map((k,i)=>action('repoTab:'+k,['All','Tracked','Stars',recent.length?'Recent 25':'Active','Hidden'][i],repoTab===k?'selected':'')).join('')}</div>
 <input type="search" id="repoQuery" value="${esc(repoQuery)}" placeholder="Search this view" aria-label="Search repositories">
 <p>${repoTab==='hidden'?'Choose Quiet, Brief only or Watch PRs to restore a repo.':live?'Refresh to load changes. Active uses today’s fetched activity.':'Demo · 25 active today across 500 repositories.'}</p><div id="repoRows">${repoRows()}</div><div class="tags">${action('addRepos',ic('plus',16)+(live?'Add repositories':'Create local config'),'outline compact')}</div></div>`
}
function briefFor(i){
 if(!masked.has(+i))return briefs[i]
 return {summary:(byTopic.get(+i)||[]).filter(e=>e.kind==='pr').slice(0,3).map(e=>e.title).join(' · ')||'See visible activity below.',why:'Only visible changes are shown.'}
}
function safeLink(url,title,cls='outline compact'){
 try{const u=new URL(url);if(u.protocol==='https:'&&!u.username&&!u.password)return '<a class="'+cls+'" target="_blank" rel="noreferrer" href="'+esc(u.href)+'">'+esc(title)+'</a>'}catch{}
 return ''
}
const laneName=name=>name==='Needs me'?'On hold':name
const taskLane=t=>t.done?'Done':t.lane==='Needs me'?'On hold':lanes.includes(t.lane)&&t.lane!=='Done'?t.lane:'To do'
let dueFilter='all'
function dueDisplay(t){
 if(!t.due||t.done)return ''
 const late=t.due<localDay(),today=t.due===localDay()
 const date=new Date(t.due+'T00:00:00')
 const caption=late?'Overdue · '+date.toLocaleDateString([],{day:'numeric',month:'short'}):today?'Due today':date.toLocaleDateString([],{day:'numeric',month:'short'})
 return '<span class="due '+(late?'past':today?'soon':'')+'">'+ic('calendar',13)+esc(caption)+'</span>'
}
function cardLink(url,label='Open reference'){
 if(!validHttps(url))return ''
 const u=new URL(url)
 const title=esc(label+' · '+u.hostname)
 return `<a class="ticketLink" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer" aria-label="${title}" title="${title}">${ic('link',17)}</a>`
}
function cardSource(t){
 if(!t.sourceRepo||!validHttps(t.sourceUrl,true))return ''
 const repo=repos.findIndex((_,i)=>repoKey(i).toLowerCase()===t.sourceRepo.toLowerCase())
 if(repo<0||scopes[repo]==='hidden')return ''
 return cardLink(t.sourceUrl,'View on '+sources[repos[repo][1]])
}
function removeTask(id){
 tasks=tasks.filter(t=>t.id!==id)
 for(const t of tasks)if(t.parentId===id)delete t.parentId
}
function taskCard(t){
 const e=t.ref?events.find(v=>visible(v)&&v.ref===t.ref):null
 return `<article class="ticket" draggable="true" data-task="${t.id}">
 <div class="ticketHeading">
 ${action('edit:'+t.id,'<b>'+esc(t.title.replace(/^\p{Ll}/u,c=>c.toLocaleUpperCase()))+'</b>'+(e?'<small>'+esc(repos[e.r][0])+' #'+esc(e.id)+'</small>':'')+(t.note?'<span>'+esc(t.note)+'</span>':'')+dueDisplay(t),'ticketbody')}
 <div class="ticketActions">${priorityPicker(t)}${cardLink(t.url)}${t.sourceUrl!==t.url?cardSource(t):''}</div></div>
 ${checklistView(t)}
 </article>`
}
const dueNow=t=>!t.done&&t.due&&t.due<=localDay()
const priorities=['P1','P2','P3','P4','P5']
const priorityOf=t=>({High:'P1',Normal:'P3',Low:'P5'})[t?.priority]||t?.priority||'P3'
const rank=t=>priorities.indexOf(priorityOf(t))
function priorityPicker(t,editor=false){
 const current=priorityOf(t)
 const attrs=editor?'id="cardPriority"':'data-priority="'+t.id+'" aria-label="Priority for '+esc(t.title)+'"'
 return `<select ${attrs} class="priorityPicker" data-level="${current}">${priorities.map((p,i)=>`<option value="${p}" ${current===p?'selected':''}>${p}${editor?[' · Highest',' · High',' · Normal',' · Low',' · Lowest'][i]:''}</option>`).join('')}</select>`
}
function standupText(){
 const today=localDay()
 const active=insightsEnabled()&&insightPrefs('standup').mode!=='mine'?[]:tasks.filter(t=>!t.archived)
 const sections=[
  ['Completed today',active.filter(t=>t.done&&t.completedAt&&localDay(new Date(t.completedAt))===today)],
  ['In progress',active.filter(t=>taskLane(t)==='In progress')],
  ['On hold',active.filter(t=>taskLane(t)==='On hold')],
  ['Up next',active.filter(t=>taskLane(t)==='To do'&&t.type!=='Read').sort((a,b)=>rank(a)-rank(b)||(a.due||'z').localeCompare(b.due||'z')).slice(0,3)]
 ]
 if(insightsEnabled())sections.push(['Repository activity',insightRows('standup').map(e=>({title:e.title+' · '+(insightPrefs('standup').mode==='mine'&&e.reason||e.status||e.kind)}))])
 const summary=sections.filter(([,items])=>items.length).map(([name,items])=>name+'\n'+items.map(t=>'• '+t.title).join('\n')).join('\n\n')
 return 'Standup · '+new Date().toLocaleDateString([],{day:'numeric',month:'long'})+'\n\n'+summary
}
function standup(){
 return '<div class="pad">'+standupTools()+'<p>Edit before sharing. Private notes and links are excluded.</p><label>Daily update<textarea id="standupDraft" rows="14">'+esc(standupText())+'</textarea></label>'+action('copy:standupDraft',ic('copy',16)+'Copy update','primary')+'<p>Copying sends nothing to a teammate or AI provider.</p></div>'
}
function focusDueFilter(){
 const target=$('.duefilter')||$('#boardQuery')
 target?.focus()
}
const compareCards=(a,b)=>(autoPriority?rank(a)-rank(b):0)||(a.position??Infinity)-(b.position??Infinity)||rank(a)-rank(b)||(a.due||'z').localeCompare(b.due||'z')
function resetBoardFilters(){
 boardQuery='';dueFilter='all'
}
function board(){
 const columns=boardLists()
 const pool=tasks.filter(t=>{
  if(showArchive)return !!t.archived&&boardMatches(t)
  if(t.archived||!boardMatches(t))return false
  return boardFilter==='all'||t.type==='Read'
 })
 const due=pool.filter(dueNow)
 const filtered=(dueFilter==='today'?due:pool).sort(compareCards)
 const done=filtered.filter(t=>t.done).length
 const filteredView=!!(boardQuery.trim()||dueFilter==='today')
 const noResults=filteredView&&!filtered.length
 const archive=showArchive&& !noResults
 const summary=filtered.length&&!showArchive?`<span class="completion" role="status">${dueFilter==='today'?filtered.length+' outstanding':'<progress aria-label="Completed cards" max="'+filtered.length+'" value="'+done+'"></progress>'+done+' of '+filtered.length+' done'}</span>`:''
 const content=boardFilter==='read'?'<section class="card inset">'+learning()+'</section>':''
 const reset=filteredView?action('resetBoard','Clear filters','textlink'):''
 const bar=`<div class="boardbar">${boardControls()}
 ${!showArchive&&(due.length||dueFilter==='today')?action('due:'+(dueFilter==='today'?'all':'today'),ic('calendar',15)+'Due by today'+(dueFilter==='today'?'':' · '+due.length),'outline compact duefilter'+(dueFilter==='today'?' current':''),'Due by today'):''}
 ${noResults?'':reset}${summary}</div>`
 if(noResults)return bar+content+'<div class="boardEmpty" role="status"><b>No cards match these filters.</b>'+reset+'</div>'
 if(archive)return bar+'<section class="archivedCards"><h3>Archived cards</h3>'+ (filtered.map(t=>'<div class="arrangeRow"><b>'+esc(t.title)+'</b>'+action('archiveCard:'+t.id,'Restore','outline compact')+'</div>').join('')||empty('No archived cards.'))+'</section>'
 if(boardFilter!=='all'&&!filtered.length)return bar+content+empty('Save a link to add your first reading card.')
 return bar+content+'<div class="board'+(columns.length>4?' manyLists':'')+'">'+activeColumns().map(({title:lane,i})=>{
 const a=filtered.filter(t=>columnOf(t)===lane)
 const color=['#8656d9','#2876db','#da801d','#11936d'][lanes.indexOf(lane)]||badgeColor(lane)
 return `<section class="lane" data-lane="${i}" style="--c:${color}"><h2>${esc(lane)}<small>${a.length}</small>${action('new:'+i,ic('plus'),'small','Add to '+lane)}</h2>${a.map(taskCard).join('')}
 ${action('new:'+i,ic('plus',15)+'Add a card','laneAdd','Add a card to '+lane)}</section>`
 }).join('')+'</div>'
}
function learning(){return '<div class="pad"><div class="tags">'+resources.map(([t,u])=>safeLink(u,t)).join('')+'</div><p>Browse new posts and videos. Save a link as a reading card.</p>'+action('new:0:read',ic('plus',16)+'Save a link','textlink')+'</div>'}
function editor(t,lane,reading){
 return `<form class="pad" id="taskform" data-id="${t?.id||''}" data-lane="${esc(boardLists()[lane]||'To do')}" data-type="${reading?'Read':'Task'}"><label>Title<input required maxlength="2048" id="name" value="${esc(t?.title)}" placeholder="What needs doing?"></label>
 ${t?`<label>List<select id="cardList">${listOptions(columnOf(t),boardLists())}</select></label>`:''}
 ${cardExtras(t)}
 <label>Article, PR or reference URL<input type="url" pattern="https://.+" maxlength="4096" id="url"  value="${esc(t?.url)}" placeholder="https://"></label>
 ${t?`<div class="cardOps">${action('duplicate:'+t.id,'Duplicate','textlink')}${action('archiveCard:'+t.id,t.archived?'Restore':'Archive','textlink')}</div>`:''}
 <div class="cardSave"><div role="alert" id="cardError"></div><div class="tags"><button type="submit" class="primary">Save card</button>${t?'<button type="button" data-do="delete:'+t.id+'" class="outline">Remove</button>':''}</div></div></form>`
}
let boardQuery='',showArchive=false
const columnOf=t=>t.done?'Done':laneName(t.listId)||taskLane(t)
function boardLists(){
 const saved=localRead('.lists',[])
 return [...new Set([...(Array.isArray(saved)?saved:[]),...lanes,...tasks.map(t=>t.listId)].map(laneName).filter(x=>typeof x==='string'&&x.trim()&&x.length<=64))]
}
function activeColumns(){
 return boardLists().map((title,i)=>({title,i}))
}
function boardMatches(t){
 return (!boardQuery||cardText(t).includes(boardQuery.trim().toLowerCase()))
}
function cardText(t){
 return [t.title,t.note,priorityOf(t),...(t.checklists||[]).flatMap(g=>[g.title,...g.items.map(p=>p.text)])].join(' ').toLowerCase()
}
function listOptions(selected,columns){
 return columns.map((v,i)=>`<option value="${i}" ${v===selected?'selected':''}>${esc(v)}</option>`).join('')
}
function setColumn(t,title){
 if(lanes.includes(title)){t.lane=title;delete t.listId}
 else{t.lane='In progress';t.listId=title}
 t.done=t.lane==='Done'
 t.completedAt=t.done?t.completedAt||Date.now():0
}
function badgeColor(text){
 const palette=['--accent','--blue','--purple','--success','--amber','--danger']
 return 'var('+palette[Array.from(text).reduce((n,c)=>n+c.codePointAt(0),0)%palette.length]+')'
}
const pointDrafts=new Map()
function inlineField(key){
 const adding=key.endsWith(':new')
 return `<div class="pointInline"><input type="text" data-inline="${key}" aria-label="${adding?'New checklist item':'Edit checklist item'}" maxlength="500" placeholder="Type an item" value="${esc(pointDrafts.get(key).text)}">
 ${action('pointSave:'+key,adding?'Add':'Save','pointSave')}${action('pointCancel:'+key,ic('x',14),'small','Cancel')}</div>`
}
function inlineRow(key,item){
 if(pointDrafts.has(key))return inlineField(key)
 return `<div class="pointLine"><input type="checkbox" data-point="${key}" aria-label="Complete ${esc(item.text)}" ${item.done?'checked':''}>
 ${action('pointEdit:'+key,esc(item.text),'pointText','Edit '+item.text)}
 ${action('pointRemove:'+key,ic('x',14),'small pointRemove','Remove '+item.text)}</div>`
}
function inlineAction(op,key){
 const [id,i,index]=key.split(':'),adding=index==='new'
 const t=tasks.find(x=>x.id===+id)
 if(!t)return
 const list=t.checklists?.[+i],item=list?.items[+index]
 const focus=()=>{const el=$('[data-inline="'+key+'"]');el?.focus();el?.select?.()}
 if(op==='pointCancel'){
  pointDrafts.delete(key)
 }else if(op==='pointEdit'||op==='pointAdd'){
  if(!adding&&!item)return
  if(!pointDrafts.has(key))pointDrafts.set(key,{text:item?.text||'',original:item?.text})
  render();focus();return
 }else if(op==='pointRemove'){
  if(!item||!confirm('Remove “'+item.text+'” from this checklist?'))return
  list.items.splice(+index,1)
  for(let j=+index;j<=list.items.length;j++){
   const k=id+':'+i+':'+j,next=id+':'+i+':'+(j+1)
   pointDrafts.delete(k)
   if(pointDrafts.has(next))pointDrafts.set(k,pointDrafts.get(next))
  }
  save('Item removed')
 }else{
  const draft=pointDrafts.get(key)
  if(!draft)return
  const text=draft.text.trim()
  if(!text||text.length>500){toast('Enter 1 to 500 characters');focus();return}
  if(adding){
   if(list?.items.length>=200||(t.checklists||[]).reduce((n,g)=>n+g.items.length,0)>=500){
    toast('Limit reached. Use up to 200 items per checklist and 500 per card.');return
   }
   if(!list){
    if(+i!==0||t.checklists?.length)return
    t.checklists=[{title:'Checklist',items:[]}]
   }
   t.checklists[+i].items.push({text,done:false})
  }else{
   if(!item||item.text!==draft.original){toast('This item changed. Cancel and edit the latest version.');return}
   item.text=text
  }
  pointDrafts.delete(key)
  save()
 }
 render()
 const target=adding||op==='pointRemove'?'pointAdd:'+id+':'+i:'pointEdit:'+key
 $('[data-do="'+target+'"]')?.focus({preventScroll:true})
}
document.addEventListener('input',e=>{
 const draft=pointDrafts.get(e.target.dataset.inline)
 if(draft)draft.text=e.target.value
})
document.addEventListener('keydown',e=>{
 const key=e.target.dataset?.inline
 if(!key||e.isComposing||!['Enter','Escape'].includes(e.key))return
 e.preventDefault();e.stopImmediatePropagation()
 inlineAction(e.key==='Enter'?'pointSave':'pointCancel',key)
})
const hiddenPoints=new Set()
function checklistView(t){
 if(!t.checklists?.length)return pointDrafts.has(t.id+':0:new')?inlineField(t.id+':0:new'):action('pointAdd:'+t.id+':0',ic('plus',13)+'Add item','pointMore')
 return t.checklists.map((list,i)=>{
  const done=list.items.filter(item=>item.done).length
  const hide=hiddenPoints.has(t.id+':'+i)
  return `<section class="points"><div class="pointTitle"><b>${esc(list.title)}</b><small>${done} / ${list.items.length}</small></div>
  <progress max="${list.items.length||1}" value="${done}" aria-label="${esc(list.title)} progress"></progress>
  ${list.items.map((item,j)=>hide&&item.done?'':inlineRow(t.id+':'+i+':'+j,item)).join('')}
  ${pointDrafts.has(t.id+':'+i+':new')?inlineField(t.id+':'+i+':new'):''}
  <div class="pointActions">${action('pointAdd:'+t.id+':'+i,ic('plus',13)+'Add item','pointMore')}${done?action('pointHide:'+t.id+':'+i,hide?'Show all':'Hide done','pointMore'):''}</div></section>`
 }).join('')
}
function checkPoint(key){
 const [id,i,j]=key.split(':').map(Number)
 const t=tasks.find(x=>x.id===id),item=t?.checklists?.[i]?.items[j]
 if(!item)return
 item.done=!item.done
 save();render()
 $('[data-point="'+key+'"]')?.focus({preventScroll:true})
}
function pointRow(item){
 return `<div class="pointRow">
 <input type="checkbox" aria-label="Completed" ${item.done?'checked':''}>
 <input type="text" maxlength="500" aria-label="Checklist item" value="${esc(item.text)}" placeholder="Enter a point">
 ${action('points:up','↑','small','Move item up')}${action('points:down','↓','small','Move item down')}${action('points:delete',ic('x',14),'small','Remove item')}</div>`
}
function groupEditor(group={title:'Checklist',items:[]}){
 return `<section class="pointGroup">
 <div class="pointName"><input aria-label="Checklist name" maxlength="120" value="${esc(group.title)}" placeholder="Checklist name">
 ${action('points:remove',ic('x',16),'small','Remove checklist')}</div>
 <div class="pointRows">${group.items.map(pointRow).join('')}</div>
 <textarea aria-label="Add checklist items" maxlength="100200" rows="2" placeholder="Add an item or paste several, one per line"></textarea>
 ${action('points:append',ic('plus',14)+'Add items','textlink')}</section>`
}
function cardExtras(t){
 return `<div class="pointHeader"><b>Checklists</b>${action('points:new',ic('plus',14)+'Add checklist','textlink')}</div>
 <div id="pointGroups">${(t?.checklists?.length?t.checklists:[{title:'Checklist',items:[]}]).map(groupEditor).join('')}</div>
 <label>Priority${priorityPicker(t,true)}</label>
`
}
function pointLines(input){
 return input.value.split(/\r?\n/).map(text=>text.trim()).filter(Boolean).map(text=>({text,done:false}))
}
function pointError(text){
 const box=$('#cardError')
 if(box)box.textContent=text
 return null
}
function readExtras(){
 const checklists=[]
 let count=0
 for(const group of $$('#pointGroups .pointGroup')){
  const title=group.querySelector('.pointName input').value.trim()
  const items=Array.from(group.querySelectorAll('.pointRow'),row=>({text:row.querySelector('[type=text]').value.trim(),done:row.querySelector('[type=checkbox]').checked})).filter(x=>x.text)
  items.push(...pointLines(group.querySelector('textarea')))
  if(!items.length&&(!title||title==='Checklist'))continue
  if(!title)return pointError('Name each checklist that contains items.')
  count+=items.length
  if(items.length>200||count>500||items.some(x=>x.text.length>500))return pointError('Use up to 200 items per checklist, 500 per card and 500 characters per item.')
  checklists.push({title,items})
 }
 const priority=$('#cardPriority')?.value
 return {...(priorities.includes(priority)?{priority}:{}),checklists}
}
function editPoints(op,btn){
 const group=btn.closest('.pointGroup'),row=btn.closest('.pointRow')
 $('#taskform').dataset.modified='1'
 $('#cardError').textContent=''
 if(op==='new'){
  if($$('#pointGroups .pointGroup').length>=20)return pointError('Use up to 20 checklists per card.')
  $('#pointGroups').insertAdjacentHTML('beforeend',groupEditor({title:'',items:[]}))
  $('#pointGroups .pointGroup:last-child .pointName input').focus()
 }
 if(op==='remove'&&(!group.querySelector('.pointRow')&&!group.querySelector('textarea').value||confirm('Remove this checklist and its items from this draft?')))group.remove()
 if(op==='append'){
  const input=group.querySelector('textarea'),lines=pointLines(input)
  if(lines.some(x=>x.text.length>500)||lines.length+group.querySelectorAll('.pointRow').length>200)return pointError('Use up to 200 items of 500 characters each.')
  group.querySelector('.pointRows').insertAdjacentHTML('beforeend',lines.map(pointRow).join(''))
  input.value='';input.focus()
 }
 if(op==='up'&&row.previousElementSibling)row.previousElementSibling.before(row)
 if(op==='down'&&row.nextElementSibling)row.nextElementSibling.after(row)
 if(op==='delete')row.remove()
}
function boardControls(){
 return `<div class="boardTools">
 <input id="boardQuery" type="search" aria-label="Search cards" value="${esc(boardQuery)}" placeholder="Search cards and items">
 <button type="button" class="outline compact prioritySort" data-do="autoPriority" aria-pressed="${autoPriority}" title="Keep every list sorted from P1 to P5">${autoPriority?'✓ ':''}Auto-sort by priority</button>
 ${action('listSettings',ic('sliders',15)+'Lists','outline compact')}
 ${action('archiveView',showArchive?'Back to board':'Archive'+(tasks.some(t=>t.archived)?' · '+tasks.filter(t=>t.archived).length:''),'outline compact')}
 </div>`
}
function listsPanel(){
 return `<div class="pad"><form id="newList"><label>New list<input id="newListName" required maxlength="64" placeholder="e.g. Ready for review"></label>
 <button class="primary" type="submit">Add list</button></form><p>Order and empty lists are saved in this browser. Cards keep their list across devices.</p>
 ${activeColumns().map(({title,i})=>`<div class="arrangeRow"><b>${esc(title)}</b>
 ${i?action('arrange:left:'+i,'←','small','Move list left'):''}${i<boardLists().length-1?action('arrange:right:'+i,'→','small','Move list right'):''}
 ${lanes.includes(title)?'':action('arrange:rename:'+i,'Rename','textlink')+action('arrange:delete:'+i,ic('x',15),'small','Remove list')}</div>`).join('')}
 <p role="alert" id="listError"></p>${action('close','Done','outline')}</div>`
}
function arrangeList(op,i){
 const names=boardLists(),old=names[i]
 const fail=text=>{$('#listError').textContent=text}
 if(op==='new'||op==='rename'){
  if(op==='new'&&names.length>=24)return fail('A board supports up to 24 lists.')
  const title=(op==='new'?$('#newListName').value:prompt('Rename list',old))?.trim()
  if(!title||title.length>64||names.includes(laneName(title)))return fail('Choose a unique list name up to 64 characters.')
  if(op==='new')names.splice(names.indexOf('Done'),0,title)
  else{
   names[i]=title
   for(const t of tasks)if(t.listId===old)t.listId=title
   save()
  }
 }else if(op==='delete'){
  const cards=tasks.filter(t=>t.listId===old)
  if(cards.length&&!confirm('Move '+cards.length+' cards to To do and remove this list?'))return
  cards.forEach(t=>setColumn(t,'To do'))
  names.splice(i,1)
  if(cards.length)save()
 }else{
  const dest=op==='left'?i-1:i+1
  if(dest<0||dest>=names.length)return
  names.splice(dest,0,...names.splice(i,1))
 }
 if(!remember('.lists',names))return fail('Browser storage is full. List preferences could not be saved.')
 render();show('listSettings',true)
}
function cardOperation(op,id){
 const t=tasks.find(t=>t.id===id)
 if(!t)return
 if(panel.open&&$('#taskform')?.dataset?.modified&&!confirm('This action uses the last saved card. Discard unsaved edits?'))return
 if(op==='duplicate'){
  if(tasks.length+1>2500)return pointError('This board can hold 2,500 cards.')
  const copy=JSON.parse(JSON.stringify(t))
  copy.id=nextCardId()
  copy.title=('Copy of '+copy.title).slice(0,2048)
  delete copy.parentId
  delete copy.position
  delete copy.archived
  tasks.unshift(copy)
  showArchive=false
 }else{
  t.archived=!t.archived

 }
 panel.close()
 boardQuery='';dueFilter='all'
 save(op==='duplicate'?'Card duplicated':t.archived?'Card archived':'Card restored')
 render()
}
function handleBoardAction(op,a,b,btn){
 switch(op){
 case 'autoPriority':
  autoPriority=!autoPriority
  if(!remember('.autoPriority',autoPriority))toast('Sorting applies to this tab only')
  render();break
 case 'resetBoard':resetBoardFilters();render();$('#boardQuery')?.focus();break
 case 'points':editPoints(a,btn);break
 case 'pointHide':{
  const k=a+':'+b
  if(hiddenPoints.has(k))hiddenPoints.delete(k)
  else hiddenPoints.add(k)
  render();break
 }
 case 'pointAdd':inlineAction(op,a+':'+b+':new');break
 case 'pointEdit':case 'pointRemove':case 'pointSave':case 'pointCancel':
  inlineAction(op,btn.dataset.do.slice(op.length+1));break
 case 'listSettings':show('listSettings');break
 case 'arrange':arrangeList(a,+b);break
 case 'archiveView':showArchive=!showArchive;boardFilter='all';dueFilter='all';boardQuery='';render();break
 case 'duplicate':case 'archiveCard':cardOperation(op,+a);break
 default:return false
 }
 return true
}
function reposition(t,ids,before,after){
 const peers=ids.filter(x=>x!==t.id)
 let at=peers.indexOf(before)
 if(at<0)at=peers.length
 else if(after)at++
 peers.splice(at,0,t.id)
 const cards=new Map(tasks.map(x=>[x.id,x]))
 peers.forEach((id,i)=>{if(cards.has(id))cards.get(id).position=i})
}
function move(id,i,before=null,after=false){
 const t=tasks.find(t=>t.id==id),title=boardLists()[i]
 if(!t||!title||before===t.id)return
 const same=columnOf(t)===title
 if(same&&before==null&&!draggedCard)return
 const ids=tasks.filter(x=>columnOf(x)===title&&!x.archived)
  .sort(compareCards).map(x=>x.id)
 if(!same)setColumn(t,title)
 reposition(t,ids,before,after)
 save();render()
 if(dueFilter==='today'&&t.done){focusDueFilter();return}
 $('[data-task="'+id+'"]')?.classList.add('arrived')
}
let draggedCard=0
document.addEventListener('dragstart',e=>{
 const el=e.target.closest('[data-task]')
 if(!el||e.target.closest('input,select'))return
 draggedCard=+el.dataset.task
 e.dataTransfer.setData('text/plain',el.dataset.task)
 e.dataTransfer.effectAllowed='move'
})
function clearDrop(){
 $$('.over,.insertBefore,.insertAfter').forEach(el=>el.classList.remove('over','insertBefore','insertAfter'))
}
document.addEventListener('dragover',e=>{
 if(!draggedCard)return
 const lane=e.target.closest('.lane'),card=e.target.closest('[data-task]')
 clearDrop()
 if(!lane)return
 e.preventDefault();lane.classList.add('over')
 if(card&&+card.dataset.task!==draggedCard){
  const box=card.getBoundingClientRect()
  card.classList.add(e.clientY>box.top+box.height/2?'insertAfter':'insertBefore')
 }
})
document.addEventListener('dragend',()=>{draggedCard=0;clearDrop()})
document.addEventListener('drop',e=>{
 const lane=e.target.closest('.lane'),card=e.target.closest('[data-task]')
 if(!lane||!draggedCard)return
 e.preventDefault()
 move(draggedCard,+lane.dataset.lane,card?+card.dataset.task:null,card?.classList.contains('insertAfter'))
 draggedCard=0;clearDrop()
})
document.addEventListener('input',e=>{
 if(e.target.id!=='boardQuery')return
 boardQuery=e.target.value
 render()
})

document.addEventListener('change',e=>{
 const el=e.target
 if(el.dataset.priority){
  const t=tasks.find(x=>x.id===+el.dataset.priority)
  if(t&&priorities.includes(el.value)){t.priority=el.value;save();render();$('[data-priority="'+t.id+'"]')?.focus({preventScroll:true})}
  return
 }
 if(el.dataset.point){checkPoint(el.dataset.point);return}
 if(el.dataset.scope)changeScope(+el.dataset.scope,el.value)
 if(el.id==='upload')loadPhoto(el)
})
function scheduleNext(){
 clearTimeout(schedule)
 if(cadence&&!staleHost)schedule=setTimeout(()=>{if(document.hidden||panel.open||busy){scheduleNext();return}refresh()},cadence*60000)
}
function panelContent(type,a){
 if(type==='insight')return [a==='map'?'Smart map':'Daily briefing','<div class="pad">'+insightPanel(a)+'</div>']
 if(type==='setup'&&a==='claude')return [details.claude?.ready?'Manage Claude':'Connect Claude',claudePanel()]
 if(type==='ask')return ['Ask AI',askPanel()]
 if(type==='listSettings')return ['Manage lists',listsPanel()]
 if(type==='portability')return ['Browser preferences',portabilityPanel()]
 if(type==='setup'&&a==='updates')return ['Updates and backups',updatesPanel()]
 if(type==='pickPRs')return ['Select pull requests',choosePRs()]
 if(type==='reviewAI')return ['Review input',reviewAI()]
 if(type==='apiPreview')return ['Inspect API request',apiPreview()]
 if(type==='aiResult')return ['Preview grouping',suggested()]
 if(type==='nameGroup')return ['Group manually',nameGroup()]
 if(type==='conflict')return ['Review changes',reviewConflicts()]
 if(type==='recover')return ['Unsaved changes',saveRecovery()]
 if(type==='setup')return [({gh:'GitHub setup',bb:'Bitbucket setup',ai:'AI settings',phone:'Phone access'})[a],a==='ai'?aiSettings():instructions(a)]
 if(type==='addRepos')return [live?'Add repositories':'Create local config',addReposPanel()]
 if(type==='report')return ['Refresh notices','<div class="pad">'+warnings.map(w=>'<p>'+esc(w)+'</p>').join('')+action('go:connections','Open connections','outline')+'</div>']
 if(type==='changes')return ['Since last refresh',drawerRows((lastDiff||[]).filter(e=>byTopic.get(e.t)?.includes(e)),row,'No new activity for these filters.')]
 if(type==='teamUpdate')return ['Team update',teamUpdate()]
 if(type==='standup')return ['Standup summary',standup()]
 if(type==='studio')return [avatarAI?'Create with AI':'Create avatar',avatarStudio(+a)]
 if(type==='avatar')return ['Edit avatar',photoEditor(+a)]
 if(type==='ai')return ['AI brief',aiPanel()]
 if(type==='repos')return ['Repositories',repoSettings()]
 if(type==='learn')return ['Keep learning',learning()]
 if(type==='notifications'&&live&&!last)return ['PR alerts','<div class="pad"><p>Activity has not loaded yet.</p>'+action('go:pr','Load reviews','primary')+'</div>']
 if(type==='notifications')return ['PR alerts','<div class="pad"><p>New PRs in watched repositories and requests for you.</p>'+action('clear','Mark all read','outline compact')+'</div>'+drawerRows(notices(),reviewRow,'All caught up.')]
 if(type==='demo'){
  const buttons=[0,10,30,60].map(n=>action('cadence:'+n,(cadence===n?ic('check'):'')+(n?'Every '+n+' minutes':'Manual only'),'more')).join('')
  const scope=live?`<h3>PR-only by default</h3><p>Regular and scheduled refreshes check pull requests only. About ${label(tracked(),'first-page request')}.</p>
   <div class="tags">${action('refresh','Refresh PRs','primary')}${forcePRs?'':action('refresh:full','Full refresh','outline')}</div>
   <p>${forcePRs?'This host allows PR-only refreshes.':'Full refresh includes commits, pushes and builds once. About '+label(usage(false),'first-page request')+'. The next refresh returns to PRs only.'}</p>`:
   action('refresh','Refresh sample activity','primary')
  return ['Refresh settings','<div class="pad">'+scope+'<h3>Schedule</h3>'+buttons+'<p>Scheduled refresh runs while the tab is visible and no panel is open.</p></div>']
 }
}
