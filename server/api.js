const send=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}})
const fail=(msg,status)=>send({message:msg},status)
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('')
const safeID=x=>typeof x==='string' && /^(?:[0-9]{1,10}|x[A-Z0-9]{12}|w[a-z0-9]{1,90})$/.test(x)
function clean(board) {
  if(!board || !['ranks','points'].includes(board.mode)||typeof board.title!=='string'||!Array.isArray(board.items)||board.items.length>1000)return null
  const allowed=board.mode==='ranks'?['S','A','B','C','D','F']:['10','9','8','7','6','5','4','3','2','1']
  const items=[],seen=new Set()
  for(let i of board.items){
    if(!i||!safeID(i.id)||seen.has(i.id)||!(i.rank===null||allowed.includes(i.rank)))return null
    seen.add(i.id)
    items.push({id:i.id,rank:i.rank,name:String(i.name||'').slice(0,125),year:String(i.year||'').slice(0,4),...(i.id.startsWith('x')&&typeof i.art==='string'&&i.art.startsWith('https://store-images.s-microsoft.com/')?{art:i.art.slice(0,600),platforms:'m'}:{})})
  }
  return {mode:board.mode,title:board.title.slice(0,72),items}
}
async function boards(req,store,id){
  if(!store)return fail('Серверное хранилище недоступно',503)
  const key=req.headers.get('X-TierStack-Key')?.match(/^Bearer ([A-Za-z0-9_-]{32})$/)?.[1]
  const prev=await store.read(id)
  const owner=key && await hash(key)
  const canEdit=Boolean(prev&&owner&&prev.owner===owner)
  const unavailable=()=>fail('Список скрыт или удалён',404)
  if(req.method==='GET'){
    if(!prev||(!prev.shared&&!canEdit))return unavailable()
    const {board,updated,version,shared}=prev
    if(!canEdit)board.items=board.items.filter(i=>i.rank!==null)
    return send({board,version,shared,updated,canEdit})
  }
  if(!owner||prev&&!canEdit)return fail('Нет доступа к редактированию',403)
  const conflict=()=>fail('Список изменился на другом устройстве. Загрузи свежую версию.',409)
  if(req.method==='DELETE'){
    if(!prev)return unavailable()
    if(!await store.remove(id,prev))return conflict()
    return send({ok:true})
  }
  if(req.method!=='PUT')return fail('Метод недоступен',405)
  if(Number(req.headers.get('Content-Length'))>500000)return fail('Список слишком большой',413)
  const input=await req.json().catch(()=>null)
  const board=clean(input?.board)
  if(!board)return fail('Проверь данные списка',400)
  // A client may retry after the database committed but the HTTP response was lost.
  if(prev && input.version===prev.version-1 && (!input.share||prev.shared)
    && JSON.stringify(clean(prev.board))===JSON.stringify(board)){
    const {updated,shared,version}=prev
    return send({updated,shared,version})
  }
  if(input.version!==(prev?.version||0))return conflict()
  const version=input.version+1,shared=!!prev?.shared||input.share===true,updated=Date.now()
  const ok=await store.write(id,{owner,board,updated,shared,version},prev)
  return ok?send({updated,shared,version}):conflict()
}
async function steam(path){
  const res=await fetch('https://store.steampowered.com/api/'+path+'&cc=us',{signal:AbortSignal.timeout(6000)})
  if(!res.ok)throw Error('steam')
  return res.json()
}
export async function steamDetails(id){
  return (await steam('appdetails?appids='+id+'&l=russian'))[id]?.data
}
export async function api(req,store){
  const {pathname,searchParams}=new URL(req.url)
  try {
    const m=/^\/api\/boards\/([a-zA-Z0-9_-]{14})$/.exec(pathname)
    if(m)return await boards(req,store,m[1])
    if(req.method==='GET'&&pathname==='/api/search'){
      const q=searchParams.get('q')?.trim().slice(0,100)
      if(!q||q.length<2)return send([])
      const data=await steam('storesearch/?term='+encodeURIComponent(q)+'&l='+(/[а-яё]/i.test(q)?'russian':'english'))
      return send(data.items.filter(g=>g.type==='app'&&g.id).slice(0,15).map(g=>({id:String(g.id),name:g.name,platforms:'s',score:Number(g.metascore)||undefined})))
    }
    if(req.method==='GET'&&pathname==='/api/microsoft'){
      const q=searchParams.get('q')?.trim().slice(0,100)
      if(!q||q.length<2)return send([])
      return send(await msSearch(q))
    }
    const xid=/^\/api\/game\/x([A-Z0-9]{12})$/.exec(pathname)?.[1]
    if(xid)return send((await msGames([xid]))[0]||{})
    const gid=/^\/api\/game\/(\d{1,10})$/.exec(pathname)?.[1]
    if(gid){
      const game=await steamDetails(gid)
      if(!game)return fail('Нет данных об игре',404)
      const date=game.release_date?.date||''
      return send({id:gid,name:game.name,year:date.match(/\d{4}/)?.[0]||'',date,genre:game.genres?.[0]?.description,description:game.short_description,score:game.metacritic?.score,platforms:'s'})
    }
    return fail('Страница не найдена',404)
  } catch(e){return fail(pathname.includes('boards')?'Сбой хранилища':'Каталог временно недоступен',503)}
}
async function msData(query){
 const r=await fetch('https://displaycatalog.mp.microsoft.com/v7.0/'+query,{signal:AbortSignal.timeout(5800)})
 if(!r.ok)throw Error('catalog')
 return r.json()
}
const productIDs=items=>items.flatMap(s=>s.Products||[]).filter(p=>p.Type==='Game'&&/^[A-Z0-9]{12}$/.test(p.ProductId))
const microsoftImages=p=>p?.Images?.find(i=>i.ImagePurpose==='Poster')||p?.Images?.find(i=>i.ImagePurpose==='BoxArt')
function msGame(d){
 const p=d.LocalizedProperties.find(i=>i.Language?.startsWith('ru'))||d.LocalizedProperties[0]
 const pic=microsoftImages(p)||microsoftImages(d.LocalizedProperties[0])
 const src=pic?.Uri?.replace(/^\/\//,'https://')
 const art=src?.startsWith('https://store-images.s-microsoft.com/')?src:undefined
 const date=d.MarketProperties?.[0]?.OriginalReleaseDate
 const year=date?.slice(0,4)
 const categories={'Action & adventure':'Приключения',Shooter:'Шутер','Role playing':'RPG','Racing & flying':'Гонки','Simulation':'Симулятор',Strategy:'Стратегия','Puzzle & trivia':'Головоломка','Sports':'Спорт'}
 const desc=(p.ShortDescription||p.ProductDescription||'').trim()
 return {id:'x'+d.ProductId,name:p.ProductTitle,year,art,platforms:d.Properties?.XboxLiveTier||d.Properties?.XboxConsoleGenCompatible?.length?'x':'m',date:date?.slice(0,10).split('-').reverse().join('.'),genre:categories[d.Properties?.Category],description:desc.length>500?desc.slice(0,496)+'…':desc}
}
async function msGames(ids){
 if(!ids.length)return []
 const data=await msData('products?bigIds='+ids.join(',')+'&market=US&languages=ru-ru,en-us')
 return data.Products.filter(d=>d.LocalizedProperties?.length&&d.ProductType==='Game').map(msGame)
}
async function msSearch(q){
 const data=await msData('productFamilies/autosuggest?market=US&languages=en-us&query='+encodeURIComponent(q)+'&productFamilyNames=Games')
 const ids=[...new Set(productIDs(data.Results).map(p=>p.ProductId))]
 return msGames(ids.slice(0,9))
}
