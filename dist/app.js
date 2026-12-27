'use strict';
const $=q=>document.querySelector(q),$$=q=>[...document.querySelectorAll(q)]
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const navs={connections:['plug','Connections'],pulse:['pulse','Team pulse'],work:['work','My work'],pr:['pr','Reviews'],build:['build','Builds']}
const sources={all:'All sources',gh:'GitHub',bb:'Bitbucket',stars:'Favourites'}
const ranges=['Today','Yesterday','Last 7 days','Yesterday 6 PM to now']
function dateWindow(index=period,now=new Date()){
 const start=new Date(now)
 start.setHours(0,0,0,0)
 const midnight=start.getTime()
 if(index===2)start.setDate(start.getDate()-6)
 if(index===1||index===3)start.setDate(start.getDate()-1)
 if(index===3)start.setHours(18,0,0,0)
 return [start.getTime(),index===1?midnight:0]
}
const types={all:'All activity',push:'Pushes',pr:'Pull requests',build:'Builds'}
const live=!!window.LOCAL_BRANCHVIEW
let people=['Arjun Mehta','Priya Shah','Daniel Kim','Neha Rao','Sofia Chen','Rohan Patel']
let topics=['Agent memory','Interactive chat','Threat detection','API performance']
let repos=[['agent-core','gh'],['web-console','gh'],['security-api','bb']]
const palette=['var(--chart-2)','var(--chart-4)','var(--chart-1)','var(--chart-3)'],symbols=['bot','panels','shield','bolt']
const tint=i=>palette[i%4]
let briefs=[],tab='features',events=[],page='pulse',period=0,source='all',filter='all',mode='map',limit=6,step=0,stack=[],warnings=[],last=null,seen=0
let tasks=live?[]:[{id:1,title:'Review memory retrieval PR',type:'Review',ref:'pr482',done:false},{id:2,title:'Investigate failed API build',type:'Build',ref:'build318',done:false},{id:3,title:'Draft chat widget spec',done:false},{id:4,title:'Share standup notes',done:true}]
const key='branchview.tasks.'+(live?'local':'demo')
let autoPriority=localRead('.autoPriority',false)===true
if(!live)tasks=localRead('',tasks)
function add(kind,p,t,r,title,id,status,min,description='',day=0){
 const time=Date.now()-min*60000-day*86400000
 events.push({kind,p,t,r,title,id,status,time,day,description,ref:kind+id,branch:['feat/memory','feat/chat','fix/alerts','perf/api'][t]})
}
if(!live){
add('push',1,1,1,'Add streaming replies to chat widgets','e67b9a2','',2)
add('pr',0,0,0,'Improve memory retrieval across sessions',482,'Review requested',8,'Use recent context to rank saved memories. Please check the fallback for empty sessions.')
add('build',5,3,2,'API integration tests',318,'Failed',12,'The request latency test exceeded 350 ms on the search endpoint. Check the query plan before retrying.')
add('push',5,3,2,'Batch lookups for the search endpoint','a35dfc9','',13)
add('pr',3,2,2,'Group duplicate threat alerts',217,'Open',19)
add('build',2,1,1,'Console tests and preview',741,'Running',22,'Unit tests passed. The browser checks are still running.')
add('push',2,1,1,'Show widget state while a reply loads','4ce9781','',23)
add('pr',4,2,1,'Add severity filters to alerts',364,'Merged',28)
add('build',0,0,0,'Core test suite',956,'Passed',31,'All 186 unit tests passed. The package was built successfully.')
add('push',0,0,0,'Rank memory matches by recency','aed6db2','',32)
add('pr',1,1,1,'Stream messages in the chat panel',363,'Draft',43)
add('push',3,2,2,'Deduplicate alerts by resource ID','79ae08d','',51)
add('push',4,3,2,'Cache repeated policy lookups','b168f52','',55)
add('pr',5,3,2,'Reduce search latency',216,'Open',61)
add('push',1,0,0,'Handle missing memory scores','2ab327b','',75)
add('push',3,1,0,'Send widget metadata with replies','66734ae','',91)
add('pr',2,1,1,'Support compact widget layouts',361,'Merged',102)
add('push',4,2,1,'Display alert severity in the sidebar','8200ace','',109)
add('push',0,0,0,'Set a limit on recalled messages','de392a3','',123)
add('push',2,1,1,'Preserve scroll position in chat','445db12','',146)
add('push',3,2,2,'Normalise incoming alert timestamps','7ab12c9','',160)
add('push',5,3,2,'Add request timing metrics','156c9de','',182)
;[
 [3,0,474,'Define interactive message schema'],
 [2,1,352,'Render inline cards in the message list'],
 [1,1,353,'Keep card actions keyboard accessible'],
 [3,0,475,'Validate chat widget actions'],
 [2,1,355,'Display errors inside interactive cards'],
 [1,1,356,'Restore card state after reconnecting'],
 [3,0,476,'Send widget metadata in the chat stream'],
 [2,1,357,'Test streaming card updates']
].forEach(([p,r,id,title],i)=>add('pr',p,1,r,title,id,i<6?'Merged':'Open',185-i*8))
briefs=[
 ['Return more relevant memories by ranking recent matches and limiting how many messages are recalled.','Shared issue MEM-42 and changes to the retrieval path.'],
 ['Let people interact with cards inside chat while replies stream in. The backend defines and validates card actions. The web client renders the cards and restores their state after a reconnect.','Shared issue CHAT-184 connects the message schema, card rendering and streaming tests. Two related PRs also reference widget state.'],
 ['Group repeated alerts by resource and let analysts filter the results by severity.','Alert grouping and severity filters share the same alert data model.'],
 ['Speed up search by batching requests and caching policy lookups.','Shared issue API-76 links the benchmark, query batching and cache changes.']
].map(([summary,why])=>({summary,why}))
for(let d=1;d<=6;d++){
 add('pr',0,0,0,'Review context window limits',455-d,'Merged',40,'',d)
 add('push',2,1,1,'Refine keyboard navigation','fa4cba'+d,'',66,'',d)
 add('push',4,2,2,'Check alert grouping rules','b2e16f'+d,'',85,'',d)
 add('pr',3,2,2,'Update alert routing rules',195-d,'Merged',135,'',d)
 add('build',5,3,2,'API integration tests',318-d,'Passed',148,'',d)
 add('push',5,3,2,'Benchmark API throughput','b1086e'+d,'',150,'',d)
}
}
const unique=(a,k)=>[...new Set(a.map(e=>e[k]))].sort((a,b)=>a-b)
function subset(){
 const [start,end]=dateWindow()
 return events.filter(e=>tracking(scopes[e.r])&&visible(e)&&
  (live||period===3?e.time>=start&&e.time<(end||Infinity):e.day>=0&&e.day<7&&(period===2||period===e.day))&&
  (source==='all'||(source==='stars'?starred(e.r):repos[e.r][1]===source)))
}
const count=(a,k)=>a.filter(e=>e.kind===k).length
const label=(n,name)=>n+' '+(n!==1&&name==='repository'?'repositor':name)+(n===1?'':name==='push'?'es':name==='repository'?'ies':'s')
let avatarAI=false
function validDesign(d){
 return d&&Number.isInteger(d.style)&&d.style>=0&&d.style<=5&&typeof d.glasses==='boolean'&&['skin','hair','shirt','background'].every(k=>typeof d[k]==='string'&&/^#[0-9a-f]{6}$/i.test(d[k]))
}
function avatarStudio(i){
 const copy=avatarAI?'Only your description goes to the configured company model. Leave names and work details out. Each generation uses one API request.':'Local preview uses keywords and colours on this device. Company AI is off. Try curls, a bun, glasses or a coloured shirt.'
 return `<div class="pad studio"><div id="preview">${avatar(i)}</div>
 <label for="look">Describe an illustrated avatar<textarea id="look" maxlength="240" rows="3" placeholder="Curly hair, glasses, teal shirt and peach background"></textarea></label>
 <p>${copy}</p>
 <div class="tags">${action('generate',ic('sparkle',17)+(avatarAI?'Generate with AI':'Preview locally'),'primary')}${avatarAI?action('localAvatar','Preview locally','outline'):''}${action('shuffle',ic('refresh',16)+'Surprise me','outline')}</div>
 <p id="studioMessage" role="status">Surprise me always runs locally.</p>
 <button class="primary applydesign" data-do="apply:${i}" disabled>${ic('check',17)}Use avatar</button></div>`
}
function offlineDesign(prompt){
 const text=prompt.toLowerCase()
 const idx=['beard','long','quiff','bun','bob','curl'].findIndex(word=>text.includes(word))
 const style=idx<0?Math.floor(Math.random()*6):idx
 const [bg,skin,hair,shirt]=colors[style]
 const swatches={peach:'#ffc7a6',pink:'#f6a3bc',mint:'#9ee4d2',teal:'#118d94',navy:'#234178',green:'#52ae64',purple:'#8a5ad3',blue:'#3893eb',yellow:'#ffd374',red:'#db473e',orange:'#f97d35',black:'#27232b',brown:'#713e28',white:'#f8f9fe',blonde:'#e5ae69',grey:'#878c9c'}
 const colour=(kind,otherwise)=>Object.entries(swatches).find(([word])=>text.includes(word+' '+kind)||text.includes(kind+' '+word))?.[1]||otherwise
 const random=()=>Object.values(swatches)[Math.floor(Math.random()*Object.keys(swatches).length)]
 return {style,skin:colour('skin',skin),hair:colour('hair',hair),shirt:colour('shirt',prompt?shirt:random()),background:colour('background',prompt?bg:random()),glasses:prompt?/glasses/.test(text)&&!/no glasses|without glasses/.test(text):Math.random()<.5}
}
async function designAvatar(random,localOnly=false){
 const input=$('#look'),prompt=input.value.trim(),msg=$('#studioMessage'),preview=$('#preview'),apply=$('.applydesign')
 if(!random&&!prompt){msg.textContent='Add a short description first.';input.focus();return}
 const remote=avatarAI&&!random&&!localOnly,buttons=$$('.studio button')
 buttons.forEach(btn=>btn.disabled=true)
 input.readOnly=true
 preview.classList.add('making')
 msg.textContent=remote?'Creating an illustration…':'Preparing preview…'
 delete apply.dataset.spec
 try{
  const design=remote?await modelAction('/avatar',{prompt}):offlineDesign(random?'':prompt)
  if(!validDesign(design))throw new Error()
  preview.innerHTML=face(design.style,design)
  apply.dataset.spec=JSON.stringify(design)
  msg.textContent=(remote?'AI illustration':'Local illustration')+' · Choose Use avatar to save it in this browser.'
  preview.firstElementChild.classList.add('designed')
 }catch(error){
  msg.textContent=(error.message||'Couldn’t create this illustration.')+' Try a local preview.'
 }
 finally{
  preview.classList.remove('making')
  buttons.forEach(btn=>btn.disabled=false)
  apply.disabled=!apply.dataset.spec
  input.readOnly=false
 }
}
const portraitKey=i=>'.portrait.'+people[i]
const portraits=new Map()
function portrait(i){
 const id=portraitKey(i)
 if(!portraits.has(id))portraits.set(id,localRead(id,null))
 return portraits.get(id)??(live?'initials':i)
}
function illustration(n){
 return n<6?'<span class="face portrait" aria-hidden="true" style="background-position:'+n%3*50+'% '+Math.floor(n/3)*100+'%"></span>':face(n-6)
}
function avatar(i){
 const choice=portrait(i)
 if(validDesign(choice))return face(choice.style,choice)
 if(Number.isInteger(choice)&&choice>=0&&choice<12)return illustration(choice)
 if(typeof choice==='string'&&choice.startsWith('data:image/jpeg;base64,'))return '<img class="face" alt="" src="'+esc(choice)+'">'
 const initials=people[i].trim().split(/[ ._-]+/).filter(Boolean).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase()
 return '<span class="face initial" aria-hidden="true" style="background:color-mix(in oklch,'+tint(i)+' 18%,var(--card))">'+esc(initials)+'</span>'
}
function photoEditor(i){
 const choice=portrait(i)
 const options=Array.from({length:12},(_,n)=>'<button aria-label="Illustration '+(n+1)+'" aria-pressed="'+(choice===n)+'" data-do="portrait:'+i+':'+n+'">'+illustration(n)+'</button>').join('')
 return '<div class="pad"><div class="profilepic">'+avatar(i)+'<b>'+esc(people[i])+'</b></div><p>Changes are private to this browser. Use photos you have permission to use.</p><div class="tags">'+action('studio:'+i,ic('sparkle',17)+(avatarAI?'Create with AI':'Create avatar'),'primary')+action('photo',ic('camera',17)+'Choose photo','outline')+action('portrait:'+i+':initials',ic('user',16)+'Initials','outline')+'</div><input type="file" hidden accept="image/jpeg,image/png,image/webp" data-photo="'+i+'" id="upload"><p>JPG, PNG or WebP up to 6 MB. Photos are cropped to a square.</p><h3>Illustrations</h3><div class="portraits">'+options+'</div>'+action('portrait:'+i+':reset','Restore default','outline compact')+'<p role="status" id="photoStatus"></p></div>'
}
function setPortrait(i,choice){
 const id=portraitKey(i)
 try{
  if(choice==='reset')localStorage.removeItem(key+id)
  else localStorage.setItem(key+id,JSON.stringify(choice))
 }catch{$('#photoStatus').textContent='Browser storage unavailable. Free some space and try again.';return}
 portraits.delete(id)
 render()
 show('avatar:'+i,true)
 $('#photoStatus').textContent=choice==='reset'?'Default restored.':'Avatar saved in this browser.'
 const next=$('.portraits [aria-pressed="true"]')||$('[data-do="photo"]')
 next?.focus({preventScroll:true})
}
async function loadPhoto(el){
 const file=el.files[0],status=$('#photoStatus')
 if(!file)return
 if(file.size>6*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)){
  status.textContent='Choose a JPG, PNG or WebP up to 6 MB.';el.value='';return
 }
 status.textContent='Preparing photo…'
 try{
  const img=new Image()
  img.src=await new Promise((ok,fail)=>{
   const reader=new FileReader()
   reader.onload=()=>ok(reader.result)
   reader.onerror=fail
   reader.readAsDataURL(file)
  })
  await img.decode()
  const canvas=document.createElement('canvas'),w=img.naturalWidth,h=img.naturalHeight,size=Math.min(w,h)
  canvas.width=canvas.height=180
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#eee';ctx.fillRect(0,0,180,180)
  ctx.drawImage(img,(w-size)/2,(h-size)/2,size,size,0,0,180,180)
  if(el.isConnected&&panel.open)setPortrait(+el.dataset.photo,canvas.toDataURL('image/jpeg',.9))
 }catch{status.textContent='This image could not be opened. Try another photo.';el.value=''}
}
function timeText(e){
 let m=Math.max(0,Math.floor((Date.now()-e.time)/60000))
 return m<1?'Just now':m<60?m+'m ago':m<1440?Math.floor(m/60)+'h ago':Math.floor(m/1440)+'d ago'
}
function state(s){return '<span class="state '+s.toLowerCase()+'">'+ic(shapes[s.toLowerCase()]?s.toLowerCase():'info',16)+esc(s)+'</span>'}
function action(a,txt,cls='',title=''){
 const toggle=['map','list','features','activity','queue','board','repoTab','builds','due','favourites'].includes(a.split(':')[0])
 const selected=cls.split(' ').some(v=>v==='selected'||v==='current')
 const attrs=toggle?'aria-pressed="'+selected+'"':a==='go:connections'&&selected?'aria-current="page"':''
 return `<button type="button" ${attrs} class="${cls}" data-do="${esc(a)}" ${title?'title="'+esc(title)+'" aria-label="'+esc(title)+'"':''}>${txt}</button>`}
