/**
 * check-taken.mjs — verificació de la llista de cadires agafades.
 *
 * Comprova que cadires-agafades.json:
 *   - és JSON vàlid amb una llista "agafades",
 *   - cada número correspon a una cadira detectada al plànol,
 *   - no té duplicats ni entrades no numèriques.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { extractChairs } from '../src/chairs.js';
import { normalizeTaken } from '../src/taken-store.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const takenPath = join(root, 'cadires-agafades.json');
const svgPath = join(root, 'source-image', 'planta-baixa.svg');

const { chairs } = extractChairs(await readFile(svgPath, 'utf8'));
const valid = new Set(chairs.map((c) => c.num));

let fail = 0;
let raw;
try {
  raw = JSON.parse(await readFile(takenPath, 'utf8'));
} catch (err) {
  console.error(`✗ cadires-agafades.json no és JSON vàlid: ${err.message}`);
  process.exit(1);
}

if (!raw || typeof raw !== 'object' || !Array.isArray(raw.agafades)) {
  console.error('✗ el fitxer ha de tenir una llista "agafades" (ex.: {"agafades":[1,2]})');
  process.exit(1);
}

const nums = normalizeTaken(raw, null);
if (nums.size !== raw.agafades.length) {
  console.error(`✗ hi ha duplicats o entrades no numèriques: ${JSON.stringify(raw.agafades)}`);
  fail = 1;
}

for (const n of nums) {
  if (!valid.has(n)) {
    console.error(`✗ la cadira ${n} no existeix al plànol (números vàlids: 1–${Math.max(...valid)})`);
    fail = 1;
  }
}

const arr = [...nums];
if (JSON.stringify(arr) !== JSON.stringify([...arr].sort((a, b) => a - b))) {
  console.warn('· la llista no està ordenada (l\u2019API l\u2019ordena en desar-la)');
}

console.log(`Cadires agafades: ${nums.size} de ${valid.size}`);
console.log(nums.size ? `Llista: [${[...nums].join(', ')}]` : 'Llista buida');

if (fail) {
  console.error('\nRESULTAT: FALLEN');
  process.exit(1);
}
console.log('\nRESULTAT: OK');
