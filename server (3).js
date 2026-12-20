'use strict';
/* =====================================================================
   Force, Motion and Energy - class server (no packages needed)
   - serves the lessons (public/ folder)
   - gives each student ONE lifetime PIN (until the teacher taps Take back)
   - keeps the teacher password, PIN secret and class list PRIVATE
   - saves PINs permanently (GitHub storage, or a Render disk) so they survive restarts
   ===================================================================== */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const CONFIG = require('./class-config.js');

const PORT = process.env.PORT || 3000;
const TEACHER_PASSWORD = process.env.TEACHER_PASSWORD || '';
const SECRET = process.env.PIN_SECRET || (TEACHER_PASSWORD ? 'derived|' + TEACHER_PASSWORD : crypto.randomBytes(32).toString('hex'));
const PUBLIC = path.join(__dirname, 'public');

if (!TEACHER_PASSWORD) console.warn('WARNING: TEACHER_PASSWORD is not set. Teacher login is disabled until you set it in Render > Environment.');
if (!process.env.PIN_SECRET) console.warn('WARNING: PIN_SECRET is not set. Add it in Render > Environment. Do not change it later, or every PIN changes.');

// ---------- helpers ----------
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const keyOf = st => (norm(st.section) + '__' + norm(st.name)).replace(/[.$#\[\]\/\s]+/g, '_');
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const STUDENTS = (CONFIG.STUDENTS || []).map(s => ({
  name: s.name, section: s.section || '', key: keyOf(s),
  blockedLessons: (s.blockedLessons || []).map(Number),
  blockedTopics: (s.blockedTopics || []).map(String)
}));
const BY_KEY = new Map();
STUDENTS.forEach(s => { if (BY_KEY.has(s.key)) console.warn('WARNING: duplicate student (same name and section): ' + s.name); BY_KEY.set(s.key, s); });

function extrasFor(st) {
  return (CONFIG.EXTRA_QUESTIONS || []).filter(e =>
    (e.students || []).map(norm).indexOf(norm(st.name)) >= 0 || (e.sections || []).map(norm).indexOf(norm(st.section)) >= 0
  ).map(e => ({ topic: e.topic, type: e.type || 'mc', q: e.q, right: e.right, wrongs: e.wrongs, a: e.a, why: e.why }));
}
const userView = st => ({ name: st.name, section: st.section, blockedLessons: st.blockedLessons, blockedTopics: st.blockedTopics, extras: extrasFor(st) });

// ---------- permanent storage ----------
// DB.students[key] = { ver, given, claim, used, last }
//   ver   : goes up by 1 every time the teacher taps Take back (old PIN + old logins stop working)
//   given : time the teacher gave the PIN (null = no PIN)
//   claim : fingerprint of the device that was shown the PIN
//   used  : time of the first successful login (after this the PIN is never shown on any screen again)
//   last  : time of the latest login
const GH_TOKEN = process.env.GITHUB_TOKEN || '', GH_REPO = process.env.GITHUB_REPO || '';
const GH_BRANCH = process.env.GITHUB_BRANCH || 'main', GH_PATH = process.env.GITHUB_PATH || 'fme-state.json';
const GH_API = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, '');
const DATA_FILE = process.env.DATA_FILE || '';
const MODE = DATA_FILE ? 'file' : (GH_TOKEN && GH_REPO ? 'github' : 'memory');

let DB = { students: {} };
let storeReady = MODE !== 'github', storeOk = true;
const rec = key => DB.students[key] || (DB.students[key] = { ver: 0, given: null, claim: null, used: null, last: null });

function fileSave() {
  try { fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true }); fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(DB)); fs.renameSync(DATA_FILE + '.tmp', DATA_FILE); storeOk = true; }
  catch (e) { storeOk = false; console.warn('Could not save to ' + DATA_FILE + ': ' + e.message); }
  return storeOk;
}
let ghSha = null, ghDirty = false, ghBusy = null, ghTimer = null;
function ghReq(method, body) {
  const url = GH_API + '/repos/' + GH_REPO + '/contents/' + GH_PATH.split('/').map(encodeURIComponent).join('/') + (method === 'GET' ? '?ref=' + encodeURIComponent(GH_BRANCH) : '');
  return fetch(url, { method, body: body ? JSON.stringify(body) : undefined, headers: {
    Authorization: 'Bearer ' + GH_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'fme-class', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' } });
}
async function ghLoad() {
  try {
    const r = await ghReq('GET');
    if (r.status === 404) { storeReady = true; storeOk = true; console.log('GitHub storage: starting with an empty file.'); return; }
    if (!r.ok) throw new Error('GitHub answered ' + r.status);
    const j = await r.json(); ghSha = j.sha;
    const d = JSON.parse(Buffer.from(j.content, 'base64').toString('utf8'));
    DB = d && d.students ? d : { students: {} }; storeReady = true; storeOk = true;
    console.log('GitHub storage loaded (' + Object.keys(DB.students).length + ' student records).');
  } catch (e) { storeOk = false; console.warn('Storage not ready yet: ' + e.message + ' (retrying in 5 s)'); setTimeout(ghLoad, 5000); }
}
function ghFlush() {
  if (ghBusy) return ghBusy;
  ghBusy = (async () => {
    let ok = true;
    try {
      for (let i = 0; i < 4 && ghDirty; i++) {
        ghDirty = false;
        const r = await ghReq('PUT', { message: 'fme state', content: Buffer.from(JSON.stringify(DB)).toString('base64'), sha: ghSha || undefined, branch: GH_BRANCH });
        if (r.status === 409 || r.status === 422) {                 // file changed elsewhere: fetch its version and try again
          const g = await ghReq('GET'); if (g.ok) ghSha = (await g.json()).sha; else ghSha = null;
          ghDirty = true; continue;
        }
        if (!r.ok) { ghDirty = true; ok = false; console.warn('GitHub save failed: ' + r.status); break; }
        ghSha = (await r.json()).content.sha;
      }
    } catch (e) { ghDirty = true; ok = false; console.warn('GitHub save failed: ' + e.message); }
    storeOk = ok && !ghDirty;
    if (!storeOk) { clearTimeout(ghTimer); ghTimer = setTimeout(ghFlush, 15000); }
    return storeOk;
  })().finally(() => { ghBusy = null; });
  return ghBusy;
}
function changed() {                       // something changed: save soon
  if (MODE === 'file') fileSave();
  else if (MODE === 'github') { ghDirty = true; clearTimeout(ghTimer); ghTimer = setTimeout(ghFlush, 1500); }
}
async function savedNow() {                // something important changed: save and wait
  if (MODE === 'file') return fileSave();
  if (MODE === 'github') { clearTimeout(ghTimer); ghDirty = true; return await ghFlush(); }
  return false;                            // memory only: not permanent
}
if (MODE === 'file') { try { const d = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); if (d && d.students) DB = d; } catch (e) {} }
if (MODE === 'github') ghLoad();
console.log('Storage mode: ' + MODE + (MODE === 'memory' ? '  (PINs are forgotten when the server sleeps or restarts - see README step 3)' : ''));

// ---------- PINs and tokens ----------
// The PIN is worked out from the private secret + the student + the take-back counter.
// It never changes by itself; Take back changes it.
const hmac = msg => crypto.createHmac('sha256', SECRET).update(msg).digest();
const pinFor = key => String(100000 + (hmac('pin|' + key + '|' + rec(key).ver).readUInt32BE(0) % 900000));

// ---------- the OFFLINE PIN: a second, static PIN (8 digits) that a device can check by itself, with no internet ----------
// Like the online PIN it never changes by itself; Take back changes both.
const offPinFor = key => String(10000000 + (hmac('offpin|' + key + '|' + rec(key).ver).readUInt32BE(0) % 90000000));
const PACK_ITER = 100000;
const PACK_SALT = hmac('packsalt').slice(0, 16).toString('hex');
const sha256b = b => crypto.createHash('sha256').update(b).digest();
const packCache = new Map();          // key -> { ver, entry, t }
let packBuilding = null;
const pbkdf2p = (pin, salt) => new Promise((res, rej) => crypto.pbkdf2(pin, salt, PACK_ITER, 32, 'sha256', (e, k) => e ? rej(e) : res(k)));
// One entry per student who was given a PIN: hashed name, salt, verifier, and the student's login (token + locks + extras)
// locked with a key made from the OFFLINE PIN. Without the PIN the entry is unreadable.
async function packEntry(st) {
  const r = rec(st.key), c = packCache.get(st.key);
  if (c && c.ver === r.ver && Date.now() - c.t < 20 * 86400000) return c.entry;
  const salt = hmac('offsalt|' + st.key + '|' + r.ver).slice(0, 16);
  const K = await pbkdf2p(offPinFor(st.key), salt);
  const V = sha256b(Buffer.concat([Buffer.from([1]), K])).toString('hex');
  const E = sha256b(Buffer.concat([Buffer.from([2]), K]));
  const plain = Buffer.from(JSON.stringify({ token: sign({ r: 's', k: st.key, v: r.ver, e: Date.now() + 400 * 86400000 }), user: userView(st) }), 'utf8');
  const out = Buffer.alloc(plain.length);
  for (let i = 0; i * 32 < plain.length; i++) {
    const ctr = Buffer.alloc(4); ctr.writeUInt32BE(i);
    const ks = crypto.createHmac('sha256', E).update(ctr).digest();
    for (let j = 0; j < 32 && i * 32 + j < plain.length; j++) out[i * 32 + j] = plain[i * 32 + j] ^ ks[j];
  }
  const entry = { k: sha256b(Buffer.from(PACK_SALT + '|' + norm(st.name), 'utf8')).toString('hex'), s: salt.toString('hex'), v: V, c: out.toString('base64') };
  packCache.set(st.key, { ver: r.ver, entry, t: Date.now() });
  return entry;
}
function buildPack() {
  if (packBuilding) return packBuilding;
  packBuilding = (async () => {
    const list = STUDENTS.filter(s => rec(s.key).given);
    const entries = await Promise.all(list.map(packEntry));
    return { v: 1, gs: PACK_SALT, iter: PACK_ITER, at: Date.now(), entries };
  })().finally(() => { packBuilding = null; });
  return packBuilding;
}
const warmPack = () => { if (storeReady) buildPack().catch(() => {}); };
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
}
function verifyToken(tok) {
  if (!tok || tok.indexOf('.') < 0) return null;
  const [body, sig] = tok.split('.');
  const exp = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(String(sig)), b = Buffer.from(exp);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString()); } catch (e) { return null; }
}
const bearer = req => { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? h.slice(7) : ''; };
function authStudent(req) {
  const p = verifyToken(bearer(req)); if (!p || p.r !== 's' || !(p.e > Date.now())) return null;
  const st = BY_KEY.get(p.k); return st && rec(p.k).ver === p.v ? st : null;
}
const authTeacher = req => { const p = verifyToken(bearer(req)); return !!(p && p.r === 't' && p.e > Date.now()); };
const safeEq = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());

