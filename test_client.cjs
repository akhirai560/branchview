'use strict'
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const assert=require('node:assert/strict')
const test=require('node:test')
const crypto=require('node:crypto').webcrypto
const {performance}=require('node:perf_hooks')
const root=path.join(__dirname,'dist')
const files=['art','sync','workspace','analysis','ask','insights','planner','updates','portability','app']
function client(live=true){
const nodes=new Map(),storage=new Map()
function getElement(key){
 if(key.startsWith('.graph')||key.startsWith('.workmap'))return null
 if(!nodes.has(key))nodes.set(key,{
   dataset:{},classList:{toggle(){},remove(){},add(){},contains(){return false}},innerHTML:'',open:false,
   addEventListener(){},setAttribute(){},focus(){},showModal(){this.open=true},close(){this.open=false}
 })
 return nodes.get(key)
}
const sandbox=vm.createContext({
 window:{LOCAL_BRANCHVIEW:live,addEventListener(){},removeEventListener(){}},
 document:{querySelector:getElement,querySelectorAll(){return []},documentElement:getElement('html'),body:getElement('body'),fonts:{ready:{then(){}}},addEventListener(){}},
 navigator:{platform:'Linux'},matchMedia:()=>({matches:false,addEventListener(){}}),
 localStorage:{getItem(k){return storage.get(k)??null},setItem(k,v){storage.set(k,v)}},URL,URLSearchParams,
 crypto,clearTimeout(){},setTimeout(){},now:()=>performance.now(),bytes:Buffer.byteLength
})
for(const f of files){
 const filename=path.join(root,f+'.js')
 const source=fs.readFileSync(filename,'utf8').replace(/\nstart\(\);?\s*$/,'\n')
 vm.runInContext(source,sandbox,{filename,timeout:3000})
}
vm.runInContext(`
function simulate(n){
 repos=Array.from({length:500},(_,i)=>['team/service-'+(i+1),i%3?'gh':'bb'])
 scopes=repos.map((_,i)=>i<25?'brief':'quiet')
 people=Array.from({length:6},(_,i)=>'Dev '+i)
 topics=Array.from({length:n},(_,i)=>'ENG-'+i)
 briefs=topics.map(summary=>({summary}))
 last=new Date()
 loadedSelection=selectionStamp()
 events=topics.map((title,i)=>({kind:'pr',ref:'pr'+i,id:i,title,t:i,r:i%25,p:i%6,time:last.getTime()-i*1000,day:0,status:'Open'}))
 const summary=(html,ms)=>({elapsedMs:+ms.toFixed(2),bytes:bytes(html),buttons:(html.match(/<button/g)||[]).length})
 const start=now()
 const a=subset()
 prepareFeatures(a)
 const prepared=now()
 const pair=mapCard(a)+featureList(a)
 const rendered=now()
 const actual=mapCard(a)+activityCard(a)
 const combined=now()
 render()
 const end=now()
 return {records:n,topics:grouped.length,prepareMs:+(prepared-start).toFixed(2),pair:summary(pair,rendered-start),actual:summary(actual,combined-rendered+prepared-start),fullTeamPulse:summary($('#content').innerHTML,end-combined)}
}
`,sandbox)
return expression=>vm.runInContext(expression,sandbox,{timeout:5000})
}

