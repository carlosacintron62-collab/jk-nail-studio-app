'use strict';
/*
 * JK Nail Studio — shop app (deployable test copy)
 * Single-file Node.js server, NO external dependencies.
 * Uses node:http + a JSON-file data store (data.json next to this file).
 * NOTE: on Render's free tier the disk is ephemeral, so data.json resets
 * whenever the service restarts/redeploys. That is acceptable for the
 * test phase only — see README.md.
 *
 * Staff desk is protected by ONE shared staff password (test phase).
 * Only a salted scrypt hash of the password is stored. Initial
 * password: JK2026 — change it in Staff Desk → Managers.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

const INITIAL_STAFF_PASSWORD = 'JK2026';

/* ---------------- Seed data ---------------- */

const STAFF = [
  { key: 'leak',   name: 'Sreyleak (Leak)', roleEn: 'Owner / Nail Tech',   roleKm: 'ម្ចាស់ / អ្នកធ្វើក្រចក' },
  { key: 'kimly',  name: 'Kim Ly',          roleEn: 'Assistant Manager',   roleKm: 'ជំនួយការអ្នកគ្រប់គ្រង' },
  { key: 'tai',    name: 'Tai (Dan Kai)',   roleEn: 'Nail Tech',           roleKm: 'អ្នកធ្វើក្រចក' },
  { key: 'ing',    name: 'Ing',             roleEn: 'Nail Tech',           roleKm: 'អ្នកធ្វើក្រចក' }
];
const STAFF_PREFS = ['none', 'leak', 'kimly', 'tai', 'ing'];

// Editable TEST defaults for service durations (minutes) — staff can
// change them any time in the Services editor. See README.md.
const SVC_DURATIONS = { 'svc-manicure': 45, 'svc-pedicure': 60, 'svc-gel': 60, 'svc-art': 90 };

function makeAuth(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString('hex') };
}
function verifyPassword(password) {
  if (!db.staffAuth || !db.staffAuth.salt || !db.staffAuth.hash) return false;
  const candidate = crypto.scryptSync(String(password || ''), db.staffAuth.salt, 64);
  const stored = Buffer.from(db.staffAuth.hash, 'hex');
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}

function defaultWeekly() {
  const w = [];
  for (let d = 0; d < 7; d++) w.push({ day: d, start: '09:00', end: '19:00', off: false });
  return w;
}
function defaultSchedules() {
  const s = {};
  STAFF.forEach(m => { s[m.key] = { weekly: defaultWeekly(), overrides: [] }; });
  return s;
}

function seedData() {
  const days = [];
  for (let d = 0; d < 7; d++) {
    // 0 = Sunday .. 6 = Saturday
    days.push({ day: d, open: '09:00', close: '19:00', closed: false });
  }
  return {
    settings: {
      name: 'JK Nail Studio',
      tagline: 'By Leak',
      city: 'Siem Reap, Cambodia',
      address: 'Ta Vien Village, Sala Kamroek Sangkat, Siem Reap 17201, south of Phsar Leu Thom Thmey Market',
      phone: '+855 69 993 484',
      phoneHref: '+85569993484',
      telegram: '+855 96 510 2762',
      telegramUrl: 'https://t.me/+855965102762',
      email: 'jk.nailstudio.siemreap@gmail.com',
      facebook: 'https://www.facebook.com/people/JK-Nail-Studio/61582586246611',
      tiktok: '@cc62.scorpio',
      tiktokUrl: 'https://www.tiktok.com/@cc62.scorpio',
      payments: 'ABA (US $ or Khmer Riel ៛), US $ cash, Khmer Riel ៛ cash',
      announcement: ''
    },
    hours: days,          // per-day open/close
    closures: [],         // [{date:'YYYY-MM-DD', reason:''}]
    services: [
      { id: 'svc-manicure', nameEn: 'Manicure',               nameKm: 'ធ្វើក្រចកដៃ',        price: '', durationMinutes: SVC_DURATIONS['svc-manicure'] },
      { id: 'svc-pedicure', nameEn: 'Pedicure',               nameKm: 'ធ្វើក្រចកជើង',       price: '', durationMinutes: SVC_DURATIONS['svc-pedicure'] },
      { id: 'svc-gel',      nameEn: 'Gel & Colour',           nameKm: 'ជែល និង ពណ៌',        price: '', durationMinutes: SVC_DURATIONS['svc-gel'] },
      { id: 'svc-art',      nameEn: 'Nail Art & Press-On Sets', nameKm: 'សិល្បៈក្រចក និង ក្រចកប្រអប់', price: '', durationMinutes: SVC_DURATIONS['svc-art'] }
    ],
    staffSchedules: defaultSchedules(), // {key:{weekly:[{day,start,end,off}], overrides:[{date,off,start,end}]}}
    staffAuth: makeAuth(INITIAL_STAFF_PASSWORD), // {salt, hash} — never the plain password
    customers: [],        // {jkid,name,phone,email,createdAt}
    appointments: [],     // {id,jkid,serviceId,serviceName,staffPref,date,time,durationMinutes,notes,status,createdAt}
    threads: []           // {id,jkid,messages:[{from:'customer'|'staff',text,at}]}
  };
}

