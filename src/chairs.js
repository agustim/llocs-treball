/**
 * chairs.js — extracció de cadires grogues del plànol SVG (mòdul pur, sense DOM).
 *
 * El plànol real (source-image/planta-baixa.svg) és una exportació de
 * LibreOffice/Inkscape on cada cadira s'ha pintat de groc (#eeffaa) amb un
 * <path> propi. Aquest mòdul:
 *   1. troba tots els <path> grocs,
 *   2. resol la geometria del traç (d) i el transform de cada path,
 *   3. numera les cadires de manera determinista (files dalt→baix, esquerra→dreta),
 *   4. assigna una zona aproximada (graella 3×2 sobre el bbox del contingut).
 *
 * No depèn del DOM ni de getBBox/getCTM: tot es calcula sobre el text SVG,
 * cosa que el fa verificable des de Node i estable entre navegadors.
 */

const CHAIR_FILL_MARKERS = ['eeffaa', '238,255,170', '238, 255, 170'];
/** Separació vertical (unitats del viewBox) per tallar entre files. */
export const ROW_GAP = 600;

/** Alçada màxima (unitats) d'un tros de cadira que és només una part
 * (respatller/coixí) i no una cadira sencera. Les cadires reals fan
 * h≳370; els trossos fan h≤170. */
export const STRIP_MAX_H = 250;
/** Distància màxima entre centres per considerar que dos trossos són la
 * mateixa cadira. Les cadires reals més properes queden a ≥686 unitats. */
const MERGE_DIST = 500;

const isYellowAttrs = (attrs) => {
  const s = `${attrs.style || ''} ${attrs.fill || ''}`.toLowerCase();
  return CHAIR_FILL_MARKERS.some((m) => s.includes(m));
};

const NUM_RE = /-?\d*\.?\d+(?:[eE][-+]?\d+)?/;
const isNumber = (t) => NUM_RE.test(t) && !/^[a-z]/i.test(t);

/** Tokenitzador i interpretador de camins SVG (subconjunt suficient). */
function pathToPoints(d) {
  const toks = d.match(/[MmZzLlHhVvCcSsQqTtAa]|-?\d*\.?\d+(?:[eE][-+]?\d+)?/g) || [];
  const pts = [];
  let cx = 0;
  let cy = 0;
  let i = 0;

  const take = (k) => {
    const v = [];
    for (let n = 0; n < k; n += 1) v.push(parseFloat(toks[i + n]));
    i += k;
    return v;
  };
  const more = () => i < toks.length && isNumber(toks[i]);

  while (i < toks.length) {
    const t = toks[i];
    i += 1;
    const rel = t === t.toLowerCase();
    const abs = (x, y) => {
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      pts.push([cx, cy]);
    };
    switch (t.toUpperCase()) {
      case 'M':
        do {
          const [x, y] = take(2);
          abs(x, y);
        } while (more());
        break;
      case 'L':
        do {
          const [x, y] = take(2);
          abs(x, y);
        } while (more());
        break;
      case 'H': {
        do {
          const [x] = take(1);
          cx = rel ? cx + x : x;
          pts.push([cx, cy]);
        } while (more());
        break;
      }
      case 'V': {
        do {
          const [y] = take(1);
          cy = rel ? cy + y : y;
          pts.push([cx, cy]);
        } while (more());
        break;
      }
      case 'C':
        do {
          const [x1, y1, x2, y2, x, y] = take(6);
          const p1 = rel ? [cx + x1, cy + y1] : [x1, y1];
          const p2 = rel ? [cx + x2, cy + y2] : [x2, y2];
          pts.push(p1, p2);
          cx = rel ? cx + x : x;
          cy = rel ? cy + y : y;
          pts.push([cx, cy]);
        } while (more());
        break;
      case 'S':
        do {
          const [x2, y2, x, y] = take(4);
          const p1 = rel ? [cx + x2, cy + y2] : [x2, y2];
          pts.push(p1);
          cx = rel ? cx + x : x;
          cy = rel ? cy + y : y;
          pts.push([cx, cy]);
        } while (more());
        break;
      case 'Q':
        do {
          const [x1, y1, x, y] = take(4);
          const p1 = rel ? [cx + x1, cy + y1] : [x1, y1];
          pts.push(p1);
          cx = rel ? cx + x : x;
          cy = rel ? cy + y : y;
          pts.push([cx, cy]);
        } while (more());
        break;
      case 'T':
        do {
          const [x, y] = take(2);
          abs(x, y);
        } while (more());
        break;
      case 'A':
        do {
          const [, , , , , x, y] = take(7);
          abs(x, y);
        } while (more());
        break;
      case 'Z':
        break;
      default:
        break;
    }
  }
  return pts;
}

/* ---------- matrius 2D (a,b,c,d,e,f) ---------- */
const matMul = (A, B) => [
  A[0] * B[0] + A[2] * B[1],
  A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3],
  A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4],
  A[1] * B[4] + A[3] * B[5] + A[5],
];

