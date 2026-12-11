// تخزين البريميوم + واجهة HTTP صغيرة بيسأل عنها التطبيق.
//   GET /premium/<معرّف_ديسكورد>  ->  {"premium":true,"until":1790000000000|null}
//
// متغيرات البيئة:
//   PREMIUM_FILE  مسار ملف التخزين (الافتراضي premium.json جنب البوت)
//   PORT          منفذ واجهة HTTP (الافتراضي 3000)

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');

const FILE = process.env.PREMIUM_FILE || path.join(__dirname, 'premium.json');
let data = {}; // { [userId]: { until: ms|null, by: string, at: ms } }

function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (j && typeof j === 'object') data = j;
  } catch {
    data = {};
  }
}

function save() {
  try {
    fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('ماقدرتش أحفظ ملف البريميوم:', e.message);
  }
}

/** days = عدد الأيام، أو null/undefined = دائم. لو الشخص عنده اشتراك فعّال، المدة بتتضاف عليه. */
function grant(id, days, by) {
  const now = Date.now();
  const cur = data[id];
  let until = null;
  if (days) {
    const base = cur && cur.until && cur.until > now ? cur.until : now;
    until = base + days * 86400000;
  }
  data[id] = { until, by, at: now };
  save();
  return data[id];
}

function revoke(id) {
  const had = Boolean(data[id]);
  delete data[id];
  save();
  return had;
}

function status(id) {
  const e = data[id];
  if (!e) return { premium: false, until: null };
  if (e.until && e.until <= Date.now()) return { premium: false, until: e.until };
  return { premium: true, until: e.until };
}

function list() {
  return Object.entries(data)
    .map(([id, e]) => ({ id, ...e, active: status(id).premium }))
    .sort((a, b) => b.at - a.at);
}

// ── أكواد التفعيل الموقّعة ──
// الكود مربوط بمعرّف الشخص ومدته، وموقّع بمفتاح سري (PREMIUM_PRIVATE_KEY). التطبيق بيتحقق منه من غير نت أو استضافة.
function privateKey() {
  const raw = (process.env.PREMIUM_PRIVATE_KEY || '').trim();
  if (!raw) return null;
  return crypto.createPrivateKey({ key: Buffer.from(raw, 'base64'), format: 'der', type: 'pkcs8' });
}

/** untilMs = وقت الانتهاء بالمللي ثانية، أو null/0 = دائم. بيرجّع null لو المفتاح مش متظبط. */
function makeCode(id, untilMs) {
  const key = privateKey();
  if (!key) return null;
  const payload = Buffer.alloc(17);
  payload[0] = 1;
  payload.writeBigUInt64BE(BigInt(id), 1);
  payload.writeBigUInt64BE(BigInt(untilMs || 0), 9);
  const sig = crypto.sign('sha256', payload, key);
  return 'AURA-' + Buffer.concat([payload, sig]).toString('base64url');
}

function startServer(port) {
  const server = http.createServer((req, res) => {
    const m = /^\/premium\/(\d{5,25})$/.exec((req.url || '').split('?')[0]);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET' && m) {
      res.end(JSON.stringify(status(m[1])));
    } else if (req.url === '/' || req.url === '/health') {
      res.end('{"ok":true}');
    } else {
      res.statusCode = 404;
      res.end('{"error":"not found"}');
    }
  });
  server.listen(port, () => console.log(`واجهة البريميوم على المنفذ ${port}`));
  return server;
}

module.exports = { load, grant, revoke, status, list, startServer, makeCode };