let largeMap=false,buildFilter='All'
function navOverlay(open){
 document.body.classList.toggle('showmenu',open)
 $('.workspace').inert=open
 $('#mobile').inert=open
 if(open)$('#sidebar .onlymobile')?.focus()
 else if(!panel.open)$('header [data-do="sidebar"]')?.focus({preventScroll:true})
}
const html=document.documentElement
const smallScreen=()=>matchMedia('(max-width: 900px)').matches
html.dataset.theme=localRead('.appearance','light')
document.body.classList.toggle('folded',localRead('.folded',true))
const sidebarHint=$('#sidebarHint')
function hideSidebarHint(){sidebarHint.hidden=true}
function showSidebarHint(e){
 const button=e.target.closest('#sidebar button[aria-label]')
 if(!button||smallScreen()||!document.body.classList.contains('folded')||panel.open)return hideSidebarHint()
 const r=button.getBoundingClientRect()
 sidebarHint.textContent=button.getAttribute('aria-label')
 sidebarHint.hidden=false
 sidebarHint.style.top=Math.max(6,Math.min(innerHeight-sidebarHint.offsetHeight-6,r.top+(r.height-sidebarHint.offsetHeight)/2))+'px'
}
for(const event of ['mouseover','focusin'])$('#sidebar').addEventListener(event,showSidebarHint)
for(const event of ['mouseleave','focusout','click'])$('#sidebar').addEventListener(event,hideSidebarHint)
document.addEventListener('scroll',hideSidebarHint,true)
window.addEventListener('resize',hideSidebarHint)
function navItem(k,icon,title,n=0){
 const active=page===k&&(k!=='work'||boardFilter==='all')||k===boardFilter&&page==='work'
 return `<button data-do="go:${k}" title="${title}" aria-label="${title}" ${active?'aria-current="page"':''}>${ic(icon,18)}<span>${title}</span>${n?'<em>'+n+'</em>':''}</button>`
}
function sidebarRepos(){
 const activity=new Map()
 for(const e of events){
  if(!tracking(scopes[e.r])||!visible(e)||!(e.day>=0&&e.day<7))continue
  const stats=activity.get(e.r)||{count:0,last:0}
  stats.count++
  stats.last=Math.max(stats.last,e.time||0)
  activity.set(e.r,stats)
 }
 return [...activity.keys()].sort((a,b)=>activity.get(b).count-activity.get(a).count||
  activity.get(b).last-activity.get(a).last||repos[a][0].localeCompare(repos[b][0])).slice(0,5)
}
function shell(){
 hideSidebarHint()
 const mine=actionable().filter(isMine).length
 const side=$('#sidebar'),current=boardFilter!=='all'&&page==='work'?'Reading list':navs[page][1]
 const items=[['pulse','pulse','Team pulse'],['work','board','My work'],['pr','pr','Reviews',mine],['build','build','Builds']]
 side.innerHTML=`<div class="shead"><button data-do="go:pulse" class="brand" title="Branchview" aria-label="Branchview"><img alt="" width="32" height="32" src="logo.svg"><span>Branchview</span></button>${action('sidebar',ic('x'),'iconbtn onlymobile','Close sidebar')}</div>
 <div class="sbody">${action('search',ic('search',17)+'<span>Search</span><kbd>'+(/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K')+'</kbd>','find','Search and commands')}
 <nav aria-label="Workspace"><div class="caption">Workspace</div>
 ${items.map(v=>navItem(...v)).join('')}
 ${navItem('read','book','Reading list')}</nav>
 <div class="repoNav"><div class="caption">Repositories${action('repos',ic('sliders',15),'small','Manage repositories')}</div>
 ${stars.size?action('favourites',ic('star',17)+'<span>Favourites</span><em>'+stars.size+'</em>','repoitem favshortcut'+(source==='stars'?' current':''),'Favourites'):''}
 ${sidebarRepos().map(i=>action('openrepo:'+i,ic(repos[i][1],17)+'<span>'+esc(repos[i][0].split('/').at(-1))+'</span>'+(starred(i)?ic('star',15):scopes[i]==='watch'?ic('eye',15):''),'repoitem',repos[i][0])).join('')}
 ${action('repos',ic('folder',17)+'<span>All repositories</span><em>'+repos.length+'</em>','repoitem','All repositories')}</div></div>
 <div class="sfoot">${action('go:connections',ic('plug',17)+'<span>Connections</span>','slink'+(page==='connections'?' current':''),'Connections')}${action('demo',ic('clock',17)+'<span>Refresh settings</span>','slink','Refresh settings')}
 <button class="account" data-do="about" aria-label="Workspace details"><span class="accountico">${ic(live?'terminal':'layers',18)}</span><span><b>${live?'Local workspace':'Demo workspace'}</b><small>${tracked()} tracked ${tracked()===1?'repo':'repos'}</small></span>${ic('info',16)}</button></div>`
 for(const button of $$('#sidebar button[aria-label]'))button.removeAttribute('title')
 const time=last?last.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):''
 $('header').innerHTML=`<div class="crumbs">${action('sidebar',ic(smallScreen()?'menu':'panel',19),'iconbtn','Toggle sidebar')}<img alt="Branchview" class="onlymobile" src="logo.svg" width="26" height="26"><i></i><span>Workspace</span>${ic('right',14)}<b>${current}</b></div>
 <div class="tools"><span class="syncstamp">${busy?'Checking activity…':time?(cachedActivity?'Cached ':live&&!prOnly?'Full activity ':'Updated ')+time:'Not refreshed'}</span>
 <div class="syncgroup">${action('refresh',ic('refresh',15)+'<span>'+(live?'Refresh PRs':'Refresh')+'</span>',busy?'spinning':'',live?'Refresh PRs':'Refresh now')}${live&&!forcePRs?action('refresh:full','Full refresh','fullOnce','Full refresh'):''}${action('demo','<span>'+(cadence?cadence+' min':'Manual')+'</span>'+ic('down',14),'interval','Refresh interval')}</div>
 ${action('search',ic('search',19),'iconbtn onlymobile','Search')}
 ${action('theme',ic(html.dataset.theme==='dark'?'sun':'moon',18),'iconbtn','Switch colour theme')}
 <button id="bell" title="PR alerts" data-do="notifications" class="iconbtn"></button></div>`
 $('#mobile').innerHTML=items.map(([k,i,v,n])=>navItem(k,i,k==='pulse'?'Pulse':v,n)).join('')
 document.title=current+' · Branchview'
 counter()
}
function openPage(k){
 showArchive=false;boardQuery=''
 page=k==='read'?'work':k;dueFilter='all';featureLimit=8;briefLimit=5
 boardFilter=page==='work'&&k!=='work'?k:'all'
 queue='mine';filter='all';limit=10;buildFilter='All';largeMap=false
 if(live&&['pulse','pr'].includes(page)&&(!last||isStale())&&tracked()&&!busy&&!delayed&&!staleHost)refresh()
 render();$('#content').classList.remove('reveal');void $('#content').offsetWidth;$('#content').classList.add('reveal');window.scrollTo(0,0);$('#content').focus({preventScroll:true})
}
function headline(a){
 const label=page==='work'&&boardFilter!=='all'?'Reading list':navs[page][1]
 const filters=action('source',ic(source==='all'?'layers':source==='stars'?'star':source,16)+sources[source]+ic('down',14),'outline')+action('date',ic('calendar',16)+ranges[period]+ic('down',14),'outline')
 let top=page==='connections'?action('addRepos',ic('plus',17)+(live?'Add repositories':'Create local config'),'primary'):page==='work'?action(boardFilter==='read'?'new:0:read':'new',ic('plus',17)+(boardFilter==='read'?'Save a link':'Add card'),'primary'):
 page==='pr'&&queue!=='all'?action('date',ic('calendar',16)+ranges[period]+ic('down',14),'outline')+action('notifications',ic('bell',16)+'PR alerts','outline'):filters
 if(page==='work'&&boardFilter==='all')top=action('standup',ic('clipboard',17)+'Standup','outline')+top
 if(live&&canAdd)top=action('ask',ic('sparkle',17)+'Ask AI','outline')+top
 const sub=page==='connections'?'Check provider access, refresh costs and optional integrations.':page==='work'?({all:showArchive?'Restore a card to return it to its list.':tasks.length?'':'Start with a card and paste checklist items one per line.',read:'Save articles and videos to revisit on your board.'})[boardFilter]:
 page==='pr'?'Review requests, assignments and pull requests in watched repositories.':page==='build'?'Pipeline results across your tracked repositories.':''
 return `<div class="heading"><div><h1>${label}${live?'':'<small class="samplemark">Demo</small>'}</h1>${sub?'<p>'+sub+'</p>':''}</div><div class="controls">${top}</div></div>`
}
function spark(a,k,color){
 const n=12, now=last||new Date(), start=new Date(now),end=new Date(now)
 start.setHours(0,0,0,0)
 if(period===1){end.setTime(start.getTime());start.setDate(start.getDate()-1)}
 if(period===2)start.setDate(start.getDate()-6)
 const bins=Array.from({length:n},()=>new Set())
 const ts=a.map(e=>e.time)
 if(ts.length){start.setTime(Math.min(...ts));end.setTime(Math.max(...ts))}
 const stamp=e=>e.time
 for(const e of a)if(k==='people'||k===e.kind){
  const i=Math.min(n-1,Math.max(0,Math.floor(n*(stamp(e)-start)/Math.max(1,end-start))))
  bins[i].add(k==='people'?e.p:e.ref)
 }
 const max=Math.max(1,...bins.map(b=>b.size)),pts=bins.map((b,i)=>[i*9,31-26*b.size/max])
 let d='M'+pts[0].join(' ')
 for(let i=1;i<n;i++){
  const [x,y]=pts[i],q=pts[i-1]
  d+=' C '+(x-4.5)+' '+q[1]+' '+(x-4.5)+' '+y+' '+x+' '+y
 }
 return `<svg class="spark" viewBox="0 0 100 36" width="96" height="35" aria-hidden="true" style="color:${color}"><defs><linearGradient id="grad${k}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".21"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path d="${d} L 99 36 H0Z" fill="url(#grad${k})"/><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`
}
function metrics(a){
 const info=[['people','Contributors','var(--chart-1)'],['push',live?'Code changes':'Pushes','var(--chart-2)'],['pr','Pull requests','var(--chart-3)'],['build','Builds','var(--chart-4)']]
 return '<section class="metrics">'+info.map(([k,name,c])=>{
  if(prOnly&&['build','push'].includes(k))return action('demo','<span class="metaname">'+ic(k,16)+name+'</span><span class="pausedmetric">Paused · PR-only mode</span>','metric')
  const countHere=k==='people'?unique(a,'p').length:count(a,k)
  return action('metric:'+k,`<span class="metaname">${ic(k,16)}${name}</span><span class="metricdata"><b>${countHere}</b>${spark(a,k,c)}</span>`,'metric')
 }).join('')+'</section>'
}
function focusCard(full=false){
 let items=[]
 const failed=lastFailures(subset())
 const reviews=actionable().filter(isMine)
 for(const e of reviews)items.push(['event:'+e.ref,'pr','#8167eb',e.title,repos[e.r][0]+' #'+e.id+' · '+(e.reason||'Review requested')])
 for(const e of failed)items.push(['event:'+e.ref,'failed','#e45c57',e.title,repos[e.r][0]+' · Build failed'])
 const entry=([cmd,icon,c,title,meta])=>action(cmd,`<span class="flag" style="--c:${c}">${ic(icon,17)}</span><span><b>${esc(title)}</b><small>${esc(meta)}</small></span>`,'attentionrow')
 const rows=full?drawerRows(items,entry):items.slice(0,5).map(entry).join('')
 return `<section class="card attentioncard"><div class="cardtop"><h2>Needs attention <small>${items.length}</small></h2></div>
 ${rows||empty('No review or build issues in this snapshot.')}
 ${!full&&items.length>5?action('attention','View all '+items.length,'more'):''}</section>`
}
function activityCard(a){
 if(grouped.length>12)return '<section class="card activitycard"><div class="cardtop"><h2>Recent activity</h2>'+action('filter',types[filter]+ic('down',15),'outline compact')+'</div>'+feed(a.filter(e=>filter==='all'||e.kind===filter))+'</section>'
 return `<section class="card activitycard"><div class="cardtop"><h2>${tab==='features'?'Feature briefs':'Recent activity'}</h2><div class="switch">${action('features','Briefs',tab==='features'?'selected':'')}${action('activity','Feed',tab==='activity'?'selected':'')}</div></div>${tab==='features'?featureList(a):'<div class="filterbar">'+action('filter',types[filter]+ic('down',15),'outline compact')+'</div>'+feed(a.filter(e=>filter==='all'||e.kind===filter))}</section>`
}
const savedHidden=localRead('.mapHidden',[])
const mapHidden=new Set(Array.isArray(savedHidden)?savedHidden:[])
const savedRepos=localRead('.mapHiddenRepos',[])
const mapHiddenRepos=new Set(Array.isArray(savedRepos)?savedRepos:[])
const mapEvents=a=>a.filter(e=>!mapHidden.has(people[e.p])&&!mapHiddenRepos.has(repoKey(e.r)))
const tooLarge=a=>['p','t','r'].some(k=>unique(a,k).length>100)
function mapReposPanel(){
 const ids=unique(subset(),'r').sort((a,b)=>repoLeaf(a).localeCompare(repoLeaf(b)))
 return '<div class="pad"><p>Choose repositories to show in Map and List. Your tracking settings stay the same.</p>'+
 action('showAllRepos','Show all repositories','outline compact')+
 ids.map(i=>`<label class="mapPerson"><input type="checkbox" data-map-repo="${esc(repoKey(i))}" ${mapHiddenRepos.has(repoKey(i))?'':'checked'}><span>${esc(repoLeaf(i))}<small>${esc(sources[repos[i][1]])} · ${esc(repos[i][0])}</small></span></label>`).join('')+
 (ids.length?'':empty('No repositories in this view.'))+action('close','Done','primary')+'</div>'
}
function saveMapRepos(){
 if(!remember('.mapHiddenRepos',[...mapHiddenRepos]))toast('Repository changes apply to this tab only')
 render()
}
const repoLeaf=i=>repos[i][0].split('/').at(-1)
const mapTopic=i=>smartNames[i]||topicName(i).replace(/^Unassigned · [^/]+\//,'Unassigned · ')
function mapPeoplePanel(){
 const names=[...new Set([...subset().map(e=>people[e.p]),...mapHidden])].sort((a,b)=>a.localeCompare(b))
 return '<div class="pad"><p>Uncheck people to hide their activity in Map and List. This preference stays in this browser.</p>'+
 action('showAllPeople','Show everyone','outline compact')+
 names.map(name=>`<label class="mapPerson"><input type="checkbox" data-map-person="${esc(name)}" ${mapHidden.has(name)?'':'checked'}>${esc(name)}</label>`).join('')+
 (names.length?'':empty('No contributors in this view.'))+action('close','Done','primary')+'</div>'
}
function saveMapPeople(){
 if(!remember('.mapHidden',[...mapHidden]))toast('Contributor changes apply to this tab only')
 render()
}
document.addEventListener('change',e=>{
 const repo=e.target.dataset.mapRepo
 if(repo!==undefined){
  if(e.target.checked)mapHiddenRepos.delete(repo)
  else mapHiddenRepos.add(repo)
  saveMapRepos();return
 }
 const name=e.target.dataset.mapPerson
 if(name===undefined)return
 if(e.target.checked)mapHidden.delete(name)
 else mapHidden.add(name)
 saveMapPeople()
})
function mapCard(all){
 const a=mapEvents(all)
 const smart=smartMapTools(a)
 const hidden=new Set(all.filter(e=>mapHidden.has(people[e.p])).map(e=>e.p)).size
 const excluded=unique(all,'r').filter(i=>mapHiddenRepos.has(repoKey(i))).length
 const picker=action('mapPeople',ic('people',16)+'<span>People</span>'+(hidden?' '+hidden+' hidden':''),'outline compact mapPicker','Choose contributors shown on the work map')

 const repoPicker=action('mapRepos',ic('folder',16)+'<span>Repos</span>'+(excluded?' '+excluded+' hidden':''),'outline compact mapPicker','Choose repositories shown on the work map')
 const oversized=tooLarge(a)
 const current=oversized?'list':mode
 const notice=oversized&&mode==='map'?'<p class="mapLimit">Showing List. Narrow the filters to 100 or fewer people, features and repositories per column to see the map.</p>':''
 const contents=!a.length&&all.length?empty('No activity matches these filters. '+(hidden?action('showAllPeople','Show everyone','textlink'):'')+' '+(excluded?action('showAllRepos','Show all repositories','textlink'):'')):!a.length?empty(live&&!last?'Choose repositories in the sidebar and refresh to load the map.':'No activity in this view.'):current==='map'?map(a):compactList(hidden||excluded?featureGroups(groupByTopic(a)):grouped)
 return `<section class="card workmap${largeMap?' expanded':''}"><div class="cardtop"><h2>Work map ${action('info',ic('info',15),'small','How to read the work map')}</h2><div class="maptools">${picker}${repoPicker}${smart.button||''}<div class="switch">${['map','list'].map(m=>action(m,ic(m==='map'?'network':'list',16)+(m==='map'?'Map':'List'),current===m?'selected':'')).join('')}</div>${action('expand',ic(largeMap?'restore':'fullscreen',17),'iconbtn',largeMap?'Restore map':'Expand map')}</div></div>${smart.info||''}${notice}<div class="mapScroll" tabindex="0" role="region" aria-label="Work map activity">${contents}</div></section>`
}
function builds(a){
 const rows=a.filter(e=>e.kind==='build'),options=['All','Failed','Running','Passed']
 if(prOnly)return '<section class="card pad"><h3>Builds</h3>'+(forcePRs?'<p>This host allows PR-only refreshes.</p>':'<p>Load builds, commits and pull requests for '+esc(ranges[period])+'. Your next refresh will check PRs only.</p>'+action('refresh:full','Full refresh','primary'))+'</section>'
 return `<section class="card buildpage"><div class="cardtop"><div class="switch">${options.map(v=>action('builds:'+v,v+' '+rows.filter(e=>v==='All'||e.status===v).length,buildFilter===v?'selected':'')).join('')}</div></div>
 ${feed(rows.filter(e=>buildFilter==='All'||e.status===buildFilter))}</section>`
}
function render(){
 const scrolls=$$('.mapScroll,.board,.board .lane').map(el=>[el.scrollLeft,el.scrollTop])
 const active=document.activeElement
 const lastControl=active?.dataset?.do
 const selection=active?.id==='boardQuery'?[active.selectionStart,active.selectionEnd]:null
 const a=subset()
 shell()
 prepareFeatures(a)
 const content=page==='connections'?connections():page==='pulse'?dailyBrief()+metrics(a)+mapCard(a)+'<div class="lower">'+activityCard(a)+focusCard()+'</div>':page==='work'?board():page==='pr'?queues():builds(a)
 $('#content').innerHTML=headline(a)+syncReport()+content
 if(selection&&!panel.open){
  const field=$('#boardQuery')
  field?.focus({preventScroll:true})
  field?.setSelectionRange(...selection)
 }
 setMapFocus()
 $$('.mapScroll,.board,.board .lane').forEach((el,i)=>{
  if(scrolls[i])[el.scrollLeft,el.scrollTop]=scrolls[i]
 })
 draw()
 if(!panel.open&&lastControl&&!active.isConnected){
  const next=$$('[data-do]').find(el=>el.dataset.do===lastControl&&el.offsetWidth>0)
  if(next)next.focus({preventScroll:true})
 }
}
function featureList(a){
 const html=grouped.slice(0,briefLimit).map(({id:i,prs,who,where})=>{
 return action('node:t:'+i,`<span class="symbol" style="--c:${tint(i)}">${ic(symbols[i%4],19)}</span><span><b>${esc(topicName(i))}</b><small>${label(prs.length,'PR')} · ${label(who.length,'contributor')} · ${label(where.length,'repo')}</small><p>${esc(briefFor(i)?.summary)}</p></span>${ic('right')}`,'brief')
 }).join('')
 return html+(grouped.length>briefLimit?action('extraBriefs','Show more briefs','more'):'')||empty('No features for this filter.')
}
function featureDetail(t,matches){
 let prs=matches.filter(e=>e.kind==='pr'),merged=prs.filter(e=>e.status==='Merged').length
 let builds=matches.filter(e=>e.kind==='build'),latest=builds[0]
 const status=latest?'Latest build '+latest.status.toLowerCase()+' · '+repos[latest.r][0]:'No builds for this feature in this view'
 return `<div class="pad"><span class="featuretag" style="--tone:${tint(t)}">${esc(briefFor(t)?.source||(live?'Feature brief':'Sample feature brief'))}</span>
 <p>${esc(briefFor(t)?.summary)}</p>
 <b>Why these changes belong together</b><p>${esc(briefFor(t)?.why)}</p>
 <div class="tags">${relatedTags(matches,'t',t)}</div>
 <p>${label(prs.length,'PR')} · ${merged} merged · ${unique(matches,'r').length===1?'1 repository':unique(matches,'r').length+' repositories'}</p>
 ${prs.length?'<div class="progress"><div style="width:'+100*merged/prs.length+'%;background:'+tint(t)+'"></div></div>':''}
 <p>${esc(status)}</p>
 <div class="actionGroup">${latest?.status==='Failed'?action('event:'+latest.ref,'Inspect failed build','outline'):''}
 ${action('follow:'+t,'Add feature to My work','primary')}${prs.length&&(!live||prs.some(e=>eligible.has(e.r)))?action('pickPRs:'+t,'Regroup PRs','outline'):''}</div>
 </div><h4>${ranges[period]} · ${sources[source]} · ${matches.length} updates</h4>`
}
function empty(s){return '<div class="empty">'+s+'</div>'}
function entity(k,i,a){
 let related=a.filter(e=>e[k]===i),b=related.find(e=>e.kind==='build')
 if(k==='p')return avatar(i)+'<b data-short="'+esc(people[i].split(' ')[0])+'">'+esc(people[i])+'</b>'
 if(k==='t')return `<span class="symbol">${ic(symbols[i%4],22)}</span><span><b>${esc(mapTopic(i))}</b><small data-short="${label(count(related,'pr'),'PR')}">${label(count(related,'push'),live?'change':'push')} · ${label(count(related,'pr'),'PR')}</small></span>`
 return ic(repos[i][1],26)+'<span title="'+esc(repos[i][0])+'"><b>'+esc(repoLeaf(i))+'</b><small>'+(b?state(b.status):'No build')+'</small></span>'
}
function map(a){
 const ids=['p','t','r'].map(k=>unique(a,k))
 const h=Math.max(largeMap?innerHeight-190:322,ids[0].length*47,ids[1].length*64,ids[2].length*64)
 return `<div class="graph" style="--height:${h}px"><svg class="wires" aria-hidden="true"></svg>${['p','t','r'].map((k,j)=>`<div class="col ${k}"><div class="clabel">${['Contributors','Features','Repositories'][j]} <span>${ids[j].length}</span></div><div class="nodes">${ids[j].map(i=>`<button class="node" style="--c:${tint(i)}" data-node="${k+i}" data-do="node:${k}:${i}">${entity(k,i,a)}</button>`).join('')}</div></div>`).join('')}</div>`
}
function draw(){
 const host=$('.graph');if(!host)return
 const frame=host.getBoundingClientRect(),links=new Map()
 for(const {p,t,r} of mapEvents(subset())){
  links.set('p'+p+'t'+t,['p'+p,'t'+t,t])
  links.set('t'+t+'r'+r,['t'+t,'r'+r,t])
 }
 const pairs=[...links.values()]
 const boxes=new Map($$('.graph .node').map(el=>[el.dataset.node,el.getBoundingClientRect()]))
 const adjacent=[new Map(),new Map()]
 for(const pair of pairs)for(const j of [0,1]){
  const group=adjacent[j]
  if(!group.has(pair[j]))group.set(pair[j],[])
  group.get(pair[j]).push(pair[1-j])
 }
 for(const side of adjacent)for(const group of side.values())group.sort((a,b)=>boxes.get(a).top-boxes.get(b).top)
 function end(n,j,other){
  const b=boxes.get(n),group=adjacent[j].get(n)
  const dy=(group.indexOf(other)-(group.length-1)/2)*Math.min(14,(b.height-16)/group.length)
  return [(j?b.left:b.right)-frame.left,b.top-frame.top+b.height/2+dy]
 }
 $('.wires').innerHTML=pairs.map(([l,r,t],i)=>{
  let [x,y]=end(l,0,r),[u,v]=end(r,1,l),dx=(u-x)*.5
  const d=`M ${x} ${y} C ${x+dx} ${y} ${u-dx} ${v} ${u} ${v}`
  return `<g data-l="${l}" data-r="${r}" style="color:${tint(t)}"><path d="${d}" class="thread"/><path d="${d}" pathLength="100" class="beam" style="animation-delay:-${(i*.37).toFixed(2)}s"/><circle cx="${x}" cy="${y}" r="3.2"/><circle cx="${u}" cy="${v}" r="3.2"/></g>`
 }).join('')
}
function highlight(node){
 $('.graph')?.classList.toggle('tracing',!!node)
 const matches=mapEvents(subset()).filter(e=>!node||node[0]+e[node[0]]===node)
 const linked=new Set(matches.flatMap(e=>['p'+e.p,'t'+e.t,'r'+e.r]))
 $$('.node').forEach(el=>el.classList.toggle('dim',!linked.has(el.dataset.node)))
 const edges=new Set(matches.flatMap(e=>['p'+e.p+'t'+e.t,'t'+e.t+'r'+e.r]))
 $$('.wires g').forEach(el=>el.classList.toggle('dim',!!node&&!edges.has(el.dataset.l+el.dataset.r)))
}
function feed(a){return a.length?a.slice(0,limit).map(row).join('')+(a.length>limit?action('more','Show more','more'):''):empty('No matching activity.')}
const verbs={push:live?'committed':'pushed',pr:live?'updated':'opened',build:'triggered'}
function row(e){
 const [repo,src]=repos[e.r],verb=e.pushed?'pushed':e.kind==='pr'?'· '+(e.status==='Review requested'?'Open':esc(e.status)):verbs[e.kind]
 return action('event:'+e.ref,`${avatar(e.p)}<span class="ecopy"><span class="headline"><b>${esc(people[e.p])}</b> ${verb} ${e.kind==='pr'?'PR #'+esc(e.id):e.kind==='build'?'build #'+esc(e.id):''} ${e.kind==='push'?'to':'in'} <b>${esc(repo)}</b></span>
 <span class="detail">${ic(e.status==='Merged'?'merge':e.kind,16)}<span>${esc(e.title)}</span>${e.kind==='build'?state(e.status):''}</span></span><time>${timeText(e)}</time>`,'event')
}
let panelTrail=[],drawerPage=0
const drawerSize=50
function drawerRows(items,format,message=''){
 drawerPage=Math.max(0,Math.min(drawerPage,Math.ceil(items.length/drawerSize)-1))
 if(!items.length)return message?empty(message):''
 const start=drawerPage*drawerSize,end=Math.min(items.length,start+drawerSize)
 const rows=items.slice(start,end).map(format).join('')
 if(items.length<=drawerSize)return rows
 const previous=start?action('rowPage:prev',ic('back',15)+'Previous','textlink'):'<span></span>'
 const next=end<items.length?action('rowPage:next','Next'+ic('right',15),'textlink'):'<span></span>'
 const range=(start+1)+'–'+end+' of '+items.length
 const pager=where=>'<nav class="cardtop" aria-label="'+where+' pagination">'+previous+'<small '+(where==='Top'?'tabindex="-1" class="pagerange"':'')+'>'+range+'</small>'+next+'</nav>'
 return '<div class="pagedrows">'+pager('Top')+rows+pager('Bottom')+'</div>'
}
function relatedTags(matches,key,id){
 const peopleList=key==='t'
 const ids=unique(matches,peopleList?'p':'t')
 const tags=ids.slice(0,8).map(i=>peopleList?action('node:p:'+i,avatar(i)+esc(people[i]),'who'):action('node:t:'+i,esc(topicName(i)),'outline compact')).join('')
 return tags+(ids.length>8?action('related:'+key+':'+id,'All '+ids.length+(peopleList?' contributors':' features'),'textlink'):'')
}
const panel=$('#drawer'),menu=$('#menu')
function toast(s){$('#toast').textContent=s;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').textContent='',3200)}
function popup(btn,which){
 if(!menu.hidden&&menu.dataset.name===which){menu.hidden=true;return}
 let opts=which==='date'?ranges:which==='filter'?types:sources
 menu.innerHTML=Object.entries(opts).filter(([k])=>k!=='stars'||stars.size).map(([k,v])=>action('select:'+which+':'+k,(which==='source'?ic(k==='all'?'layers':k==='stars'?'star':k):'')+v+(String(({date:period,filter,source})[which])===k?ic('check',16):''))).join('')
 menu.dataset.name=which;menu.hidden=false
 const rect=btn.getBoundingClientRect()
 menu.style.left=Math.max(8,rect.right-menu.offsetWidth)+'px'
 menu.style.top=(rect.bottom+menu.offsetHeight+8<innerHeight?rect.bottom+6:rect.top-menu.offsetHeight-6)+'px'
 menu.querySelector('button')?.focus({preventScroll:true})
}
function show(cmd,again=false){
 if(['aiResult','reviewAI','pickPRs','nameGroup','apiPreview'].includes(cmd)&&!analysis)return
 if(!again){
  if(stack.length&&panel.open){
   const alertIndex=stack.at(-1)==='notifications'?$$('#drawer .reviewrow').findIndex(el=>el.dataset.do===cmd):-1
   panelTrail.push({top:panel.scrollTop,query:$('#query')?.value,focus:document.activeElement?.dataset.do,drawerPage,analysis,alertIndex})
  }
  drawerPage=0
  stack.push(cmd)
 }
 const [type,a,b]=cmd.split(':')
 let title='',body='',focus=''
 if(type==='repoDetail'){
  title=esc(repos[a][0])
  const matches=events.filter(e=>visible(e)&&e.r==a&&e.day>=0&&e.day<7)
  body='<p>'+sources[repos[a][1]]+' · '+ranges[period]+' · '+(scopes[a]==='watch'?'Watching PRs':'Brief only')+'</p>'+(!last&&live?action('go:pulse','Load team activity','primary'):drawerRows(matches,row,'No recent events.'))
 }
 if(type==='node'){
  let matches=subset().filter(e=>e[a]==b)
  title=esc(a==='t'?mapTopic(b):a==='p'?people[b]:repos[b][0])
  if(a==='t')body=featureDetail(Number(b),matches)
  else body='<div class="summary">'+entity(a,+b,matches)+(a==='p'?action('avatar:'+b,ic('camera',16)+'Edit avatar','outline compact'):'')+'</div><p>'+ranges[period]+' · '+sources[source]+'</p><div class="tags">'+relatedTags(matches,a,b)+'</div>'
  body+=drawerRows(matches,row)
 }
 if(type==='related'){
  const peopleList=a==='t'
  const matches=subset().filter(e=>e[a]==b)
  title=peopleList?'Contributors':'Features'
  body=drawerRows(unique(matches,peopleList?'p':'t'),i=>peopleList?action('node:p:'+i,avatar(i)+esc(people[i]),'event'):action('node:t:'+i,esc(topicName(i)),'event'),'No matching activity.')
 }
 if(type==='event'){
  const e=events.find(e=>visible(e)&&e.ref===a)
  if(!e){toast('This item is outside the current snapshot.');return}
  if(e.kind==='pr'){markRead(e);counter()}
  const [repo,src]=repos[e.r],task=tasks.find(t=>t.ref===a)
  title=({pr:'Pull request #',push:live&&!e.pushed?'Commit ':'Push ',build:'Build #'})[e.kind]+esc(e.id)
  body=`<div class="pad"><p>${ic(src)} ${sources[src]} / ${esc(repo)}</p><h3>${esc(e.title)}</h3>
  <p>${action('node:p:'+e.p,avatar(e.p)+esc(people[e.p]),'who')} · ${timeText(e)}</p>
  ${e.status?(e.kind==='build'?state(e.status):'<b>'+esc(e.status)+'</b>'):''}
  <p>${esc(topicName(e.t))}${e.branch?' · '+esc(e.branch):''}</p>
  ${e.description?'<p>'+esc(e.description)+'</p>':''}
  <div class="actionGroup">${task?action('edit:'+task.id,ic('work')+'Saved in My work','outline'):action('add:'+a,ic('plus')+'Add to My work','primary')}
  ${e.url&&/^https:\/\/(github\.com|bitbucket\.org)\//.test(e.url)?'<a rel="noreferrer" target="_blank" class="outline" href="'+esc(e.url)+'">View on '+sources[src]+'</a>':''}</div></div>
  <h4>Other activity on this feature</h4>${events.filter(o=>visible(o)&&o.t===e.t&&o!==e).slice(0,6).map(row).join('')||empty('No other items yet.')}`
 }
 if(type==='search'){title='Search and commands';body='<div class="qbox">'+ic('search',21)+'<input type="text" autocomplete="off" id="query" aria-label="Search" placeholder="Search tasks, PRs, people or commands…"><kbd>Esc</kbd>'+action('close',ic('x',18),'iconbtn','Close search')+'</div><div id="results">'+searchItems('')+'</div>';focus='#query'}
 if(type==='metric'){
   title=({people:'Contributors',push:live?'Code changes':'Pushes',pr:'Pull requests',build:'Builds'})[a]
   const matches=subset()
   const items=a==='people'?unique(matches,'p'):matches.filter(e=>e.kind===a)
   const format=a==='people'?i=>action('node:p:'+i,avatar(i)+esc(people[i]),'event'):row
   body='<p>'+ranges[period]+' · '+sources[source]+' · Charts use 12 intervals between the first and last updates.</p>'+drawerRows(items,format,'No matching activity.')
 }
 if(type==='about'){title=live?'Local workspace':'Demo workspace';body='<div class="pad"><p>'+(live?'Your board is stored on the host. Repository data loads when you refresh.':'This workspace uses sample activity. Refresh simulates a new pull request. Your demo cards stay in this browser.')+'</p><p>'+tracked()+' tracked repositories out of '+repos.length+'</p>'+action('repos','Manage repositories','outline')+'</div>'}
 if(type==='attention'){title='All items';body=focusCard(true)}
 panel.classList.toggle('palette',type==='search')
 if(type==='wizard'&&live&&canAdd){title='Setup wizard';body=wizardPanel()}
 const extra=panelContent(type,a)
 if(extra)[title,body]=extra
 if(type==='new'||type==='edit'){
  let t=type==='edit'?tasks.find(t=>t.id==a):null,e=events.find(e=>visible(e)&&e.ref===t?.ref)
  title=t?'Edit card':'New card'
  body=editor(t,type==='new'&&a!==undefined&&b!=='read'?+a:boardLists().indexOf('To do'),b==='read'||boardFilter==='read')+(e?'<h4>Linked activity</h4>'+row(e):'')
  if(t?.feature && subset().some(ev=>topicName(ev.t)===t.feature))body+='<div class="pad">'+action('node:t:'+subset().find(ev=>topicName(ev.t)===t.feature).t,'Open feature brief','outline')+'</div>'
  focus='#name'
 }
 if(type==='mapRepos'){title='Work map repositories';body=mapReposPanel()}
 if(type==='mapPeople'){title='Work map contributors';body=mapPeoplePanel()}
 if(type==='info'){
  title='Reading the work map'
  body='<div class="pad"><h3>Follow a line</h3><p>Each colour represents a feature. Select a contributor, topic or repository to inspect its activity for this period. Each repository shows its latest build in the selected period.</p><p>Switch to List to see the people and repositories for each feature together.</p><h3>Plan your day</h3><p>Open an activity and select Add to My work. Mark it done when you finish. Your checklist is personal and does not change repository data.</p><p>'+(live?'Feature briefs use the full seven-day snapshot. The evidence below each brief uses your current filters. Grouping uses local rules or your configured model. The snapshot covers recent items only.':'Feature briefs describe the whole feature. Counts use the current filters. All people, briefs and events are examples. Use Refresh to step through new activity.')+'</p></div>'
 }
 panel.innerHTML=`<div class="cardtop">${stack.length>1?action('back',ic('back'),'iconbtn','Previous panel'):''}<h2 id="paneltitle">${title}</h2>${action('close',ic('x',22),'iconbtn','Close')}</div>${body}`
 if(!panel.open)panel.showModal()
 if(cmd==='setup:ai'||type==='studio'&&avatarAI)readUsage()
 if(cmd==='setup:phone')phoneAction('status')
 if(cmd==='setup:updates')showBackupStatus()
 if(cmd==='standup'&&insightsEnabled())openStandup()
 if(cmd==='ask')askPanelOpened()
 panel.scrollTop=0;if(focus)$(focus).focus();else $('#drawer .cardtop button')?.focus({preventScroll:true})
}
panel.addEventListener('close',()=>{
 if(!panel.open){
  clearTimeout(phonePoll)
  const box=$('#phonePanel')
  if(box)box.replaceChildren()
 }
})
panel.addEventListener('close',()=>{if(!panel.open){const wizard=$('#wizardBox');if(wizard)wizard.remove();const secret=$('#oauthSecret');if(secret)secret.value='';const token=$('#providerToken');if(token)token.value='';stack=[];panelTrail=[];analysis=null;applyDelayed()}})
function canDismissCard(){
 return !$('#taskform')?.dataset.modified||confirm('Discard unsaved changes to this card?')
}
panel.oncancel=e=>{if(!canDismissCard())e.preventDefault()}
function outsideDrawer(e){
 const r=panel.getBoundingClientRect()
 return e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom
}
let pressedInside=false
document.addEventListener('pointerdown',e=>{pressedInside=panel.open&&!outsideDrawer(e)},true)
function dismissOutside(e){
 if(!panel.open||e.detail===0||pressedInside||!outsideDrawer(e))return
 e.preventDefault()
 e.stopImmediatePropagation()
 if(canDismissCard())panel.close()
}
document.addEventListener('click',dismissOutside,true)
panel.oninput=e=>{
 if(e.target.form?.id==='taskform')e.target.form.dataset.modified='1'
 if(e.target.id==='url')e.target.setCustomValidity('')
 if(e.target.id==='repoQuery'){repoQuery=e.target.value;repoLimit=50;$('#repoRows').innerHTML=repoRows();return}
 if(e.target.id!=='query')return
 const q=e.target.value.trim().toLowerCase()
 $('#results').innerHTML=searchItems(q)
}
function searchItems(q){
 const cmds=[['go:connections','plug','Connections'],['standup','clipboard','Standup summary'],['go:pulse','pulse','Team pulse'],['go:work','board','My work'],['go:pr','pr','Reviews'],['go:build','build','Builds'],['go:read','book','Reading list'],['new','plus','Add a card'],['repos','folder','Manage repositories'],['ai','sparkle','AI brief'],['theme','moon','Switch colour theme'],['demo','clock','Refresh settings']]
 const links=cmds.filter(c=>c[2].toLowerCase().includes(q)).map(([cmd,icon,label])=>action(cmd,ic(icon,17)+label,'qitem')).join('')
 const cards=tasks.filter(t=>q&&!t.archived&&cardText(t).includes(q)).slice(0,6).map(t=>action('edit:'+t.id,ic('work',16)+esc(t.title),'qitem')).join('')
 const evts=q?events.filter(e=>visible(e)&&[people[e.p],topicName(e.t),repos[e.r][0],sources[repos[e.r][1]],e.title,'#'+e.id,e.status,e.branch].join(' ').toLowerCase().includes(q)).slice(0,40).map(row).join(''):''
 return ((links?'<h4>Commands</h4>'+links:'')+(cards?'<h4>My work</h4>'+cards:'')+(evts?'<h4>Activity</h4>'+evts:''))||empty('No matching items.')
}
panel.onsubmit=e=>{
 e.preventDefault()
 if(e.target.id==='claudeForm'){saveClaude();return}
 if(e.target.id==='newList'){arrangeList('new');return}
 if(e.target.id==='manualForm'){manualGrouping();return}
 if(e.target.id==='wizardForm'){wizardAction('verify');return}
 if(e.target.id==='oauthForm'){oauthAction('begin');return}
 if(e.target.id==='providerForm'){connectProvider(e.target);return}
 if(e.target.id==='addReposForm'){addRepositories(e.target);return}
 if(e.target.id==='resolveCards'){resolveCards(e.target);return}
 const name=$('#name').value.trim()
 if(!name){$('#name').focus();return}
 const t=tasks.find(t=>t.id==e.target.dataset.id)
 const input=$('#url')
 if(input.value.trim()&&!validHttps(input.value.trim())){
  input.setCustomValidity('Use an HTTPS link without a username or password.')
  input.reportValidity()
  return
 }
 const extraFields=readExtras()
 if(!extraFields)return
 const field={...extraFields,title:name,url:$('#url').value.trim()}
 const {id,lane,type}=e.target.dataset
 if(id&&!t){toast('This card no longer exists.');return}
 if(!t){
  if(tasks.length>=2500){toast('This board can hold 2,500 cards.');return}
  Object.assign(field,{id:nextCardId(),type:type||'Task',priority:field.priority||'P3',due:'',note:''})
  setColumn(field,boardLists().includes(lane)?lane:'To do')
  tasks.unshift(field)
 }
 const card=t?Object.assign(t,field):field
 const chosen=$('#cardList')?.value
 if(t&&chosen&&boardLists()[+chosen]&&columnOf(t)!==boardLists()[+chosen]){
  setColumn(t,boardLists()[+chosen])
  delete t.position
 }
 boardQuery='';showArchive=false
 if(boardFilter==='read'&&card.type!=='Read')boardFilter='all'
 if(!t&&!dueNow(card))dueFilter='all'
 panel.close();render();save('Card saved')
 if(page==='work'){
  if(dueFilter==='today'&&!dueNow(card))focusDueFilter()
  else $('[data-do="edit:'+card.id+'"]')?.focus()
 }
}
document.onclick=e=>{
 const btn=e.target.closest('button')
 if(!btn){menu.hidden=true;return}
 if(btn.type==='submit'&&btn.closest('form'))return
 const cmd=btn.dataset.do||'', [op,a,b]=cmd.split(':')
 if(['source','date','filter'].includes(op)){popup(btn,op);return}
 menu.hidden=true
 if(handleBoardAction(op,a,b,btn))return
 if(op==='phone'){phoneAction(a);return}
 if(op==='browseSaved'){
  const row=details[providerName(a)]?.urls?.[+b]
  if(!row?.browse)return
  const url=$('#'+a+'Url')?.value.trim()
  if(!$('#wizardBox'))show('wizard')
  wizardAction('verify',{[a]:{savedUrl:row.url,url:url||''}})
  return
 }
 if(op==='wizardPick'){updateWizardChoices(a);return}
 if(op==='wizard'){if(!a||a==='again')show('wizard',!!a);else wizardAction(a);return}
 if(op==='oauth'){oauthAction(a,btn);return}
 if(op==='providerChange'||op==='providerDisconnect'){manageProvider(op,a,btn);return}
 if(op==='hostBackup'){createHostBackup(btn);return}
 if(['portability','setup','addRepos','recover','conflict','standup','report','changes'].includes(op)){show(cmd);return}
 if(insightAction(op,a,btn)||askAction(op,a,b,btn)||analysisAction(op,a,b,btn))return
 if(op==='reload'){location.reload();return}
 if(op==='retry'){panel.close();pending.error='';save('Changes saved');return}
 if(op==='backup'){backup();return}
 if(op==='dismissChanges'){lastDiff=null;render();return}
 if(op==='extraFeatures'){featureLimit+=8;render();return}
 if(op==='extraBriefs'){briefLimit+=5;render();return}
 if(op==='sidebar'){
  if(smallScreen())navOverlay(!document.body.classList.contains('showmenu'))
  else{document.body.classList.toggle('folded');remember('.folded',document.body.classList.contains('folded'));draw()}
  return
 }
 if(document.body.classList.contains('showmenu'))navOverlay(false)
 if(op==='favourites'){source=source==='stars'?'all':'stars';openPage('pulse');return}
 if(op==='theme'){if(panel.open)panel.close();html.dataset.theme=html.dataset.theme==='light'?'dark':'light';remember('.appearance',html.dataset.theme);render();return}
 if(op==='go'||btn.dataset.nav){if(panel.open)panel.close();openPage(a||btn.dataset.nav);return}
 if(op==='mapPeople'||op==='mapRepos'){show(cmd);return}
 if(op==='showAllRepos'){mapHiddenRepos.clear();saveMapRepos();if(panel.open)show('mapRepos',true);return}
 if(op==='showAllPeople'){mapHidden.clear();saveMapPeople();if(panel.open)show('mapPeople',true);return}
 if(op==='expand'){largeMap=!largeMap;render();$('.maptools .iconbtn')?.focus({preventScroll:true});return}
 if(op==='openrepo'){
  show('repoDetail:'+a);return
 }
 if(op==='builds'){buildFilter=a;limit=10}
 if(op==='repos'){repoTab='all';repoQuery='';repoLimit=50}
 if(op==='about'||op==='metric'||op==='attention'){show(cmd);return}
 if(op==='queue'){queue=a;page='pr';limit=12}
 if(op==='star'){const i=+a;changeScope(i,tracking(scopes[i])?scopes[i]:'brief',!starred(i));return}
 if(op==='studio'){show(cmd);return}
 if(['generate','shuffle','localAvatar'].includes(op)){designAvatar(op==='shuffle',op==='localAvatar');return}
 if(op==='apply'){
  const spec=JSON.parse(btn.dataset.spec)
  if(validDesign(spec)){stack.pop();panelTrail.pop();setPortrait(+a,spec)}
  return
 }
 if(op==='photo'){$('#upload').click();return}
 if(op==='portrait'){setPortrait(+a,isNaN(+b)?b:+b);return}
 if(op==='repoMore'){repoLimit+=50;$('#repoRows').innerHTML=repoRows();$$('#repoRows select')[repoLimit-50]?.focus();return}
 if(op==='repoTab'){repoLimit=50;repoTab=a;show('repos',true);return}
 if(op==='due'){dueFilter=a;render();focusDueFilter();return}
 if(op==='refresh'){if(panel.open)panel.close();refresh(a==='fresh',a==='full');return}
 if(op==='clear'){for(const e of notices())read[noticeId(e)]=Date.now();storeRead();counter();show('notifications',true);return}
 if(op==='copy'){
  const field=document.getElementById(a)
  field.select()
  if(navigator.clipboard)navigator.clipboard.writeText(field.value).then(()=>btn.textContent='Copied').catch(()=>btn.textContent='Select and copy the text')
  else btn.textContent='Select and copy the text'
  return
 }
 if(op==='cadence'){cadence=Number(a);remember('.interval',cadence);panel.close();scheduleNext()}
 if(['avatar','repos','ai','learn','node','related','event','new','edit','demo','search','notifications','info'].includes(op)){show(cmd);return}
 if(op==='rowPage'){
  drawerPage+=a==='next'?1:-1
  show(stack.at(-1),true)
  const range=$('#drawer .pagerange')
  range?.focus({preventScroll:true})
  range?.scrollIntoView({block:'center'})
  return
 }
 if((op==='back'||op==='close')&&!canDismissCard())return
 if(op==='back'){
  const prior=panelTrail.pop()
  drawerPage=prior?.drawerPage??0
  analysis=prior?.analysis??null
  stack.pop();show(stack.at(-1),true)
  if(prior?.query!==undefined&&$('#query')){$('#query').value=prior.query;$('#results').innerHTML=searchItems(prior.query.trim().toLowerCase())}
  panel.scrollTop=prior?.top||0
  if(prior?.alertIndex>=0){
   const rows=$$('#drawer .reviewrow')
   const target=drawerPage===prior.drawerPage&&rows[prior.alertIndex]||rows.at(-1)
   target?.focus()
  }else if(prior?.focus)$$('#drawer [data-do]').find(el=>el.dataset.do===prior.focus)?.focus({preventScroll:true})
  return
 }
 if(op==='close'){panel.close();return}
 if(op==='map'||op==='list'){
  mode=op
  if(op==='map'&&tooLarge(mapEvents(subset())))toast('Narrow the date, source or repository selection for the map.')
 }
 if(op==='features'||op==='activity')tab=op
 if(op==='follow'){
  const title='Follow up on '+topicName(+a)
  const existing=tasks.find(t=>t.title===title&&!t.done)
  if(existing){show('edit:'+existing.id);return}
  tasks.unshift({title,id:nextCardId(),done:false,type:'Feature',feature:topicName(+a)})
  panel.close();save('Added to My work')
 }
 if(op==='more')limit+=12
 if(op==='select'){
  if(a==='source')source=b
  if(a==='date'&&period!==Number(b)){
   period=Number(b)
   if(live){
    remember('.period',period)
    if(busy)rangePending=true
    else if(page!=='build'||!prOnly)refresh()
   }
  }
  if(a==='filter')filter=b
  limit=6;featureLimit=8;briefLimit=5
 }
 if(op==='check'){let t=tasks.find(t=>t.id==a);t.done=!t.done;t.lane=t.done?'Done':'To do';save()}
 if(op==='add'){
  const evt=events.find(e=>visible(e)&&e.ref===a)
  if(!evt)return
  if(!tasks.some(t=>t.ref===a))tasks.unshift({title:((evt.kind==='pr'?'Review ':evt.kind==='build'?'Check ':'Follow up on ')+evt.title).slice(0,2048),ref:a,id:nextCardId(),done:false,type:evt.kind==='pr'?'Review':evt.kind==='build'?'Build':'Task',sourceRepo:repoKey(evt.r),sourceUrl:validHttps(evt.url,true)?evt.url:''})
  panel.close();save('Added to My work')
 }
 if(op==='delete'){
  if(!btn.dataset.confirm){btn.dataset.confirm='yes';btn.textContent='Confirm removal';return}
  removeTask(+a);panel.close();save('Card removed')
 }
 render()
 if(op==='delete'&&page==='work'&&dueFilter==='today')focusDueFilter()
}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!panel.open){
   hideSidebarHint()
   if(!menu.hidden){$('[data-do="'+menu.dataset.name+'"]')?.focus({preventScroll:true});menu.hidden=true}
   if(document.body.classList.contains('showmenu'))navOverlay(false)
   if(largeMap){largeMap=false;render();$('.maptools .iconbtn')?.focus()}
 }
 if(panel.open&&panel.classList.contains('palette')&&['ArrowDown','ArrowUp','Enter'].includes(e.key)){
  const opts=$$('#results button')
  if(e.key==='Enter'){if(e.target.id==='query'){e.preventDefault();opts[0]?.click()}return}
  e.preventDefault()
  let idx=opts.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)
  if(idx<0)$('#query').focus();else opts[idx]?.focus()
 }
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(!panel.open){if(document.body.classList.contains('showmenu'))navOverlay(false);show('search')}}
})
for(const event of ['mouseover','focusin','mouseout','focusout'])document.addEventListener(event,e=>{
 const n=e.target.closest('.node');if(n&&!n.contains(e.relatedTarget))highlight(['mouseover','focusin'].includes(event)?n.dataset.node:null)
})
window.addEventListener('resize',()=>{menu.hidden=true;draw()})
matchMedia('(max-width: 900px)').addEventListener('change',()=>{navOverlay(false);shell();draw()})
window.addEventListener('scroll',()=>menu.hidden=true)
document.fonts.ready.then(draw)
let busy=false
async function api(path,body){
 const response=await fetch('/'+path,{cache:'no-store',headers:hostHeaders(),...(body?{method:'POST',body:JSON.stringify(body)}:{})})
 if(response.status===412)hostChanged()
 if(!response.ok)throw new Error(String(response.status))
 return response.json()
}
async function start(){
 if(live){
  const savedPeriod=localRead('.period',0)
  if(Number.isInteger(savedPeriod)&&ranges[savedPeriod])period=savedPeriod
  people=[];repos=[];topics=[];events=[];types.push='Code changes'
  $('main').innerHTML=empty('Opening your workspace…')
  try{
   const meta=await api('catalog')
   applyCatalog(meta)
   page='work'
   await loadBoard(true)
   watchCards()
  }catch{$('main').innerHTML=empty('Could not open your board. Check the server and local settings. ')+action('reload','Try again','outline');return}
 }else{setupSample();upgradeReadMarkers();restoreNames()}
 render();updateSaveState();scheduleNext()
 if(live&&canAdd&&['#setup','#ask','#phone','#claude'].includes(window.location?.hash)){
  const target=window.location.hash==='#claude'?'setup:claude':window.location.hash==='#phone'?'setup:phone':window.location.hash==='#ask'?'ask':'wizard'
  window.history.replaceState(null,'',window.location.pathname+window.location.search)
  show(target)
 }

}
start()
