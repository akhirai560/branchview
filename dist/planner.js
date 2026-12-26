const lanes=['To do','In progress','Needs me','Done']
const resources=[['HackerTube','https://hackertube.org/'],['web.dev blog','https://web.dev/blog/'],['GitHub Engineering','https://github.blog/engineering/']]
let prOnly=false,sessions=[],cadence=0,scopes=[],read={},queue='mine',boardFilter='all',schedule,updated=Date.now(),recent=[],repoTab='tracked',aiEnabled=false,boardVersion=0,boardBusy=false
const localRead=(k,d)=>{try{return JSON.parse(localStorage.getItem(key+k))??d}catch{return d}}
function remember(k,v){try{localStorage.setItem(key+k,JSON.stringify(v));return true}catch{return false}}
function initScopes(defaults){
 prOnly=forcePRs||localRead('.prOnly',false)===true
 updated=localRead('.since',updated);remember('.since',updated)
 const saved=Object.fromEntries(Object.entries(localRead('.scopes',{})).map(([k,v])=>[k.toLowerCase(),v]))
 scopes=repos.map(([name,s],i)=>saved[repoKey(i).toLowerCase()]||defaults[i]||'quiet')
 let slots=0
 scopes=scopes.map(v=>tracking(v)&&++slots>25?'quiet':v)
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
 sessions=[['Claude Code','Widget review','Needs approval'],['Codex','API latency','Running'],['Claude Code','Layout tests','Turn finished']].map(([tool,name,status],i)=>({id:'demo'+i,tool,name,status,time:Date.now()-(i*20+3)*60000}))
 tasks.forEach(t=>{if(t.id===1&&!t.lane)Object.assign(t,{lane:'Needs me',session:'demo0'});if(t.id===2&&!t.lane)Object.assign(t,{lane:'In progress',session:'demo1'})})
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
 <p class="help">${queue==='mine'?'Open review requests and assignments, including quiet repos.':queue==='watch'?'All open PRs in watched repositories, including drafts.':'PRs in watched and brief repositories for this period.'}</p>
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
const firstStars=(i,j)=>Number(starred(j))-Number(starred(i))
function changeScope(i,v,favourite=starred(i)){
 if(!tracking(scopes[i])&&tracking(v)&&tracked()>=25){
  $('[data-scope="'+i+'"]').value=scopes[i]
  $('#trackcount').textContent='At the limit. Set another repository to Quiet first.'
  $('#trackcount').scrollIntoView({block:'nearest'})
  return
 }
 scopes[i]=v
 if(favourite&&tracking(v))stars.add(repoKey(i));else stars.delete(repoKey(i))
 if(!stars.size&&source==='stars')source='all'
 const saved=saveScopes()
 $('#trackcount').textContent=saved?tracked()+' of 25 tracking slots used':'Not saved. These settings last only until you reload this page.'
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
 return `<div class="pad"><b id="trackcount" role="status">${tracked()} of 25 tracking slots used</b>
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
const taskLane=t=>t.done?'Done':lanes.includes(t.lane)&&t.lane!=='Done'?t.lane:'To do'
const sessionFor=t=>sessions.find(s=>s.id===t.session)
const hasSession=t=>Boolean(t.session||t.sessionUrl&&validHttps(t.sessionUrl))
function sessionStatus(s){return '<span class="sessionstatus s'+(['Running','Needs approval','Turn finished'].indexOf(s.status)+1)+'">'+esc(s.status)+'</span>'}
let dueFilter='all'
function dueDisplay(t){
 if(!t.due||t.done)return ''
 const late=t.due<localDay(),today=t.due===localDay()
 const date=new Date(t.due+'T00:00:00')
 const caption=late?'Overdue · '+date.toLocaleDateString([],{day:'numeric',month:'short'}):today?'Due today':date.toLocaleDateString([],{day:'numeric',month:'short'})
 return '<span class="due '+(late?'past':today?'soon':'')+'">'+ic('calendar',13)+esc(caption)+'</span>'
}
function cardSource(t){
 if(!t.sourceRepo||!validHttps(t.sourceUrl,true))return ''
 const repo=repos.findIndex((_,i)=>repoKey(i).toLowerCase()===t.sourceRepo.toLowerCase())
 if(repo<0||scopes[repo]==='hidden')return ''
 return safeLink(t.sourceUrl,'View on '+sources[repos[repo][1]],'textlink')
}
function sessionTitle(s){
 const task=tasks.find(t=>t.session===s.id&&!t.done)||tasks.find(t=>t.session===s.id)
 return task&&s.source?task.title:s.name
}
function subcardList(parent,children){
 const done=children.filter(t=>t.done).length
 const meter=children.length?`<div class="submeter"><progress aria-label="Subcards completed" value="${done}" max="${children.length}"></progress><span>${done} / ${children.length}</span></div>`:''
 const rows=children.map(t=>`<div class="subrow">
 <input type="checkbox" data-subcheck="${t.id}" aria-label="Complete ${esc(t.title)}" ${t.done?'checked':''}>
 ${action('edit:'+t.id,'<span>'+esc(t.title)+'</span><small>'+esc(taskLane(t))+(t.priority==='High'&&!t.done?' · High':'')+'</small>'+dueDisplay(t),'subedit')}
 </div>`).join('')
 return `<div class="subcards">${meter}${rows}${action('subcard:'+parent.id,ic('plus',14)+'Add subcard','subadd')}</div>`
}
function parentFields(t,parentId){
 const children=t?tasks.filter(x=>x.parentId===t.id):[]
 const candidates=tasks.filter(x=>!x.parentId&&x.id!==t?.id)
 const parent=parentId||t?.parentId
 const picker=!children.length&&candidates.length?`<label>Parent card<select id="parentCard"><option value="">No parent</option>${candidates.map(x=>`<option value="${x.id}" ${parent===x.id?'selected':''}>${esc(x.title)}</option>`).join('')}</select></label>`:''
 const summary=children.length?`<p class="subsummary">${children.filter(x=>x.done).length} of ${children.length} subcards done. Removing this card keeps its subcards on the board.</p>`:''
 return picker+summary+`<div id="subentry" ${parent?'hidden':''}><label>Add subcards<textarea id="subtitles" rows="2" maxlength="12000" placeholder="One subcard per line"></textarea></label></div>`
}
function removeTask(id){
 tasks=tasks.filter(t=>t.id!==id)
 for(const t of tasks)if(t.parentId===id)delete t.parentId
}
function toggleSubcard(id){
 const t=tasks.find(x=>x.id===id&&x.parentId)
 if(!t)return
 t.done=!t.done
 t.lane=t.done?'Done':'To do'
 t.completedAt=t.done?Date.now():0
 save();render()
 $('[data-subcheck="'+id+'"]')?.focus({preventScroll:true})
}
function taskCard(t,children=[],parent=null){
 const e=t.ref?events.find(v=>visible(v)&&v.ref===t.ref):null,s=sessionFor(t)
 const kind=t.type||(e?.kind==='pr'?'Review':e?.kind==='build'?'Build':t.feature?'Feature':'Task')
 const icon=kind==='Read'?'book':kind==='Build'?'build':kind==='Review'?'pr':hasSession(t)?'bot':kind==='Feature'?'layers':'work'
 const flag=t.priority==='High'&&!t.done?'<em class="urgent">'+ic('flagicon',13)+'High</em>':''
 return `<article class="ticket" draggable="true" data-task="${t.id}">
 ${parent?action('edit:'+parent.id,'Under '+esc(parent.title),'subparent'):''}
 ${action('edit:'+t.id,'<small>'+ic(icon,15)+esc(kind)+flag+'</small><b>'+esc(t.title)+'</b>'+(e?'<small>'+esc(repos[e.r][0])+' #'+esc(e.id)+'</small>':'')+(t.note?'<span>'+esc(t.note)+'</span>':'')+dueDisplay(t),'ticketbody')}
 ${s?action('session:'+s.id,esc(s.tool)+sessionStatus(s),'sessionlink'):''}
 ${cardSource(t)?'<div class="srcrow">'+cardSource(t)+'</div>':''}
 ${!t.parentId?subcardList(t,children):''}
 <div class="cardlinks">${t.url===t.sessionUrl?'':safeLink(t.url,kind==='Read'?'Read':'Open link','textlink')}${safeLink(t.sessionUrl,'Session','textlink')}<select data-move="${t.id}" aria-label="Move ${esc(t.title)}">${lanes.map((v,i)=>'<option value="'+i+'" '+(v===taskLane(t)?'selected':'')+'>'+v+'</option>').join('')}</select></div></article>`
}
const dueNow=t=>!t.done&&t.due&&t.due<=localDay()
const rank=t=>({High:0,Normal:1,Low:2})[t.priority]??1
function standup(){
 const today=localDay()
 const sections=[
  ['Completed today',tasks.filter(t=>t.done&&t.completedAt&&localDay(new Date(t.completedAt))===today)],
  ['In progress',tasks.filter(t=>taskLane(t)==='In progress')],
  ['Needs attention',tasks.filter(t=>taskLane(t)==='Needs me')],
  ['Up next',tasks.filter(t=>taskLane(t)==='To do'&&t.type!=='Read').sort((a,b)=>rank(a)-rank(b)||(a.due||'z').localeCompare(b.due||'z')).slice(0,3)]
 ]
 const summary=sections.filter(([,items])=>items.length).map(([name,items])=>name+'\n'+items.map(t=>'• '+t.title).join('\n')).join('\n\n')
 return '<div class="pad"><p>A draft from your board, including up to three next tasks. Edit before sharing. Private notes, links and session IDs are excluded.</p><label>Daily update<textarea id="standupDraft" rows="14">'+esc('Standup · '+new Date().toLocaleDateString([],{day:'numeric',month:'long'})+'\n\n'+summary)+'</textarea></label>'+action('copy:standupDraft',ic('copy',16)+'Copy update','primary')+'<p>Created locally. Copying sends nothing to a teammate or AI provider.</p></div>'
}
function focusDueFilter(){
 const target=$('.duefilter')||$('.boardbar .switch [aria-pressed="true"]')
 target?.focus()
}
function board(){
 const pool=tasks.filter(t=>boardFilter==='all'||(boardFilter==='read'?t.type==='Read':hasSession(t)))
 const due=pool.filter(dueNow)
 const filtered=(dueFilter==='today'?due:pool).sort((a,b)=>rank(a)-rank(b)||(a.due||'z').localeCompare(b.due||'z'))
 const done=filtered.filter(t=>t.done).length
 const byId=new Map(tasks.map(t=>[t.id,t]))
 const nested=new Map(),top=[]
 const grouped=boardFilter==='all'&&dueFilter==='all'
 for(const t of filtered){
  if(grouped&&t.parentId&&byId.has(t.parentId)){
   if(!nested.has(t.parentId))nested.set(t.parentId,[])
   nested.get(t.parentId).push(t)
  }else top.push(t)
 }
 return `${!tasks.length?'<div class="firstcard">Add a card to plan your day, save a PR from Reviews, or add an article to Reading.</div>':''}<div class="boardbar"><div class="switch">${['all','sessions','read'].map((k,i)=>action('board:'+k,['All work','Sessions','Reading'][i],boardFilter===k?'selected':'')).join('')}</div>
 ${due.length||dueFilter==='today'?action('due:'+(dueFilter==='today'?'all':'today'),ic('calendar',15)+'Due by today'+(dueFilter==='today'?'':' · '+due.length),'outline compact duefilter'+(dueFilter==='today'?' current':''),'Due by today'):''}
 <span class="completion" role="status">${dueFilter==='today'?filtered.length+' outstanding':'<progress aria-label="Completed cards" max="'+(filtered.length||1)+'" value="'+done+'"></progress>'+done+' of '+filtered.length+' done'}</span></div>
 ${boardFilter==='sessions'?'<section class="card inset">'+sessionRows()+'</section>':''}
 ${boardFilter==='read'?'<section class="card inset">'+learning()+'</section>':''}
 ${dueFilter==='today'&&!filtered.length?empty('No outstanding cards due by today.'):boardFilter!=='all'&&!filtered.length?empty(boardFilter==='read'?'Save a link to add your first reading card.':'Add a cloud session URL to a card or select a local session.'):'<div class="board">'+lanes.map((lane,i)=>{
 const a=top.filter(t=>taskLane(t)===lane)
 return `<section class="lane" data-lane="${i}" style="--c:${['#778598','#4887ed','#ec8029','#18a47b'][i]}"><h2>${lane}<small>${a.length}</small>${action('new:'+i,ic('plus'),'small','Add to '+lane)}</h2>${a.map(t=>taskCard(t,nested.get(t.id),byId.get(t.parentId))).join('')||'<div class="drop">No cards</div>'}</section>`
 }).join('')+'</div>'}<div class="lower boardextra">${boardFilter!=='sessions'?'<section class="card"><div class="cardtop"><h2>Coding sessions</h2>'+action('sessions','Manage','textlink')+'</div>'+sessionRows(3)+'</section>':''}${boardFilter!=='read'?'<section class="card"><div class="cardtop"><h2>Keep learning</h2>'+action('new:0:read',ic('plus'),'mini outline','Add reading')+'</div>'+learning()+'</section>':''}</div>`
}
function learning(){return '<div class="pad"><div class="tags">'+resources.map(([t,u])=>safeLink(u,t)).join('')+'</div><p>Browse new posts and videos. Save a link as a reading card.</p>'+action('new:0:read',ic('plus',16)+'Save a link','textlink')+'</div>'}
function sessionRows(n=100){
 return sessions.slice(0,n).map(s=>action('session:'+s.id,ic('bot',20)+'<span><b>'+esc(sessionTitle(s))+'</b><small>'+esc(s.tool)+' · '+timeText(s)+'</small></span>'+sessionStatus(s),'sessrow')).join('')||empty(live?'No local sessions found. Enable session metadata or hooks, then refresh.':'No example sessions.')
}
function sessionDetail(id){
 const s=sessions.find(v=>v.id===id)
 if(!s)return empty('Session is no longer in the snapshot.')
 const related=tasks.filter(t=>t.session===id)
 return '<div class="pad"><h3>'+esc(sessionTitle(s))+'</h3><p>'+esc(s.tool)+' · '+timeText(s)+'</p>'+sessionStatus(s)+'<p>'+(s.source==='file'?'File metadata only. This does not verify a running turn.':s.source==='hook'?'Last hook event.':'Sample session.')+' Finishing a turn leaves your task open.</p>'+
 (live?'<label>Resume in your terminal<input id="command" readonly value="'+esc((s.tool==='Codex'?'codex resume ':'claude --resume ')+s.uuid)+'"></label>'+action('copy:command','Copy command','outline'):'<p>Sample session. The local version provides a resume command for recognized sessions.</p>')+
 '<div class="tags">'+action('newSession:'+id,'Create linked task','primary')+[...new Set(related.map(t=>t.sessionUrl).filter(Boolean))].map(url=>safeLink(url,'Open session')).join('')+'</div></div>'+related.map(t=>action('edit:'+t.id,esc(t.title),'more')).join('')
}
function editor(t,lane,reading,session,parentId){
 const selected=t?.session||session
 const choice=(v,sel)=>'<option '+(sel?'selected':'')+'>'+v+'</option>'
 return `<form class="pad" id="taskform" data-id="${t?.id||''}"><label>Title<input required maxlength="2048" id="name" value="${esc(t?.title||sessions.find(s=>s.id===session)?.name)}" placeholder="What needs doing?"></label>
 ${parentFields(t,parentId)}
 <div class="tags"><label>Stage<select id="stage">${lanes.map((v,i)=>choice(v,t?taskLane(t)===v:i===lane)).join('')}</select></label><label>Type<select id="kind">${['Task','Review','Read','Feature','Build'].map(v=>choice(v,t?(t.type||(t.ref?'Review':'Task'))===v:reading&&v==='Read')).join('')}</select></label></div>
 <div class="tags"><label>Due date<input type="date" id="due" value="${esc(t?.due)}"></label><label>Priority<select id="priority">${['Normal','High','Low'].map(v=>choice(v,t?.priority===v)).join('')}</select></label></div>
 <label>Progress or next step<textarea id="notes" rows="3" maxlength="1400">${esc(t?.note)}</textarea></label>
 <label>Coding session<select id="linksession"><option value="">No session</option>${sessions.map(s=>'<option value="'+esc(s.id)+'" '+(s.id===selected?'selected':'')+'>'+esc(s.tool+' · '+s.name)+'</option>').join('')}${selected&&!sessions.some(s=>s.id===selected)?'<option selected value="'+esc(selected)+'">Previously linked</option>':''}</select></label>
 <label>Cloud session URL<input type="url" pattern="https://.+" id="sessionUrl" maxlength="4096" value="${esc(t?.sessionUrl)}" placeholder="https://"></label>
 <label>Article, PR or reference URL<input type="url" pattern="https://.+" maxlength="4096" id="url"  value="${esc(t?.url)}" placeholder="https://"></label>
 <div class="tags"><button type="submit" class="primary">${parentId||t?.parentId?'Save subcard':'Save card'}</button>${t?'<button type="button" data-do="delete:'+t.id+'" class="outline">Remove</button>':''}</div></form>`
}
function move(id,i){
 const t=tasks.find(t=>t.id==id)
 if(!t||!lanes[i])return
 if(taskLane(t)===lanes[i])return
 t.lane=lanes[i];t.done=i===3;t.completedAt=t.done?Date.now():0;save();render()
 if(dueFilter==='today'&&t.done){focusDueFilter();return}
 $('[data-move="'+id+'"]')?.focus()
 $('[data-task="'+id+'"]')?.classList.add('arrived')
}
document.addEventListener('dragstart',e=>{const el=e.target.closest('[data-task]');if(el)e.dataTransfer.setData('text/plain',el.dataset.task)})
document.addEventListener('dragover',e=>{
 const lane=e.target.closest('.lane')
 if(lane)e.preventDefault()
 $$('.lane').forEach(el=>el.classList.toggle('over',el===lane))
})
document.addEventListener('dragend',()=>$$('.over').forEach(el=>el.classList.remove('over')))
document.addEventListener('drop',e=>{const l=e.target.closest('.lane');if(l){e.preventDefault();move(e.dataTransfer.getData('text/plain'),+l.dataset.lane)}})
document.addEventListener('change',e=>{
 const el=e.target
 if(el.dataset.subcheck){toggleSubcard(+el.dataset.subcheck);return}
 if(el.id==='parentCard'){
  if(el.value&&$('#subtitles').value.trim()){
   el.value=''
   toast('Save or clear the new subcards before choosing a parent.')
  }
  $('#subentry').hidden=!!el.value
 }
 if(el.dataset.move)move(el.dataset.move,+el.value)
 if(el.dataset.scope)changeScope(+el.dataset.scope,el.value)
 if(el.id==='prOnly'){
  prOnly=el.checked;remember('.prOnly',prOnly)
  if(prOnly)filter='all'
  render()
 }
 if(el.id==='upload')loadPhoto(el)
})
function scheduleNext(){
 clearTimeout(schedule)
 if(cadence&&!staleHost)schedule=setTimeout(()=>{if(document.hidden||panel.open||busy){scheduleNext();return}refresh()},cadence*60000)
}
function panelContent(type,a){
 if(type==='portability')return ['Browser preferences',portabilityPanel()]
 if(type==='setup'&&a==='updates')return ['Updates and backups',updatesPanel()]
 if(type==='pickPRs')return ['Select pull requests',choosePRs()]
 if(type==='reviewAI')return ['Review input',reviewAI()]
 if(type==='apiPreview')return ['Inspect API request',apiPreview()]
 if(type==='aiResult')return ['Preview grouping',suggested()]
 if(type==='nameGroup')return ['Group manually',nameGroup()]
 if(type==='conflict')return ['Review changes',reviewConflicts()]
 if(type==='recover')return ['Unsaved changes',saveRecovery()]
 if(type==='setup')return [({gh:'GitHub setup',bb:'Bitbucket setup',ai:'AI settings',sessions:'Coding sessions',phone:'Phone access'})[a],a==='ai'?aiSettings():instructions(a)]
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
 if(type==='session')return ['Coding session',sessionDetail(a)]
 if(type==='sessions')return ['Coding sessions','<p>'+(live?'Local snapshot. A session file alone cannot tell you whether a turn is running.':'Sample Claude Code and Codex sessions. Link one to a card or add a cloud session URL.')+'</p>'+sessionRows()]
 if(type==='notifications')return ['PR alerts','<div class="pad"><p>New PRs in watched repositories and requests for you.</p>'+action('clear','Mark all read','outline compact')+'</div>'+drawerRows(notices(),reviewRow,'All caught up.')]
 if(type==='demo')return ['Refresh settings','<div class="pad"><h3>'+(live?'Repository snapshot':'Sample workspace')+'</h3><p>'+(last?'Updated '+last.toLocaleTimeString():'No refresh yet')+'</p>'+[0,10,30,60].map(n=>action('cadence:'+n,(cadence===n?ic('check'):'')+(n?'Every '+n+' minutes':'Manual only'),'more')).join('')+'<label class="lean"><input type="checkbox" id="prOnly" '+(prOnly?'checked':'')+(forcePRs?' disabled':'')+'>PR-only mode'+(forcePRs?' · fixed on the host':'')+'</label><p>Skip commit, push and build feeds. Refresh to apply the new request settings.</p><p>Scheduled refresh runs only while this page is visible and no panel is open. No background worker.</p>'+action('refresh','Refresh now','primary')+'</div>']
}
