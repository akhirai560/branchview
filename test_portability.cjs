'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const path=require('node:path')

function client(live=true){
 const nodes=new Map(),store=new Map(),events={}
 const node=k=>{
  if(!nodes.has(k))nodes.set(k,{classList:{toggle(){}},dataset:{},setAttribute(){},focus(){},querySelector:node,addEventListener(){},isConnected:true})
  return nodes.get(k)
 }
 const localStorage={
  key:i=>[...store.keys()][i],get length(){return store.size},
  getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)
 }
 const context=vm.createContext({
  window:{LOCAL_BRANCHVIEW:live,addEventListener(){},removeEventListener(){}},
  document:{querySelector:node,documentElement:node('html'),body:node('body'),addEventListener:(event,cb)=>(events[event]??=[]).push(cb),fonts:{ready:{then(){}}}},
  navigator:{platform:'Linux'},matchMedia:()=>({matches:false,addEventListener(){}}),location:{reload(){context.reloaded=true}},
  URL,Blob,atob,localStorage,clearTimeout(){},setTimeout(){},downloads:[]
 })
 const run=code=>vm.runInContext(code,context,{timeout:2000})
 for(const name of ['art','sync','workspace','analysis','ask','insights','planner','updates','portability','app']){
  const data=fs.readFileSync(path.join(__dirname,'dist',name+'.js'),'utf8')
  run(data.replace(/\nstart\(\);?\s*$/,'\n'))
 }
 run('downloadJSON=(name,data)=>downloads.push(data)')
 const key=run('key')
 const api=run('browserBackup')
 const set=(k,v)=>store.set(key+k,JSON.stringify(v))
 const get=k=>JSON.parse(store.get(key+k)??null)
 const click=op=>events.click.forEach(fn=>fn({target:{closest:()=>({dataset:{portability:op}})},preventDefault(){},stopPropagation(){}}))
 return {key,api,run,store,set,get,node,events,context,click}
}

test('Local backup isolates allowed browser keys and omits the live board, unrelated keys and other modes',()=>{
 const {api,store,set}=client()
 set('',[{id:1,title:'private board'}])
 set('.token','credential')
 store.set('branchview.tasks.demo','invalid demo data')
 store.set('other.secret','not JSON')
 set('.scopes',{'gh:acme/ui':'watch','bb:acme/ops':'hidden'})
 set('.stars',['gh:acme/ui'])
 set('.read',{'gh-acme/ui-pr-10|Assigned to you|123':345,'bb-acme/ops-pr-4|watch':44})
 set('.grouping',[{name:'Search',refs:['gh-acme/ui-pr-10']}])
 set('.portrait.Tina',3)
 set('.portrait.Aki',{style:0,glasses:true,hair:'#abcdef',skin:'#ffae00',shirt:'#ee1122',background:'#222222'})
 set('.appearance','dark')
 set('.folded',true)
 set('.since',123)
 const file=api.snapshot()
 assert.equal(file.mode,'local')
 assert.equal(Object.keys(file.settings).length,9)
 assert.doesNotMatch(JSON.stringify(file),/credential|private board|other.secret|branchview.tasks.demo/)
 assert.match(api.summary(file),/Saved groups/)
 assert.match(api.summary(file),/Avatars/)
})
test('Import requires correct format, mode, allowed values and valid bounded settings',()=>{
 const {api}=client()
 const file=api.snapshot()
 for(const change of [{version:2},{mode:'demo'},{settings:null},{token:true},{format:'board'}])assert.throws(()=>api.validate({...file,...change}))
 for(const [k,v] of [
  ['',[]],['.token','secret'],['.readingSeed',true],['.interval',7],['.scopes',{'gh:org/name':'unknown'}],
  ['.stars',['gh:org/name','gh:org/Name']],['.stars',['gh:org/..']],['.read',{'bad-key':true}],
  ['.grouping',[{name:'Test',refs:['gh-org/name-pr-1','gh-org/name-pr-1']}]],
  ['.grouping',[{name:'Test',refs:['gh-org/name-pr-1'],token:'secret'}]],
  ['.portrait.Somebody','data:image/svg+xml;base64,AAAA'],['.portrait.Alex','data:image/jpeg;base64,/9j/AA=='],
  ['.portrait.Somebody',-1],['.prOnly','false'],['.since',Infinity],['__proto__',{}]
 ])assert.throws(()=>api.validate({...file,settings:{[k]:v}}),undefined,k)
})
test('Demo exports and restores demo cards only, rejecting unsafe or inconsistent cards',()=>{
 const {run,api,get,set}=client(false)
 run('setupSample();markRead(events.find(e=>e.ref==="pr482"));saveScopes()')
 const file=api.snapshot()
 assert.equal(file.settings[''].length,5)
 set('',[])
 api.apply(file,api.snapshot())
 assert.equal(get('').length,5)
 assert.throws(()=>client().api.validate(file))
 for(const change of [{id:0},{id:'" onclick="x'},{url:'javascript:alert(1)'},{sessionUrl:'https://user:pw@example.org/'},{session:'bad:session'},{due:'2026-02-30'},{lane:'Done',done:false},{title:''},{note:'x'.repeat(1401)},{secret:true}]){
  const invalid={...file,settings:{'':[{id:4,title:'Demo',...change}]}}
  assert.throws(()=>api.validate(invalid))
 }
})
test('Apply keeps other settings untouched, rejects concurrent edits and pauses scheduling',()=>{
 const {set,get,api,run,store}=client()
 set('.folded',true)
 set('.appearance','dark')
 store.set('outside','preserve')
 const copy=api.snapshot()
 const incoming={...copy,settings:{'.interval':10,'.appearance':'light'}}
 set('.stars',['gh:org/core'])
 assert.throws(()=>api.apply(incoming,copy),/Settings changed/)
 const current=api.snapshot()
 run('cadence=60;pending.dirty=true')
 assert.throws(()=>api.apply(incoming,current),/Finish saving/)
 run('pending.dirty=false')
 api.apply(incoming,current)
 assert.equal(get('.appearance'),'light')
 assert.equal(get('.folded'),true)
 assert.equal(store.get('outside'),'preserve')
 assert.equal(get('.interval'),0)
 assert.equal(run('cadence'),0)
})
test('Quota error rolls back changed and newly added fields',()=>{
 const {api,set,store,context}=client()
 set('.appearance','light')
 set('.interval',30)
 const before=api.snapshot(),original=new Map(store)
 const write=context.localStorage.setItem
 context.localStorage.setItem=(k,v)=>{
  if(k.endsWith('.stars'))throw new Error('quota')
  write(k,v)
 }
 assert.throws(()=>api.apply({...before,settings:{'.appearance':'dark','.folded':true,'.stars':['gh:org/core']}},before),/unchanged/)
 assert.deepEqual(store,original)
})
test('Preview, separate backup, explicit confirmation and reload are mandatory in the drawer',async()=>{
 const {run,api,node,events,context,click,set,get}=client()
 set('.appearance','dark')
 assert.match(run('portabilityPanel()'),/Updates and backups/)
 const file=JSON.stringify({...api.snapshot(),settings:{'.appearance':'light','.interval':60}})
 const input={id:'browserBackupFile',files:[{size:file.length,text:async()=>file}],isConnected:true}
 for(const cb of events.change)if(cb.toString().includes('browserBackupFile'))await cb({target:input})
 assert.match(node('#browserRestore').innerHTML,/Review changes/)
 click('apply')
 assert.equal(get('.appearance'),'dark')
 click('backup')
 assert.equal(context.downloads.length,1)
 assert.equal(context.downloads[0].settings['.appearance'],'dark')
 click('apply')
 assert.equal(get('.appearance'),'dark')
 node('#browserReplace').checked=true
 click('apply')
 assert.equal(get('.appearance'),'light')
 assert.equal(get('.interval'),0)
 assert.equal(context.reloaded,true)
})


