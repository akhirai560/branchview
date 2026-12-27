'use strict'
const browserBackup=(()=>{
 const format='branchview.browser',maxBytes=12*1024*1024
 const fields=['.appearance','.folded','.prOnly','.interval','.since','.read','.scopes','.stars','.grouping','.lists']
 const mode=()=>live?'local':'demo'
 const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
 const allowed=k=>fields.includes(k)||k.startsWith('.portrait.')||!live&&(k===''||k==='.readingSeed')
 const exact=(v,keys)=>record(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
 const text=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)
 const timestamp=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000
 const repo=v=>text(v,512)&&(live?/^(gh|bb):[\w-][\w.-]*\/(?!\.{1,2}$)[\w.-]+$/:/^(gh|bb):[\w.-]+$/).test(v)
 const pr=v=>text(v,1024)&&(live?/^(gh|bb)-[\w.-]+\/[\w.-]+-pr-\d+$/:/^pr\d+$/).test(v)
 const ensure=(ok,message='Invalid backup contents. Choose an unmodified Branchview browser backup.')=>{if(!ok)throw new Error(message)}
 function validatePhoto(v){
  if(v==='initials'||Number.isInteger(v)&&v>=0&&v<12)return
  if(typeof v==='string'){
   ensure(v.length<200000&&/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(v))
   const data=atob(v.slice(23))
   ensure(data.endsWith('\xff\xd9'))
   for(let at=2;at<data.length-9;){
    ensure(data.charCodeAt(at)===255)
    const marker=data.charCodeAt(at+1),size=data.charCodeAt(at+2)*256+data.charCodeAt(at+3)
    ensure(size>=2&&at+2+size<=data.length)
    if([192,193,194].includes(marker)){
     ensure(size>=8&&data.slice(at+5,at+9)==='\x00\xb4\x00\xb4')
     return
    }
    at+=size+2
   }
   ensure(false)
  }
  ensure(exact(v,['style','glasses','skin','hair','shirt','background'])&&validDesign(v))
 }
 function validateChecklists(lists){
  ensure(Array.isArray(lists)&&lists.length<=20)
  let total=0
  for(const group of lists){
   ensure(exact(group,['title','items'])&&text(group.title,120))
   ensure(Array.isArray(group.items)&&group.items.length<=200)
   total+=group.items.length
   ensure(total<=500)
   for(const item of group.items){
    ensure(exact(item,['text','done'])&&text(item.text,500)&&item.text.trim()&&typeof item.done==='boolean')
   }
  }
 }
 function validateCards(cards){
  ensure(Array.isArray(cards)&&cards.length<=2500)
  const ids=new Set()
  const limits={title:2048,note:1400,lane:20,type:20,url:4096,session:128,ref:1024,feature:1600,due:10,priority:10,sourceUrl:4096,sourceRepo:512,sessionUrl:4096,topic:120,listId:64}
  const options={lane:[...lanes,'Needs me'],type:['Task','Review','Read','Feature','Build'],priority:['Normal','High','Low','P1','P2','P3','P4','P5']}
  for(const c of cards){
   ensure(record(c)&&Number.isSafeInteger(c.id)&&c.id>0&&!ids.has(c.id))
   ids.add(c.id)
   ensure(text(c.title,2048)&&c.title.trim())
   for(const [name,x] of Object.entries(c)){
    if(name==='id')continue
    if(name==='parentId'){ensure(Number.isSafeInteger(x)&&x>0);continue}
    if(name==='done'||name==='archived'){ensure(typeof x==='boolean');continue}
    if(name==='position'){ensure(Number.isFinite(x)&&Math.abs(x)<=1e12);continue}
    if(name==='labels'){ensure(Array.isArray(x)&&x.length<=12&&x.every(v=>text(v,40)));continue}
    if(name==='checklists'){validateChecklists(x);continue}
    if(name==='completedAt'){ensure(timestamp(x));continue}
    ensure(Object.hasOwn(limits,name)&&text(x,limits[name]))
    if(name==='listId')ensure(x.trim())
    if(Object.hasOwn(options,name))ensure(options[name].includes(x))
    if(x&&['url','sourceUrl','sessionUrl'].includes(name))ensure(validHttps(x,name==='sourceUrl'))
   }
   if(c.lane&&c.done!==undefined)ensure(c.done===(c.lane==='Done'))
   if(c.ref)ensure(/^(pr|build|push)[\w.-]+$/.test(c.ref))
   if(c.session)ensure(/^demo\d+$/.test(c.session))
   if(c.sourceRepo)ensure(repo(c.sourceRepo))
   if(c.due){
    const date=new Date(c.due+'T00:00:00Z')
    ensure(/^\d{4}-\d{2}-\d{2}$/.test(c.due)&&!c.due.startsWith('0000')&&Number.isFinite(+date)&&date.toISOString().slice(0,10)===c.due)
   }
  }
  const roots=new Set(cards.filter(c=>!c.parentId).map(c=>c.id))
  ensure(cards.every(c=>!c.parentId||roots.has(c.parentId)))
 }
 function validateSetting(k,v){
  ensure(allowed(k))
  if(k==='')return validateCards(v)
  if(k.startsWith('.portrait.')){
   ensure(text(k,522)&&k.slice(10).trim()&&!/[\r\n\t]/.test(k))
   return validatePhoto(v)
  }
  if(k==='.appearance')ensure(['dark','light'].includes(v))
  if(['.prOnly','.folded','.readingSeed'].includes(k))ensure(typeof v==='boolean')
  if(k==='.interval')ensure([0,10,30,60].includes(v))
  if(k==='.since')ensure(timestamp(v)&&v<=Date.now()+24*60*60*1000)
  if(k==='.stars')ensure(Array.isArray(v)&&v.length<=100&&v.every(repo)&&new Set(v.map(n=>n.toLowerCase())).size===v.length)
  if(k==='.lists'){
   ensure(Array.isArray(v)&&v.length<=24&&v.every(name=>text(name,64)&&name.trim()))
   ensure(new Set(v).size===v.length&&lanes.every(name=>v.includes(name)||name==='On hold'&&v.includes('Needs me')))
  }
  if(k==='.scopes'){
   ensure(record(v)&&Object.keys(v).length<=10000)
   for(const [name,value] of Object.entries(v))ensure(repo(name)&&['brief','watch','quiet','hidden'].includes(value))
  }
  if(k==='.read'){
   ensure(record(v)&&Object.keys(v).length<=5000)
   for(const [name,value] of Object.entries(v)){
    const [id,reason,state,...extra]=name.split('|')
    ensure(pr(id)&&timestamp(value)&&!extra.length)
    ensure(reason==='watch'?state===undefined:['Review requested','Assigned to you','request'].includes(reason)&&(state===undefined&&value===1||typeof state==='string'&&/^[\w -]{1,64}$/.test(state)))
   }
  }
  if(k==='.grouping'){
   ensure(Array.isArray(v)&&v.length<=60)
   const refs=new Set()
   for(const g of v){
    ensure(exact(g,['name','refs'])&&text(g.name,800)&&g.name.trim()&&Array.isArray(g.refs)&&g.refs.length)
    for(const id of g.refs){
     ensure(pr(id)&&refs.size<60&&!refs.has(id))
     refs.add(id)
    }
   }
  }
 }
 function validate(file){
  ensure(exact(file,['format','version','mode','savedAt','settings'])&&file.format===format&&file.version===1,'Choose a Branchview browser backup, version 1.')
  ensure(file.mode===mode(),live?'Choose a local workspace backup. Demo backups only work in the demo.':'Choose a demo backup. Local backups only work in the local app.')
  ensure(timestamp(file.savedAt)&&record(file.settings)&&Object.keys(file.settings).length<=3000)
  for(const [k,v] of Object.entries(file.settings))validateSetting(k,v)
  ensure(new Blob([JSON.stringify(file,null,2)]).size<=maxBytes,'This backup is larger than 12 MB.')
  return file
 }
 function snapshot(){
  const settings=Object.create(null)
  for(let i=0;i<localStorage.length;i++){
   const name=localStorage.key(i)
   if(!name?.startsWith(key))continue
   const k=name.slice(key.length)
   if(allowed(k))settings[k]=JSON.parse(localStorage.getItem(name))
  }
  if(!live&&!Object.hasOwn(settings,''))settings['']=tasks
  return validate({format,version:1,mode:mode(),savedAt:Date.now(),settings})
 }
 function download(){
  const file=snapshot()
  const date=new Date(file.savedAt).toISOString().replace(/[:.]/g,'-')
  downloadJSON('branchview-'+mode()+'-browser-'+date+'.json',file)
  return file
 }
 function apply(file,backup){
  validate(file)
  validate(backup)
  ensure(!busy&&!boardBusy&&!pending.dirty&&!analysisBusy&&!delayed&&!staleHost,'Finish saving or refreshing before restoring a backup.')
  const current=snapshot().settings
  ensure(JSON.stringify(current)===JSON.stringify(backup.settings),'Settings changed. Download a new backup before continuing.')
  const settings={...file.settings,'.interval':0}
  if(settings['.scopes']&&current['.scopes']){
   const incoming=new Set(Object.keys(settings['.scopes']).map(name=>name.toLowerCase()))
   const keep=Object.entries(current['.scopes']).filter(([name])=>!incoming.has(name.toLowerCase()))
   settings['.scopes']={...Object.fromEntries(keep),...settings['.scopes']}
  }
  validate({...file,settings:{...current,...settings}})
  const changes=Object.entries(settings).map(([k,v])=>[key+k,localStorage.getItem(key+k),JSON.stringify(v)]).filter(([,a,b])=>a!==b)
  const growth=([,a,b])=>b.length-(a?.length||0)
  changes.sort((a,b)=>growth(a)-growth(b))
  const written=[]
  try{
   for(const item of changes){
    const [name,before,after]=item
    ensure(localStorage.getItem(name)===before)
    localStorage.setItem(name,after)
    written.push(item)
    ensure(localStorage.getItem(name)===after)
   }
  }catch{
   let restored=true
   for(const [name,before,after] of written.reverse()){
    try{
     ensure(localStorage.getItem(name)===after)
     if(before===null)localStorage.removeItem(name)
     else localStorage.setItem(name,before)
     ensure(localStorage.getItem(name)===before)
    }catch{restored=false}
   }
   throw new Error(restored?'Restore failed. Your previous data is unchanged. Check browser storage space.':'Could not undo every change. Close other tabs and restore the backup you just downloaded.')
  }
  clearTimeout(schedule)
  cadence=0
 }
 function summary(file){
  const v=file.settings
  const info=[]
  if(v['.scopes']){
   const scopes=Object.values(v['.scopes'])
   info.push(['Repository settings',scopes.length+' · '+scopes.filter(tracking).length+' tracked'])
  }
  if(v['.lists'])info.push(['Board lists',v['.lists'].length])
  if(v['.stars'])info.push(['Favourites',v['.stars'].length])
  if(v['.grouping'])info.push(['Saved groups',v['.grouping'].length])
  if(v['.read'])info.push(['Read alerts',Object.keys(v['.read']).length])
  if(v['.since']!==undefined)info.push(['Alert history',new Date(v['.since']).toLocaleDateString()])
  if(v['.appearance'])info.push(['Theme',v['.appearance']])
  if(v['.folded']!==undefined)info.push(['Sidebar',v['.folded']?'Collapsed':'Expanded'])
  const portraits=Object.keys(v).filter(k=>k.startsWith('.portrait.')).length
  if(portraits)info.push(['Avatars',portraits])
  if(!live&&v[''])info.push(['Demo cards',v[''].length])
  info.push(['Schedule',v['.interval']?'Every '+v['.interval']+' min → Manual':'Manual'])
  return '<p>'+esc(new Date(file.savedAt).toLocaleString())+' · '+(live?'Local workspace':'Demo')+'</p><dl>'+info.map(([name,value])=>'<dt>'+name+'</dt><dd>'+esc(value)+'</dd>').join('')+'</dl>'
 }
 return {validate,snapshot,download,summary,apply,maxBytes}
})()