/* ---------------- Store ---------------- */

let db;
function loadDb() {
  try {
    db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (e) {
    db = seedData();
    saveDb();
    return;
  }
  migrate();
}
function saveDb() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}
// Older data.json files (from before schedules/auth/durations existed)
// are upgraded in place: missing pieces get the defaults.
function migrate() {
  const def = seedData();
  let changed = false;
  if (!db.settings) { db.settings = def.settings; changed = true; }
  if (!Array.isArray(db.hours)) { db.hours = def.hours; changed = true; }
  if (!Array.isArray(db.closures)) { db.closures = []; changed = true; }
  if (!Array.isArray(db.services)) { db.services = def.services; changed = true; }
  if (!Array.isArray(db.customers)) { db.customers = []; changed = true; }
  if (!Array.isArray(db.appointments)) { db.appointments = []; changed = true; }
  if (!Array.isArray(db.threads)) { db.threads = []; changed = true; }
  db.services.forEach(s => {
    if (!Number.isFinite(s.durationMinutes)) { s.durationMinutes = SVC_DURATIONS[s.id] || 60; changed = true; }
  });
  if (!db.staffSchedules || typeof db.staffSchedules !== 'object') {
    db.staffSchedules = def.staffSchedules; changed = true;
  } else {
    STAFF.forEach(m => {
      if (!db.staffSchedules[m.key]) { db.staffSchedules[m.key] = { weekly: defaultWeekly(), overrides: [] }; changed = true; }
    });
  }
  if (!db.staffAuth || !db.staffAuth.salt || !db.staffAuth.hash) { db.staffAuth = def.staffAuth; changed = true; }
  db.appointments.forEach(a => {
    if (!Number.isFinite(a.durationMinutes)) {
      const sv = db.services.find(s => s.id === a.serviceId);
      a.durationMinutes = sv ? sv.durationMinutes : 60;
      changed = true;
    }
  });
  if (changed) saveDb();
}
loadDb();

/* ---------------- Staff sessions (in-memory, test phase) ---------------- */

const sessions = new Map(); // token -> expiresAt (ms)
function staffAuthed(req) {
  const h = req.headers['authorization'] || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : (req.headers['x-staff-token'] || '');
  if (!token) return false;
  const exp = sessions.get(token);
  if (!exp) return false;
  if (Date.now() > exp) { sessions.delete(token); return false; }
  return true;
}
function sessionToken(req) {
  const h = req.headers['authorization'] || '';
  return h.startsWith('Bearer ') ? h.slice(7) : (req.headers['x-staff-token'] || '');
}

/* ---------------- Helpers ---------------- */

function newJkId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id;
  do {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) code += chars[bytes[i] % chars.length];
    id = 'JKNS-' + code;
  } while (db.customers.some(c => c.jkid === id));
  return id;
}
function uid(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
}
function findCustomerByJkid(jkid) {
  if (!jkid) return null;
  const q = String(jkid).trim().toUpperCase();
  return db.customers.find(c => c.jkid.toUpperCase() === q) || null;
}
function findCustomerByPhone(phone) {
  if (!phone) return null;
  const q = String(phone).replace(/[\s-]/g, '');
  return db.customers.find(c => c.phone.replace(/[\s-]/g, '') === q) || null;
}
function publicShop() {
  return {
    settings: db.settings,
    hours: db.hours,
    closures: db.closures,
    services: db.services,
    staff: STAFF
  };
}
function customerView(c) {
  return {
    customer: { jkid: c.jkid, name: c.name, phone: c.phone, email: c.email },
    appointments: db.appointments.filter(a => a.jkid === c.jkid),
    thread: db.threads.find(t => t.jkid === c.jkid) || null
  };
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 1e6) { req.destroy(); reject(new Error('body too large')); }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch (e) { reject(new Error('invalid JSON')); }
    });
    req.on('error', reject);
  });
}

