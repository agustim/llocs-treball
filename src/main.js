import './style.css';
import { extractChairs, STRIP_MAX_H } from './chairs.js';
import { loadTaken, saveTaken } from './taken-store.js';
import planUrl from '../source-image/planta-baixa.svg?url';

/* ------------------------------------------------------------------ */
/* Estat                                                               */
/* ------------------------------------------------------------------ */
const NS = 'http://www.w3.org/2000/svg';
const LS_KEY = 'cadira-28d';
const MIN_SCALE = 1;
const MAX_SCALE = 40;

const state = {
  chairs: [],
  viewBox: { w: 84102, h: 59407 },
  selected: null, // número de cadira o null
  taken: new Set(), // números de cadira agafades (font: cadires-agafades.json)
  takenMode: 'server', // 'server' (fitxer JSON) | 'local' (només navegador)
  saveQueue: Promise.resolve(), // serialitza els desats
  zone: 'Totes',
  loaded: false,
  view: { scale: 1, tx: 0, ty: 0 },
};

const $ = (id) => document.getElementById(id);
const el = {
  status: $('status'),
  viewport: $('viewport'),
  stage: $('stage'),
  out: $('out'),
  zones: $('zones'),
  q: $('q'),
  copyBtn: $('copyBtn'),
  shareBtn: $('shareBtn'),
  resetBtn: $('resetBtn'),
  takenCount: $('takenCount'),
  takenList: $('takenList'),
  takenStatus: $('takenStatus'),
  clearTakenBtn: $('clearTakenBtn'),
  copyJsonBtn: $('copyJsonBtn'),
  zoomIn: $('zoomIn'),
  zoomOut: $('zoomOut'),
  zoomReset: $('zoomReset'),
  zoomPct: $('zoomPct'),
};
let overlay = null;

const fmt = (n) => new Intl.NumberFormat('ca-ES', { maximumFractionDigits: 0 }).format(n);

