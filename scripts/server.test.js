import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readdirSync,readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {appServer} from '../server/http.js'

async function listen(t,store) {
  const server=appServer(store).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  return (path,options)=>fetch('http://127.0.0.1:'+server.address().port+path,options)
}
test('Публичные ресурсы и проверка готовности сервера',async t=>{
  const get=await listen(t)
  const home=await get('/')
  assert.equal(home.status,200)
  assert.match(home.headers.get('content-security-policy'),/script-src 'self'/)
  assert.equal(await home.text(),readFileSync('public/index.html','utf8'))
  assert.equal((await get('/',{headers:{'if-none-match':home.headers.get('etag')}})).status,304)
  assert.equal((await get('/',{method:'HEAD'})).status,200)
  assert.deepEqual(await (await get('/healthz')).json(),{ok:true})
  const paths=readdirSync('public',{recursive:true,withFileTypes:true}).filter(i=>i.isFile())
  for(const entry of paths){
    const path=entry.parentPath+'/'+entry.name
    const response=await get(path.slice(6))
    assert.equal(response.status,200,path)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),readFileSync(path),path)
  }
  t.diagnostic('Проверено '+paths.length+' публичных файлов')
})
test('Служебные файлы закрыты, размер и методы запросов ограничены',async t=>{
  const get=await listen(t)
  for(const path of ['/.env','/server/index.js','/render.yaml','/package.json','/.git/config','/node_modules/pg/package.json']){
    assert.equal((await get(path)).status,404)
  }
  const route='/api/boards/ABCDEFGHIJKLMN'
  assert.equal((await get(route,{method:'POST'})).status,405)
  assert.equal((await get(route,{method:'PUT',body:'x'.repeat(500001)})).status,413)
  assert.equal((await get(route)).status,503)
  assert.equal((await get('/api/search?q=a')).status,200)
  assert.equal((await get('/api/microsoft?q=a')).status,200)
})
test('Без DATABASE_URL рабочий сервер не хранит данные на временном диске',()=>{
  const result=spawnSync(process.execPath,['server/index.js'],{env:{...process.env,DATABASE_URL:''},timeout:5000})
  assert.equal(result.status,1)
  assert.match(result.stderr.toString(),/DATABASE_URL/)
})

test('Сервер изображений принимает только известные пути',async t=>{
  const get=await listen(t)
  for(const path of ['/media/unknown','/media/ms/not-an-image','/media/steam/wrong','/media/steam/12345678901']){
    assert.equal((await get(path)).status,404)
  }
})
