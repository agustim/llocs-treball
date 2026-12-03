/**
 * check-chairs.mjs — verificació de l'extracció de cadires (ús: `npm run check`).
 *
 * Llegeix el SVG de referència, executa la mateixa lògica que la pàgina
 * (src/chairs.js) i comprova invariants bàsiques:
 *   - detecció de 84 cadires grogues (constant EXPECTED_COUNT),
 *   - centres dins del viewBox,
 *   - distàncies mínimes entre centres (cadires massa juntes = detecció duplicada).
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { extractChairs } from '../src/chairs.js';

const EXPECTED_COUNT = 84;
const MIN_SPACING = 500; // unitats del viewBox; un tros de la mateixa cadira (~295) el detecta

const here = dirname(fileURLToPath(import.meta.url));
const svgPath = join(here, '..', 'source-image', 'planta-baixa.svg');

const svgText = await readFile(svgPath, 'utf8');
const { chairs, viewBox } = extractChairs(svgText);

console.log(`Cadires detectades: ${chairs.length} (esperades ${EXPECTED_COUNT})`);
console.log(`ViewBox: ${viewBox.w} × ${viewBox.h}`);

let fail = 0;
if (chairs.length !== EXPECTED_COUNT) {
  console.error(`✗ recompte incorrecte: ${chairs.length}`);
  fail = 1;
}
for (const c of chairs) {
  if (c.cx < 0 || c.cy < 0 || c.cx > viewBox.w || c.cy > viewBox.h) {
    console.error(`✗ cadira ${c.num} fora del viewBox: ${c.cx},${c.cy}`);
    fail = 1;
  }
}
const sorted = [...chairs].sort((a, b) => a.num - b.num);
for (let i = 0; i < sorted.length; i += 1) {
  for (let j = i + 1; j < sorted.length; j += 1) {
    const d = Math.hypot(sorted[i].cx - sorted[j].cx, sorted[i].cy - sorted[j].cy);
    if (d < MIN_SPACING) {
      console.error(`✗ cadires ${sorted[i].num} i ${sorted[j].num} massa juntes (${d.toFixed(0)} u)`);
      fail = 1;
    }
  }
}

console.table(chairs.map((c) => ({
  num: c.num, row: c.row, x: Math.round(c.cx), y: Math.round(c.cy), zona: c.zone,
})));

if (fail) {
  console.error('\nRESULTAT: FALLEN');
  process.exit(1);
}
console.log('\nRESULTAT: OK');
