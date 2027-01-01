import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {readIndex,combine,storeRow} from './sync.mjs'
import {steamPages,sonyPages,xboxPages} from './stores.mjs'

const source=['catalog','steam','api'].map(k=>readFileSync('public/'+k+'.js','utf8')).join('\n')
function client(fetch){
 return runInNewContext(source+'\ninitCatalog();({byId,searchIndex,indexKey,indexGame,coverSources,mergeStoreResults})',{fetch})
}

test('Весь индекс читается, ID уникальны, обложки берутся из разрешённых источников',()=>{
 const rows=readIndex('public/games')
 assert.ok(rows.size>200000)
 const c=client()
 for(const [id,row] of rows){
  assert.ok(!c.byId.has(id),id)
  const game=c.indexGame(row)
  if(id.startsWith('x'))assert.ok(game.art,id)
  if(row[4]&&game.platforms==='s')assert.equal(game.capsule,row[4])
 }
})
test('Поиск читает одну часть каталога и повторно использует её при вводе',async()=>{
 const paths=[]
 const c=client(async url=>{
  assert.match(url,/^games\/[0-7][a-f0-9]\.json$/)
  paths.push(url)
  return Response.json(JSON.parse(readFileSync('public/'+url,'utf8')))
 })
 const signal=new AbortController().signal
 assert.equal(paths.length,0)
 await c.searchIndex('c',signal)
 assert.equal(paths.length,0)
 await c.searchIndex('Cook',signal)
 const hits=await c.searchIndex('Cook, Serve, Delicious! 3',signal)
 assert.equal(paths.length,1)
 assert.equal(hits[0].id,'1000030')
 assert.equal(c.indexKey('The Witcher'),c.indexKey('witcher'))
 assert.equal(c.indexKey('Ёжик'),c.indexKey('ежик'))
 assert.equal(c.mergeStoreResults([hits[0]],hits).filter(g=>g.id===hits[0].id).length,0)
})
test('Вертикальный постер имеет приоритет, горизонтальная обложка остаётся резервной',()=>{
 const c=client()
 const urls=c.coverSources(c.indexGame(['820610','Ages of Mages','','','portrait.png']))
 assert.ok(urls[0].endsWith('/portrait.png'))
 assert.ok(urls.at(-1).endsWith('/header.jpg'))
 assert.equal(urls.length,new Set(urls).size)
 assert.equal(c.indexGame(['x123456789012','Game','','','https://example.org/hack']).art,undefined)
 assert.equal(c.indexGame(['820610','Game','','','../secret']).capsule,undefined)
 assert.equal(c.indexGame(['../secret','Invalid']),undefined)
 assert.equal(c.coverSources(c.byId.get('541570'))[1],'covers/541570.webp')
})
test('Сверка сохраняет старые записи и недостающие поля, при обрыве не публикует данные',()=>{
 const first=['8011111','Test','2025','RPG','portrait.png'],next=['8011112','Next'],last=['8011113','Last']
 const before=new Map([[first[0],first],[last[0],last]])
 const incoming={steam:new Map([[first[0],[first[0],'Test II']],[next[0],next]])}
 const {rows,report}=combine(before,incoming,{steam:2})
 assert.equal(rows.size,3)
 assert.deepEqual(rows.get(first[0]),[first[0],'Test II','2025','RPG','portrait.png'])
 assert.deepEqual(report.steam,{received:2,added:1,updated:1})
 // Two out of three IDs is below the 80% completeness limit, even with a small absolute limit.
 assert.throws(()=>combine(rows,incoming,{steam:2}),/too few/)
 incoming.steam.set(last[0],last)
 assert.deepEqual(combine(rows,incoming,{steam:2}).report.steam,{received:3,added:0,updated:0})
 assert.throws(()=>combine(before,incoming),/too few/)
})
test('Тестовые версии, посторонняя разметка и повторные ID не попадают в каталог',()=>{
 const game={id:8123456,item_type:0,type:0,success:1,visible:true,name:'Game',assets:{library_capsule:'portrait.png'}}
 assert.equal(storeRow('steam',game)[4],'portrait.png')
 for(const name of ['Game Demo','Game DLC','Something <img src=x>','Dedicated server'])
  assert.equal(storeRow('steam',{...game,name}),undefined)
 assert.equal(storeRow('steam',{...game,id:541570}),undefined)
 assert.equal(storeRow('steam',{...game,content_descriptorids:[3]}),undefined)
})
test('Steam запрашивает стабильный порядок и проверяет каждую страницу',async()=>{
 const pages=[]
 function get(url){
  const {query}=JSON.parse(new URL(url).searchParams.get('input_json'))
  assert.equal(query.sort,2)
  const start=query.start
  pages.push(start)
  const items=Array.from({length:Math.min(query.count,1002-start)},(_,i)=>({id:i+start}))
  return {response:{metadata:{start,total_matching_records:1002},store_items:items}}
 }
 let count=0
 await steamPages(get,items=>count+=items.length)
 assert.deepEqual(pages,[0,1000])
 assert.equal(count,1002)
 await assert.rejects(steamPages(url=>{const p=get(url);p.response.store_items.pop();return p},()=>{}),/Incomplete/)
})
test('PlayStation читает оба конца большого каталога, обрезанная страница блокирует обновление',async()=>{
 const ids=new Set()
 function get(url){
  const params=new URL(url).searchParams
  const start=Number(params.get('start'))
  const offset=params.get('direction')==='asc'?0:2200
  return {start,total_results:10000,attributes:{facets:{game_content_type:[{key:'games',count:12200}]}},
    links:Array.from({length:500},(_,i)=>({id:i+start+offset}))}
 }
 await sonyPages(get,rows=>rows.forEach(r=>ids.add(r.id)))
 assert.equal(ids.size,12200)
 await assert.rejects(sonyPages(url=>({...get(url),links:[]}),()=>{}),/Incomplete/)
})
test('Xbox исключает дополнения и не пропускает отсутствующие ответы Microsoft',async()=>{
 const ids=['AAAA11112222','BBBB11112222']
 function get(url){
  if(url.endsWith('.xml'))return 'https://www.xbox.com/sitemap/pdp-en-US-sitemap-1.xml.gz'
  if(url.endsWith('.gz'))return ids.map(id=>'<loc>https://www.xbox.com/en-us/games/store/Title/'+id+'</loc>').join('')
  return {Products:ids.map((ProductId,i)=>({ProductId,ProductKind:i?'Durable':'Game',LocalizedProperties:[]}))}
 }
 const found=[]
 await xboxPages(get,products=>found.push(...products))
 assert.deepEqual(found.map(p=>p.ProductId),[ids[0]])
 await assert.rejects(xboxPages(url=>url.includes('bigIds')?{Products:[]}:get(url),()=>{}),/Missing Microsoft/)
})
