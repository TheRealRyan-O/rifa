// Funções compartilhadas entre painel do cliente e painel admin
const PRICE = q => Math.floor(q / 3) * 10 + (q % 3) * 5; // 1 = R$5 · 3 = R$10
const BRL = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS_TXT = { free: 'Disponível', pending: 'Reservado (aguardando aprovação)', sold: 'Comprado' };
const REQ_TXT = { pending: 'Aguardando', approved: 'Aprovado', rejected: 'Recusado' };

function toast(text, ms = 3500) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

// Conexão em tempo real (Server-Sent Events). Reconecta sozinho.
function connectLive(url, onState) {
  const es = new EventSource(url);
  es.addEventListener('state', e => onState(JSON.parse(e.data)));
  return es;
}

function countStatus(numbers) {
  const c = { free: 0, pending: 0, sold: 0 };
  numbers.forEach(x => c[x.s]++);
  return c;
}

// Desenha a grade de 500 números
function renderGrid(el, numbers, opts = {}) {
  const { selected = new Set(), winners = new Set(), mine = new Set() } = opts;
  el.innerHTML = numbers.map(x => {
    let cls = 'num ' + x.s;
    if (x.s === 'free' && selected.has(x.n)) cls += ' selected';
    if (winners.has(x.n)) cls += ' winner';
    if (mine.has(x.n)) cls += ' mine';
    const first = x.name ? esc(x.name.split(' ')[0]) : '';
    const title = x.name ? `${x.n} — ${x.name} — ${STATUS_TXT[x.s]}` : `${x.n} — Disponível`;
    return `<div class="${cls}" data-n="${x.n}" title="${esc(title)}">${String(x.n).padStart(3, '0')}${first ? `<small>${first}</small>` : ''}</div>`;
  }).join('');
}

// "Printar": gera uma imagem PNG da rifa com números disponíveis e comprados
function exportPNG(state, title = 'Rifa') {
  const cols = 20, rows = Math.ceil(state.total / cols);
  const cw = 68, ch = 52, gap = 5, pad = 32, head = 130, foot = 40;
  const W = pad * 2 + cols * (cw + gap) - gap;
  const H = head + rows * (ch + gap) - gap + pad + foot;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#0f172a'; g.fillRect(0, 0, W, H);

  const cnt = countStatus(state.numbers);
  g.fillStyle = '#fff'; g.font = 'bold 34px system-ui, sans-serif';
  g.fillText('🎟️ ' + title, pad, 50);
  g.font = '18px system-ui, sans-serif'; g.fillStyle = '#cbd5e1';
  g.fillText(`1 número = R$ 5,00  ·  3 números = R$ 10,00   |   ${new Date().toLocaleString('pt-BR')}`, pad, 80);

  const legend = [['#f8fafc', `Disponíveis: ${cnt.free}`], ['#f59e0b', `Reservados: ${cnt.pending}`], ['#ef4444', `Comprados: ${cnt.sold}`]];
  let lx = pad;
  g.font = 'bold 18px system-ui, sans-serif';
  legend.forEach(([col, txt]) => {
    g.fillStyle = col; g.fillRect(lx, 96, 20, 20);
    g.fillStyle = '#fff'; g.fillText(txt, lx + 28, 113);
    lx += g.measureText(txt).width + 60;
  });

  const winners = new Set((state.draws || []).map(d => d.number));
  state.numbers.forEach((x, i) => {
    const cx = pad + (i % cols) * (cw + gap), cy = head + Math.floor(i / cols) * (ch + gap);
    g.fillStyle = winners.has(x.n) ? '#facc15' : x.s === 'sold' ? '#ef4444' : x.s === 'pending' ? '#f59e0b' : '#f8fafc';
    roundRect(g, cx, cy, cw, ch, 8); g.fill();
    g.fillStyle = (x.s === 'sold' && !winners.has(x.n)) ? '#fff' : '#0f172a';
    g.textAlign = 'center';
    g.font = 'bold 20px system-ui, sans-serif';
    g.fillText(String(x.n).padStart(3, '0'), cx + cw / 2, cy + (x.name ? 24 : 33));
    if (x.name) {
      g.font = '11px system-ui, sans-serif';
      let nm = x.name.split(' ')[0];
      while (g.measureText(nm).width > cw - 6 && nm.length > 1) nm = nm.slice(0, -1);
      g.fillText(nm, cx + cw / 2, cy + 42);
    }
    g.textAlign = 'left';
  });

  g.fillStyle = '#94a3b8'; g.font = '14px system-ui, sans-serif';
  g.fillText('Telefones ocultos por privacidade.', pad, H - 18);

  c.toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rifa-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, 'image/png');
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// Animação de "roleta" mostrando números até parar no sorteado
function rollTo(el, pool, final, ms = 3000) {
  return new Promise(resolve => {
    const start = performance.now();
    function tick(now) {
      const t = (now - start) / ms;
      if (t >= 1) { el.textContent = String(final).padStart(3, '0'); return resolve(); }
      el.textContent = String(pool[Math.floor(Math.random() * pool.length)]).padStart(3, '0');
      setTimeout(() => requestAnimationFrame(tick), 30 + t * t * 220);
    }
    requestAnimationFrame(tick);
  });
}

// Janela (popup) que abre por cima da tela. Fecha no ✕, clicando fora ou com Esc.
function showModal(html) {
  closeModal();
  const bg = document.createElement('div');
  bg.className = 'modal-bg'; bg.id = 'modalBg';
  bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><button class="modal-x" aria-label="Fechar">✕</button>${html}</div>`;
  bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('.modal-x')) closeModal(); });
  document.body.appendChild(bg);
}
function closeModal() { const m = document.getElementById('modalBg'); if (m) m.remove(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
