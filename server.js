// Servidor da Rifa — sem dependências externas (Node 18+)
// Uso: node server.js   (opcional: PORT=3000 ADMIN_PASSWORD=suasenha)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const TOTAL = 300;
const MAX_POR_PEDIDO = 60;
const DATA = path.join(__dirname, 'data.json');
const PUB = path.join(__dirname, 'public');

// ---------- dados ----------
let db = { requests: [], draws: [] };
try { db = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch { /* primeiro uso */ }
function save() { fs.writeFileSync(DATA, JSON.stringify(db, null, 2)); }

// 1 número = R$5 · pacote de 3 = R$10
function price(q) { return Math.floor(q / 3) * 10 + (q % 3) * 5; }

function maskPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  return '(**) *****-**' + d.slice(-2);
}

function numbersMap() {
  const map = new Map(); // n -> request
  for (const r of db.requests) {
    if (r.status === 'rejected') continue;
    for (const n of r.numbers) map.set(n, r);
  }
  return map;
}

function publicState() {
  const map = numbersMap();
  const numbers = [];
  for (let n = 1; n <= TOTAL; n++) {
    const r = map.get(n);
    numbers.push(r
      ? { n, s: r.status === 'approved' ? 'sold' : 'pending', name: r.name, phone: maskPhone(r.phone) }
      : { n, s: 'free' });
  }
  return {
    total: TOTAL,
    numbers,
    draws: db.draws.map(d => ({ id: d.id, number: d.number, name: d.name, phone: maskPhone(d.phone), at: d.at })),
  };
}

function adminState() {
  const st = publicState();
  const map = numbersMap();
  for (const x of st.numbers) { const r = map.get(x.n); if (r) x.phoneFull = r.phone; }
  st.draws = db.draws;
  st.requests = db.requests.slice().reverse();
  return st;
}

// ---------- tempo real (SSE) ----------
const clients = new Set();
function sendEvent(res, data) { res.write(`event: state\ndata: ${JSON.stringify(data)}\n\n`); }
function broadcast() {
  const pub = publicState();
  let adm = null;
  for (const c of clients) {
    if (c.admin) sendEvent(c.res, adm || (adm = adminState()));
    else sendEvent(c.res, pub);
  }
}
setInterval(() => { for (const c of clients) c.res.write(': ping\n\n'); }, 20000);

function sse(req, res, admin) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const c = { res, admin };
  clients.add(c);
  sendEvent(res, admin ? adminState() : publicState());
  req.on('close', () => clients.delete(c));
}

