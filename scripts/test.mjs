import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as file,readdirSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {createHash} from 'node:crypto'
import {deflateSync} from 'node:zlib'
import {securePage} from './csp.mjs'
function memoryStorage(){
 return {getItem(k){return this[k]??null},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}}
}
function client(compress=true,globals={}){
 const localStorage=memoryStorage()
 const code=['catalog','steam','api','links','popular'].map(k=>file('public/'+k+'.js','utf8')).join('\n')
 return runInNewContext(code+`
 initCatalog()
 function showSync(){}
 const location={href:'https://app.test/?tracking=1#/private'}
 globalThis.returnValue={rankCaption,searchPlayStation,playStationDescription,psProducts,bannerURL,steamGenre,discover,lookupScore,restoreMetadata,savedItem,steamLeaders,steamFeed,steamSnapshot,chartPeriod,emptyBoard,cleanBoard,readLink,boardLink,savedBoards,persist,ranks,shelfIds,toggleShelf,catalog,allGames,localSearch,byId,entry,mergeStoreResults,platforms,catalogId,coverURL,loadBoard,deleteBoard,backupName,backupJSON,parseBackup,copyTitle,localStorage}
 `,{crypto,btoa,atob,TextDecoder,TextEncoder,Blob,Response,localStorage,...(compress?{CompressionStream,DecompressionStream}:{}),AbortController,AbortSignal,setTimeout,clearTimeout,...globals})
}
test('Русский и английский поиск, отдельные релизы и сохранение игр из каталога',()=>{
 const c=client()
 for(const query of ['РЕЗИДЕНТ ИВИЛ 4','resident evil 4']){
  const games=c.localSearch(query)
  assert.ok(games.some(v=>v.year==='2005'))
  assert.ok(games.some(v=>v.year==='2023'))
 }
 for(const q of ['Portal 2','Super Mario Odyssey','Halo 5','The Last of Us Part II','зельда','гта 5','Ведьмак 3'])assert.ok(c.localSearch(q).length>0,q)
 assert.equal(c.allGames.length,c.byId.size)
 assert.ok(c.allGames.length>1800)
 assert.ok(c.localSearch('Warframe').some(g=>g.id==='230410'))
 for(const g of c.allGames)assert.equal(c.cleanBoard({mode:'points',title:'Игры',items:[{id:g.id,rank:'1'}]}).items[0].id,g.id)
})
test('У каждой обложки и каждого баннера есть игра в каталоге, все файлы на месте',()=>{
 const {catalog,coverURL,bannerURL}=client()
 for(const [dir,resolve] of [['covers',coverURL],['banners',bannerURL]]){
   const expected=catalog.map(resolve).filter(Boolean).sort()
   const files=readdirSync('public/'+dir).filter(f=>f.endsWith('.webp')).map(f=>dir+'/'+f).sort()
   assert.deepEqual(files,Array.from(expected))
   for(const path of files)assert.equal(file('public/'+path).subarray(8,12).toString(),'WEBP',path)
 }
})
function weeklyGame(rank,appid,tags=[19,1742],modes=[2],extra={}){
 return {rank,appid,item:{id:appid,item_type:0,type:0,success:1,tagids:tags,categories:{supported_player_categoryids:modes},...extra}}
}
test('Сюжетные хиты учитывают кампании, исключают сетевые игры, DLC и повторы',()=>{
 const c=client(),start_date=1797292800,now=(start_date+8*86400)*1000
 const ranks=[
  weeklyGame(1,730,[1663,1775],[1]),
  weeklyGame(2,570,[1742],[1]),
  weeklyGame(3,413150,[4182]), // one-player alone is not enough
  weeklyGame(4,620,[1742,128]),
  weeklyGame(5,440,[1742,1775]),
  weeklyGame(6,620,[1742,1754]),
  weeklyGame(7,620,[1742],[2,20]),
  weeklyGame(8,620,[3843,1742],[2,1]),
  weeklyGame(12,1091500),
  weeklyGame(9,1086940,[122,6426,1742,3859],[1,2,9]),
  weeklyGame(11,620,[1742],[2],{type:4}),
  weeklyGame(13,620,[1742],[2],{release:{is_coming_soon:true}}),
  weeklyGame(14,999999999),
  weeklyGame(17,1174180,[19,1742,4182,3859],[2,1]),
  weeklyGame(18,1091500),weeklyGame(17,620),weeklyGame(101,620),null
 ]
 const list=c.steamLeaders({start_date,ranks},now)
 assert.deepEqual(Array.from(list.ranks,r=>[r.rank,r.appid]),[[9,1086940],[12,1091500],[17,1174180]])
 assert.ok(c.localSearch('Counter-Strike 2').some(g=>g.id==='730'))
 assert.equal(c.steamLeaders({start_date,ranks:ranks.slice(0,8)},now),null)
 assert.equal(c.steamLeaders({start_date:start_date+7*86400,ranks},now),null)
 assert.equal(c.steamLeaders({ranks},now),null)
 assert.equal(c.steamLeaders({start_date,ranks:[]},now),null)
 assert.equal(c.steamLeaders({last_update:start_date,ranks:[{appid:730,concurrent_in_game:999999}]},now),null)
 const many=c.catalog.filter(g=>g.platforms.includes('s')&&/^\d+$/.test(g.id)).slice(0,25).map((g,i)=>weeklyGame(i+1,Number(g.id)))
 assert.equal(c.steamLeaders({start_date,ranks:many},now).ranks.length,10)
 assert.equal(c.steamSnapshot.ranks.length,10)
 assert.ok(c.steamSnapshot.ranks.every(row=>c.byId.get(String(row.appid))?.local))
})
test('Недельная подборка обновляется, сохраняет последний успешный ответ и отклоняет старую неделю',async()=>{
 const week=604800
 let start=1797292800, time=(start+9*86400)*1000, requests=[],broken=false
 const sessionStorage=memoryStorage()
 const c=client(true,{sessionStorage,Date:{now:()=>time},fetch:async(url,params)=>{
  requests.push({url,params})
  if(broken)throw Error('offline')
  return {ok:true,json:async()=>({response:{start_date:start,ranks:[weeklyGame(7,1091500)]}})}
 }})
 const feed=c.steamFeed()
 assert.equal(c.chartPeriod,6*3600000)
 await Promise.all([feed.refresh(),feed.refresh()])
 assert.equal(requests.length,1)
 const {url,params}=requests[0]
 assert.equal(params.credentials,'omit')
 const endpoint=new URL(url,'https://app.test/')
 assert.equal(endpoint.pathname,'/charts/story-week')
 const query=JSON.parse(endpoint.searchParams.get('input_json'))
 assert.equal(query.country_code,undefined)
 assert.equal(query.page_count,100)
 assert.equal(query.data_request.include_tag_count,20)
 assert.equal(feed.chart.ranks[0].appid,1091500)
 time+=c.chartPeriod-1
 const reloaded=c.steamFeed()
 await reloaded.refresh()
 assert.equal(reloaded.delay,1)
 assert.equal(requests.length,1)
 time++
 broken=true
 await reloaded.refresh()
 assert.equal(reloaded.failed,true)
 assert.equal(reloaded.chart.start_date,start)
 assert.equal(reloaded.delay,15*60000)
 assert.equal(requests.length,2)
 time+=week*1000
 start+=week
 broken=false
 await reloaded.refresh()
 assert.equal(reloaded.failed,false)
 assert.equal(reloaded.chart.start_date,start)
 time+=c.chartPeriod
 start-=week
 await reloaded.refresh()
 assert.equal(reloaded.failed,true)
 assert.equal(reloaded.chart.start_date,start+week)
})
test('007 First Light объединяет магазины и узнаёт старые карточки Xbox',async()=>{
 const c=client(),game=c.byId.get('3768760')
 for(const q of ['007','007 First Light','Агент 007 First Light','агент 007','агент 007 фёрст лайт','джеймс бонд','First Light']){
  assert.equal(c.localSearch(q)[0]?.id,game.id,q)
 }
 assert.equal(c.platforms(game),'Steam · PlayStation · Xbox · Nintendo')
 const store=game.msIds.map(code=>({id:'x'+code,name:'007 First Light',platforms:'x',year:'2026'}))
 assert.equal(c.mergeStoreResults([game],store).length,0)
 assert.equal(c.mergeStoreResults([],store).length,1)
 const b=c.emptyBoard('ranks')
 b.items=[{...store[1],rank:'S'}]
 c.persist(b)
 const link=await c.boardLink(b)
 for(const copy of [c.loadBoard(b.id),c.parseBackup(c.backupJSON(b)),await c.readLink(link.split('#/')[1])]){
  const item=copy.items[0],detail=c.entry(item)
  assert.equal(item.rank,'S')
  assert.equal(detail.id,store[1].id)
  assert.equal(c.catalogId(item),game.id)
  assert.equal(c.coverURL(detail),'covers/3768760.webp')
  assert.equal(c.platforms(detail),c.platforms(game))
 }
})
test('Silent Hill f объединяет издания Steam и Xbox, не смешивая игры, наборы и дополнения',async()=>{
 const c=client(),f=c.byId.get('2947440'),second=c.byId.get('2124490')
 for(const query of ['Silent Hill F','silent hill f','сайлент хилл ф','сайлент хил f','сайлент хилл эф']){
   assert.equal(c.localSearch(query)[0]?.id,f.id,query)
 }
 assert.equal(c.localSearch('Silent Hill 2')[0].id,second.id)
 assert.equal(c.platforms(f),'Steam · PlayStation · Xbox')
 assert.ok(f.series&&f.series===second.series)
 const xbox=code=>({id:'x'+code,name:'SILENT HILL f',year:'2025',platforms:'x'})
 const found=['9N5NFRQV2HQQ','9NSLL5HCLH23','9NFP1HC2JXX2','9MZQ9BGNL7VK','9N5XVTVJNLHF'].map(xbox)
 assert.equal(c.mergeStoreResults([f],found).length,0)
 assert.deepEqual(Array.from(c.mergeStoreResults([],found),g=>g.id),[f.id])
 assert.equal(c.catalogId({...xbox('9PNVDQKPJRQV'),name:second.name}),second.id)
 const b=c.emptyBoard('points')
 b.items=[{...found[0],rank:'9'}]
 assert.ok(c.persist(b))
 for(const list of [c.loadBoard(b.id),await c.readLink((await c.boardLink(b)).split('#/')[1])]){
   const detail=c.entry(list.items[0])
   assert.equal(detail.id,found[0].id)
   assert.equal(detail.genre,'Ужасы')
   assert.equal(c.platforms(detail),c.platforms(f))
   assert.equal(c.coverURL(detail),'covers/2947440.webp')
 }
})
test('Совпадение названия и года дополняет платформы, другой релиз остаётся отдельным',()=>{
 const c=client(),game=c.allGames.find(g=>g.platforms==='s'&&g.year&&g.year!=='2026'&&c.allGames.filter(v=>v.name===g.name).length===1)
 const xbox={id:'xABCDEFGHIJKL',name:game.name,year:game.year,platforms:'x'}
 const other={...xbox,id:'xABCDEFGHIJKM',year:'2026'}
 const extra=c.mergeStoreResults([game],[xbox,other])
 assert.equal(extra.length,1)
 assert.equal(extra[0].id,other.id)
 assert.equal(c.platforms(game),'Steam · Xbox')
 assert.equal(c.platforms(c.entry(xbox)),'Steam · Xbox')
})
for(const mode of ['points','ranks'])test('Личный список, ссылка и перенос · '+mode,async()=>{
 const author=client(),friend=client()
 const b=author.emptyBoard(mode)
 b.title='Во что поиграть? №1 🎮'
 const rank=author.ranks(b)[0]
 b.items=[{id:'620',rank},{id:'uabcdefghijk',name:'Своя игра',rank,year:'2014'},{id:'2050650',rank:null}]
 assert.ok(author.persist(b))
 assert.equal(author.savedBoards()[0].items.length,3)
 const link=await author.boardLink(b)
 assert.ok(link.startsWith('https://app.test/#/s2.'))
 const shared=await friend.readLink(link.split('#/')[1])
 assert.equal(shared.readonly,true)
 assert.equal(shared.title,b.title)
 assert.equal(shared.items.length,2)
 assert.equal(shared.items[1].name,b.items[1].name)
 assert.equal(shared.items[0].rank,rank)
 assert.equal(friend.persist(shared),false)
 assert.equal(friend.savedBoards().length,0)
 const copy=friend.parseBackup(author.backupJSON(b))
 assert.notEqual(copy.id,b.id)
 assert.equal(copy.items[2].rank,null)
 assert.equal(copy.items.length,3)
 b.items[0].rank=author.ranks(b)[1]
 author.persist(b)
 assert.equal(author.loadBoard(b.id).items[0].rank,b.items[0].rank)
 assert.equal((await friend.readLink(link.split('#/')[1])).items[0].rank,rank)
 author.localStorage.removeItem('ts:board:'+b.id)
 assert.equal(author.loadBoard(b.id),null)
 assert.equal((await friend.readLink(link.split('#/')[1])).items.length,2)
})
for(const mode of ['points','ranks'])test('Независимые полки, перенос и просмотр статусов · '+mode,async()=>{
 const c=client(mode==='points'),b=c.emptyBoard(mode)
 const scale=[...c.ranks(b)]
 const snapshot=async()=>c.readLink((await c.boardLink(b)).split('#/')[1])
 assert.deepEqual([...c.shelfIds(b)],scale)
 assert.equal('statuses' in JSON.parse(c.backupJSON(b)),false)
 c.toggleShelf(b,'dropped',true)
 assert.deepEqual([...c.shelfIds(b)],[...scale,'dropped'])
 c.toggleShelf(b,'playing',true)
 assert.deepEqual([...c.ranks(b)],scale)
 assert.deepEqual([...c.shelfIds(b)],[...scale,'playing','dropped'])
 b.items=[{id:'620',rank:'playing'},{id:'2050650',rank:'dropped'},{id:'1091500',rank:null}]
 assert.ok(c.persist(b))
 for(const copy of [c.loadBoard(b.id),c.parseBackup(c.backupJSON(b))]){
   assert.deepEqual([...copy.statuses],['playing','dropped'])
   assert.deepEqual(Array.from(copy.items,i=>i.rank),['playing','dropped',null])
 }
 const guest=await snapshot()
 c.toggleShelf(guest,'playing',false)
 assert.ok(guest.readonly)
 assert.deepEqual([...guest.statuses],['playing','dropped'])
 assert.deepEqual(Array.from(guest.items,i=>i.rank),['playing','dropped'])
 c.toggleShelf(b,'playing',false)
 assert.deepEqual(b.items.map(i=>i.rank),[null,'dropped',null])
 assert.equal((await snapshot()).items.length,1)
 c.toggleShelf(b,'playing',true)
 const emptyShelf=await snapshot()
 assert.deepEqual([...emptyShelf.statuses],['playing','dropped'])
 assert.equal(emptyShelf.items.length,1)
 c.toggleShelf(b,'dropped',false)
 c.toggleShelf(b,'playing',false)
 assert.ok(b.items.every(i=>i.rank===null))
 assert.equal('statuses' in c.cleanBoard(b),false)
})
for(const mode of ['points','ranks'])test('Подписи полок сохраняются отдельно для списка, скрытые не попадают в ссылку · '+mode,async()=>{
 const c=client(mode==='points'),b=c.emptyBoard(mode)
 const [first,second,third]=c.ranks(b)
 const share=async()=>c.readLink((await c.boardLink(b)).split('#/')[1])
 b.items=[{id:'620',rank:first}]
 assert.equal(c.rankCaption(b,first),'')
 assert.equal(c.rankCaption(await share(),first),'')
 b.showCaptions=true
 assert.equal(c.rankCaption(await share(),first),'Шедевр')
 b.captions={[first]:' Мой   фаворит ',[second]:''}
 c.toggleShelf(b,'playing',true)
 assert.ok(c.persist(b))
 const guest=await share()
 assert.ok(guest.readonly)
 for(const copy of [c.loadBoard(b.id),c.parseBackup(c.backupJSON(b)),guest]){
   assert.equal(c.rankCaption(copy,first),'Мой фаворит')
   assert.equal(c.rankCaption(copy,second),'')
   assert.ok(c.rankCaption(copy,third))
   assert.equal(c.rankCaption(copy,'playing'),'')
   assert.equal(copy.items[0].rank,first)
 }
 b.showCaptions=false
 assert.ok(c.persist(b))
 const hidden=await share()
 assert.equal(hidden.captions,undefined)
 assert.equal(c.rankCaption(hidden,first),'')
 for(const copy of [c.loadBoard(b.id),c.parseBackup(c.backupJSON(b))]){
   assert.equal(c.rankCaption(copy,first),'')
   copy.showCaptions=true
   assert.equal(c.rankCaption(copy,first),'Мой фаворит')
 }
 assert.equal(c.rankCaption(c.emptyBoard(mode),first),'')
})
test('Подписи проверяются при импорте и чтении ссылки',async()=>{
 const c=client(),b=c.emptyBoard('points')
 for(const captions of [[],null,42,'Текст',{playing:'Статус'},{A:'Ранг'},{10:3},{7:'я'.repeat(25)}]){
  assert.throws(()=>c.cleanBoard({...b,captions}))
  const data=[b.id,b.mode,b.title,[['620','10']],[],captions]
  await assert.rejects(c.readLink('s1.j'+Buffer.from(JSON.stringify(data)).toString('base64url')))
 }
})
test('Отклоняются неизвестные, повторные и выключенные полки',async()=>{
 const c=client(),b=c.emptyBoard('points')
 for(const statuses of [null,'playing',['other'],['playing','playing'],['1']]){
   assert.throws(()=>c.cleanBoard({...b,statuses}))
 }
 b.items=[{id:'620',rank:'playing'}]
 assert.throws(()=>c.cleanBoard(b))
 const data=[b.id,b.mode,'Test',[['620','playing']],['dropped']]
 await assert.rejects(c.readLink('s1.j'+Buffer.from(JSON.stringify(data)).toString('base64url')))
})
test('По два символа на игру и совместимость без CompressionStream',async()=>{
 for(const compress of [true,false]){
   const c=client(compress),b=c.emptyBoard('ranks')
   b.items=c.allGames.slice(0,compress?500:15).map(g=>({id:g.id,rank:'S'}))
   const hash=(await c.boardLink(b)).split('#/')[1]
   assert.ok(hash.length<=22+2*b.items.length)
   const loaded=await c.readLink(hash)
   assert.equal(loaded.items.length,b.items.length)
   assert.ok(loaded.items.every((v,i)=>v.id===b.items[i].id))
 }
})
test('Порядок кодов s2 остаётся неизменным при обновлении каталога',()=>{
 const ids=runInNewContext(file('public/links.js','utf8')+'\nlinkIds')
 assert.equal(createHash('sha256').update(ids.slice(0,3003).join(' ')).digest('hex'),
   '6ba4668a4fdc25e281f3c663a47c51925b8dc002423ad5377a558b4ad5ce763c')
 assert.ok(ids.length<=4083)
 assert.equal(ids.length,new Set(ids).size)
 const c=client()
 for(const id of ids)assert.ok(c.byId.has(id),id)
})
test('Ссылка на 53 игры хранит порядок внутри полок и исключает личные поля',async()=>{
 const c=client(),b=c.emptyBoard('points')
 b.statuses=['playing','dropped']
 const shelves=c.shelfIds(b)
 b.items=Array.from({length:53},(_,i)=>({id:c.allGames[i*47].id,rank:shelves[i%12],unfinished:true}))
 b.items.push({id:'uabcdefghijk',rank:null,name:'Скрыто'})
 b.captions={10:'Скрытая подпись'}
 const link=await c.boardLink(b)
 assert.ok(link.length<185)
 assert.equal(link.includes('?'),false)
 const hash=link.split('#/')[1]
 const restored=await client(false).readLink(hash)
 assert.equal(restored.id,b.id)
 assert.equal(restored.readonly,true)
 assert.equal(restored.items.length,53)
 assert.equal(restored.captions,undefined)
 assert.ok(restored.items.every(i=>!i.unfinished))
 for(const rank of shelves){
   const ids=list=>Array.from(list.items).filter(i=>i.rank===rank).map(i=>i.id)
   assert.deepEqual(ids(restored),ids(b))
 }
 for(const bad of [hash.slice(0,-1),hash.slice(0,-2),hash+'AA',hash+'.jW10',hash.slice(0,20)+'__'+hash.slice(22)]){
   await assert.rejects(c.readLink(bad))
 }
})
test('Старые ссылки s1 с JSON и deflate остаются доступны только для просмотра',async()=>{
 const c=client(),id=c.emptyBoard('points').id
 const bytes=Buffer.from(JSON.stringify([id,'points','Игры',[['620','10']],[],{'10':'Отлично'}]))
 for(const hash of ['s1.j'+bytes.toString('base64url'),'s1.z'+deflateSync(bytes).toString('base64url')]){
   const copy=await c.readLink(hash)
   assert.equal(copy.id,id)
   assert.equal(copy.readonly,true)
   assert.equal(copy.items[0].id,'620')
   assert.equal(c.rankCaption(copy,'10'),'Отлично')
   assert.equal(c.persist(copy),false)
 }
})
test('Дополнительные данные s2 проверяются после распаковки, включая ограничение размера',async()=>{
 for(const compress of [true,false]){
   const c=client(compress),b=c.emptyBoard('ranks')
   b.title='Свой рейтинг 🎮'
   b.items=Array.from({length:12},(_,i)=>({id:'u'+String(i).padStart(11,'0'),rank:'A',name:'Игра '+i,year:'2021'}))
   const hash=(await c.boardLink(b)).split('#/')[1]
   assert.equal(hash.split('.')[2][0],compress?'z':'j')
   const copy=await c.readLink(hash)
   assert.equal(copy.items[10].name,'Игра 10')
   assert.equal(copy.title,b.title)
   const header=hash.slice(0,hash.lastIndexOf('.'))
   await assert.rejects(c.readLink(header))
   await assert.rejects(c.readLink(header+'.j'+Buffer.from('["",null,[]]').toString('base64url')))
   if(compress)await assert.rejects(c.readLink(header+'.z'+deflateSync(Buffer.alloc(1500001,32)).toString('base64url')),/Слишком много данных/)
 }
})
test('Неверные ссылки, ранг, дубликаты и посторонние URL',async()=>{
 const c=client(),b=c.emptyBoard('ranks')
 b.items=[{id:'620',rank:'F'},{id:'620',rank:'A'}]
 assert.throws(()=>c.backupJSON(b))
 b.items=[{id:'620',rank:'10'}]
 assert.throws(()=>c.backupJSON(b))
 b.items=[{id:'x9NP1P1WFS0LB',rank:'A',name:'Halo',art:'https://example.org/x'}]
 assert.ok(!c.backupJSON(b).includes('example.org'))
 assert.throws(()=>c.parseBackup('{}'))
 for(const s of ['bad','s1.jbad','s1.z9','s1.j'+'z'.repeat(16000)])await assert.rejects(c.readLink(s))
})
test('При недоступном хранилище можно скачать резервную копию',()=>{
 const c=client(),b=c.emptyBoard('ranks')
 c.localStorage.setItem=()=>{throw Error()}
 assert.equal(c.persist(b),false)
 assert.equal(b.diskError,true)
 assert.equal(c.parseBackup(c.backupJSON(b)).title,b.title)
})
test('Старое сохранение, две вкладки и защита от удаления свежих правок',()=>{
 const c=client(),old=c.emptyBoard('points')
 const key='ts:board:'+old.id
 c.localStorage.setItem(key,JSON.stringify(old))
 const active=c.loadBoard(old.id),other=c.loadBoard(old.id)
 active.title='Новое название'
 assert.ok(c.persist(active))
 assert.ok(c.persist(active))
 assert.equal(active.id,old.id)
 assert.equal(c.deleteBoard(other),false)
 other.items=[{id:'620',rank:'10'}]
 assert.ok(c.persist(other))
 assert.notEqual(other.id,old.id)
 assert.equal(other.title,old.title+' (копия)')
 assert.equal(c.loadBoard(old.id).title,active.title)
 assert.equal(c.loadBoard(other.id).items[0].rank,'10')
 assert.equal(c.savedBoards().length,2)
 const stale=c.loadBoard(old.id)
 assert.ok(c.deleteBoard(active))
 assert.ok(c.persist(stale))
 assert.notEqual(stale.id,old.id)
 assert.equal(c.loadBoard(old.id),null)
 assert.equal(c.savedBoards().length,2)
})
test('Черновик переживает переход на главную, после повторной записи остаётся один список',()=>{
 const c=client(),b=c.emptyBoard('ranks')
 c.persist(b)
 const save=c.localStorage.setItem
 c.localStorage.setItem=()=>{throw Error('quota')}
 b.items=[{id:'620',rank:null}]
 assert.equal(c.persist(b),false)
 assert.equal(c.loadBoard(b.id).items.length,1)
 assert.equal(c.savedBoards().length,1)
 assert.ok(c.savedBoards()[0].diskError)
 c.localStorage.setItem=save
 assert.ok(c.persist(b))
 assert.equal(b.diskError,false)
 assert.equal(c.loadBoard(b.id).items.length,1)
 assert.ok(c.deleteBoard(b))
 assert.equal(c.savedBoards().length,0)
})
test('При запрете чтения и записи можно перенести и удалить черновик',()=>{
 const c=client(),b=c.emptyBoard('points')
 c.localStorage.getItem=()=>{throw Error('blocked')}
 assert.equal(c.persist(b),false)
 assert.equal(c.savedBoards()[0].id,b.id)
 assert.equal(c.parseBackup(c.backupJSON(b)).mode,'points')
 assert.ok(c.deleteBoard(b))
 assert.equal(c.savedBoards().length,0)
})
test('Совместимость JSON v1, уникальные имена и отсутствие служебных полей',()=>{
 const c=client(),b=c.emptyBoard('ranks')
 b.title='🎮'.repeat(36)
 b.items=[{id:'620',rank:'S'},{id:'uabcdefghijk',name:'Черновик',rank:null}]
 c.persist(b)
 const data=JSON.parse(c.backupJSON(b))
 assert.ok(Number.isFinite(Date.parse(data.exportedAt)))
 assert.deepEqual(Object.keys(data).sort(),['exportedAt','format','items','mode','title','version'])
 delete data.exportedAt
 const fromOld=c.parseBackup('\uFEFF'+JSON.stringify({...data,id:b.id,readonly:true,revision:b.revision}))
 assert.notEqual(fromOld.id,b.id)
 assert.equal(fromOld.revision,undefined)
 assert.equal(fromOld.readonly,undefined)
 assert.equal(fromOld.items[1].rank,null)
 fromOld.title=c.copyTitle(fromOld.title)
 assert.ok(fromOld.title.length<=72&&fromOld.title.isWellFormed())
 c.persist(fromOld)
 assert.match(c.copyTitle(b.title),/\(копия 2\)$/)
 assert.equal(c.backupName('..Игра/№1?',new Date(2026,1,3,4,5,6)),'Игра-№1- 2026-02-03 04-05-06.json')
 assert.throws(()=>c.parseBackup(JSON.stringify({...data,version:2})))
 assert.throws(()=>c.parseBackup(JSON.stringify({...data,items:[{id:'620',rank:'10'}]})))
 assert.equal(c.savedBoards().length,2)
})
function editorTest(body){
 const stub={focus(){},append(){},classList:{toggle(){},add(){},remove(){},contains(){return false}},addEventListener(){},removeEventListener(){},setAttribute(){},removeAttribute(){},close(){},querySelector(){return stub},dataset:{},style:{}}
 const globals={
  document:{querySelector(){return stub},querySelectorAll(){return []},...stub,documentElement:stub,body:stub},window:{...stub,scrollTo(){}},
  matchMedia(){return {matches:true}},location:{hash:''},crypto,btoa,localStorage:memoryStorage(),
  assert,setTimeout,clearTimeout
 }
 const code=['catalog','steam','api','links','awards','archive','popular','stats','app','motion','export'].map(k=>file('public/'+k+'.js','utf8')).join('\n')
 runInNewContext(code+'\ninitCatalog();\n'+body,globals)
}
test('Оформление действует с 20 декабря по 5 января включительно по местному времени',()=>{
 editorTest(`
 for(const year of [2026,2027,2028]){
   assert.equal(winterSeason(new Date(year,11,19,23,59,59,999)),0)
   for(let day=20;day<=31;day++){
     assert.equal(winterSeason(new Date(year,11,day)),year+1)
   }
   for(let day=1;day<=5;day++){
     assert.equal(winterSeason(new Date(year+1,0,day,23,59,59,999)),year+1)
   }
   assert.equal(winterSeason(new Date(year+1,0,6)),0)
   assert.equal(winterSeason(new Date(year+1,6,1)),0)
 }
 `)
})
test('Подписи безопасны в карточке и переносятся по словам при экспорте PNG',()=>{
 editorTest(`
 board=emptyBoard('points')
 dialogGame=byId.get('620')
 board.items=[{id:dialogGame.id,rank:'10'}]
 board.showCaptions=true
 board.captions={10:'<img src="x">'}
 assert.match(rating(),/10 · &lt;img src=&quot;x&quot;&gt;/)
 assert.doesNotMatch(rating(),/<img/)
 assert.equal(rankCaption(board,'9'),'Великолепно')
 const ctx={measureText:s=>({width:s.length*14})}
 assert.deepEqual(captionLines(ctx,'Шедевр'),['Шедевр'])
 assert.deepEqual(captionLines(ctx,'Лучшая игра года'),['Лучшая','игра года'])
 assert.equal(captionLines(ctx,'😀'.repeat(12)).join(''),'😀'.repeat(12))
 `)
})
test('Статистика показывает пять жанров, остальные и прогресс можно посмотреть отдельно',()=>{
 editorTest(`
 const b=emptyBoard('points')
 const blank=genreBreakdown(boardStats(b))
 assert.doesNotMatch(blank,/NaN|Infinity|%|moreGenres/)
 b.items=Array.from({length:8},(_,i)=>({id:'u'+String(i).padStart(11,'0'),name:'Игра '+i,genre:genres[i],rank:'9'}))
 const html=genreBreakdown(boardStats(b))
 assert.match(html,/пройдено 8 игр/)
 const [visible,extra]=html.split('<div id="moreGenres" hidden>')
 assert.equal((visible.match(/<details/g)||[]).length,5)
 assert.equal((extra.match(/<details/g)||[]).length,3)
 assert.match(extra,/Все жанры · 8/)
 b.items.push({id:'620',rank:'playing'},{id:'1091500',rank:null})
 const progress=progressBreakdown(boardStats(b))
 assert.match(progress,/Весь список · 10 игр/)
 assert.match(progress,/Пройдено.+8 игр.+80%/)
 assert.match(progress,/Прохожу.+1 игра.+10%/)
 assert.match(progress,/Без оценки.+1 игра.+10%/)
 assert.doesNotMatch(progress,/Дропнул/)
 `)
})
test('Жанры и средний балл учитывают только пройденные игры текущего списка',()=>{
 editorTest(`
 board=emptyBoard('points')
 assert.equal(boardStats(board).average,null)
 assert.doesNotMatch(genreChart(boardStats(board)),/NaN|Infinity|%|<svg/)
 board.statuses=['playing','dropped']
 board.items=[
   {id:'2947440',rank:'10'}, {id:'2124490',rank:'8'}, {id:'1091500',rank:'9'},
   {id:'uabcdefghijk',name:'<test>',rank:'7'}, {id:'2050650',rank:'1',unfinished:true},
   {id:'620',rank:'playing'}, {id:'1145360',rank:'dropped'}, {id:'1245620',rank:null}
 ]
 const info=boardStats(board)
 assert.equal(info.total,8)
 assert.equal(info.finished,4)
 assert.equal(info.average,8.5)
 for(const key of ['playing','dropped','unfinished','unrated'])assert.equal(info[key],1)
 assert.equal(info.rows.length,3)
 assert.equal(info.rows[0].label,'Ужасы')
 assert.equal(info.rows[0].size,2)
 assert.match(genreChart(info),/50%/)
 const unknown=info.rows.find(row=>row.label==='Без жанра')
 assert.equal(unknown.size,1)
 assert.match(genreDetails(unknown,4),/&lt;test&gt;/)
 assert.equal(boardStats(emptyBoard('points')).finished,0)
 drawBoard=()=>{}
 move('2050650','9')
 assert.equal(boardStats(board).finished,4)
 move('2050650','playing')
 assert.equal(boardStats(board).unfinished,0)
 move('2050650','6')
 assert.equal(boardStats(board).finished,5)
 assert.equal(boardStats(board).average,8)
 `)
})
test('Буквенные ранги не усредняются, свёрнутый график сохраняет все игры и пропуски',()=>{
 editorTest(`
 const b=emptyBoard('ranks')
 b.items=Array.from({length:20},(_,i)=>({id:'u'+String(i).padStart(11,'0'),name:'Игра '+i,genre:genres[i%6],rank:'A'}))
 b.items.push({id:'uabcdefghijk',name:'Тест',rank:'F'})
 const info=boardStats(b),rows=chartRows(info.rows)
 assert.equal(info.average,null)
 assert.equal(info.rows.length,7)
 assert.equal(rows.length,4)
 assert.equal(rows.reduce((sum,r)=>sum+r.size,0),info.finished)
 assert.equal(rows[2].label,'Остальные')
 assert.equal(rows[3].label,'Без жанра')
 assert.equal(percent(1,1000),'0,1%')
 assert.doesNotMatch(genreChart(info),/NaN|Infinity/)
 `)
})
test('Жанр из каталога приоритетнее старого выбора, личная отметка не передаётся по ссылке',async()=>{
 const c=client(),b=c.emptyBoard('ranks')
 b.items=[{id:'620',rank:'A',unfinished:true,genre:'Ужасы'},
   {id:'xABCDEFGHIJKL',rank:'B',name:'Игра Xbox',genre:'Стратегия',platforms:'x'},
   {id:'uabcdefghijk',rank:null,name:'Моя игра',unfinished:true,genre:'<img>'}]
 assert.ok(c.persist(b))
 for(const copy of [c.loadBoard(b.id),c.parseBackup(c.backupJSON(b))]){
   assert.equal(c.entry(copy.items[0]).genre,'Головоломка')
   assert.equal(copy.items[0].unfinished,true)
   assert.equal(c.entry(copy.items[1]).genre,'Стратегия')
   assert.equal(copy.items[2].genre,undefined)
   assert.equal(copy.items[2].unfinished,undefined)
 }
 const guest=await c.readLink((await c.boardLink(b)).split('#/')[1])
 assert.equal(guest.items[0].unfinished,undefined)
 assert.equal(c.entry(guest.items[0]).genre,'Головоломка')
 assert.notEqual(c.byId.get('620').genre,'Ужасы')
})
test('Загрузка модулей, разные оценки и перетаскивание в редакторе',()=>{
 editorTest(`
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
 `)
})
test('На полках только обложка, в лотке название и год, у всех карточек есть подпись для чтения',()=>{
 editorTest(String.raw`
 const item={id:'1091500',rank:null}
 const tray=card(item)
 assert.match(tray,/class="caption">Cyberpunk 2077/)
 assert.match(tray,/<small>2020<\/small>/)
 for(const rank of ['10','S']){
   const shelf=card({...item,rank})
   assert.doesNotMatch(shelf,/class="caption"|<small>/)
   assert.ok(shelf.includes('aria-label="Cyberpunk 2077 · 2020 · Полка '+rank+'"'))
   assert.match(shelf,/1091500.webp/)
 }
 assert.match(card({id:'uabcdefghijk',rank:'A',name:'Без обложки'}),/Без обложки<\/span>/)
 `)
})
test('Оценка и название не сбрасывают картинку, новая обложка не скрывает старую до загрузки',()=>{
 editorTest(`
 const image=src=>({dataset:{},getAttribute:k=>k==='src'?src:null})
 const loaded={...image('covers/620.webp'),naturalWidth:250}
 let pending
 const poster={
   firstElementChild:{textContent:'Portal'},
   querySelector:q=>q==='img'?loaded:pending,
   append:img=>{pending=img}
 }
 const next=src=>({firstElementChild:{textContent:'Portal 2'},querySelector:()=>image(src)})
 syncPoster(poster,next('covers/620.webp'))
 assert.equal(poster.firstElementChild.textContent,'Portal 2')
 assert.equal(pending,undefined)
 syncPoster(poster,next('covers/other.webp'))
 assert.equal(pending.hidden,true)
 assert.equal(pending.loading,'eager')
 assert.equal(poster.querySelector('img'),loaded)
 const original=pending
 syncPoster(poster,next('covers/other.webp'))
 assert.equal(pending,original)
 `)
})
test('Запасную обложку используем повторно только среди разрешённых источников этой игры',()=>{
 editorTest(`
 const main='covers/620.webp',alt=steamArt('620','portrait.png')
 workingPosters.set(main,alt)
 const first=urls=>posterMarkup('Portal 2',urls,false).match(/src="([^"]+)"/)[1]
 assert.equal(first([main,alt]),alt)
 assert.equal(first([main]),main)
 assert.match(card({id:'620',rank:null},true),/loading="eager"/)
 assert.match(card({id:'620',rank:'10'}),/loading="lazy"/)
 `)
})
test('Предзагрузка ограничена первой десяткой обложек своего списка и проверяет адреса',()=>{
 const html=file('public/index.html','utf8')
 const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(([,js])=>js.includes('ts:coverHints'))[1]
 const route='#/abcdefghijk123'
 function hints(hash,paths){
   const links=[]
   const document={createElement:()=>({}),head:{append:link=>links.push(link)}}
   const sessionStorage={getItem:()=>JSON.stringify({route,paths})}
   runInNewContext(script,{document,sessionStorage,location:{hash,protocol:'https:'}})
   return links.filter(l=>l.as==='image').map(l=>l.href)
 }
 const safe=['covers/620.webp','https://images.igdb.com/igdb/image/upload/t_cover_big/co123.jpg',
   'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/portrait.png']
 const invalid=['covers/../app.js','https://images.igdb.com.attacker.test/co123.jpg','data:image/png,1','//example.org/pixel','catalog.js',{},null]
 assert.deepEqual(hints(route,[...invalid,...safe]),safe)
 assert.equal(hints(route,Array(15).fill('covers/620.webp')).length,10)
 assert.deepEqual(hints('#/11111111111111',safe),[])
 assert.deepEqual(hints('#/s1.public',safe),[])
})
test('Фокус баннеров и выбор изображения для старой карточки Xbox',()=>{
 const games=client().catalog
 for(const game of games){
   if(game.bannerFocus!=null)assert.ok(game.bannerFocus>0&&game.bannerFocus<=100)
 }
 editorTest(`
 const bond=byId.get('3768760')
 const old=entry({id:'x'+bond.msIds[0],name:bond.name})
 assert.equal(bannerURL(old),'banners/3768760.webp')
 assert.equal(bannerURL(byId.get('230410')),'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/230410/library_hero.jpg')
 assert.equal(bannerURL({id:'uabcdefghijk'}),'')
 assert.equal(bannerURL({id:'xABCDEFGHIJKL'}),'')
 `)
})
test('У номинаций TGA есть категории, проверенные ID и уникальные выпуски',()=>{
 editorTest(`
 const awardReleases=new Set(),mapped=new Set(),ceremonies=new Set()
 for(const [name,year,id,seasons] of awardRecords){
   if(id){
     assert.ok(byId.has(id),name)
     assert.ok(!mapped.has(id),name)
     mapped.add(id)
     assert.equal(awardHistory(byId.get(id)),seasons)
   }
   const key=awardKey(name,year)
   assert.ok(!awardReleases.has(key),key)
   awardReleases.add(key)
   let previous=Infinity
   for(const [date,wins,others] of seasons){
     assert.ok(date<previous,name)
     previous=date
     ceremonies.add(date)
     const nominations=wins.concat(others)
     assert.ok(nominations.length>0&&nominations.length===new Set(nominations).size,name)
     for(const category of nominations)assert.ok(Object.hasOwn(awardCategories,category.split(':')[0]),category)
   }
 }
 for(let y=2014;y<=2026;y++)assert.ok(ceremonies.has(y))
 `)
})
test('В карточке TGA различаются победы, номинации, актёры и повторные участия',()=>{
 editorTest(`
 const alan=gameAwards(byId.get('walanwake2'))
 assert.match(alan,/3 победы из 8/)
 assert.equal((alan.match(/<li>/g)||[]).length,8)
 const [wins,others]=alan.split('Другие номинации')
 assert.ok(wins.includes('Победы <span>3</span>'))
 assert.equal(wins.split('<li>').length-1,3)
 assert.equal(others.split('<li>').length-1,5)
 assert.match(wins,/Лучшая режиссура/)
 assert.doesNotMatch(wins,/Игра года|Melanie Liburd/)
 assert.match(others,/Игра года/)
 assert.ok(others.includes('<small>Melanie Liburd</small>'))
 assert.doesNotMatch(alan,/gameAwardYears/)
 assert.doesNotMatch(alan,/<details[^>]* open/)
 const multi=gameAwards(byId.get('1091500'))
 assert.ok(multi.indexOf('2023')>=0&&multi.indexOf('2023')<multi.indexOf('2021'))
 assert.doesNotMatch(multi,/Idris Elba/)
 const clair=gameAwards(byId.get('1903340'))
 assert.match(clair,/Jennifer English/)
 assert.match(clair,/Charlie Cox/)
 assert.match(clair,/Ben Starr/)
 board=emptyBoard('points')
 board.readonly=true
 assert.match(description(byId.get('1971870'),'MK'),/2 номинации/)
 assert.equal(awardCount(11,true),'11 побед')
 assert.equal(awardCount(21),'21 номинация')
 `)
})
test('Карточка TGA показывает только выбранный год и непустые группы категорий',()=>{
 editorTest(`
 for(const [id,seasons] of awardsById){
   const game=byId.get(id)
   const selected=seasons.at(-1)[0]
   const html=gameAwards(game,true,selected)
   assert.ok(html.includes('class="gameAwards" open'))
   assert.equal(html.split('type="radio"').length-1,seasons.length>1?seasons.length:0)
   if(seasons.length>1){
     assert.ok(html.includes('aria-controls="ceremony-'+selected+'" checked'))
     const latest=gameAwards(game,false,1999)
     assert.ok(latest.includes('aria-controls="ceremony-'+seasons[0][0]+'" checked'))
   }
   const panels=html.split('<section class="gameAwardSeason"').slice(1)
   assert.equal(panels.length,seasons.length)
   seasons.forEach(([year,wins,others],i)=>{
     const panel=panels[i]
     assert.equal(panel.split('>')[0].includes(' hidden'),year!==selected)
     assert.ok(panel.includes('id="ceremony-'+year+'"'))
     assert.ok(panel.includes('href="#/awards/'+year+'"'))
     assert.equal(panel.split('<li>').length-1,wins.length+others.length)
     assert.equal(panel.includes('Победы <span>'),wins.length>0)
     assert.equal(panel.includes('Другие номинации <span>'),!!(wins.length&&others.length))
     assert.equal(panel.includes('Номинации <span>'),!wins.length)
   })
 }
 `)
})
test('Выбор года TGA показывает все церемонии и возвращает фокус после выбора',()=>{
 editorTest(`
 const years=awardYears(),html=yearPicker(years)
 assert.deepEqual([...html.matchAll(/data-year="([0-9]+)"/g)].map(m=>Number(m[1])),years)
 let focused=null
 const button=()=>({
   isConnected:true,querySelector(){return this},setAttribute(name,value){this[name]=value},
   focus(){focused=this},closest(){return this}
 })
 const nodes=new Map(['#yearPanel','#awardYear','#olderYears','#newerYears'].map(id=>[id,button()]))
 const choices=years.map(year=>Object.assign(button(),{dataset:{year:String(year)}}))
 document.querySelector=id=>nodes.get(id)
 document.querySelectorAll=selector=>selector==='#yearPanel button'?choices:[]
 const trigger=$('#awardYear'),panel=$('#yearPanel')
 updateYearPicker(years,years[0])
 assert.equal($('#newerYears').disabled,true)
 assert.equal($('#olderYears').disabled,false)
 trigger.onclick()
 assert.equal(focused,choices[0])
 assert.equal(focused['aria-current'],'true')
 assert.equal(trigger['aria-expanded'],'true')
 for(const [key,i] of [['ArrowDown',1],['ArrowRight',2],['ArrowDown',6],['End',years.length-1]]){
   panel.onkeydown({target:focused,key,preventDefault(){}})
   assert.equal(focused,choices[i])
 }
 panel.onclick({target:focused})
 assert.equal(location.hash,'/awards/'+years.at(-1))
 assert.equal(focused,trigger)
 assert.equal(trigger['aria-expanded'],'false')
 updateYearPicker(years,years.at(-1))
 assert.equal($('#olderYears').disabled,true)
 assert.equal($('#newerYears').disabled,false)
 `)
})
test('Архив TGA воспроизводит все номинации из карточек без потерь и повторов',()=>{
 editorTest(`
 const years=awardYears()
 assert.ok(years[0]>=2026)
 assert.equal(years.at(-1),2014)
 let rows=0
 for(const year of years){
   const groups=ceremony(year)
   assert.equal(groups[0].key,'game')
   assert.equal(new Set(groups.map(g=>g.key)).size,groups.length)
   for(const {key,winner,nominees} of groups){
     assert.ok((winner?.name||year>2026&&year===years[0]&&nominees.length>=4)&&nominees.length,key+' '+year)
     for(const entry of participants({winner,nominees})){
       const record=awardRecords.find(([name,,id,s])=>name===entry.name&&id===entry.id&&s.some(v=>v[0]===year))
       const [,wins,other]=record[3].find(v=>v[0]===year)
       const value=entry.person?key+':'+entry.person:key
       assert.ok((entry===winner?wins:other).includes(value),value+' '+entry.name)
       assert.equal(entry.wins,wins.length)
       assert.equal(entry.total,wins.length+other.length)
       rows++
     }
   }
 }
 assert.equal(rows,awardRecords.flatMap(record=>record[3]).reduce((n,[,w,o])=>n+w.length+o.length,0))
 `)
})
test('Архив ищет игры, актёров и категории в выбранной церемонии и открывается из карточки',()=>{
 editorTest(`
 const groups=ceremony(2023)
 const findAward=s=>matchingGroups(groups,norm(s))
 assert.equal(findAward('алан').length,8)
 assert.equal(findAward('Alan Wake 2').length,8)
 assert.equal(findAward('режиссура')[0].winner.name,'Alan Wake 2')
 assert.equal(findAward('Melanie Liburd')[0].key,'acting')
 assert.equal(findAward('Neil Newbon')[0].winner.person,'Neil Newbon')
 assert.equal(findAward('Idris Elba')[0].nominees.find(n=>n.person==='Idris Elba').name,'Cyberpunk 2077: Phantom Liberty')
 assert.equal(findAward('Genshin Impact').some(g=>g.key==='game'),false)
 const html=gameAwards(byId.get('1091500'))
 assert.ok(html.includes('href="#/awards/2023"')&&html.includes('href="#/awards/2021"'))
 assert.ok(awardSpotlight(groups[0]).includes('6 побед'))
 assert.ok(!nomineeName({name:'<script>',person:'<b>'}).includes('<script>'))
 `)
})
test('Карточки TGA объединяют победы по игре и находят номинантов и актёров без побед',()=>{
 editorTest(`
 for(const y of awardYears()){
   const groups=ceremony(y),games=ceremonyGames(groups),winners=games.filter(g=>g.wins)
   const names=new Set(groups.flatMap(g=>participants(g).map(item=>item.name)))
   assert.equal(games.length,names.size)
   assert.deepEqual(new Set(games.map(g=>g.name)),names)
   assert.ok(games.every((g,i)=>!i||games[i-1].wins>=g.wins))
   assert.equal(winners.reduce((n,g)=>n+g.wins,0),groups.filter(c=>c.winner).length)
   assert.ok(winners.every(g=>groups.some(c=>c.winner?.name===g.name)))
 }
 const y23=ceremony(2023)
 const alan=ceremonyGames(y23,norm('Melanie Liburd'))[0]
 assert.equal(alan.name,'Alan Wake 2')
 assert.equal(alan.wins,3)
 assert.equal(ceremonyGames(y23,norm('алан')).length,1)
 const nominee=ceremonyGames(y23,norm('Idris Elba'))[0]
 assert.equal(nominee.wins,0)
 assert.ok(ceremonyGames(y23).some(game=>game.name===nominee.name))
 assert.match(archiveCard(nominee,false,0,''),/3 номинации/)
 assert.equal(ceremonyGames(y23,norm('режиссура'))[0].name,alan.name)
 const group=y23.find(c=>c.key==='acting')
 const content=participantList(group)
 assert.match(content,/Neil Newbon/)
 assert.match(content,/Melanie Liburd/)
 assert.equal(content.split('Победитель').length,2)
 assert.equal(content.split('Остальные номинанты').length,2)
 assert.ok(content.indexOf('Neil Newbon')<content.indexOf('Остальные номинанты'))
 `)
})
test('Популярные релизы TGA отсортированы по числу оценок, поиск видит всех участников',()=>{
 editorTest(`
 for(const year of awardYears()){
   const groups=ceremony(year),top=archiveGamesForYear(groups,year)
   const available=ceremonyGames(groups).filter(g=>g.releaseYear===year&&g.name!==groups[0].winner?.name&&igdbVotes[g.name]>0)
   assert.equal(top.length,year<=2026?18:Math.min(18,available.length))
   assert.equal(new Set(top.map(g=>g.name)).size,top.length)
   assert.ok(top.every((g,i)=>g.releaseYear===year&&g.name!==groups[0].winner?.name&&
     igdbVotes[g.name]>0&&(!i||igdbVotes[top[i-1].name]>=igdbVotes[g.name])))
   const other=ceremonyGames(groups).find(g=>!top.some(t=>t.name===g.name)&&g.name!==groups[0].winner?.name)
   assert.ok(archiveGamesForYear(groups,year,norm(other.name)).some(g=>g.name===other.name))
   assert.ok(matchingGroups(groups,norm(other.name)).length)
   assert.equal(matchingGroups(groups,'').length,groups.length)
 }
 assert.equal(archiveGamesForYear(ceremony(2023),2023,norm('Melanie Liburd'))[0].name,'Alan Wake 2')
 assert.equal(archiveGamesForYear(ceremony(2026),2026,norm('вульверин'))[0].id,'wmarvelswolverine')
 assert.ok(archiveGamesForYear(ceremony(2025),2025).some(g=>g.name==='Hollow Knight: Silksong'))
 `)
})
test('Wolverine и другие вертикальные обложки заполняют полку и PNG, фоновый слой нужен только для широких',()=>{
 editorTest(`
 for(const [w,h] of [[264,352],[285,348],[300,450]])assert.equal(wideCover({naturalWidth:w,naturalHeight:h}),false)
 for(const [w,h] of [[400,400],[460,215]])assert.equal(wideCover({naturalWidth:w,naturalHeight:h}),true)
 for(const id of ['wmarvelswolverine','pUP9000-PPSA03671_00-MARVELSWOLVERINE']){
   const game=entry({id,rank:'10'})
   assert.equal(game.id,id)
   const urls=coverSources(game)
   assert.equal(urls[0],coverUpdates.wmarvelswolverine||igdbCover('cob5mk'))
   assert.ok(urls.includes('covers/wmarvelswolverine.webp'))
 }
 for(const name of Object.keys(archiveSteamPosters)){
   const record=awardRecords.find(r=>r[0]===name)
   const markup=awardPoster({name,id:record[2]})
   assert.ok(markup.includes('https://shared.akamai.steamstatic.com/')&&markup.includes('data-fallback='),name)
 }
 for(const [key,code] of Object.entries(awardBackups)){
   const [name,,id]=awardRecords.find(([name,,id])=>(id||name)===key)
   const markup=awardPoster({name,id})
   assert.ok(markup.includes(igdbCover(code))&&markup.includes('data-fallback='),name)
 }
 const sources=coverSources(byId.get('2050650'))
 assert.equal(sources[0],'covers/2050650.webp')
 assert.ok(sources.includes(igdbCover('co6bo0')))
 assert.ok(!coverSources({id:'uZZZZZZZZZZZ',name:'12 Minutes'}).length)
 `)
})
test('Результаты TGA отделяют победы от остальных номинаций и выделяют нужную роль',()=>{
 editorTest(`
 for(const year of awardYears()){
   const groups=ceremony(year)
   for(const game of ceremonyGames(groups)){
     const honors=gameHonors(game,groups)
     assert.equal(honors.length,game.total)
     assert.equal(honors.filter(h=>h.won).length,game.wins)
     assert.ok(honors.every((h,i)=>h.won===(i<game.wins)))
     const html=honorGroups(honors)
     assert.equal(html.split('<summary>').length-1,game.total)
     assert.equal(html.split('name="honor" open').length-1,Number(game.total<=2))
     assert.equal(html.includes('Другие номинации'),game.wins>0&&game.wins<game.total)
     assert.equal(html.split('class="awardPeople"').length-1,Number(game.total<=2))
   }
 }
 const group=ceremony(2023).find(g=>g.key==='acting')
 const actor=group.nominees.find(n=>n.person==='Melanie Liburd')
 const actors=participantList(group,'',actor)
 assert.equal(actors.split('aria-current="true"').length,2)
 assert.ok(actors.split('aria-current="true"')[1].split('</li>')[0].includes('Melanie Liburd'))
 `)
})
test('Баннер игры года показывает итоги именно этой церемонии и два разных действия',()=>{
 editorTest(`
 for(const year of awardYears()){
   const group=ceremony(year)[0],{winner,nominees}=group
   const html=awardSpotlight(group)
   if(!winner){
     assert.ok(year>2026&&html.includes('Номинанты')&&!html.includes('winnerStats'))
     continue
   }
   assert.ok(html.includes('id="winnerTitle">'+esc(winner.name)+'</h2>'))
   assert.ok(html.includes('href="#tierCup"'))
   assert.ok(html.includes(awardCount(winner.wins,true)))
   assert.ok(html.includes(awardCount(winner.total)))
   assert.equal(html.split('class="winnerStats"').length,2)
   assert.equal(html.split('class="finalists"').length,2)
   assert.equal(html.split('aria-haspopup="dialog"').length,3)
   assert.equal(html.split('loading="eager"').length,4)
   assert.ok(html.includes(awardPoster(winner,true)))
   assert.ok(nominees.filter(item=>html.includes(awardPoster(item,true))).length>=2)
 }
 `)
})
test('До объявления итогов доступны все номинанты и ни одна игра не названа победителем',()=>{
 editorTest(`
 const groups=ceremony(2026)
 for(const group of groups){
   group.nominees.unshift(group.winner)
   delete group.winner
 }
 const group=groups[0],html=awardSpotlight(group)
 assert.ok(html.includes('Номинанты')&&!html.includes('winnerStats'))
 assert.equal(html.split('loading="eager"').length,4)
 assert.ok(!archiveCard(group,true,0,'').includes('Победитель'))
 assert.ok(participantList(group).includes('Победитель ещё не объявлен'))
 assert.equal(participantList(group).split('<li').length-1,group.nominees.length)
 assert.ok(matchingGroups(groups,norm(group.nominees[0].name)).includes(group))
 assert.equal(archiveGamesForYear(groups,2026).length,18)
 assert.ok(gameHonors(group.nominees[0],groups).every(h=>!h.won))
 `)
})
test('Обложки архива загружаются по мере просмотра и не требуют полного каталога',()=>{
 editorTest(`
 byId=undefined
 for(const [name,,id] of awardRecords){
   const poster=awardPoster({name,id})
   assert.match(poster,/aria-hidden="true"/)
   assert.ok(poster.includes('<img')&&poster.includes('loading="lazy"'),name)
   const src=poster.match(/src="([^"]+)"/)[1]
   assert.ok(src.startsWith('covers/')||src.startsWith('posters/')||['https://shared.akamai.steamstatic.com/','https://upload.wikimedia.org/','https://thumb.wikimedia.org/','https://images.igdb.com/','https://img.itch.zone/','https://assets.thegameawards.com/'].some(origin=>src.startsWith(origin)),src)
 }
 assert.ok(!archiveCard({id:'',name:'<img onerror=x>',wins:1},false,0,'').includes('<img onerror'))
 `)
})
test('TGA не переносит награды ремейка, дополнения или VR-версии на оригинал',()=>{
 editorTest(`
 const remake=gameAwards(byId.get('2050650'))
 assert.match(remake,/4 номинации/)
 assert.doesNotMatch(remake,/Победа|VR/)
 assert.equal(gameAwards(byId.get('254700')),'')
 assert.equal(gameAwards(byId.get('620')),'')
 assert.equal(gameAwards(byId.get('2172010')),'')
 assert.match(gameAwards(byId.get('wuntildawn2015')),/2015/)
 const dlc={id:'x123456789012',name:'Cyberpunk 2077: Phantom Liberty',year:'2023'}
 assert.match(gameAwards(dlc),/Idris Elba/)
 assert.equal(gameAwards({...dlc,year:'2018'}),'')
 assert.equal(gameAwards({...dlc,year:''}),'')
 const bond=byId.get('3768760')
 assert.equal(gameAwards(entry({id:'x'+bond.msIds[0],name:bond.name})),gameAwards(bond))
 `)
})
test('В окне игры видна оценка, пустые разделы скрыты, чужой рейтинг можно только посмотреть',()=>{
 editorTest(String.raw`
 board=emptyBoard('points')
 dialogGame=byId.get('1091500')
 board.items=[{id:dialogGame.id,rank:'10'}]
 const html=description(dialogGame,'<h2>Cyberpunk 2077</h2>')
 assert.match(html,/banners\/1091500.webp/)
 assert.match(html,/Steam · PlayStation · Xbox · Nintendo/)
 assert.match(html,/Metascore/)
 assert.match(rating(),/data-rank="10" aria-pressed="true"/)
 assert.equal((rating().match(/data-action="rank"/g)||[]).length,10)
 assert.match(related(dialogGame),/Похожие игры/)
 assert.doesNotMatch(related(dialogGame),/Игры серии/)
 assert.match(related(byId.get('2050650')),/Игры серии/)
 assert.doesNotMatch(related({id:'uabcdefghijk'}),/<details>/)
 board.readonly=true
 assert.match(rating(),/Оценка автора.+>10</)
 assert.doesNotMatch(rating(),/button/)
 assert.equal(related(dialogGame),'')
 `)
})
test('Карточка показывает только включённые статусы и одну выбранную полку',()=>{
 editorTest(`
 board=emptyBoard('ranks')
 dialogGame=byId.get('620')
 board.items=[{id:dialogGame.id,rank:'S'}]
 assert.doesNotMatch(rating(),/statusChoices/)
 const regular=rating().split('class="rate"')[1].split('</div>')[0]
 assert.match(rating(),/id="finished" checked/)
 toggleShelf(board,'playing',true)
 assert.ok(rating().includes(regular))
 assert.doesNotMatch(rating(),/Дропнул/)
 drawBoard=()=>{}
 move(dialogGame.id,'playing')
 assert.doesNotMatch(rating(),/id="finished"/)
 assert.equal((rating().match(/aria-pressed="true"/g)||[]).length,1)
 assert.match(rating(),/data-rank="playing" aria-pressed="true"/)
 assert.match(card(board.items[0]),/Полка Прохожу/)
 assert.match(shelfSwitches(board),/value="playing" checked/)
 board.readonly=true
 assert.match(rating(),/Статус у автора.+Прохожу/)
 assert.doesNotMatch(rating(),/button/)
 `)
})
test('Настройки и библиотека предлагают перенос тир-листа без технических терминов',()=>{
 editorTest(`
 board=emptyBoard('points')
 board.title='<Мой тир-лист>'
 persist(board)
 let dialog
 popup=(kind,title,html)=>{dialog=html}
 for(const open of [manage,showLists]){
   open()
   assert.match(dialog,/Экспортировать тир-лист/)
   assert.match(dialog,/Импортировать тир-лист/)
   assert.equal((dialog.match(/id="importFile"/g)||[]).length,1)
   assert.match(dialog,/&lt;Мой тир-лист&gt;/)
   assert.doesNotMatch(dialog,/JSON|<Мой тир-лист>/)
 }
 assert.doesNotMatch(backupButton(),/JSON/)
 `)
})
test('Меню на главной скачивает нужный список и удаляет только подтверждённую версию',()=>{
 editorTest(`
 const first=emptyBoard('points'),second=emptyBoard('ranks')
 first.title='<Игра> "1"'
 persist(first);persist(second)
 let dialog,backup
 popup=(kind,title,html)=>{modalState=kind;dialog=html}
 downloadBackup=b=>{backup=b}
 showLists()
 assert.match(dialog,/&lt;Игра&gt; &quot;1&quot;/)
 assert.match(dialog,/data-action="backupSaved"/)
 act({dataset:{action:'backupSaved',id:first.id}})
 assert.equal(backup.id,first.id)
 confirmDelete(first.id)
 assert.equal(modalState,'delete')
 first.title='Правки после подтверждения'
 persist(first)
 erase(first.id)
 assert.equal(modalState,'changed')
 assert.equal(savedBoards().length,2)
 showLists()
 confirmDelete(first.id)
 erase(first.id)
 assert.equal(modalState,'lists')
 assert.equal(savedBoards().length,1)
 assert.equal(loadBoard(first.id),null)
 assert.equal(loadBoard(second.id).id,second.id)
 `)
})