for(const n of [250,1000,3750])test('Initial render remains bounded with '+n+' features',()=>{
 const run=client()
 const result=run('simulate('+n+')')
 assert.equal(result.topics,n)
 assert.ok(result.pair.buttons<60,'Large feature lists should be paginated')
 assert.ok(result.fullTeamPulse.buttons<100,'Team pulse should have a bounded initial render')
 assert.ok(result.fullTeamPulse.bytes<150000,'Too much initial markup for short PR records')
 const html=run("$('#content').innerHTML")
 assert.match(html,/ENG-0/)
 assert.doesNotMatch(html,new RegExp('ENG-'+(n-1)+'\\b'))
})
const portable=value=>JSON.parse(JSON.stringify(value))
function demo(){
 const run=client(false)
 run('setupSample();prepareFeatures(subset())')
 return run
}
test('Group changes preserve related builds and commits without moving older PRs',()=>{
 const run=demo()
 run(`const before=JSON.stringify(events),selected=events.filter(e=>e.ref==='pr482')
 const changed=groupedSnapshot(events,topics,briefs,selected,[{name:'Changed',summary:'Summary',why:'Details',ids:[0]}],'Manual',subset())
 const moved=changed.events.filter(e=>changed.topics[e.t]==='Changed')`)
 assert.equal(run('JSON.stringify(events)===before'),true)
 assert.equal(run("moved.filter(e=>e.kind==='pr').length"),1)
 assert.equal(run("moved.filter(e=>e.kind==='build').length"),1)
 assert.equal(run("moved.filter(e=>e.kind==='push').length"),3)
 assert.equal(run("changed.events.find(e=>e.ref==='pr454').t"),0)
})
test('Ambiguous branch matches stay separate and exact heads take precedence',()=>{
 const run=demo()
 const result=run(`{
  const p1={kind:'pr',ref:'a',r:0,t:0,branch:'same',sha:'111'},p2={...p1,ref:'b',sha:'222'}
  const push={kind:'push',r:0,t:0,branch:'same',ref:'event'}
  const other={...push,ref:'build',kind:'build',sha:'222'}
  const hidden={...push,r:2,ref:'hidden',sha:'111'}
  const inputs=[p1,p2,push,other,hidden]
  const groups=[0,1].map(i=>({name:'N'+i,summary:'S',why:'W',ids:[i]}))
  groupedSnapshot(inputs,['Old'],[{}],[p1,p2],groups,'Sample',inputs.slice(0,-1)).events.map(e=>e.t)
 }`)
 assert.deepEqual(portable(result),[1,2,0,2,0])
})
test('Reject duplicate, fractional, missing, unknown or malformed assignments',()=>{
 const run=client()
 run("const group=ids=>({name:'Checkout',summary:'New form',why:'Same issue',ids})")
 for(const raw of ['[group([1,1])]','[group([0])]','[group([0,1.5])]','[group([0,2])]','[group([0]),group([1]),group([])]','[{...group([0,1]),extra:0}]','[{...group([0,1]),name:"   "}]']){
  assert.throws(()=>run('validatedGroups('+raw+',2)'))
 }
 assert.equal(run('validatedGroups([group([0,1])],2).length'),1)
})
test('Chat export omits author, branch, body and repository names and scrubs common secrets',()=>{
 const run=demo()
 const text=run(`const e={...events.find(e=>e.ref==='pr482'),title:'Request https://example.org/ab person@example.org ghp_00000000000 password=abcdef'}
 analysis={pool:[e],selection:new Set([e.ref])}
 makeBatch()
 chatPrompt()`)
 assert.doesNotMatch(text,/agent-core|Arjun|feat\/memory|empty sessions|example\.org|ghp_|abcdef/)
 assert.match(text,/\[link\].*\[email\].*\[redacted\]/)
 assert.match(text,/"repo":"R1"/)
 const batch=run('analysis.batch')
 run('makeBatch()')
 assert.notEqual(run('analysis.batch'),batch)
 run(`$('#pasteAI').value='{"batch":"old","groups":[]}'
 parseAI()`)
 assert.match(run("$('#analysisStatus').textContent"),/different selection/)
})
test('Hidden activity does not leak through titles, summaries, assignments or alerts',()=>{
 const run=demo()
 run("scopes[2]='hidden';prepareFeatures(subset())")
 assert.equal(run("subset().some(e=>e.r===2)||actionable().some(e=>e.r===2)||notices().some(e=>e.r===2)"),false)
 assert.doesNotMatch(run('topicName(2)+briefFor(2).summary'),/Threat detection|resource/i)
 run("scopes[2]='quiet';prepareFeatures(subset())")
 assert.equal(run("actionable().some(e=>e.ref==='pr217')"),true)
 assert.equal(run("subset().some(e=>e.r===2)"),false)
})
test('Repository entry accepts canonical forms and blocks credential-bearing addresses',()=>{
 const run=client()
 assert.deepEqual(portable(run("parseRepos('gh:org/.github, https://github.com/ORG/.github.git,https://bitbucket.org/team/project/')")),['gh:org/.github','bb:team/project'])
 for(const u of ['gh:x/..','gh:org/.git','bb:org/.','https://key@github.com/org/project','https://github.com/a/b?q=x','https://github.com/a/b/pulls','gh:x/'+'a'.repeat(255)]){
  assert.throws(()=>run('parseRepos('+JSON.stringify(u)+')'))
 }
})
test('Three-way merge preserves independent additions, changes and removals',()=>{
 const run=client()
 const m=run('mergeCards')
 const original=[{id:1,title:'A'},{id:2,title:'B'}]
 const changed={id:1,title:'C'},added={id:3,title:'D'}
 assert.deepEqual(portable(m(original,[changed,original[1]],[original[0],added])),{cards:[changed,added],conflicts:[]})
 const remote=[{id:1,title:'Changed remotely'},original[1]]
 assert.equal(m(original,[changed],remote).conflicts.length,1)
 assert.deepEqual(portable(m(original,[changed],remote,{1:'here'}).cards),[changed])
 assert.deepEqual(portable(m(original,[],remote,{1:'host'}).cards),[remote[0]])
 assert.equal(m(original,[original[1]],remote).conflicts.length,1)
 assert.equal(m(original,[],[]).conflicts.length,0)
})
test('An edit during save triggers a second write based on the confirmed version',async()=>{
 const run=client()
 await run(`const writes=[]
 api=async(path,data)=>{
  writes.push(data)
  if(writes.length===1){tasks[0].title='Edited';save()}
  return {version:data.version+1}
 }
 tasks=[{id:1,title:'First'}]
 save()`)
 assert.deepEqual(portable(run('writes.map(w=>[w.version,w.tasks[0].title])')),[[0,'First'],[1,'Edited']])
 assert.equal(run('pending.dirty||boardBusy'),false)
})
test('Deferred board reload cannot undo edits made while a drawer is open',async()=>{
 const run=client()
 await run(`panel.open=true
 api=async()=>({version:1,tasks:[{id:1,title:'Host'}]})
 loadBoard()`)
 assert.equal(run('tasks.length'),0)
 run("panel.open=false;applyDelayed()")
 assert.equal(run('tasks[0].title'),'Host')
 await run('panel.open=true;loadBoard()')
 run("tasks[0].title='Editing here';pending.epoch++;panel.open=false;applyDelayed()")
 assert.equal(run('tasks[0].title'),'Editing here')
})
test('A host change stops model requests and keeps unsaved work available',async()=>{
 const run=client()
 run("hostId='alpha';canAdd=true;tasks=[{id:1,title:'Mine'}];pending.dirty=true;cadence=30;hostChanged();let attempted=0;fetch=()=>{attempted++}")
 await assert.rejects(run("aiRequest('test',{})"),/reload/)
 assert.equal(run('attempted+cadence'),0)
 assert.match(run('syncReport()'),/Download board/)
 assert.equal(run('tasks[0].title'),'Mine')
})