// ---------- helpers HTTP ----------
function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', ch => { b += ch; if (b.length > 1e5) { reject(new Error('corpo grande demais')); req.destroy(); } });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch { reject(new Error('JSON inválido')); } });
  });
}
const tokens = new Set();
function isAdmin(req, url) {
  const t = req.headers['x-admin-token'] || url.searchParams.get('token');
  return t && tokens.has(t);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function serveStatic(res, p) {
  if (p === '/') p = '/index.html';
  if (p === '/admin') p = '/admin.html';
  const file = path.normalize(path.join(PUB, p));
  if (!file.startsWith(PUB)) return json(res, 403, { error: 'Proibido' });
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404, { error: 'Não encontrado' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

// ---------- rotas ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const M = req.method;
  try {
    if (p === '/api/events') return sse(req, res, false);
    if (p === '/api/state' && M === 'GET') return json(res, 200, publicState());

    // Cliente envia pedido de cadastro
    if (p === '/api/requests' && M === 'POST') {
      const b = await readBody(req);
      const name = String(b.name || '').trim().replace(/\s+/g, ' ');
      const phone = String(b.phone || '').replace(/\D/g, '');
      const nums = [...new Set((b.numbers || []).map(Number))];
      if (name.length < 3 || name.length > 60) return json(res, 400, { error: 'Informe seu nome (3 a 60 letras).' });
      if (phone.length < 10 || phone.length > 11) return json(res, 400, { error: 'Telefone inválido. Use DDD + número.' });
      if (!nums.length) return json(res, 400, { error: 'Escolha pelo menos 1 número.' });
      if (nums.length > MAX_POR_PEDIDO) return json(res, 400, { error: `Máximo de ${MAX_POR_PEDIDO} números por pedido.` });
      if (nums.some(n => !Number.isInteger(n) || n < 1 || n > TOTAL)) return json(res, 400, { error: 'Número inválido.' });
      const map = numbersMap();
      const taken = nums.filter(n => map.has(n));
      if (taken.length) return json(res, 409, { error: `Estes números acabaram de ser ocupados: ${taken.join(', ')}`, taken });
      const r = {
        id: crypto.randomUUID(), name, phone, numbers: nums.sort((a, b) => a - b),
        total: price(nums.length), status: 'pending', createdAt: new Date().toISOString(),
      };
      db.requests.push(r); save(); broadcast();
      return json(res, 201, { id: r.id, total: r.total, numbers: r.numbers, status: r.status });
    }

    let m = p.match(/^\/api\/requests\/([\w-]+)$/);
    if (m && M === 'GET') {
      const r = db.requests.find(x => x.id === m[1]);
      if (!r) return json(res, 404, { error: 'Pedido não encontrado' });
      return json(res, 200, { id: r.id, name: r.name, numbers: r.numbers, total: r.total, status: r.status, createdAt: r.createdAt });
    }

    // ---- Admin ----
    if (p === '/api/admin/login' && M === 'POST') {
      const b = await readBody(req);
      const a = Buffer.from(String(b.password || '')), e = Buffer.from(ADMIN_PASSWORD);
      if (a.length !== e.length || !crypto.timingSafeEqual(a, e)) return json(res, 401, { error: 'Senha incorreta' });
      const t = crypto.randomBytes(24).toString('hex'); tokens.add(t);
      return json(res, 200, { token: t });
    }
    if (p.startsWith('/api/admin/')) {
      if (!isAdmin(req, url)) return json(res, 401, { error: 'Não autorizado' });
      if (p === '/api/admin/events') return sse(req, res, true);
      if (p === '/api/admin/ping') return json(res, 200, { ok: true });

      m = p.match(/^\/api\/admin\/requests\/([\w-]+)\/(approve|reject)$/);
      if (m && M === 'POST') {
        const r = db.requests.find(x => x.id === m[1]);
        if (!r) return json(res, 404, { error: 'Pedido não encontrado' });
        if (m[2] === 'approve') {
          if (r.status === 'rejected') {
            const map = numbersMap();
            if (r.numbers.some(n => map.has(n))) return json(res, 409, { error: 'Alguns números deste pedido já foram ocupados por outra pessoa.' });
          }
          r.status = 'approved'; r.approvedAt = new Date().toISOString();
        } else {
          r.status = 'rejected'; r.rejectedAt = new Date().toISOString();
        }
        save(); broadcast();
        return json(res, 200, { ok: true });
      }

      if (p === '/api/admin/draw' && M === 'POST') {
        const map = numbersMap();
        const sold = [...map.entries()].filter(([, r]) => r.status === 'approved');
        if (!sold.length) return json(res, 400, { error: 'Nenhum número vendido (aprovado) para sortear.' });
        const [number, r] = sold[crypto.randomInt(sold.length)];
        const d = { id: crypto.randomUUID(), number, requestId: r.id, name: r.name, phone: r.phone, at: new Date().toISOString() };
        db.draws.push(d); save(); broadcast();
        return json(res, 200, d);
      }

      if (p === '/api/admin/reset' && M === 'POST') {
        fs.writeFileSync(path.join(__dirname, `backup-${Date.now()}.json`), JSON.stringify(db, null, 2));
        db = { requests: [], draws: [] }; save(); broadcast();
        return json(res, 200, { ok: true });
      }
      return json(res, 404, { error: 'Rota não encontrada' });
    }

    if (M === 'GET') return serveStatic(res, p);
    return json(res, 404, { error: 'Rota não encontrada' });
  } catch (e) {
    return json(res, 400, { error: e.message || 'Erro' });
  }
});

server.listen(PORT, () => {
  console.log(`Rifa rodando em http://localhost:${PORT}`);
  console.log(`Painel admin:  http://localhost:${PORT}/admin  (senha: ${ADMIN_PASSWORD === 'admin123' ? 'admin123 — troque com ADMIN_PASSWORD' : 'definida em ADMIN_PASSWORD'})`);
});
