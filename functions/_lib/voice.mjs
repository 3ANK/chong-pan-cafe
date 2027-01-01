// Browser entry point, called only inside the authenticated admin block.
export async function voice(req, db, env, {body,menu,eggPrice,eggEligibleCategories,fail,json,syncLoyverse}, actor){
 if(req.headers.get('Origin')!==new URL(req.url).origin || req.headers.get('X-Voice-POS')!=='1')return fail('กรุณาเปิดจากเว็บร้าน',403)
 return processVoice(await body(req),db,env,{menu,eggPrice,eggEligibleCategories,fail,json,syncLoyverse},actor)
}

// Shared by authenticated admin and signed, paid-only watch requests.
export async function processVoice(d,db,env,{menu,eggPrice,eggEligibleCategories,fail,json,syncLoyverse},actor){
 if(!d||typeof d.key!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(d.key)||!['queue','paid'].includes(d.mode)||!['cash','qr'].includes(d.method)||!Array.isArray(d.rows)||!d.rows.length||d.rows.length>35)return fail('ตรวจข้อมูลรายการ')
 const paid=d.mode==='paid', key=d.key, user='voice-counter'
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([d.mode,d.method,d.rows])))
 const fingerprint=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
 const lookup=()=>db.prepare('SELECT id,request_key,total,status,payment_status FROM orders WHERE id=? AND line_user_id=?').bind(key,user).first()
 const report=async o=>{
  if(o.request_key!==fingerprint+'-'+key)return fail('ออเดอร์นี้ถูกบันทึกแล้วด้วยข้อมูลอื่น เปิดหลังบ้านเพื่อตรวจสอบ',409)
  const sync=await db.prepare('SELECT status,receipt_number FROM loyverse_sync WHERE order_id=?').bind(key).first()
  return json({saved:true,id:key,total:o.total,status:o.status,payment:o.payment_status,sync:sync?.status||'',receipt:sync?.receipt_number||''})
 }
 const prior=await lookup()
 if(prior)return report(prior)
 const config=await menu(db,env)
 if(!config.shopEnabled)return fail('ร้านยังปิดรับออเดอร์',409)
 const lines=[]
 let total=0
 for(const row of d.rows){
  if(!Array.isArray(row)||row.length!==5)return fail('ข้อมูลไม่ครบ')
  const [name,price,egg,qty,note]=row
  const matches=config.products.filter(p=>p.name.trim()===name&&p.available)
  if(matches.length!==1||matches[0].price!==price||!(price>0))return fail('ตรวจชื่อ ราคา หรือสถานะขายในร้าน · '+String(name).slice(0,90),409)
  const p=matches[0]
  if(!Number.isInteger(qty)||qty<1||qty>20||typeof note!=='string'||note.length>140||/[\x00-\x1f\u202a-\u202e]/.test(note)||!['','fried','omelet','creamy','century'].includes(egg)||(egg&&!eggEligibleCategories.has(p.category)))return fail('ตรวจจำนวน ไข่ หรือหมายเหตุ · '+name)
  const extra=egg?eggPrice(egg):0
  const pair=!extra?(p.id==='30'&&price===15?25:['31','32'].includes(p.id)&&price===20?35:0):0
  total+=pair?Math.floor(qty/2)*pair+qty%2*price:qty*(price+extra)
  lines.push({id:p.id,name,price,egg,qty,note,extra})
 }
 if(total<=0||total>200000)return fail('ยอดเกินกำหนด')
 if(d.action==='preview')return json({lines,total})
 if(d.action!=='save'||d.total!==total||d.confirmation!==(paid?'received-and-completed':'pending'))return fail('ตรวจยอดและยืนยันอีกครั้ง',409)
 const sql=(q,...a)=>db.prepare(q).bind(...a)
 try{
  await db.batch([
   sql('INSERT OR IGNORE INTO members(line_user_id,display_name) VALUES(?,?)',user,'Voice POS · หน้าร้าน'),
   sql(`INSERT INTO orders(id,request_key,line_user_id,display_name,fulfillment,delivery_address,note,total,points_used,status,payment_method,payment_status,completed_at)
   VALUES(?,?,?,?,'pickup','','Voice POS',?,0,?,?,?,CASE WHEN ?=1 THEN CURRENT_TIMESTAMP ELSE NULL END)`,key,fingerprint+'-'+key,user,'หน้าร้าน · '+String(actor.name||'Voice POS').slice(0,50),total,paid?'completed':'pending',d.method,paid?'verified':'unpaid',paid?1:0),
   ...lines.map(i=>sql("INSERT INTO order_items(id,order_id,catalog_id,name,unit_price,egg_price,qty,sweetness,egg,egg_qty,note) VALUES(?,?,?,?,?,?,?,'',?,?,?)",crypto.randomUUID(),key,i.id,i.name,i.price,i.extra,i.qty,i.egg,i.egg?1:0,i.note))
  ])
 }catch(err){const old=await lookup();if(old)return report(old);throw err}
 if(paid)await syncLoyverse(db,env,key).catch(()=>{})
 return report(await lookup())
}
