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

## Publicació a GitHub Pages

El workflow `.github/workflows/pages.yml` compila i publica `dist/` a GitHub Pages
en cada `push` a `main` (o manualment des de l'acció «Pages»). Cal activar-ho una
vegada: **Settings → Pages → Source: GitHub Actions**.

La pàgina principal del lloc és `index.html` (la tria de cadira); la broma queda a
`joke.html`. Com que Pages és estàtic, el `GET api/agafades` llegeix el JSON publicat
per `closeBundle` de `vite.config.js` (`dist/api/agafades`) i el `POST` falla: en
aquest entorn la llista es desa només al `localStorage` i la pàgina ho indica.

## Pàgina de broma: «Escull el teu lloc» (`/joke.html`)

Pàgina independent per fer una broma que **només mostra el plànol i el títol**
«Escull el teu lloc»: comença amb 10–12 cadires ocupades a l'atzar i, **cada
segon**, se n'ocupen 2–3 més soles (amb una pols vermella breu). Si l'usuari
clica una cadira ocupada surt el modal «Lloc, ja ocupat.»; si clica una de
lliure, s'ocupa la clicada i 2–3 més a l'acte, i surt el modal «Aquest lloc
acaba de ser ocupat». Quan **no queda cap lloc lliure**, el joc s'atura i
surt el modal «No queda cap lloc lliure, posa't amb contacte amb recursos
humans.», amb un botó «Torna-ho a provar».

- Fitxers: `joke.html` (entrada), `src/joke.js` (lògica) i `src/joke.css`
  (estils). Reutilitza la detecció de cadires de `src/chairs.js` i el mateix
  plànol, però **no llegeix ni escriu res**: ni `cadires-agafades.json` ni
  `localStorage`. Cada càrrega tria un nombre i unes cadires aleatòries.
- La roda del ratolí fa zoom i arrossegar mou el plànol (sense botons
  visibles); els números de les cadires apareixen en fer zoom.
- `vite.config.js` inclou `joke.html` a l'entrada del build; `npm run build`
  genera `dist/joke.html` a més de `dist/index.html` (la tria de cadira).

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
  unitats) i dins de cada fila s'ordenen d'esquerra a dreta. Com que algunes
  cadires estan pintades amb dos <path> grocs (seient + respatller), el mòdul
  **fusiona els trossos plans** (alçada < 250 unitats) al cos més proper (a
  ≤500 unitats), perquè cada cadira surti només una vegada. El plànol no té
  números impresos, per tant **la numeració és generada per l'eina** i pot
  canviar si es torna a pintar el plànol; el text copiable sempre inclou les
  coordenades.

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
  Si l'API no està disponible (p. ex. a GitHub Pages, on només es publica el JSON
  i no hi ha `POST`), la llista es desa només al `localStorage` i la pàgina ho indica.
- `npm run check` valida també aquest fitxer: JSON vàlid, números dins de l'interval,
  sense duplicats.
- Avís: la numeració és **generada per l'eina**; si es torna a pintar el plànol, les
  cadires poden canviar de número. Després de qualsevol canvi al SVG, executa
  `npm run check` per detectar números invàlids a la llista.

## Verificació

```bash
npm run check
```

Executa `scripts/check-chairs.mjs`, que comprova que es detectin 84 cadires, que els
centres siguin dins del viewBox i que cap parell no quedi massa a prop (detecció
duplicada). Si es tornen a pintar cadires, actualitza `EXPECTED_COUNT` a l'script.

## Fitxers

- `source-image/planta-baixa.svg` — plànol de referència amb les cadires grogues
  (fitxer d'origen, **no es modifica**).
- `cadires-agafades.json` — llista de cadires agafades (font de veritat; el servidor
  de Vite l'actualitza des de la pàgina).
- `joke.html` + `src/joke.js` + `src/joke.css` — pàgina de broma «Escull el teu
  lloc» (vegeu la secció anterior).
- `src/index.html` — primera maqueta amb coordenades aproximades (referència antiga,
  ja no s'usa; la pàgina nova té l'entrada a `index.html` de l'arrel).
- `_scratch/` — renders i anàlisi temporal (es pot esborrar).

## Nota sobre `pnpm`

En aquest entorn `~/.local/share/pnpm` pot ser de només lectura; si `pnpm install`
falla, fes servir `npm install` (fet amb `--cache /tmp/npmcache` si cal).
