// Regenerate the static policy after editing an inline script in index.html.
// Never add unsafe-inline to script-src. The file:// build has its own hashes.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'

function hashes(html,pattern){
 return Array.from(html.matchAll(pattern),([,body])=>{
   const digest=createHash('sha256').update(body.replace(/\r\n?/g,'\n')).digest('base64')
   return "'sha256-"+digest+"'"
 }).join(' ')
}

export function securePage(html,standalone=false){
 const scripts=hashes(html,/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)
 const styles=standalone?hashes(html,/<style>([\s\S]*?)<\/style>/gi):"'self'"
 const policy=[
   "default-src 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
   'script-src '+(standalone?'':"'self' ")+scripts, "script-src-attr 'none'",
   'style-src '+styles, "style-src-attr 'unsafe-inline'",
   'font-src '+(standalone?'data:':"'self'"),
   'img-src '+(standalone?'data:':"'self'")+' https://shared.akamai.steamstatic.com https://store-images.s-microsoft.com https://store.playstation.com https://image.api.playstation.com https://upload.wikimedia.org https://thumb.wikimedia.org https://images.igdb.com https://img.itch.zone https://assets.thegameawards.com',
   standalone?"connect-src 'none'":"connect-src 'self' https://displaycatalog.mp.microsoft.com https://store.playstation.com"
 ].join('; ')
 const tag=/<meta http-equiv="Content-Security-Policy" content="[^"]*">/
 if(!scripts||!styles||!tag.test(html))throw Error('Missing CSP tag or inline content')
 return html.replace(tag,'<meta http-equiv="Content-Security-Policy" content="'+policy+'">')
}

if(import.meta.main){
 const index=new URL('../public/index.html',import.meta.url)
 writeFileSync(index,securePage(readFileSync(index,'utf8')))
}
