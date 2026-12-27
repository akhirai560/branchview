'use strict'

// A conversation lives only in this page. Keep each destination's history separate.
const askChats={claude:{messages:[],draft:''},chatgpt:{messages:[],draft:''},api:{messages:[],draft:''}}
let askProvider='chatgpt',askAccount={state:'checking'},askPoll,askRevision=0
function askPanel(){
 if(!live||!canAdd)return empty('Open Branchview on the host computer to ask a question.')
 const model=aiSettingsState.grouping
 const claude=details.claude?.ready
 if((askProvider==='api'&&!model.ready)||(askProvider==='claude'&&!claude))askProvider='chatgpt'
 return `<div id="askPanel">
 <div class="askToolbar">${model.ready||claude?`<select id="askProvider" aria-label="Chat provider"><option value="chatgpt">ChatGPT</option>${claude?`<option value="claude" ${askProvider==='claude'?'selected':''}>Claude</option>`:''}${model.ready?`<option value="api" ${askProvider==='api'?'selected':''}>${esc(providers[model.provider]||'Configured model')} · API</option>`:''}</select>`:'<b>'+ic('sparkle',17)+' ChatGPT</b>'}
 ${claude?'':action('setup:claude','Connect Claude','outline compact')}
 ${action('askClear','New chat','outline compact')}</div>
 <div id="askAccount" role="status"></div>
 <div id="askLog" role="log" aria-label="Conversation"></div>
 <div class="askFooter">
 <div class="askTools">${action('askContext:cards',ic('plus',14)+'Cards','outline compact','Insert open card titles for review')}${action('askContext:prs',ic('plus',14)+'PRs','outline compact','Insert eligible pull request titles for review')}
 ${action('askClaude',ic('copy',14)+'Copy for Claude','textlink')}</div>
 <textarea id="askDraft" rows="3" aria-label="Question and optional context" maxlength="16000" placeholder="Ask a question…" autocomplete="off">${esc(askChats[askProvider].draft)}</textarea>
 <div class="askTools"><small id="askContextInfo"></small>${action('askSend','Send','primary compact')}</div>
 <div id="askNotice" role="status"></div>
 </div></div>`
}
function askVisible(){return panel.open&&stack.at(-1)==='ask'&&!!$('#askPanel')}
function askPanelOpened(){
 if(!askVisible())return
 const draft=$('#askDraft'),picker=$('#askProvider')
 if(picker)picker.onchange=()=>{askProvider=picker.value;show('ask',true)}
 draft.oninput=()=>{askChats[askProvider].draft=draft.value;askControls(false)}
 draft.onkeydown=e=>{
  if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();$('#askPanel [data-do="askSend"]').click()}
 }
 askDraw()
 if(askProvider==='chatgpt')askConnect('account')
 else clearTimeout(askPoll)
}
function askLoginURL(){
 const url=askAccount.url
 return validHttps(url)&&new URL(url).origin==='https://auth.openai.com'?url:''
}
function askStatus(){
 const state=askAccount.state
 if(askProvider==='claude')return '<span class="askConnected">'+ic('check',14)+' Claude · '+esc(details.claude.model)+'</span>'+action('setup:claude','Manage Claude','textlink')
 if(askProvider==='api'){
  const m=aiSettingsState.grouping
  return '<span>'+esc(m.model)+' · '+esc(m.host)+'</span> '+action('setup:ai','AI settings','textlink')
 }
 if(state==='connected')return '<span class="askConnected">'+ic('check',14)+' Using ChatGPT plan</span><a href="https://chatgpt.com/settings/usage" target="_blank" rel="noopener noreferrer">Manage usage</a>'+action('askLogout','Sign out','textlink')+'<small>'+esc([askAccount.email,askAccount.model].filter(Boolean).join(' · '))+'</small>'
 if(state==='waiting'){
  const link=askLoginURL()?safeLink(askLoginURL(),'Continue with ChatGPT','primary compact'):''
  return '<span>Finish signing in, then come back here.</span>'+link+action('askLogout','Cancel','textlink')
 }
 if(state==='checking')return 'Checking connection…'
 if(state==='unavailable')return '<span>'+esc(askAccount.error||'ChatGPT is unavailable on this host.')+'</span>'+action('askRetry','Retry','textlink')
 return '<span>'+esc(askAccount.error||'Use your ChatGPT plan for this chat.')+'</span>'+action('askLogin','Continue with ChatGPT','primary compact')
}
async function askConnect(path){
 clearTimeout(askPoll)
 const revision=++askRevision
 // Open from the click so the browser can authorize the new tab. Keep a link for blocked popups.
 let popup
 if(path==='login'){
  try{popup=window.open('about:blank','_blank');if(popup)popup.opener=null}catch{}
 }
 if(path!=='account'){
  askAccount={state:'checking'}
  askControls()
 }
 try{
  const result=await aiRequest(path,{})
  if(revision!==askRevision)return
  askAccount={...result,url:result.url||(result.state==='waiting'?askAccount.url:'')}
  if(path==='logout')askChats.chatgpt={messages:[],draft:''}
  if(popup&&askAccount.state==='waiting'&&askLoginURL()){
   try{popup.location.replace(askLoginURL());popup=null}catch{}
  }
 }catch(e){
  if(revision!==askRevision)return
  askAccount={state:'unavailable',error:e.message}
 }finally{if(popup)popup.close()}
 if(!askVisible()||askProvider!=='chatgpt')return
 if(path==='logout')askDraw()
 else askControls()
 if(askAccount.state==='waiting')askPoll=setTimeout(()=>{
  if(askVisible()&&askProvider==='chatgpt')askConnect('account')
 },2000)
}
function askPayload(chat){
 const messages=[...chat.messages.slice(-10),{role:'user',content:chat.draft.trim()}]
 while(messages.length>1&&messages.reduce((n,m)=>n+m.content.length,0)>16000)messages.splice(0,2)
 return messages
}
function askControls(refreshAccount=true){
 const chat=askChats[askProvider]
 const count=(askPayload(chat).length-1)/2
 if(refreshAccount){
  const status=$('#askAccount'),html=askStatus()
  if(status.askMarkup!==html){status.innerHTML=html;status.askMarkup=html}
 }
 $('#askContextInfo').textContent=(count?'Includes '+label(count,'previous turn'):'Only the text above')+' · '+(askProvider==='chatgpt'?'Plan usage':'API usage')
 $('#askPanel [data-do="askSend"]').disabled=!!chat.busy||!chat.draft.trim()||askProvider==='chatgpt'&&askAccount.state!=='connected'
 $('#askDraft').readOnly=!!chat.busy
 for(const btn of $$('#askPanel button:not([data-do="askSend"])'))btn.disabled=!!chat.busy
}
function askDraw(){
 if(!askVisible())return
 const chat=askChats[askProvider],log=$('#askLog')
 const rows=chat.busy?[...chat.messages,{role:'user',content:chat.draft}]:chat.messages
 log.innerHTML=rows.length?rows.map(m=>`<div class="askMessage ${m.role}"><b>${m.role==='user'?'You':askProvider==='chatgpt'?'ChatGPT':askProvider==='claude'?'Claude':'Assistant'}</b><div>${esc(m.content)}</div></div>`).join(''):`
 <div class="askIntro">${ic('sparkle',25)}<h3>What would you like to know?</h3>
 <p>Ask anything, or add card and PR titles below. Review the text before sending. Chat history stays in this tab until you reload.</p>
 ${action('askExample:cards','What should I work on next?','outline')}${action('askExample:prs','Which PRs need attention?','outline')}</div>`
 $('#askDraft').value=chat.draft
 $('#askNotice').textContent=chat.busy?'Waiting for an answer…':chat.error||''
 askControls()
 log.scrollTop=log.scrollHeight
}
function askContext(kind,example){
 const chat=askChats[askProvider],prs=kind==='prs'
 if(chat.busy)return
 const lookup=new Set([...eligible].filter(i=>repos[i]&&tracking(scopes[i])).map(i=>repoKey(i).toLowerCase()))
 const rows=prs?(isStale()||refreshFailed?[]:mapEvents(analyseable())):
  tasks.filter(t=>!t.archived&&!t.done&&t.type!=='Read'&&(!t.sourceRepo||lookup.has(t.sourceRepo.toLowerCase()))).sort(compareCards)
 if(!rows.length){
  $('#askNotice').textContent=prs?'No eligible PRs in this view. Refresh activity or adjust filters.':'No open cards to include.'
  return
 }
 const lines=rows.slice(0,20).map(t=>'- '+(prs?t.status:priorityOf(t)+' · '+columnOf(t))+' · '+String(t.title).replace(/\s+/g,' ').slice(0,220))
 const prefix=example?(prs?'Which PRs need attention?':'What should I work on next?'):''
 const askFirst=!chat.draft.trim()&&!prefix
 const text=(askFirst?'\n\n':'')+[chat.draft.trimEnd(),prefix,(prs?'PRs':'Open cards')+' ('+lines.length+' of '+rows.length+')\n'+lines.join('\n')].filter(Boolean).join('\n\n')
 if(text.length>16000){$('#askNotice').textContent='Shorten your question before adding context.';return}
 chat.draft=text
 const draft=$('#askDraft')
 draft.value=text;draft.focus()
 if(askFirst)draft.setSelectionRange(0,0)
 $('#askNotice').textContent='Review these titles and remove anything private before sending.'
 askControls()
}
async function askSend(){
 const provider=askProvider,chat=askChats[provider]
 if(chat.busy||!chat.draft.trim()||provider==='chatgpt'&&askAccount.state!=='connected')return
 const messages=askPayload(chat)
 chat.busy=true;chat.error=''
 askDraw()
 try{
  const data=await aiRequest('ask',{messages,provider})
  if(typeof data.answer!=='string'||!data.answer.trim())throw new Error('The model returned an empty answer.')
  chat.messages.push(messages.at(-1),{role:'assistant',content:data.answer})
  chat.draft=''
  if(provider==='chatgpt'&&askVisible()&&askProvider===provider)askConnect('account')
 }catch(e){chat.error=e.message}
 finally{
  chat.busy=false
  if(askVisible()&&provider===askProvider){askDraw();$('#askDraft').focus({preventScroll:true})}
 }
}
async function askCopy(){
 const chat=askChats[askProvider],notice=$('#askNotice')
 if(!chat.draft.trim()){notice.textContent='Enter a question to copy.';return}
 try{
  await navigator.clipboard.writeText(chat.draft)
  notice.innerHTML='Draft copied. Paste it into <a href="https://claude.ai/new" rel="noreferrer" target="_blank">Claude</a>.'
 }catch{ $('#askDraft').select();notice.textContent='Copy the selected draft and paste it into Claude.' }
}
function askAction(op,a,b,btn){
 if(op==='claudeDisconnect'){saveClaude(true);return true}
 if(op==='claudeChat'){askProvider='claude';show('ask');return true}
 if(op==='ask'){show('ask');return true}
 if(!op.startsWith('ask')||!askVisible())return false
 switch(op){
  case 'askLogin':askConnect('login');break
  case 'askLogout':askConnect('logout');break
  case 'askRetry':askConnect('account');break
  case 'askClear':askChats[askProvider]={messages:[],draft:''};askDraw();$('#askDraft').focus();break
  case 'askExample':case 'askContext':askContext(a,op==='askExample');break
  case 'askSend':askSend();break
  case 'askClaude':askCopy();break
  default:return false
 }
 return true
}

