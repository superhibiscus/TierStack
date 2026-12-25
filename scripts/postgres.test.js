import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {openDatabase} from '../server/postgres.js'

const connection=process.env.TEST_DATABASE_URL
assert.ok(connection,'Set TEST_DATABASE_URL to a separate test database.')
const id=randomBytes(10).toString('base64url')
const key=randomBytes(24).toString('base64url')
let host,child
const board={mode:'ranks',title:'Тест сервера',items:[
  {id:'620',rank:'S',name:'Portal 2',year:'2011'},
  {id:'2050650',rank:null,name:'Resident Evil 4',year:'2023'}
]}
const call=(method,secret,body)=>fetch(host+'/api/boards/'+id,{
  method,headers:secret?{'X-TierStack-Key':'Bearer '+secret,'Content-Type':'application/json'}:{},
  body:body&&JSON.stringify(body),signal:AbortSignal.timeout(10000)
})
async function start(){
  const socket=createServer().listen(0,'127.0.0.1')
  await once(socket,'listening')
  const port=socket.address().port
  await new Promise(resolve=>socket.close(resolve))
  host='http://127.0.0.1:'+port
  child=spawn(process.execPath,['server/index.js'],{
    env:{...process.env,DATABASE_URL:connection,PORT:String(port)},stdio:['ignore','pipe','inherit']
  })
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Startup timeout')),30000)
    child.stdout.on('data',data=>{
      if(String(data).includes('ready on port')) { clearTimeout(timer);resolve() }
    })
    child.once('exit',()=>{clearTimeout(timer);reject(new Error('Startup failed'))})
  })
  assert.equal((await fetch(host+'/healthz')).status,200)
}
async function stop(){
  if(!child || child.exitCode!==null)return
  const exit=once(child,'exit')
  child.kill('SIGTERM')
  const [code]=await exit
  assert.equal(code,0)
}

test('Postgres · перезапуск, повтор записи, права гостей, конфликт, удаление',async t=>{
  t.after(stop)
  await start()
  const first={board,version:0}
  const create=await call('PUT',key,first)
  assert.equal(create.status,200)
  const result=await create.json()
  assert.equal(result.version,1)
  assert.equal((await call('GET')).status,404)
  assert.equal((await call('GET','q'.repeat(32))).status,404)
  await stop()
  await start()
  assert.deepEqual(await (await call('PUT',key,first)).json(),result)
  const author=await (await call('GET',key)).json()
  assert.equal(author.canEdit,true)
  assert.deepEqual(author.board,board)
  const saved=await call('PUT',key,{board,version:1,share:true})
  assert.equal((await saved.json()).version,2)
  const guest=await (await call('GET')).json()
  assert.equal(guest.canEdit,false)
  assert.deepEqual(guest.board.items,[board.items[0]])
  assert.ok(!JSON.stringify(guest).includes(key))
  assert.ok(!('owner' in guest))
  assert.equal((await call('DELETE')).status,403)
  assert.equal((await call('PUT','p'.repeat(32),{board,version:2})).status,403)
  const writes=await Promise.all(['Первая','Вторая'].map(title=>call('PUT',key,{version:2,board:{...board,title}})))
  assert.deepEqual(writes.map(r=>r.status).sort(),[200,409])
  const final=await (await call('GET')).json()
  assert.equal(final.version,3)
  assert.equal(final.board.title,writes[0].status===200?'Первая':'Вторая')
  const store=await openDatabase(connection)
  try {
    const row=await store.read(id)
    assert.notEqual(row.owner,key)
    assert.equal(await store.remove(id,{...row,version:2}),false)
  } finally {await store.close()}
  assert.equal((await call('DELETE',key)).status,200)
  assert.equal((await call('GET',key)).status,404)
})
