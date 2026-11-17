# Planta baixa 28d — tria de cadira (Vite)

Pàgina interactiva per decidir **quina és la teva cadira** a la planta baixa de
`source-image/planta-baixa.svg`. El plànol ja té totes les cadires **pintades de groc**
(`#eeffaa`): la pàgina les detecta directament sobre el fitxer SVG (sense passar per
imatges), les numera de manera determinista i permet triar-ne una fent-hi clic.

> Motivació: altres xats no poden comparar desenes de cadires perquè tenen un límit
> d'imatges de context. Com que el color groc és dades al fitxer, la tria es pot fer
> i verificar sense cap captura.

## Ús

```bash
npm install          # o: pnpm install / bun install
npm run dev          # http://localhost:5173
```

Producció:

```bash
npm run build
npm run preview
```

## Com es fa servir

1. Obre la pàgina. Es carrega el plànol real i es marquen totes les cadires grogues.
2. Fes clic a una cadira (amplia primer amb la roda del ratolí si cal; les etiquetes
   amb el número apareixen en fer zoom): **es marca com a agafada** (X vermella) i es
   desa a la llista `cadires-agafades.json`. Tornar-hi a fer clic la desmarca.
3. El panell lateral mostra el número, la zona, l'estat, les coordenades i les cadires
   properes de la cadira clicada.
4. La cadira seleccionada (anell blau) es desa al navegador (`localStorage`) i es pot
   compartir: el botó «Comparteix» copia un enllaç amb `?cadira=N`, i «Copia» copia la
   descripció en text per enganxar-la a un altre xat. «Copia JSON» copia la llista
   d'agafades en format JSON.
5. `Esc` neteja la selecció; les fletxes naveguen per números. «Buida» desmarca totes
   les cadires agafades.

## Com funciona la detecció

- `src/chairs.js` (mòdul pur, sense DOM): analitza el text del SVG, troba els
  `<path>` amb `fill:#eeffaa` (també s'accepta l'atribut `fill` i `rgb(238,255,170)`),
  resol la geometria del traç `d` i el `transform` de cada path, i calcula el centre.
- Numeració determinista: les cadires s'agrupen en files (salt vertical > 600
  unitats) i dins de cada fila s'ordenen d'esquerra a dreta. El plànol no té
  números impresos, per tant **la numeració és generada per l'eina** i pot canviar
  si es torna a pintar el plànol; el text copiable sempre inclou les coordenades.
- Si mai es canvia el color groc, cal actualitzar `CHAIR_FILL_MARKERS` a `src/chairs.js`.

## Llista de cadires agafades (JSON)

El fitxer `cadires-agafades.json` (a l'arrel del projecte) és la **font de veritat** de
les cadires ja agafades:

```json
{
  "agafades": [1, 2, 7],
  "actualitzat": "2026-11-17"
}
```

- La pàgina el carrega en obrir-se i marca amb una X vermella les cadires de la llista.
  Fent clic en una cadira s'afegeix o es treu de la llista; al panell lateral hi ha el
  recompte, la llista de números i el botó «Copia JSON».
- El desat no va a una base de dades: el mateix servidor de Vite exposa
  `GET/POST /api/agafades` (vegeu `vite.config.js`) i **escriu el fitxer JSON del
  projecte** (de manera atòmica). Cal executar `npm run dev` o `npm run preview`.
  Si l'API no està disponible (p. ex. obrint `dist/index.html` com a fitxer estàtic),
  la llista es desa només al `localStorage` i la pàgina ho indica.
- `npm run check` valida també aquest fitxer: JSON vàlid, números dins de l'interval,
  sense duplicats.
- Avís: la numeració és **generada per l'eina**; si es torna a pintar el plànol, les
  cadires poden canviar de número. Després de qualsevol canvi al SVG, executa
  `npm run check` per detectar números invàlids a la llista.

## Verificació

```bash
npm run check
```

Executa `scripts/check-chairs.mjs`, que comprova que es detectin 88 cadires, que els
centres siguin dins del viewBox i que cap parell no quedi massa a prop (detecció
duplicada). Si es tornen a pintar cadires, actualitza `EXPECTED_COUNT` a l'script.

## Fitxers

- `source-image/planta-baixa.svg` — plànol de referència amb les cadires grogues
  (fitxer d'origen, **no es modifica**).
- `cadires-agafades.json` — llista de cadires agafades (font de veritat; el servidor
  de Vite l'actualitza des de la pàgina).
- `src/index.html` — primera maqueta amb coordenades aproximades (referència antiga,
  ja no s'usa; la pàgina nova té l'entrada a `index.html` de l'arrel).
- `_scratch/` — renders i anàlisi temporal (es pot esborrar).

## Nota sobre `pnpm`

En aquest entorn `~/.local/share/pnpm` pot ser de només lectura; si `pnpm install`
falla, fes servir `npm install` (fet amb `--cache /tmp/npmcache` si cal).
