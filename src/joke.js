/**
 * joke.js — «Escull el teu lloc»: la broma dels llocs que s'esgoten.
 *
 * Mostra només el plànol i un títol. Comença amb 10–12 cadires ocupades a
 * l'atzar i, cada segon, se n'ocupen 2–3 més soles. Si l'usuari clica una
 * cadira ocupada surt el modal «Lloc, ja ocupat.»; si clica una de lliure,
 * s'ocupa la clicada (i 2–3 més a l'acte) i surt el modal «Aquest lloc acaba
 * de ser ocupat». Quan no queda cap lloc lliure, el joc s'atura i surt el
 * modal final amb l'avís de recursos humans.
 *
 * Reutilitza la detecció de cadires grogues de `chairs.js` i el mateix
 * plànol que l'app principal, però no llegeix ni escriu res (ni
 * cadires-agafades.json ni localStorage).
 */

import './joke.css';
import { extractChairs, STRIP_MAX_H } from './chairs.js';
import planUrl from '../source-image/planta-baixa.svg?url';
import llufaUrl from './images/llufa.png?url';

/* ------------------------------------------------------------------ */
/* Estat                                                               */
/* ------------------------------------------------------------------ */
const NS = 'http://www.w3.org/2000/svg';
const MIN_SCALE = 1;
const MAX_SCALE = 40;

const MAX_CHAIRS = 84;
const INITIAL_MIN = MAX_CHAIRS - 55; // cadires ocupades en carregar (aleatori)
const INITIAL_MAX = MAX_CHAIRS - 53;
const TICK_MS = 1000; // cada segon…
const BURST_MIN = 4; // …se n'ocupen 2–3 (i +2–3 en clicar una lliure)
const BURST_MAX = 5;

const MSG_TAKEN = 'Lloc ja ocupat.';
const MSG_JUST_TAKEN = 'Aquest lloc acaba de ser ocupat, escull-ne un altre.';
const LLUFA_DELAY_MS = 0; // la llufa surt 1,5 s després de l'avís final
const MSG_NO_SEATS = "Feliç dia dels Sants innocents.";

const state = {
  chairs: [],
  viewBox: { w: 84102, h: 59407 },
  taken: new Set(), // números de cadira ocupades
  done: false, // s'han acabat els llocs lliures
  timer: null,
  view: { scale: 1, tx: 0, ty: 0 },
};

const $ = (id) => document.getElementById(id);
const el = {
  viewport: $('viewport'),
  stage: $('stage'),
  free: $('free'),
  modal: $('modal'),
  modalText: $('modalText'),
  okBtn: $('okBtn'),
  againBtn: $('againBtn'),
  llufa: $('llufa'),
};
let overlay = null;
let finalTimer = null;
let recent = new Set(); // cadires ocupades a l'últim canvi (animació de «just agafada»)

const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Tria `k` cadires lliures aleatòries (o totes les que quedin), sense incloure `exclou`. */
function pickFree(k, { exclou = null } = {}) {
  const free = state.chairs.filter((c) => !state.taken.has(c.num) && c.num !== exclou);
  shuffle(free);
  return free.slice(0, Math.min(k, free.length)).map((c) => c.num);
}

const freeCount = () => state.chairs.length - state.taken.size;

function updateFreeUI() {
  el.free.textContent = String(freeCount());
}

/* ------------------------------------------------------------------ */
/* Modal                                                               */
/* ------------------------------------------------------------------ */
function showModal(text, { final = false } = {}) {
  el.modalText.textContent = text;
  el.againBtn.hidden = !final;
  /* El final ensenya la llufa un parell de segons després de l'avís. */
  clearTimeout(finalTimer);
  el.llufa.hidden = true;
  if (final) {
    finalTimer = setTimeout(() => {
      if (state.done) el.llufa.hidden = false;
    }, LLUFA_DELAY_MS);
  }
  if (!el.modal.open) el.modal.showModal();
}

/* La imatge es carrega amb la pàgina; només es mostra al final. */
el.llufa.src = llufaUrl;

el.okBtn.addEventListener('click', () => el.modal.close());
el.againBtn.addEventListener('click', () => restart());
/* Un cop tancat el modal, cancel·la la llufa pendent. */
el.modal.addEventListener('close', () => clearTimeout(finalTimer));

/* ------------------------------------------------------------------ */
/* Ocupació de cadires                                                 */
/* ------------------------------------------------------------------ */
/** Marca `nums` com a ocupades (números ja ocupats: cap efecte). */
function occupy(nums) {
  const newly = [];
  for (const n of nums) {
    if (!state.taken.has(n)) newly.push(n);
    state.taken.add(n);
  }
  recent = new Set(newly);
  updateFreeUI();
  drawChairs();
}

function tick() {
  if (state.done) return;
  const k = randInt(BURST_MIN, BURST_MAX);
  const nums = pickFree(k);
  if (nums.length) occupy(nums);
  if (freeCount() === 0) finish();
}

