import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as file} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {api} from '../server/api.js'

const files=new Map()
const store={
 async read(id){return structuredClone(files.get(id))},
 async write(id,row,prev){
  if(prev?.version!==files.get(id)?.version)return false
  files.set(id,structuredClone(row))
  return true
 },
 async remove(id){return files.delete(id)}
}
const serve=(url,options)=>api(new Request('https://app.test/'+url,options),store)
function client(){
 const localStorage={getItem(k){return this[k]},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}}
 const code=['catalog','api'].map(k=>file('public/'+k+'.js','utf8')).join('\n')
 return runInNewContext(code+`
 function showSync(){}
 const location={href:'https://app.test/'}
 returnValue={emptyBoard,boardAPI,pushBoard,loadBoard,boardLink,savedBoards,storeBoard,persist,ranks,catalog,localSearch,byId,entry}
 `.replace('returnValue=','globalThis.returnValue='),{crypto,btoa,fetch:serve,localStorage,AbortSignal,setTimeout,clearTimeout})
}
test('Русский и английский поиск, отдельные релизы, все обложки',()=>{
 const c=client()
 for(const query of ['РЕЗИДЕНТ ИВИЛ 4','resident evil 4']){
  const games=c.localSearch(query)
  assert.ok(games.some(v=>v.year==='2005'))
  assert.ok(games.some(v=>v.year==='2023'))
 }
 for(const q of ['Portal 2','Super Mario Odyssey','Halo 5','The Last of Us Part II','зельда','гта 5','Ведьмак 3'])assert.ok(c.localSearch(q).length>0,q)
 assert.equal(c.catalog.length,c.byId.size)
 for(const x of c.catalog)assert.equal(file('public/covers/'+x.id+'.webp').subarray(8,12).toString(),'WEBP')
})
for(const mode of ['ranks','points'])test('Личный список, ссылка, восстановление и удаление · '+mode,async()=>{
 const author=client(),friend=client(),restored=client()
 const b=author.emptyBoard(mode)
 const levels=author.ranks(b)
 assert.equal(levels.length,mode==='ranks'?6:10)
 b.items=[{id:'620',rank:levels[0]},{id:'wsupermarioodyssey',rank:null}]
 author.persist(b)
 assert.equal(author.savedBoards()[0].items.length,2)
 await author.pushBoard(b)
 assert.equal(b.version,1)
 await assert.rejects(friend.loadBoard(b.id),{status:404})
 const link=author.boardLink(b)
 assert.ok(!link.includes(b.key))
 await author.pushBoard(b,true)
 const guest=await friend.loadBoard(b.id)
 assert.equal(guest.readonly,true)
 assert.equal(guest.items.length,1)
 assert.equal((await author.loadBoard(b.id)).items.length,2)
 assert.equal((await restored.loadBoard(b.id,b.key)).readonly,false)
 await assert.rejects(restored.loadBoard(b.id,'q'.repeat(32)))
 await assert.rejects(friend.boardAPI(guest,'DELETE'),{status:403})
 await assert.rejects(friend.pushBoard(guest),{status:403})
 b.items[0].rank=levels[2]
 await author.pushBoard(b)
 assert.equal(author.boardLink(b),link)
 assert.equal((await friend.loadBoard(b.id)).items[0].rank,levels[2])
 const stale=restored.savedBoards()[0]
 await assert.rejects(restored.pushBoard(stale),{status:409})
 await author.boardAPI(b,'DELETE')
 await assert.rejects(friend.loadBoard(b.id),{status:404})
})
test('Сразу поделиться, неверный ранг и повтор одной игры',async()=>{
 const c=client(), b=c.emptyBoard('ranks')
 await c.pushBoard(b,true)
 assert.equal((await client().loadBoard(b.id)).readonly,true)
 b.items=[{id:'620',rank:'F'},{id:'620',rank:'A'}]
 await assert.rejects(c.pushBoard(b),{status:400})
 b.items=[{id:'620',rank:'10'}]
 await assert.rejects(c.pushBoard(b),{status:400})
})
test('Загрузка модулей, разные оценки и перетаскивание в редакторе',()=>{
 const stub={classList:{toggle(){},add(){},remove(){}},addEventListener(){},setAttribute(){},close(){},querySelector(){return stub},dataset:{},style:{}}
 const globals={
  document:{querySelector(){return stub},querySelectorAll(){return []},...stub,documentElement:stub,body:stub},window:{...stub,scrollTo(){}},
  matchMedia(){return {matches:true}},location:{hash:''},crypto,btoa,localStorage:{getItem(){return null},setItem(){}},
  assert,setTimeout,clearTimeout
 }
 const code=['catalog','api','app','motion','export'].map(k=>file('public/'+k+'.js','utf8')).join('\n')
 runInNewContext(code+`
 board=emptyBoard('points')
 drawBoard=()=>{}
 add(['2050650','620'])
 add(['2050650'])
 assert.equal(board.items.length,2)
 move('620','10')
 move('2050650','10','620')
 assert.equal(board.items[0].id,'2050650')
 move('2050650',null)
 assert.equal(board.items[1].rank,null)
 assert.equal(series(entry(board.items[1])).some(v=>v.id==='883710'),true)
 `,globals)
})

