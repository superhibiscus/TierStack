'use strict';
// The global weekly revenue chart, filtered using the Steam tags and features of each game.
// context.country_code localizes store metadata. A top-level country_code would limit the ranking.
const storyQuery={
  context:{language:'english',country_code:'US'},
  data_request:{include_tag_count:20,include_release:true},
  page_count:100
}
const storyEndpoint='charts/story-week?input_json='+encodeURIComponent(JSON.stringify(storyQuery))
const weekSeconds=7*24*60*60
const chartPeriod=6*60*60*1000
const chartKey='ts:steam:story-week:v1'

// Offline copy of https://store.steampowered.com/charts/topsellers/global/2026-12-15
const steamSnapshot={start_date:1797292800,ranks:[
  [9,1086940],[12,1091500],[18,1174180],[28,1771300],[31,2358720],
  [32,3764200],[37,3321460],[39,3768760],[45,1903340],[46,4115450]
].map(([rank,appid])=>({rank,appid}))}

const storyRich=1742
const onlineTags=new Set([128,1754,1775,176981]) // MMO, MMORPG, PvP, Battle Royale
const networkFocus=new Set([3859,3843,3878]) // Multiplayer, Online Co-op, Competitive
function isStoryGame(item){
  if(item?.type!==0||item.item_type!==0||item.success!==1||item.release?.is_coming_soon)return false
  const modes=item.categories?.supported_player_categoryids
  if(!Array.isArray(modes)||!modes.includes(2)||modes.includes(20))return false
  if(!Array.isArray(item.tagids))return false
  const tags=item.tagids.slice(0,20)
  // Optional multiplayer is fine when the main experience is a single-player campaign.
  return tags.includes(storyRich)&&!tags.some((tag,i)=>onlineTags.has(tag)||(i<3&&networkFocus.has(tag)))
}

function steamLeaders(data,now=Date.now()){
  const start=data?.start_date
  if(!Number.isSafeInteger(start)||start<1609459200||(start+weekSeconds)*1000>now)return null
  if(!Array.isArray(data.ranks)||data.ranks.length>100)return null
  const ranks=[],ids=new Set(),places=new Set()
  for(const row of [...data.ranks].sort((a,b)=>a?.rank-b?.rank)){
    const {rank,appid,item}=row||{}
    if(!Number.isInteger(rank)||rank<1||rank>100||places.has(rank))continue
    if(!Number.isSafeInteger(appid)||ids.has(appid)||item?.id!==appid)continue
    if(!byId.get(String(appid))?.platforms.includes('s')||!isStoryGame(item))continue
    ids.add(appid)
    places.add(rank)
    // Cache just enough data to validate the filter again when the tab reloads.
    const {id,type,item_type,success,tagids}=item
    const {supported_player_categoryids}=item.categories
    ranks.push({rank,appid,item:{id,type,item_type,success,tagids,categories:{supported_player_categoryids}}})
    if(ranks.length===10)break
  }
  return ranks.length?{start_date:start,ranks}:null
}

// Steam publishes the chart weekly. Check sparingly, retry sooner if a request failed.
function steamFeed(){
  let chart=steamSnapshot,checked=0,failed=false,pending
  try{
    const cache=JSON.parse(sessionStorage.getItem(chartKey))
    const saved=steamLeaders(cache?.chart)
    if(saved&&saved.start_date>=chart.start_date&&Number.isSafeInteger(cache.checked)&&cache.checked>0&&cache.checked<=Date.now()){
      chart=saved
      checked=cache.checked
    }
  }catch{}
  return {
    get chart(){return chart},
    get failed(){return failed},
    get delay(){return Math.max(0,checked+(failed?15*60*1000:chartPeriod)-Date.now())},
    refresh(){
      if(pending)return pending
      if(this.delay)return Promise.resolve()
      const controller=new AbortController()
      const stop=setTimeout(()=>controller.abort(),10000)
      pending=(async()=>{
        try{
          const res=await fetch(storyEndpoint,{signal:controller.signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'})
          if(!res.ok)throw Error('Steam')
          const next=steamLeaders((await res.json()).response)
          if(!next||next.start_date<chart.start_date)throw Error('Steam')
          chart=next
          failed=false
        }catch{failed=true}
        finally{
          clearTimeout(stop)
          checked=Date.now()
          if(!failed){
            try{sessionStorage.setItem(chartKey,JSON.stringify({chart,checked}))}catch{}
          }
        }
      })().finally(()=>{pending=null})
      return pending
    }
  }
}
