'use strict'
let hostId='',staleHost=false,refreshFailed=false
function hostHeaders(){
 const headers={'X-Branchview':'1'}
 if(hostId)headers['X-Branchview-Host']=hostId
 return headers
}
function hostChanged(){
 if(staleHost)return
 staleHost=true
 clearTimeout(schedule)
 testResult=null
 delayed=null
 cadence=0
 avatarAI=aiEnabled=false
 if(last||repos.length||tasks.length)render()
}
let details={},canAdd=false,coverage={},catalogRevision='',forcePRs=false
let loadedSelection='',repoQuery='',featureLimit=8,briefLimit=5,delayed=null,lastDiff=null
const selectionStamp=()=>JSON.stringify([catalogRevision,prOnly,scopes.map(s=>tracking(s)?1:s)])
const providerIds=src=>repos.map(([,provider],i)=>provider===src&&tracking(scopes[i])?i:-1).filter(i=>i>=0)
const isStale=()=>live&&last&&loadedSelection!==selectionStamp()
const setupIcons={updates:'download',gh:'gh',bb:'bb',ai:'sparkle',sessions:'terminal',phone:'laptop'}
function applyCatalog(meta){
 if(hostId&&hostId!==meta.host){hostChanged();throw new Error('412')}
 hostId=meta.host
 testResult=null
 refreshFailed=false
 repos=meta.repos
 recent=meta.recent||[]
 details=meta.connections||{}
 canAdd=meta.canAdd
 catalogRevision=meta.revision
 forcePRs=meta.prOnly
 aiSettingsState=meta.aiSettings
 eligible=new Set(meta.eligible)
 aiEnabled=meta.ai
 avatarAI=meta.avatarAI
 initScopes(meta.scopes)
 if(!stars.size&&source==='stars')source='all'
}
function connectionLabel(src){
 if(!live)return ['Sample data','sample']
 if(staleHost)return ['Restarted','caution']
 if(!providerIds(src).length)return ['No tracked repos','idle']
 if(busy)return ['Refreshing','idle']
 if(isStale())return ['Refresh needed','idle']
 if(refreshFailed)return ['Refresh failed','bad']
 const stats=coverage[src]
 if(!stats)return ['Not checked','idle']
 if(stats.succeeded===stats.attempted)return ['Up to date','good']
 if(!stats.succeeded)return ['Failed','bad']
 return ['Partial','caution']
}
function connectionRow(src,title,description,status,kind='idle'){
 return action('setup:'+src,'<span class="badgeicon">'+ic(setupIcons[src],23)+'</span><span class="connectcopy"><b>'+esc(title)+'</b><small>'+esc(description)+'</small></span><span class="connectionstate '+kind+'">'+esc(status)+'</span>','connectionrow')
}
function usage(){
 const gh=providerIds('gh').length,bb=providerIds('bb').length
 return gh*(prOnly?1:4)+bb*(prOnly?1:3)
}
function connections(){
 const repoRows=['gh','bb'].map(src=>{
  const stats=coverage[src]
  const scope=providerIds(src).length
  const auth=live?(details[src]?'Credential present':'No credential'):'Demo'
  const description=[label(scope,'tracked repo'),auth,stats&&!isStale()&&!refreshFailed&&!staleHost?stats.succeeded+' of '+stats.attempted+' feeds loaded':''].filter(Boolean).join(' · ')
  return connectionRow(src,live&&canAdd&&!details[src]?'Connect '+sources[src]:sources[src],description,...connectionLabel(src))
 }).join('')
 const sessionOn=details.files||details.signals
 const services=connectionRow('sessions','Claude Code & Codex',live?(sessionOn?[details.signals?'Hook events':'',details.files?'File metadata':''].filter(Boolean).join(' · '):'Session discovery is off'):'Example sessions',live?(sessionOn?label(sessions.length,'session'):'Off'):'Sample data',sessionOn?'good':'idle')+
 connectionRow('ai','Company AI',live?[aiEnabled?(aiSettingsState.auto?'Automatic grouping':'On-demand analysis'):'Local rules',avatarAI?'Avatar API':'Local avatars'].join(' · '):'Local grouping and illustrations',staleHost?'Restarted':details.models?'Check setup':testResult?.ok?'Verified':testResult?'Test failed':aiEnabled||avatarAI?'Configured':'Off',staleHost||details.models?'caution':testResult?.ok?'good':testResult?'bad':'idle')+
 connectionRow('phone','Phone access',live&&!canAdd?'Paired over HTTPS':'Optional pairing on trusted Wi-Fi',live&&!canAdd?'Paired':'Setup',live&&!canAdd?'good':'idle')
 const upgradesRow=connectionRow('updates','Updates and backups',live?'Keep local data between versions':'Keep your board and preferences','v'+release,'idle')
 const time=last?last.toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'}):'No refresh yet'
 return `<div class="connectgrid"><div class="connmain">
 <section class="card"><div class="cardtop"><h2>Code providers</h2>${action('repos',ic('sliders',16)+'Repositories','outline compact')}</div>
 ${repoRows}
 <div class="connnote">${ic('lock',16)}<span>${live?'Read-only requests. Keep credentials on the host.':'Demo data only. Run locally to connect your own repositories.'}</span></div></section>
 <section class="card"><div class="cardtop"><h2>Tools & devices</h2></div>${services}${upgradesRow}</section>
 </div><aside class="card connside"><div class="cardtop"><h2>Refresh budget</h2>${action('demo',ic('sliders',17),'iconbtn','Edit refresh settings')}</div>
 <div class="usage"><div class="quota"><b>${tracked()}</b><span>of 25 repos tracked</span></div>
 <div class="segments" role="img" aria-label="${tracked()} of 25 tracking slots used">${Array.from({length:25},(_,i)=>'<i class="'+(i<tracked()?'used':'')+'"></i>').join('')}</div>
 <dl><dt>Schedule</dt><dd>${cadence?'Every '+cadence+' min':'Manual'}</dd><dt>Scope</dt><dd>${prOnly?'PRs only':'Full activity'}</dd>
 <dt>First-page requests</dt><dd>${usage()}</dd><dt>Last snapshot</dt><dd>${esc(time)}</dd></dl>
 <p>${live?'Estimate for tracked repositories. Personal searches and extra pages may add requests.':'Example estimate for this selection. The demo makes no provider requests.'}</p>
 ${action('demo',ic('clock',16)+'Refresh settings','outline wide')}
 </div></aside></div>`
}
const providerName=src=>src==='gh'?'github':'bitbucket'

