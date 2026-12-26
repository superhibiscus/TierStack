'use strict';
const allGames=[...catalog,...steamCatalog]
const byId=new Map(allGames.map(g=>[g.id,g]))
const genres=[...new Set(allGames.map(g=>g.genre).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'))
const remote=new Map()
const escapeHTML=s=>String(s??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]))
const base64url=s=>btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'')
const rand=n=>base64url(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n))))
const ranks=b=>b.mode==='ranks'?['S','A','B','C','D','F']:['10','9','8','7','6','5','4','3','2','1']
// A card occupies one shelf. Statuses are optional destinations outside the rating scale.
const statusIds=['playing','dropped']
const shelfIds=b=>[...ranks(b),...(b.statuses||[])]
function toggleShelf(b,id,enabled){
  if(b.readonly||!statusIds.includes(id))return
  b.statuses=statusIds.filter(key=>key===id?enabled:b.statuses?.includes(key))
  if(!enabled)for(const item of b.items)if(item.rank===id)item.rank=null
}
const emptyBoard=mode=>({id:rand(10),mode,title:'Мой тир-лист',items:[],modified:Date.now()})
const msImage=url=>typeof url==='string'&&/^https:\/\/store-images\.s-microsoft\.com\/image\/apps\.[\w.-]{8,500}$/.test(url)
const directCover=g=>/^\d+$/.test(g.id)?'https://cdn.cloudflare.steamstatic.com/steam/apps/'+g.id+'/library_600x900.jpg':msImage(g.art)?g.art+'?w=400&h=600':''
const coverURL=g=>g.local?'covers/'+(g.coverId||g.id)+'.webp':byId.get(g.coverId||g.id)?.art||directCover(g)
function bannerURL(g){
  const id=g.coverId||g.id
  if(!/^\d+$/.test(id))return ''
  if(g.local)return g.banner||'banners/'+id+'.webp'
  return 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/'+id+'/library_hero.jpg'
}
const platforms=g=>Object.entries({s:'Steam',m:'Microsoft Store',c:'ПК',p:'PlayStation',x:'Xbox',n:'Nintendo'}).filter(([k])=>g.platforms?.includes(k)).map(([,v])=>v).join(' · ')
const norm=v=>(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ё/g,'е').replace(/[^\p{L}\p{N}]/gu,'')
const names=allGames.map(g=>[g.name,...(g.alias||'').split(',')].map(norm).filter(Boolean))
// Prefer verified store IDs. Only infer a match for a unique title AND release year.
const msProducts=new Map()
const releases=new Map()
const releaseKey=g=>norm(g.name)+'|'+g.year
for(const g of allGames){
  for(const id of g.msIds||[])msProducts.set('x'+id,g)
  if(!g.year)continue
  const key=releaseKey(g)
  releases.set(key,releases.has(key)?null:g)
}
function storeMatch(g){
  if(!g.id.startsWith('x'))return
  return msProducts.get(g.id)||(g.year&&releases.get(releaseKey(g)))||undefined
}
const catalogId=i=>storeMatch(i)?.id||i.id
function catalogEntry(i){
  const game=storeMatch(i)
  // Older lists still use the Microsoft ID for drag, rating, sharing and removal.
  if(game)return {...game,id:i.id,coverId:game.id,name:i.name||game.name,
    art:game.art||i.art,platforms:game.platforms+(i.platforms||'')}
  return byId.get(i.id)||remote.get(i.id)||i
}
function entry(i){
  const game=catalogEntry(i)
  return i.genre&&i.genre!==game.genre?{...game,genre:i.genre}:game
}
// Xbox also labels the Silent Hill f upgrade and both dual-game packs as games.
const storeExtras=new Set(['x9NFP1HC2JXX2','x9MZQ9BGNL7VK','x9N5XVTVJNLHF'])
function mergeStoreResults(local,found){
  const seen=new Set(local.map(g=>g.id)),titles=new Set(),extras=[]
  for(const item of found){
    if(storeExtras.has(item.id))continue
    const game=storeMatch(item)||item
    if(game!==item&&!game.platforms.includes(item.platforms))game.platforms+=item.platforms
    const key=releaseKey(game)
    if(seen.has(game.id)||titles.has(key))continue
    seen.add(game.id)
    titles.add(key)
    extras.push(game)
  }
  return extras
}
function localSearch(q){
  const n=norm(q)
  if(!n)return []
  const groups=[[],[],[]]
  names.forEach((list,i)=>{
    const group=list.includes(n)?0:list.some(a=>a.startsWith(n))?1:list.some(a=>a.includes(n))?2:-1
    if(group!==-1)groups[group].push(allGames[i])
  })
  return groups.flat()
}