// ---------- brute-force protection (gets stricter every time) ----------
const LIM = new Map(), LOCKS = [60, 300, 1800, 3600];
const lockedFor = k => { const l = LIM.get(k); return l && l.until > Date.now() ? Math.ceil((l.until - Date.now()) / 1000) : 0; };
function failed(k, max) {
  const l = LIM.get(k) || { fails: 0, strikes: 0, until: 0, total: 0 };
  l.total++;
  if (++l.fails >= (max || 5)) { l.fails = 0; l.until = Date.now() + LOCKS[Math.min(l.strikes++, LOCKS.length - 1)] * 1000; }
  LIM.set(k, l);
}
const wrongTries = key => (LIM.get('s|' + key) || {}).total || 0;
const clientIp = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

// ---------- web helpers ----------
const volatile = { requests: {} };           // PIN requests (only needed for a few minutes)
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(obj));
}
const fail = (res, code, msg, c) => send(res, code, { error: msg, code: c || 'error' });
const starting = res => fail(res, 503, 'The server is still starting. Please try again in a few seconds.', 'starting');
function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = ''; req.on('data', c => { d += c; if (d.length > 50000) { reject(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { resolve({}); } });
    req.on('error', reject);
  });
}
function stateOf(s) {                        // none | requested | given | claimed | used
  const r = rec(s.key);
  if (r.used) return 'used';
  if (r.given) return r.claim ? 'claimed' : 'given';
  return volatile.requests[s.key] ? 'requested' : 'none';
}