function oauthPanel(src){
 const info=details.oauth?.[src]
 if(!info)return ''
 const gh=src==='gh', name=sources[src]
 if(info.locked)return '<p>Unlock Keychain and restart Branchview to use sign-in.</p>'
 return `<section id="oauthBox" data-src="${src}">
 <h3>${ic(src,22)}${info.login?'Signed in as '+esc(info.login):'Sign in with '+name}</h3>
 <p>${info.stored?'Branchview saves sign-in credentials in macOS Keychain.':'Sign-in lasts until Branchview quits.'}</p>
 ${info.login?`<p>${info.selected.length} repositories connected</p>
 ${action('oauth:discover','Choose repositories','primary')} ${action('oauth:disconnect','Disconnect','outline')}`:
 `<form id="oauthForm" autocomplete="off">
 ${gh?`<label class="providerRemember"><input type="checkbox" id="privateRepos"> Include private repositories</label>
 <p>Private access requests GitHub’s repo scope, including write access. For narrower access, use a read-only token below.</p>`:
 `<p>Create a Bitbucket Cloud OAuth consumer in workspace settings with read access to Account, Repositories, Pull requests and Pipelines. Set its callback to</p>
 <code>http://127.0.0.1:8765/oauth/bitbucket/callback</code>
 <label>Consumer key<input id="consumerKey" required maxlength="200" spellcheck="false"></label>
 <label>Consumer secret<input type="password" id="oauthSecret" required maxlength="512" autocomplete="off"></label>`}
 <button class="primary" type="submit">Continue with ${name}</button></form>`}
 <div id="oauthStep"></div><p role="status" id="oauthMessage"></p>
 </section>`
}
async function oauthAction(op,btn){
 const box=$('#oauthBox')
 if(!box||box.dataset.busy)return
 const src=box.dataset.src,step=$('#oauthStep'),msg=$('#oauthMessage')
 const current=()=>panel.open&&box.isConnected
 const payload={src,op,revision:catalogRevision}
 if(op==='disconnect'&&!confirm('Remove this local sign-in? Your repository list stays. Revoke access separately in provider settings.'))return
 if(op==='begin'){
  if(src==='gh')payload.private=$('#privateRepos').checked
  else{
   payload.client=$('#consumerKey').value.trim()
   payload.secret=$('#oauthSecret').value.trim()
   $('#oauthSecret').value=''
  }
 }
 if(op==='discover'){
  payload.workspace=btn?.dataset.workspace||''
  payload.page=Number(btn?.dataset.page||1)
 }
 if(op==='select')payload.names=Array.from(step.querySelectorAll('input:checked'),el=>el.value)
 box.dataset.busy='1'
 msg.textContent=op==='poll'?'Waiting for approval…':'Connecting…'
 try{
  const response=await fetch('/oauth',{method:'POST',headers:hostHeaders(),cache:'no-store',redirect:'error',body:JSON.stringify(payload)})
  if(response.status===412)hostChanged()
  const data=await response.json()
  if(!response.ok){msg.textContent=data.error||'Please reload and try again.';return}
  msg.textContent=''
  if(op==='select'||op==='disconnect'){
   applyCatalog(data)
   const added=new Set(data.connected)
   let skipped=0
   repos.forEach((_,i)=>{
    if(!added.has(repoKey(i).toLowerCase())||tracking(scopes[i]))return
    if(scopes[i]!=='hidden'&&tracked()<25)scopes[i]='brief'
    else skipped++
   })
   const saved=saveScopes()
   if(current())panel.close()
   render()
   toast(!saved?'Tracking changes last until reload.':op==='disconnect'?'Signed out locally':skipped?'Connected. Manage tracking in Repositories.':'Repositories connected')
   await refresh()
   return
  }
  if(data.ready){
   details.oauth[src]=data.account
   details[src]=true
   render()
   if(current()){show('setup:'+src,true);oauthAction('discover')}
   return
  }
  if(!current())return
  if(op==='cancel'){show('setup:'+src,true);return}
  if(op==='discover'){
   const page=payload.page,workspace=payload.workspace
   const browse=(text,group,n)=>`<button type="button" class="outline compact" data-do="oauth:discover" data-workspace="${esc(group)}" data-page="${n}">${esc(text)}</button>`
   const rows=data.workspaces?data.workspaces.map(w=>browse(w,w,1)):data.names.map(n=>
    `<label class="providerRemember"><input type="checkbox" value="${esc(n)}">${esc(n)}${details.oauth[src].selected.includes(n)?' · connected':''}</label>`)
   step.innerHTML=`<p>${data.workspaces?'Choose a workspace':'Select up to 25 repositories on this page'}</p>
   <div class="oauthRows">${rows.join('')||'No results on this page.'}</div>
   ${data.names?.length?action('oauth:select','Connect and refresh','primary'):''}
   ${workspace?browse('Workspaces','',1):''} ${page>1?browse('Previous',workspace,page-1):''} ${data.more?browse('Next',workspace,page+1):''}`
   return
  }
  if(op==='begin'){
   $('#oauthForm').hidden=true
   step.innerHTML=`${data.code?`<p>Enter this code on GitHub</p><strong>${esc(data.code)}</strong>`:''}
   <p><a href="${esc(data.url)}" target="_blank" rel="noopener noreferrer">Open ${sources[src]} to approve ↗</a></p>${action('oauth:cancel','Cancel','outline')}`
  }
  msg.textContent='Waiting for approval…'
  setTimeout(()=>{if(current())oauthAction('poll')},(data.interval||3)*1000)
 }catch{msg.textContent='Could not connect. Reload Branchview and try again.'}
 finally{delete box.dataset.busy}
}

