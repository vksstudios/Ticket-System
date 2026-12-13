const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');
const PORT = Number(process.env.PORT || 3000);
const sessions = new Map();
const gmailStates = new Map();
const rateBuckets = new Map();
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };

function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function passwordHash(value) { const salt = crypto.randomBytes(16); return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(value, salt, 64).toString('hex')}`; }
function verifyPassword(value, saved) {
  const [scheme, saltHex, digestHex] = String(saved || '').split('$');
  if (scheme !== 'scrypt') return saved === hash(value) ? 'legacy' : false;
  const candidate = crypto.scryptSync(value, Buffer.from(saltHex, 'hex'), 64); const expected = Buffer.from(digestHex, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}
function makeTicketId() { return `RD-${String(Date.now()).slice(-6)}${crypto.randomInt(10, 99)}`; }
function seed() {
  const now = Date.now();
  const days = (n) => new Date(now - n * 86400000).toISOString();
  return {
    tenants: [
      { id: 'northstar', slug: 'northstar', name: 'Northstar Mobility', domain: 'northstarmobility.com', inbox: 'support@northstarmobility.com', passwordHash: passwordHash('northstar-demo'), apiKey: 'rd_live_northstar_demo_4f39c3', brandColor: '#175c49', members: 8 },
      { id: 'fieldnote', slug: 'fieldnote', name: 'Fieldnote Goods', domain: 'fieldnotegoods.com', inbox: 'help@fieldnotegoods.com', passwordHash: passwordHash('fieldnote-demo'), apiKey: 'rd_live_fieldnote_demo_1a82bd', brandColor: '#6258a4', members: 4 }
    ],
    tickets: [
      { id: 'RD-083241', tenantId: 'northstar', subject: 'Charging port not responding', description: 'My charger clicks into place, but the car is not recognizing it. I have tried two different stations.', requester: 'Maya Patel', email: 'maya.patel@gmail.com', status: 'open', priority: 'high', source: 'email', createdAt: days(0), updatedAt: days(0), assignee: 'Jordan Lee', messages: 2 },
      { id: 'RD-083198', tenantId: 'northstar', subject: 'Need to update my delivery address', description: 'I recently moved and need to change the delivery address for my replacement key card.', requester: 'Ethan Brooks', email: 'ethan.brooks@outlook.com', status: 'in_progress', priority: 'normal', source: 'web', createdAt: days(0), updatedAt: days(0), assignee: 'You', messages: 1 },
      { id: 'RD-083105', tenantId: 'northstar', subject: 'App keeps signing me out', description: 'The app logs me out every time I close it. This started after the latest update.', requester: 'Samira Khan', email: 'samira.khan@gmail.com', status: 'open', priority: 'normal', source: 'api', createdAt: days(1), updatedAt: days(1), assignee: 'Unassigned', messages: 0 },
      { id: 'RD-082984', tenantId: 'northstar', subject: 'Invoice for my February subscription', description: 'Could you send me a copy of my latest invoice?', requester: 'Oliver Chen', email: 'oliver.chen@northstarmobility.com', status: 'resolved', priority: 'low', source: 'email', createdAt: days(1), updatedAt: days(1), assignee: 'Jordan Lee', messages: 1 },
      { id: 'RD-082811', tenantId: 'northstar', subject: 'Vehicle handoff went smoothly', description: 'Just wanted to say the team made pickup simple. Thanks!', requester: 'Nina Williams', email: 'nina.williams@gmail.com', status: 'resolved', priority: 'low', source: 'web', createdAt: days(3), updatedAt: days(3), assignee: 'You', messages: 0 },
      { id: 'RD-082760', tenantId: 'northstar', subject: 'Lost key card while travelling', description: 'I am in Denver this week and misplaced my key card. What is the fastest way to get a replacement?', requester: 'Leo Martin', email: 'leo.martin@gmail.com', status: 'open', priority: 'urgent', source: 'email', createdAt: days(4), updatedAt: days(4), assignee: 'Jordan Lee', messages: 3 },
      { id: 'FN-018321', tenantId: 'fieldnote', subject: 'Package marked delivered but not here', description: 'Tracking shows delivered yesterday afternoon, but nothing was at my front door.', requester: 'Avery Reed', email: 'avery.reed@gmail.com', status: 'open', priority: 'high', source: 'email', createdAt: days(0), updatedAt: days(0), assignee: 'Unassigned', messages: 1 },
      { id: 'FN-018297', tenantId: 'fieldnote', subject: 'Can I return an opened notebook?', description: 'I wrote on one page before realizing I bought the wrong size. Can I still exchange it?', requester: 'Taylor Morgan', email: 'taylor.morgan@fastmail.com', status: 'in_progress', priority: 'normal', source: 'web', createdAt: days(1), updatedAt: days(1), assignee: 'You', messages: 2 },
      { id: 'FN-018201', tenantId: 'fieldnote', subject: 'Wholesale order question', description: 'We run a small bookstore and would like to learn about your wholesale program.', requester: 'Jamie Flores', email: 'jamie@papertrailbooks.com', status: 'resolved', priority: 'low', source: 'api', createdAt: days(2), updatedAt: days(2), assignee: 'Morgan', messages: 1 }
    ],
    activities: [], gmailSeenIds: [], gmailOrgRequests: {}
  };
}
fs.mkdirSync(DATA_DIR, { recursive: true });
const emptyStore = { tenants: [], tickets: [], activities: [], gmailSeenIds: [], gmailOrgRequests: {} };
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify(process.env.NODE_ENV === 'production' ? emptyStore : seed(), null, 2));
let db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
if (process.env.NODE_ENV === 'production' && db.tenants.some(t => ['northstar', 'fieldnote'].includes(t.id))) throw new Error('Demo workspaces are present in data/store.json. Back up and remove demo data before production startup.');
function save() {
  const tempFile = `${DATA_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), { mode: 0o600 });
  fs.renameSync(tempFile, DATA_FILE);
}
function json(res, status, value) { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); }
function publicJson(req, res, status, value) { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': req.headers.origin || '*', 'vary': 'Origin' }); res.end(JSON.stringify(value)); }
function rateLimit(req, name, max, windowMs) {
  const now = Date.now(); const ip = req.socket.remoteAddress || 'unknown'; const key = `${name}:${ip}`; let record = rateBuckets.get(key);
  if (!record || record.resetAt <= now) { record = { count: 0, resetAt: now + windowMs }; rateBuckets.set(key, record); }
  record.count++; return record.count <= max;
}
function readBody(req) { return new Promise((resolve, reject) => { let data = ''; req.on('data', (chunk) => { data += chunk; if (data.length > 1_000_000) reject(new Error('Request too large')); }); req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('Invalid JSON body')); } }); req.on('error', reject); }); }
function publicTenant(t) { const { passwordHash, apiKey, gmail, ...safe } = t; return safe; }
function encryptSecret(value) {
  if (!process.env.GMAIL_TOKEN_ENCRYPTION_KEY) throw new Error('GMAIL_TOKEN_ENCRYPTION_KEY is required to store Gmail tokens securely.');
  const key = crypto.createHash('sha256').update(process.env.GMAIL_TOKEN_ENCRYPTION_KEY).digest();
  const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${ciphertext.toString('base64url')}`;
}
function decryptSecret(value) {
  const [iv, tag, ciphertext] = String(value || '').split('.');
  const key = crypto.createHash('sha256').update(process.env.GMAIL_TOKEN_ENCRYPTION_KEY || '').digest();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url')); decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
}
async function googleTokens(form) {
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
  const data = await response.json(); if (!response.ok) throw new Error(data.error_description || 'Google token exchange failed.'); return data;
}
async function gmailAccess(tenant) {
  if (!tenant.gmail?.refreshToken) throw new Error('Gmail is not connected for this workspace.');
  const refreshToken = decryptSecret(tenant.gmail.refreshToken);
  const data = await googleTokens({ client_id: process.env.GMAIL_CLIENT_ID, client_secret: process.env.GMAIL_CLIENT_SECRET, refresh_token: refreshToken, grant_type: 'refresh_token' });
  return data.access_token;
}
async function gmailRequest(tenant, endpoint, init = {}) {
  const accessToken = await gmailAccess(tenant);
  const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${endpoint}`, { ...init, headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', ...(init.headers || {}) } });
  const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error?.message || 'Gmail request failed.'); return data;
}
function decodeMimePart(payload, wanted = 'text/plain') {
  if (payload?.mimeType === wanted && payload.body?.data) return Buffer.from(payload.body.data, 'base64url').toString('utf8');
  for (const part of payload?.parts || []) { const found = decodeMimePart(part, wanted); if (found) return found; }
  return '';
}
function header(headers, key) { return (headers || []).find(h => h.name?.toLowerCase() === key.toLowerCase())?.value || ''; }
function emailFrom(value) { const match = String(value).match(/<([^>]+)>/); return (match ? match[1] : value).trim().toLowerCase(); }
async function sendGmail(tenant, to, subject, text, threadId, replyToId = '') {
  const email = `To: ${to}\r\nSubject: ${subject.replace(/[\r\n]/g, ' ')}\r\n${replyToId ? `In-Reply-To: ${replyToId}\r\nReferences: ${replyToId}\r\n` : ''}Content-Type: text/plain; charset=utf-8\r\n\r\n${text}`;
  return gmailRequest(tenant, 'messages/send', { method: 'POST', body: JSON.stringify({ raw: Buffer.from(email).toString('base64url'), ...(threadId ? { threadId } : {}) }) });
}
const gmailSyncLocks = new Set();
async function syncTenantGmail(tenant) {
  if (!tenant.gmail?.refreshToken || gmailSyncLocks.has(tenant.id)) return { imported: 0, unmatched: 0 };
  gmailSyncLocks.add(tenant.id);
  try {
    const result = await gmailRequest(tenant, `messages?maxResults=30&q=${encodeURIComponent('newer_than:30d in:inbox')}`);
    const seen = new Set(db.gmailSeenIds || []); let imported = 0; let unmatched = 0;
    for (const stub of result.messages || []) {
      if (seen.has(stub.id)) continue;
      const message = await gmailRequest(tenant, `messages/${encodeURIComponent(stub.id)}?format=full`); const headers = message.payload?.headers || [];
      const fromRaw = header(headers, 'From'); const from = emailFrom(fromRaw); const domain = from.split('@')[1]; const subject = header(headers, 'Subject') || '(no subject)';
      const autoSubmitted = header(headers, 'Auto-Submitted');
      if (!from || from === tenant.gmail.email.toLowerCase() || (autoSubmitted && autoSubmitted.toLowerCase() !== 'no')) { seen.add(stub.id); continue; }
      const text = decodeMimePart(message.payload) || message.snippet || '(No text content in this email.)';
      const organizationInReply = db.tenants.find(t => `${subject}\n${text}`.toLowerCase().includes(t.name.toLowerCase()) || `${subject}\n${text}`.toLowerCase().includes(t.slug.toLowerCase()));
      const match = db.tenants.find(t => t.domain.toLowerCase() === domain) || organizationInReply;
      if (match) {
        if (db.tickets.some(t => t.gmailMessageId === stub.id)) { seen.add(stub.id); continue; }
        const existing = db.tickets.find(t => t.tenantId === match.id && t.gmailThreadId === message.threadId);
        if (existing) {
          const messageId = header(headers, 'Message-ID'); existing.replies ||= []; existing.replies.push({ id: crypto.randomUUID(), author: existing.requester, body: text, createdAt: new Date().toISOString(), direction: 'inbound', delivered: true });
          existing.messages = Number(existing.messages || 0) + 1; existing.updatedAt = new Date().toISOString(); existing.gmailMessageId = stub.id; existing.gmailRfc822Id = messageId; save();
        } else {
          const ticket = createTicket(match, { subject, description: text, email: from, name: fromRaw.replace(/\s*<.*$/, '').replace(/^"|"$/g, '') || from.split('@')[0] }, 'email');
          ticket.gmailMessageId = stub.id; ticket.gmailThreadId = message.threadId; ticket.gmailRfc822Id = header(headers, 'Message-ID'); save();
          await sendGmail(tenant, from, `Re: ${subject}`, `Thanks for contacting us. Your request is with ${match.name}. We’ve logged it as ${ticket.id}.`, message.threadId, ticket.gmailRfc822Id);
        }
        imported++;
      } else {
        const requests = db.gmailOrgRequests || (db.gmailOrgRequests = {});
        const messageId = header(headers, 'Message-ID');
        if (requests[message.threadId]) { await sendGmail(tenant, from, `Re: ${subject}`, 'We could not find your organization in our support directory yet. Please contact your organization’s support administrator.', message.threadId, messageId); delete requests[message.threadId]; }
        else { await sendGmail(tenant, from, `Re: ${subject}`, 'We could not match your email domain to an organization in our support directory. Please reply with your organization name so we can check whether it is supported.', message.threadId, messageId); requests[message.threadId] = { from, askedAt: new Date().toISOString() }; }
        unmatched++;
      }
      seen.add(stub.id);
    }
    db.gmailSeenIds = [...seen].slice(-10000); tenant.gmail.lastSyncedAt = new Date().toISOString(); save();
    return { imported, unmatched, syncedAt: tenant.gmail.lastSyncedAt };
  } finally { gmailSyncLocks.delete(tenant.id); }
}
function auth(req) {
  const key = req.headers['x-api-key'];
  if (key) { const tenant = db.tenants.find((item) => item.apiKey === key); if (tenant) return { tenant, via: 'api' }; }
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const session = sessions.get(token);
  if (session && Date.now() - session.createdAt < 8 * 60 * 60_000) return { tenant: db.tenants.find((item) => item.id === session.tenantId), via: 'session' };
  if (session) sessions.delete(token);
  return null;
}
function createTicket(tenant, input, source) {
  const subject = String(input.subject || '').trim(); const description = String(input.description || '').trim(); const email = String(input.email || '').trim().toLowerCase();
  if (!subject || !description || !email || !email.includes('@')) throw new Error('Subject, description and a valid email are required.');
  const ticket = { id: makeTicketId(), tenantId: tenant.id, subject: subject.slice(0, 180), description: description.slice(0, 10000), requester: String(input.name || email.split('@')[0]).trim().slice(0, 100), email, status: 'open', priority: 'normal', source, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), assignee: 'Unassigned', messages: 0, replies: [] };
  db.tickets.unshift(ticket); save(); return ticket;
}
function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`); const p = url.pathname;
  if (req.method === 'OPTIONS' && p === '/api/public/tickets') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST,OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600' }); return res.end(); }
  if (req.method === 'OPTIONS') return json(res, 204, {});
  if (req.method === 'GET' && p === '/api/health') return json(res, 200, { ok: true, service: 'Relaydesk API', version: '1.0' });
  if (req.method === 'GET' && p === '/api/public/tenants') return json(res, 200, { data: db.tenants.map((t) => ({ slug: t.slug, name: t.name, brandColor: t.brandColor })) });
  if (req.method === 'POST' && p === '/api/auth/register') {
    if (!rateLimit(req, 'register', 5, 60 * 60_000)) return json(res, 429, { error: 'Too many workspace creation attempts. Try again later.' });
    return readBody(req).then((body) => {
      const name = String(body.name || '').trim().slice(0, 90); const domain = String(body.domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
      const inbox = String(body.inbox || `support@${domain}`).trim().toLowerCase(); const ownerEmail = String(body.email || '').trim().toLowerCase(); const password = String(body.password || '');
      if (name.length < 2 || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inbox)) return json(res, 400, { error: 'Enter a workspace name, valid organization domain, email address and support inbox.' });
      if (ownerEmail.split('@')[1].toLowerCase() !== domain) return json(res, 400, { error: 'Use an owner email address on your organization domain.' });
      if (password.length < 12) return json(res, 400, { error: 'Choose a password with at least 12 characters.' });
      if (db.tenants.some(t => t.domain.toLowerCase() === domain || t.name.toLowerCase() === name.toLowerCase())) return json(res, 409, { error: 'A workspace with that domain or name already exists.' });
      const baseSlug = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'workspace';
      let slug = baseSlug; let suffix = 2; while (db.tenants.some(t => t.slug === slug)) slug = `${baseSlug}-${suffix++}`;
      const tenant = { id: crypto.randomUUID(), slug, name, domain, inbox, ownerEmail, passwordHash: passwordHash(password), apiKey: `rd_live_${crypto.randomBytes(32).toString('base64url')}`, brandColor: '#28664e', members: 1, createdAt: new Date().toISOString() };
      db.tenants.push(tenant); save();
      const token = crypto.randomBytes(32).toString('hex'); sessions.set(token, { tenantId: tenant.id, createdAt: Date.now() });
      return json(res, 201, { token, tenant: publicTenant(tenant) });
    }).catch((e) => json(res, 400, { error: e.message }));
  }
  if (req.method === 'POST' && p === '/api/auth/login') {
    if (!rateLimit(req, 'login', 12, 10 * 60_000)) return json(res, 429, { error: 'Too many sign-in attempts. Please try again shortly.' });
    return readBody(req).then((body) => {
    const tenant = db.tenants.find((t) => t.id === body.tenant || t.slug === body.tenant || t.name.toLowerCase() === String(body.tenant || '').toLowerCase());
    const verified = tenant && (!tenant.ownerEmail || tenant.ownerEmail.toLowerCase() === String(body.email || '').trim().toLowerCase()) && verifyPassword(String(body.password || ''), tenant.passwordHash);
    if (!tenant || !verified) return json(res, 401, { error: 'Those workspace credentials did not match.' });
    if (verified === 'legacy') { tenant.passwordHash = passwordHash(String(body.password)); save(); }
    const token = crypto.randomBytes(32).toString('hex'); sessions.set(token, { tenantId: tenant.id, createdAt: Date.now() });
    return json(res, 200, { token, tenant: publicTenant(tenant) });
    }).catch((e) => json(res, 400, { error: e.message }));
  }
  if (req.method === 'POST' && p === '/api/public/tickets') {
    if (!rateLimit(req, 'public-ticket', 8, 10 * 60_000)) return publicJson(req, res, 429, { error: 'Too many requests. Please try again later.' });
    return readBody(req).then((body) => {
    const tenant = db.tenants.find((t) => t.slug === body.tenant || t.id === body.tenant);
    if (!tenant) return publicJson(req, res, 404, { error: 'Workspace not found.' });
    try { return publicJson(req, res, 201, { data: createTicket(tenant, body, 'web') }); } catch (e) { return publicJson(req, res, 400, { error: e.message }); }
    }).catch((e) => publicJson(req, res, 400, { error: e.message }));
  }
  if (req.method === 'POST' && p === '/api/email/ingest') {
    if (!process.env.EMAIL_INGEST_SECRET) return json(res, 503, { error: 'Email-ingest authentication is not configured.' });
    if (req.headers['x-ingest-secret'] !== process.env.EMAIL_INGEST_SECRET) return json(res, 401, { error: 'Invalid email-ingest credential.' });
    return readBody(req).then((body) => {
    const sender = String(body.from || '').trim().toLowerCase(); const domain = sender.split('@')[1];
    const organization = String(body.organization || '').trim().toLowerCase();
    const tenant = db.tenants.find((t) => t.domain.toLowerCase() === domain || (organization && (t.name.toLowerCase() === organization || t.slug.toLowerCase() === organization)));
    if (!tenant && organization) return json(res, 202, { outcome: 'unknown_organization', reply: `We could not find ${body.organization} in our workspace directory yet. Please contact your organization’s support administrator.` });
    if (!tenant) return json(res, 202, { outcome: 'organization_required', reply: 'We could not match your email domain to a workspace. Please reply with your organization name so we can check our directory.' });
    try { const ticket = createTicket(tenant, { name: body.name || sender.split('@')[0], email: sender, subject: body.subject || '(no subject)', description: body.text || body.description || '' }, 'email'); return json(res, 201, { outcome: 'ticket_created', data: ticket, reply: `Your request is logged as ${ticket.id}.` }); } catch (e) { return json(res, 400, { error: e.message }); }
    }).catch((e) => json(res, 400, { error: e.message }));
  }

  if (req.method === 'GET' && (p === '/auth/google/callback' || (p === '/' && url.searchParams.has('code') && url.searchParams.has('state')))) {
    const state = url.searchParams.get('state'); const pending = gmailStates.get(state); gmailStates.delete(state);
    if (!pending || pending.expiresAt < Date.now()) { res.writeHead(400); return res.end('Gmail connection expired. Return to Relaydesk and try again.'); }
    if (url.searchParams.has('error')) { res.writeHead(303, { location: '/?gmail=cancelled#integrations' }); return res.end(); }
    Promise.resolve().then(async () => {
      const tokens = await googleTokens({ code: url.searchParams.get('code'), client_id: process.env.GMAIL_CLIENT_ID, client_secret: process.env.GMAIL_CLIENT_SECRET, redirect_uri: process.env.GMAIL_REDIRECT_URI, code_verifier: pending.codeVerifier, grant_type: 'authorization_code' });
      const profileResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', { headers: { authorization: `Bearer ${tokens.access_token}` } }); const profile = await profileResponse.json();
      if (!profile.email) throw new Error('Google did not return an email address.');
      const tenant = db.tenants.find(t => t.id === pending.tenantId); if (!tenant) throw new Error('Workspace no longer exists.');
      const previousRefresh = tenant.gmail?.refreshToken && decryptSecret(tenant.gmail.refreshToken);
      tenant.gmail = { email: profile.email, refreshToken: encryptSecret(tokens.refresh_token || previousRefresh), connectedAt: new Date().toISOString(), lastSyncedAt: tenant.gmail?.lastSyncedAt || null };
      save(); res.writeHead(303, { location: '/?gmail=connected#integrations' }); res.end();
    }).catch((error) => { res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }); res.end(`Could not connect Gmail: ${error.message}`); });
    return;
  }

  if (!p.startsWith('/api/')) {
    const requested = p === '/' || p === '/demo' ? 'index.html' : decodeURIComponent(p.slice(1)); const resolved = path.resolve(ROOT, 'public', requested);
    if (!resolved.startsWith(path.resolve(ROOT, 'public') + path.sep) && resolved !== path.resolve(ROOT, 'public', 'index.html')) { res.writeHead(403); return res.end('Forbidden'); }
    return fs.readFile(resolved, (err, data) => { if (err) { res.writeHead(404); return res.end('Not found'); } res.writeHead(200, { 'content-type': mime[path.extname(resolved)] || 'application/octet-stream' }); res.end(data); });
  }

  const identity = auth(req);
  if (!identity) return json(res, 401, { error: 'Sign in or provide a valid x-api-key.' });
  const { tenant } = identity;
  if (req.method === 'GET' && p === '/api/me') return json(res, 200, { data: publicTenant(tenant) });
  if (req.method === 'GET' && p === '/api/tickets') {
    const all = db.tickets.filter((t) => t.tenantId === tenant.id);
    const status = url.searchParams.get('status'); const query = (url.searchParams.get('q') || '').toLowerCase();
    const tickets = all.filter((t) => (!status || status === 'all' || t.status === status) && (!query || `${t.id} ${t.subject} ${t.requester} ${t.email}`.toLowerCase().includes(query)));
    return json(res, 200, { data: tickets, meta: { total: all.length } });
  }
  if (req.method === 'GET' && p === '/api/overview') {
    const tickets = db.tickets.filter((t) => t.tenantId === tenant.id);
    return json(res, 200, { data: { open: tickets.filter((t) => t.status === 'open').length, inProgress: tickets.filter((t) => t.status === 'in_progress').length, resolved: tickets.filter((t) => t.status === 'resolved').length, total: tickets.length, recent: tickets.slice(0, 5) } });
  }
  if (req.method === 'POST' && p === '/api/integrations/gmail/start') {
    if (!process.env.GMAIL_CLIENT_ID || !process.env.GMAIL_CLIENT_SECRET || !process.env.GMAIL_REDIRECT_URI || !process.env.GMAIL_TOKEN_ENCRYPTION_KEY) return json(res, 503, { error: 'Gmail setup is incomplete. Configure the Google OAuth client, callback URL, and token encryption key.' });
    const state = crypto.randomBytes(32).toString('base64url'); const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    gmailStates.set(state, { tenantId: tenant.id, codeVerifier, expiresAt: Date.now() + 10 * 60 * 1000 });
    const query = new URLSearchParams({ client_id: process.env.GMAIL_CLIENT_ID, redirect_uri: process.env.GMAIL_REDIRECT_URI, response_type: 'code', access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', scope: 'openid email https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send', state, code_challenge: codeChallenge, code_challenge_method: 'S256' });
    return json(res, 200, { url: `https://accounts.google.com/o/oauth2/v2/auth?${query}` });
  }
  if (req.method === 'POST' && p === '/api/integrations/gmail/disconnect') { delete tenant.gmail; save(); return json(res, 200, { ok: true }); }
  if (req.method === 'POST' && p === '/api/integrations/gmail/sync') return Promise.resolve().then(async () => {
    if (!tenant.gmail?.refreshToken) return json(res, 409, { error: 'Connect Gmail first.' });
    return json(res, 200, { data: await syncTenantGmail(tenant) });
  }).catch((e) => json(res, 502, { error: `Gmail sync failed: ${e.message}` }));
  const ticketRoute = p.match(/^\/api\/tickets\/([^/]+)$/);
  const replyRoute = p.match(/^\/api\/tickets\/([^/]+)\/replies$/);
  if (replyRoute && req.method === 'POST') return readBody(req).then(async (body) => {
    const ticket = db.tickets.find((t) => t.id === decodeURIComponent(replyRoute[1]) && t.tenantId === tenant.id);
    if (!ticket) return json(res, 404, { error: 'Ticket not found.' });
    const message = String(body.body || '').trim();
    if (!message || message.length > 10000) return json(res, 400, { error: 'Reply must contain between 1 and 10,000 characters.' });
    ticket.replies ||= [];
    let delivered = false;
    if (tenant.gmail?.refreshToken) await sendGmail(tenant, ticket.email, `Re: ${ticket.subject}`, message, ticket.gmailThreadId, ticket.gmailRfc822Id);
    delivered = Boolean(tenant.gmail?.refreshToken);
    const reply = { id: crypto.randomUUID(), author: 'Jordan Lee', body: message, createdAt: new Date().toISOString(), direction: 'outbound', delivered };
    ticket.replies.push(reply); ticket.messages = Number(ticket.messages || 0) + 1; ticket.updatedAt = reply.createdAt; save();
    return json(res, 201, { data: reply, delivery: delivered ? 'sent' : 'stored' });
  }).catch((e) => json(res, 400, { error: e.message }));
  if (ticketRoute && req.method === 'PATCH') return readBody(req).then((body) => {
    const ticket = db.tickets.find((t) => t.id === decodeURIComponent(ticketRoute[1]) && t.tenantId === tenant.id);
    if (!ticket) return json(res, 404, { error: 'Ticket not found.' });
    if (body.status && !['open', 'in_progress', 'resolved'].includes(body.status)) return json(res, 400, { error: 'Status must be open, in_progress or resolved.' });
    if (body.status) ticket.status = body.status;
    if (body.priority && ['low', 'normal', 'high', 'urgent'].includes(body.priority)) ticket.priority = body.priority;
    if (body.assignee) ticket.assignee = String(body.assignee).slice(0, 100);
    ticket.updatedAt = new Date().toISOString(); save(); return json(res, 200, { data: ticket });
  }).catch((e) => json(res, 400, { error: e.message }));
  if (req.method === 'POST' && p === '/api/tickets') return readBody(req).then((body) => { try { return json(res, 201, { data: createTicket(tenant, body, 'api') }); } catch (e) { return json(res, 400, { error: e.message }); } }).catch((e) => json(res, 400, { error: e.message }));
  if (req.method === 'GET' && p === '/api/integrations') return json(res, 200, { data: { apiKey: tenant.apiKey, inbox: tenant.inbox, domain: tenant.domain, gmailConnected: Boolean(tenant.gmail?.refreshToken), gmailEmail: tenant.gmail?.email || null, gmailLastSyncedAt: tenant.gmail?.lastSyncedAt || null } });
  if (req.method === 'POST' && p === '/api/auth/logout') { const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, ''); sessions.delete(token); return json(res, 200, { ok: true }); }
  return json(res, 404, { error: 'Route not found.' });
}
const gmailPoll = setInterval(() => {
  for (const tenant of db.tenants) if (tenant.gmail?.refreshToken) syncTenantGmail(tenant).catch(error => console.error(`Gmail sync failed for ${tenant.slug}: ${error.message}`));
}, 90_000);
gmailPoll.unref();
http.createServer((req, res) => {
  res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'strict-origin-when-cross-origin'); res.setHeader('x-frame-options', 'DENY'); res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  route(req, res);
}).listen(PORT, () => console.log(`Relaydesk running at http://localhost:${PORT}`));
