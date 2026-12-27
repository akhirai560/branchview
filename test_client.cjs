'use strict'
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const assert=require('node:assert/strict')
const test=require('node:test')
const crypto=require('node:crypto').webcrypto
const {performance}=require('node:perf_hooks')
const root=path.join(__dirname,'dist')
const files=['art','sync','workspace','analysis','planner','updates','portability','app']
function client(live=true){
const nodes=new Map(),storage=new Map()
function getElement(key){
 if(key.startsWith('.graph')||key.startsWith('.workmap'))return null
 if(!nodes.has(key))nodes.set(key,{
   dataset:{},classList:{toggle(){},remove(){},add(){}},innerHTML:'',open:false,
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
test('Sessions include URL-only cards and show independent links',()=>{
 const run=demo()
 run(`tasks=[{id:1,title:'Read docs',url:'https://example.org/article',sessionUrl:'https://example.org/session',due:localDay()}]
 boardFilter='sessions';dueFilter='today'`)
 const html=run('board()')
 assert.match(html,/example.org\/article/)
 assert.match(html,/example.org\/session/)
 assert.match(html,/1 outstanding/)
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
test('Activity arriving during an open panel defers board, sessions and feed together',async()=>{
 const run=client()
 await run(`simulate(30);panel.open=true
 api=async path=>path==='board'?{version:2,tasks:[{id:1,title:'Remote'}]}:path==='sessions'?[{id:'demo'}]:{revision:catalogRevision,events:[],topics:[],briefs:[],people:[],asOf:Date.now(),coverage:{},warnings:[]}
 refresh()`)
 assert.ok(run('!!delayed&&tasks.length===0&&sessions.length===0&&events.length===30'))
 run('panel.open=false;applyDelayed()')
 assert.ok(run("!delayed&&tasks[0].title==='Remote'&&sessions[0].id==='demo'&&events.length===0"))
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
test('Subcards nest once, preserve parent status, and survive removal',()=>{
 const run=demo()
 run("tasks=[{id:1,title:'Launch'},{id:2,parentId:1,title:'Check <links>',lane:'In progress'},{id:3,parentId:1,title:'Ship',done:true,lane:'Done'}];boardFilter='all';dueFilter='all'")
 const html=run('board()')
 assert.equal((html.match(/class="ticket"/g)||[]).length,1)
 assert.match(html,/Check &lt;links&gt;/)
 assert.match(html,/1 \/ 2/)
 assert.match(html,/data-do="subcard:1"/)
 run('toggleSubcard(2)')
 assert.equal(run('tasks[1].lane'),'Done')
 assert.ok(run('tasks[1].completedAt>0&&!tasks[0].done'))
 assert.match(run('board()'),/2 \/ 2/)
 run('toggleSubcard(2);removeTask(1)')
 assert.equal(run("tasks.length===2&&tasks.every(t=>!t.parentId)&&!tasks[0].done"),true)
})
test('Due filter finds a nested task without a due parent',()=>{
 const run=demo()
 run("tasks=[{id:1,title:'Launch'},{id:2,title:'QA',parentId:1,due:localDay()}];boardFilter='all';dueFilter='today'")
 assert.match(run('board()'),/Under Launch/)
 assert.match(run('board()'),/1 outstanding/)
 assert.match(run("editor(null,0,false,'',1)"),/value="1" selected/)
})
test('Concurrent parent removal promotes newly added child',()=>{
 const run=demo()
 assert.ok(run("const root={id:1,title:'A'},child={id:2,title:'B',parentId:1};const result=mergeCards([root],[root,child],[]);result.cards.length===1&&!result.cards[0].parentId&&child.parentId===1"))
})
test('Card editor saves multiple subcards, attaches an existing card and detaches it',()=>{
 const run=demo()
 run(`tasks=[];page='work'
 function submitCard(title,parent='',lines='',id=''){
  for(const [k,v] of Object.entries({name:title,stage:'To do',kind:'Task',priority:'Normal',notes:'',linksession:'',sessionUrl:'',url:'',due:'',parentCard:parent,subtitles:lines}))$('#'+k).value=v
  panel.onsubmit({preventDefault(){},target:{id:'taskform',dataset:{id}}})
 }
 submitCard('Release','','Build\\n\\nTest')
 `)
 assert.equal(run('tasks.length'),3)
 assert.ok(run('tasks.slice(1).every(x=>x.parentId===tasks[0].id)&&new Set(tasks.map(x=>x.id)).size===3'))
 run("const parent=tasks[0].id;submitCard('Deploy');const deploy=tasks[0].id;submitCard('Deploy',parent,'',deploy)")
 assert.equal(run("localRead('',[]).filter(x=>x.parentId===parent).length"),3)
 run("submitCard('Deploy','','',deploy)")
 assert.ok(run("!tasks.find(x=>x.id===deploy).parentId"))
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