/* ---------------- Dates, times & availability ----------------
 * All date math is done in UTC on 'YYYY-MM-DD' strings so the
 * server timezone can never shift a booking to the wrong day. */

function parseDateStr(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const p = { y: +m[1], mo: +m[2], d: +m[3] };
  const dt = new Date(Date.UTC(p.y, p.mo - 1, p.d));
  if (dt.getUTCFullYear() !== p.y || dt.getUTCMonth() !== p.mo - 1 || dt.getUTCDate() !== p.d) return null;
  return p;
}
function dowOf(dateStr) {
  const p = parseDateStr(dateStr);
  if (!p) return null;
  return new Date(Date.UTC(p.y, p.mo - 1, p.d)).getUTCDay(); // 0=Sunday
}
function addDays(dateStr, n) {
  const p = parseDateStr(dateStr);
  const dt = new Date(Date.UTC(p.y, p.mo - 1, p.d + n));
  return dt.toISOString().slice(0, 10);
}
function toMin(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
  if (!m) return null;
  const v = (+m[1]) * 60 + (+m[2]);
  return (v >= 0 && v <= 24 * 60) ? v : null;
}
function validTime(t) { return toMin(t) !== null; }
function toHHMM(min) {
  return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
}
function durOfService(serviceId) {
  const sv = db.services.find(s => s.id === serviceId);
  return (sv && Number.isFinite(sv.durationMinutes)) ? sv.durationMinutes : 60;
}

// Is the shop open on this date, and between which minutes?
function shopWindow(dateStr) {
  const dow = dowOf(dateStr);
  if (dow === null) return { open: false };
  if (db.closures.some(c => c.date === dateStr)) return { open: false };
  const h = db.hours.find(x => x.day === dow);
  if (!h || h.closed) return { open: false };
  const start = toMin(h.open), end = toMin(h.close);
  if (start === null || end === null || end <= start) return { open: false };
  return { open: true, start, end };
}
// Is this staff member working on this date (weekly + overrides)?
function staffWindow(key, dateStr) {
  const sched = db.staffSchedules && db.staffSchedules[key];
  if (!sched) return { working: false };
  const ov = (sched.overrides || []).find(o => o.date === dateStr);
  if (ov) {
    if (ov.off) return { working: false };
    if (validTime(ov.start) && validTime(ov.end)) return { working: true, start: toMin(ov.start), end: toMin(ov.end) };
    // override with no special hours falls through to the weekly rule
  }
  const dow = dowOf(dateStr);
  const w = (sched.weekly || []).find(x => x.day === dow);
  if (!w || w.off) return { working: false };
  const start = toMin(w.start), end = toMin(w.end);
  if (start === null || end === null || end <= start) return { working: false };
  return { working: true, start, end };
}
// Bookable window = shop hours ∩ staff working hours.
function effectiveWindow(key, dateStr) {
  const sw = shopWindow(dateStr);
  if (!sw.open) return null;
  const tw = staffWindow(key, dateStr);
  if (!tw.working) return null;
  const start = Math.max(sw.start, tw.start);
  const end = Math.min(sw.end, tw.end);
  if (end <= start) return null;
  return { start, end };
}
function slotFree(key, dateStr, startMin, dur) {
  const w = effectiveWindow(key, dateStr);
  if (!w) return false;
  if (startMin < w.start || startMin + dur > w.end) return false;
  const endMin = startMin + dur;
  return !db.appointments.some(a => {
    if (a.staffPref !== key || a.date !== dateStr) return false;
    if (!['pending', 'confirmed'].includes(a.status)) return false;
    const s = toMin(a.time);
    if (s === null) return false;
    const d = Number.isFinite(a.durationMinutes) ? a.durationMinutes : durOfService(a.serviceId);
    return startMin < s + d && s < endMin;
  });
}
// Search forward in 15-minute steps, same day first, then up to 14 days.
function findNextAvailable(key, dur, fromDate, fromMin) {
  for (let off = 0; off <= 14; off++) {
    const date = addDays(fromDate, off);
    const w = effectiveWindow(key, date);
    if (!w) continue;
    let cand = w.start;
    if (off === 0 && fromMin > cand) cand = fromMin;
    cand = Math.ceil(cand / 15) * 15;
    while (cand + dur <= w.end) {
      if (slotFree(key, date, cand, dur)) return { date, time: toHHMM(cand) };
      cand += 15;
    }
  }
  return null;
}
function normalizeSchedule(input) {
  const byDay = {};
  if (input && Array.isArray(input.weekly)) {
    input.weekly.forEach(w => {
      if (w && Number.isFinite(Number(w.day))) byDay[Number(w.day)] = w;
    });
  }
  const weekly = [];
  for (let d = 0; d < 7; d++) {
    const w = byDay[d] || {};
    weekly.push({
      day: d,
      start: validTime(w.start) ? w.start : '09:00',
      end: validTime(w.end) ? w.end : '19:00',
      off: !!w.off
    });
  }
  const overrides = [];
  if (input && Array.isArray(input.overrides)) {
    input.overrides.forEach(o => {
      if (o && parseDateStr(o.date)) {
        overrides.push({
          date: o.date,
          off: !!o.off,
          start: validTime(o.start) ? o.start : '',
          end: validTime(o.end) ? o.end : ''
        });
      }
    });
  }
  overrides.sort((a, b) => a.date.localeCompare(b.date));
  return { weekly, overrides };
}

