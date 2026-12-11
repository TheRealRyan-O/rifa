// Camada de dados da rifa.
// Com firebaseConfig preenchido → Firebase Realtime Database (todos veem tudo em tempo real).
// Sem configuração → modo demonstração (localStorage, sincroniza só entre abas do mesmo navegador).
import { firebaseConfig } from './firebase-config.js';

export const DEMO = !firebaseConfig.apiKey;
export const TOTAL = 500;
const MAX_POR_PEDIDO = 60;
const SDK = 'https://www.gstatic.com/firebasejs/13.5.0';

const B = DEMO ? demoBackend() : await firebaseBackend();

// ---------------- Backend Firebase ----------------
async function firebaseBackend() {
  const { initializeApp } = await import(`${SDK}/firebase-app.js`);
  const D = await import(`${SDK}/firebase-database.js`);
  const A = await import(`${SDK}/firebase-auth.js`);
  const app = initializeApp(firebaseConfig);
  const db = D.getDatabase(app);
  const auth = A.getAuth(app);
  return {
    get: async path => (await D.get(D.ref(db, path))).val(),
    update: updates => D.update(D.ref(db), updates),
    listen: (path, cb, onErr) => D.onValue(D.ref(db, path), s => cb(s.val()), e => onErr && onErr(e)),
    newId: path => D.push(D.ref(db, path)).key,
    now: () => D.serverTimestamp(),
    login: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
    logout: () => A.signOut(auth),
    onAuth: cb => A.onAuthStateChanged(auth, cb),
  };
}

// ---------------- Backend de demonstração ----------------
function demoBackend() {
  const KEY = 'rifa_demo_db';
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const subs = new Set();
  const emit = () => subs.forEach(f => f());
  window.addEventListener('storage', e => { if (e.key === KEY) emit(); });
  const at = (obj, path) => path.split('/').filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), obj);
  const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  let user = JSON.parse(sessionStorage.getItem('rifa_demo_user') || 'null');
  const authSubs = new Set();
  return {
    get: async path => clone(at(load(), path)),
    update: async updates => {
      const d = load();
      for (const [path, val] of Object.entries(updates)) {
        const keys = path.split('/').filter(Boolean);
        let o = d;
        keys.slice(0, -1).forEach(k => { if (typeof o[k] !== 'object' || o[k] === null) o[k] = {}; o = o[k]; });
        const last = keys[keys.length - 1];
        if (val === null) delete o[last]; else o[last] = clone(val);
      }
      localStorage.setItem(KEY, JSON.stringify(d));
      emit();
    },
    listen: (path, cb) => {
      const f = () => cb(clone(at(load(), path)));
      subs.add(f); setTimeout(f);
      return () => subs.delete(f);
    },
    newId: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10),
    now: () => Date.now(),
    login: async (email, pw) => {
      if (pw !== 'admin123') { const e = new Error(); e.code = 'auth/invalid-credential'; throw e; }
      user = { email }; sessionStorage.setItem('rifa_demo_user', JSON.stringify(user));
      authSubs.forEach(f => f(user));
    },
    logout: async () => { user = null; sessionStorage.removeItem('rifa_demo_user'); authSubs.forEach(f => f(null)); },
    onAuth: cb => { authSubs.add(cb); setTimeout(() => cb(user)); return () => authSubs.delete(cb); },
  };
}

// ---------------- Regras da rifa (iguais nos dois modos) ----------------
export const price = q => Math.floor(q / 3) * 10 + (q % 3) * 5; // 1 = R$5 · 3 = R$10
export const maskPhone = p => '(**) *****-**' + String(p || '').replace(/\D/g, '').slice(-2);
const key = n => 'n' + n;

export function numbersToArray(map) {
  map = map || {};
  return Array.from({ length: TOTAL }, (_, i) => {
    const x = map[key(i + 1)];
    return x ? { n: i + 1, s: x.s, name: x.name, phone: x.phone, req: x.req } : { n: i + 1, s: 'free' };
  });
}
const listToArray = obj => Object.entries(obj || {}).map(([id, v]) => ({ id, ...v }));

export const onNumbers = cb => B.listen('numbers', v => cb(numbersToArray(v)));
export const onDraws = cb => B.listen('draws', v => cb(listToArray(v).sort((a, b) => a.at - b.at)));
export const onStatus = (id, cb) => B.listen('status/' + id, cb, () => cb(null));

function takenError(taken) {
  const e = new Error(`Estes números acabaram de ser ocupados: ${taken.join(', ')}`);
  e.taken = taken; return e;
}

export async function createRequest({ name, phone, numbers }) {
  name = String(name || '').trim().replace(/\s+/g, ' ');
  phone = String(phone || '').replace(/\D/g, '');
  const nums = [...new Set(numbers.map(Number))].sort((a, b) => a - b);
  if (name.length < 2 || name.length > 60) throw new Error('Informe seu nome (2 a 60 letras).');
  if (phone.length < 10 || phone.length > 11) throw new Error('Telefone inválido. Use DDD + número.');
  if (!nums.length) throw new Error('Escolha pelo menos 1 número.');
  if (nums.length > MAX_POR_PEDIDO) throw new Error(`Máximo de ${MAX_POR_PEDIDO} números por pedido.`);
  if (nums.some(n => !Number.isInteger(n) || n < 1 || n > TOTAL)) throw new Error('Número inválido.');

  const current = (await B.get('numbers')) || {};
  const taken = nums.filter(n => current[key(n)]);
  if (taken.length) throw takenError(taken);

  const id = B.newId('requests');
  const total = price(nums.length);
  const createdAt = B.now();
  const u = {};
  u['requests/' + id] = { name, phone, numbers: nums, total, status: 'pending', createdAt };
  u['status/' + id] = { name, numbers: nums, total, status: 'pending', createdAt };
  nums.forEach(n => { u['numbers/' + key(n)] = { s: 'pending', name, phone: maskPhone(phone), req: id }; });
  try {
    await B.update(u); // tudo ou nada: se um número foi pego no mesmo instante, nada é gravado
  } catch {
    const again = (await B.get('numbers')) || {};
    const t = nums.filter(n => again[key(n)]);
    if (t.length) throw takenError(t);
    throw new Error('Não foi possível enviar o pedido. Tente de novo.');
  }
  return { id, total, numbers: nums };
}

