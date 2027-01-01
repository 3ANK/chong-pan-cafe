const enc=new TextEncoder()
const digest=s=>crypto.subtle.digest('SHA-256',enc.encode(s))
const hash=async s=>Array.from(new Uint8Array(await digest(s)),n=>n.toString(16).padStart(2,'0')).join('')
const reply=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}})
export async function onRequest({request,env}){
 if(request.method!=='POST')return reply({},405)
 const match=/^Bearer ([a-f0-9]{24})\.([a-f0-9]{32})$/.exec(request.headers.get('authorization')||'')
 if(!match)return reply({},401)
 const day=new URL(request.url).searchParams.get('day')
 const start=Date.parse(day+'T00:00:00+07:00')
 if(!/^20\d\d-\d\d-\d\d$/.test(day)||!Number.isFinite(start)||start>Date.now())return reply({},400)
 let stage='access'
 try{
 const db=env.DB
 const key='cp12_'+await hash(match[1]),device=await hash(match[2])
 const get=k=>db.prepare('SELECT value FROM shop_settings WHERE key=?').bind(k).first('value')
 let slot=JSON.parse(await get(key)||'null')
 if(!slot)return reply({},401)
 if(!slot.device && slot.until>Date.now()){
 await db.prepare("UPDATE shop_settings SET value=json_set(value,'$.device',?) WHERE key=? AND json_extract(value,'$.device') IS NULL AND json_extract(value,'$.until')>?").bind(device,key,Date.now()).run()
 slot=JSON.parse(await get(key)||'null')
 }
 if(slot?.device!==device)return reply({},401)
 return readBranchSummary(env,start)
 }catch{return reply({stage},503)}
}

export async function readBranchSummary(env,start){
 let stage='config'
 try{
 const db=env.DB
 const get=k=>db.prepare('SELECT value FROM shop_settings WHERE key=?').bind(k).first('value')
 const {storeId}=JSON.parse(await get('loyverse_config'))
 if(!storeId)return reply({stage},503)
 stage='decrypt'
 let token=env.LOYVERSE_ACCESS_TOKEN
 if(!token){
 if(!env.SESSION_SECRET)return reply({},503)
 const v=JSON.parse(await get('loyverse_token_encrypted'))
 const aes=await crypto.subtle.importKey('raw',await digest('loyverse-token:'+env.SESSION_SECRET),{name:'AES-GCM'},false,['decrypt'])
 token=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(v.iv)},aes,new Uint8Array(v.data)))
 }
 // Loyverse filters receipts by created_at (server arrival), but Back Office reports
 // by receipt_date (POS creation time). Query from the requested day through now,
 // then classify each receipt by receipt_date so delayed offline POS uploads land
 // on the original business day instead of inflating the upload day.
 let cursor='',seen=new Set(),dayEnd=start+86400000,receivedUntil=Date.now()+1000
 const a={net:0,cash:0,qr:0,other:0,count:0,refunds:0}
 const cents=x=>{if(!Number.isFinite(x))throw Error();return Math.round(Math.abs(x)*100)}
 for(let i=0;i<30;i++){
 const q=new URLSearchParams({limit:'250',created_at_min:new Date(start).toISOString(),created_at_max:new Date(receivedUntil).toISOString(),store_id:storeId})
 if(cursor)q.set('cursor',cursor)
 stage='fetch'
 const r=await fetch('https://api.loyverse.com/v1.0/receipts?'+q,{headers:{Authorization:'Bearer '+token},redirect:'manual',signal:AbortSignal.timeout(12000)})
 if(!r.ok)return reply({upstream:r.status},r.status===429?429:502)
 stage='page'
 const page=await r.json()
 for(const b of page.receipts){
 stage='receipt'
 const t=Date.parse(b.receipt_date||b.created_at)
 if(!Number.isFinite(t)||!b.store_id||!b.receipt_number)throw Error()
 if(t<start||t>=dayEnd||b.store_id!==storeId||b.cancelled_at||seen.has(b.receipt_number))continue
 seen.add(b.receipt_number)
 if(!['REFUND','SALE'].includes(b.receipt_type))throw Error()
 const sign=b.receipt_type==='SALE'?1:-1
 a[sign===1?'count':'refunds']++
 stage='total'
 a.net+=sign*cents(b.total_money)
 stage='payments'
 for(const p of b.payments){
 const kind=p.type==='CASH'||p.name==='เงินสด'?'cash':/qr|พร้อมเพย์|โอน|promptpay/i.test(p.name)?'qr':'other'
 a[kind]+=sign*cents(p.money_amount)
 }
 }
 cursor=page.cursor
 if(!cursor){for(const k of ['net','cash','qr','other'])a[k]/=100;return reply({summary:a})}
 }
 }catch{return reply({stage},503)}
 return reply({},503)
}
