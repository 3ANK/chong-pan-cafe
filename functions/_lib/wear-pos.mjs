import {processVoice} from './voice.mjs'
import {readBranchSummary} from '../counter-summary.js'

const encoder = new TextEncoder()
const decode = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const keyName = 'wear_pos:SM-R940'

// The private signing key stays in Android Keystore. The owner registers only
// its public SPKI in shop_settings. Removing the row revokes this device.
async function verify(db, stamp, signature, raw) {
  const entry = await db.prepare('SELECT value FROM shop_settings WHERE key=?')
    .bind(keyName).first('value')
  if (!entry) return null
  const device = JSON.parse(entry)
  if (device.enabled !== true || !device.spki) return null
  const key = await crypto.subtle.importKey('spki', decode(device.spki),
    {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'}, false, ['verify'])
  const data = encoder.encode('chongpan/wear-pos/v1\n' + stamp + '\n' + raw)
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(signature),data)) return null
  return device
}

export async function watchPos(request, env, services) {
  const {fail,json} = services
  if (request.method !== 'POST') return fail('POST required',405)
  if (new URL(request.url).hostname !== 'chongpan-ordering-v2.pages.dev' ||
      request.headers.has('Origin')) return fail('เฉพาะนาฬิกาที่ผูกไว้',403)
  const stamp = request.headers.get('X-Wear-Time') || ''
  const signature = request.headers.get('X-Wear-Signature') || ''
  if (!/^\d{13}$/.test(stamp) || !/^[A-Za-z0-9+/]{342}==$/.test(signature)) return fail('นาฬิกายังไม่ได้ผูก',401)
  if (Math.abs(Date.now()-Number(stamp)) > 180000) return fail('ตรวจเวลาในนาฬิกา',401)
  const size = Number(request.headers.get('content-length'))
  if (!Number.isInteger(size) || size < 1 || size > 24000) return fail('ขนาดรายการไม่ถูกต้อง',413)
  const raw = await request.text()
  if (encoder.encode(raw).length !== size) return fail('ข้อมูลไม่ครบ')
  const db = env.DB
  const device = await verify(db,stamp,signature,raw)
  if (!device) return fail('นาฬิกายังไม่ได้ผูกหรือถูกยกเลิกสิทธิ์',403)
  let d
  try { d = JSON.parse(raw) } catch { return fail('ข้อมูลไม่ถูกต้อง') }
  if (d?.action === 'today' && device.today === true) {
    const day = new Date(Date.now()+7*3600000).toISOString().slice(0,10)
    const response = await readBranchSummary(env,Date.parse(day+'T00:00:00+07:00'))
    if (!response.ok) return fail('โหลดรายได้ไม่ได้',response.status)
    const {summary} = await response.json()
    return json({day,net:summary.net})
  }
  if (device.sale !== true || d?.mode !== 'paid' || !['cash','qr'].includes(d.method) ||
      !['preview','save'].includes(d.action)) return fail('คำสั่งไม่ถูกต้อง',403)
  // A retry must use the same UUID. processVoice checks the stored fingerprint
  // before any insert and checks the live menu again at confirmation.
  const actor = {name:'Galaxy Watch6'}
  const preview = await processVoice({...d,action:'preview'},db,env,services,actor)
  if (!preview.ok) return preview
  const info = await preview.json()
  if (info.saved) return json(info)
  const setting = await db.prepare('SELECT value FROM shop_settings WHERE key=?')
    .bind('loyverse_config').first('value')
  const config = JSON.parse(setting || '{}')
  if (!config.enabled || !config.storeId || !(d.method==='cash'?config.cashId:config.qrId))
    return fail('ตรวจการเชื่อมต่อหรือวิธีรับเงิน Loyverse',409)
  if (info.lines.some(line=>!config.mappings?.[line.id]))
    return fail('พบเมนูที่ยังไม่ผูกกับ Loyverse',409)
  if (d.action === 'preview') return json(info)
  if (d.confirmation !== 'received-and-completed' || d.total !== info.total)
    return fail('ตรวจยอดและยืนยันอีกครั้ง',409)
  return processVoice(d,db,env,services,actor)
}
