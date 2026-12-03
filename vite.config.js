import { defineConfig } from 'vite';
import { readFile, writeFile, rename, mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));

const TAKEN_FILE = join(dirname(fileURLToPath(import.meta.url)), 'cadires-agafades.json');

const DEFAULT_TAKEN = { agafades: [], actualitzat: null };
const today = () => new Date().toISOString().slice(0, 10);

/** Llegeix el fitxer JSON de cadires agafades (o el buit per defecte). */
async function readTaken() {
  try {
    const data = JSON.parse(await readFile(TAKEN_FILE, 'utf8'));
    return Array.isArray(data.agafades) ? data : DEFAULT_TAKEN;
  } catch {
    return DEFAULT_TAKEN;
  }
}

/** Escriu el fitxer de manera atòmica (tmp + rename) i normalitzant els números. */
async function writeTaken(list) {
  const nums = [...new Set(list.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    .sort((a, b) => a - b);
  const payload = { agafades: nums, actualitzat: today() };
  const tmp = `${TAKEN_FILE}.tmp`;
  await writeFile(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  await rename(tmp, TAKEN_FILE);
  return payload;
}

/**
 * Middleware GET/POST /api/agafades.
 *   GET  → retorna el contingut de cadires-agafades.json
 *   POST → desa la llista rebuda al fitxer (usa { "agafades": [...] } o una llista directa)
 * El fitxer JSON del repositori és la font de veritat: no cal base de dades.
 */
function takenMiddleware(req, res, next) {
  const url = (req.url || '').split('?')[0];
  if (url !== '/api/agafades') return next();
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    readTaken()
      .then((data) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(data));
      })
      .catch((err) => {
        res.statusCode = 500;
        res.end(String(err));
      });
    return;
  }

  if (req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) req.destroy();
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const list = Array.isArray(parsed) ? parsed : parsed.agafades;
        if (!Array.isArray(list)) {
          throw new Error('Espera { "agafades": [...] } o una llista directa');
        }
        writeTaken(list)
          .then((payload) => {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(payload));
          })
          .catch((err) => {
            res.statusCode = 500;
            res.end(String(err));
          });
      } catch (err) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  res.statusCode = 405;
  res.end();
}

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(ROOT, 'index.html'),
        joke: resolve(ROOT, 'joke.html'),
      },
    },
  },
  plugins: [
    {
      /*
       * A GitHub Pages no hi ha middleware: la llista es publica com a
       * `dist/api/agafades` perquè `fetch('api/agafades')` hi llegeixi el JSON.
       * En dev i preview respon `takenMiddleware` i el projecte no s'embruta.
       */
      name: 'cadires-agafades-static',
      configureServer(server) {
        server.middlewares.use(takenMiddleware);
      },
      configurePreviewServer(server) {
        server.middlewares.use(takenMiddleware);
      },
      async closeBundle() {
        await mkdir(join(ROOT, 'dist', 'api'), { recursive: true });
        await copyFile(TAKEN_FILE, join(ROOT, 'dist', 'api', 'agafades'));
      },
    },
  ],
});