test('Tracking transfers across origins, preserving legacy repository preferences and matching case-insensitively',()=>{
 const source=client(),destination=client()
 source.set('.scopes',{'gh:Org/UI':'watch','bb:org/infra':'hidden'})
 source.set('.stars',['gh:Org/UI'])
 source.set('.read',{'gh-Org/UI-pr-3|watch':123})
 destination.set('.scopes',{'gh:org/ui':'quiet','gh:old/legacy':'hidden'})
 destination.api.apply(source.api.snapshot(),destination.api.snapshot())
 assert.deepEqual(destination.get('.scopes'),{'gh:Org/UI':'watch','bb:org/infra':'hidden','gh:old/legacy':'hidden'})
 destination.run("repos=[['org/ui','gh'],['org/infra','bb'],['old/legacy','gh']];initScopes([])")
 assert.equal(destination.run('scopes.join()'),'watch,hidden,hidden')
 assert.equal(destination.run('starred(0)'),true)
 assert.equal(destination.run("read['gh-Org/UI-pr-3|watch']"),123)
})
test('Preserves the older assignment read markers until a newer update arrives',()=>{
 const {api,set,run}=client()
 set('.read',{'gh-acme/ui-pr-10|Assigned to you':1})
 assert.equal(api.snapshot().settings['.read']['gh-acme/ui-pr-10|Assigned to you'],1)
 run(`read=localRead('.read',{})
 scopes=['watch']
 events=[{kind:'pr',r:0,time:123,status:'Open',reason:'Assigned to you',ref:'gh-acme/ui-pr-10'}]
 upgradeReadMarkers()`)
 assert.equal(run('notices().length'),0)
 assert.equal(run('events[0].time=222;notices().length'),1)
 assert.ok(api.snapshot().settings['.read']['gh-acme/ui-pr-10|Assigned to you|123'])
})
test('Host backup is distinct from browser data exports and unavailable from the demo',async()=>{
 const host=client(),demo=client(false)
 assert.doesNotMatch(demo.run('updatesPanel()'),/Create backup on host/)
 assert.match(host.run("canAdd=true;updatesPanel()"),/Create backup on host/)
 await host.run("const actions=[];api=async path=>{actions.push(path);return {created:'one.zip'}};const testButton={};pending.dirty=true;createHostBackup(testButton)")
 assert.equal(host.run('actions.length'),0)
 await host.run("pending.dirty=false;createHostBackup(testButton)")
 assert.equal(host.run("actions.join(',')"),'backup')
 assert.match(host.node('#backupStatus').textContent,/Verified.*one.zip/)
})
test('Demo backup preserves subcards and rejects missing parents',()=>{
 const {api,set,get}=client(false)
 const cards=[{id:2,title:'Test',parentId:1},{id:1,title:'Release'}]
 set('',cards)
 const file=api.snapshot()
 set('',[])
 api.apply(file,api.snapshot())
 assert.equal(get('')[0].parentId,1)
 assert.throws(()=>api.validate({...file,settings:{'':[cards[0]]}}))
})