const boardId=id=>typeof id==='string' && /^[a-zA-Z0-9_-]{14}$/.test(id)
const maxGames=1000
const maxFile=1500000
const maxLink=16000
function requireValue(valid){
  if(!valid)throw Error('Некорректный тир-лист')
}
// Only copy explicitly allowed data from links and files. No arbitrary cover URLs.
function cleanBoard(input){
  requireValue(input && ['points','ranks'].includes(input.mode) && Array.isArray(input.items) && input.items.length<=maxGames)
  requireValue(typeof input.title==='string' && input.title.trim() && input.title.length<=72)
  const {statuses=[]}=input
  requireValue(Array.isArray(statuses)&&statuses.length<=statusIds.length)
  const enabled=statusIds.filter(id=>statuses.includes(id))
  requireValue(enabled.length===statuses.length)
  const levels=shelfIds(input),scale=ranks(input),seen=new Set()
  const items=input.items.map(i=>{
    requireValue(i && typeof i.id==='string' && !seen.has(i.id) && (i.rank===null||levels.includes(i.rank)))
    const {id,rank}=i
    seen.add(id)
    const game=byId.get(id)
    const row={id,rank}
    if(i.unfinished===true&&scale.includes(rank))row.unfinished=true
    if(genres.includes(i.genre)&&i.genre!==game?.genre)row.genre=i.genre
    if(game)return {...row,name:game.name,year:game.year||''}
    const ms=/^x[A-Z0-9]{12}$/.test(id)
    requireValue(ms||/^u[\w-]{11}$/.test(id)||/^\d{1,10}$/.test(id))
    requireValue(typeof i.name==='string' && i.name.trim() && i.name.length<=180)
    requireValue(i.year===undefined || typeof i.year==='string' && /^(?:\d{4})?$/.test(i.year))
    row.name=i.name.trim()
    row.year=i.year||''
    if(ms){
      row.platforms=i.platforms==='x'?'x':'m'
      if(msImage(i.art))row.art=i.art
    }
    return row
  })
  return {mode:input.mode,title:input.title.trim(),items,...(enabled.length?{statuses:enabled}:{})}
}
// Keep unsaved edits accessible while navigating within this tab.
const drafts=new Map()
const boardKey=id=>'ts:board:'+id
const storedBoard=id=>JSON.parse(localStorage.getItem(boardKey(id))??'null')
// Existing lists from before revision tracking only have a modification time.
const revisionOf=row=>row ? row.revision || 'old-'+row.modified : null
function loadBoard(id){
  if(!boardId(id))return null
  if(drafts.has(id))return drafts.get(id)
  try{
    const b=storedBoard(id)
    if(b?.id!==id)return null
    return {...cleanBoard(b),id,revision:revisionOf(b),modified:Number.isFinite(b.modified)?b.modified:Date.now()}
  }catch{return null}
}
function savedBoards(){
  const ids=new Set(drafts.keys())
  try{
    for(const key of Object.keys(localStorage))if(key.startsWith('ts:board:'))ids.add(key.slice(9))
  }catch{} // Storage may be disabled even for reads.
  return [...ids].map(loadBoard).filter(Boolean).sort((a,b)=>b.modified-a.modified)
}
function copyTitle(title,force=false){
  const used=new Set(savedBoards().map(b=>b.title))
  if(!force&&!used.has(title))return title
  for(let n=1;;n++){
    const suffix=n===1?' (копия)':' (копия '+n+')'
    const name=title.slice(0,72-suffix.length).replace(/[\uD800-\uDBFF]$/,'').trimEnd()+suffix
    if(!used.has(name))return name
  }
}
function persist(b){
  if(b.readonly||!boardId(b.id))return false
  b.modified=Date.now()
  try{
    // A different tab saved or deleted this list. Keep its change and fork our edits.
    if(revisionOf(storedBoard(b.id))!==(b.revision??null)){
      drafts.delete(b.id)
      b.id=rand(10)
      b.title=copyTitle(b.title,true)
      b.revision=null
      b.forked=true
    }
    const revision=rand(10)
    localStorage.setItem(boardKey(b.id),JSON.stringify({...cleanBoard(b),id:b.id,modified:b.modified,revision}))
    b.revision=revision
    b.diskError=false
    drafts.delete(b.id)
  }catch{
    b.backedUp=false
    b.diskError=true
    drafts.set(b.id,b)
  }
  showSync(b)
  return !b.diskError
}
function deleteBoard(b){
  if(!b||b.readonly||!boardId(b.id))return false
  if(b.revision!=null){
    if(revisionOf(storedBoard(b.id))!==b.revision)return false
    localStorage.removeItem(boardKey(b.id))
  }
  drafts.delete(b.id)
  return true
}
function backupJSON(b){
  return JSON.stringify({format:'TierStack',version:1,exportedAt:new Date().toISOString(),...cleanBoard(b)},null,2)
}
function backupName(title,date=new Date()){
  const pad=n=>String(n).padStart(2,'0')
  const day=[date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-')
  const time=[date.getHours(),date.getMinutes(),date.getSeconds()].map(pad).join('-')
  const name=title.replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').replace(/^\.+/,'').trim()
  return (name||'TierStack')+' '+day+' '+time+'.json'
}
function parseBackup(text){
  requireValue(typeof text==='string'&&text.length<=maxFile)
  const data=JSON.parse(text.replace(/^\uFEFF/,''))
  requireValue(data?.format==='TierStack'&&data.version===1)
  return {...emptyBoard(data.mode),...cleanBoard(data)}
}

// The URL fragment omits the private tray and completion flags.
async function boardLink(b){
  const {title,mode,items,statuses}=cleanBoard(b)
  const placed=items.filter(i=>i.rank!==null).map(({unfinished,...i})=>{
    if(!byId.has(i.id))return i
    return i.genre?[i.id,i.rank,i.genre]:[i.id,i.rank]
  })
  const data=[b.id,mode,title,placed]
  if(statuses)data.push(statuses)
  const text=JSON.stringify(data)
  let bytes=new TextEncoder().encode(text),kind='j'
  if(typeof CompressionStream!=='undefined'){
    const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
    const packed=new Uint8Array(await new Response(stream).arrayBuffer())
    if(packed.length<bytes.length){bytes=packed;kind='z'}
  }
  if(bytes.length>maxLink)throw Error('Ссылка слишком длинная. Отправь PNG.')
  const link=location.href.split(/[?#]/)[0]+'#/s1.'+kind+base64url(String.fromCharCode(...bytes))
  if(link.length>maxLink)throw Error('Ссылка слишком длинная. Отправь PNG.')
  return link
}
async function readLink(value){
  requireValue(value.length<=maxLink && /^s1\.[jz][a-zA-Z0-9_-]+$/.test(value))
  const raw=atob(value.slice(4).replace(/-/g,'+').replace(/_/g,'/'))
  let bytes=Uint8Array.from(raw,c=>c.charCodeAt(0))
  if(value[3]==='z'){
    const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    const parts=[]
    let size=0
    for(;;){
      const {done,value:part}=await reader.read()
      if(done)break
      size+=part.length
      if(size>maxFile){await reader.cancel();throw Error('Слишком много данных')}
      parts.push(part)
    }
    bytes=await new Blob(parts).arrayBuffer()
  }
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  requireValue(Array.isArray(data) && (data.length===4||data.length===5))
  const [id,mode,title,rows,statuses]=data
  requireValue(boardId(id) && Array.isArray(rows) && rows.length<=maxGames)
  const items=rows.map(row=>Array.isArray(row)?{id:row[0],rank:row[1],genre:row[2]}:row)
  const b=cleanBoard({mode,title,items,statuses})
  requireValue(b.items.every(i=>i.rank!==null))
  return {...b,id,readonly:true}
}

// Microsoft Store permits direct browser access. The built-in catalog works independently.
async function msData(query,signal){
  const res=await fetch('https://displaycatalog.mp.microsoft.com/v7.0/'+query,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(!res.ok)throw Error('Microsoft Store')
  return res.json()
}
const productIDs=items=>items.flatMap(s=>s.Products||[]).filter(p=>p.Type==='Game'&&/^[A-Z0-9]{12}$/.test(p.ProductId))
const microsoftImages=p=>p?.Images?.find(i=>i.ImagePurpose==='Poster')||p?.Images?.find(i=>i.ImagePurpose==='BoxArt')
function msGame(d){
 const p=d.LocalizedProperties.find(i=>i.Language?.startsWith('ru'))||d.LocalizedProperties[0]
 const pic=microsoftImages(p)||microsoftImages(d.LocalizedProperties[0])
 const src=pic?.Uri?.replace(/^\/\//,'https://')?.split('?')[0]
 const art=msImage(src)?src:undefined
 const date=d.MarketProperties?.[0]?.OriginalReleaseDate
 const year=date?.slice(0,4)
 const categories={'Action & adventure':'Приключения',Shooter:'Шутер','Role playing':'RPG','Racing & flying':'Гонки','Simulation':'Симулятор',Strategy:'Стратегия','Puzzle':'Головоломка','Sports':'Спорт'}
 const desc=(p.ShortDescription||p.ProductDescription||'').trim()
 return {id:'x'+d.ProductId,name:p.ProductTitle.slice(0,180),year,art,platforms:d.Properties?.XboxLiveTier||d.Properties?.XboxConsoleGenCompatible?.length?'x':'m',date:date?.slice(0,10).split('-').reverse().join('.'),genre:categories[d.Properties?.Category],description:desc.length>500?desc.slice(0,496)+'…':desc}
}
async function discover(q,signal){
  const lang=/[а-яё]/i.test(q)?'ru-ru':'en-us'
  const suggestions=await msData('productFamilies/autosuggest?market=US&languages='+lang+'&query='+encodeURIComponent(q)+'&productFamilyNames=Games',signal)
  const ids=[...new Set(productIDs(suggestions.Results||[]).map(p=>p.ProductId))].slice(0,9)
  if(!ids.length)return []
  const data=await msData('products?bigIds='+ids.join(',')+'&market=US&languages=ru-ru,en-us',signal)
  const games=data.Products.filter(d=>ids.includes(d.ProductId)&&d.ProductType==='Game'&&d.LocalizedProperties?.length).map(msGame)
  for(const g of games)remote.set(g.id,g)
  return games
}
