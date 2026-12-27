'use strict'
const release='0.5.6'
function updatesPanel(){
 const host=live&&canAdd
 const explanation=host?'Your board and settings live outside the application folder. Keep using the same data folder and browser profile when you update.':live?'Create a workspace backup on the host computer. This device can export its browser preferences below.':'This demo saves its cards in this browser. Export them before changing browsers, moving to a new address or clearing site data.'
 return `<div class="pad maintenance">
 <div class="method">${ic('download',18)}Branchview ${release}</div>
 <p>${explanation}</p>
 ${host?`<section class="backupcard">
 <h3>Workspace backup</h3>
 <p>Includes saved cards, settings, repository lists and any legacy status files. The ZIP is unencrypted. Keep it private.</p>
 <p id="backupLocation"></p>
 ${action('hostBackup',ic('download',16)+'Create backup on host','primary')}
 <p id="backupStatus" role="status">Checking local backups…</p>
 </section>`:''}
 <h3>Browser data</h3>
 <p>Favourites, tracking choices, avatars and remembered groups stay in this browser.${live?' Workspace backups do not include them.':' The browser export includes demo cards.'}</p>
 ${action('portability',ic('sliders',16)+'Export or restore browser data','outline')}
 ${!live?'<h3>Updating the demo</h3><p>Use the same address and browser profile. After an update, reload this page and check My work. To move your cards to another demo, restore the browser JSON there.</p>':!host?'<h3>After a host update</h3><p>Save your edits and export your browser preferences. Once the host restarts, pair this device again. If its address changes, restore your browser backup at the new address.</p>':''}
 ${host?'<h3>Install a new version</h3>':'<details class="setupdetails"><summary>Updating a self-hosted installation</summary>'}
 <ol><li>On the host, save your work and create a workspace ZIP. Export browser data on each device. Stop the server with Ctrl+C.</li>
 <li>Unzip the new release in a separate folder. Keep the previous folder until you have checked your data.</li>
 <li>If your settings were in the old application folder, follow the migration step below first.</li>
 <li>Run <code>python3 branchview.py --doctor</code> from the new folder. Check the data path, card count and repositories. Use the same absolute path if you set BV_HOME.</li>
 <li>Start with <code>python3 branchview.py</code>. Reload your tabs and check My work and Connections.</li></ol>
 <details class="setupdetails"><summary>Moving from v3 or v4</summary>
 <p>If your settings were beside the old code, copy them once using this command in the new folder. Replace the example path with your previous application directory.</p>
 <code>python3 branchview.py --migrate-from "/path/to/old/branchview"</code>
 <p>Files in the old folder stay untouched. For a different machine, restore a verified ZIP to a separate directory. See the upgrade steps in README.md.</p></details>
 <p>Local updates are manual. The app never downloads or runs an update in the background.</p>
 ${host?'':'</details>'}
 </div>`
}
function backupSummary(info){
 return info.latest?'Last local backup · '+new Date(info.latest.time).toLocaleString()+' · '+info.latest.name:'No automatic or one-click backup in this data folder yet.'
}
async function showBackupStatus(){
 if(!live||!canAdd)return
 const status=$('#backupStatus'),location=$('#backupLocation')
 try{
  const info=await api('updates')
  if(!status.isConnected||status.dataset.action)return
  location.textContent='Backup folder · '+(info.customHome?'BV_HOME/backups':'~/.branchview/backups')
  status.textContent=backupSummary(info)
 }catch{
  if(!status.dataset.action)status.textContent='Could not check this host. Reload and try again.'
 }
}
async function createHostBackup(btn){
 const status=$('#backupStatus')
 if(staleHost||!live||!canAdd||btn.disabled)return
 if(pending.dirty||boardBusy){
  status.textContent='Resolve unsaved board changes before making a backup.'
  return
 }
 btn.disabled=true
 status.dataset.action='busy'
 status.textContent='Saving and verifying the ZIP on this computer…'
 try{
  const result=await api('backup',{})
  status.textContent=result.created?'Verified · '+(result.customHome?'BV_HOME/backups/':'~/.branchview/backups/')+result.created:'No saved workspace files to back up yet.'
 }catch(err){
  status.textContent=staleHost?'Host restarted. Reload before trying again.':err.message==='409'?'Another backup is running. Try again shortly.':'Could not verify a backup. Run python3 branchview.py --backup in the terminal for details.'
 }finally{btn.disabled=false}
}
