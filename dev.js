// Loaded only on the development server. Keep open editors intact during changes.
window.addEventListener('load',()=>{
 let stamp=window.devStamp
 setInterval(async()=>{
  try{
   const res=await fetch('/dev-version',{cache:'no-store',headers:{'X-Branchview':'1'}})
   if(!res.ok)return
   const next=await res.json()
   if(stamp.css!==next.css){
    for(const link of document.querySelectorAll('link[rel="stylesheet"]')){
     link.href=link.href.split('?')[0]+'?dev='+next.css
    }
    stamp.css=next.css
   }
   if(next.app===stamp.app)return
   const editing=document.querySelector('dialog[open]')&&(!document.querySelector('#wizardForm')||
    [...document.querySelectorAll('#wizardForm input')].some(field=>field.value))
   if(editing||boardBusy||pending.dirty){
    if(!document.querySelector('#devReload')){
     const reload=document.createElement('button')
     reload.id='devReload'
     reload.className='primary'
     reload.textContent='Source changed · Reload when ready'
     reload.onclick=()=>location.reload()
     ;(document.querySelector('dialog[open]')||document.body).prepend(reload)
    }
    return
   }
   location.reload()
  }catch{/* Retry while Python restarts. */}
 },900)
})