function claudePanel(){
 if(!live||!canAdd)return empty('Open Branchview on the host computer to connect Claude.')
 if(!details.claude)return empty('Stop phone sharing to allow the development server to update, or restart Branchview. Then reopen Claude setup.')
 const {ready,model,error}=details.claude
 return `<form class="pad" id="claudeForm" autocomplete="off">
 ${ready?'<h3>'+ic('check',16)+' Connected to Claude</h3><p>'+esc(model)+' · api.anthropic.com</p>':''}
 <p>Use Claude for chat, briefings, Smart map and standups. Anthropic bills API usage separately from Claude subscriptions.</p>
 <ol><li>${safeLink('https://platform.claude.com/keys/api-keys','Open Claude API keys','textlink')}</li>
 <li>Create a developer key scoped to one workspace. Copy it when it appears.</li></ol>
 <label>${ready?'Replacement API key':'Anthropic API key'}<input id="claudeKey" type="password" required autocomplete="new-password" placeholder="sk-ant-…" maxlength="1024" spellcheck="false"></label>
 <label>Model ID (optional)<input id="claudeModel" autocomplete="off" placeholder="Automatic · prefer Sonnet" maxlength="107" spellcheck="false"></label>
 <p>Verification checks your available models without sending a prompt. The host saves the key in macOS Keychain or a private file on other supported systems.</p>
 <div class="actionGroup"><button class="primary" type="submit">Verify and save</button>
 ${ready?action('claudeChat','Ask Claude','outline')+action('claudeDisconnect','Disconnect','textlink'):''}</div>
 <p role="status" id="claudeNotice">${esc(error||'')}</p></form>`
}
async function saveClaude(disconnect=false){
 const form=$('#claudeForm'),notice=$('#claudeNotice')
 if(!form||form.dataset.busy)return
 const payload=disconnect?{action:'disconnect'}:{action:'connect',key:$('#claudeKey').value.trim(),model:$('#claudeModel').value.trim()}
 $('#claudeKey').value=''
 form.dataset.busy='1'
 const buttons=$$('#claudeForm button')
 buttons.forEach(b=>b.disabled=true)
 notice.textContent=disconnect?'Disconnecting…':'Checking models with Anthropic…'
 try{
  const result=await aiRequest('claude',payload)
  details.claude=result
  askChats.claude={messages:[],draft:''}
  askProvider=result.ready?'claude':'chatgpt'
  if(!result.ready&&dailyProvider==='claude')dailyProvider='local'
  render()
  if(form.isConnected&&panel.open){
   show('setup:claude',true)
   $('#claudeNotice').textContent=result.ready?'Verified and saved. Select Claude when generating.':'Claude disconnected. The saved key was removed.'
  }
 }catch(e){notice.textContent=e.message}
 finally{delete form.dataset.busy;buttons.forEach(b=>b.disabled=false)}
}
