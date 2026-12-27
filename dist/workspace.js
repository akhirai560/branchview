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
const selectionStamp=()=>JSON.stringify([catalogRevision,dateWindow(),scopes.map(s=>tracking(s)?1:s)])
const providerIds=src=>repos.map(([,provider],i)=>provider===src&&tracking(scopes[i])?i:-1).filter(i=>i>=0)
const isStale=()=>live&&last&&loadedSelection!==selectionStamp()
const setupIcons={claude:'sparkle',updates:'download',gh:'gh',bb:'bb',ai:'sparkle',phone:'laptop'}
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
function usage(only=live){
 const gh=providerIds('gh').length,bb=providerIds('bb').length
 return gh*(only?1:4)+bb*(only?1:3)
}
function connections(){
 const repoRows=['gh','bb'].map(src=>{
  const stats=coverage[src]
  const scope=providerIds(src).length
  const auth=live?(details[src]?'Credential present':'No credential'):'Demo'
  const description=[label(scope,'tracked repo'),auth,stats&&!isStale()&&!refreshFailed&&!staleHost?stats.succeeded+' of '+stats.attempted+' feeds loaded':''].filter(Boolean).join(' · ')
  return connectionRow(src,live&&canAdd&&!details[src]?'Connect '+sources[src]:sources[src],description,...connectionLabel(src))
 }).join('')
 const claude=details.claude
 const services=(live&&canAdd?connectionRow('claude',claude?.ready?'Claude':'Connect Claude',claude?.model||'Anthropic API key',claude?.ready?'Connected':'Setup',claude?.ready?'good':'idle'):'')+
 connectionRow('ai','Company AI',live?[aiEnabled?(aiSettingsState.auto?'Automatic grouping':'On-demand analysis'):'Local rules',avatarAI?'Avatar API':'Local avatars'].join(' · '):'Local grouping and illustrations',staleHost?'Restarted':details.models?'Check setup':testResult?.ok?'Verified':testResult?'Test failed':aiEnabled||avatarAI?'Configured':'Off',staleHost||details.models?'caution':testResult?.ok?'good':testResult?'bad':'idle')+
 connectionRow('phone','Phone access',live&&!canAdd?'Paired over HTTPS':'Optional pairing on trusted Wi-Fi',live&&!canAdd?'Paired':'Setup',live&&!canAdd?'good':'idle')
 const upgradesRow=connectionRow('updates','Updates and backups',live?'Keep local data between versions':'Keep your board and preferences','v'+release,'idle')
 const time=last?last.toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'}):'No refresh yet'
 return `<div class="connectgrid"><div class="connmain">
 <section class="card"><div class="cardtop"><h2>Code providers</h2>${live&&canAdd?action('wizard','Setup wizard','primary compact'):''}${action('repos',ic('sliders',16)+'Repositories','outline compact')}</div>
 ${repoRows}
 <div class="connnote">${ic('lock',16)}<span>${live?'Read-only requests. Keep credentials on the host.':'Demo data only. Run locally to connect your own repositories.'}</span></div></section>
 <section class="card"><div class="cardtop"><h2>Tools & devices</h2></div>${services}${upgradesRow}</section>
 </div><aside class="card connside"><div class="cardtop"><h2>Refresh budget</h2>${action('demo',ic('sliders',17),'iconbtn','Edit refresh settings')}</div>
 <div class="usage"><div class="quota"><b>${tracked()}</b><span>of 100 repos tracked</span></div>
 <div class="segments" role="img" aria-label="${tracked()} of 100 tracking slots used">${Array.from({length:100},(_,i)=>'<i class="'+(i<tracked()?'used':'')+'"></i>').join('')}</div>
 <dl><dt>Schedule</dt><dd>${cadence?'Every '+cadence+' min':'Manual'}</dd><dt>Default</dt><dd>${live?'PRs only':'Sample activity'}</dd>
 <dt>First-page requests</dt><dd>${usage()}</dd>${live&&!forcePRs?'<dt>Full refresh</dt><dd>'+usage(false)+'</dd>':''}<dt>Last snapshot</dt><dd>${esc(time)}</dd></dl>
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
 <div class="actionGroup">${action('oauth:discover','Choose repositories','primary')}${action('oauth:disconnect','Disconnect','outline')}</div>`:
 `<form id="oauthForm" autocomplete="off">
 ${gh?`<label class="providerRemember"><input type="checkbox" id="privateRepos"> Include private repositories</label>
 <p>Private access requests GitHub’s repo scope, including write access. For narrower access, use a read-only token below.</p>`:
 `<p>Create a Bitbucket Cloud OAuth consumer in workspace settings with read access to Account, Repositories, Pull requests and Pipelines. Set its callback to</p>
 <code>${window.devStamp?'http://127.0.0.1:18765':'http://127.0.0.1:8765'}/oauth/bitbucket/callback</code>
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
    if(scopes[i]!=='hidden'&&tracked()<100)scopes[i]='brief'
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
   step.innerHTML=`<p>${data.workspaces?'Choose a workspace':'Select repositories on this page'}</p>
   <div class="oauthRows${data.workspaces?' actionGroup':''}">${rows.join('')||'No results on this page.'}</div>
   <div class="actionGroup">${data.names?.length?action('oauth:select','Connect and refresh','primary'):''}
   ${workspace?browse('Workspaces','',1):''} ${page>1?browse('Previous',workspace,page-1):''} ${data.more?browse('Next',workspace,page+1):''}</div>`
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

function savedBrowsers(only){
 if(!live||!canAdd)return ''
 const buttons=(only?[only]:['gh','bb']).flatMap(src=>{
  const rows=details[providerName(src)]?.urls||[]
  return rows.map((r,i)=>{
   if(!r.browse)return ''
   const multiple=rows.some(other=>other!==r&&other.browse===r.browse)
   const name=multiple?r.url.split('/').slice(3).join('/'):r.browse
   return action('browseSaved:'+src+':'+i,ic(src,16)+'Browse '+esc(name),'outline compact')
  })
 }).join('')
 return buttons?'<h3>Use a saved connection</h3><p>Browse accessible repositories without entering your token again.</p><div class="actionGroup">'+buttons+'</div>':''
}
function providerPanel(src){
 const gh=src==='gh',provider=providerName(src),name=sources[src]
 const state=details[provider]||{urls:[]}
 const site=gh?'github.com':'bitbucket.org'
 const rows=state.urls.map(({url,remembered},i)=>`<div class="providerAccount"><b>${esc(url.replace('https://'+site+'/',''))}</b>
 <small>${remembered?'Saved in macOS Keychain':'This session only'}</small>
 <div>${action('providerChange:'+i,'Change token','outline compact')} ${action('providerDisconnect:'+i,'Disconnect','outline compact')}</div></div>`).join('')
 return `<div class="pad connecthelp">
 ${savedBrowsers(src)}
 ${oauthPanel(src)}
 <details ${rows||!details.oauth?.[src]?'open':''}><summary>Use a read-only token</summary>
 ${rows}
 <form id="providerForm" data-src="${src}" autocomplete="off">
 <h3>${ic(src,22)}${rows?'Add another connection':'Connect '+name}</h3>
 <label>${gh&&state.keychain?'Repository, profile or organization URL':gh?'Repository URL':'Repository or workspace URL'}<input id="providerUrl" type="url" required maxlength="280" spellcheck="false" placeholder="https://${site}/team/repo"></label>
 ${state.keychain?'<p>Keep Remember connection checked to choose from all accessible repositories for an owner or workspace.</p>':gh?'':'<p>Session-only workspace imports include up to 25 recent repositories.</p>'}
 <label>${gh?'Personal access token':'Access token'}<input id="providerToken" type="password" required maxlength="4096" autocomplete="off" spellcheck="false" placeholder="Paste a read-only token"></label>
 ${tokenGuide(src)}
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
  if(row.apiToken){
   show('wizard')
   $('#bbUrl').closest('details').open=true
   $('#bbUrl').value=row.url
   $('#bbEmail').focus()
   return
  }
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
 const url=form.querySelector('#providerUrl').value.trim(),token=field.value.trim()
 field.value=''
 if(remember&&/^https:\/\/(github\.com|bitbucket\.org)\/[\w.-]+\/?$/i.test(url)){
  show('wizard')
  $('#'+src+'Url').value=url
  $('#'+src+'Url').closest('details').open=true
  return wizardAction('verify',{[src]:{url,token}})
 }
 const body=JSON.stringify({revision:catalogRevision,url,token,remember})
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
   if(scopes[i]!=='hidden'&&tracked()<100)scopes[i]='brief'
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
 if(src==='phone')return '<div class="pad connecthelp" id="phonePanel">'+(!live?'Open Branchview on your Mac to pair a phone.':!canAdd?'This browser is paired. Manage phone access on your Mac.':'Checking phone access…')+'</div>'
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
 if(!names.size||names.size>100)throw new Error('Enter 1–100 repository URLs.')
 return [...names.values()]
}
function addReposPanel(){
 if(live&&!canAdd)return '<div class="pad"><p>Add repositories from the computer running the local server. Paired devices can choose which existing repos to track.</p></div>'
 return `<form id="addReposForm" class="pad connecthelp">
 ${savedBrowsers()}
 ${live?'<h3>Add by URL</h3>':''}
 <p>${live?'Adds names to local-repos.json on this computer. Nothing is fetched until refresh.':'Preview a private config file for a fresh local installation. This demo cannot connect accounts or fetch repositories.'}</p>
 <label>Repository URLs<textarea id="repoLines" autocomplete="off" spellcheck="false" rows="4" maxlength="30000" placeholder="https://github.com/team/web&#10;https://bitbucket.org/team/api"></textarea></label>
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
  if(tracking(scope)&&tracked()+additions.length>100){msg.textContent='Too many tracked repositories. Choose Quiet or free some slots.';return}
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
 for(const e of events){
  if(!visible(e)||!tracking(scopes[e.r]))masked.add(e.t)
 }
 byTopic=groupByTopic(a)
 grouped=featureGroups(byTopic)
}
function groupByTopic(rows){
 const groups=new Map()
 for(const e of rows){
  if(!groups.has(e.t))groups.set(e.t,[])
  groups.get(e.t).push(e)
 }
 return groups
}
function featureGroups(groups){
 return [...groups.entries()].map(([id,matches])=>{
  const prs=matches.filter(e=>e.kind==='pr')
  return {id,matches,prs,merged:prs.filter(e=>e.status==='Merged').length,
   pinned:matches.some(e=>starred(e.r)),who:unique(matches,'p'),where:unique(matches,'r')}
 }).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.prs.length-a.prs.length||b.matches[0].time-a.matches[0].time)
}
function compactList(groups=grouped){
 return groups.slice(0,featureLimit).map(({id,matches,prs,merged,who,where})=>{
  const repoNames=where.slice(0,2).map(repoLeaf).join(' · ')+(where.length>2?' +'+(where.length-2):'')
  return action('node:t:'+id,`<span class="symbol" style="--c:${tint(id)}">${ic(symbols[id%4],18)}</span>
   <span class="compactbody"><b>${esc(mapTopic(id))}</b><small title="${esc(where.map(i=>repos[i][0]).join(' · '))}">${esc(repoNames)}</small></span>
   <span class="facepile" aria-label="${esc(who.slice(0,4).map(i=>people[i]).join(', '))}">${who.slice(0,4).map(avatar).join('')}${who.length>4?'<small>+'+(who.length-4)+'</small>':''}</span>
   <span class="compactstats"><b>${prs.length?label(prs.length,'PR'):label(matches.length,'update')}</b><small>${prs.length?merged+' merged':timeText(matches[0])}</small></span>`,'compactrow')
 }).join('')+(groups.length>featureLimit?action('extraFeatures','Show more · '+featureLimit+' of '+groups.length,'more'):'')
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
 if(cachedActivity&&!busy&&!queuedStatus&&!isStale()&&canAdd&&repos.length)html+='<div class="changesline" role="status"><span>Showing cached repository activity · Reused for up to 60 seconds</span>'+action('refresh:fresh','Fetch latest PRs','textlink','Fetch latest PRs using provider API calls')+'</div>'
 if(queuedStatus)html+='<div class="warning">'+esc(queuedStatus)+'</div>'
 if(isStale()&&!busy)html+='<div class="firstcard">Your tracking settings changed. '+action('refresh','Refresh activity','textlink')+'</div>'
 if(live&&!repos.length&&!show&&page!=='build'&&page!=='work')html+='<div class="firstcard starter"><div><b>Bring in team activity</b><p>Choose GitHub or Bitbucket repositories to see features and review requests.</p></div>'+(canAdd?action('wizard','Setup wizard','primary compact'):action('go:connections',ic('plug',17)+'Connections','outline compact'))+'</div>'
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
let queuedStatus='',cachedActivity=false,rangePending=false
function installSnapshot(packet){
 if(staleHost)return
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
 prOnly=packet.only??prOnly
 if(prOnly&&['build','push'].includes(filter))filter='all'
 cachedActivity=!!data.cached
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
async function refresh(fresh=false,full=false){
 if(busy||delayed||staleHost)return
 let boardStatus=''
 busy=true
 queuedStatus=''
 render()
 try{
  if(live){
   const stamp=selectionStamp()
   const [since,until]=dateWindow()
   const q=new URLSearchParams({catalog:catalogRevision,since})
   if(until)q.set('until',until)
   const only=forcePRs||!full
   if(only)q.set('prs','1')
   if(fresh&&canAdd)q.set('fresh','1')
   scopes.forEach((v,i)=>{if(tracking(v))q.append('r',i);else if(v==='hidden')q.append('hide',i)})
   const reads=syncSelection()
   const cardsReady=loadBoard().then(status=>{
    boardStatus=status
    if(status==='updated')render()
   })
   const result=await Promise.allSettled([api('snapshot?'+q),cardsReady])
   const [feed,cards]=result
   if(staleHost)return
   if(cards.status==='rejected')queuedStatus='The board could not be reloaded. Your current cards remain visible.'
   if(boardStatus==='protected')queuedStatus='Local edits kept. Refresh cards after saving.'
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
   const packet={data,reads,stamp,only,previous:stamp===loadedSelection&&only===prOnly}
   if(panel.open){
    delayed=packet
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
  const activity=cachedActivity?'Using cached activity':n?label(n,'unread PR alert'):live&&prOnly?'PRs checked':live?'Full activity checked':'Sample activity refreshed'
  toast(warnings.length||queuedStatus?'Refresh needs attention':(boardStatus==='updated'?'Cards updated · ':'')+activity)
 }catch(error){
  refreshFailed=true
  const reason=canAdd?'Repository refresh failed. Previous activity kept. Try again.':
   error.message==='403'?'Pairing ended. Open Phone access on the Mac and scan a new code.':
   error.message==='500'?'The Mac could not load repository activity. Retry from the Mac.':
   'Cannot reach Branchview. Check that the Mac is awake, phone access is on and both devices are on the same Wi-Fi. Then tap Refresh.'
  queuedStatus=[queuedStatus,boardStatus==='updated'?'Cards updated.':'',reason].filter(Boolean).join(' ')
 }finally{
  busy=false
  if(rangePending&&!staleHost){
   rangePending=false
   if(delayed&&delayed.stamp!==selectionStamp())delayed=null
   if(!delayed&&loadedSelection!==selectionStamp())refresh()
  }
  render();$('.syncgroup .refresh')?.classList.add('refreshed');scheduleNext()
 }
}

function tokenGuide(src,wizard=false){
 const gh=src==='gh'
 const url=gh?'https://github.com/settings/personal-access-tokens/new?name=Branchview&contents=read&pull_requests=read&actions=read':'https://id.atlassian.com/manage-profile/security/api-tokens'
 const steps=gh?`<li>Choose an expiration and the <b>Resource owner</b> that owns your repositories.</li>
 <li>Choose <b>Only select repositories</b> and pick the repositories to track.</li>
 <li>Check that <b>Contents</b>, <b>Pull requests</b> and <b>Actions</b> are read-only. Click <b>Generate token</b>.</li>
 <li>Paste the token here. Your organization may need to approve access first.</li>`:
 `<li>Choose <b>Create API token with scopes</b>. Name it Branchview, choose an expiry date and select <b>Bitbucket</b>.</li>
 <li>Select these read scopes <code>read:repository:bitbucket</code> <code>read:pullrequest:bitbucket</code> <code>read:pipeline:bitbucket</code></li>
 <li>Review and click <b>Create token</b>. Copy it now. Atlassian shows it only once.</li>
 <li>${wizard?'Enter your Atlassian email and paste the token here.':'Use the Setup wizard to enter your Atlassian email and API token. The access token field above is for repository or workspace access tokens. '+action('wizard','Open setup wizard','textlink')}</li>`
 return `<details class="tokenGuide"><summary>How do I get a ${gh?'GitHub':'Bitbucket'} token?</summary>
 <ol><li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${gh?'Create a fine-grained GitHub token':'Open Atlassian API tokens'} ↗</a></li>${steps}</ol></details>`
}

function wizardPanel(){
 const providers=['gh','bb'].map(src=>{
  const info=details[providerName(src)]||{}, gh=src==='gh'
  const saved=(info.urls||[]).filter(r=>r.remembered)
  const linked=details.oauth?.[src]?.login
  const status=[saved.length?saved.length+' saved':'',linked?'Signed in':''].filter(Boolean).join(' · ')
  return `<details class="wizardProvider"><summary>${ic(src,22)}${sources[src]}<small>${status||'Add connection'}</small></summary>
  ${savedBrowsers(src)}
  ${saved.length?`<p>Saved · ${saved.slice(0,3).map(r=>esc(r.url.split('/').slice(3).join('/'))).join(', ')}${saved.length>3?' and '+(saved.length-3)+' more':''}</p><p>To verify one repository with a saved token, enter its URL below and choose Browse above.</p>`:''}
  ${!info.keychain||info.locked?'<p>Persistent setup needs an unlocked macOS Keychain. Use Connections for session-only access.</p>':`
  <label>${gh?'GitHub profile, organization or repository URL':'Repository or workspace URL'}<input type="url" id="${src}Url" placeholder="https://${gh?'github.com':'bitbucket.org'}/team/repo" maxlength="280" spellcheck="false"></label>
  ${gh?'<p>Use https://github.com/username for your own repositories or https://github.com/owner/repo for one repository.</p>':`<label>Atlassian email<input id="bbEmail" type="email" maxlength="254" placeholder="you@company.com"></label><p>Required for API tokens. Leave blank for workspace or repository access tokens.</p>`}
  <label>${gh?'Personal access token':'API or access token'}<input type="password" autocomplete="new-password" id="${src}Token" maxlength="4096" placeholder="Paste a read-only token"></label>
  ${tokenGuide(src,true)}
  <p>Allow read access to ${gh?'pull requests, contents and Actions':'repositories, pull requests and pipelines'}.</p>`}
  </details>`
 }).join('')
 return `<div class="pad connecthelp" id="wizardBox"><div id="wizardStep">
 ${window.devStamp?'<small class="devNote">Local development · Hot reload on</small>':''}
 <h3>1 · Connect accounts</h3><p>Add GitHub, Bitbucket or both. Saved connections stay in place unless you select those repositories again.</p>
 <form id="wizardForm" autocomplete="off">${providers}
 <button type="submit" class="primary">Test connections and continue</button></form></div>
 <p role="status" aria-live="polite" id="wizardStatus"></p></div>`
}
function wizardSelection(data){
 const known=new Set(repos.map((_,i)=>repoKey(i).toLowerCase()))
 const choices=data.names.map(spec=>{
  const existing=known.has(spec)
  return `<label class="providerRemember"><input type="checkbox" value="${esc(spec)}" ${existing?'data-existing="1"':''} ${data.names.length<=2&&!existing?'checked':''}>${ic(spec.slice(0,2),16)} ${esc(spec.slice(3))}${existing?' · already added':''}</label>`
 }).join('')
 return `<h3>2 · Choose repositories</h3>
 <p>Choose up to 100 at once. Only checked repositories receive this connection.</p>
 <input type="search" id="wizardSearch" aria-label="Search available repositories" placeholder="Search owner or repository">
 <div class="actionGroup">${action('wizardPick:select','Select new matches','textlink')}${action('wizardPick:clear','Clear matches','textlink')}</div>
 <small id="wizardCount" role="status"></small>
 <div class="oauthRows" id="wizardChoices">${choices}</div>
 <h3>3 · Save on this Mac</h3><p>Both options store credentials in your login Keychain. Reopen Branchview after restarting your Mac.</p>
 <div class="wizardActions">${action('wizard:save','Save permanently','primary')}${action('wizard:command','Generate terminal command','outline')}${action('wizard:back','Start over','textlink')}</div>`
}
function updateWizardChoices(op){
 const filter=$('#wizardSearch').value.trim().toLowerCase()
 const inputs=$$('#wizardChoices input')
 let selected=inputs.filter(i=>i.checked).length,shown=0
 for(const input of inputs){
  const visible=input.value.toLowerCase().includes(filter)
  input.closest('label').hidden=!visible
  if(!visible)continue
  shown++
  if(op==='clear'&&input.checked){input.checked=false;selected--}
  if(op==='select'&&!input.checked&&!input.dataset.existing&&selected<100){input.checked=true;selected++}
 }
 $('#wizardCount').textContent=shown+' of '+inputs.length+' shown · '+selected+' of 100 selected'
}
async function wizardAction(op,reuse){
 const box=$('#wizardBox'),step=$('#wizardStep'),msg=$('#wizardStatus')
 if(!box||box.dataset.busy)return
 const current=()=>box.isConnected&&panel.open
 const body={op,key:box.dataset.key,revision:catalogRevision}
 if(reuse)body.providers=reuse
 else if(op==='verify'){
  body.providers={}
  for(const src of ['gh','bb']){
   const url=$('#'+src+'Url')?.value?.trim(),token=$('#'+src+'Token')?.value?.trim()
   const email=src==='bb'?$('#bbEmail')?.value?.trim():''
   if(!url&&!token&&!email)continue
   if(!url||!token){msg.textContent='Enter both the URL and token for '+sources[src]+'.';return}
   body.providers[src]={url,token,email}
  }
  if(!Object.keys(body.providers).length){msg.textContent='Open GitHub or Bitbucket and enter a URL and token.';return}
  for(const src of Object.keys(body.providers))$('#'+src+'Token').value=''
 }
 if(op==='back')body.op='cancel'
 if(op==='save'||op==='command'){
  body.names=Array.from(step.querySelectorAll('input:checked'),el=>el.value)
  if(!body.names.length||body.names.length>100){msg.textContent='Choose 1–100 repositories.';return}
 }
 box.dataset.busy='1'
 if(op!=='status')msg.textContent=op==='verify'?'Checking access…':'Working…'
 try{
  const res=await fetch('/setup',{method:'POST',cache:'no-store',redirect:'error',headers:hostHeaders(),body:JSON.stringify(body)})
  if(res.status===412)hostChanged()
  const data=await res.json()
  if(!current())return
  if(!res.ok){msg.textContent=data.error||'Reload and try again.';return}
  msg.textContent=''
  if(op==='back'){show('wizard',true);return}
  if(op==='verify'){
   box.dataset.key=data.key
   step.innerHTML=wizardSelection(data)
   $('#wizardSearch').oninput=()=>updateWizardChoices()
   $('#wizardChoices').onchange=()=>updateWizardChoices()
   updateWizardChoices()
   panel.scrollTop=0
   return
  }
  if(data.done){
   applyCatalog(data)
   const added=new Set(data.connected)
   let skipped=0
   repos.forEach((_,i)=>{
    if(!added.has(repoKey(i).toLowerCase())||tracking(scopes[i]))return
    if(scopes[i]!=='hidden'&&tracked()<100)scopes[i]='brief'
    else skipped++
   })
   const saved=saveScopes()
   delete box.dataset.key
   step.innerHTML=`<h3>Saved in macOS Keychain</h3><p>${label(added.size,'repository')} connected. ${skipped?'Review tracking in Repositories.':''} ${saved?'':'Browser tracking settings last until reload.'}</p>
   <div class="wizardActions">${action('close','Done','primary')}${action('wizard:again','Add another connection','outline')}</div>`
   render()
   await refresh()
   return
  }
  if(op==='command'){
   step.innerHTML=`<h3>Run once in Terminal</h3><p>Use this Mac within ${data.seconds} seconds. Keep this code private. It expires five minutes after verification.</p>
   <textarea id="wizardCommand" rows="5" readonly>${esc(data.command)}</textarea>
   <div class="wizardActions">${action('copy:wizardCommand','Copy command','primary')}${action('wizard:back','Cancel and start over','outline')}</div>`
  }
  msg.textContent='Waiting for Terminal…'
  setTimeout(()=>{if(current())wizardAction('status')},1800)
 }catch{msg.textContent='Could not reach Branchview. Reload the dashboard and retry.'}
 finally{delete box.dataset.busy}
}

let phonePoll,phoneRequest=0
function phoneView(state){
 const button=(op,label,style='primary')=>action('phone:'+op,label,style)
 const stop=button('stop','Stop phone access','outline')
 if(state.error)return '<p role="alert">'+esc(state.error)+'</p><div class="actionGroup">'+button('status','Check again')+stop+'</div>'
 if(state.paired)return '<h3>Phone connected</h3><p>Your paired browser can view the workspace and edit cards while this Mac stays awake. Stop access before switching networks or pairing a different phone.</p>'+stop
 if(state.url){
  if(!state.pin)return '<h3>Code expired</h3><div class="tags">'+button('renew','New code')+stop+'</div>'
  return `<h3>Scan with your iPhone camera</h3><p>Use the same private Wi-Fi. Open the link and enter this one-time code.</p>
  <div class="phoneScan"><img width="216" height="216" src="data:image/png;base64,${esc(state.qr)}" alt="QR code for the private Branchview address"><span>${esc(state.url)}</span>
  <strong>${esc(state.pin)}</strong><small>Expires in ${Math.ceil(state.seconds/60)} min · One use</small></div>
  <p>If Safari shows a certificate warning, stop and check your certificate. Keep this Mac awake.</p>${stop}`
 }
 const intro='<h3>Connect your iPhone</h3><p>Use the same private Wi-Fi. A paired phone can see your workspace and edit cards. Access ends when you stop sharing or restart Branchview.</p>'
 if(state.needsSetup)return intro+'<h4>One-time setup</h4><p>Create a certificate for this Mac. Finder will select the public file to AirDrop to your iPhone. Only continue on personal devices where you can approve a trusted certificate.</p>'+button('prepare','Create certificate and show in Finder')
 const help=state.personal?`<details ${state.fresh?'open':''}><summary>Set up this iPhone once</summary><ol>
 <li>In Finder, share only <b>Branchview.cer</b> via AirDrop to your iPhone.</li>
 <li>On iPhone, open Settings → Profile Downloaded and install the certificate you just sent.</li>
 <li>Go to Settings → General → About → Certificate Trust Settings. Enable full trust only for your own Branchview certificate. Remove the profile when you stop using it.</li></ol>
 ${button('reveal','Show certificate in Finder','outline compact')}</details>`:''
 return intro+help+'<p>Start to display a QR code and a four-digit code for five minutes.</p>'+button('start','Start phone access')
}
async function phoneAction(op){
 const box=$('#phonePanel')
 if(!box||!live||!canAdd)return
 clearTimeout(phonePoll)
 const seq=++phoneRequest
 if(op!=='status')box.innerHTML='<p role="status">Updating phone access…</p>'
 try{
  const res=await fetch('/phone',{method:'POST',headers:hostHeaders(),cache:'no-store',redirect:'error',body:JSON.stringify({action:op})})
  if(res.status===412){box.innerHTML='<p>Branchview restarted. Reload the Mac tab to check phone access.</p>'+action('reload','Reload workspace','primary');return}
  const state=await res.json()
  if(seq!==phoneRequest||!box.isConnected||!panel.open)return
  if(state.stopped)return phoneAction('status')
  state.fresh=['prepare','reveal'].includes(op)
  box.innerHTML=phoneView(state)
  if(state.url||state.paired)phonePoll=setTimeout(()=>{if(panel.open&&box.isConnected)phoneAction('status')},3000)
 }catch{
  if(seq===phoneRequest)box.innerHTML=phoneView({error:'Could not reach Branchview. Reload this page and check phone access.'})
 }
}
