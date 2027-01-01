// Use the browser's actual poster order. Only repository code runs in this context.
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const code=['catalog','steam','api','awards','archive'].map(file=>readFileSync('public/'+file+'.js','utf8')).join('\n')
const data=runInNewContext(code+`
const offlineFile=false
function posterMarkup(name,urls,eager,frame){return {urls,frame}}
initCatalog()
;({
 records:awardRecords, votes:igdbVotes, updates:coverUpdates, fallbacks:coverFallbacks,
 games:allGames.map(g=>({id:g.id,name:g.name,year:Number(g.year)||0,urls:coverSources(g)})),
 posters:awardRecords.map(([name,year,id])=>({name,year,id,...awardPoster({name,id})}))
})
`)
process.stdout.write(JSON.stringify(data))