const source=file('public/app.js','utf8')
function component(from,to){
 return source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)+from.length))
}
test('Порядок меняется только внутри текущего ряда',()=>{
 const reorder=runInNewContext(component('function reorderIndex','function reorder(delta)')+';reorderIndex')
 for(const rank of ['A','10',null]){
  const list=[{id:'a',rank},{id:'b',rank:'F'},{id:'c',rank}]
  assert.equal(reorder(list,'a',-1),false)
  assert.equal(reorder(list,'a',1),true)
  assert.deepEqual(list.map(i=>i.id),['c','b','a'])
  assert.deepEqual(list.map(i=>i.rank),[rank,'F',rank])
  assert.equal(reorder(list,'a',1),false)
  assert.equal(reorder(list,'a',-1),true)
  assert.equal(reorder(list,'unknown',1),false)
 }
})
test('Игры одного названия различимы по году, статус зависит от полки',()=>{
 const labels=[]
 const rows=['2005','2023'].map(year=>({
   dataset:{id:year},classList:{toggle(){}},
   setAttribute(k,v){if(k==='aria-label')labels.push(v)},
   querySelector(k){return {textContent:k==='b'?'Resident Evil 4':year}}
 }))
 const run=runInNewContext(component('function updateRows','function result(')+';updateRows',{
   $$:()=>rows,board:{items:[{id:'2005',rank:'S'}]},icon:()=>'',esc:s=>s
 })
 run()
 assert.deepEqual(labels,['На полке S · Resident Evil 4 · 2005','Добавить · Resident Evil 4 · 2023'])
 assert.equal(rows[1].dataset.state,'out')
})
test('Проверка расчётного контраста текста и рангов на двух темах',t=>{
 const css=file('public/style.css','utf8')
 const rgb=v=>v.slice(1).match(/../g).map(c=>parseInt(c,16))
 const theme=selector=>Object.fromEntries(Array.from(css.split(selector)[1].split('}')[0].matchAll(/--([a-z]+):(#[\da-f]{6});/g),m=>[m[1],rgb(m[2])]))
 const mix=(a,b,x)=>a.map((v,i)=>v*x+b[i]*(1-x))
 const luminance=color=>color.reduce((l,c,i)=>{
   c/=255
   return l+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
 },0)
 const tones=runInNewContext(component('function tone','function fallback')+';tone')
 const checks=[]
 function threshold(fg,bg,min=4.5){
   const [lo,hi]=[fg,bg].map(luminance).sort((a,b)=>a-b)
   const ratio=(hi+.05)/(lo+.05)
   assert.ok(ratio>=min,JSON.stringify({fg,bg,ratio}))
   if(min===4.5)checks.push(ratio)
 }
 for(const light of [false,true]){
   const colors=theme(light?':root[data-theme=light]{':':root{')
   for(const bg of [colors.bg,colors.surface,light?rgb('#e5e5e9'):rgb('#343439')]){
     for(const key of ['fg','grey','muted','bad'])threshold(colors[key],bg)
     threshold(colors.focus,bg,3)
     threshold(colors.outline,bg,3)
   }
   threshold(colors.ink,colors.hi)
   for(let i=0;i<10;i++){
     const tone=rgb(tones(i,10))
     const text=light?mix(tone,rgb('#141419'),.34):tone
     const panel=light?rgb('#efeff3'):rgb('#26262b')
     threshold(text,mix(tone,panel,.21))
     threshold(light?text:mix(tone,rgb('#ffffff'),.92),mix(tone,panel,light?.42:.17))
     threshold(rgb('#111117'),tone)
   }
 }
 t.diagnostic('Минимальный контраст текста для '+checks.length+' тестовых сочетаний — '+Math.min(...checks).toFixed(2)+':1')
})
test('Клавиатура и чтение формы восстановления',()=>{
 const html=file('public/index.html','utf8')
 assert.match(html,/data-action="skip"/)
 assert.match(source,/label for="gameSearch"/)
 assert.match(source,/label for="code"/)
 assert.match(source,/role="alert" id="codeError"/)
 assert.match(source,/aria-describedby="codeHint codeError"/)
 assert.match(source,/aria-pressed=/)
 assert.match(source,/aria-label="Скачать PNG"/)
})
test('Финальная полка определяется местом отпускания',()=>{
 const motion=file('public/motion.js','utf8')
 const card={getBoundingClientRect:()=>({left:50,width:70,top:10,bottom:120})}
 const zone={querySelectorAll:()=>[card]}
 const land=runInNewContext(motion.slice(motion.indexOf('function targetAt('),motion.indexOf('function track('))+';targetAt',{
   document:{elementFromPoint:(x,y)=>y<0?null:{closest:()=>zone}}
 })
 assert.equal(land({x:57,y:30}).before,card)
 assert.equal(land({x:105,y:30}).before,undefined)
 assert.equal(land({x:57,y:-1}).zone,undefined)
})
