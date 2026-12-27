// Keep model suggestions separate from the underlying map and board.
let dailyResult=null,smartResult=null,smartNames={}
let dailyProvider='local',dailyPending=false,dailyNotice=null
const insightsEnabled=()=>live&&canAdd
const scopeLabels={mine:'My activity',team:'Team activity',custom:'Custom'}
const scopePrefs={}
function insightPrefs(kind){
 if(!scopePrefs[kind]){
  const saved=localRead('.insightScope.'+kind,{})
  const valid=list=>Array.isArray(list)?list.filter(x=>typeof x==='string'):[]
  scopePrefs[kind]={mode:Object.hasOwn(scopeLabels,saved.mode)?saved.mode:'mine',people:valid(saved.people),repos:valid(saved.repos)}
 }
 return scopePrefs[kind]
}
let personalNames
function insightRepos(){
 return repos.map((_,i)=>i).filter(i=>tracking(scopes[i])&&eligible.has(i)&&!mapHiddenRepos.has(repoKey(i))).map(repoKey)
}
function activityScope(kind,mode=insightPrefs(kind).mode){
 const prefs=insightPrefs(kind)
 if(!personalNames){
  const saved=localRead('.personalNames',[])
  personalNames=Array.isArray(saved)?saved.filter(n=>typeof n==='string'):[]
 }
 return {mode,prOnly,hidden:[...mapHidden],
  people:mode==='mine'?personalNames:mode==='custom'?prefs.people:[],
  repos:insightRepos().filter(r=>mode!=='custom'||!prefs.repos.length||prefs.repos.includes(r))}
}
function matchesScope(e,scope){
 const actor=people[e.p]
 if(!scope.repos.includes(repoKey(e.r))||scope.hidden.includes(actor))return false
 if(scope.mode==='mine')return e.mine||e.reason||scope.people.includes(actor)
 return scope.mode==='team'||!scope.people.length||scope.people.includes(actor)
}
function scopeControls(kind){
 const scope=activityScope(kind),prefs=insightPrefs(kind)
 const names=unique(events.filter(e=>eligible.has(e.r)&&tracking(scopes[e.r])&&visible(e)&&!mapHiddenRepos.has(repoKey(e.r))),'p').map(i=>people[i]).filter(n=>n&&!mapHidden.has(n)&&n!=='Unknown')
 function choices(field,title,available,selected){
  const values=[...new Set([...available,...selected])].sort()
  return '<details class="scopeChoices"><summary>'+title+' <span data-count="'+field+'">'+(selected.length||(field==='me'?'Auto':'All'))+'</span></summary><div>'+
   (field==='me'?'<small>Add other names you use.</small>':'<small>None selected includes all '+title.toLowerCase()+'.</small>')+
   values.map(value=>'<label><input type="checkbox" data-field="'+field+'" value="'+esc(value)+'" '+(selected.includes(value)?'checked':'')+'>'+esc(field==='repos'?value.split('/').pop():value)+(available.includes(value)?'':' (unavailable)')+'</label>').join('')+
   (!values.length?'<small>Refresh activity to see choices.</small>':'')+'</div></details>'
 }
 return '<div class="insightScope" data-scope="'+kind+'"><select aria-label="'+(kind==='daily'?'Daily briefing':'Standup')+' scope" data-field="mode">'+Object.entries(scopeLabels).map(([value,label])=>'<option value="'+value+'" '+(scope.mode===value?'selected':'')+'>'+label+'</option>').join('')+'</select>'+
 (scope.mode==='custom'?choices('people','People',names,prefs.people)+choices('repos','Repositories',insightRepos(),prefs.repos):scope.mode==='mine'?choices('me','Choose my names',names,personalNames):'')+'</div>'
}
for(const event of ['pointerdown','focusin'])document.addEventListener(event,e=>{
 for(const menu of $$('.scopeChoices[open]'))if(!menu.contains(e.target))menu.open=false
})
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return
 const menu=$('.scopeChoices[open]')
 if(!menu)return
 e.preventDefault()
 e.stopImmediatePropagation()
 menu.open=false
 menu.querySelector('summary').focus()
})
document.addEventListener('change',e=>{
 if(e.target.id==='insightProvider-daily'){
  dailyProvider=e.target.value
  dailyNotice=null
  $('#insightNotice-daily').textContent=''
  return
 }
 const el=e.target,root=el.closest?.('.insightScope')
 if(!root)return
 const kind=root.dataset.scope,field=el.dataset.field,prefs=insightPrefs(kind)
 if(field==='mode')prefs.mode=el.value
 else{
  const list=field==='me'?personalNames:prefs[field]
  if(el.checked)list.push(el.value)
  else list.splice(list.indexOf(el.value),1)
  root.querySelector('[data-count="'+field+'"]').textContent=list.length||(field==='me'?'Auto':'All')
 }
 if(!(field==='me'?remember('.personalNames',personalNames):remember('.insightScope.'+kind,prefs)))toast('Selection applies to this tab only')
 if(kind==='daily'||field==='me')dailyResult=null
 if(field==='mode')root.outerHTML=scopeControls(kind)
 if(kind==='daily'){
  dailyNotice=null
  $('#dailyCount').textContent=briefingCount()
  $('.pulseBrief .briefText')?.remove()
  $('#insightNotice-daily').textContent=''
  $('.pulseBrief [data-do="sendInsight:daily"]').textContent='Generate briefing'
 }else if(field==='me'&&page==='pulse')render()
 if(kind==='standup'){
  $('#customStandup').hidden=prefs.mode!=='custom'
  const field=$('#standupDraft')
  if(field.value===field.defaultValue){field.value=standupText();field.defaultValue=field.value}
  else $('#insightNotice-standup').textContent='Your existing draft was kept. Generate to replace it.'
  const hint=$('#scheduleScope')
  if(hint)hint.textContent='Save schedule to use '+scopeLabels[prefs.mode]+' with these filters.'
 }
})
function insightRows(kind,mode){
 if(!last||isStale())return []
 const floor=Date.now()-86400000
 const rows=mapEvents(kind==='map'?subset():kind==='daily'?subset().filter(e=>e.time>=floor):events.filter(e=>visible(e)&&tracking(scopes[e.r])&&e.time>=floor))
 const allowed=rows.filter(e=>eligible.has(e.r))
 if(kind!=='map'){const scope=activityScope(kind,mode);return allowed.filter(e=>matchesScope(e,scope)).slice(0,100)}
 const first=new Map(),extra=[]
 for(const e of allowed){
  if(first.has(e.t))extra.push(e)
  else first.set(e.t,e)
 }
 return [...first.values(),...extra].slice(0,100)
}
const insightKey=rows=>JSON.stringify(rows.map(e=>[e.ref,e.t,e.title,e.status,e.time]))
function completedLastDay(){
 const now=Date.now()
 return insightPrefs('daily').mode==='mine'?tasks.filter(t=>t.done&&!t.archived&&t.completedAt>=now-86400000&&t.completedAt<=now):[]
}
const dailyKey=rows=>JSON.stringify([activityScope('daily'),insightKey(rows),completedLastDay().map(t=>[t.title,t.completedAt])])
function briefingCount(){
 const rows=insightRows('daily')
 const count=rows.length?label(rows.length,'eligible event'):'No eligible activity'
 const done=completedLastDay().length
 return 'Last 24 hours within the selected range · '+count+(done?' · '+label(done,'completed card'):'')
}
function localBrief(rows,cards){
 const sections=new Map()
 function add(group,line){
  if(!sections.has(group))sections.set(group,[])
  sections.get(group).push('• '+line)
 }
 for(const card of cards)add('Completed cards',card.title)
 for(const e of rows){
  const group=e.status==='Failed'?'Failed checks':e.kind==='pr'?'Pull requests':e.kind==='build'?'Builds':'Changes'
  add(group,[repos[e.r][0],e.title,e.status,people[e.p]].filter(Boolean).join(' · '))
 }
 return [...sections].map(([name,lines])=>name+' ('+lines.length+')\n'+lines.slice(0,6).join('\n')+
  (lines.length>6?'\n+'+(lines.length-6)+' more':'')).join('\n\n')
}
// Render from request state. The map and refresh controls replace the entire dashboard.
async function generateDaily(){
 if(dailyPending)return
 const rows=insightRows('daily'),cards=completedLastDay(),key=dailyKey(rows)
 const provider=dailyProvider
 dailyPending=true
 dailyNotice=null
 try{
  if(!rows.length&&!cards.length)throw new Error(!last||isStale()?'Refresh Team pulse to load activity.':
   insightPrefs('daily').mode==='mine'?'No matching activity. Choose your contributor names or select Team activity.':'No matching activity in the last 24 hours. Check your dates, repositories and people.')
  if(provider!=='local')render()
  const text=provider==='local'?localBrief(rows,cards):(await aiRequest('insights',{
   kind:'daily',generate:true,provider,scope:activityScope('daily'),rows:rows.map(e=>[e.ref,e.t]),asOf:last?.getTime()
  })).text
  if(!text?.trim())throw new Error('The provider returned an empty briefing.')
  if(key!==dailyKey(insightRows('daily')))throw new Error('Activity changed. Generate again for the current selection.')
  dailyResult={key,text}
  dailyNotice=null
 }catch(e){
  dailyNotice={key:dailyKey(insightRows('daily')),message:e.message+(provider!=='local'&&(rows.length||cards.length)?' You can also choose Local draft.':'')}
 }finally{
  dailyPending=false
  if(page==='pulse')render()
 }
}
function dailyBrief(){
 if(!insightsEnabled())return ''
 const key=dailyKey(insightRows('daily'))
 const text=dailyResult?.key===key?dailyResult.text:''
 const notice=dailyPending?'Generating…':dailyNotice?.key===key?dailyNotice.message:''
 const disabled=dailyPending?' disabled':''
 return '<section class="card pulseBrief"><div><h2>'+ic('sparkle',17)+'Daily briefing</h2><small id="dailyCount">'+esc(briefingCount())+'</small></div>'+
 scopeControls('daily')+'<div class="tags"><select aria-label="Briefing provider" id="insightProvider-daily"'+disabled+'>'+modelOptions(dailyProvider)+'</select>'+
 '<button type="button" class="outline compact" data-do="sendInsight:daily"'+disabled+'>'+(text?'Regenerate':'Generate briefing')+'</button></div>'+
 '<div id="insightNotice-daily" role="status">'+esc(notice)+'</div>'+(text?'<div class="briefText" aria-live="polite">'+esc(text)+'</div>':'')+'</section>'
}
function smartMapTools(a){
 smartNames={}
 if(!insightsEnabled()||!a.length)return {}
 const rows=insightRows('map')
 if(!rows.length||unique(a,'t').length>100)return {}
 const active=smartResult&&smartResult.key===insightKey(rows)
 if(active)smartNames=smartResult.names
 const button=action(active?'resetSmart':'insight:map',ic('sparkle',16)+(active?'Original names':'Smart map'),'outline compact')
 if(!active)return {button}
 const edges=smartResult.edges.map(e=>'<div>'+action('node:t:'+e.from,esc(smartNames[e.from]),'textlink')+' depends on '+action('node:t:'+e.to,esc(smartNames[e.to]),'textlink')+' · '+esc(e.why)+'</div>').join('')
 return {button,info:'<details class="mapDeps"><summary>AI feature names · '+smartResult.edges.length+' suggested '+(smartResult.edges.length===1?'dependency':'dependencies')+'</summary>'+(edges||'No explicit dependencies found in the selected titles.')+'</details>'}
}
function modelOptions(selected){
 return [['local','Local draft'],['chatgpt','ChatGPT plan'],['claude','Claude API'],['api','Configured API']].filter(([id])=>
  (id!=='claude'||details.claude?.ready||selected==='claude')&&(selected||id!=='local')&&(id!=='api'||aiSettingsState.grouping?.ready||selected==='api')
 ).map(([id,name])=>'<option value="'+id+'" '+(selected===id?'selected':'')+'>'+name+'</option>').join('')
}
function providerPicker(kind){
 return '<select aria-label="AI provider" id="insightProvider-'+kind+'">'+modelOptions()+'</select>'
}
function generationButtons(kind){
 if(kind==='map')return action('sendInsight:map','Generate smart map','primary')
 return action('sendInsight:standup','Generate standup','primary','Generate a standup for me only')+
  action('teamStandup','Generate team standup','outline')+
  '<span id="customStandup" '+(insightPrefs('standup').mode==='custom'?'':'hidden')+'>'+action('customStandup','Generate custom standup','outline')+'</span>'
}
function insightPanel(kind){
 const description={
  daily:'Summarize what shipped, changed or got blocked in the last 24 hours across tracked repositories.',
  map:'AI suggests clearer feature names and possible dependencies based on activity titles. Choose Original names to undo the suggestions. Your repositories stay unchanged.',
  standup:'Generate standup uses only your activity and saved cards. Team and Custom use repository activity only.'
 }[kind]
 return '<div class="insightForm"><p>'+description+' Only AI-eligible activity is included, up to 100 events. Hidden people and repos are excluded from activity.</p>'+
 '<label>Provider'+providerPicker(kind)+'</label><div class="actionGroup" id="'+kind+'Actions">'+
 generationButtons(kind)+(details.claude?.ready?'':action('setup:claude','Connect Claude','textlink'))+action('ask','Connect ChatGPT','textlink')+'</div><div id="insightNotice-'+kind+'" aria-live="polite"></div></div>'
}
function standupTools(){
 if(!insightsEnabled())return ''
 return '<div id="standupScope">'+scopeControls('standup')+'</div><small id="activityLoad" role="status"></small>'+'<details class="standupTools"><summary>'+ic('sparkle',16)+'Generate with AI</summary>'+insightPanel('standup')+'</details>'+
 '<details class="standupTools"><summary>'+ic('clock',16)+'Schedule standup <span id="scheduleBadge"></span></summary><div id="scheduleSettings">Loading schedule…</div></details><div id="lastDraft"></div>'
}
async function openStandup(){
 loadStandup()
 const area=$('#standupScope')
 if(!area||!tracked()||(last&&!isStale()))return
 const note=$('#activityLoad'),draft=$('#standupDraft'),buttons=$$('#standupActions button')
 buttons.forEach(b=>b.disabled=true)
 note.textContent='Loading tracked activity…'
 if(!busy&&!delayed)await refresh()
 if(area!==$('#standupScope')||!panel.open)return
 if(delayed?.data&&delayed.stamp===selectionStamp()){
  const packet=delayed
  delayed=null
  installSnapshot(packet)
  render()
 }
 buttons.forEach(b=>b.disabled=false)
 note.textContent=last&&!isStale()?'':'Refresh Team pulse to load repository activity.'
 area.innerHTML=scopeControls('standup')
 if(draft.value===draft.defaultValue){draft.value=standupText();draft.defaultValue=draft.value}
}
async function loadStandup(save=false){
 const box=$('#scheduleSettings')
 if(!box)return
 const params=save?{scope:{...activityScope('standup'),prOnly:true},enabled:$('#scheduleEnabled').checked,days:$$('#scheduleDays input:checked').map(el=>+el.value),time:$('#scheduleTime').value,provider:$('#scheduleProvider').value}:{}
 try{
  const state=await aiRequest('schedule',params)
  if(box!==$('#scheduleSettings'))return
  $('#scheduleBadge').textContent=state.enabled?state.time+' · '+state.zone:'Off'
  const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((day,i)=>'<label><input type="checkbox" value="'+i+'" '+(state.days.includes(i)?'checked':'')+'>'+day+'</label>').join('')
  box.innerHTML='<label class="enableDraft"><input type="checkbox" id="scheduleEnabled" '+(state.enabled?'checked':'')+'>Generate a draft automatically</label>'+
   '<div id="scheduleDays">'+days+'</div><div class="scheduleFields"><label>Host time · '+esc(state.zone)+'<input type="time" id="scheduleTime" value="'+esc(state.time)+'"></label>'+
   '<label>Generate using<select id="scheduleProvider">'+modelOptions(state.provider)+'</select></label></div>'+
   '<p id="scheduleScope">'+(state.enabled?'Saved scope · '+(scopeLabels[state.scope?.mode]||'Board only')+'. ':'')+'Save to use '+scopeLabels[insightPrefs('standup').mode]+' and the current filters.</p>'+
   '<p>One schedule per workspace. Branchview must be running. New and updated schedules fetch only PR activity for the saved selection. My activity also uses saved cards. AI sends minimized titles and statuses to the provider. Local drafts stay on this computer.</p>'+
   '<div class="actionGroup">'+action('saveSchedule','Save schedule','primary')+action('ask','Connect ChatGPT','textlink')+'<span role="status" id="scheduleStatus"></span></div>'
  const latest=$('#lastDraft')
  latest.innerHTML=(state.error?'<p>'+esc(state.attempt)+' · '+esc(state.error)+'</p>':'')+(state.running?'<p>Generating scheduled draft…</p>':'')+
   (state.draft?'<details class="standupTools"><summary>Last draft · '+esc(new Date(state.generated).toLocaleString())+'</summary><textarea aria-label="Scheduled draft" id="scheduledDraft" rows="10">'+esc(state.draft)+'</textarea>'+action('copy:scheduledDraft',ic('copy',16)+'Copy scheduled draft','outline')+'</details>':'')
  if(state.running&&!save)setTimeout(()=>{if(box===$('#scheduleSettings')&&!box.closest('details').open&&panel.open)loadStandup()},5000)
  if(save)$('#scheduleStatus').textContent=state.enabled?' Schedule saved':' Schedule off'
 }catch(e){
  if(box!==$('#scheduleSettings'))return
  if(save)$('#scheduleStatus').textContent=' '+e.message
  else box.textContent=e.message
 }
}
async function requestInsight(kind,btn,mode=kind==='standup'?'mine':undefined){
 if(kind==='daily')return generateDaily()
 const box=$('#insightNotice-'+kind),provider=$('#insightProvider-'+kind),rows=insightRows(kind,mode)
 const key=insightKey(rows)
 const input={kind,generate:true,provider:provider.value,rows:rows.map(e=>[e.ref,e.t]),asOf:last?.getTime()}
 if(kind!=='map')input.scope=activityScope(kind,mode)
 const choice=kind==='map'?'':JSON.stringify(activityScope(kind))
 const draft=$('#standupDraft'),original=draft?.value
 provider.disabled=true
 const buttons=kind==='standup'?$$('#standupActions button'):[btn]
 buttons.forEach(b=>b.disabled=true)
 box.textContent=kind==='standup'?'Generating · '+scopeLabels[mode]+'…':'Generating…'
 try{
  const result=await aiRequest('insights',input)
  if(box!==$('#insightNotice-'+kind))return
  if(key!==insightKey(insightRows(kind,mode))||(kind!=='map'&&choice!==JSON.stringify(activityScope(kind))))throw new Error('Selection changed. Generate again.')
  if(kind==='standup'){
   if(draft.value!==original){
    box.innerHTML='<p>Your edits were kept. Here is the AI draft.</p><textarea rows="10" aria-label="AI draft">'+esc(result.text)+'</textarea>'
    return
   }
   const prefs=insightPrefs('standup')
   if(prefs.mode!==mode){
    prefs.mode=mode
    if(!remember('.insightScope.standup',prefs))toast('Selection applies to this tab only')
    $('#standupScope').innerHTML=scopeControls('standup')
    $('#customStandup').hidden=mode!=='custom'
    const hint=$('#scheduleScope')
    if(hint)hint.textContent='Save schedule to use '+scopeLabels[mode]+' with these filters.'
   }
   draft.value=result.text
   draft.defaultValue=result.text
   box.textContent=scopeLabels[mode]+' · Draft ready.'
   draft.focus()
  }else{
   smartResult={key,names:result.names,edges:result.edges}
   panel.close()
   render()
  }
 }catch(e){box.textContent=e.message}
 finally{provider.disabled=false;buttons.forEach(b=>b.disabled=false)}
}
function insightAction(op,a,btn){
 if(op==='insight')show('insight:'+a)
 else if(op==='resetSmart'){smartResult=null;render()}
 else if(op==='sendInsight')requestInsight(a,btn)
 else if(op==='teamStandup'||op==='customStandup')requestInsight('standup',btn,op==='teamStandup'?'team':'custom')
 else if(op==='saveSchedule')loadStandup(true)
 else return false
 return true
}
