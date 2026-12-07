'use strict';
/*
 * JK Nail Studio — shop app (deployable test copy)
 * Single-file Node.js server, NO external dependencies.
 * Uses node:http + a JSON-file data store (data.json next to this file).
 * NOTE: on Render's free tier the disk is ephemeral, so data.json resets
 * whenever the service restarts/redeploys. That is acceptable for the
 * test phase only — see README.md.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

/* ---------------- Seed data ---------------- */

const STAFF = [
  { key: 'leak',   name: 'Sreyleak (Leak)', roleEn: 'Owner / Nail Tech',   roleKm: 'ម្ចាស់ / អ្នកធ្វើក្រចក' },
  { key: 'kimly',  name: 'Kim Ly',          roleEn: 'Assistant Manager',   roleKm: 'ជំនួយការអ្នកគ្រប់គ្រង' },
  { key: 'tai',    name: 'Tai (Dan Kai)',   roleEn: 'Nail Tech',           roleKm: 'អ្នកធ្វើក្រចក' },
  { key: 'ing',    name: 'Ing',             roleEn: 'Nail Tech',           roleKm: 'អ្នកធ្វើក្រចក' }
];
const STAFF_PREFS = ['none', 'leak', 'kimly', 'tai', 'ing'];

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
      { id: 'svc-manicure', nameEn: 'Manicure',               nameKm: 'ធ្វើក្រចកដៃ',        price: '' },
      { id: 'svc-pedicure', nameEn: 'Pedicure',               nameKm: 'ធ្វើក្រចកជើង',       price: '' },
      { id: 'svc-gel',      nameEn: 'Gel & Colour',           nameKm: 'ជែល និង ពណ៌',        price: '' },
      { id: 'svc-art',      nameEn: 'Nail Art & Press-On Sets', nameKm: 'សិល្បៈក្រចក និង ក្រចកប្រអប់', price: '' }
    ],
    customers: [],        // {jkid,name,phone,email,createdAt}
    appointments: [],     // {id,jkid,serviceId,serviceName,staffPref,date,time,notes,status,createdAt}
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
  }
}
function saveDb() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}
loadDb();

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

/* ---------------- API ---------------- */

async function handleApi(req, res, url) {
  const p = url.pathname;

  // Public shop data (hours, closures, announcement, services, staff)
  if (req.method === 'GET' && p === '/api/shop') {
    return sendJson(res, 200, publicShop());
  }

  // Customer sign-up — same phone returns the same profile/ID
  if (req.method === 'POST' && p === '/api/signup') {
    const b = await readBody(req);
    const name = String(b.name || '').trim();
    const phone = String(b.phone || '').trim();
    const email = String(b.email || '').trim();
    if (!name || !phone || !email) return sendJson(res, 400, { error: 'name, phone and email are required' });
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

  // Create appointment (must belong to a signed-up customer)
  if (req.method === 'POST' && p === '/api/appointments') {
    const b = await readBody(req);
    const c = findCustomerByJkid(b.jkid);
    if (!c) return sendJson(res, 403, { error: 'sign up first' });
    const svc = db.services.find(s => s.id === b.serviceId);
    if (!svc) return sendJson(res, 400, { error: 'unknown service' });
    const staffPref = STAFF_PREFS.includes(b.staffPref) ? b.staffPref : 'none';
    if (!b.date || !b.time) return sendJson(res, 400, { error: 'date and time are required' });
    const appt = {
      id: uid('appt'),
      jkid: c.jkid,
      customerName: c.name,
      serviceId: svc.id,
      serviceName: svc.nameEn,
      staffPref,
      date: String(b.date),
      time: String(b.time),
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

  /* ---- Staff desk (NO password in this test version — see README) ---- */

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

  // Services editor (prices editable, blank allowed)
  if (req.method === 'PUT' && p === '/api/staff/services') {
    const b = await readBody(req);
    if (!Array.isArray(b.services)) return sendJson(res, 400, { error: 'services array required' });
    db.services = b.services.map(s => ({
      id: s.id || uid('svc'),
      nameEn: String(s.nameEn || ''),
      nameKm: String(s.nameKm || ''),
      price: String(s.price || '')
    })).filter(s => s.nameEn || s.nameKm);
    saveDb();
    return sendJson(res, 200, db.services);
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