// ---------------- Admin ----------------
export async function adminLogin(email, password) {
  try { await B.login(email.trim(), password); }
  catch (e) {
    const c = e.code || '';
    if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) throw new Error('E-mail ou senha incorretos.');
    if (/too-many-requests/.test(c)) throw new Error('Muitas tentativas. Espere alguns minutos.');
    throw new Error('Não foi possível entrar: ' + (e.message || c));
  }
}
export const adminLogout = () => B.logout();
export const onAuth = cb => B.onAuth(cb);
export const onRequests = (cb, onErr) =>
  B.listen('requests', v => cb(listToArray(v).sort((a, b) => b.createdAt - a.createdAt)), onErr);

export async function approve(id) {
  const r = await B.get('requests/' + id);
  if (!r) throw new Error('Pedido não encontrado.');
  const current = (await B.get('numbers')) || {};
  if (r.numbers.some(n => current[key(n)] && current[key(n)].req !== id))
    throw new Error('Alguns números deste pedido já foram ocupados por outra pessoa.');
  const u = { [`requests/${id}/status`]: 'approved', [`status/${id}/status`]: 'approved' };
  r.numbers.forEach(n => { u['numbers/' + key(n)] = { s: 'sold', name: r.name, phone: maskPhone(r.phone), req: id }; });
  await B.update(u);
}

export async function reject(id) {
  const r = await B.get('requests/' + id);
  if (!r) throw new Error('Pedido não encontrado.');
  const current = (await B.get('numbers')) || {};
  const u = { [`requests/${id}/status`]: 'rejected', [`status/${id}/status`]: 'rejected' };
  r.numbers.forEach(n => { if (current[key(n)] && current[key(n)].req === id) u['numbers/' + key(n)] = null; });
  await B.update(u);
}

// Muda nome, telefone e/ou números de um pedido (mantém o status: pendente, aprovado ou recusado)
export async function editRequest(id, { name, phone, numbers }) {
  const r = await B.get('requests/' + id);
  if (!r) throw new Error('Pedido não encontrado.');
  name = String(name ?? r.name).trim().replace(/\s+/g, ' ');
  phone = String(phone ?? r.phone).replace(/\D/g, '');
  const nums = [...new Set((numbers ?? r.numbers).map(Number))].sort((a, b) => a - b);
  if (name.length < 2 || name.length > 60) throw new Error('Nome deve ter de 2 a 60 letras.');
  if (phone.length < 10 || phone.length > 11) throw new Error('Telefone inválido. Use DDD + número.');
  if (!nums.length) throw new Error('O pedido precisa de pelo menos 1 número. Para tirar tudo, use Excluir.');
  if (nums.some(n => !Number.isInteger(n) || n < 1 || n > TOTAL)) throw new Error(`Os números vão de 1 a ${TOTAL}.`);
  const current = (await B.get('numbers')) || {};
  const taken = nums.filter(n => current[key(n)] && current[key(n)].req !== id);
  if (taken.length) throw new Error(`Já são de outra pessoa: ${taken.join(', ')}`);
  const total = price(nums.length);
  const u = {
    [`requests/${id}/name`]: name, [`requests/${id}/phone`]: phone,
    [`requests/${id}/numbers`]: nums, [`requests/${id}/total`]: total,
    [`status/${id}/name`]: name, [`status/${id}/numbers`]: nums, [`status/${id}/total`]: total,
  };
  // solta os números antigos deste pedido
  Object.entries(current).forEach(([k, v]) => { if (v.req === id && !nums.includes(+k.slice(1))) u['numbers/' + k] = null; });
  // marca os novos (pedido recusado não ocupa números)
  if (r.status !== 'rejected') {
    const s = r.status === 'approved' ? 'sold' : 'pending';
    nums.forEach(n => { u['numbers/' + key(n)] = { s, name, phone: maskPhone(phone), req: id }; });
  }
  await B.update(u);
  return { total, numbers: nums };
}

// Apaga um pedido de vez e libera os números dele
export async function deleteRequest(id) {
  const current = (await B.get('numbers')) || {};
  const u = { ['requests/' + id]: null, ['status/' + id]: null };
  Object.entries(current).forEach(([k, v]) => { if (v.req === id) u['numbers/' + k] = null; });
  await B.update(u);
}

export async function runDraw(numbersArr) {
  const sold = numbersArr.filter(x => x.s === 'sold');
  if (!sold.length) throw new Error('Nenhum número vendido (aprovado) para sortear.');
  const rnd = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  const w = sold[Math.floor(rnd * sold.length)];
  const id = B.newId('draws');
  await B.update({ ['draws/' + id]: { number: w.n, name: w.name, phone: w.phone, req: w.req, at: B.now() } });
  return { id, number: w.n, name: w.name, req: w.req };
}

export async function backupAndReset() {
  const backup = {
    // "status" não entra: é cópia de "requests" e as regras não deixam ler a lista inteira
    numbers: await B.get('numbers'), requests: await B.get('requests'),
    draws: await B.get('draws'), exportedAt: new Date().toISOString(),
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
  a.download = `rifa-backup-${Date.now()}.json`;
  a.click();
  await B.update({ numbers: null, requests: null, status: null, draws: null });
}
