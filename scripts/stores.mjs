// Public US storefronts. No user data, cookies or API keys.
import {gunzipSync} from 'node:zlib'
import {setTimeout as wait} from 'node:timers/promises'

export async function download(url){
 for(let attempt=0;;attempt++){
  try{
   const r=await fetch(url,{signal:AbortSignal.timeout(60000)})
   if(!r.ok)throw Error('HTTP '+r.status)
   const raw=Buffer.from(await r.arrayBuffer())
   const body=raw[0]===31&&raw[1]===139?gunzipSync(raw,{maxOutputLength:64000000}):raw
   const text=body.toString('utf8')
   return url.endsWith('.xml')||url.endsWith('.gz')?text:JSON.parse(text)
  }catch(e){
   if(attempt>=3)throw Error(new URL(url).pathname+': '+e.message)
   await wait(3000*3**attempt)
  }
 }
}

// Steam sort 2 orders by app ID. The default order changes between requests.
export async function steamPages(get,accept){
 const step=1000
 const ids=new Set()
 async function page(start){
  const payload={
   query_name:'browse',context:{language:'english',country_code:'US',steam_realm:1},
   query:{start,count:step,sort:2,filters:{type_filters:{include_games:true},content_descriptors_excluded:[3,4]}},
   data_request:{include_assets:true,include_release:true,include_tag_count:20}
  }
  const {response}=await get('https://api.steampowered.com/IStoreQueryService/Query/v1/?input_json='+encodeURIComponent(JSON.stringify(payload)))
  const {metadata:m,store_items:items}=response
  if(m.start!==start||!Number.isInteger(m.total_matching_records)||!items?.length||items.length<Math.min(step,m.total_matching_records-start))throw Error('Incomplete Steam page '+start)
  for(const item of items)ids.add(item.id)
  accept(items)
  return m.total_matching_records
 }
 const total=await page(0)
 for(let start=step;start<total;start+=3*step){
  const offsets=[start,start+step,start+step*2].filter(offset=>offset<total)
  await Promise.all(offsets.map(page))
 }
 if(ids.size<total*.99)throw Error('Steam pages overlap or are incomplete')
}

export async function sonyPages(get,accept){
 // Sony limits each filter to 10,000 hits. Read both ends, split by platform if needed.
 async function scan(platform=''){
  const step=500
  const seen=new Set()
  let size=0
  for(const direction of ['desc','asc']){
   for(let start=0,total=1;start<total;start+=step){
    const path='https://store.playstation.com/store/api/chihiro/00_09_000/container/US/en/999/STORE-MSF77008-ALLGAMES'
    const page=await get(path+'?size='+step+'&start='+start+'&sort=release_date&direction='+direction+'&game_content_type=games'+platform)
    const facets=page.attributes?.facets
    if(!start&&direction==='desc'){
     size=facets?.game_content_type?.find(f=>f.key==='games')?.count||page.total_results
     if(platform&&size>=20000)throw Error('PlayStation platform exceeds both result windows')
     if(!platform&&size>=20000){
      const platforms=facets?.platform?.filter(p=>/^[a-z0-9_]+$/.test(p.key))
      if(!platforms?.length)throw Error('Missing PlayStation platforms')
      for(const p of platforms)await scan('&platform='+p.key)
      return
     }
    }
    if(page.start!==start||!Number.isInteger(page.total_results)||!page.links?.length)throw Error('Incomplete PlayStation page '+start)
    total=page.total_results
    if(page.links.length<Math.min(step,total-start))throw Error('Truncated PlayStation page '+start)
    for(const item of page.links)seen.add(item.id)
    accept(page.links)
   }
   if(size<=10000)break
  }
  // Facets also count some unavailable products. Reject a lost result window.
  if(seen.size<size*.97)throw Error('PlayStation result window incomplete')
 }
 await scan()
}

export async function xboxPages(get,accept){
 const map=await get('https://www.xbox.com/sitemap.xml')
 const pages=[...new Set(map.match(/https:\/\/www\.xbox\.com\/sitemap\/pdp-en-US-sitemap-\d+\.xml\.gz/g))]
 if(!pages.length)throw Error('Missing Xbox sitemaps')
 const ids=new Set()
 for(const page of pages){
  const xml=await get(page)
  const products=xml.matchAll(/<loc>https:\/\/www\.xbox\.com\/en-us\/games\/store\/[^<]+\/([a-z0-9]{12})<\/loc>/gi)
  const before=ids.size
  for(const [,id] of products)ids.add(id.toUpperCase())
  if(ids.size===before)throw Error('Empty Xbox sitemap '+page)
 }
 const list=[...ids]
 for(let offset=0;offset<list.length;offset+=200){
  const batch=list.slice(offset,offset+200)
  const {Products}=await get('https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds='+batch.join(',')+'&market=US&languages=en-us&fieldsTemplate=Browse')
  const returned=new Set(Products?.map(p=>p.ProductId))
  if(batch.some(id=>!returned.has(id)))throw Error('Missing Microsoft products '+offset)
  accept(Products.filter(p=>p.ProductKind==='Game'&&batch.includes(p.ProductId)&&Array.isArray(p.LocalizedProperties)))
 }
}

export const sources={steam:steamPages,playstation:sonyPages,xbox:xboxPages}