test('Standup uses titles and omits notes, links and session identifiers',()=>{
 const run=demo()
 const text=run("tasks=[{id:1,title:'Write tests',note:'private note',url:'https://example.org/',session:'secret-session',done:true,completedAt:Date.now()}];standup()")
 assert.match(text,/Completed today[\s\S]*Write tests/)
 assert.doesNotMatch(text,/private note|secret-session|example.org/)
})
test('Refresh intervals respect visibility, editing, busy and host change',()=>{
 const run=client()
 run(`let job=null,ms=0,hits=0
 clearTimeout=()=>{job=null}
 setTimeout=(fn,duration)=>{job=fn;ms=duration;return 1}
 refresh=()=>{hits++}
 scheduleNext()`)
 assert.equal(run('job'),null)
 for(const n of [10,30,60])assert.equal(run('cadence='+n+';scheduleNext();ms'),n*60000)
 assert.equal(run("document.hidden=true;job();document.hidden=false;panel.open=true;job();panel.open=false;busy=true;job();hits"),0)
 assert.equal(run('busy=false;job();hits'),1)
 assert.equal(run('staleHost=true;scheduleNext();job'),null)
})
test('A remembered feature contains only user-approved names and refs and needs all its PRs',()=>{
 const run=demo()
 const saved=run(`const suggestion=[{name:'Alert filters',summary:'Sensitive detail',why:'Internal issue',ids:[0,1]}]
 const remembered=storedNames(suggestion,['pr217','pr364'].map(ref=>events.find(e=>e.ref===ref)))
 remember('.grouping',remembered)
 savedSet()`)
 assert.deepEqual(portable(saved),[{name:'Alert filters',refs:['pr217','pr364']}])
 assert.equal(run("scopes[2]='hidden';restoreNames();topics.includes('Alert filters')"),false)
 assert.equal(run("scopes[2]='brief';restoreNames();topics.includes('Alert filters')"),true)
 assert.equal(run("events.filter(e=>topics[e.t]==='Alert filters'&&e.kind==='pr').length"),2)
 assert.doesNotMatch(run('JSON.stringify(briefs)'),/Sensitive detail|Internal issue/)
 assert.equal(run("remember('.grouping',[{name:'Broken',refs:['a','a']}]);savedSet().length"),0)
})
test('Demo grouping separates the API and user interface without contacting a provider',()=>{
 const run=demo()
 run("analysis={rows:subset().filter(e=>e.t===1&&e.kind==='pr')};sampleAI()")
 assert.equal(run('analysis.groups.length'),2)
 assert.equal(run("analysis.groups.flatMap(g=>g.ids).length"),10)
 assert.match(run("suggested()"),/Remember these groups/)
 assert.equal(run("savedSet().length"),0)
})
test('Model setup cannot start a second picker on top of an existing preview',()=>{
 const run=demo()
 run("beginAnalysis();makeBatch();show('reviewAI');show('setup:ai');const prior=analysis;beginAnalysis()")
 assert.equal(run('analysis===prior'),true)
 assert.ok(run('analysis.rows.length>0'))
 assert.doesNotMatch(run('aiSettings()'),/Open AI brief/)
})
test('Reloading a saved set keeps same-day pushes and builds with their PR',()=>{
 const run=demo()
 run(`analysis={rows:subset().filter(e=>e.kind==='pr')};sampleAI()
 remember('.grouping',storedNames(analysis.groups,analysis.rows))
 restoreNames();prepareFeatures(subset())`)
 assert.equal(run('grouped.length'),5)
 assert.equal(run("grouped.find(g=>topics[g.id]==='Agent memory').matches.length"),5)
 assert.equal(run("grouped.find(g=>topics[g.id]==='Threat detection').matches.length"),5)
 assert.equal(run("events.find(e=>e.ref==='pr454').t"),0)
 assert.equal(run("events.find(e=>e.ref==='pushb2e16f1').t"),2)
})
test('Failed provider feeds retain the prior snapshot and show a clear warning',()=>{
 const run=client()
 run(`simulate(25);const prior=last
 const data={revision:catalogRevision,coverage:{gh:{attempted:4,succeeded:0}},warnings:['Unavailable'],events:[]}
 installSnapshot({data,stamp:selectionStamp(),previous:true})`)
 assert.ok(run('refreshFailed&&events.length===25&&last===prior'))
 assert.match(run('syncReport()'),/last successful snapshot/)
 assert.equal(run("connectionLabel('gh')[1]"),'bad')
})
test('Activity arriving during an open panel defers board and feed together',async()=>{
 const run=client()
 await run(`simulate(30);panel.open=true
 api=async path=>path==='board'?{version:2,tasks:[{id:1,title:'Remote'}]}:{revision:catalogRevision,events:[],topics:[],briefs:[],people:[],asOf:Date.now(),coverage:{},warnings:[]}
 refresh()`)
 assert.ok(run('!!delayed&&tasks.length===0&&events.length===30'))
 run('panel.open=false;applyDelayed()')
 assert.ok(run("!delayed&&tasks[0].title==='Remote'&&events.length===0"))
})
test('Team update includes filtered features and build health and never contacts a model',()=>{
 const run=demo()
 const text=run("fetch=()=>{throw new Error('Unexpected request')};teamDraft()")
 assert.match(text,/Interactive chat — 10 PRs/)
 assert.match(text,/1 failing build/)
 assert.doesNotMatch(text,/Priya Shah|memory retrieval PR|demo0/)
 run("scopes[2]='hidden';prepareFeatures(subset())")
 const filtered=run('teamDraft()')
 assert.doesNotMatch(filtered,/Threat detection|API integration tests|failing build/)
 assert.match(filtered,/Add severity filters/)
})
test('Quick picks support personal reviews, favourites, watch scope and matching search',()=>{
 const run=demo()
 run("beginAnalysis();quickSelect('mine')")
 assert.deepEqual(portable(run('[...analysis.selection]')),['pr482','pr217'])
 run("stars.add(repoKey(2));quickSelect('stars')")
 assert.ok(run("analysis.selection.has('pr217')&&!analysis.selection.has('pr482')"))
 run("quickSelect('watched')")
 assert.ok(run("analysis.pool.filter(e=>analysis.selection.has(e.ref)).every(e=>scopes[e.r]==='watch')"))
 run("analysis.query='agent-core #482';quickSelect('matching')")
 assert.deepEqual(portable(run('[...analysis.selection]')),['pr482'])
})
test('Combine and separate PRs locally, then undo without losing assignments',()=>{
 const run=demo()
 run("beginAnalysis(1);makeBatch();sampleAI();const original=JSON.stringify(analysis.groups);combineGroups(1,0)")
 assert.equal(run('analysis.groups.length'),1)
 assert.equal(run('analysis.groups[0].ids.length'),10)
 run("separatePR(0,2);validatedGroups(analysis.groups,analysis.rows.length)")
 assert.deepEqual(portable(run('analysis.groups[1].ids')),[2])
 run("analysisAction('undoEdit');analysisAction('undoEdit')")
 assert.equal(run('JSON.stringify(analysis.groups)===original'),true)
})
test('Latest 20 honours filtering and warns about previously selected PRs outside search',()=>{
 const run=demo()
 run("beginAnalysis();analysis.query='agent-core #482'")
 assert.match(run('selectedText()'),/13 outside search/)
 run("analysisAction('selectRecent');makeBatch()")
 assert.deepEqual(portable(run('[...analysis.selection]')),['pr482'])
 assert.match(run('inspectSelection()'),/R1 · agent-core #482/)
 assert.doesNotMatch(run('inspectSelection()'),/web-console/)
})
test('Refreshing restores the original demo baseline after multiple temporary edits',async()=>{
 const run=demo()
 run(`openPage=()=>{}
 for(const name of ['Earlier grouping','Latest grouping']){
  const row=events.find(e=>e.ref==='pr482')
  analysis={rows:[row],groups:[{name,summary:'sample',why:'manual',ids:[0]}],via:'Manual'}
  applyGrouping()
 }`)
 assert.equal(run("topics[events.find(e=>e.ref==='pr482').t]"),'Latest grouping')
 await run('refresh()')
 assert.equal(run("topics[events.find(e=>e.ref==='pr482').t]"),'Agent memory')
 assert.ok(run("events.some(e=>e.ref==='pr900')"))
})
test('The local API sees only selected references and returns a separate exact preview before approval',async()=>{
 const run=client()
 await run(`simulate(12)
 eligible=new Set([0,1,2])
 hostId='runA'
 canAdd=true
 const profile={ready:true,provider:'responses',host:'model.example',model:'approved'}
 aiSettingsState={grouping:profile,avatar:{ready:false},auto:false}
 const sent=[]
 fetch=async(path,request)=>{
  sent.push({path,headers:request.headers,body:JSON.parse(request.body)})
  const data=path==='/ai/preview'?{records:analysis.records,size:120,profile,signature:'signature',body:JSON.stringify(analysis.records),cached:true,usage:{available:false,limit:0,used:0}}:
  {cached:true,groups:[{name:'Approved feature',summary:'New workflow',why:'Related work',ids:[0,1,2]}]}
  return {ok:true,status:200,json:async()=>data}
 }
 beginAnalysis();makeBatch();show('reviewAI')
 $('#analysisStatus').scrollIntoView=()=>{}
 const button={isConnected:true}
 useModel(button,false)`)
 assert.equal(run('sent.length'),1)
 assert.equal(run('sent[0].path'),'/ai/preview')
 assert.equal(run("sent[0].headers['X-Branchview-Host']"),'runA')
 assert.deepEqual(portable(run('Object.keys(sent[0].body).sort()')),['asOf','extra','refs'])
 assert.deepEqual(portable(run('sent[0].body.refs')),['pr0','pr1','pr2'])
 assert.match(run('apiPreview()'),/Use cached result/)
 assert.doesNotMatch(run('apiPreview()'),/Send to model/)
 await run('useModel(button,true)')
 assert.equal(run('sent.length'),2)
 assert.equal(run('sent[1].path'),'/ai/run')
 assert.equal(run('sent[1].body.signature'),'signature')
 assert.equal(run('sent[1].body.cachedOnly'),true)
 assert.equal(run('analysis.groups[0].name'),'Approved feature')
 assert.equal(run("topics.includes('Approved feature')"),false)
})
test('Configuration examples clear inherited host sharing settings',()=>{
 const run=client()
 for(const key of ['openai','responses','azure','anthropic','ollama']){
  const html=run("formatHelp('"+key+"')")
  assert.match(html,/unset BV_AI_KEY BV_AVATAR_AI BV_SEND_DESCRIPTIONS/)
  assert.match(html,/BV_AI_MODE=manual/)
  assert.doesNotMatch(html,/export BV_AI_KEY=/)
 }
})

test('Upgrade steps and backup permissions reflect the active device',()=>{
 const run=client()
 const phone=run('updatesPanel()')
 assert.match(phone,/pair this device again/)
 assert.doesNotMatch(phone,/Create backup on host/)
 const host=run('canAdd=true;updatesPanel()')
 assert.match(host,/Create backup on host/)
 assert.match(host,/--doctor/)
 const sample=demo()('updatesPanel()')
 assert.match(sample,/Updating the demo/)
 assert.doesNotMatch(sample,/Create backup on host|make both backups/)
})
test('Host backup handles a busy host and requires reloading after a restart',async()=>{
 const run=client()
 run("canAdd=true;let calls=0;api=async()=>{calls++;throw new Error('409')};const btn={disabled:false}")
 await run('createHostBackup(btn)')
 assert.match(run("$('#backupStatus').textContent"),/Another backup/)
 assert.equal(run('btn.disabled'),false)
 await run("api=async()=>{calls++;staleHost=true;throw new Error('412')};createHostBackup(btn)")
 assert.match(run("$('#backupStatus').textContent"),/Reload/)
 await run('createHostBackup(btn)')
 assert.equal(run('calls'),2)
})
test('Former subcards display independently and retain due dates',()=>{
 const run=demo()
 run("tasks=[{id:1,title:'Launch'},{id:2,title:'QA',parentId:1,due:localDay()}];boardFilter='all'")
 assert.equal((run('board()').match(/class="ticket"/g)||[]).length,2)
 assert.doesNotMatch(run('board()'),/subcard|data-move|raiseCard|lowerCard/)
 assert.match(run("dueFilter='today';board()"),/1 outstanding/)
 run('removeTask(1)')
 assert.ok(run('tasks.length===1&&!tasks[0].parentId'))
})
test('Concurrent parent removal promotes newly added child',()=>{
 const run=demo()
 assert.ok(run("const root={id:1,title:'A'},child={id:2,title:'B',parentId:1};const result=mergeCards([root],[root,child],[]);result.cards.length===1&&!result.cards[0].parentId&&child.parentId===1"))
})
test('Compact editor keeps the selected list, reading type and existing card details',()=>{
 const run=demo()
 run(`tasks=[];page='work'
 function submitCard(title,dataset){
  for(const [k,v] of Object.entries({name:title,url:''}))$('#'+k).value=v
  panel.onsubmit({preventDefault(){},target:{id:'taskform',dataset}})
 }
 submitCard('Release',{lane:'In progress',type:'Read'})
 const parentId=tasks[0].id
 submitCard('Deploy',{parent:String(parentId),lane:'Done',type:'Task'})
 `)
 assert.ok(run("tasks[1].lane==='In progress'&&tasks[1].type==='Read'&&tasks[0].done&&!tasks[0].parentId"))
 const html=run("editor(tasks[0],0,false,'')")
 assert.doesNotMatch(html,/Parent and subcards|id="(stage|kind|priority|due|notes|parentCard|subtitles)"/)
 assert.doesNotMatch(html,/cardTopic|cardLabels/)
 run(`Object.assign(tasks[0],{note:'Keep',priority:'High',due:'2030-01-01',position:7,type:'Feature'})
 const before={...tasks[0]}
 submitCard('Updated',{id:String(before.id)})`)
 assert.ok(run("tasks[0].title==='Updated'&&['parentId','note','priority','due','position','type','lane','done','completedAt'].every(k=>before[k]===tasks[0][k])"))
})
test('Host offers both provider forms, remembered connections and session fallback',()=>{
 const run=client()
 run("canAdd=true;details={github:{keychain:true,urls:[{url:'https://github.com/team/web',remembered:true}]},bitbucket:{keychain:false,urls:[]}}")
 const gh=run("instructions('gh')")
 assert.match(gh,/Change token/)
 assert.match(gh,/data-src="gh"/)
 assert.match(gh,/Remember connection/)
 assert.match(gh,/type="password"/)
 const bb=run("instructions('bb')")
 assert.match(bb,/bitbucket.org/)
 assert.doesNotMatch(bb,/Remember connection/)
 assert.doesNotMatch(run("canAdd=false;instructions('gh')"),/type="password"/)
})

test('OAuth on the host offers private scope disclosure and a Bitbucket callback',()=>{
 const run=client()
 run("canAdd=true;details={oauth:{gh:{},bb:{}}}")
 assert.match(run("instructions('gh')"),/including write access/)
 assert.match(run("instructions('bb')"),/8765\/oauth\/bitbucket\/callback/)
 assert.match(run("instructions('bb')"),/Use MCP with an external assistant/)
 assert.doesNotMatch(run("canAdd=false;instructions('gh')"),/oauthForm/)
})

test('Setup wizard leaves saved providers optional and offers both save paths',()=>{
 const run=client()
 run("canAdd=true;details={github:{keychain:true},bitbucket:{keychain:true,urls:[{remembered:true,url:'https://bitbucket.org/team/web'}]}}")
 const panel=run('wizardPanel()')
 assert.match(panel,/team\/web/)
 assert.match(panel,/ghToken/)
 assert.match(panel,/bbEmail/)
 assert.doesNotMatch(panel,/input[^>]* required/)
 const choices=run("wizardSelection({names:['gh:example/site']})")
 assert.match(choices,/Save permanently/)
 assert.match(choices,/Generate terminal command/)
 assert.match(choices,/checked/)
})

test('Setup links to scoped tokens with read permissions and email guidance',()=>{
 const run=client()
 const html=run('details={github:{keychain:true},bitbucket:{keychain:true}};wizardPanel()')
 assert.match(html,/github.com\/settings\/personal-access-tokens\/new\?name=Branchview&amp;contents=read&amp;pull_requests=read&amp;actions=read/)
 assert.match(html,/id.atlassian.com\/manage-profile\/security\/api-tokens/)
 for(const scope of ['repository','pullrequest','pipeline'])assert.ok(html.includes('read:'+scope+':bitbucket'))
 assert.match(html,/Enter your Atlassian email/)
 assert.doesNotMatch(html,/write:/)
})


test('My work keeps separate checklists and independently completed points',()=>{
 const run=demo()
 run("tasks=[{id:1,title:'Ship',topic:'Mobile <v1>',labels:['Design'],checklists:[{title:'QA',items:[{text:'Sign in',done:false}]},{title:'Launch',items:[{text:'Deploy',done:false}]}]}];boardFilter='all';dueFilter='all'")
 assert.doesNotMatch(run('board()'),/Mobile &lt;v1&gt;|Design/)
 run("checkPoint('1:0:0')")
 assert.equal(run("localRead('',[])[0].checklists[0].items[0].done"),true)
 assert.ok(run('!tasks[0].checklists[1].items[0].done&&!tasks[0].done'))
 assert.match(run("boardQuery='deploy';board()"),/QA progress/)
 assert.doesNotMatch(run("boardQuery='unrelated';board()"),/QA progress/)
 assert.match(run("boardQuery='';handleBoardAction('pointHide','1','0');board()"),/Show all/)
 assert.doesNotMatch(run('board()'),/Sign in/)
})
test('Copy, archive and restore preserve independent checklist values and custom columns',()=>{
 const run=demo()
 run("tasks=[{id:1,title:'Release',checklists:[{title:'QA',items:[{text:'Check',done:false}]}]}];setColumn(tasks[0],'Final QA');cardOperation('duplicate',1)")
 assert.equal(run('tasks.length'),2)
 assert.ok(run("tasks.every(t=>columnOf(t)==='Final QA'&&!t.done)"))
 run("checkPoint(tasks[0].id+':0:0');cardOperation('archiveCard',1)")
 assert.equal(run('tasks[1].checklists[0].items[0].done'),false)
 assert.equal(run("(board().match(/class=\"ticket\"/g)||[]).length"),1)
 assert.match(run('showArchive=true;board()'),/Restore/)
 run("cardOperation('archiveCard',1);showArchive=false;reposition(tasks[1],tasks.map(t=>t.id),tasks[0].id,false)")
 assert.equal(run('tasks[1].position'),0)
 assert.match(run('board()'),/Final QA/)
})

test('Work map keeps hidden people out of both views and preserves the activity feed',()=>{
 const run=client()
 run("simulate(3);topics[1]='Unassigned · team/service-2';mapHidden.add('Dev 0');saveMapPeople()")
 assert.equal(run("localRead('.mapHidden',[])[0]"),'Dev 0')
 assert.equal(run('subset().length'),3)
 assert.match(run('mapPeoplePanel()'),/data-map-person="Dev 0" >/)
 for(const mode of ['map','list']){
  const html=run("mode='"+mode+"';mapCard(subset())")
  assert.doesNotMatch(html,/Dev 0|service-1|ENG-0/)
  assert.match(html,/Unassigned · service-2/)
  assert.match(html,/title="team\/service-2"/)
  assert.doesNotMatch(html,/>team\/service-2</)
 }
 assert.match(run("people.forEach(n=>mapHidden.add(n));mapCard(subset())"),/Show everyone/)
})

test('My work keeps the board separate from Reading list',()=>{
 const run=demo()
 const board=run("tasks=[];boardFilter='all';board()")
 assert.doesNotMatch(board,/Coding sessions|Keep learning|Manage updates|Browse new posts|boardextra|data-do="board:/)
 assert.match(board,/Add a card to To do/)
 assert.match(run("boardQuery='missing';board()"),/No cards match these filters.*Clear filters/)
 run("resetBoardFilters()")
 assert.match(run("boardFilter='read';board()"),/Browse new posts/)
})

test('Restoring a parent brings back its subcards without extra restore actions',()=>{
 const run=demo()
 const archive=run("tasks=[{id:1,title:'Launch',archived:true},{id:2,title:'QA',parentId:1}];showArchive=true;board()")
 assert.match(archive,/archiveCard:1/)
 assert.doesNotMatch(archive,/archiveCard:2/)
 const restored=run("cardOperation('archiveCard',1);showArchive=false;board()")
 assert.match(restored,/Launch/)
 assert.match(restored,/QA/)
})

test('Moving a search result preserves the positions of hidden peers in the full order',()=>{
 const run=demo()
 run("tasks=[{id:1,title:'Alpha',position:0},{id:2,title:'Other',position:1},{id:3,title:'Alpha two',position:2}];boardQuery='alpha';move(3,0,1,false)")
 assert.equal(run("tasks.slice().sort(compareCards).map(x=>x.id).join(',')"),'3,1,2')
 assert.equal(run("new Set(tasks.map(t=>t.position)).size"),3)
})

test('Cancel discarding a card draft on Escape, backdrop, Back and Close',()=>{
 const run=demo()
 run(`let prompts=0, prevented=false
 const confirm=()=>{prompts++;return false}
 panel.showModal()
 const form=$('#taskform')
 form.id='taskform'
 panel.oninput({target:{form}})
 panel.oncancel({preventDefault(){prevented=true}})
 panel.getBoundingClientRect=()=>({left:10})
 dismissOutside({target:panel,clientX:1,preventDefault(){},stopImmediatePropagation(){}})
 for(const op of ['back','close'])document.onclick({target:{closest:()=>({dataset:{do:op}})}})`)
 assert.equal(run('prompts'),4)
 assert.ok(run('prevented&&panel.open&&form.dataset.modified'))
})

test('Sidebar ranks at most five active tracked repos and retains the full catalog',()=>{
 const run=client()
 run(`simulate(8);scopes[0]='hidden';scopes[1]='quiet';events.push({...events[7],time:1},{...events[6],day:7});shell()`)
 assert.deepEqual(portable(run('sidebarRepos()')),[7,2,3,4,5])
 const html=run("$('#sidebar').innerHTML")
 assert.equal((html.match(/data-do="openrepo:/g)||[]).length,5)
 assert.match(html,/All repositories<\/span><em>500/)
 assert.doesNotMatch(html,/go:sessions/)
 assert.equal(run('events=[];sidebarRepos().length'),0)
})
test('Legacy cards retain ordinary links without session controls',()=>{
 const run=demo()
 const html=run("const oldCard={id:1,title:'Old',session:'demo0',sessionUrl:'https://example.org/session',url:'https://example.org/article'};taskCard(oldCard)+editor(oldCard,0,false)")
 assert.match(html,/example.org\/article/)
 assert.doesNotMatch(html,/session/i)
})

test('Map accepts 100 per column and repository filtering also updates List',()=>{
 const run=client()
 run(`simulate(101);people=events.map((e,i)=>'Person '+i);events.forEach((e,i)=>{e.r=i;e.p=i;scopes[i]='watch'});prepareFeatures(subset())`)
 assert.ok(run("tooLarge(subset())"))
 run("mapHiddenRepos.add(repoKey(100));saveMapRepos()")
 assert.equal(run('mapEvents(subset()).length'),100)
 assert.equal(run('(mapCard(subset()).match(/data-node=/g)||[]).length'),300)
 assert.match(run("mapReposPanel()"),/data-map-repo="gh:team\/service-101" >/)
 assert.equal(run("mode='list';mapCard(subset()).includes('ENG-100<')"),false)
 assert.equal(run("localRead('.mapHiddenRepos',[]).length"),1)
 assert.equal(run("subset().length"),101)
})

test('Inline checklist changes keep completion and persist, including a first checklist',()=>{
 const run=demo()
 run(`tasks=[{id:1,title:'ship'}];page='work';const confirm=()=>true
 function writePoint(key,text){
  inlineAction(key.endsWith('new')?'pointAdd':'pointEdit',key)
  pointDrafts.get(key).text=text
  inlineAction('pointSave',key)
 }
 writePoint('1:0:new','Run');checkPoint('1:0:0');writePoint('1:0:0','Run tests')`)
 assert.deepEqual(portable(run("localRead('',[])[0].checklists[0].items")),[{text:'Run tests',done:true}])
 run("writePoint('1:0:new','Release');inlineAction('pointRemove','1:0:0')")
 assert.equal(run("tasks[0].checklists[0].items[0].text"),'Release')
 assert.match(run('board()'),/0 \/ 1/)
})

test('Priority sorting preserves manual positions and legacy lanes',()=>{
 const run=demo()
 run("tasks=[{id:1,title:'first',lane:'Needs me',priority:'P5',position:0,url:'https://example.org'},{id:2,title:'urgent',lane:'On hold',priority:'P1',position:1}]")
 assert.equal(run("columnOf(tasks[0])"),'On hold')
 assert.ok(run("board().indexOf('>First<')<board().indexOf('>Urgent<')"))
 run("handleBoardAction('autoPriority')")
 assert.ok(run("board().indexOf('>Urgent<')<board().indexOf('>First<')"))
 assert.ok(run("localRead('.autoPriority',false)"))
 assert.match(run("taskCard(tasks[0])"),/First<.*ticketActions.*priorityPicker.*ticketLink/s)
 run("handleBoardAction('autoPriority')")
 assert.equal(run('tasks.slice().sort(compareCards)[0].id'),1)
})

test('Ask AI keeps context explicit, separates providers and escapes replies',()=>{
 const run=client()
 run("simulate(4);canAdd=true;tasks=[{title:'Draft',id:1,priority:'P1',note:'PRIVATE BOARD NOTE',url:'https://private.test/'},{id:2,title:'Done',done:true}]")
 assert.match(run('askPanel()'),/Ask a question/)
 assert.equal(run("askChats.chatgpt.draft"),'')
 run("askContext('cards',true)")
 assert.match(run("askChats.chatgpt.draft"),/P1 · To do · Draft/)
 assert.doesNotMatch(run("askChats.chatgpt.draft"),/PRIVATE|private.test|Done/)
 assert.equal(run("askChats.api.draft"),'')
 assert.ok(run("askAccount={state:'waiting',url:'https://auth.openai.com.evil.invalid'};!askLoginURL()"))
 assert.ok(run("askAccount={state:'disconnected'};askStatus().includes('Continue with ChatGPT')"))
 run("panel.open=true;stack=['ask'];askChats.chatgpt.messages=[{role:'assistant',content:'<img onerror=x>'}];askDraw()")
 assert.match(run("$('#askLog').innerHTML"),/&lt;img/)
 assert.doesNotMatch(run("canAdd=false;askPanel()"),/askSend/)
})

test('Phone pairing shows local QR and separate code, then removes both when paired',()=>{
 const run=demo()
 assert.match(run('phoneView({needsSetup:true})'),/Create certificate/)
 const html=run("phoneView({url:'https://192.168.1.5:8766/',pin:'0423',qr:'iVBOR',seconds:290})")
 assert.match(html,/data:image\/png;base64,iVBOR"/)
 assert.match(html,/0423/)
 assert.match(html,/Stop phone access/)
 assert.doesNotMatch(run('phoneView({paired:true})'),/data:image|0423/)
})

test('Smart map respects visible people and repo eligibility, keeps original names and escapes model text',()=>{
 const run=client()
 run('simulate(6);canAdd=true;eligible=new Set([0,1,2]);mapHidden.add(people[2])')
 assert.equal(run("insightRows('map').length"),2)
 assert.match(run("insightPrefs('daily').mode='team';dailyBrief()"),/2 eligible events/)
 run("smartResult={key:insightKey(insightRows('map')),names:{0:'<New>',1:'Other'},edges:[{from:0,to:1,why:'<script>'}]}")
 const html=run('mapCard(subset())')
 assert.match(html,/&lt;New&gt;/)
 assert.match(html,/depends on/)
 assert.match(html,/&lt;script&gt;/)
 assert.equal(run('topics[0]'),'ENG-0')
 assert.doesNotMatch(run('mapHidden.add(people[1]);mapCard(subset())'),/depends on/)
 assert.match(run('standup()'),/Schedule standup/)
 assert.equal(run('canAdd=false;dailyBrief()+standupTools()'),'')
})

test('Standup drawer loads the host schedule and keeps generated drafts separate from edits',async()=>{
 const run=client()
 await run(`canAdd=true;$('#standupDraft').value='My own edits'
 globalThis.fetch=async()=>({ok:true,status:200,json:async()=>({
  days:[1,3],enabled:true,time:'15:45',zone:'IST',provider:'chatgpt',
  generated:'2026-12-28T15:45:00+05:30',draft:'Review <unsafe>'
 })})
 loadStandup()`)
 assert.equal(run("$('#scheduleBadge').textContent"),'15:45 · IST')
 assert.match(run("$('#scheduleSettings').innerHTML"),/type="time" id="scheduleTime" value="15:45"/)
 assert.match(run("$('#scheduleSettings').innerHTML"),/value="3" checked/)
 assert.match(run("$('#lastDraft').innerHTML"),/Review &lt;unsafe&gt;/)
 assert.equal(run("$('#standupDraft').value"),'My own edits')
})

test('Cards appear before slow repository feeds and cached results offer an explicit fetch',async()=>{
 const run=client()
 await run(`simulate(3);canAdd=true;page='work'
 let finishFeed,pathSent
 api=path=>{
  if(path==='board')return Promise.resolve({version:3,tasks:[{id:1,title:'From phone'}]})
  pathSent=path
  return new Promise(resolve=>finishFeed=resolve)
 }
 const inflight=refresh()
 Promise.resolve().then(()=>Promise.resolve())`)
 assert.ok(run("busy&&$('#content').innerHTML.includes('From phone')"))
 await run("const sampleFeed={revision:catalogRevision,events:[],topics:[],briefs:[],people:[],asOf:Date.now(),coverage:{},warnings:[]};finishFeed({...sampleFeed,cached:true});inflight")
 assert.match(run('syncReport()'),/Fetch latest/)
 assert.match(run("$('#toast').textContent"),/cached activity/)
 await run("const forced=refresh(true);finishFeed(sampleFeed);forced")
 assert.match(run('pathSent'),/fresh=1/)
 assert.doesNotMatch(run('syncReport()'),/Fetch latest/)
})
test('Watching cards avoids provider calls and preserves unsaved changes',async()=>{
 const run=client()
 await run(`simulate(3);page='work';const calls=[]
 api=async path=>{calls.push(path);return {version:9,tasks:[{id:1,title:'Remote'}]}}
 checkCards()`)
 assert.equal(run("tasks[0].title"),'Remote')
 await run("pending.dirty=true;tasks[0].title='Local';checkCards()")
 assert.equal(run("tasks[0].title"),'Local')
 assert.equal(run("calls.join(',')"),'board?version=0')
})
test('Phone refresh distinguishes expired pairing from Wi-Fi loss',async()=>{
 const run=client()
 await run(`simulate(2);canAdd=false
 api=async path=>{if(path==='board')return {version:0,tasks:[]};throw new Error('403')}
 refresh()`)
 assert.match(run('queuedStatus'),/Pairing ended/)
 await run("api=async()=>{throw new Error('Failed to fetch')};refresh()")
 assert.match(run('queuedStatus'),/Wi-Fi/)
})

test('Calendar filters use local midnight and 6 PM on the prior calendar date',()=>{
 const run=client()
 const at=run('const clock=new Date(2026,2,8,11,45);dateWindow(3,clock)[0]')
 assert.equal(at,new Date(2026,2,7,18).getTime())
 assert.deepEqual(portable(run('dateWindow(1,clock)')),[+new Date(2026,2,7),+new Date(2026,2,8)])
 assert.deepEqual(portable(run('dateWindow(0,clock)')),[+new Date(2026,2,8),0])
 assert.deepEqual(portable(run('dateWindow(2,clock)')),[+new Date(2026,2,2),0])
 run('simulate(3);period=3;const startAt=dateWindow()[0];events[0].time=startAt-1;events[1].time=startAt')
 assert.equal(run("subset().map(e=>e.p).join(',')"),'1,2')
})

test('Opening My work reads only local data and first activity visit sends selected dates',async()=>{
 const run=client()
 await run(`const requests=[];watchCards=()=>{};window.scrollTo=()=>{}
 api=async path=>{
  requests.push(path)
  if(path==='catalog')return {repos:[['team/app','gh']],scopes:['watch'],host:'one',revision:'a',aiSettings:{grouping:{ready:false}},canAdd:true,connections:{github:{urls:[{remembered:true}]}}}
  if(path==='board')return {tasks:[],version:0}
  return {revision:catalogRevision,events:[],topics:[],briefs:[],people:[],asOf:Date.now(),coverage:{},warnings:[]}
 }
 start()`)
 assert.equal(run("requests.join(',')"),'catalog,board')
 await run("period=1;openPage('pulse');Promise.resolve().then(()=>Promise.resolve())")
 assert.equal(run("requests.filter(p=>p.startsWith('snapshot?')).length"),1)
 assert.match(run("requests.find(p=>p.startsWith('snapshot?'))"),/since=\d+&until=\d+/)
})

test('A full refresh shows builds once and the next scheduled check only requests PRs',async()=>{
 const run=client()
 await run(`simulate(3);canAdd=true;remember('.prOnly',false);initScopes(scopes)
 const feeds=[]
 api=async path=>{
  if(path==='board')return {tasks:[],version:0}
  feeds.push(path)
  return {revision:catalogRevision,events:[{kind:'build',r:0,p:0,t:0,time:Date.now(),title:'Compile',status:'Passed',ref:'check'}],topics:['Release'],briefs:[{}],people:['Test'],asOf:Date.now(),coverage:{},warnings:[]}
 }
 refresh()`)
 assert.match(run('feeds[0]'),/prs=1/)
 assert.match(run('builds(subset())'),/Full refresh/)
 await run('refresh(false,true)')
 assert.doesNotMatch(run('feeds[1]'),/prs=1/)
 assert.ok(run("!prOnly&&!isStale()&&subset().some(e=>e.kind==='build')"))
 assert.match(run("panelContent('demo')[1]"),/Full refresh/)
 await run("let scheduled;cadence=10;setTimeout=(f,ms)=>{if(ms===600000)scheduled=f};scheduleNext();scheduled();Promise.resolve().then(()=>Promise.resolve())")
 assert.match(run('feeds[2]'),/prs=1/)
 assert.ok(run("prOnly&&!isStale()&&!subset().some(e=>e.kind==='build')"))
})
test('A host PR restriction suppresses the one-time full refresh',async()=>{
 const run=client()
 await run(`simulate(3);forcePRs=true;prOnly=true;let sent
 api=async path=>{
  if(path==='board')return {tasks:[],version:0}
  sent=path
  return {revision:catalogRevision,events:[],topics:[],briefs:[],people:[],asOf:Date.now(),coverage:{},warnings:[]}
 }
 refresh(false,true)`)
 assert.match(run('sent'),/prs=1/)
 assert.doesNotMatch(run("panelContent('demo')[1]+builds([])+$('header').innerHTML"),/refresh:full/)
})

test('Briefing and standup remember distinct scopes and custom filters independently',()=>{
 const run=client()
 run('simulate(4);canAdd=true;eligible=new Set([0,1,2,3]);events[0].mine=true;events[1].reason="Assigned to you"')
 assert.equal(run("insightPrefs('daily').mode"),'mine')
 assert.equal(run("insightPrefs('standup').mode"),'mine')
 assert.equal(run("insightRows('daily').map(e=>e.ref).join()"),'pr0,pr1')
 run("remember('.insightScope.daily',{mode:'custom',people:['Dev 2'],repos:[repoKey(2)]});delete scopePrefs.daily")
 assert.equal(run("insightRows('daily').map(e=>e.ref).join()"),'pr2')
 assert.equal(run("insightRows('standup').length"),2)
 assert.equal(run("mapHidden.add('Dev 2');insightRows('daily').length"),0)
 assert.match(run("scopeControls('standup')"),/Add other names you use\./)
 assert.doesNotMatch(run("standup()+dailyBrief()+insightPanel('map')"),/Review inputs|previewInsight/)
})

test('Personal button always generates mine in one call, even with Team remembered',async()=>{
 const run=client()
 await run(`simulate(3);canAdd=true;eligible=new Set([0,1,2]);events[1].mine=true
 insightPrefs('standup').mode='team'
 const calls=[]
 globalThis.fetch=async(url,options)=>{
   calls.push(JSON.parse(options.body))
   return {ok:true,status:200,json:async()=>({text:'Done'})}
 }
 $('#insightProvider-standup').value='chatgpt'
 requestInsight('standup',{})`)
 assert.equal(run("calls.length"),1)
 assert.equal(run("calls[0].generate"),true)
 assert.equal(run("calls[0].scope.mode"),'mine')
 assert.equal(run("calls[0].rows.map(row=>row[0]).join()"),'pr1')
 assert.match(run('standupTools()'),/Generate team standup/)
 await run("requestInsight('standup',{},'team')")
 assert.equal(run('calls[1].scope.mode'),'team')
 assert.equal(run('calls[1].rows.length'),3)
 assert.equal(run("localRead('.insightScope.standup',{}).mode"),'team')
})

test('Independent actions share a wrapping group in AI, phone and provider panels',()=>{
 const run=client()
 run("canAdd=true;details.oauth={gh:{login:'demo',selected:[]}}")
 for(const kind of ['map','standup']){
  const html=run("insightPanel('"+kind+"')")
  assert.match(html,new RegExp('class="actionGroup" id="'+kind+'Actions">.*Generate .*Connect ChatGPT</button></div>'))
 }
 assert.match(run('phoneView({error:"Offline"})'),/class="actionGroup">.*Check again.*Stop phone access/)
 assert.match(run("oauthPanel('gh')"),/class="actionGroup">.*Choose repositories.*Disconnect/)
})

test('Team pulse omits the AI brief shortcut',()=>{
 const run=demo()
 assert.doesNotMatch(run("page='pulse';headline(subset())"),/AI brief|data-do="ai"/)
})

test('Local briefing filters sources, escapes titles and keeps personal cards out of team drafts',async()=>{
 const run=client()
 await run(`simulate(3);canAdd=true;eligible=new Set([0,1,2]);events[1].title='<b>Review</b>'
 tasks=[{title:'Personal',done:true,completedAt:Date.now()}]
 source='gh';insightPrefs('daily').mode='team'
 generateDaily()`)
 const html=run('dailyBrief()')
 assert.match(html,/&lt;b&gt;Review&lt;\/b&gt;/)
 assert.doesNotMatch(html,/Personal|ENG-0/)
 assert.match(html,/ENG-2/)
 await run("insightPrefs('daily').mode='mine';generateDaily()")
 assert.match(run('dailyBrief()'),/Personal/)
})
test('A dashboard redraw keeps the request pending and installs the reply once',async()=>{
 const run=client()
 run(`simulate(2);canAdd=true;eligible=new Set([0,1]);dailyProvider='chatgpt';insightPrefs('daily').mode='team'
 let resolve,calls=0
 globalThis.fetch=()=>{calls++;return new Promise(done=>resolve=()=>done({ok:true,json:async()=>({text:'Draft received'})}))}
 const sending=generateDaily();mode='list';render();generateDaily();void 0`)
 assert.match(run('dailyBrief()'),/Generating…/)
 assert.equal(run('calls'),1)
 await run('resolve();sending')
 assert.match(run('dailyBrief()'),/Draft received/)
 assert.doesNotMatch(run('dailyBrief()'),/Generating…/)
})
test('Briefings reject late replies after filtering and clear obsolete empty notices',async()=>{
 const run=client()
 await run(`simulate(2);canAdd=true;eligible=new Set([0,1]);dailyProvider='chatgpt';insightPrefs('daily').mode='team'
 globalThis.fetch=async()=>{source='gh';return {ok:true,json:async()=>({text:'Wrong source'})}}
 generateDaily()`)
 assert.match(run('dailyBrief()'),/Activity changed/)
 assert.doesNotMatch(run('dailyBrief()'),/Wrong source/)
 await run("mapHidden.add('Dev 1');generateDaily()")
 assert.match(run('dailyBrief()'),/No matching activity/)
 assert.doesNotMatch(run("mapHidden.clear();dailyBrief()"),/No matching activity/)
})

test('Claude setup is host only and has a separate chat and draft provider',()=>{
 const run=client()
 run("simulate(2);canAdd=true;details.claude={ready:false}")
 assert.match(run('connections()+askPanel()'),/Connect Claude/)
 assert.match(run('claudePanel()'),/type="password"/)
 assert.doesNotMatch(run('modelOptions()'),/Claude API/)
 run("details.claude={ready:true,model:'claude-test'};askProvider='claude';askChats.chatgpt.draft='private'")
 assert.match(run('askPanel()'),/value="claude" selected/)
 assert.equal(run('askChats.claude.draft'),'')
 assert.match(run('dailyBrief()'),/Claude API/)
 assert.doesNotMatch(run('canAdd=false;connections()+claudePanel()'),/claudeKey|setup:claude/)
})

test('Add repositories offers a saved owner and searchable choices beyond 25',()=>{
 const run=client()
 run("simulate(1);canAdd=true;details={github:{keychain:true,urls:[{url:'https://github.com/acme/app',remembered:true,browse:'acme'}]}}")
 for(const expr of ['wizardPanel()','addReposPanel()','providerPanel("gh")']){
  assert.match(run(expr),/browseSaved:gh:0/)
 }
 const choices=run("wizardSelection({names:Array.from({length:122},(_,i)=>'gh:acme/app'+i)})")
 assert.match(choices,/acme\/app121/)
 assert.match(choices,/Search available repositories/)
 assert.doesNotMatch(run('canAdd=false;addReposPanel()'),/browseSaved/)
})
