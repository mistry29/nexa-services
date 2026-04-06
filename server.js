const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || 'replace-this-secret-before-going-live';
const COMPANY_NAME = 'London Spark Clean';
const SERVICE_AREAS = ['Bethnal Green', 'Shoreditch', 'Canary Wharf', 'Hackney', 'Stratford', 'Walthamstow', 'Islington', 'Docklands'];
const dataDir = path.join(__dirname, 'data');
const dataFile = path.join(dataDir, 'db.json');
const publicDir = path.join(__dirname, 'public');

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(candidate));
}

function signToken(payload) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) throw new Error('Invalid token');
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) throw new Error('Invalid token');
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (payload.exp < Date.now()) throw new Error('Expired token');
  return payload;
}

function seedDb() {
  if (fs.existsSync(dataFile)) return;
  const users = [
    {
      id: 1,
      name: 'Admin User',
      email: 'admin@londonsparkclean.co.uk',
      password_hash: hashPassword('Admin123!'),
      role: 'admin',
      phone: '02070000000',
      postcode: 'E2 6AH',
      service_area: 'East London',
      years_experience: 0,
      has_kit: true,
      status: 'approved',
      is_active: true,
      created_at: new Date().toISOString()
    },
    {
      id: 2,
      name: 'Demo Cleaner',
      email: 'cleaner@londonsparkclean.co.uk',
      password_hash: hashPassword('Cleaner123!'),
      role: 'cleaner',
      phone: '07123456789',
      postcode: 'E3 4AB',
      service_area: 'East London',
      years_experience: 3,
      has_kit: true,
      status: 'approved',
      is_active: true,
      created_at: new Date().toISOString()
    }
  ];
  const bookings = [];
  fs.writeFileSync(dataFile, JSON.stringify({ counters: { users: 2, bookings: 0 }, users, bookings }, null, 2));
}

function readDb() {
  seedDb();
  return JSON.parse(fs.readFileSync(dataFile, 'utf8'));
}

function writeDb(db) {
  fs.writeFileSync(dataFile, JSON.stringify(db, null, 2));
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'
  });
  res.end(JSON.stringify(data));
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8'
  };
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function getAuthUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  try {
    return verifyToken(token);
  } catch {
    return null;
  }
}

function requireAuth(req, res, roles = []) {
  const user = getAuthUser(req);
  if (!user) {
    sendJson(res, 401, { error: 'Missing or invalid token' });
    return null;
  }
  if (roles.length && !roles.includes(user.role)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return null;
  }
  return user;
}

function calculatePrice(payload) {
  const hourlyBase = {
    standard: 24,
    deep: 32,
    end_of_tenancy: 38,
    airbnb_turnover: 29,
    office: 27
  };
  let total = (hourlyBase[payload.serviceType] || 24) * Number(payload.durationHours || 2);
  total += Math.max(0, Number(payload.bedrooms || 1) - 1) * 8;
  total += Math.max(0, Number(payload.bathrooms || 1) - 1) * 5;
  const addOnRates = { inside_fridge: 18, inside_oven: 22, ironing: 15, laundry_changeover: 14, eco_products: 8 };
  for (const item of (payload.addOns || [])) total += addOnRates[item] || 0;
  if (payload.serviceType === 'airbnb_turnover' && (payload.addOns || []).includes('laundry_changeover')) total += 6;
  return Number(total.toFixed(2));
}

function serializeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    postcode: user.postcode,
    serviceArea: user.service_area,
    status: user.status
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, company: COMPANY_NAME, serviceAreas: SERVICE_AREAS });
    }

    if (req.method === 'GET' && pathname === '/api/config') {
      return sendJson(res, 200, {
        companyName: COMPANY_NAME,
        serviceAreas: SERVICE_AREAS,
        services: [
          { key: 'standard', title: 'Standard clean', from: 'From £48' },
          { key: 'deep', title: 'Deep clean', from: 'From £64' },
          { key: 'end_of_tenancy', title: 'End of tenancy', from: 'From £76' },
          { key: 'airbnb_turnover', title: 'Airbnb turnover', from: 'From £58' },
          { key: 'office', title: 'Office clean', from: 'From £54' }
        ]
      });
    }

    if (req.method === 'POST' && pathname === '/api/bookings/quote') {
      const body = await parseBody(req);
      return sendJson(res, 200, { quotedPrice: calculatePrice(body) });
    }

    if (req.method === 'POST' && pathname === '/api/auth/register-cleaner') {
      const body = await parseBody(req);
      const { name, email, password, phone, postcode, serviceArea, yearsExperience, hasKit } = body;
      if (!name || !email || !password || !postcode) return sendJson(res, 400, { error: 'Name, email, password and postcode are required' });
      const db = readDb();
      if (db.users.some(u => u.email.toLowerCase() === String(email).toLowerCase())) return sendJson(res, 400, { error: 'Email already exists' });
      const id = ++db.counters.users;
      db.users.push({
        id,
        name,
        email: String(email).toLowerCase(),
        password_hash: hashPassword(password),
        role: 'cleaner',
        phone: phone || '',
        postcode,
        service_area: serviceArea || '',
        years_experience: Number(yearsExperience || 0),
        has_kit: Boolean(hasKit),
        status: 'pending',
        is_active: true,
        created_at: new Date().toISOString()
      });
      writeDb(db);
      return sendJson(res, 201, { message: 'Application received. An admin must approve your account before you can accept jobs.', id });
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await parseBody(req);
      const db = readDb();
      const user = db.users.find(u => u.email.toLowerCase() === String(body.email || '').toLowerCase() && u.is_active);
      if (!user || !verifyPassword(body.password || '', user.password_hash)) return sendJson(res, 401, { error: 'Invalid credentials' });
      if (user.role === 'cleaner' && user.status !== 'approved') return sendJson(res, 403, { error: `Your cleaner account is currently ${user.status}.` });
      const token = signToken({ id: user.id, role: user.role, name: user.name, email: user.email });
      return sendJson(res, 200, { token, user: serializeUser(user) });
    }

    if (req.method === 'POST' && pathname === '/api/bookings') {
      const body = await parseBody(req);
      const required = ['customerName', 'customerEmail', 'customerPhone', 'serviceType', 'propertyType', 'addressLine1', 'postcode', 'bookingDate', 'timeslot', 'durationHours'];
      if (!required.every(key => body[key])) return sendJson(res, 400, { error: 'Please complete all required fields' });
      const db = readDb();
      const id = ++db.counters.bookings;
      const quotedPrice = calculatePrice(body);
      db.bookings.push({
        id,
        customer_name: body.customerName,
        customer_email: body.customerEmail,
        customer_phone: body.customerPhone,
        service_type: body.serviceType,
        property_type: body.propertyType,
        address_line1: body.addressLine1,
        postcode: body.postcode,
        area_name: body.areaName || '',
        booking_date: body.bookingDate,
        timeslot: body.timeslot,
        duration_hours: Number(body.durationHours),
        bedrooms: Number(body.bedrooms || 1),
        bathrooms: Number(body.bathrooms || 1),
        add_ons: body.addOns || [],
        notes: body.notes || '',
        status: 'open',
        cleaner_id: null,
        cleaner_name: '',
        quoted_price: quotedPrice,
        created_at: new Date().toISOString()
      });
      writeDb(db);
      return sendJson(res, 201, { message: 'Booking confirmed. Your request is now live in operations.', bookingId: id, quotedPrice });
    }

    if (req.method === 'GET' && pathname === '/api/bookings/open') {
      const user = requireAuth(req, res, ['admin', 'cleaner']);
      if (!user) return;
      const db = readDb();
      const rows = db.bookings.filter(b => b.status === 'open').sort((a, b) => `${a.booking_date}${a.timeslot}`.localeCompare(`${b.booking_date}${b.timeslot}`));
      return sendJson(res, 200, rows);
    }

    if (req.method === 'GET' && pathname === '/api/bookings/my') {
      const user = requireAuth(req, res, ['admin', 'cleaner']);
      if (!user) return;
      const db = readDb();
      const rows = user.role === 'admin'
        ? [...db.bookings].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 100)
        : db.bookings.filter(b => b.cleaner_id === user.id).sort((a, b) => `${a.booking_date}${a.timeslot}`.localeCompare(`${b.booking_date}${b.timeslot}`));
      return sendJson(res, 200, rows);
    }

    if (req.method === 'POST' && /^\/api\/bookings\/\d+\/accept$/.test(pathname)) {
      const user = requireAuth(req, res, ['cleaner']);
      if (!user) return;
      const id = Number(pathname.split('/')[3]);
      const db = readDb();
      const booking = db.bookings.find(b => b.id === id);
      if (!booking) return sendJson(res, 404, { error: 'Booking not found' });
      if (booking.status !== 'open') return sendJson(res, 400, { error: 'Booking is no longer available' });
      booking.status = 'assigned';
      booking.cleaner_id = user.id;
      booking.cleaner_name = user.name;
      writeDb(db);
      return sendJson(res, 200, { message: 'Job accepted' });
    }

    if (req.method === 'POST' && /^\/api\/bookings\/\d+\/complete$/.test(pathname)) {
      const user = requireAuth(req, res, ['admin', 'cleaner']);
      if (!user) return;
      const id = Number(pathname.split('/')[3]);
      const db = readDb();
      const booking = db.bookings.find(b => b.id === id);
      if (!booking) return sendJson(res, 404, { error: 'Booking not found' });
      if (user.role === 'cleaner' && booking.cleaner_id !== user.id) return sendJson(res, 403, { error: 'You can only complete your own jobs' });
      booking.status = 'completed';
      writeDb(db);
      return sendJson(res, 200, { message: 'Job marked complete' });
    }

    if (req.method === 'GET' && pathname === '/api/admin/stats') {
      const user = requireAuth(req, res, ['admin']);
      if (!user) return;
      const db = readDb();
      const openJobs = db.bookings.filter(b => b.status === 'open').length;
      const assignedJobs = db.bookings.filter(b => b.status === 'assigned').length;
      const completedJobs = db.bookings.filter(b => b.status === 'completed').length;
      const approvedCleaners = db.users.filter(u => u.role === 'cleaner' && u.status === 'approved').length;
      const pendingCleaners = db.users.filter(u => u.role === 'cleaner' && u.status === 'pending').length;
      const revenuePipeline = db.bookings.reduce((sum, b) => sum + Number(b.quoted_price || 0), 0);
      return sendJson(res, 200, { openJobs, assignedJobs, completedJobs, approvedCleaners, pendingCleaners, revenuePipeline });
    }

    if (req.method === 'GET' && pathname === '/api/admin/cleaners') {
      const user = requireAuth(req, res, ['admin']);
      if (!user) return;
      const db = readDb();
      const rows = db.users.filter(u => u.role === 'cleaner').map(u => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        postcode: u.postcode,
        service_area: u.service_area,
        years_experience: u.years_experience,
        has_kit: u.has_kit,
        status: u.status,
        created_at: u.created_at
      }));
      return sendJson(res, 200, rows);
    }

    if (req.method === 'POST' && /^\/api\/admin\/cleaners\/\d+\/status$/.test(pathname)) {
      const user = requireAuth(req, res, ['admin']);
      if (!user) return;
      const body = await parseBody(req);
      if (!['pending', 'approved', 'suspended'].includes(body.status)) return sendJson(res, 400, { error: 'Invalid status' });
      const id = Number(pathname.split('/')[4]);
      const db = readDb();
      const cleaner = db.users.find(u => u.id === id && u.role === 'cleaner');
      if (!cleaner) return sendJson(res, 404, { error: 'Cleaner not found' });
      cleaner.status = body.status;
      writeDb(db);
      return sendJson(res, 200, { message: 'Cleaner status updated' });
    }

    if (pathname === '/' || pathname === '/index.html') return sendFile(res, path.join(publicDir, 'index.html'));
    if (pathname === '/portal' || pathname === '/portal.html') return sendFile(res, path.join(publicDir, 'portal.html'));
    if (pathname.startsWith('/')) return sendFile(res, path.join(publicDir, pathname));

    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    sendJson(res, 500, { error: 'Server error', detail: err.message });
  }
});

seedDb();
server.listen(PORT, () => {
  console.log(`${COMPANY_NAME} running on http://localhost:${PORT}`);
});
