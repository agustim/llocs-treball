/**
 * taken-store.js — càrrega i desat de la llista de cadires agafades.
 *
 * La font de veritat és el fitxer `cadires-agafades.json` del repositori, servit
 * i escrit per l'endpoint /api/agafades (vegeu vite.config.js). Si l'API no
 * està disponible (per exemple obrint `dist/index.html` directament o en un
 * allotjament estàtic sense middleware), es fa servir una còpia de seguretat al
 * localStorage del navegador, i la pàgina ho indica a l'estat.
 *
 * `normalizeTaken` és pur (comprovable des de Node); `loadTaken`/`saveTaken`
 * només s'han de cridar des del navegador.
 */

const LS_KEY = 'cadira-28d-agafades';

/**
 * Converteix una llista rebuda (número o {num}) en un Set de números vàlids.
 * @param {unknown} value valor del JSON (llista o { agafades: [...] })
 * @param {Set<number>|null} validSet números de cadira existents (null = sense filtre)
 * @returns {Set<number>}
 */
export function normalizeTaken(value, validSet = null) {
  let list = [];
  if (Array.isArray(value)) list = value;
  else if (value && typeof value === 'object' && Array.isArray(value.agafades)) list = value.agafades;

  const out = new Set();
  for (const v of list) {
    const n = v && typeof v === 'object' ? Number(v.num) : Number(v);
    if (Number.isInteger(n) && n > 0 && (!validSet || validSet.has(n))) out.add(n);
  }
  return out;
}

/*
 * Rutes relatives al document (no "/api/..." absolut) perquè el lloc funcioni
 * tant a l'arrel (npm run dev) com en un subdirectori de GitHub Pages.
 */
const API = 'api/agafades';

/** Carrega la llista des de l'API; si falla, des del localStorage. */
export async function loadTaken(validSet) {
  try {
    const res = await fetch(API, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return { nums: normalizeTaken(data, validSet), mode: 'server' };
  } catch {
    try {
      const saved = localStorage.getItem(LS_KEY);
      return { nums: normalizeTaken(saved ? JSON.parse(saved) : [], validSet), mode: 'local' };
    } catch {
      return { nums: new Set(), mode: 'local' };
    }
  }
}

/**
 * Desa la llista. Intenta l'API (fitxer JSON) i, si no, cau al localStorage.
 * @param {Set<number>} nums
 * @param {{mode?: 'server'|'local'}} opts si ja sabem que l'API no funciona
 * @returns {Promise<{nums:Set<number>, mode:'server'|'local'}>}
 */
export async function saveTaken(nums, { mode = 'server' } = {}) {
  const list = [...nums].sort((a, b) => a - b);
  const body = JSON.stringify({ agafades: list });

  if (mode === 'server') {
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return { nums: normalizeTaken(data, null), mode: 'server' };
    } catch {
      /* es cau al localStorage */
    }
  }

  try {
    localStorage.setItem(LS_KEY, body);
  } catch {
    /* navegador sense permís: la sessió funciona igual */
  }
  return { nums, mode: 'local' };
}