/* ---------------- API ---------------- */

async function handleApi(req, res, url) {
  const p = url.pathname;

  // Public shop data (hours, closures, announcement, services, staff)
  if (req.method === 'GET' && p === '/api/shop') {
    return sendJson(res, 200, publicShop());
  }

  // Customer sign-up — name, phone AND email are all mandatory.
  // Same phone returns the same profile/ID.
  if (req.method === 'POST' && p === '/api/signup') {
    const b = await readBody(req);
    const name = String(b.name || '').trim();
    const phone = String(b.phone || '').trim();
    const email = String(b.email || '').trim();
    if (!name || !phone || !email) {
      return sendJson(res, 400, { error: 'name, phone and email are required', code: 'missing_fields' });
    }
    if (phone.replace(/\D/g, '').length < 7) {
      return sendJson(res, 400, { error: 'phone number looks too short', code: 'invalid_phone' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendJson(res, 400, { error: 'email address looks invalid', code: 'invalid_email' });
    }
    let existing = findCustomerByPhone(phone);
    if (existing) return sendJson(res, 200, Object.assign({ existing: true }, customerView(existing)));
    const c = { jkid: newJkId(), name, phone, email, createdAt: new Date().toISOString() };
    db.customers.push(c);
    saveDb();
    return sendJson(res, 201, Object.assign({ existing: false }, customerView(c)));
  }

  // Customer lookup by JK ID or phone
  if (req.method === 'GET' && p === '/api/customer') {
    const c = findCustomerByJkid(url.searchParams.get('jkid')) || findCustomerByPhone(url.searchParams.get('phone'));
    if (!c) return sendJson(res, 404, { error: 'customer not found' });
    return sendJson(res, 200, customerView(c));
  }

  // Create appointment (must belong to a signed-up customer).
  // Specific staff: fully availability-checked (shop open + staff
  // working + no overlap). On failure: 409 + the next available slot.
  // "No preference": checked against shop hours/closures only.
  if (req.method === 'POST' && p === '/api/appointments') {
    const b = await readBody(req);
    const c = findCustomerByJkid(b.jkid);
    if (!c) return sendJson(res, 403, { error: 'sign up first' });
    const svc = db.services.find(s => s.id === b.serviceId);
    if (!svc) return sendJson(res, 400, { error: 'unknown service' });
    const staffPref = STAFF_PREFS.includes(b.staffPref) ? b.staffPref : 'none';
    const date = String(b.date || '');
    const time = String(b.time || '');
    const startMin = toMin(time);
    if (!parseDateStr(date) || startMin === null) {
      return sendJson(res, 400, { error: 'valid date and time are required' });
    }
    const dur = Number.isFinite(svc.durationMinutes) ? svc.durationMinutes : 60;
    const sw = shopWindow(date);

    if (staffPref === 'none') {
      if (!sw.open || startMin < sw.start || startMin + dur > sw.end) {
        return sendJson(res, 409, { error: 'shop is closed at that time', reason: 'shop-closed' });
      }
    } else {
      const tw = staffWindow(staffPref, date);
      let reason = null;
      if (!sw.open) reason = 'day-off';            // shop closed that whole day
      else if (!tw.working) reason = 'day-off';    // staff day off / not scheduled
      else if (!slotFree(staffPref, date, startMin, dur)) reason = 'time';
      if (reason) {
        const nextAvailable = findNextAvailable(staffPref, dur, date, startMin);
        return sendJson(res, 409, { error: 'staff not available', reason, nextAvailable });
      }
    }

    const appt = {
      id: uid('appt'),
      jkid: c.jkid,
      customerName: c.name,
      serviceId: svc.id,
      serviceName: svc.nameEn,
      staffPref,
      date,
      time,
      durationMinutes: dur,
      notes: String(b.notes || ''),
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    db.appointments.push(appt);
    saveDb();
    return sendJson(res, 201, appt);
  }

  // Customer sends a message (one thread per customer)
  if (req.method === 'POST' && p === '/api/messages') {
    const b = await readBody(req);
    const c = findCustomerByJkid(b.jkid) || findCustomerByPhone(b.phone);
    if (!c) return sendJson(res, 403, { error: 'sign up first' });
    const text = String(b.text || '').trim();
    if (!text) return sendJson(res, 400, { error: 'message text is required' });
    let thread = db.threads.find(t => t.jkid === c.jkid);
    if (!thread) { thread = { id: uid('thr'), jkid: c.jkid, messages: [] }; db.threads.push(thread); }
    thread.messages.push({ from: 'customer', text, at: new Date().toISOString() });
    saveDb();
    return sendJson(res, 201, thread);
  }

  /* ---- Staff login (the only staff endpoint that needs no token) ---- */

  if (req.method === 'POST' && p === '/api/staff/login') {
    const b = await readBody(req);
    if (!verifyPassword(b.password)) {
      return sendJson(res, 401, { error: 'wrong password', code: 'wrong_password' });
    }
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, Date.now() + 24 * 3600 * 1000);
    return sendJson(res, 200, { token });
  }

  /* ---- Everything below /api/staff/ requires the session token ---- */

  if (p.startsWith('/api/staff/')) {
    if (!staffAuthed(req)) return sendJson(res, 401, { error: 'staff login required' });

    if (req.method === 'POST' && p === '/api/staff/logout') {
      sessions.delete(sessionToken(req));
      return sendJson(res, 200, { ok: true });
    }

    // Managers: change the shared staff password
    if (req.method === 'POST' && p === '/api/staff/password') {
      const b = await readBody(req);
      if (!verifyPassword(b.currentPassword)) {
        return sendJson(res, 400, { error: 'current password is not correct', code: 'wrong_current' });
      }
      const next = String(b.newPassword || '');
      if (next.length < 4) {
        return sendJson(res, 400, { error: 'new password is too short', code: 'short_password' });
      }
      db.staffAuth = makeAuth(next);
      saveDb();
      return sendJson(res, 200, { ok: true });
    }

    // Managers: staff schedules & days off
    if (req.method === 'GET' && p === '/api/staff/schedules') {
      return sendJson(res, 200, { staff: STAFF, schedules: db.staffSchedules });
    }
    if (req.method === 'PUT' && p === '/api/staff/schedules') {
      const b = await readBody(req);
      if (!b.schedules || typeof b.schedules !== 'object') {
        return sendJson(res, 400, { error: 'schedules object required' });
      }
      STAFF.forEach(m => {
        if (b.schedules[m.key]) db.staffSchedules[m.key] = normalizeSchedule(b.schedules[m.key]);
      });
      saveDb();
      return sendJson(res, 200, { staff: STAFF, schedules: db.staffSchedules });
    }

    if (req.method === 'GET' && p === '/api/staff/appointments') {
      return sendJson(res, 200, db.appointments.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)));
    }

    const apptStatusMatch = p.match(/^\/api\/staff\/appointments\/([^/]+)\/status$/);
    if (req.method === 'POST' && apptStatusMatch) {
      const b = await readBody(req);
      const appt = db.appointments.find(a => a.id === apptStatusMatch[1]);
      if (!appt) return sendJson(res, 404, { error: 'appointment not found' });
      if (!['pending', 'confirmed', 'done', 'cancelled'].includes(b.status)) {
        return sendJson(res, 400, { error: 'invalid status' });
      }
      appt.status = b.status;
      saveDb();
      return sendJson(res, 200, appt);
    }

    if (req.method === 'GET' && p === '/api/staff/threads') {
      const out = db.threads.map(t => {
        const c = findCustomerByJkid(t.jkid);
        return { id: t.id, jkid: t.jkid, customerName: c ? c.name : '', phone: c ? c.phone : '', messages: t.messages };
      });
      return sendJson(res, 200, out);
    }

    if (req.method === 'POST' && p === '/api/staff/reply') {
      const b = await readBody(req);
      const thread = db.threads.find(t => t.id === b.threadId) || db.threads.find(t => t.jkid === (b.jkid || ''));
      if (!thread) return sendJson(res, 404, { error: 'thread not found' });
      const text = String(b.text || '').trim();
      if (!text) return sendJson(res, 400, { error: 'reply text is required' });
      thread.messages.push({ from: 'staff', text, at: new Date().toISOString() });
      saveDb();
      return sendJson(res, 201, thread);
    }

    if (req.method === 'GET' && p === '/api/staff/customers') {
      const q = (url.searchParams.get('q') || '').trim();
      let list = db.customers;
      if (q) {
        const byId = findCustomerByJkid(q);
        const byPhone = findCustomerByPhone(q);
        list = db.customers.filter(c => c === byId || c === byPhone || c.name.toLowerCase().includes(q.toLowerCase()));
      }
      return sendJson(res, 200, list.map(c => ({ jkid: c.jkid, name: c.name, phone: c.phone, email: c.email })));
    }

    // Hours & news editor — saved values are what customers see immediately
    if (req.method === 'PUT' && p === '/api/staff/hours') {
      const b = await readBody(req);
      if (Array.isArray(b.hours)) {
        db.hours = b.hours.map(h => ({
          day: Number(h.day),
          open: String(h.open || '09:00'),
          close: String(h.close || '19:00'),
          closed: !!h.closed
        })).sort((a, b2) => a.day - b2.day);
      }
      if (Array.isArray(b.closures)) {
        db.closures = b.closures
          .filter(c => c && c.date)
          .map(c => ({ date: String(c.date), reason: String(c.reason || '') }));
      }
      if (typeof b.announcement === 'string') db.settings.announcement = b.announcement;
      saveDb();
      return sendJson(res, 200, publicShop());
    }

    // Services editor (prices editable, blank allowed; durations in minutes)
    if (req.method === 'PUT' && p === '/api/staff/services') {
      const b = await readBody(req);
      if (!Array.isArray(b.services)) return sendJson(res, 400, { error: 'services array required' });
      db.services = b.services.map(s => {
        const dm = parseInt(s.durationMinutes, 10);
        return {
          id: s.id || uid('svc'),
          nameEn: String(s.nameEn || ''),
          nameKm: String(s.nameKm || ''),
          price: String(s.price || ''),
          durationMinutes: Number.isFinite(dm) ? Math.min(480, Math.max(5, dm)) : 60
        };
      }).filter(s => s.nameEn || s.nameKm);
      saveDb();
      return sendJson(res, 200, db.services);
    }
  }

  return sendJson(res, 404, { error: 'not found' });
}

/* ---------------- Static files ---------------- */

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function serveStatic(req, res, url) {
  let filePath = url.pathname === '/' ? path.join(PUBLIC_DIR, 'index.html') : path.join(PUBLIC_DIR, url.pathname);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    return serveStatic(req, res, url);
  } catch (e) {
    return sendJson(res, 500, { error: String(e && e.message || e) });
  }
});

server.listen(PORT, () => {
  console.log('JK Nail Studio app listening on port ' + PORT);
});
