// Build an optional file:// copy that never needs a local server.
import {readFileSync as file,writeFileSync as write} from 'node:fs'
import {securePage} from './csp.mjs'
const root='public/'
const read=p=>file(root+p,'utf8')
const embed=(p,type='image/webp')=>'data:'+type+';base64,'+file(root+p,'base64')
const page=read('index.html').replace(/<link rel="preload"[^>]+>/g,'')
 .replaceAll('href="about.html','href="https://tierstack.onrender.com/about.html')
 .replace(/(?:logo|favicon)\.svg/g,name=>embed(name,'image/svg+xml')).replace('href="pad.webp"','href="'+embed('pad.webp')+'"')
const styles=read('style.css').replace(/fonts\/[\w-]+\.woff2/g,name=>embed(name,'font/woff2')).replace('url(wave.svg)','url('+embed('wave.svg','image/svg+xml')+')')
const games=JSON.parse(read('catalog.js').slice('const catalog = '.length).trim().slice(0,-1))
for(const game of games){
 game.art=embed('covers/'+game.id+'.webp')
 if(/^\d+$/.test(game.id)||game.hasBanner)game.banner=embed('banners/'+game.id+'.webp')
}
function inline(s){
 return '<script>'+s.replaceAll('</script','<\\/script')+'</script>'
}
const copy=page.replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+styles+'</style>')
 .replace('<script src="app.js" defer></script>','<script src="catalog.js" defer></script><script src="steam.js" defer></script><script src="links.js" defer></script><script src="awards.js" defer></script><script src="archive.js" defer></script>$&')
 .replace(/(<script src="api\.js" defer>[\s\S]*?)(<\/head>)([\s\S]*?)(<\/body>)/,"$2$3$1$4")
 .replace(/<script src="([^"]+)" defer><\/script>/g,(_,name)=>{
   if(name==='catalog.js')return inline('const catalog='+JSON.stringify(games))
   let s=read(name)
   if(name==='archive.js')s=s.replace(/posters\/[a-z-]+\.svg/g,path=>embed(path,'image/svg+xml'))
   if(name==='app.js')s=s.replace("const offlineFile=location.protocol==='file:'","const offlineFile=true")
   if(name==='api.js')s=s.replace(/const coverURL=.+/,'const coverURL=g=>g.local?g.art:byId.get(g.coverId||g.id)?.art||directCover(g)')
   return inline(s)
 })
write(process.argv[2]||"TierStack.html","<!-- "+(read("fonts/OFL.txt")+"\n"+read("fonts/unbounded-OFL.txt")+"\n"+read("playstation-titles-license.txt")).replaceAll("--","–")+" -->\n"+securePage(copy,true))