// ---------- API ----------
async function api(req, res, u) {
  const p = u.pathname, m = req.method;
  if (p === '/api/health') return send(res, 200, { ok: true, storage: MODE, ready: storeReady });

  // The student types their own full name. No list of names is ever shown or sent.
  if (p === '/api/find' && m === 'POST') {
    const b = await readBody(req), ipk = 'ip|' + clientIp(req);
    const wait = lockedFor(ipk);
    if (wait) return fail(res, 429, 'Too many tries from this device. Please wait ' + Math.ceil(wait / 60) + ' minute(s).', 'locked');
    const n = norm(b.name);
    let hits = n ? STUDENTS.filter(s => norm(s.name) === n) : [];
    if (hits.length > 1 && b.section) hits = hits.filter(s => norm(s.section) === norm(b.section));
    if (!hits.length) { failed(ipk, 60); return fail(res, 404, 'No enrolled student has that name. Type your full name exactly as your teacher enrolled it.', 'not_found'); }
    if (hits.length > 1) return send(res, 200, { needSection: true });
    return send(res, 200, { id: hits[0].key, name: hits[0].name });
  }

  if (p === '/api/request' && m === 'POST') {
    if (!storeReady) return starting(res);
    const b = await readBody(req), st = BY_KEY.get(String(b.id || '')), nonce = String(b.nonce || '');
    if (!st) return fail(res, 404, 'Student not found.', 'no_student');
    if (nonce.length < 8 || nonce.length > 80) return fail(res, 400, 'Bad request.', 'bad');
    if (rec(st.key).used) return send(res, 200, { state: 'issued' });     // already has a PIN: nothing to request
    const r = volatile.requests[st.key] || (volatile.requests[st.key] = { t: Date.now(), nonces: [] });
    if (r.nonces.indexOf(nonce) < 0) { r.nonces.push(nonce); if (r.nonces.length > 5) r.nonces.shift(); }
    return send(res, 200, { state: rec(st.key).given ? 'given' : 'requested' });
  }

  // The offline pack: saved by devices while they are online, so the OFFLINE PIN can be checked with no internet.
  if (p === '/api/offline-pack' && m === 'GET') {
    if (!storeReady) return starting(res);
    return send(res, 200, await buildPack());
  }

  // The PIN is shown to ONE device only (the first one that asks after the teacher gives it).
  if (p === '/api/pin-status' && m === 'GET') {
    if (!storeReady) return starting(res);
    const st = BY_KEY.get(String(u.searchParams.get('id') || '')), nonce = String(u.searchParams.get('nonce') || '');
    if (!st) return fail(res, 404, 'Student not found.', 'no_student');
    const r = rec(st.key), vr = volatile.requests[st.key], h = sha(nonce);
    if (r.used) return send(res, 200, { state: 'issued' });
    const known = (vr && vr.nonces.indexOf(nonce) >= 0) || (r.claim && r.claim === h);
    if (!known) return fail(res, 404, 'Please request the PIN again.', 'no_request');
    if (!r.given) return send(res, 200, { state: 'requested' });
    if (!r.claim) { r.claim = h; await savedNow(); }          // remember which device was shown the PIN before showing it
    if (r.claim === h) return send(res, 200, { state: 'given', pin: pinFor(st.key), offPin: offPinFor(st.key) });
    return send(res, 200, { state: 'taken' });
  }

  if (p === '/api/login' && m === 'POST') {
    if (!storeReady) return starting(res);
    const b = await readBody(req), st = BY_KEY.get(String(b.id || ''));
    if (!st) return fail(res, 404, 'Student not found.', 'no_student');
    const wait = lockedFor('s|' + st.key);
    if (wait) return fail(res, 429, 'Too many wrong tries. Please wait ' + (wait >= 120 ? Math.ceil(wait / 60) + ' minutes' : wait + ' seconds') + '.', 'locked');
    const r = rec(st.key);
    if (!r.given) return fail(res, 403, 'You do not have a PIN yet. Tap Request PIN and ask your teacher to give it.', 'not_given');
    if (!safeEq(String(b.pin || '').trim(), pinFor(st.key))) { failed('s|' + st.key); return fail(res, 401, 'Wrong PIN. Please try again.', 'wrong_pin'); }
    LIM.delete('s|' + st.key);
    const first = !r.used; r.last = Date.now(); if (first) r.used = r.last;
    if (first) await savedNow(); else changed();                // the first login closes the 'show PIN' window: save it right away
    delete volatile.requests[st.key];
    return send(res, 200, { token: sign({ r: 's', k: st.key, v: r.ver, e: Date.now() + 400 * 86400000 }), user: userView(st) });
  }

  if (p === '/api/me' && m === 'GET') {
    if (!storeReady) return starting(res);
    const st = authStudent(req);
    if (!st) return fail(res, 401, 'Your PIN is no longer valid. Please request a new one.', 'expired');
    return send(res, 200, { user: userView(st) });
  }

  if (p === '/api/teacher/login' && m === 'POST') {
    const b = await readBody(req);
    if (!TEACHER_PASSWORD) return fail(res, 503, 'No teacher password is set yet. In Render, open your service > Environment, add TEACHER_PASSWORD, and save.', 'not_configured');
    const wait = lockedFor('teacher');
    if (wait) return fail(res, 429, 'Too many wrong tries. Please wait ' + (wait >= 120 ? Math.ceil(wait / 60) + ' minutes' : wait + ' seconds') + '.', 'locked');
    if (!safeEq(b.password || '', TEACHER_PASSWORD)) { failed('teacher'); return fail(res, 401, 'Wrong password.', 'wrong_password'); }
    LIM.delete('teacher');
    return send(res, 200, { token: sign({ r: 't', e: Date.now() + 12 * 3600 * 1000 }) });
  }

  if (p.startsWith('/api/teacher/')) {
    if (!authTeacher(req)) return fail(res, 401, 'Teacher session ended. Please log in again.', 'expired');
    if (!storeReady) return starting(res);

    if (p === '/api/teacher/overview' && m === 'GET') {
      return send(res, 200, {
        storage: { mode: MODE, ok: storeOk },
        students: STUDENTS.map(s => {
          const r = rec(s.key), state = stateOf(s), vr = volatile.requests[s.key];
          return { id: s.key, name: s.name, section: s.section, state, pin: r.given ? pinFor(s.key) : null, offPin: r.given ? offPinFor(s.key) : null,
                   requestedAt: vr ? vr.t : null, lastLogin: r.last, wrong: wrongTries(s.key),
                   blockedLessons: s.blockedLessons, blockedTopics: s.blockedTopics, extraCount: extrasFor(s).length };
        })
      });
    }
    if (p === '/api/teacher/give' && m === 'POST') {
      const b = await readBody(req), st = BY_KEY.get(String(b.id || ''));
      if (!st) return fail(res, 404, 'Student not found.', 'no_student');
      const r = rec(st.key); if (!r.given) r.given = Date.now();          // already given? keep it: same PIN
      const saved = await savedNow(); warmPack();
      return send(res, 200, { pin: pinFor(st.key), offPin: offPinFor(st.key), saved });
    }
    if (p === '/api/teacher/give-many' && m === 'POST') {
      const b = await readBody(req), section = String(b.section || '');
      if (!section) return fail(res, 400, 'Choose one section first. This keeps the other sections closed.', 'need_section');
      const list = STUDENTS.filter(s => (s.section || '(no section)') === section && !rec(s.key).given && (b.mode === 'all' || volatile.requests[s.key]));
      list.forEach(s => { rec(s.key).given = Date.now(); });
      const saved = await savedNow(); warmPack();
      return send(res, 200, { given: list.length, saved });
    }
    if (p === '/api/teacher/take' && m === 'POST') {
      const b = await readBody(req), st = BY_KEY.get(String(b.id || ''));
      if (!st) return fail(res, 404, 'Student not found.', 'no_student');
      const r = rec(st.key);
      r.given = null; r.claim = null; r.used = null; r.last = null; r.ver++;   // old PIN and every old login stop working
      delete volatile.requests[st.key]; LIM.delete('s|' + st.key);
      const saved = await savedNow(); warmPack();
      return send(res, 200, { ok: true, saved });
    }
  }
  return fail(res, 404, 'Not found.', 'not_found');
}

