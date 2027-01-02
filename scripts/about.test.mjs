import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,statSync} from 'node:fs'

const page=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8')
const about=page('about.html')

test('С главной, из мобильного меню и редактора доступны разделы о проекте',()=>{
 const index=page('index.html')
 for(const region of ['siteNav','homeFoot','editorFoot']){
   const content=index.match(new RegExp('(?:id|class)="'+region+'"[^>]*>([\\s\\S]*?)</(?:nav|footer)>'))
   assert.match(content?.[1]||'',/href="about\.html"/,region)
 }
 const ids=[...about.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])
 assert.equal(ids.length,new Set(ids).size)
 for(const [,id] of (index+about).matchAll(/href="about\.html#([^"]+)"/g))assert.ok(ids.includes(id),id)
 for(const [,href] of about.matchAll(/(?:href|src)="([^"]+)"/g)){
   if(href.startsWith('#'))assert.ok(ids.includes(href.slice(1)),href)
   else if(href!=='./'&&!href.startsWith('https://')){
     assert.ok(statSync(new URL('../public/'+href,import.meta.url)).isFile(),href)
   }
 }
})

test('Страница не загружает сторонние ресурсы и предупреждает о публичности обращения',()=>{
 assert.match(about,/default-src 'none'/)
 assert.match(about,/connect-src 'none'/)
 assert.doesNotMatch(about,/<(?:link|script|img)\b[^>]*(?:href|src)="(?:https?:)?\/\//i)
 const issue=about.indexOf('href="https://github.com/superhibiscus/TierStack/issues/new"')
 const notice=about.indexOf('Обращения на GitHub публичны')
 assert.ok(notice>=0&&notice<issue)
 assert.match(about.slice(issue,about.indexOf('>',issue)),/rel="noopener noreferrer"/)
})

test('Для изображений из Wikimedia Commons есть ссылки на страницы оригиналов и авторов',()=>{
 for(const file of ['catalog.js','archive.js']){
   for(const [,name] of page(file).matchAll(/wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?\w\/\w\w\/([^/"']+)/g)){
     assert.ok(about.includes('href="https://commons.wikimedia.org/wiki/File:'+name+'"'),name)
   }
 }
})
