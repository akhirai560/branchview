import {build} from 'esbuild'
import {readFileSync,writeFileSync,watch,renameSync} from 'node:fs'
import {compile as tailwind} from 'tailwindcss'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const output='../dist/'
async function compile(){
 const dir='node_modules/.cache/branchview'
 const module=dir+'/recipes.mjs'
 await build({entryPoints:['src/recipes.tsx'],bundle:true,platform:'node',packages:'external',format:'esm',jsx:'automatic',outfile:module})
 const {default:recipes}=await import('./'+module+'?v='+Date.now())
 const css=readFileSync('src/index.css','utf8').replace('@import "./sera.css" layer(components);','')+
   '\n@layer components {\n'+recipes+'\n'+readFileSync('src/sera.css','utf8')+'\n}\n'
 const sheet=await tailwind(css,{
  base:resolve('src'),
  async loadStylesheet(id,base){
   const path=id.startsWith('.')?resolve(base,id):id==='tw-animate-css'?
    resolve('node_modules/tw-animate-css/dist/tw-animate.css'):fileURLToPath(import.meta.resolve(id))
   return {path,base:dirname(path),content:readFileSync(path,'utf8')}
  }
 })
 writeFileSync(dir+'/style.css',sheet.build([]))
  for(const [src,dest] of [
   ['@fontsource-variable/geist/files/geist-latin-wght-normal.woff2','Geist.woff2'],
   ['@fontsource-variable/geist/LICENSE','Geist-license.txt'],
   ['shadcn/LICENSE.md','shadcn-license.txt']
  ]){
   const source='node_modules/'+src
   let current
   try{current=readFileSync(output+dest)}catch{}
   const data=dest.endsWith('.txt')?Buffer.from(readFileSync(source,'utf8').replace(/[ \t]+$/gm,'')):readFileSync(source)
   if(!current?.equals(data))writeFileSync(output+dest,data)
  }
  renameSync(dir+'/style.css',output+'style.css')

}
await compile()
if(process.argv.includes('--watch')){
 let timer
 watch('src',{recursive:true},(_,file)=>{
  if(!file||file.startsWith('.'))return
  clearTimeout(timer)
  timer=setTimeout(()=>compile().catch(console.error),180)
 })
}