// ---------- static files ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
function serveStatic(req, res, u) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  let rel = decodeURIComponent(u.pathname); if (rel === '/') rel = '/index.html';
  let file = path.join(PUBLIC, path.normalize(rel));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      if (path.extname(rel)) { res.writeHead(404); return res.end('Not found'); }
      file = path.join(PUBLIC, 'index.html');
    }
    const ext = path.extname(file).toLowerCase(), base = path.basename(file);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
      'Cache-Control': (base === 'index.html' || base === 'sw.js') ? 'no-cache' : 'public, max-age=3600' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

// Render sends SIGTERM before it restarts or sleeps the server: save everything first
let bye = false;
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => {
  if (bye) return; bye = true;
  try { await Promise.race([savedNow(), new Promise(r => setTimeout(r, 8000))]); } catch (e) {}
  process.exit(0);
});

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    if (u.pathname.startsWith('/api/')) return await api(req, res, u);
    return serveStatic(req, res, u);
  } catch (e) { console.error(e); try { fail(res, 500, 'Server error.', 'server'); } catch (x) {} }
}).listen(PORT, '0.0.0.0', () => {
  console.log('Class server running on port ' + PORT + ' (' + STUDENTS.length + ' students)');
  const iv = setInterval(() => { if (storeReady) { clearInterval(iv); warmPack(); } }, 1000);
});