test('Restores list order, empty lists, topics and nested checklists with strict validation',()=>{
 const {api,set,get}=client(false)
 const lists=['To do','Ready to ship','In progress','Needs me','Done','Later']
 const item={text:'Verify mobile',done:false}
 const group={title:'QA',items:[item,{text:'Verify desktop',done:true}]}
 const card={id:1,title:'Launch',topic:'Release',listId:'Ready to ship',labels:['Urgent'],position:1.5,
  checklists:[group,{title:'Rollout',items:[]}],archived:true}
 set('',[card])
 set('.lists',lists)
 const file=api.snapshot()
 set('',[])
 set('.lists',lists.slice().reverse())
 api.apply(file,api.snapshot())
 assert.deepEqual(get(''),[card])
 assert.deepEqual(get('.lists'),lists)
 for(const bad of [[],lists.slice(1),[...lists,'  '],[...lists,'Done'],[...lists,'x'.repeat(65)],
  [...lists,...Array.from({length:19},(_,i)=>String(i))]]){
  assert.throws(()=>api.validate({...file,settings:{'.lists':bad}}))
 }
 const invalid=change=>assert.throws(()=>api.validate({...file,settings:{'':[{...card,...change}]}}))
 for(const change of [{labels:[1]},{labels:Array(13).fill('x')},{labels:['x'.repeat(41)]},{topic:'x'.repeat(121)},
  {listId:' '},{archived:1},{position:Infinity},{position:1e12+1},{checklists:[{...group,extra:1}]},
  {checklists:Array(21).fill(group)},{checklists:[{...group,items:Array(201).fill(item)}]},
  {checklists:Array(3).fill({...group,items:Array(167).fill(item)})}])invalid(change)
 for(const bad of [null,{},{...item,text:' '},{...item,done:1},{...item,text:'x'.repeat(501)},{...item,extra:0}]){
  invalid({checklists:[{...group,items:[bad]}]})
 }
})

test('Board snapshots isolate nested changes and merge independent ticks without hiding structural conflicts',()=>{
 const {run}=client()
 run(`const original=[{id:1,title:'Ship',topic:'Release',labels:['Ops'],checklists:[{title:'Verify',items:[
  {text:'Linux',done:false},{text:'Mac',done:false}]}]}]
 receiveBoard(pending.epoch,{version:2,tasks:original})
 tasks[0].checklists[0].items[0].done=true
 const remote=copyCards(original)
 remote[0].checklists[0].items[1]={done:true,text:'Mac'}
 const result=mergeCards(pending.base,tasks,remote)`)
 assert.equal(run('pending.base[0].checklists[0].items[0].done'),false)
 assert.equal(run('result.conflicts.length'),0)
 assert.equal(run('result.cards[0].checklists[0].items.every(item=>item.done)'),true)
 assert.equal(run('mergeCards(original,tasks,copyCards(original)).conflicts.length'),0)
 assert.equal(run("remote[0].checklists[0].items[0].text='Windows'; mergeCards(original,tasks,remote).conflicts.length"),1)
 assert.match(run('summarizeCard(tasks[0])'),/Release.*Ops.*Verify.*☑ Linux.*☐ Mac/)
 run('render=()=>{};adoptBoard({tasks:remote,version:3},{cards:remote});tasks[0].labels.push("new")')
 assert.equal(run('pending.base[0].labels.length'),1)
})

test('Checklist clicks during a save keep a separate snapshot for each revision',async()=>{
 const {run}=client()
 await run(`const sent=[]
 api=async(path,data)=>{
  sent.push(data)
  if(sent.length===1){
   tasks[0].checklists[0].items[0].done=true
   tasks[0].labels.push('Done')
   save()
  }
  return {version:data.version+1}
 }
 tasks=[{id:1,title:'QA',labels:[],checklists:[{title:'Smoke test',items:[{text:'Launch app',done:false}]}]}]
 save()`)
 assert.equal(run('sent.length'),2)
 assert.equal(run('sent[0].tasks[0].checklists[0].items[0].done'),false)
 assert.equal(run('sent[0].tasks[0].labels.length'),0)
 assert.equal(run('sent[1].tasks[0].checklists[0].items[0].done'),true)
 assert.equal(run('pending.base[0].labels.join()'),'Done')
})