function providerPanel(src){
 const gh=src==='gh',provider=providerName(src),name=sources[src]
 const state=details[provider]||{urls:[]}
 const site=gh?'github.com':'bitbucket.org'
 const rows=state.urls.map(({url,remembered},i)=>`<div class="providerAccount"><b>${esc(url.replace('https://'+site+'/',''))}</b>
 <small>${remembered?'Saved in macOS Keychain':'This session only'}</small>
 <div>${action('providerChange:'+i,'Change token','outline compact')} ${action('providerDisconnect:'+i,'Disconnect','outline compact')}</div></div>`).join('')
 return `<div class="pad connecthelp">
 ${oauthPanel(src)}
 <details ${rows||!details.oauth?.[src]?'open':''}><summary>Use a read-only token</summary>
 ${rows}
 <form id="providerForm" data-src="${src}" autocomplete="off">
 <h3>${ic(src,22)}${rows?'Add another connection':'Connect '+name}</h3>
 <label>${gh?'Repository URL':'Repository or workspace URL'}<input id="providerUrl" type="url" required maxlength="280" spellcheck="false" placeholder="https://${site}/team/repo"></label>
 ${gh?'':'<p>A workspace URL adds up to 25 recently updated repositories.</p>'}
 <label>${gh?'Personal access token':'Access token'}<input id="providerToken" type="password" required maxlength="4096" autocomplete="off" spellcheck="false" placeholder="Paste a read-only token"></label>
 <p>${gh?'Allow read access to pull requests, contents and Actions for this repository.':'Allow read access to repositories and pull requests, plus pipelines for builds.'}</p>
 ${state.locked?'<p role="alert">Keychain is locked. Unlock it and restart Branchview to restore saved connections, or connect for this session only.</p>':state.keychain?`<label class="providerRemember"><input id="providerRemember" type="checkbox" checked> Remember connection</label>
 <p>Save in macOS Keychain and refresh tracked activity on launch. Uncheck to keep this token only until you quit.</p>`:'<p>Your token stays in memory until you quit Branchview.</p>'}
 <button class="primary" type="submit">Connect and refresh</button>
 </form></details>
 <details><summary>Use MCP with an external assistant</summary>
 <p>Copy this prompt into a client with a compatible ${name} MCP server. Review the repository names first. The client uses its own permissions.</p>
 <textarea readonly rows="4">Use read-only ${name} MCP tools to list pending reviews and failed builds for ${esc(providerIds(src).map(i=>repos[i][0]).join(', ')||'[repository]')}. Include links. Do not change anything.</textarea></details>
 <p id="providerResult" role="status" aria-live="polite"></p></div>`
}
async function manageProvider(op,index,btn){
 const src=$('#providerForm')?.dataset.src
 if(!src)return
 const provider=providerName(src),row=details[provider].urls[index]
 const form=$('#providerForm'),msg=$('#providerResult')
 if(!row||!form)return
 if(op==='providerChange'){
  form.querySelector('h3').textContent='Change token'
  $('#providerUrl').value=row.url
  if($('#providerRemember'))$('#providerRemember').checked=row.remembered
  $('#providerToken').value=''
  $('#providerToken').focus()
  return
 }
 if(busy||delayed){msg.textContent='Wait for refresh to finish.';return}
 if(!confirm('Disconnect '+row.url+'? Branchview will forget its token. Repository names and existing activity will remain.'))return
 btn.disabled=true
 try{
  const meta=await api(provider+'/disconnect',{url:row.url,revision:catalogRevision})
  applyCatalog(meta)
  render()
  if(btn.isConnected)show('setup:'+src,true)
  toast(sources[src]+' connection removed')
 }catch{msg.textContent='Could not disconnect. Check Keychain access and reload before retrying.'}
 finally{btn.disabled=false}
}
async function connectProvider(form){
 const src=form.dataset.src,provider=providerName(src)
 const button=form.querySelector('button'),msg=$('#providerResult')
 if(button.disabled)return
 if(busy||delayed){msg.textContent='Wait for the current refresh to finish.';return}
 const field=form.querySelector('#providerToken')
 const remember=!!form.querySelector('#providerRemember')?.checked
 const body=JSON.stringify({revision:catalogRevision,url:form.querySelector('#providerUrl').value.trim(),token:field.value.trim(),remember})
 field.value=''
 button.disabled=true
 msg.textContent='Checking access with '+sources[src]+'…'
 try{
  const response=await fetch('/'+provider+'/connect',{method:'POST',cache:'no-store',redirect:'error',headers:hostHeaders(),body})
  if(response.status===412)hostChanged()
  const meta=await response.json()
  if(!response.ok){msg.textContent=meta.error||'Could not connect. Check access and try again.';return}
  applyCatalog(meta)
  const selected=new Set(meta.connected)
  let quiet=0
  repos.forEach((_,i)=>{
   if(!selected.has(repoKey(i).toLowerCase())||tracking(scopes[i]))return
   if(scopes[i]!=='hidden'&&tracked()<25)scopes[i]='brief'
   else quiet++
  })
  const saved=saveScopes()
  const note='Connected to '+label(selected.size,'repository')+'.'+(meta.more?' Showing the first 25.':'')+(quiet?' '+quiet+' untracked. Manage tracking in Repositories.':'')+(saved?'':' Tracking changes last until reload.')
  msg.textContent=note
  render()
  if(form.isConnected){
   if(!quiet&&!meta.more&&saved){
    panel.close()
    toast(remember?'Connection saved in Keychain':sources[src]+' connected')
   }else{
    show('setup:'+src,true)
    $('#providerResult').textContent=note
   }
  }
  await refresh()
 }catch{msg.textContent='Could not connect. Reload Branchview and try again.'}
 finally{button.disabled=false}
}
function instructions(src){
 if(['gh','bb'].includes(src)&&live&&canAdd)return providerPanel(src)
 const generic='<p>Run <code>python3 branchview.py --doctor</code> to inspect settings without contacting providers. Restart after changing environment variables or config.json in the data folder.</p>'
 if(src==='gh'||src==='bb'){
  const gh=src==='gh'
  const login=gh?'BV_GITHUB_LOGIN':'BV_BITBUCKET_UUID'
  const env=gh?'BV_GITHUB_TOKEN':'BV_BITBUCKET_EMAIL and BV_BITBUCKET_TOKEN'
  return `<div class="pad connecthelp"><h3>${ic(src,22)}${sources[src]}</h3>
  <p>${live?(details[src]?'A credential is present. A successful refresh verifies the selected feeds.':'No credential is configured for this provider.'):'This demo uses sample data. These steps apply to the local app.'}</p>
  <h4>1. Set read access on the host</h4><p>Use your approved secret manager for <code>${env}</code>. Start with read access to PRs and required repository metadata. Full activity also reads commits and ${gh?'Actions':'pipelines'}. Never paste tokens into Branchview.</p>
  <h4>2. Choose repositories</h4><p>Add a repository URL or import an inventory from the terminal. A Quiet repo uses no detailed tracking slot.</p>
  ${action('addRepos',ic('plus',16)+(live?'Add repositories':'Try the setup form'),'outline compact')}
  <h4>3. Check your review queue</h4><p>Set <code>${login}</code> for direct requests. ${gh?'Optional github_orgs in config.json enables personal search across catalogued repos, including quiet ones.':'Track individual Bitbucket repos to see assignments.'} Refresh to verify the feeds.</p>${generic}</div>`
 }
 if(src==='sessions')return '<div class="pad connecthelp"><h3>Local coding sessions</h3><p>Turn on sessions.discover_files in config.json to list recent sessions from file metadata. Session transcripts stay unread.</p><p>For turn status, enable sessions.signals. Run <code>python3 hook_config.py claude</code> or <code>python3 hook_config.py codex</code> and review the generated hooks before adding them to your settings.</p>'+generic+action('go:sessions','View sessions','primary')+'</div>'
 if(src==='phone')return '<div class="pad connecthelp"><h3>Pair a trusted device</h3><p>Use the same trusted Wi-Fi as your computer. The host requires an approved TLS certificate for its private IP address and its matching key.</p><p>Follow the certificate steps in README.md. Start the app with <code>python3 branchview.py --lan PRIVATE_IP --cert CERT_FILE --key KEY_FILE</code>.</p><p>Open the HTTPS address shown by your terminal on the phone. Enter the one-use code within five minutes. Paired devices can view the workspace and edit your board while the host is running. Stop the server to end access.</p></div>'
 return aiSettings()
}
function parseRepos(text){
 const names=new Map()
 for(const line of text.split(/[\n,]+/)){
  if(!line.trim())continue
  const match=line.trim().match(/^(?:https:\/\/(github\.com|bitbucket\.org)\/|(gh|bb):)([\w-][\w.-]*\/(?!\.{1,2}\/?$)[\w.-]+)\/?$/i)
  if(!match)throw new Error('Enter a GitHub or Bitbucket repository URL without credentials, query strings or subpages.')
  const src=match[2]?.toLowerCase()||(match[1].toLowerCase()==='github.com'?'gh':'bb')
  const name=src+':'+match[3].replace(/\.git$/i,'')
  if(name.length>256||/\/\.{0,2}$/.test(name))throw new Error('Check the repository name.')
  if(!names.has(name.toLowerCase()))names.set(name.toLowerCase(),name)
 }
 if(!names.size||names.size>25)throw new Error('Enter 1–25 repository URLs.')
 return [...names.values()]
}
function addReposPanel(){
 if(live&&!canAdd)return '<div class="pad"><p>Add repositories from the computer running the local server. Paired devices can choose which existing repos to track.</p></div>'
 return `<form id="addReposForm" class="pad connecthelp">
 <p>${live?'Adds names to local-repos.json on this computer. Nothing is fetched until refresh.':'Preview a private config file for a fresh local installation. This demo cannot connect accounts or fetch repositories.'}</p>
 <label>Repository URLs<textarea id="repoLines" autocomplete="off" spellcheck="false" rows="4" maxlength="7000" placeholder="https://github.com/team/web&#10;https://bitbucket.org/team/api"></textarea></label>
 <p>One per line. Never paste secrets here.</p>
 <label>New repository tracking<select id="newScope"><option value="brief">Brief only</option><option value="watch">Watch PRs</option><option value="quiet">Quiet</option></select></label>
 <p>Watch PRs includes alerts. Brief only adds activity to Team pulse. Quiet skips detailed requests. Existing choices stay unchanged.</p>
 <p id="repoResult" role="status"></p><button class="primary" type="submit">${ic(live?'plus':'download',17)}${live?'Add to workspace':'Download config.json'}</button>
 </form>`
}
async function addRepositories(form){
 const msg=$('#repoResult'),button=form.querySelector('button[type=submit]')
 try{
  const names=parseRepos($('#repoLines').value),scope=$('#newScope').value
  if(!live){
   const config={repositories:names,watch:scope==='watch'?names:[],brief:scope==='brief'?names:[],pr_only:true}
   downloadJSON('config.json',config)
   msg.textContent='File prepared. Place it in your new data folder (~/.branchview by default). PR-only mode is enabled for a lighter first refresh.'
   return
  }
  const existing=new Set(repos.map((_,i)=>repoKey(i).toLowerCase()))
  const additions=names.filter(n=>!existing.has(n.toLowerCase()))
  if(!additions.length){msg.textContent='These repositories are already in your workspace.';return}
  if(tracking(scope)&&tracked()+additions.length>25){msg.textContent='Too many tracked repositories. Choose Quiet or free some slots.';return}
  button.disabled=true
  const meta=await api('repositories',{revision:catalogRevision,repositories:additions})
  applyCatalog(meta)
  for(const n of additions){
   const i=repos.findIndex((_,j)=>repoKey(j)===n)
   if(i>=0)scopes[i]=scope
  }
  const saved=saveScopes()
  render()
  if(form.isConnected){
   msg.textContent=label(additions.length,'repository')+' added. '+(saved?'Refresh to load activity.':'Tracking choices could not be saved in this browser. They last until reload.')
   $('#repoLines').value=''
  }
 }catch(err){
  msg.textContent=staleHost?'The host restarted. Reload before adding repositories.':err.message==='409'?'The catalog changed. Reload the page and try again.':/^Enter |^Check /.test(err.message)?err.message:'Could not add these repositories. Check the server and local file permissions.'
 }finally{button.disabled=false}
}
function downloadJSON(name,data){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
 link.download=name
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
let grouped=[],masked=new Set(),byTopic=new Map()
function topicName(i){
 if(!masked.has(+i))return topics[i]
 return byTopic.get(+i)?.find(e=>e.kind==='pr')?.title||'Related activity'
}
function prepareFeatures(a){
 masked=new Set()
 byTopic=new Map()
 for(const e of events){
  if(!visible(e)||!tracking(scopes[e.r]))masked.add(e.t)
 }
 for(const e of a){
  if(!byTopic.has(e.t))byTopic.set(e.t,[])
  byTopic.get(e.t).push(e)
 }
 grouped=[...byTopic.entries()].map(([id,matches])=>{
  const prs=matches.filter(e=>e.kind==='pr')
  return {id,matches,prs,merged:prs.filter(e=>e.status==='Merged').length,
   pinned:matches.some(e=>starred(e.r)),who:unique(matches,'p'),where:unique(matches,'r')}
 }).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.prs.length-a.prs.length||b.matches[0].time-a.matches[0].time)
}
function compactList(){
 return grouped.slice(0,featureLimit).map(({id,matches,prs,merged,who,where})=>{
  const repoNames=where.slice(0,2).map(i=>repos[i][0]).join(' · ')+(where.length>2?' +'+(where.length-2):'')
  return action('node:t:'+id,`<span class="symbol" style="--c:${tint(id)}">${ic(symbols[id%4],18)}</span>
   <span class="compactbody"><b>${esc(topicName(id))}</b><small>${esc(repoNames)}</small></span>
   <span class="facepile" aria-label="${esc(who.slice(0,4).map(i=>people[i]).join(', '))}">${who.slice(0,4).map(avatar).join('')}${who.length>4?'<small>+'+(who.length-4)+'</small>':''}</span>
   <span class="compactstats"><b>${prs.length?label(prs.length,'PR'):label(matches.length,'update')}</b><small>${prs.length?merged+' merged':timeText(matches[0])}</small></span>`,'compactrow')
 }).join('')+(grouped.length>featureLimit?action('extraFeatures','Show more · '+featureLimit+' of '+grouped.length,'more'):'')
}
function lastFailures(a){
 const latest=new Map()
 for(const e of a)if(e.kind==='build'){
  const key=JSON.stringify([e.r,e.branch,e.title])
  if(!latest.has(key)||latest.get(key).time<e.time)latest.set(key,e)
 }
 return [...latest.values()].filter(e=>e.status==='Failed')
}
function setMapFocus(){
 const large=!!$('.workmap.expanded')
 for(const el of $$('#sidebar,header,#mobile,#content > :not(.workmap),.skip,#saveState')){
  el.inert=large
 }
}
function saveScopes(){
 const previous=localRead('.scopes',{})
 const settings={...previous,...Object.fromEntries(repos.map((_,i)=>[repoKey(i).toLowerCase(),scopes[i]]))}
 const ok=remember('.scopes',settings)
 return remember('.stars',[...stars])&&ok
}
function upgradeReadMarkers(){
 let changed=false
 for(const e of events){
  if(e.kind!=='pr'||!e.reason)continue
  const old=e.ref+'|'+e.reason
  if(read[old]!==1)continue
  read[noticeId(e)]??=Date.now()
  delete read[old]
  changed=true
 }
 if(changed)remember('.read',read)
}
function storeRead(){
 read=Object.fromEntries(Object.entries(read).sort((a,b)=>b[1]-a[1]).slice(0,5000))
 remember('.read',read)
}
function syncReport(){
 if(staleHost)return '<div class="warning" role="alert">The host restarted. Refresh and AI requests are paused. '+(pending.dirty?'Save a copy of your board before reloading. '+action('backup','Download board','textlink'):action('reload','Reload workspace','textlink'))+'</div>'
 const show=page==='connections'
 let html=''
 if(warnings.length){
  html='<div class="warning" role="status">'+esc(warnings[0])+(warnings.length>1?' '+action('report','View all '+warnings.length+' notices','textlink'):'')+'</div>'
 }
 if(queuedStatus)html+='<div class="warning">'+esc(queuedStatus)+'</div>'
 if(isStale()&&!busy)html+='<div class="firstcard">Your tracking settings changed. '+action('refresh','Refresh activity','textlink')+'</div>'
 if(live&&!repos.length&&!show&&page!=='build')html+='<div class="firstcard starter"><div><b>Bring in team activity</b><p>Choose GitHub or Bitbucket repositories to see features and review requests.</p></div>'+action('go:connections',ic('plug',17)+'Connections','outline compact')+'</div>'
 if(page==='pulse'&&previousSnapshot)html+='<div class="changesline"><span>'+esc(analysisVia)+' · Current snapshot</span>'+action('undoAI',ic('rotate',15)+'Undo grouping','textlink')+'</div>'
 if(page==='pulse'&&lastDiff&&lastDiff.length&&!isStale()){
  const changed=lastDiff.filter(e=>byTopic.get(e.t)?.includes(e))
  if(changed.length)html+='<div class="changesline">'+action('changes',ic('history',16)+label(changed.length,'change')+' since last refresh','textlink')+action('dismissChanges',ic('x',16),'small','Dismiss changes')+'</div>'
 }
 return html
}
function syncSelection(){
 return new Map(events.map(e=>[e.ref,JSON.stringify([e.title,e.status,e.reason,e.time])]))
}
let queuedStatus=''
function installSnapshot(packet){
 if(staleHost)return
 if(packet.sessions)sessions=packet.sessions
 if(!packet.data)return
 if(packet.stamp!==selectionStamp()){queuedStatus='Tracking changed during refresh. Refresh again to fetch your selection.';return}
 const {data,reads,previous,stamp}=packet
 if(data.revision!==catalogRevision){queuedStatus='Repository inventory changed. Refresh to load the latest selection.';return}
 const feeds=Object.values(data.coverage)
 if(previous&&last&&feeds.some(f=>f.attempted)&&!feeds.some(f=>f.succeeded)&&!data.events.length){
  refreshFailed=true
  coverage=data.coverage
  warnings=data.warnings
  queuedStatus='No tracked feeds loaded. Showing the last successful snapshot. Refresh before using the model.'
  return
 }
 refreshFailed=false
 previousSnapshot=null
 lastDiff=null
 const previousTime=last
 loadedSelection=stamp
 events=data.events
 people=data.people
 topics=data.topics
 briefs=data.briefs
 coverage=data.coverage
 warnings=data.warnings
 last=new Date(data.asOf)
 const days=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000
 for(const e of events)e.day=days(last)-days(new Date(e.time))
 if(previous&&previousTime&&previousTime.getTime()!==data.asOf){
  lastDiff=events.filter(e=>reads.get(e.ref)!==JSON.stringify([e.title,e.status,e.reason,e.time]))
 }
 upgradeReadMarkers()
 restoreNames()
 if(lastDiff?.length){
  const changed=new Set(lastDiff.map(e=>e.ref))
  lastDiff=events.filter(e=>changed.has(e.ref))
 }
 advanceAlerts()
}
function advanceAlerts(){
 const now=last.getTime()
 if(!warnings.length&&now>updated){
  remember('.since',now)
  updated=Math.max(updated,now-86400000)
 }
}
function applyDelayed(){
 if(staleHost||panel.open)return
 const boardUpdated=applyDeferredBoard()
 if(!delayed&&!boardUpdated)return
 const packet=delayed
 delayed=null
 if(packet)installSnapshot(packet)
 render()
}
async function refresh(){
 if(busy||delayed||staleHost)return
 busy=true
 queuedStatus=''
 render()
 try{
  if(live){
   const stamp=selectionStamp()
   const q=new URLSearchParams({catalog:catalogRevision})
   if(prOnly)q.set('prs','1')
   scopes.forEach((v,i)=>{if(tracking(v))q.append('r',i);else if(v==='hidden')q.append('hide',i)})
   const reads=syncSelection()
   const result=await Promise.allSettled([api('snapshot?'+q),api('sessions'),loadBoard()])
   const [feed,tools,cards]=result
   if(staleHost)return
   const freshSessions=tools.status==='fulfilled'?tools.value:null
   if(freshSessions){
    if(panel.open)delayed={sessions:freshSessions}
    else sessions=freshSessions
   }
   if(tools.status==='rejected')queuedStatus='Session refresh failed. Earlier session data is still visible.'
   if(cards.status==='rejected')queuedStatus='The board could not be reloaded. Your current cards remain visible.'
   if(feed.status==='rejected'){
    if(feed.reason.message==='409'){
     if(panel.open||pending.dirty){queuedStatus='The inventory changed. Finish your edits, then refresh.';return}
     applyCatalog(await api('catalog'))
     events=[];topics=[];people=[];briefs=[];last=null;lastDiff=null;previousSnapshot=null;coverage={};warnings=[]
     queuedStatus='Inventory updated. Check tracked repositories, then refresh to load them.'
     return
    }
    throw feed.reason
   }
   const data=feed.value
   const packet={data,reads,stamp,previous:stamp===loadedSelection}
   if(panel.open){
    delayed={...packet,sessions:freshSessions}
    return
   }
   installSnapshot(packet)
  }else{
   if(demoBase){({events,topics,briefs}=demoBase);demoBase=null;previousSnapshot=null}
   const id=900+step++
   add('pr',step%2?1:2,1,1,['Preserve widget state on navigation','Fix card focus on mobile','Add message retry controls'][(step-1)%3],id,'Open',0)
   events.sort((a,b)=>b.time-a.time);last=new Date();restoreNames()
   lastDiff=events.filter(e=>e.ref==='pr'+id)
  }
  const n=notices().length
  toast(warnings.length||queuedStatus?'Refresh needs attention':n?label(n,'unread PR alert'):'Snapshot refreshed')
 }catch{
  refreshFailed=true
  queuedStatus='Refresh failed. The last snapshot has been kept. Check host access and retry.'
 }finally{busy=false;render();$('.syncgroup .refresh')?.classList.add('refreshed');scheduleNext()}
}
