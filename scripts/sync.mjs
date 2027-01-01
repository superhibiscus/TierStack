// Run from the repository root with Node 24. Store inputs are always parsed as data.
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {setTimeout as wait} from 'node:timers/promises'
import {sources,download} from './stores.mjs'

// Use exactly the store ID, cover and genre rules used by the browser.
const code=['catalog','steam','api'].map(name=>readFileSync('public/'+name+'.js','utf8')).join('\n')
const api=runInNewContext(code+'\ninitCatalog();({byId,indexKey,indexGame,steamGame,msGame,playStationGame,storeExtras})')
const minimum={steam:165000,playstation:14000,xbox:15000}
const storeOf=id=>id.startsWith('p')?'playstation':id.startsWith('x')?'xbox':'steam'
const ids=Array.from({length:128},(_,i)=>i.toString(16).padStart(2,'0'))
export function storeRow(source,item){
 let g
 if(source==='steam'){
  if(item?.content_descriptorids?.some(id=>id===3||id===4))return
  if(!item?.assets?.header&&!item?.assets?.library_capsule)return
  g=api.steamGame(item)
 }else if(source==='playstation')g=api.playStationGame(item)
 else if(source==='xbox')g=api.msGame(item)
 if(!g||api.byId.has(g.id)||api.storeExtras.has(g.id))return
 // Do not publish a blank Xbox card for an incomplete product or currency pack.
 if(source==='xbox'&&!g.art)return
 const name=g.name.replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim()
 if(!name||/<\/?[a-z][^>]*>/i.test(name)||/\b(demo|playtest|soundtrack|trial version|open beta|closed beta|season pass|digital artbook|dedicated server|workshop tool|DLC|add-on)\b/i.test(name))return
 const poster=g.art||(g.capsule==='library_600x900.jpg'?'':g.capsule)
 const row=[g.id,name,g.date||g.year||'',g.genre||'',poster||'']
 while(row.length>2&&!row.at(-1))row.pop()
 if(api.indexGame(row))return row
}
export function readIndex(dir){
 const rows=new Map()
 for(const key of ids){
  const path=dir+'/'+key+'.json'
  for(const row of JSON.parse(readFileSync(path,'utf8'))){
   if(!api.indexGame(row)||rows.has(row[0])||api.indexKey(row[1])!==key)throw Error('Invalid or duplicate record in '+path)
   rows.set(row[0],row)
  }
 }
 return rows
}
export function combine(previous,incoming,limits=minimum){
 const rows=new Map(previous),report={}
 for(const [name,source] of Object.entries(incoming)){
  const old=Array.from(previous.keys()).filter(id=>storeOf(id)===name).length
  if(source.size<Math.max(limits[name],old*.8))throw Error(name+' returned too few games: '+source.size)
  let added=0,updated=0
  for(const [id,record] of source){
   const row=record.slice()
   const before=previous.get(id)
   if(!before)added++
   else{
    // Do not lose known genres, dates or artwork if a field is missing this month.
    for(let i=2;i<before.length;i++)if(!row[i])row[i]=before[i]
    if(JSON.stringify(row)!==JSON.stringify(before))updated++
   }
   rows.set(id,row)
  }
  report[name]={received:source.size,added,updated}
 }
 for(const id of api.byId.keys())rows.delete(id)
 return {rows,report}
}
export async function sync(get=download,dir='public/games'){
 const previous=existsSync(dir)?readIndex(dir):new Map()
 const incoming={}
 await Promise.all(Object.entries(sources).map(async([name,read])=>{
  const games=incoming[name]=new Map()
  await read(async url=>{
   if(get===download)await wait(400)
   return get(url)
  },items=>{
   for(const item of items){
    const row=storeRow(name,item)
    if(row)games.set(row[0],row)
   }
  })
  console.log(name,games.size)
 }))
 const {rows,report}=combine(previous,incoming)
 const groups=new Map(ids.map(id=>[id,[]]))
 for(const row of rows.values())groups.get(api.indexKey(row[1])).push(row)
 mkdirSync(dir,{recursive:true})
 for(const [key,items] of groups){
  items.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0)
  writeFileSync(dir+'/'+key+'.json','[\n'+items.map(row=>JSON.stringify(row)).join(',\n')+'\n]\n')
 }
 console.table(report)
 console.log('Searchable store records:',rows.size)
}
if(import.meta.main)await sync()
