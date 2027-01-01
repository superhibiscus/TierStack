'use strict';
// Specific gameplay tags outrank broad labels such as Action, Adventure and Casual.
// Steam returns the community tags in descending order of relevance.
const genreTags={
 'Файтинг':[1743,4736,6506],
 'Метроидвания':[1628],
 'Ужасы':[1667,1721,3978],
 'Рогалик':[1716,3959,42804,454187,1091588],
 'Визуальная новелла':[3799,31579],
 'Шутер':[1663,1774,3814,3954,4255,4637,4758,5547,56690,353880,620519,1023537,1199779],
 'Платформер':[1625,3877,5379,5395,5537],
 'RPG':[122,1754,4231,4434,4474,10695,17305,21725],
 'Выживание':[1662,1100689],
 'Гонки':[699,4102],
 'Спорт':[701,5727,5914,7038,22955,28444,847164,1254546,1254552],
 'Стратегия':[9,1645,1670,1676,1723,1741,3813,4364,14139],
 'Головоломка':[1664,1738],
 'Симулятор':[599,4328,37799,87918],
 'Карточная игра':[1666,9271,791774],
 'Ритм-игра':[1752],
 'MOBA':[1718],
 'Экшен':[1646,4158,4777],
 'Приключения':[1698,4486,5900,11014],
 'Песочница':[3810]
}
const tagGenre=new Map(Object.entries(genreTags).flatMap(([genre,ids])=>ids.map(id=>[id,genre])))
const broadTags={19:'Экшен',21:'Приключения',597:'Казуальная',1644:'Симулятор',1687:'Стелс',1742:'Приключения',4106:'Приключения',12472:'Симулятор',15045:'Симулятор',29482:'Экшен',176981:'Шутер',379975:'Казуальная'}
function steamGenre(tags=[]){
 const top=Array.isArray(tags)?tags.slice(0,20).filter(Number.isInteger):[]
 const specific=top.findIndex(t=>tagGenre.has(t))
 const broad=top.findIndex(t=>broadTags[t])
 if(specific>=0&&(specific<7||broad<0||specific<=broad+3))return tagGenre.get(top[specific])
 return broadTags[top[broad]]||''
}