function portabilityPanel(){
 const scope=live?'For board data on the server, open Connections → Updates and backups.':'This demo also saves your cards, including notes and links.'
 return '<div class="pad portability"><h3>Move browser settings</h3><p>Take board list order, tracking, favourites, saved groups, read alerts, avatars and appearance to another browser or address. '+scope+'</p><p>Keep this JSON file private. It may contain names and photos. Host credentials and AI settings stay on the server.</p>'+
 '<button type="button" class="outline" data-portability="export">'+ic('download',16)+'Download browser backup</button>'+
 '<h3>Restore from a file</h3><p>Only open your own backup. Review it here before changing anything. Restoring leaves scheduled refresh on Manual and sends nothing to an AI provider.</p>'+
 '<label>Browser backup · JSON up to 12 MB<input type="file" id="browserBackupFile" accept=".json,application/json"></label>'+
 '<div id="browserRestore"></div><p role="status" id="browserBackupStatus"></p></div>'
}
const restoreFiles=new WeakMap()
function backupError(err){
 return err instanceof SyntaxError?'The JSON file could not be read. Check the backup and try again.':err?.constructor===Error?err.message:'Browser storage or downloads are unavailable. Check browser permissions.'
}
document.addEventListener('change',async e=>{
 const input=e.target
 if(input.id!=='browserBackupFile')return
 const view=$('#browserRestore'),status=$('#browserBackupStatus'),file=input.files[0]
 view.innerHTML=''
 restoreFiles.delete(view)
 status.textContent=''
 if(!file)return
 try{
  if(file.size>browserBackup.maxBytes)throw new Error('Choose a JSON file up to 12 MB.')
  input.disabled=true
  const data=browserBackup.validate(JSON.parse(await file.text()))
  if(!input.isConnected)return
  if(!Object.keys(data.settings).length)throw new Error('No preferences to restore.')
  restoreFiles.set(view,{data})
  view.innerHTML='<h3 tabindex="-1">Review changes</h3>'+browserBackup.summary(data)+
   '<p>Listed settings replace this browser’s values. Repositories missing from the file keep their tracking settings. Other settings and accounts stay untouched. Close other Branchview tabs and save a copy first.</p>'+
   '<button type="button" class="outline compact" data-portability="backup">Download current backup</button><div id="browserConfirm"></div>'
  view.querySelector('h3').focus()
 }catch(err){status.textContent=backupError(err)}
 finally{input.value='';input.disabled=false}
})
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-portability]')
 if(!button)return
 e.preventDefault()
 e.stopPropagation()
 const op=button.dataset.portability,status=$('#browserBackupStatus'),state=restoreFiles.get($('#browserRestore'))
 try{
  if(op==='export'||op==='backup'){
   const file=browserBackup.download()
   status.textContent='Backup download requested. Check that the file was saved.'
   if(op==='backup'&&state){
    state.backup=file
    $('#browserConfirm').innerHTML='<label class="lean"><input type="checkbox" id="browserReplace">I saved my backup and want to replace the listed data.</label><button type="button" class="primary" data-portability="apply">Restore and reload</button>'
    $('#browserReplace').focus()
   }
  }
  if(op==='apply'&&state?.backup){
   if(!$('#browserReplace').checked){
    status.textContent='Confirm that you saved your backup first.'
    $('#browserReplace').focus()
    return
   }
   browserBackup.apply(state.data,state.backup)
   status.textContent='Restored. Reloading with manual refresh.'
   restoreFiles.delete($('#browserRestore'))
   location.reload()
  }
 }catch(err){status.textContent=backupError(err)}
},true)