const source=file('public/app.js','utf8')
function component(from,to){
 return source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)+from.length))
}
test('Главная не загружает каталог, одновременные действия ожидают одну инициализацию',async()=>{
 const document=new EventTarget(),loaded=[]
 document.createElement=()=>({})
 document.head={append(script){loaded.push(script.src);script.onload()}}
 let calls=0
 const ensure=runInNewContext(component('let steam,catalogReady','let chartTimer')+';ensureCatalog',{
   document,initCatalog:()=>calls++,steamFeed:()=>({})
 })
 document.dispatchEvent(new Event('DOMContentLoaded'))
 await Promise.resolve()
 assert.deepEqual(loaded,[])
 const first=ensure()
 assert.equal(ensure(),first)
 assert.equal(await first,true)
 assert.equal(await ensure(),true)
 assert.deepEqual(loaded,['catalog.js','steam.js','links.js','awards.js'])
 assert.equal(calls,1)
})
test('Продолжить работает без каталога и пропускает испорченные записи',()=>{
 const localStorage=memoryStorage()
 const [latest,a,b]=runInNewContext(file('public/api.js','utf8')+
   "\n[latestBoard,emptyBoard('points'),emptyBoard('ranks')]",{localStorage,crypto,btoa})
 a.modified=1;b.modified=2
 localStorage.setItem('ts:board:'+a.id,JSON.stringify(a))
 localStorage.setItem('ts:board:'+b.id,JSON.stringify(b))
 localStorage.setItem('ts:board:badbadbadbad12','{')
 assert.equal(latest().id,b.id)
 localStorage.setItem('ts:board:'+b.id,JSON.stringify({...b,title:[]}))
 assert.equal(latest().id,a.id)
})
test('Порядок меняется только внутри текущего ряда',()=>{
 const reorder=runInNewContext(component('function shelfPosition','function reorder(delta)')+';reorderIndex')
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
test('Листание учитывает границы полки и сохраняет порядок, в том числе по ссылке друга',()=>{
 editorTest(`
 modalState='game'
 const seen=[]
 details=(game,direction)=>{dialogGame=game;seen.push([game.id,direction])}
 const [a,b,c,other]=catalog
 for(const rank of ['S','10','playing','dropped',null]){
   board=emptyBoard(rank==='S'?'ranks':'points')
   board.statuses=['playing','dropped']
   board.readonly=rank!==null
   board.items=[{id:a.id,rank},{id:other.id,rank:rank==='S'?'B':'1'},{id:b.id,rank},{id:c.id,rank}]
   const before=JSON.stringify(board.items)
   dialogGame=a
   seen.length=0
   for(const step of [-1,1,1,1,-1])browseGame(step)
   assert.deepEqual(seen,[[b.id,1],[c.id,1],[b.id,-1]])
   assert.equal(JSON.stringify(board.items),before)
   dialogGame=other
   browseGame(-1);browseGame(1)
   assert.equal(seen.length,3)
 }
 `)
})
test('Стрелки и счётчик следуют за текущей игрой при перестановке и смене оценки',()=>{
 editorTest(`
 const prev={},next={},counter={},name={}
 const nav={querySelector:s=>({
   '[data-action=prevGame]':prev,'[data-action=nextGame]':next,
   '.gamePosition span':counter,'.gamePosition .sr':name
 })[s]}
 modal.querySelector=()=>nav
 dialogGame=catalog[0]
 const items=catalog.slice(0,3).map(g=>({id:g.id,rank:'8'}))
 const state=()=>{
   updateGameNav(shelfPosition(items,dialogGame.id))
   return [nav.hidden,prev.disabled,next.disabled,counter.textContent]
 }
 assert.deepEqual(state(),[false,true,false,'1 из 3'])
 assert.ok(name.textContent.includes(dialogGame.name))
 reorderIndex(items,dialogGame.id,1)
 assert.deepEqual(state(),[false,false,false,'2 из 3'])
 reorderIndex(items,dialogGame.id,1)
 assert.deepEqual(state(),[false,false,true,'3 из 3'])
 items[2].rank='9'
 assert.deepEqual(state(),[true,true,true,'1 из 1'])
 items[0].rank='9'
 assert.deepEqual(state(),[false,false,true,'2 из 2'])
 `)
})
test('Ползунок учитывает высоту карточки и исчезает после перехода к короткой игре',()=>{
 editorTest(`
 let measure,scroll,rail,content=900
 globalThis.ResizeObserver=class{constructor(fn){measure=fn}observe(){}}
 document.createElement=()=>({
   style:{},clientHeight:300,setAttribute(){},addEventListener(){},append(child){this.child=child}
 })
 const body={
   classList:{add(){}},clientHeight:600,scrollTop:0,
   get scrollHeight(){return rail.hidden?content:Math.max(content,780)},
   querySelector(){return {append(el){rail=el}}},
   addEventListener(event,fn){if(event==='scroll')scroll=fn}
 }
 watchGameScroll(body)
 measure()
 assert.equal(rail.hidden,false)
 body.scrollTop=300
 scroll()
 const travel=rail.clientHeight-parseFloat(rail.child.style.height)
 assert.ok(travel>0)
 assert.equal(rail.child.style.transform,'translateY('+travel+'px)')
 body.scrollTop=0
 content=body.clientHeight
 measure()
 assert.equal(rail.hidden,true)
 content+=1
 measure()
 assert.equal(rail.hidden,false)
 assert.equal(rail.child.style.transform,'translateY(0px)')
 `)
})
test('Свайп листает в обе стороны и игнорирует короткие и вертикальные движения',()=>{
 editorTest(`
 assert.equal(swipeStep(-90,10),1)
 assert.equal(swipeStep(65,-19),-1)
 assert.equal(swipeStep(20,0),0)
 assert.equal(swipeStep(20,0,8),-1)
 assert.equal(swipeStep(4,0,8),0)
 assert.equal(swipeStep(12,30,8),0)
 assert.equal(swipeStep(-62,58),0)
 assert.equal(swipeStep(48,-170),0)
 `)
})
test('При перестановке внутри полки перемещается только выбранная карточка',()=>{
 editorTest(`
 board=emptyBoard('points')
 board.items=catalog.slice(0,53).map(g=>({id:g.id,rank:'10'}))
 const first=board.items[0].id
 const calls=[]
 const lane={insertBefore:(el,anchor)=>calls.push([el.id,anchor?.id])}
 editor.querySelector=s=>({id:s.match(/"([^"]+)"/)[1],parentElement:lane})
 drawBoard=()=>assert.fail('unexpected redraw')
 move(first,'10')
 assert.deepEqual(calls,[[first,undefined]])
 assert.equal(loadBoard(board.id).items.at(-1).id,first)
 const anchor=board.items[3].id
 move(first,'10',anchor)
 assert.deepEqual(calls[1],[first,anchor])
 assert.equal(loadBoard(board.id).items[3].id,first)
 `)
})
test('Игры одного названия различимы по году, статус зависит от полки',()=>{
 const labels=[]
 const rows=['2005','2023'].map(year=>({
   dataset:{id:year},classList:{toggle(){}},
   setAttribute(k,v){if(k==='aria-label')labels.push(v)},
   querySelector(k){return {textContent:k==='b'?'Resident Evil 4':year}}
 }))
 const run=runInNewContext(component('const statusMeta','const paths=')+component('function updateRows','function result(')+';updateRows',{
   $$:()=>rows,catalogId:i=>i.id,board:{items:[{id:'2005',rank:'S'}]},icon:()=>'',esc:s=>s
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
test('Полоска и закрытие уведомления используют общий таймер с паузой',()=>{
 const document=new EventTarget(),box=new EventTarget(),states=new Set()
 let clock
 box.classList={add:s=>states.add(s),remove:s=>states.delete(s)}
 box.matches=selector=>states.has(selector)
 box.querySelector=()=>({animate(frames,options){
   clock={...options,playState:'running',pause(){this.playState='paused'},
     play(){this.playState='running'},cancel(){this.playState='idle'}}
   return clock
 }})
 const show=runInNewContext(component('const toastBox=','function reveal(target)')+';toast',{
   $:()=>box,document,matchMedia:()=>({matches:true}),reduced:{matches:false},esc:String,clearTimeout
 })
 show('Удалено','<button>Вернуть</button>')
 assert.equal(clock.duration,5000)
 assert.match(box.innerHTML,/toastTrack/)
 for(const [selector,enter,leave] of [[':hover','pointerenter','pointerleave'],[':focus-within','focusin','focusout']]){
   states.add(selector)
   box.dispatchEvent(new Event(enter))
   assert.equal(clock.playState,'paused')
   states.delete(selector)
   box.dispatchEvent(new Event(leave))
   assert.equal(clock.playState,'running')
 }
 document.hidden=true
 document.dispatchEvent(new Event('visibilitychange'))
 assert.equal(clock.playState,'paused')
 document.hidden=false
 document.dispatchEvent(new Event('visibilitychange'))
 assert.equal(clock.playState,'running')
 const old=clock
 show('Другая игра','<button>Вернуть</button>')
 assert.equal(old.playState,'idle')
 assert.equal(old.onfinish,null)
 assert.ok(states.has('visible'))
 clock.onfinish()
 assert.equal(box.inert,true)
 assert.ok(!states.has('visible'))
})
test('Отмена удаления возвращает игру, позицию и отметку о прохождении только в исходный список',()=>{
 editorTest(`
 board=emptyBoard('points')
 board.items=[{id:'620',rank:'9'},{id:'uabcdefghijk',name:'Ручная',rank:'9',unfinished:true},{id:'1091500',rank:'9'}]
 const original=JSON.stringify(board.items)
 dialogGame=entry(board.items[1])
 drawBoard=closeModal=toast=reveal=showSync=()=>{}
 removeGame()
 assert.equal(loadBoard(board.id).items.length,2)
 undoRemoval()
 undoRemoval()
 assert.equal(JSON.stringify(board.items),original)
 assert.equal(loadBoard(board.id).items[1].unfinished,true)
 removeGame()
 route()
 board=emptyBoard('ranks')
 undoRemoval()
 assert.equal(board.items.length,0)
 `)
})
test('Закрытие подписей до окончания таймера сохраняет правки и пустые значения',()=>{
 editorTest(`
 board=emptyBoard('points')
 board.showCaptions=true
 modalState='captions'
 initialCaptions=defaultCaptions
 const fields=ranks(board).map(id=>({dataset:{level:id},value:defaultCaptions[id]}))
 document.querySelectorAll=()=>fields
 drawBoard=showSync=()=>{}
 const history={state:null}
 fields[0].value=' Моя   игра '
 fields[1].value=''
 queueCaptions()
 finishCaptionEdit()
 const loaded=loadBoard(board.id)
 assert.equal(rankCaption(loaded,'10'),'Моя игра')
 assert.equal(rankCaption(loaded,'9'),'')
 assert.equal(captionTimer,null)
 `)
})
test('Окно поиска учитывает клавиатуру, смещение и масштаб видимой области',()=>{
 editorTest(`
 const keyboard={y:470,height:374}
 assert.deepEqual(searchBounds(844),{height:844,inset:0})
 assert.deepEqual(searchBounds(844,{height:470,offsetTop:0,scale:1}),{height:470,inset:374})
 assert.deepEqual(searchBounds(470,{height:470,offsetTop:0},keyboard),{height:470,inset:0})
 assert.deepEqual(searchBounds(844,{height:844,offsetTop:0},keyboard),{height:470,inset:374})
 assert.deepEqual(searchBounds(844,{height:415.6,offsetTop:54.2,scale:1.04},keyboard),{height:414,inset:375})
 assert.deepEqual(searchBounds(844,{height:470,offsetTop:0},{y:0,height:0}),{height:470,inset:374})
 `)
})
test('При открытии клавиатуры поле остаётся в видимой области, а при закрытии формы отступы сбрасываются',()=>{
 editorTest(`
 const css=new Map(),events=new Map(),scrolled=[]
 const navigator={}
 modal.open=true
 modal.style={setProperty:(k,v)=>css.set(k,v),removeProperty:k=>css.delete(k)}
 modal.querySelector=()=>({scrollIntoView:options=>scrolled.push(options.block)})
 document.documentElement.clientHeight=852
 const viewport=window.visualViewport={
   height:382,offsetTop:54,scale:1,
   addEventListener:(type,fn)=>events.set(type,fn),
   removeEventListener:(type,fn)=>{if(events.get(type)===fn)events.delete(type)}
 }
 watchViewport(fitForm,true)
 assert.equal(css.get('--offset'),'54px')
 assert.equal(css.get('--keyboard'),'416px')
 assert.deepEqual(scrolled,['nearest'])
 viewport.offsetTop=72
 events.get('scroll')()
 assert.equal(css.get('--keyboard'),'398px')
 viewport.scale=1.5
 events.get('resize')()
 assert.equal(css.size,0)
 viewport.scale=1
 events.get('resize')()
 watchViewport(fitForm,false)
 assert.equal(events.size,0)
 assert.equal(css.size,0)
 `)
})
test('Клавиатура, импорт и добавление игр',()=>{
 const html=file('public/index.html','utf8')
 assert.match(html,/data-action="skip"/)
 assert.match(html,/src="app\.js" defer/)
 assert.doesNotMatch(html,/src="(?:steam|catalog|links)\.js"/)
 assert.match(source,/aria-keyshortcuts="\/"/)
 assert.match(source,/label for="gameSearch"/)
 assert.match(source,/label for="gameName"/)
 assert.match(source,/role="alert" id="importError"/)
 assert.match(source,/aria-describedby="gameError"/)
 assert.match(source,/aria-pressed=/)
 assert.match(source,/aria-label="Скачать PNG"/)
})
test('Заставка сокращается при повторном входе и пропускается для прямых ссылок и уменьшенного движения',()=>{
 const html=file('public/index.html','utf8')
 const script=html.match(/<script id="playIntro">([\s\S]*?)<\/script>/)[1]
 const localStorage=memoryStorage()
 function openPage(hash='',reduce=false){
   const window=new EventTarget(),mark=new EventTarget(),body={dataset:{}}
   mark.remove=()=>{mark.removed=true}
   const timers=new Map()
   const document=Object.assign(new EventTarget(),{body,getElementById:()=>mark,querySelectorAll:()=>[],
     fonts:{load:()=>Promise.resolve([])}})
   runInNewContext(script,{window,document,localStorage,location:{hash},matchMedia:()=>({matches:reduce}),
     getComputedStyle:()=>({animationDuration:'1.45s'}),
     setTimeout(fn,ms){timers.set(ms,fn);return ms},clearTimeout:ms=>timers.delete(ms)})
   return {window,mark,body,timers,document}
 }
 assert.ok(openPage('#/s1.example').mark.removed)
 assert.ok(openPage('',true).mark.removed)
 const first=openPage()
 assert.equal(first.body.dataset.intro,'full')
 const press=new Event('pointerdown',{cancelable:true})
 first.window.dispatchEvent(press)
 assert.ok(first.mark.removed)
 assert.equal(first.body.dataset.intro,undefined)
 assert.equal(press.defaultPrevented,false)
 const again=openPage()
 assert.equal(again.body.dataset.intro,'quick')
 again.mark.dispatchEvent(Object.assign(new Event('animationend'),{animationName:'launchFade'}))
 assert.ok(again.mark.removed)
 assert.equal(again.body.dataset.intro,undefined)
 assert.equal(again.timers.size,0)
 const slow=openPage()
 slow.timers.get(870)()
 assert.equal(slow.body.dataset.hold,'')
 slow.timers.get(550)()
 assert.equal(slow.body.dataset.hold,undefined)
 assert.equal(slow.timers.size,0)
})
test('Создание сразу открывает выбор шкалы, инструкция вызывается отдельно',()=>{
 editorTest(`
 let shown
 popup=(kind,title,html)=>{shown={kind,html}}
 selected='ranks'
 act({dataset:{action:'start'}})
 assert.equal(shown.kind,'choose')
 assert.equal(selected,'')
 assert.match(shown.html,/data-id="points"/)
 assert.match(shown.html,/data-id="ranks"/)
 assert.match(shown.html,/data-action="create" disabled/)
 assert.equal((shown.html.match(/role="switch"/g)||[]).length,2)
 assert.doesNotMatch(shown.html,/ checked/)
 assert.doesNotMatch(shown.html,/steps|Далее|Назад/)
 act({dataset:{action:'tutorial'}})
 assert.match(shown.html,/class="steps"/)
 assert.match(shown.html,/data-action="start"/)
 act({dataset:{action:'help'}})
 assert.match(shown.html,/class="steps"/)
 assert.doesNotMatch(shown.html,/data-action="start"/)
 `)
})
test('Перенос между полками учитывает точку отпускания, начало и конец ряда',()=>{
 const motion=file('public/motion.js','utf8')
 const card={offsetLeft:50,offsetWidth:70,offsetTop:10,offsetHeight:110}
 const zone={querySelector:()=>null,querySelectorAll:()=>[card],scrollTop:0,scrollLeft:0,getBoundingClientRect:()=>({top:0,left:0})}
 const target=runInNewContext(motion.slice(motion.indexOf('function dropIndex('),motion.indexOf('function clearPreview('))+';targetAt',{
   document:{elementFromPoint:(x,y)=>y<0?null:{closest:()=>zone}}
 })
 const land=(x,y)=>target({x,y,card:{}})
 assert.equal(land(57,30).before,card)
 assert.equal(land(105,30).before,undefined)
 assert.equal(land(57,-1).zone,undefined)
 zone.querySelectorAll=()=>[]
 assert.equal(land(57,30).index,0)
})
test('Позиция в ряду с переносом строк совпадает с итогом после сохранения',()=>{
 editorTest(`
 const lane={querySelector:()=>null,scrollTop:10,scrollLeft:0,getBoundingClientRect:()=>({top:30,left:20})}
 const cards=catalog.slice(0,7).map((g,i)=>({parentElement:lane,dataset:{id:g.id},
   offsetTop:Math.floor(i/3)*130,offsetLeft:i%3*90,offsetWidth:80,offsetHeight:120}))
 lane.querySelectorAll=()=>cards
 document.elementFromPoint=()=>({closest:()=>lane})
 drawBoard=()=>{}
 for(let from=0;from<cards.length;from++){
   for(let index=0;index<cards.length;index++){
     board=emptyBoard('ranks')
     board.items=cards.map(n=>({id:n.dataset.id,rank:'A'}))
     const dest=cards[index]
     const drop=targetAt({card:cards[from],x:dest.offsetLeft+60,y:dest.offsetTop+80})
     assert.equal(drop.index,index)
     const id=cards[from].dataset.id
     move(id,'A',drop.before?.dataset.id)
     const expected=cards.map(c=>c.dataset.id)
     expected.splice(from,1)
     expected.splice(index,0,id)
     assert.deepEqual(loadBoard(board.id).items.map(g=>g.id),expected)
   }
 }
 `)
})
test('Хеши CSP совпадают со встроенными скриптами, внешние источники ограничены',()=>{
 const html=file('public/index.html','utf8')
 assert.equal(securePage(html),html,'После правки inline-скриптов запусти node scripts/csp.mjs')
 const policy=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1]
 const scripts=policy.match(/script-src ([^;]+)/)[1]
 assert.match(scripts,/^'self'( 'sha256-[a-zA-Z0-9+/]+='){4}$/)
 assert.match(policy,/default-src 'none'/)
 assert.match(policy,/connect-src 'self' https:\/\/displaycatalog\.mp\.microsoft\.com https:\/\/store\.playstation\.com$/)
 assert.doesNotMatch(policy,/unsafe-eval|\*/)
 const yaml=file('render.yaml','utf8')
 assert.match(yaml,/frame-ancestors 'none'/)
 assert.match(yaml,/name: Permissions-Policy/)
})
test('Render публикует только статические файлы без окружения',()=>{
 const yaml=file('render.yaml','utf8')
 assert.match(yaml,/runtime: static/)
 assert.ok(yaml.includes('source: /charts/story-week'))
 assert.ok(yaml.includes('destination: https://api.steampowered.com/IStoreTopSellersService/GetWeeklyTopSellers/v1/'))
 assert.doesNotMatch(source,/catalog\.slice\(0,4\)/)
 assert.match(yaml,/staticPublishPath: \.\/public/)
 assert.doesNotMatch(yaml,/databases:|envVars:|startCommand:|DATABASE_URL/)
 const html=file('public/index.html','utf8')
 for(const match of html.matchAll(/(?:src|href)="([\w./-]+)"/g)){
  assert.ok(file('public/'+match[1]).length>0)
 }
 for(const source of ['api','app','motion','export']){
  assert.doesNotMatch(file('public/'+source+'.js','utf8'),/fetch\(['"]\/?api\/|\/api\/boards|DATABASE_URL/)
 }
})

test('Пример из README открывается и передаёт по ссылке только игры с оценкой',async()=>{
 const c=client(),b=c.parseBackup(file('docs/example.json','utf8'))
 assert.equal(b.items.length,29)
 assert.equal(b.items.filter(i=>i.rank===null).length,5)
 assert.ok(c.persist(b))
 const snapshot=await c.readLink((await c.boardLink(b)).split('#/')[1])
 assert.equal(snapshot.items.length,24)
 assert.equal(snapshot.readonly,true)
 assert.equal(c.loadBoard(b.id).items.length,29)
})
test('Жанр, описание и платформы есть у каждой встроенной игры',()=>{
 const c=client()
 for(const g of c.allGames){
   assert.ok(g.genre?.trim()&&g.description?.trim()&&c.platforms(g),g.name)
   if(g.score)assert.ok(Number.isInteger(g.score)&&g.score>=1&&g.score<=100)
   if(g.userScore)assert.ok(!g.score&&g.userScore>0&&g.userScore<=10)
 }
 const titles=[
  ['541570','Ужасы',['Sally Face','Sully Face','Салли Фейс','Sally Face - Episode One']],
  ['1971870','Файтинг',['Mortal Kombat 1','МК 1','мортал комбат 1']],
  ['1282150','Платформер',['SpongeBob SquarePants: The Cosmic Shake','Губка Боб The Cosmic Shake']]
 ]
 for(const [id,genre,names] of titles){
   for(const name of names)assert.equal(c.localSearch(name)[0].id,id,name)
   const game=c.byId.get(id)
   assert.equal(game.genre,genre)
   assert.equal(c.platforms(game),'Steam · PlayStation · Xbox · Nintendo')
   for(const code of game.msIds){
     const ms={id:'x'+code,name:game.name,platforms:'x',genre:'Приключения'}
     assert.equal(c.catalogId(ms),id)
     assert.equal(c.entry(ms).genre,genre)
     assert.equal(c.mergeStoreResults([game],[ms]).length,0)
   }
 }
})
test('Миграция учитывает и название, и ID. Отдельные релизы не теряются',()=>{
 const c=client(),b=c.emptyBoard('points')
 b.items=[{id:'530320',name:'Sally Face',rank:null},{id:'1430590',name:'SpongeBob SquarePants: The Cosmic Shake',rank:null}]
 assert.equal(c.cleanBoard(b).items.map(i=>i.id).join(','),'541570,1282150')
 assert.throws(()=>c.cleanBoard({...b,items:[b.items[0],b.items[0]]}))
 b.items[0].name='Wandersong'
 b.items[1].name='Другая игра'
 assert.equal(c.cleanBoard(b).items.map(i=>i.id).join(','),'530320,1430590')
 b.items[0].name='Sally Face'
 b.items.push({id:'541570',rank:null})
 assert.equal(c.cleanBoard(b).items.length,3)
})
test('Metascore и оценка игроков подписаны раздельно, видна платформа',()=>{
 editorTest(`
  assert.match(scoreLink(byId.get('1971870')),/>82<.*Metascore · ПК/)
  assert.match(scoreLink(byId.get('1282150')),/>71<.*Metascore · ПК/)
  assert.match(scoreLink(byId.get('631510')),/>60<.*Metascore · PS4/)
  const users=scoreLink(byId.get('541570'))
  assert.match(users,/8,0.*Игроки Metacritic · ПК/)
  assert.doesNotMatch(users,/Metascore/)
  assert.doesNotMatch(description(byId.get('1971870'),'MK'),/<select/)
 `)
})
const gameFixture={id:99999991,name:'Fixture',item_type:0,type:0,success:1,visible:true,tagids:[19,1743,3859],
 basic_info:{short_description:'Краткое описание'},assets:{library_capsule:'a'.repeat(40)+'/library_capsule.jpg'},
 release:{steam_release_date:1672531200}}
test('Повреждённые записи магазинов не мешают добавить и сохранить остальные игры',async()=>{
 const code='ABCDEFGHIJKL'
 const c=client(true,{fetch:async url=>{
   if(url.includes('autosuggest'))return Response.json({Results:[null,{Products:[null,{ProductId:code,Type:'Game'}]}]})
   if(url.includes('displaycatalog'))return Response.json({Products:[null,{ProductId:code,ProductType:'Game',
     LocalizedProperties:[null,{ProductTitle:'Игра',Images:[{ImagePurpose:'Poster',Uri:123}]}],MarketProperties:[{OriginalReleaseDate:'unknown'}]}]})
   if(url.includes('catalog/steam'))return Response.json({response:{store_items:[null,{...gameFixture,name:{}},
     {...gameFixture,name:'  '},{...gameFixture,tagids:null,basic_info:{short_description:42}}]}})
   throw Error('offline')
 }})
 const games=await c.discover('Fixture',new AbortController().signal,true)
 assert.equal(games.length,2)
 const b=c.emptyBoard('points')
 b.items=games.map(g=>c.savedItem(g,'9'))
 assert.ok(c.persist(b))
 assert.equal(c.loadBoard(b.id).items.length,2)
})
test('Новые релизы Steam работают без Microsoft, жанр и данные переживают экспорт и перезапуск',async()=>{
 const c=client(true,{fetch:async(url,params)=>{
  if(url.startsWith('https://'))throw Error('offline')
  assert.ok(url.startsWith('catalog/steam/search?'))
  assert.equal(params.credentials,'omit')
  const query=JSON.parse(decodeURIComponent(url.split('=')[1]))
  assert.equal(query.search_term,'Fixture')
  assert.equal(query.context.language,'russian')
  return Response.json({response:{store_items:[gameFixture,{...gameFixture,type:4}]}})
 }})
 const games=await c.discover('Fixture',new AbortController().signal,true)
 assert.equal(games.length,1)
 const g=games[0]
 assert.equal(g.genre,'Файтинг')
 assert.equal(c.steamGenre([1742,1721,492,1667]),'Ужасы')
 assert.equal(c.steamGenre([5395,5350,1625,19]),'Платформер')
 assert.equal(c.steamGenre([]),'')
 const ms={id:'xABCDEFGHIJKL',platforms:'x',name:g.name,year:g.year}
 assert.equal(c.mergeStoreResults([],games.concat(ms)).length,1)
 const b=c.emptyBoard('points')
 b.items=[c.savedItem(g,'2')]
 assert.ok(c.persist(b))
 for(const copy of [c.loadBoard(b.id),c.parseBackup(c.backupJSON(b))]){
   const [card]=copy.items
   assert.equal(c.platforms(card),'Steam · Xbox')
   assert.equal(card.description,gameFixture.basic_info.short_description)
   assert.equal(card.date,'01.01.2023')
   assert.equal(card.genre,'Файтинг')
   assert.ok(c.coverURL(card).endsWith(g.capsule))
 }
 b.items[0].capsule='../../other.png'
 b.items[0].hero='https://invalid.test/'
 b.items[0].score=100
 const [safe]=c.cleanBoard(b).items
 assert.equal(safe.capsule,undefined)
 assert.equal(safe.hero,undefined)
 assert.equal(safe.score,undefined)
})
test('Игры PlayStation находятся локально по русским названиям и номерам частей',()=>{
 const c=client(),wolvie=c.byId.get('wmarvelswolverine')
 for(const q of ['Росомаха','Марвел Росомаха','Росомаха в Ульверине','Вульверин','Ульверин','Marvel’s Wolverine',"Marvel's Wolverine",'Wolverine','Wolverine PS5']){
   assert.equal(c.localSearch(q)[0]?.id,wolvie.id,q)
 }
 assert.equal(wolvie.year,'2026')
 assert.equal(c.platforms(wolvie),'PlayStation')
 assert.equal(wolvie.scorePlatform,'PS5')
 assert.ok(wolvie.score>0&&wolvie.description)
 for(const url of [c.coverURL(wolvie),c.bannerURL(wolvie)])assert.equal(file('public/'+url).subarray(8,12).toString(),'WEBP')
 for(const [q,id] of [['Росомаха 2009','wxmenoriginswolverine'],['Wolverine 2003','wx2wolverinesrevenge'],
   ['Дес Стрендинг 2','3280350'],['Ghost of Yotei','wghostofyotei'],['Анчартед 4','wuncharted4athiefsend'],
   ['God of War 2','wgodofwarii'],['The Last of Us','wthelastofus'],['Сарос','wsaros']]){
   assert.equal(c.localSearch(q)[0]?.id,id,q)
   assert.ok(c.byId.get(id).platforms.includes('p'))
 }
 for(const [code,id] of c.psProducts){
   assert.match(code,/^[A-Z0-9]{9}$/)
   assert.ok(c.byId.get(id)?.platforms.includes('p'),id)
 }
})
const psFixture={id:'UP9000-CUSA03694_00-GRAVITYRUSH20000',name:'Gravity Rush™ 2',bucket:'games',
 gameContentTypesList:[{key:'FULL_GAME'}],metadata:{genre:{values:['ACTION','ADVENTURE']}},
 release_date:'2017-01-20T00:00:00Z'}
test('PlayStation Store работает отдельно, исключает дополнения и сохраняет игру в резервной копии и ссылке',async()=>{
 const c=client(true,{fetch:async(url,params)=>{
  if(!url.startsWith('https://store.playstation.com/'))throw Error('offline')
  assert.equal(params.credentials,'omit')
  if(url.includes('/container/'))return Response.json({long_desc:'<b>To play this game on PS5, ...</b><br>Kat &amp; Raven'})
  assert.match(url,/\/search\/US\/en\/999\/Gravity%20Rush%202\?/)
  return Response.json({links:[psFixture,...['AVATAR','SOUNDTRACK','DEMO','ADD_ON'].map(key=>({...psFixture,gameContentTypesList:[{key}]})),
    {...psFixture,name:'Gravity Rush 2 Upgrade'},{...psFixture,name:'Another Rush 2'},
    {...psFixture,name:'Gravity Rush 2 Digital Comic Book'},{...psFixture,id:'../example'},{...psFixture,bucket:'video'},null]})
 }})
 const games=await c.discover('Gravity Rush 2',new AbortController().signal,true)
 assert.equal(games.length,1)
 const [game]=games
 assert.equal(game.name,'Gravity Rush 2')
 assert.equal(game.date,'20.01.2017')
 assert.equal(game.genre,'Экшен')
 assert.equal(await c.playStationDescription(game.id),'Kat & Raven')
 const b=c.emptyBoard('points')
 b.items=[{...c.savedItem(game,'8'),art:'https://invalid.example/',platforms:'x'}]
 assert.ok(c.persist(b))
 const shared=await c.readLink((await c.boardLink(b)).split('#/')[1])
 assert.ok(shared.readonly)
 for(const copy of [c.loadBoard(b.id),c.parseBackup(c.backupJSON(b)),shared]){
   const card=c.entry(copy.items[0])
   assert.equal(card.id,'p'+psFixture.id)
   assert.equal(card.rank,'8')
   assert.equal(card.genre,'Экшен')
   assert.equal(c.platforms(card),'PlayStation')
   assert.equal(card.art,undefined)
   assert.match(c.coverURL(card),/^https:\/\/store\.playstation\.com\/.*\/UP9000-CUSA03694_00-GRAVITYRUSH20000\/image\?/)
 }
 b.items[0].id+='/../'
 assert.throws(()=>c.cleanBoard(b))
})
test('Дисковые игры PlayStation доступны без выдуманной даты и без повторов цифровых выпусков',async()=>{
 const games=[{...psFixture,id:'UP9000-BCUS98137_00-MOTORSTORM000000',name:'MotorStorm™',release_date:null,
   gameContentTypesList:[{key:'DISC ONLY'}]},
   {...psFixture,id:'UP9000-NPUA80960_00-THELASTOFUSDIG01',name:'The Last Of Us™',release_date:'2015-01-01'}]
 const c=client(true,{fetch:async()=>Response.json({links:games})})
 const [disc]=await c.searchPlayStation('MotorStorm')
 assert.equal(disc.name,'MotorStorm')
 assert.equal(disc.year,'')
 assert.ok(c.coverURL(disc).includes('BCUS98137'))
 const [original]=c.mergeStoreResults([],await c.searchPlayStation('The Last of Us'))
 assert.equal(original.id,'wthelastofus')
 assert.equal(original.year,'2013')
})
test('Поиск Sony на русском объединяет локализованную карточку с оригиналом по коду игры',async()=>{
 const c=client(true,{fetch:async url=>{
   assert.ok(decodeURIComponent(url).includes('/UA/ru/999/Росомаха?'))
   return Response.json({links:[{...psFixture,name:'Marvel: Росомаха',id:'UP9000-PPSA03671_00-MARVELSWOLVERINE'}]})
 }})
 const matches=await c.searchPlayStation('Росомаха')
 assert.equal(matches.length,1)
 assert.equal(c.mergeStoreResults(c.localSearch('Росомаха'),matches).length,0)
 assert.equal(c.mergeStoreResults([],matches)[0]?.id,'wmarvelswolverine')
 assert.equal(c.entry(matches[0]).name,'Marvel’s Wolverine')
})
test('Steam и PlayStation одной игры объединяются даже при поэтапном выводе результатов',async()=>{
 const c=client(true,{fetch:async url=>{
   if(url.startsWith('catalog/'))return Response.json({response:{store_items:[gameFixture]}})
   if(url.includes('store.playstation.com'))return Response.json({links:[{...psFixture,name:'Fixture PS4 & PS5',release_date:'2023-01-05'}]})
   throw Error('offline')
 }})
 const seen=[]
 const found=await c.discover('Fixture',new AbortController().signal,true,batch=>seen.push(...c.mergeStoreResults(seen,batch)))
 assert.equal(found.length,2)
 assert.equal(seen.length,1)
 assert.equal(c.mergeStoreResults(seen,found).length,0)
 assert.equal(seen[0].id,String(gameFixture.id))
 assert.equal(c.platforms(seen[0]),'Steam · PlayStation')
 const b=c.emptyBoard('points')
 b.items=[c.savedItem(seen[0],'10')]
 assert.equal(c.platforms(c.cleanBoard(b).items[0]),'Steam · PlayStation')
})
test('Первые ответы Sony и Microsoft видны до Steam, позднее совпадение дополняет строку Sony',async()=>{
 let release
 const waiting=new Promise(resolve=>{release=resolve})
 const c=client(true,{fetch:async url=>{
   if(url.startsWith('catalog/')){
     await waiting
     return Response.json({response:{store_items:[gameFixture]}})
   }
   if(url.includes('store.playstation.com'))return Response.json({links:[{...psFixture,name:'Fixture',release_date:'2023-01-05'}]})
   const code='ABCDEFGHIJKL'
   if(url.includes('autosuggest'))return Response.json({Results:[{Products:[{ProductId:code,Type:'Game'}]}]})
   return Response.json({Products:[{ProductId:code,ProductType:'Game',LocalizedProperties:[{ProductTitle:'Fixture II'}],Properties:{}}]})
 }})
 const seen=[]
 const pending=c.discover('Fixture',new AbortController().signal,true,batch=>seen.push(...c.mergeStoreResults(seen,batch)))
 // All immediate fixtures have finished by the next event-loop turn.
 await new Promise(resolve=>setImmediate(resolve))
 const first=seen.slice()
 release()
 await pending
 assert.equal(first.length,2)
 assert.ok(first.some(g=>g.id.startsWith('x')))
 const index=first.findIndex(g=>g.id==='p'+psFixture.id)
 assert.ok(index>=0)
 assert.equal(seen.length,2)
 assert.equal(seen[index].id,String(gameFixture.id))
 assert.equal(c.platforms(seen[index]),'Steam · PlayStation')
 const saved=c.savedItem(first[index],'8')
 assert.equal(c.catalogId(saved),seen[index].id)
 assert.equal(c.entry(saved).id,first[index].id)
})
test('После отмены запроса устаревшие ответы не отображаются',async()=>{
 const controller=new AbortController(),seen=[]
 const c=client(true,{fetch:async()=>Response.json({links:[psFixture],Results:[]})})
 const pending=c.discover('Gravity Rush 2',controller.signal,false,games=>seen.push(...games))
 controller.abort()
 await pending
 assert.equal(seen.length,0)
})
test('Steam недоступен, поиск Microsoft Store продолжает работать',async()=>{
 const c=client(true,{fetch:async url=>{
   if(url.startsWith('catalog/'))throw Error('offline')
   const code='ABCDEFGHIJKL'
   if(url.includes('autosuggest'))return Response.json({Results:[{Products:[{ProductId:code,Type:'Game'}]}]})
   return Response.json({Products:[{ProductId:code,ProductType:'Game',LocalizedProperties:[{ProductTitle:'Fixture'}],Properties:{Category:'Strategy'}}]})
 }})
 const [g]=await c.discover('Fixture',new AbortController().signal,true)
 assert.equal(g.genre,'Стратегия')
 assert.equal(g.id,'xABCDEFGHIJKL')
})
test('Дозагрузка по ID не отправляет личные поля. Оценка берётся только у нужной игры',async()=>{
 let requests=0
 const c=client(true,{fetch:async url=>{
   requests++
   if(url.startsWith('catalog/steam/items?')){
     assert.equal(JSON.stringify(JSON.parse(decodeURIComponent(url.split('=')[1])).ids),'[{"appid":99999991}]')
     assert.ok(!decodeURIComponent(url).includes('Private'))
     return Response.json({response:{store_items:[gameFixture]}})
   }
   assert.equal(url,'catalog/steam/details?appids=99999991&filters=metacritic&cc=us')
   return Response.json({'99999991':{success:true,data:{metacritic:{score:68}}},'99999990':{success:true,data:{metacritic:{score:75}}}})
 }})
 const items=[{id:'99999991',rank:'S',name:'Private'},{id:'620',rank:'B'},{id:'uabcdefghijk',rank:null,name:'Private'}]
 let count=0
 await c.restoreMetadata(items,new AbortController().signal,changed=>count+=changed.length)
 assert.equal(count,1)
 assert.equal(items[0].genre,'Файтинг')
 assert.equal(items[0].rank,'S')
 assert.equal((await c.lookupScore('99999991')).score,68)
 assert.equal((await c.lookupScore('99999991')).score,68)
 assert.equal(requests,2)
})