function parseTransform(s) {
  let m = [1, 0, 0, 1, 0, 0];
  const re = /([a-zA-Z]+)\(([^)]*)\)/g;
  let hit;
  while ((hit = re.exec(s)) !== null) {
    const fn = hit[1];
    const a = (hit[2].replace(/,/g, ' ').trim().split(/\s+/)).map(Number);
    let t;
    if (fn === 'translate') t = [1, 0, 0, 1, a[0], a[1] || 0];
    else if (fn === 'scale') t = [a[0], 0, 0, a[1] ?? a[0], 0, 0];
    else if (fn === 'rotate') {
      const r = (a[0] * Math.PI) / 180;
      const c = Math.cos(r);
      const sn = Math.sin(r);
      t = a.length === 3
        ? [c, sn, -sn, c, a[1] - c * a[1] + sn * a[2], a[2] - sn * a[1] - c * a[2]]
        : [c, sn, -sn, c, 0, 0];
    } else if (fn === 'matrix') t = a;
    else if (fn === 'skewX') t = [1, 0, Math.tan((a[0] * Math.PI) / 180), 1, 0, 0];
    else if (fn === 'skewY') t = [1, Math.tan((a[0] * Math.PI) / 180), 0, 1, 0, 0];
    else continue;
    m = matMul(m, t);
  }
  return m;
}

const applyMatrix = (m, [x, y]) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

const readAttrs = (tag) => {
  const attrs = {};
  let m;
  const re = /([a-zA-Z_:][-\w:.]*)\s*=\s*"([^"]*)"/g;
  while ((m = re.exec(tag)) !== null) attrs[m[1].toLowerCase()] = m[2];
  return attrs;
};

/**
 * Extreu les cadires grogues del text SVG.
 * @param {string} svgText contingut del fitxer SVG
 * @returns {{chairs: Array<{num:number,id:string,cx:number,cy:number,w:number,h:number,zone:string,row:number}>, viewBox:{w:number,h:number}}}
 */
export function extractChairs(svgText) {
  const vb = svgText.match(/viewBox\s*=\s*"([^"]+)"/);
  const viewBox = vb
    ? { w: parseFloat(vb[1].split(/\s+/)[2]), h: parseFloat(vb[1].split(/\s+/)[3]) }
    : { w: 84102, h: 59407 };

  const tags = svgText.match(/<path\b[^>]*>/g) || [];
  let found = [];
  for (const tag of tags) {
    const attrs = readAttrs(tag);
    if (!isYellowAttrs(attrs)) continue;
    const pts = pathToPoints(attrs.d || '');
    const m = attrs.transform ? parseTransform(attrs.transform) : [1, 0, 0, 1, 0, 0];
    const tp = pts.map((p) => applyMatrix(m, p));
    if (!tp.length) continue;
    const xs = tp.map((p) => p[0]);
    const ys = tp.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const x1 = Math.max(...xs);
    const y1 = Math.max(...ys);
    found.push({
      id: attrs.id || `p${found.length + 1}`,
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      w: x1 - x0,
      h: y1 - y0,
      x0, y0, x1, y1,
    });
  }

  /* Fusiona trossos de la mateixa cadira. Cada cadira està pintada amb 1 o 2
     <path> grocs (respatller + seient); un tros pla (h < STRIP_MAX_H) no és
     una cadira, sinó una part: s'uneix al cos més proper (dins de MERGE_DIST)
     fent la unió de les caixes. Els cossos independents es mantenen sencers. */
  const bodies = found.filter((c) => c.h >= STRIP_MAX_H);
  const strips = found.filter((c) => c.h < STRIP_MAX_H);
  for (const s of strips) {
    let best = null;
    let bd = Infinity;
    for (const b of bodies) {
      const d = Math.hypot(b.cx - s.cx, b.cy - s.cy);
      if (d < bd) { bd = d; best = b; }
    }
    if (best && bd < MERGE_DIST) {
      best.x0 = Math.min(best.x0, s.x0);
      best.y0 = Math.min(best.y0, s.y0);
      best.x1 = Math.max(best.x1, s.x1);
      best.y1 = Math.max(best.y1, s.y1);
      best.cx = (best.x0 + best.x1) / 2;
      best.cy = (best.y0 + best.y1) / 2;
      best.w = best.x1 - best.x0;
      best.h = best.y1 - best.y0;
    } else {
      bodies.push(s);
    }
  }
  found = bodies.map(({ x0, y0, x1, y1, ...rest }) => rest);

  /* Numeració determinista: files per salt vertical, dins de cada fila per x. */
  const sorted = [...found].sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  const rows = [];
  let cur = [];
  let prevY = null;
  for (const c of sorted) {
    if (prevY !== null && c.cy - prevY > ROW_GAP) {
      rows.push(cur);
      cur = [];
    }
    cur.push(c);
    prevY = c.cy;
  }
  if (cur.length) rows.push(cur);
  rows.forEach((row) => row.sort((a, b) => a.cx - b.cx));

  const chairs = [];
  rows.forEach((row, ri) => {
    row.forEach((c, ci) => {
      chairs.push({ ...c, num: chairs.length + 1, row: ri + 1 });
    });
  });

  /* Zones: graella 3×2 sobre el bbox de les cadires. */
  const xsMin = Math.min(...chairs.map((c) => c.cx));
  const xsMax = Math.max(...chairs.map((c) => c.cx));
  const ysMin = Math.min(...chairs.map((c) => c.cy));
  const ysMax = Math.max(...chairs.map((c) => c.cy));
  const tw = (xsMax - xsMin) / 3;
  const th = (ysMax - ysMin) / 2;
  for (const c of chairs) {
    const col = c.cx < xsMin + tw ? 'oest' : c.cx < xsMin + 2 * tw ? 'centre' : 'est';
    const row = c.cy < ysMin + th ? 'Nord' : 'Sud';
    c.zone = `${row}-${col}`;
  }
  return { chairs, viewBox };
}