const remote=new Map()
const escapeHTML=s=>String(s??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]))
const base64url=s=>btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'')
const rand=n=>base64url(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n))))
const ranks=b=>b.mode==='ranks'?['S','A','B','C','D','F']:['10','9','8','7','6','5','4','3','2','1']
const captionLimit=24
const defaultCaptions={
  10:'Шедевр',9:'Великолепно',8:'Отлично',7:'Хорошо',6:'Неплохо',
  5:'Средне',4:'Слабовато',3:'Плохо',2:'Ужасно',1:'Провал',
  S:'Шедевр',A:'Отлично',B:'Хорошо',C:'Неплохо',D:'Слабо',F:'Провал'
}
const cleanCaption=s=>s.trim().replace(/\s+/g,' ')
// A deliberately empty label hides the caption for just this rank.
const rankCaption=(b,id)=>b.showCaptions&&Object.hasOwn(defaultCaptions,id)?b.captions?.[id]??defaultCaptions[id]:''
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
const steamArt=(id,path)=>'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/'+id+'/'+path
const assetPath=path=>typeof path==='string'&&/^(?:[\da-f]{40}\/)?(?:portrait\.png|header\.jpg|library_(?:capsule|600x900|hero)(?:_2x)?(?:_russian)?\.(?:jpg|png|webp))$/.test(path)
const psStore='https://store.playstation.com/store/api/chihiro/00_09_000/'
const psId=id=>typeof id==='string'&&/^p[A-Z]{2}\d{4}-[A-Z0-9]{9}_\d{2}-[A-Z0-9_]{16}$/.test(id)
const psContainer=id=>psStore+'container/'+(id[1]==='E'?'UA/ru':'US/en')+'/999/'+id.slice(1)
function directCover(g){
  if(psId(g.id))return psContainer(g.id)+'/image?w=400&h=400'
  if(/^\d+$/.test(g.id))return steamArt(g.id,g.capsule||'library_600x900.jpg')
  return msImage(g.art)?g.art+'?w=400&h=600':''
}
const coverURL=g=>g.local?'covers/'+(g.coverId||g.id)+'.webp':byId.get(g.coverId||g.id)?.art||directCover(g)
// Only verified catalog entries supply portrait codes. Imports cannot specify image hosts.
const steamPortraits={
 40800:'co276m',405640:'co2hqv',1807460:'co5d8p',1262540:'co20a2',
 1962663:'co20o8',3606480:'co9xwv'
}
const igdbCover=code=>'https://images.igdb.com/igdb/image/upload/t_cover_big/'+code+'.jpg'
function preferredCover(key,sources){
 const url=typeof coverUpdates!=='undefined'&&Object.hasOwn(coverUpdates,key)&&coverUpdates[key]
 const backup=typeof coverFallbacks!=='undefined'&&Object.hasOwn(coverFallbacks,key)&&coverFallbacks[key]
 if(!url&&!backup)return sources
 const [first,...rest]=url?[url,...sources]:sources
 return [...new Set([first,backup,...rest].filter(Boolean))]
}
function coverSources(g,source=coverURL(g),portrait=g.portrait){
 const urls=new Set()
 const id=g.coverId||g.id
 portrait??=steamPortraits[id]
 if(portrait&&/^co[a-z0-9]+$/.test(portrait))urls.add(igdbCover(portrait))
 const steam=/^\d{1,10}$/.test(id)
 if(source&&(!steam||!source.endsWith('/header.jpg')))urls.add(source)
 // The awards file is optional in the editor. Only archive-only entries lack a store ID.
 const spare=typeof awardBackups!=='undefined'&&awardBackups[id||g.name]
 if(spare&&/^co[a-z0-9]+$/.test(spare))urls.add(igdbCover(spare))
 if(steam){
   urls.add(steamArt(id,'library_600x900.jpg'))
   urls.add(steamArt(id,'portrait.png'))
   if(source)urls.add(source)
   urls.add(steamArt(id,'header.jpg'))
 }
 if(g.coverId&&g.coverId!==g.id){
   const original=directCover(g)
   if(original)urls.add(original)
 }
 return preferredCover(id||g.name,[...urls])
}
function bannerURL(g){
  const id=g.coverId||g.id
  if(!/^\d+$/.test(id)&&!byId.get(id)?.hasBanner)return ''
  if(g.local)return g.banner||'banners/'+id+'.webp'
  return steamArt(id,g.hero||'library_hero.jpg')
}
const platforms=g=>Object.entries({s:'Steam',m:'Microsoft Store',c:'ПК',p:'PlayStation',x:'Xbox',n:'Nintendo'}).filter(([k])=>g.platforms?.includes(k)).map(([,v])=>v).join(' · ')
const norm=v=>(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ё/g,'е').replace(/[^\p{L}\p{N}]/gu,'')
const roman={II:2,III:3,IV:4,V:5,VI:6,VII:7,VIII:8,IX:9,X:10}
const decimalTitle=s=>s.replace(/\b(?:II|III|IV|V|VI|VII|VIII|IX|X)\b/g,n=>roman[n])
// Prefer verified store IDs. Only infer a match for a unique title AND release year.
const msProducts=new Map()
const releases=new Map()
const storeAliases=new Map()
const releaseKey=g=>norm(g.name)+'|'+g.year
let allGames,byId,genres,names
function initCatalog(){
  allGames=[...catalog,...steamCatalog]
  byId=new Map(allGames.map(g=>[g.id,g]))
  genres=[...new Set([...allGames.map(g=>g.genre),...Object.keys(genreTags),...Object.values(broadTags)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'))
  names=allGames.map(g=>[...new Set([g.name,decimalTitle(g.name),...(g.alias||'').split(',')].map(norm).filter(Boolean))])
  for(const g of allGames){
    for(const id of g.msIds||[])msProducts.set('x'+id,g)
    if(!g.year)continue
    const key=releaseKey(g)
    releases.set(key,releases.has(key)?null:g)
  }
}
function storeMatch(g){
  if(storeAliases.has(g.id))return storeAliases.get(g.id)
  if(psId(g.id)){
    const known=byId.get(psProducts.get(g.id.slice(8,17)))
    return known||(g.year&&releases.get(releaseKey(g)))||undefined
  }
  if(!g.id.startsWith('x'))return
  return msProducts.get(g.id)||(g.year&&releases.get(releaseKey(g)))||undefined
}
const catalogId=i=>storeMatch(i)?.id||i.id
function catalogEntry(i){
  const game=storeMatch(i)
  // Keep the original store ID for drag, rating, sharing and removal.
  if(game)return {...game,id:i.id,coverId:game.id,name:psId(i.id)?game.name:i.name||game.name,
    art:game.art||i.art,platforms:game.platforms+(i.platforms||'')}
  return byId.get(i.id)||i
}
function entry(i){
  const game=catalogEntry(i)
  return game.genre||!i.genre?game:{...game,genre:i.genre}
}
// Microsoft sometimes returns DLC, upgrades and multi-game packs as standalone games.
const storeExtras=new Set(['x9NFP1HC2JXX2','x9MZQ9BGNL7VK','x9N5XVTVJNLHF','x9PKHJP2TSCL2',
  'x9P992069XX42','x9NZV3LLJ1L6V','x9P63B4F2TMNN','x9N8XBS765NT6'])
function mergeStoreResults(local,found,upgrade){
  const seen=new Set(local.map(g=>g.id)),titles=new Set(local.filter(g=>g.year).map(releaseKey)),extras=[]
  const steam=new Map()
  for(const game of new Set([...local,...found])){
    if(!game.year||!game.platforms?.includes('s'))continue
    const key=releaseKey(game)
    if(!steam.has(key)||steam.get(key)?.id!==game.id)steam.set(key,steam.has(key)?null:game)
  }
  // A console result may already be visible or even on the board when Steam arrives.
  // Promote the row in place, keeping saved console IDs and their ranks intact.
  for(const [index,previous] of local.entries()){
    if(!previous.year||byId.has(previous.id))continue
    const game=steam.get(releaseKey(previous))
    if(!game||game.id===previous.id||seen.has(game.id))continue
    for(const platform of previous.platforms||'')if(!game.platforms.includes(platform))game.platforms+=platform
    storeAliases.set(previous.id,game)
    local[index]=game
    seen.add(game.id)
    upgrade?.(previous,game)
  }
  for(const item of found){
    if(storeExtras.has(item.id))continue
    const game=storeMatch(item)||(!item.platforms?.includes('s')&&steam.get(releaseKey(item)))||item
    if(game!==item){
      for(const platform of item.platforms||'')if(!game.platforms.includes(platform))game.platforms+=platform
      if(!byId.has(game.id))storeAliases.set(item.id,game)
    }
    const key=releaseKey(game)
    if(seen.has(game.id)||titles.has(key))continue
    seen.add(game.id)
    titles.add(key)
    extras.push(game)
  }
  return extras
}
// Monthly snapshots stay out of the initial page and editor downloads.
// Fetch one bucket per title prefix, including for names like "The Witcher".
function indexKey(text){
 const prefix=Array.from(norm(text.replace(/^the\s+/i,''))).slice(0,3)
 let part=0
 for(const c of prefix)part=(31*part+c.codePointAt(0))%128
 return part.toString(16).padStart(2,'0')
}
function indexGame(row){
 if(!Array.isArray(row))return
 const [id,name,date,genre,poster]=row
 if(typeof id!=='string'||typeof name!=='string'||!name.trim()||name.length>180||storeExtras.has(id))return
 const game={id,name,year:''}
 if(typeof date==='string'&&/^(?:\d{2}\.\d{2}\.)?(?:19|20)\d{2}$/.test(date)){
   game.year=date.slice(-4)
   if(date.length===10)game.date=date
 }
 if(genres.includes(genre))game.genre=genre
 if(/^\d{1,10}$/.test(id)){
   game.platforms='s'
   if(assetPath(poster))game.capsule=poster
 }else if(psId(id))game.platforms='p'
 else if(/^x[A-Z0-9]{12}$/.test(id)){
   game.platforms='x'
   if(msImage(poster))game.art=poster
 }else return
 return game
}
let cachedIndex
async function searchIndex(q,signal){
 const query=norm(q)
 if(query.length<2)return []
 const key=indexKey(q)
 if(cachedIndex?.key!==key){
   const response=await fetch('games/'+key+'.json',requestOptions(signal))
   if(!response.ok)throw Error('Catalog')
   const rows=await response.json()
   if(!Array.isArray(rows)||signal.aborted)return []
   cachedIndex={key,rows}
 }
 const hits=[]
 for(const row of cachedIndex.rows){
   const title=row?.[1]
   if(typeof title!=='string')continue
   const n=norm(title),digits=norm(decimalTitle(title))
   const match=[n,digits].some(t=>t.startsWith(query)||t.replace(/^the/,'').startsWith(query)||t+String(row[2]).slice(-4)===query)
   if(!match)continue
   const game=indexGame(row)
   if(!game||byId.has(game.id))continue
   const exact=[n,digits].some(t=>t===query||t+game.year===query)
   hits.push({game,priority:(exact?0:4)+'spx'.indexOf(game.platforms)})
 }
 return hits.sort((a,b)=>a.priority-b.priority||a.game.name.length-b.game.name.length).slice(0,24).map(h=>h.game)
}

function localSearch(q){
  const year=q.match(/\b(?:19|20)\d{2}\b/)?.[0]
  const n=norm(q)
  if(!n)return []
  const words=q.toLowerCase().split(/[^\p{L}\d]+/u).map(norm).filter(Boolean)
  const multi=words.length>=2&&words.length<=8&&words.every(w=>w.length>1)
  const groups=[[],[],[],[]]
  names.forEach((list,i)=>{
    const dated=year&&year===allGames[i].year&&n.endsWith(year)&&list.includes(n.slice(0,-4))
    const group=list.includes(n)||dated?0:list.some(a=>a.startsWith(n))?1:list.some(a=>a.includes(n))?2:
      multi&&words.every(w=>list.some(a=>a.includes(w)))?3:-1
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
// Older search results paired two titles with unrelated Steam releases.
// Never redirect the actual owners of those IDs or collapse two saved cards.
function correctedId(item,ids){
  if(item.id!=='530320'&&item.id!=='1430590')return item.id
  const name=typeof item.name==='string'?norm(item.name):''
  if(item.id==='530320'&&['sallyface','sullyface','sallyfaceepisodeone','саллифейс'].includes(name)&&!ids.has('541570'))return '541570'
  if(item.id==='1430590'&&name.endsWith('thecosmicshake')&&!ids.has('1282150'))return '1282150'
  return item.id
}
function savedItem(g,rank=null){
  const {id,name,year,art,platforms,genre,date,description,capsule,hero}=g
  const base={id,rank,name,year:year||''}
  return byId.has(id)?base:{...base,art,platforms,genre,date,description,capsule,hero}
}
// Only copy explicitly allowed data from links and files. No arbitrary cover URLs.
function validHeader(input){
  return input && ['points','ranks'].includes(input.mode) && Array.isArray(input.items) && input.items.length<=maxGames &&
    typeof input.title==='string' && input.title.length<=72 && input.title.trim()!==''
}
function cleanBoard(input){
  requireValue(validHeader(input))
  const {statuses=[]}=input
  requireValue(Array.isArray(statuses)&&statuses.length<=statusIds.length)
  const enabled=statusIds.filter(id=>statuses.includes(id))
  requireValue(enabled.length===statuses.length)
  const levels=shelfIds(input),scale=ranks(input)
  const ids=new Set(input.items.map(i=>i?.id))
  requireValue(ids.size===input.items.length)
  const items=input.items.map(i=>{
    requireValue(i && typeof i.id==='string' && (i.rank===null||levels.includes(i.rank)))
    const id=correctedId(i,ids),rank=i.rank
    const game=byId.get(id)
    const row={id,rank}
    if(i.unfinished===true&&scale.includes(rank))row.unfinished=true
    if(!game?.genre&&genres.includes(i.genre))row.genre=i.genre
    if(game)return {...row,name:game.name,year:game.year||''}
    const ms=/^x[A-Z0-9]{12}$/.test(id),ps=psId(id)
    requireValue(ps||ms||/^u[\w-]{11}$/.test(id)||/^\d{1,10}$/.test(id))
    requireValue(typeof i.name==='string' && i.name.trim() && i.name.length<=180)
    requireValue(i.year===undefined || typeof i.year==='string' && /^(?:\d{4})?$/.test(i.year))
    row.name=i.name.trim()
    row.year=i.year||''
    if(ms||ps||/^\d+$/.test(id)){
      if(typeof i.description==='string'&&i.description.trim())row.description=i.description.trim().slice(0,500)
      if(typeof i.date==='string'&&/^\d{2}\.\d{2}\.\d{4}$/.test(i.date))row.date=i.date
    }
    if(/^\d+$/.test(id)){
      row.platforms=['sx','sm','sp','spx','sxp','spm','smp'].includes(i.platforms)?i.platforms:'s'
      if(assetPath(i.capsule))row.capsule=i.capsule
      if(assetPath(i.hero))row.hero=i.hero
    }
    if(ps)row.platforms='p'
    if(ms){
      row.platforms=i.platforms==='x'?'x':'m'
      if(msImage(i.art))row.art=i.art
    }
    return row
  })
  const cleaned={mode:input.mode,title:input.title.trim(),items,...(enabled.length?{statuses:enabled}:{})}
  if(input.showCaptions===true)cleaned.showCaptions=true
  if(input.captions!==undefined){
    const captions=input.captions
    requireValue(captions&&typeof captions==='object'&&!Array.isArray(captions))
    const overrides={}
    for(const [rank,value] of Object.entries(captions)){
      requireValue(scale.includes(rank)&&typeof value==='string'&&value.length<=captionLimit)
      const label=cleanCaption(value)
      if(label!==defaultCaptions[rank])overrides[rank]=label
    }
    if(Object.keys(overrides).length)cleaned.captions=overrides
  }
  return cleaned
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
function savedIds(){
  const ids=new Set(drafts.keys())
  try{
    for(const key of Object.keys(localStorage))if(key.startsWith('ts:board:'))ids.add(key.slice(9))
  }catch{} // Storage may be disabled even for reads.
  return [...ids].filter(boardId)
}
// "Continue" only needs a title and an ID. Opening the list still runs cleanBoard.
function latestBoard(){
  let latest
  for(const id of savedIds()){
    try{
      const b=drafts.get(id)||storedBoard(id)
      if(b?.id!==id||!validHeader(b))continue
      const modified=Number.isFinite(b.modified)?b.modified:0
      if(!latest||modified>latest.modified)latest={id,title:b.title.trim(),modified}
    }catch{} // Ignore a damaged entry without hiding the other lists.
  }
  return latest
}
function savedBoards(){
  return savedIds().map(loadBoard).filter(Boolean).sort((a,b)=>b.modified-a.modified)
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

// Microsoft Store permits direct browser access. The built-in catalog works independently.
async function msData(query,signal){
  const res=await fetch('https://displaycatalog.mp.microsoft.com/v7.0/'+query,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(!res.ok)throw Error('Microsoft Store')
  return res.json()
}
const productIDs=items=>items.flatMap(s=>s?.Products||[]).filter(p=>p?.Type==='Game'&&typeof p.ProductId==='string'&&/^[A-Z0-9]{12}$/.test(p.ProductId))
function microsoftImages(p){
 if(!Array.isArray(p?.Images))return
 for(const kind of ['Poster','BoxArt','BrandedKeyArt','Tile','Logo','Screenshot']){
   const image=p.Images.find(i=>i?.ImagePurpose===kind&&typeof i.Uri==='string'&&msImage(i.Uri.replace(/^\/\//,'https://').split('?')[0]))
   if(image)return image
 }
}
function msGame(d){
 const locales=d.LocalizedProperties.filter(i=>typeof i?.ProductTitle==='string'&&i.ProductTitle.trim())
 if(!locales.length)return
 const p=locales.find(i=>typeof i.Language==='string'&&i.Language.startsWith('ru'))||locales[0]
 const pic=microsoftImages(p)||microsoftImages(locales[0])
 const src=typeof pic?.Uri==='string'?pic.Uri.replace(/^\/\//,'https://').split('?')[0]:''
 const art=msImage(src)?src:undefined
 const date=String(d.MarketProperties?.[0]?.OriginalReleaseDate).match(/^\d{4}-\d{2}-\d{2}/)?.[0]
 const year=date?.slice(0,4)||''
 const categories={Fighting:'Файтинг',Platformer:'Платформер','Puzzle & trivia':'Головоломка','Card & board':'Карточная игра','Action & adventure':'Приключения',Shooter:'Шутер','Role playing':'RPG','Racing & flying':'Гонки','Simulation':'Симулятор',Strategy:'Стратегия','Puzzle':'Головоломка','Sports':'Спорт'}
 const desc=[p.ShortDescription,p.ProductDescription].find(s=>typeof s==='string'&&s.trim())?.trim()||''
 const category=d.Properties?.Category
 const genre=typeof category==='string'&&Object.hasOwn(categories,category)?categories[category]:undefined
 return {id:'x'+d.ProductId,name:p.ProductTitle.trim().slice(0,180),year,art,platforms:d.Properties?.XboxLiveTier||d.Properties?.XboxConsoleGenCompatible?.length?'x':'m',date:date?.split('-').reverse().join('.'),genre,description:desc.length>500?desc.slice(0,496)+'…':desc}
}
async function searchMicrosoft(q,signal){
  const lang=/[а-яё]/i.test(q)?'ru-ru':'en-us'
  const suggestions=await msData('productFamilies/autosuggest?market=US&languages='+lang+'&query='+encodeURIComponent(q)+'&productFamilyNames=Games',signal)
  const ids=[...new Set(productIDs(suggestions.Results||[]).map(p=>p.ProductId))].slice(0,9)
  if(!ids.length)return []
  return microsoftItems(ids,signal)
}
async function microsoftItems(ids,signal){
  const data=await msData('products?bigIds='+ids.join(',')+'&market=US&languages=ru-ru,en-us',signal)
  return data.Products.filter(d=>ids.includes(d?.ProductId)&&d.ProductType==='Game'&&Array.isArray(d.LocalizedProperties))
    .slice(0,ids.length).map(msGame).filter(Boolean)
}

// Render forwards only these fixed paths. Neither API needs credentials.
const requestOptions=signal=>({signal,credentials:'omit',referrerPolicy:'no-referrer'})
async function steamItems(path,params,signal){
  const payload={
    context:{language:'russian',country_code:'US',steam_realm:1},
    data_request:{include_assets:true,include_release:true,include_basic_info:true,include_tag_count:20},
    ...params
  }
  const res=await fetch('catalog/steam/'+path+'?input_json='+encodeURIComponent(JSON.stringify(payload)),requestOptions(signal))
  if(!res.ok)throw Error('Steam')
  const {response}=await res.json()
  return (response.store_items||[]).slice(0,params.max_results||params.ids.length).map(steamGame).filter(Boolean)
}
const steamDate=new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC'})
function steamGame(item){
  if(item?.item_type!==0||item.type!==0||item.success!==1||!item.visible||
     typeof item.name!=='string'||!item.name.trim()||!Number.isSafeInteger(item.id)||item.id<=0||item.id>9999999999)return
  const id=String(item.id)
  if(byId.has(id))return byId.get(id)
  const stamp=item.release?.original_release_date||item.release?.steam_release_date
  const style=typeof item.release?.coming_soon_display==='string'?item.release.coming_soon_display:'date_full'
  const full=Number.isSafeInteger(stamp)&&stamp>0&&stamp<253402300800?steamDate.format(stamp*1000):''
  const date=style==='date_full'?full:'',year=style.startsWith('date_')?full.slice(-4):''
  const desc=item.basic_info?.short_description
  const g={id,name:item.name.trim().slice(0,180),platforms:'s',date,year,
    genre:steamGenre(item.tagids),description:typeof desc==='string'?desc.trim().slice(0,500):''}
  if(assetPath(item.assets?.library_capsule))g.capsule=item.assets.library_capsule
  else if(assetPath(item.assets?.header))g.capsule=item.assets.header
  if(assetPath(item.assets?.library_hero))g.hero=item.assets.library_hero
  return g
}
function searchSteam(q,signal){
  return steamItems('search',{
    query_name:'search',search_term:q,max_results:10,
    filters:{type_filters:{include_games:true},content_descriptors_excluded:[3,4]},
    use_name_match_scoring:true
  },signal)
}
// The Store returns editions, demos, media and loosely related titles even for exact queries.
const psGenres={
  HORROR:'Ужасы',FIGHTING:'Файтинг',PLATFORMER:'Платформер',RACING:'Гонки',
  RPG:'RPG',ROLE_PLAYING_GAME:'RPG',ROLE_PLAYING:'RPG',SPORTS:'Спорт',SHOOTER:'Шутер',
  FIRST_PERSON_SHOOTER:'Шутер',THIRD_PERSON_SHOOTER:'Шутер',STRATEGY:'Стратегия',
  SIMULATION:'Симулятор',SIMULATOR:'Симулятор',PUZZLE:'Головоломка',MUSIC_RHYTHM:'Ритм-игра',
  ACTION:'Экшен',ADVENTURE:'Приключения',CASUAL:'Казуальная'
}
function playStationGame(row){
  const id='p'+row?.id
  if(!psId(id)||row.bucket!=='games'||typeof row.name!=='string'||!Array.isArray(row.gameContentTypesList)||
    !row.gameContentTypesList.some(c=>['FULL_GAME','GAME','PSN_GAME','DISC ONLY','VR_GAME','PSONE_CLASSIC','MINI'].includes(c?.key)))return
  const name=row.name.replace(/[™®]/g,'').replace(/\s+(?:(?:for|для) )?PS[45](?:\s*(?:&|and|и|\/)\s*PS[45])?$/i,'').trim().slice(0,180)
  if(!name||/\b(demo|upgrade|soundtrack|beta|trial|digital comic book|digital artbook)\b|демоверсия|саундтрек|улучшение издания|пробная версия/i.test(name))return
  const iso=String(row.release_date).match(/^(?:19|20)\d{2}-\d{2}-\d{2}/)?.[0]
  const date=iso?iso.split('-').reverse().join('.'):''
  const tags=['genre','game_genre','game_subgenre'].flatMap(k=>row.metadata?.[k]?.values||[])
  const genre=psGenres[Object.keys(psGenres).find(tag=>tags.includes(tag))]
  return {id,name,platforms:'p',date,year:date.slice(-4),genre}
}
async function searchPlayStation(q,signal){
  const query=norm(q)
  if(!query)return []
  const locale=/[а-яё]/i.test(q)?'UA/ru':'US/en'
  const url=psStore+'search/'+locale+'/999/'+encodeURIComponent(q)+'?size=30&game_content_type=games'
  const res=await fetch(url,requestOptions(signal))
  if(!res.ok)throw Error('PlayStation Store')
  const {links=[]}=await res.json()
  const terms=q.split(/[^\p{L}\d]+/u).map(norm).filter(Boolean)
  return links.slice(0,30).map(playStationGame).filter(game=>{
    if(!game)return false
    const known=storeMatch(game)
    return [game.name,decimalTitle(game.name),known?.name].some(title=>{
      const key=norm(title)
      return key.includes(query)||(terms.length>1&&terms.every(word=>key.includes(word)))
    })
  })
}
async function playStationDescription(id,signal){
  if(!psId(id))return ''
  const res=await fetch(psContainer(id),requestOptions(signal))
  if(!res.ok||res.status===204)return ''
  const {long_desc}=await res.json()
  if(typeof long_desc!=='string')return ''
  return long_desc.replace(/^<b>To play this game on PS5[\s\S]*?<\/b>/i,'')
    .replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim().slice(0,500)
}
// Start the stores together. A failed store must not hide hits from another.
async function discover(q,signal,steamEnabled,onResults){
  const requests=[searchPlayStation(q,signal),searchMicrosoft(q,signal)]
  if(steamEnabled)requests.unshift(searchSteam(q,signal))
  const results=await Promise.allSettled(requests.map(async request=>{
    const games=await request
    if(!signal?.aborted&&games.length)onResults?.(games)
    return games
  }))
  if(results.every(r=>r.status==='rejected'))throw Error('Поиск недоступен')
  return results.flatMap(r=>r.value||[])
}

// Only unknown store IDs need a lookup on older saves and public links.
// No ranks, local titles, board identifiers or manual cards go to the stores.
async function restoreMetadata(items,signal,update){
  const missing=items.filter(i=>!byId.has(catalogId(i))&&(!i.description||!i.genre||(i.id.startsWith('x')&&!i.art)))
  for(const ms of [false,true]){
    const pending=missing.filter(i=>ms?i.id.startsWith('x'):/^\d+$/.test(i.id))
    for(let n=0;n<pending.length&&!signal.aborted;n+=40){
      const batch=pending.slice(n,n+40),ids=batch.map(i=>ms?i.id.slice(1):i.id)
      try{
        const games=ms?await microsoftItems(ids,signal):
          await steamItems('items',{ids:ids.map(id=>({appid:Number(id)}))},signal)
        if(signal.aborted)return
        const changed=[]
        for(const game of games){
          const item=batch.find(i=>i.id===game.id)
          if(!item)continue
          if(!ms&&item.platforms)game.platforms=item.platforms
          const {id,rank,...data}=savedItem(game)
          for(const [key,value] of Object.entries(data))if(value)item[key]=value
          changed.push(item)
        }
        if(changed.length)update(changed)
      }catch{break} // Keep the stored data if a store is offline.
    }
  }
}

const scores=new Map()
async function lookupScore(id){
  if(!/^\d{1,10}$/.test(id))return
  if(scores.has(id))return scores.get(id)
  const url='catalog/steam/details?appids='+id+'&filters=metacritic&cc=us'
  const res=await fetch(url,requestOptions(AbortSignal.timeout(6500)))
  if(!res.ok)throw Error('Steam')
  const row=(await res.json())[id]
  if(!row?.success)return
  const mc=row.data?.metacritic
  const score=mc?.score
  const result=Number.isInteger(score)&&score>0&&score<=100?
    {score,mc:mc.url?.match(/^https:\/\/www\.metacritic\.com\/game\/(?:pc\/)?([\w-]+)(?:[/?]|$)/)?.[1]}:null
  scores.set(id,result)
  return result
}