function onSeatClick(n) {
  if (state.done || !state.chairs.some((c) => c.num === n)) return;
  if (state.taken.has(n)) {
    showModal(MSG_TAKEN);
    return;
  }
  /* Clic sobre una lliure: s'ocupa la clicada (+2–3 més a l'acte). */
  const extra = pickFree(randInt(BURST_MIN, BURST_MAX), { exclou: n });
  occupy([n, ...extra]);
  if (freeCount() === 0) finish();
  else showModal(MSG_JUST_TAKEN);
}

function finish() {
  if (state.done) return;
  state.done = true;
  clearInterval(state.timer);
  state.timer = null;
  showModal(MSG_NO_SEATS, { final: true });
}

function seed() {
  const k = randInt(INITIAL_MIN, INITIAL_MAX);
  const nums = pickFree(k);
  occupy(nums);
}

function restart() {
  clearInterval(state.timer);
  clearTimeout(finalTimer);
  state.done = false;
  state.taken.clear();
  recent = new Set();
  el.llufa.hidden = true;
  if (el.modal.open) el.modal.close();
  seed();
  state.timer = setInterval(tick, TICK_MS);
}

/* ------------------------------------------------------------------ */
async function load() {
  try {
    const res = await fetch(planUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const { chairs, viewBox } = extractChairs(text);
    if (!chairs.length) throw new Error("No s'han trobat cadires grogues (fill #eeffaa) al fitxer SVG.");
    state.chairs = chairs;
    state.viewBox = viewBox;

    insertPlan(text);
    alignChairsToPlan();
    buildOverlay();
    seed();
    state.timer = setInterval(tick, TICK_MS);
    fitContent();
  } catch (err) {
    showError(`No s'ha pogut carregar el plànol: ${err.message}`);
  }
}

function showError(msg) {
  el.viewport.replaceChildren(Object.assign(document.createElement('div'), {
    className: 'error-box',
    innerHTML: `<strong>Error</strong><br>${msg}` +
      '<div class="retry"><button class="chip" id="retryBtn" type="button">Reintenta</button></div>',
  }));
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

/** Corregeix els centres amb la geometria real (getBBox) quan és possible. */
function alignChairsToPlan() {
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
/* Overlay: àrees clicables i marcadors                                */
/* ------------------------------------------------------------------ */
function buildOverlay() {
  overlay = document.createElementNS(NS, 'svg');
  overlay.classList.add('overlay');
  overlay.setAttribute('viewBox', `0 0 ${state.viewBox.w} ${state.viewBox.h}`);
  overlay.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  overlay.setAttribute('aria-label', 'Mapa de cadires');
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
  const g = document.createElementNS(NS, 'g');
  g.id = 'chairsLayer';

  for (const c of state.chairs) {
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
    rect.setAttribute('fill', 'transparent');
    hit.append(rect);

    const lbl = document.createElementNS(NS, 'text');
    lbl.classList.add('lbl');
    lbl.setAttribute('x', c.cx);
    lbl.setAttribute('y', c.cy + r + 26);
    lbl.textContent = String(c.num);
    hit.append(lbl);

    g.append(hit);
  }

  overlay.replaceChildren(g);
  buildMarkers();
  updateLabels();
}

function buildMarkers() {
  const ppp = el.viewport.clientWidth / state.viewBox.w; // píxels d'stage per unitat
  const frag = document.createDocumentFragment();

  for (const c of state.chairs) {
    if (!state.taken.has(c.num)) continue;
    const size = (chairR(c) + 130) * 2 * ppp;
    const pos = document.createElement('div');
    pos.className = 'marker-pos';
    pos.style.left = `${c.cx * ppp}px`;
    pos.style.top = `${c.cy * ppp}px`;
    const inner = document.createElement('div');
    inner.className = `marker taken${recent.has(c.num) ? ' just' : ''}`;
    inner.style.width = `${Math.max(6, size)}px`;
    inner.style.height = `${Math.max(6, size)}px`;
    pos.append(inner);
    frag.append(pos);
  }

  el.markers.replaceChildren(frag);
  updateMarkerScale();
}

function updateMarkerScale() {
  el.markers.style.setProperty('--inv', String(1 / state.view.scale));
}

/* Etiquetes: mida en unitats perquè a pantalla facin uns 14px; només amb zoom. */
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
}
const updateLabels = () => onZoomChanged();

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
  const ppp = vw / state.viewBox.w;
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
  /* Toc (sense moure) sobre una cadira: prova d'ocupar-la. */
  if (!drag.moved && drag.seat) {
    onSeatClick(Number(drag.seat.dataset.num));
  }
  drag = null;
};
el.viewport.addEventListener('pointerup', endDrag);
el.viewport.addEventListener('pointercancel', endDrag);

window.addEventListener('resize', () => updateLabels());

/* ------------------------------------------------------------------ */
load();