/* ------------------------------------------------------------------ */
/* Càrrega del plànol                                                  */
/* ------------------------------------------------------------------ */
async function load() {
  el.status.textContent = 'Carregant el plànol…';
  if (!el.viewport.contains(el.stage)) el.viewport.append(el.stage);
  el.stage.textContent = '';
  overlay = null;
  try {
    const res = await fetch(planUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const { chairs, viewBox } = extractChairs(text);
    if (!chairs.length) {
      showError('No s\u2019han trobat cadires grogues (fill #eeffaa) al fitxer SVG.');
      return;
    }
    state.chairs = chairs;
    state.viewBox = viewBox;

    /* Llista de cadires agafades (cadires-agafades.json via /api/agafades). */
    const takenRes = await loadTaken(new Set(chairs.map((c) => c.num)));
    state.taken = takenRes.nums;
    state.takenMode = takenRes.mode;

    insertPlan(text);
    alignChairsToPlan();
    buildOverlay();
    buildZones();
    state.loaded = true;
    el.status.textContent =
      `${chairs.length} cadires grogues detectades · numeració generada (files dalt→baix)` +
      ` · ${state.taken.size} agafades`;
    updateTakenUI();
    restoreSelection();
    fitContent();
  } catch (err) {
    showError(`No s\u2019ha pogut carregar el plànol: ${err.message}`);
  }
}

function showError(msg) {
  el.status.textContent = msg;
  const box = document.createElement('div');
  box.className = 'error-box';
  box.innerHTML = `<strong>Error</strong><br>${msg}` +
    '<div class="retry"><button class="chip" id="retryBtn">Reintenta</button></div>';
  el.viewport.replaceChildren(box);
  $('retryBtn').addEventListener('click', () => load());
}

function insertPlan(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  if (doc.querySelector('parsererror')) throw new Error('SVG no vàlid');
  const svg = doc.documentElement;
  svg.classList.add('plan');
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  svg.style.cssText = `display:block;width:100%;height:auto;aspect-ratio:${state.viewBox.w} / ${state.viewBox.h};`;
  el.stage.append(svg);
}

/**
 * Corregeix els centres de les cadires amb la geometria real mesurada pel
 * navegador (getBBox). getBBox retorna coordenades en l'espai del traç (abans
 * del `transform`), així que es transforma el centre amb DOMMatrixReadOnly per
 * portar-lo a l'espai del viewBox. Es descarten els trossos plans (seients que
 * en chairs.js ja s'han fusionat al cos) perquè cada cadira s'alineï amb el cos
 * que la representa.
 */
function alignChairsToPlan() {
  if (!state.chairs.length) return;
  const plan = el.stage.querySelector('svg.plan');
  if (!plan) return;
  const paths = [...plan.querySelectorAll('path')].filter((p) =>
    `${p.getAttribute('style') || ''} ${p.getAttribute('fill') || ''}`.toLowerCase().includes('eeffaa')
  );
  const measured = [];
  for (const p of paths) {
    try {
      const bb = p.getBBox();
      const mat = new DOMMatrixReadOnly(p.getAttribute('transform') || '');
      const cx = bb.x + bb.width / 2;
      const cy = bb.y + bb.height / 2;
      const x = mat.a * cx + mat.c * cy + mat.e;
      const y = mat.b * cx + mat.d * cy + mat.f;
      const h = bb.height * Math.abs(mat.d);
      if (h < STRIP_MAX_H) continue; // tros (respatller): no és una cadira
      measured.push({ x, y });
    } catch {
      /* geometria no disponible: es deixa el valor actual */
    }
  }
  if (measured.length !== state.chairs.length) return;
  for (const c of state.chairs) {
    let best = null;
    let bd = Infinity;
    for (const m of measured) {
      const d = Math.hypot(m.x - c.cx, m.y - c.cy);
      if (d < bd) { bd = d; best = m; }
    }
    if (best && bd < 5000) {
      c.cx = best.x;
      c.cy = best.y;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Overlay: àrees clicables, etiquetes, anell de selecció              */
/* ------------------------------------------------------------------ */
function buildOverlay() {
  overlay = document.createElementNS(NS, 'svg');
  overlay.classList.add('overlay');
  overlay.setAttribute('viewBox', `0 0 ${state.viewBox.w} ${state.viewBox.h}`);
  overlay.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  overlay.setAttribute('aria-label', 'Mapa de cadires');
  /* Capa de marcadors HTML (creada primer; s'afegeix al final = per sobre). */
  el.markers = document.createElement('div');
  el.markers.className = 'markers';
  el.markers.setAttribute('aria-hidden', 'true');
  drawChairs();
  el.stage.append(overlay);
  el.stage.append(el.markers);
}

function chairR(c) {
  return Math.max(c.w, c.h) * 0.5 + 90;
}

function drawChairs() {
  const shown = state.chairs.filter((c) => state.zone === 'Totes' || c.zone === state.zone);
  const g = document.createElementNS(NS, 'g');
  g.id = 'chairsLayer';

  for (const c of shown) {
    const r = chairR(c);
    const taken = state.taken.has(c.num);
    const hit = document.createElementNS(NS, 'g');
    hit.classList.add('seat-hit');
    hit.classList.toggle('seat-taken', taken);
    hit.dataset.num = String(c.num);
    hit.dataset.cx = String(Math.round(c.cx));
    hit.dataset.cy = String(Math.round(c.cy));

    const rect = document.createElementNS(NS, 'rect');
    rect.setAttribute('x', c.cx - r);
    rect.setAttribute('y', c.cy - r);
    rect.setAttribute('width', r * 2);
    rect.setAttribute('height', r * 2);
    rect.setAttribute('rx', Math.min(220, r * 0.35));
    rect.setAttribute('fill', c.num === state.selected ? 'rgba(15,111,221,0.16)' : 'transparent');
    hit.append(rect);

    /* la marca visual es dibuixa a la capa HTML de marcadors (buildMarkers) */

    const lbl = document.createElementNS(NS, 'text');
    lbl.classList.add('lbl');
    lbl.setAttribute('x', c.cx);
    lbl.setAttribute('y', c.cy + r + 26);
    lbl.textContent = String(c.num);
    hit.append(lbl);

    g.append(hit);
  }

  overlay.replaceChildren(g);
  buildMarkers(shown);
  updateLabels();
}

/* ------------------------------------------------------------------ */
/* Marcadors HTML (cadires agafades + anell de selecció)               */
/* Els rects/línies dins de l'SVG d'overlay no es pinten bé en alguns  */
/* navegadors; els marcadors es dibuixen com a divs HTML (sempre        */
/* correctes) i se'ls contra-escala perquè mantinguin mida constant.    */
/* ------------------------------------------------------------------ */
function buildMarkers(shown) {
  const ppp = el.viewport.clientWidth / state.viewBox.w; // píxels d'stage per unitat
  const frag = document.createDocumentFragment();

  const addMarker = (c, className, extraRx = 0) => {
    const size = (chairR(c) + extraRx) * 2 * ppp;
    const pos = document.createElement('div');
    pos.className = 'marker-pos';
    pos.style.left = `${c.cx * ppp}px`;
    pos.style.top = `${c.cy * ppp}px`;
    const inner = document.createElement('div');
    inner.className = `marker ${className}`;
    inner.style.width = `${Math.max(6, size)}px`;
    inner.style.height = `${Math.max(6, size)}px`;
    pos.append(inner);
    frag.append(pos);
  };

  for (const c of shown) {
    if (state.taken.has(c.num)) addMarker(c, 'taken', 130);
  }

  const sel = state.chairs.find((c) => c.num === state.selected && (state.zone === 'Totes' || c.zone === state.zone));
  if (sel) addMarker(sel, 'sel-ring', 150);

  el.markers.replaceChildren(frag);
  updateMarkerScale();
}

function updateMarkerScale() {
  el.markers.style.setProperty('--inv', String(1 / state.view.scale));
}

/* Etiquetes: mida en unitats perquè a pantalla facin ~14px; només si hi ha zoom suficient. */
function baseUnitsPerPx() {
  const w = el.viewport.clientWidth || 1;
  return state.viewBox.w / w;
}
function onZoomChanged() {
  const upp = baseUnitsPerPx() / state.view.scale; // unitats per píxel de pantalla
  const target = 14;
  const lblUnits = Math.max(240, Math.min(840, target * upp));
  if (overlay) overlay.style.setProperty('--lbl', `${lblUnits.toFixed(0)}px`);
  if (overlay) overlay.classList.toggle('labels-on', upp <= 40);
  el.zoomPct.textContent = `${Math.round(state.view.scale * 100)}%`;
}
const updateLabels = () => onZoomChanged();

/* ------------------------------------------------------------------ */
/* Selecció                                                            */
/* ------------------------------------------------------------------ */
function findChair(n) {
  return state.chairs.find((c) => c.num === n) || null;
}

function neighbours(n, k = 4) {
  const s = findChair(n);
  if (!s) return [];
  return state.chairs
    .filter((c) => c.num !== n)
    .map((c) => ({ num: c.num, d: Math.hypot(c.cx - s.cx, c.cy - s.cy) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, k);
}

function select(n, { persist = true, focus = false } = {}) {
  const s = findChair(n);
  if (!s) return;
  state.selected = n;
  if (persist) {
    try { localStorage.setItem(LS_KEY, String(n)); } catch { /* sense permís */ }
    const url = new URL(location.href);
    url.searchParams.set('cadira', String(n));
    history.replaceState(null, '', url);
  }
  if (focus) el.q.value = String(n);
  renderPanel();
  drawChairs();
}

function clearSelection({ persist = true } = {}) {
  state.selected = null;
  if (persist) {
    try { localStorage.removeItem(LS_KEY); } catch { /* ignora */ }
    const url = new URL(location.href);
    url.searchParams.delete('cadira');
    history.replaceState(null, '', url);
  }
  renderPanel();
  drawChairs();
}

function restoreSelection() {
  const params = new URLSearchParams(location.search);
  const fromUrl = params.get('cadira') || location.hash.replace(/^#/, '');
  const n = fromUrl ? Number(fromUrl) : null;
  if (n && findChair(n)) {
    select(n, { persist: false });
    return;
  }
  try {
    const saved = Number(localStorage.getItem(LS_KEY));
    if (saved && findChair(saved)) {
      select(saved, { persist: false });
      return;
    }
  } catch { /* ignora */ }
  renderPanel();
}

/* ------------------------------------------------------------------ */
/* Cadires agafades (llista JSON compartida)                           */
/* ------------------------------------------------------------------ */
function persistTaken() {
  state.saveQueue = state.saveQueue
    .then(() => saveTaken(state.taken, { mode: state.takenMode }))
    .then((res) => {
      state.takenMode = res.mode;
      updateTakenStatus();
    })
    .catch(() => updateTakenStatus());
}

function toggleTaken(n) {
  const s = findChair(n);
  if (!s) return;
  if (state.taken.has(n)) state.taken.delete(n);
  else state.taken.add(n);
  persistTaken();
  select(n, { focus: false }); // detalls + anell (renderPanel llegeix state.taken)
  updateTakenUI();
}

function clearAllTaken() {
  if (!state.taken.size) return;
  state.taken.clear();
  persistTaken();
  updateTakenUI();
  drawChairs();
}

function updateTakenUI() {
  const n = state.taken.size;
  el.takenCount.textContent = String(n);
  el.clearTakenBtn.disabled = n === 0;
  const nums = [...state.taken].sort((a, b) => a - b);
  el.takenList.innerHTML = nums.length
    ? nums.map((x) => {
      const c = findChair(x);
      const zone = c ? ` · zona ${c.zone}` : '';
      return `<button class="chip seat-chip" data-n="${x}" title="Cadira ${x}${zone}">${x}</button>`;
    }).join('')
    : '<span class="taken-empty">Cap cadira agafada — fes clic a una cadira del plànol per marcar-la.</span>';
  updateTakenStatus();
}

function updateTakenStatus() {
  el.takenStatus.textContent = state.takenMode === 'server'
    ? `Llista carregada del fitxer cadires-agafades.json ✓`
    : `Desat només al navegador: sense API d'escriptura (cal \u00abnpm run dev\u00bb; GitHub Pages és estàtic).`;
}

el.takenList.addEventListener('click', (e) => {
  const b = e.target.closest('.seat-chip');
  if (!b) return;
  const n = Number(b.dataset.n);
  if (findChair(n)) select(n, { focus: true });
});

el.clearTakenBtn.addEventListener('click', () => clearAllTaken());

el.copyJsonBtn.addEventListener('click', async () => {
  const json = JSON.stringify({ agafades: [...state.taken].sort((a, b) => a - b) });
  const ok = await copyText(json);
  el.copyJsonBtn.textContent = ok ? 'JSON copiat! ✓' : 'Copia JSON';
  setTimeout(() => { el.copyJsonBtn.textContent = 'Copia JSON'; }, 1600);
});

function renderPanel() {
  const s = findChair(state.selected);
  if (!s) {
    el.out.innerHTML = '<p class="empty">Cap lloc seleccionat. Clica una cadira groga al plànol.</p>';
    el.copyBtn.disabled = true;
    el.shareBtn.disabled = true;
    return;
  }
  const mm = (v) => (v / 100).toFixed(1).replace('.', ',');
  const pct = (v, tot) => ((v / tot) * 100).toFixed(1).replace('.', ',');
  const near = neighbours(s.num)
    .map((o) => `<li>cadira ${o.num} (a ${fmt(Math.round(o.d / 100))} mm sobre el paper)</li>`)
    .join('');
  el.out.innerHTML =
    `<span class="badge">Lloc ${s.num}</span>` +
    `<dl>` +
    `<dt>Zona</dt><dd>${s.zone}</dd>` +
    `<dt>Estat</dt><dd class="${state.taken.has(s.num) ? 'taken-yes' : 'taken-no'}">${state.taken.has(s.num) ? 'Agafada' : 'Lliure'}</dd>` +
    `<dt>Coordenades</dt><dd class="coords"><code>x=${fmt(s.cx)} · y=${fmt(s.cy)}</code></dd>` +
    `<dt>Posició</dt><dd>${pct(s.cx, state.viewBox.w)} % horitzontal · ${pct(s.cy, state.viewBox.h)} % vertical</dd>` +
    `<dt>Paper</dt><dd>${mm(s.cx)} mm · ${mm(s.cy)} mm des de l\u2019angle superior esquerre de la làmina</dd>` +
    `</dl>` +
    (near ? `<p><strong>Cadires més properes</strong></p><ol>${near}</ol>` : '');
  el.copyBtn.disabled = false;
  el.shareBtn.disabled = false;
}

function summaryText(n) {
  const s = findChair(n);
  if (!s) return '';
  return [
    `Cadira #${s.num}`,
    `zona ${s.zone}`,
    `x=${fmt(s.cx)} y=${fmt(s.cy)}`,
    'unitats del plànol (0,01 mm/unitat)',
    `posició ${((s.cx / state.viewBox.w) * 100).toFixed(1)}% de l\u2019amplada · ${((s.cy / state.viewBox.h) * 100).toFixed(1)}% de l\u2019alçada`,
    `font: source-image/planta-baixa.svg (cadires grogues #eeffaa)`,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Zones i cerca                                                       */
/* ------------------------------------------------------------------ */
function buildZones() {
  const zones = ['Totes', ...new Set(state.chairs.map((c) => c.zone))];
  el.zones.innerHTML = zones
    .map((z) => `<button class="chip" data-z="${z}" aria-pressed="${z === state.zone}">${z}</button>`)
    .join('');
}

el.zones.addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  state.zone = b.dataset.z;
  el.zones.querySelectorAll('.chip').forEach((c) => {
    c.setAttribute('aria-pressed', String(c.dataset.z === state.zone));
  });
  drawChairs();
});

el.q.addEventListener('input', (e) => {
  const v = e.target.value.trim();
  const n = Number(v);
  if (v && Number.isInteger(n) && n > 0 && findChair(n)) select(n, { focus: false });
});

/* ------------------------------------------------------------------ */
/* Teclat                                                              */
/* ------------------------------------------------------------------ */
document.addEventListener('keydown', (e) => {
  if (!state.loaded || !state.chairs.length) return;
  const total = state.chairs.length;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    e.preventDefault();
    select(state.selected ? Math.min(total, state.selected + 1) : 1);
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    e.preventDefault();
    select(state.selected ? Math.max(1, state.selected - 1) : total);
  } else if (e.key === 'Escape') {
    clearSelection();
  }
});

/* ------------------------------------------------------------------ */
/* Pan i zoom                                                          */
/* ------------------------------------------------------------------ */
function applyView() {
  el.stage.style.transform =
    `translate(${state.view.tx}px, ${state.view.ty}px) scale(${state.view.scale})`;
  updateMarkerScale();
  onZoomChanged();
}

function clampScale(s) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
}

function zoomAt(clientX, clientY, factor) {
  const rect = el.viewport.getBoundingClientRect();
  const ns = clampScale(state.view.scale * factor);
  const k = ns / state.view.scale;
  state.view.tx = clientX - rect.left - (clientX - rect.left - state.view.tx) * k;
  state.view.ty = clientY - rect.top - (clientY - rect.top - state.view.ty) * k;
  state.view.scale = ns;
  applyView();
}

el.zoomIn.addEventListener('click', () => zoomAtCenter(1.4));
el.zoomOut.addEventListener('click', () => zoomAtCenter(1 / 1.4));
el.zoomReset.addEventListener('click', () => {
  fitContent();
});

function zoomAtCenter(factor) {
  const rect = el.viewport.getBoundingClientRect();
  zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
}

/* Ajusta la vista al contingut (cadires) amb un marge del 12%. */
function fitContent() {
  if (!state.chairs.length) return;
  const xs = state.chairs.map((c) => c.cx - Math.max(c.w, c.h));
  const x2 = state.chairs.map((c) => c.cx + Math.max(c.w, c.h));
  const ys = state.chairs.map((c) => c.cy - Math.max(c.w, c.h));
  const y2 = state.chairs.map((c) => c.cy + Math.max(c.w, c.h));
  const bw = Math.max(...x2) - Math.min(...xs);
  const bh = Math.max(...y2) - Math.min(...ys);
  const vw = el.viewport.clientWidth || 1;
  const vh = el.viewport.clientHeight || 1;
  const m = 1.12;
  const ppp = vw / state.viewBox.w; // píxels per unitat a escala 1
  const s = clampScale(Math.min(vw / (bw * m), vh / (bh * m)) / ppp);
  const cx = (Math.min(...xs) + Math.max(...x2)) / 2;
  const cy = (Math.min(...ys) + Math.max(...y2)) / 2;
  state.view.scale = s;
  state.view.tx = vw / 2 - cx * ppp * s;
  state.view.ty = vh / 2 - cy * ppp * s;
  applyView();
}

el.viewport.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0022));
}, { passive: false });

let drag = null;
el.viewport.addEventListener('pointerdown', (e) => {
  const seat = e.target.closest('.seat-hit');
  drag = { x: e.clientX, y: e.clientY, tx: state.view.tx, ty: state.view.ty, moved: false, seat };
  el.viewport.classList.add('dragging');
  el.viewport.setPointerCapture(e.pointerId);
});
el.viewport.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  if (drag.moved) {
    state.view.tx = drag.tx + dx;
    state.view.ty = drag.ty + dy;
    applyView();
  }
});
const endDrag = (e) => {
  if (!drag) return;
  /* Toc (sense moure) sobre una cadira: marca/desmarca la cadira. */
  if (!drag.moved && drag.seat) {
    const n = Number(drag.seat.dataset.num);
    if (findChair(n)) toggleTaken(n);
  }
  drag = null;
  el.viewport.classList.remove('dragging');
};
el.viewport.addEventListener('pointerup', endDrag);
el.viewport.addEventListener('pointercancel', endDrag);

window.addEventListener('resize', () => { if (state.loaded) updateLabels(); });

/* ------------------------------------------------------------------ */
/* Accions: copia, comparteix, reinicia                                */
/* ------------------------------------------------------------------ */
async function copyText(t) {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = t;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

el.copyBtn.addEventListener('click', async () => {
  if (!state.selected) return;
  const ok = await copyText(summaryText(state.selected));
  el.copyBtn.textContent = ok ? 'Copiat! ✓' : 'Copia';
  setTimeout(() => { el.copyBtn.textContent = 'Copia'; }, 1600);
});

el.shareBtn.addEventListener('click', async () => {
  if (!state.selected) return;
  const url = new URL(location.href);
  url.searchParams.set('cadira', String(state.selected));
  const ok = await copyText(url.toString());
  el.shareBtn.textContent = ok ? 'URL copiada! ✓' : 'Comparteix';
  setTimeout(() => { el.shareBtn.textContent = 'Comparteix'; }, 1600);
});

el.resetBtn.addEventListener('click', () => {
  el.q.value = '';
  clearSelection();
});

/* ------------------------------------------------------------------ */
load();
