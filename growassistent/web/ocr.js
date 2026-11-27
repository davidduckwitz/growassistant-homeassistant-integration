/**
 * ocr.js – Reine Logik: Siebensegment-Ziffern aus einem Bildausschnitt lesen (kein DOM, kein Speicher).
 *
 * Der Ausschnitt (Graustufen) enthält nur die Ziffern der Anzeige. Er wird binarisiert,
 * oben/unten auf die Ziffernhöhe beschnitten und in `digits` gleich breite Zellen geteilt.
 * In jeder Zelle wird gemessen, wie stark die sieben Segmente belegt sind; das Muster
 * wird mit den Ziffernschablonen verglichen. Unklare Zellen ergeben KEINEN Wert –
 * lieber nichts speichern als etwas Falsches schalten.
 */

/* Segmente einer Zelle als Rechtecke [x0, y0, x1, y1] in 0–1 */
const SEGMENTS = {
  a: [0.22, 0.00, 0.78, 0.14],
  b: [0.74, 0.10, 1.00, 0.46],
  c: [0.74, 0.54, 1.00, 0.90],
  d: [0.22, 0.86, 0.78, 1.00],
  e: [0.00, 0.54, 0.26, 0.90],
  f: [0.00, 0.10, 0.26, 0.46],
  g: [0.22, 0.43, 0.78, 0.57],
};
const SEG_ORDER = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

const DIGIT_SEGMENTS = {
  0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg',
  5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg',
};
const TEMPLATES = Object.entries(DIGIT_SEGMENTS).map(([digit, segs]) => ({
  digit: Number(digit),
  vec: SEG_ORDER.map((s) => (segs.includes(s) ? 1 : 0)),
}));
// Übliche Varianten: 7 mit Querstrich links, 6 ohne/9 ohne unteren Bogen
const ALT_TEMPLATES = [
  { digit: 7, vec: [1, 1, 1, 0, 0, 1, 0] },
  { digit: 6, vec: [0, 0, 1, 1, 1, 1, 1] },
  { digit: 9, vec: [1, 1, 1, 0, 0, 1, 1] },
];

/** Graustufen (0–255) aus RGBA-Pixeln (z. B. ImageData.data). */
export function grayFromRGBA(rgba, width, height) {
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000;
  }
  return gray;
}

/** Spreizt den Kontrast auf 2.–98. Perzentil (Nachtmodus-Bilder sind flau). */
export function stretchContrast(gray) {
  const hist = new Uint32Array(256);
  for (const v of gray) hist[v]++;
  const pct = (q) => {
    let acc = 0;
    const target = gray.length * q;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= target) return v; }
    return 255;
  };
  const lo = pct(0.02), hi = pct(0.98);
  const out = new Uint8Array(gray.length);
  if (hi - lo < 12) return { gray: out.fill(128), lo, hi, flat: true };
  for (let i = 0; i < gray.length; i++) out[i] = Math.max(0, Math.min(255, ((gray[i] - lo) * 255) / (hi - lo)));
  return { gray: out, lo, hi, flat: false };
}

/** Otsu-Schwelle. */
export function otsu(gray) {
  const hist = new Uint32Array(256);
  for (const v of gray) hist[v]++;
  const total = gray.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, best = 0, threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; threshold = t; }
  }
  return threshold;
}

/**
 * Binarisiert: 1 = Tinte (Ziffer), 0 = Hintergrund.
 * @param {'dark'|'light'|'auto'} polarity  Ziffern dunkel/hell auf Gegenfarbe; auto = die kleinere Fläche ist Tinte
 * @param {'otsu'|'adaptive'} method        adaptive = lokaler Mittelwert (ungleichmäßige Ausleuchtung)
 */
export function binarize(gray, width, height, { polarity = 'auto', method = 'otsu' } = {}) {
  const dark = new Uint8Array(gray.length); // 1 = dunkler als Umgebung/Schwelle
  if (method === 'adaptive') {
    const r = Math.max(4, Math.round(height / 3));
    const integral = new Float64Array((width + 1) * (height + 1));
    for (let y = 0; y < height; y++) {
      let row = 0;
      for (let x = 0; x < width; x++) {
        row += gray[y * width + x];
        integral[(y + 1) * (width + 1) + x + 1] = integral[y * (width + 1) + x + 1] + row;
      }
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(width, x + r + 1);
        const y0 = Math.max(0, y - r), y1 = Math.min(height, y + r + 1);
        const area = (x1 - x0) * (y1 - y0);
        const s = integral[y1 * (width + 1) + x1] - integral[y0 * (width + 1) + x1] - integral[y1 * (width + 1) + x0] + integral[y0 * (width + 1) + x0];
        dark[y * width + x] = gray[y * width + x] < s / area - 14 ? 1 : 0;
      }
    }
  } else {
    const t = otsu(gray);
    for (let i = 0; i < gray.length; i++) dark[i] = gray[i] <= t ? 1 : 0;
  }
  let inkIsDark = polarity !== 'light';
  if (polarity === 'auto') {
    const darkCount = dark.reduce((a, b) => a + b, 0);
    inkIsDark = darkCount <= gray.length / 2;
  }
  if (inkIsDark) return dark;
  // Ziffern hell: Tinte = nicht dunkel (bei adaptiv: heller als Umgebung → invertiert gerechnet)
  return dark.map((v) => 1 - v);
}

/** Entfernt einzelne Pixel (Rauschen): Tinte braucht mindestens 2 Nachbarn. */
function denoise(bin, width, height) {
  const out = new Uint8Array(bin.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!bin[y * width + x]) continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height) n += bin[(y + dy) * width + x + dx];
      }
      out[y * width + x] = n >= 2 ? 1 : 0;
    }
  }
  return out;
}

/** Belegung (0–1) eines rechteckigen Bereichs. */
function inkRatio(bin, width, x0, y0, x1, y1) {
  const xa = Math.max(0, Math.floor(x0)), xb = Math.max(xa + 1, Math.ceil(x1));
  const ya = Math.max(0, Math.floor(y0)), yb = Math.max(ya + 1, Math.ceil(y1));
  let ink = 0, n = 0;
  for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { ink += bin[y * width + x]; n++; }
  return n ? ink / n : 0;
}

/** Liest eine Zelle: { digit | null (leer), ratios, score, margin } oder { digit: undefined } wenn unklar. */
function readCell(bin, width, x0, y0, w, h) {
  const ratios = SEG_ORDER.map((s) => {
    const [a, b, c, d] = SEGMENTS[s];
    return inkRatio(bin, width, x0 + a * w, y0 + b * h, x0 + c * w, y0 + d * h);
  });
  if (Math.max(...ratios) < 0.18) return { digit: null, ratios, score: 0, margin: 1 };
  const scored = [...TEMPLATES, ...ALT_TEMPLATES]
    .map((t) => ({ digit: t.digit, score: t.vec.reduce((acc, v, i) => acc + Math.abs(ratios[i] - v), 0) }))
    .sort((p, q) => p.score - q.score);
  const best = scored[0];
  const other = scored.find((s) => s.digit !== best.digit);
  const margin = other.score - best.score;
  // Zu schlechte Übereinstimmung oder zu knapp gegen eine andere Ziffer → unklar
  if (best.score > 2.1 || margin < 0.45) return { digit: undefined, ratios, score: best.score, margin };
  return { digit: best.digit, ratios, score: best.score, margin };
}

/**
 * Liest die Ziffernfolge eines Graustufen-Ausschnitts.
 * @param {Uint8Array} gray
 * @param {{ digits?: number, decimals?: number, polarity?: string, method?: string }} opts
 *   digits   Anzahl Ziffernstellen im Ausschnitt (ohne Komma), decimals = Nachkommastellen (Komma wird nicht gelesen)
 * @returns {{ ok: boolean, value: number|null, text: string, reason?: string, cells: object[], binary: Uint8Array, rows: [number, number] }}
 */
export function decodeSevenSegment(gray, width, height, opts = {}) {
  const digits = Math.max(1, Math.min(6, Math.round(opts.digits ?? 2)));
  const decimals = Math.max(0, Math.min(digits - 1, Math.round(opts.decimals ?? 0)));
  const stretched = stretchContrast(gray);
  const fail = (reason, extra = {}) => ({ ok: false, value: null, text: '', reason, cells: [], binary: new Uint8Array(width * height), rows: [0, height], ...extra });
  if (stretched.flat) return fail('Ausschnitt ohne Kontrast (zu dunkel/leer?)');

  const raw = binarize(stretched.gray, width, height, opts);
  const bin = denoise(raw, width, height);

  // Ziffernhöhe: Zeilen mit nennenswert Tinte
  const rowInk = new Float64Array(height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rowInk[y] += bin[y * width + x];
  const rowMin = Math.max(2, width * 0.04);
  let top = rowInk.findIndex((v) => v >= rowMin);
  let bottom = height - 1 - [...rowInk].reverse().findIndex((v) => v >= rowMin);
  if (top < 0 || bottom <= top) return fail('keine Ziffern erkannt', { binary: bin });
  const glyphH = bottom - top + 1;
  if (glyphH < 8) return fail('Ausschnitt zu klein (Ziffern unter 8 px hoch)', { binary: bin });
  if (glyphH < height * 0.4) return fail('Ziffern füllen den Ausschnitt nicht – Rahmen enger ziehen', { binary: bin, rows: [top, bottom] });

  // Rechte Kante der Ziffern (jede Ziffer hat rechts Tinte) – von dort wird nach links gerastert.
  // Teilung und Breite einer Ziffer werden gesucht, damit ein ungenau gezogener Rahmen
  // (Ränder, führende „1“ ohne linke Segmente) nicht stört.
  const colInk = new Float64Array(width);
  let totalInk = 0;
  for (let x = 0; x < width; x++) {
    for (let y = top; y <= bottom; y++) colInk[x] += bin[y * width + x];
    totalInk += colInk[x];
  }
  const colMin = Math.max(2, glyphH * 0.06);
  let right = width - 1 - [...colInk].reverse().findIndex((v) => v >= colMin);
  if (right < 0 || right > width) return fail('keine Ziffern erkannt', { binary: bin, rows: [top, bottom] });
  right += 1;

  let best = null, bestAny = null;
  for (let pitch = Math.max(6, glyphH * 0.4); pitch <= glyphH * 1.1; pitch += 1) {
    for (const ratio of [0.72, 0.82, 0.92]) {
      const gw = pitch * ratio;
      const first = right - (digits - 1) * pitch - gw;
      if (first < -pitch * 0.6) continue;
      const cells = [];
      let score = 0, text = '', problem = null, inside = 0;
      for (let i = 0; i < digits; i++) {
        const x0 = first + i * pitch;
        const cell = readCell(bin, width, x0, top, gw, glyphH);
        cells.push(cell);
        for (let x = Math.max(0, Math.floor(x0)); x < Math.min(width, Math.ceil(x0 + gw)); x++) inside += colInk[x];
        if (cell.digit === undefined) { problem ??= `Ziffer ${i + 1} unklar`; score += cell.score + 1; text += '?'; continue; }
        score += cell.score;
        if (cell.digit === null) {
          if (text.replace(/ /g, '') !== '') problem ??= `Lücke bei Ziffer ${i + 1}`;
          text += ' ';
        } else text += String(cell.digit);
      }
      score += 6 * (1 - inside / Math.max(1, totalInk)); // Tinte außerhalb der Ziffernfelder
      const cand = { cells, score, text, problem };
      if (!bestAny || score < bestAny.score) bestAny = cand;
      if (!problem && (!best || score < best.score)) best = cand;
    }
  }
  if (!best) return fail(bestAny?.problem ?? 'Ziffern nicht lesbar', { cells: bestAny?.cells ?? [], binary: bin, rows: [top, bottom], text: bestAny?.text ?? '' });
  const trimmed = best.text.trim();
  if (!trimmed) return fail('Anzeige leer', { cells: best.cells, binary: bin, rows: [top, bottom] });
  const value = Number(trimmed) / 10 ** decimals;
  const shown = decimals ? `${trimmed.slice(0, -decimals) || '0'}.${trimmed.slice(-decimals)}` : trimmed;
  return { ok: true, value, text: shown, cells: best.cells, binary: bin, rows: [top, bottom] };
}

/* ------------------------------------------------------------------ */
/* Normale Schriftarten: Zeichen-Schablonen statt Siebensegment         */
/* ------------------------------------------------------------------ */
const GRID_W = 12;
const GRID_H = 18;
const GLYPH_MAX_SCORE = 0.3;   // mittlere Abweichung zur besten Schablone (0 = identisch)
const GLYPH_MIN_MARGIN = 0.07; // Abstand zur zweitbesten Ziffer

/** Tintenanteil der Region in ein festes Raster (Zeichen werden auf ihre Hüllbox gestreckt). */
function glyphGrid(bin, width, x0, y0, x1, y1) {
  const grid = new Float32Array(GRID_W * GRID_H);
  const w = x1 - x0, h = y1 - y0;
  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      grid[gy * GRID_W + gx] = inkRatio(bin, width, x0 + (gx * w) / GRID_W, y0 + (gy * h) / GRID_H, x0 + ((gx + 1) * w) / GRID_W, y0 + ((gy + 1) * h) / GRID_H);
    }
  }
  return grid;
}

/** Schablone aus einem Schwarz-Weiß-Bild eines einzelnen Zeichens (1 = Tinte): { grid, aspect } oder null. */
export function glyphTemplate(bin, width, height) {
  let x0 = width, x1 = -1, y0 = height, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (bin[y * width + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  if (x1 < 0) return null;
  return { grid: glyphGrid(bin, width, x0, y0, x1 + 1, y1 + 1), aspect: (x1 - x0 + 1) / (y1 - y0 + 1) };
}

function matchGlyph(grid, aspect, templates) {
  const scored = templates.map((t) => {
    let diff = 0;
    for (let i = 0; i < grid.length; i++) diff += Math.abs(grid[i] - t.grid[i]);
    diff /= grid.length;
    return { ch: t.ch, score: diff + 0.15 * Math.abs(Math.log(aspect / t.aspect)) };
  }).sort((a, b) => a.score - b.score);
  const best = scored[0];
  const other = scored.find((s) => s.ch !== best.ch);
  return { ch: best.ch, score: best.score, margin: other.score - best.score, ok: best.score <= GLYPH_MAX_SCORE && other.score - best.score >= GLYPH_MIN_MARGIN };
}

/**
 * Liest Ziffern in einer normalen Schriftart (Schablonenvergleich). Einheiten und Symbole neben der Zahl (°C, %) werden übergangen,
 * ein Dezimalpunkt wird erkannt; sonst gilt `decimals`.
 * @param {{ ch: string, grid: Float32Array, aspect: number }[]} templates  Schablonen der Ziffern 0–9 der gewählten Schriftart
 */
export function decodeGlyphs(gray, width, height, templates, opts = {}) {
  const digits = Math.max(1, Math.min(6, Math.round(opts.digits ?? 2)));
  const decimals = Math.max(0, Math.min(digits - 1, Math.round(opts.decimals ?? 0)));
  const empty = new Uint8Array(width * height);
  const fail = (reason, extra = {}) => ({ ok: false, value: null, text: '', reason, cells: [], binary: empty, rows: [0, height], ...extra });
  const stretched = stretchContrast(gray);
  if (stretched.flat) return fail('Ausschnitt ohne Kontrast (zu dunkel/leer?)');
  const bin = denoise(binarize(stretched.gray, width, height, opts), width, height);

  const rowInk = new Float64Array(height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rowInk[y] += bin[y * width + x];
  const rowMin = Math.max(1, width * 0.02);
  const top = rowInk.findIndex((v) => v >= rowMin);
  const bottom = height - 1 - [...rowInk].reverse().findIndex((v) => v >= rowMin);
  if (top < 0 || bottom <= top) return fail('keine Zeichen erkannt', { binary: bin });
  const glyphH = bottom - top + 1;
  if (glyphH < 8) return fail('Ausschnitt zu klein (Zeichen unter 8 px hoch)', { binary: bin });

  // Zeichen = zusammenhängende Spaltenbereiche mit Tinte (Lücken von 1 Spalte werden überbrückt)
  const colInk = new Float64Array(width);
  for (let x = 0; x < width; x++) for (let y = top; y <= bottom; y++) colInk[x] += bin[y * width + x];
  const runs = [];
  for (let x = 0; x < width; x++) {
    if (colInk[x] < 1) continue;
    const last = runs.at(-1);
    if (last && x - last.x1 <= 2) last.x1 = x; else runs.push({ x0: x, x1: x });
  }
  const symbols = []; // alle Läufe in Reihenfolge, Ziffernkandidaten markiert
  for (const run of runs) {
    let y0 = bottom, y1 = top, ink = 0;
    for (let y = top; y <= bottom; y++) for (let x = run.x0; x <= run.x1; x++) {
      if (bin[y * width + x]) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); ink++; }
    }
    if (ink < 4) continue; // Rauschen
    const w = run.x1 - run.x0 + 1, h = y1 - y0 + 1;
    if (h < glyphH * 0.3 && w < glyphH * 0.35 && y0 > top + glyphH * 0.55) { symbols.push({ ...run, dot: true }); continue; } // Dezimalpunkt
    if (h < glyphH * 0.6) continue; // Gradzeichen u. ä.
    const m = matchGlyph(glyphGrid(bin, width, run.x0, y0, run.x1 + 1, y1 + 1), w / h, templates);
    symbols.push({ ...run, y0, y1, ...m });
  }
  const chars = symbols.filter((s) => !s.dot);
  if (chars.length < digits) return fail(`nur ${chars.length} von ${digits} Zeichen gefunden`, { binary: bin, rows: [top, bottom] });

  // Beste Gruppe benachbarter Zeichen der erwarteten Länge – Einheiten (z. B. „C“, „%“) fallen heraus
  let best = null;
  for (let i = 0; i + digits <= chars.length; i++) {
    const win = chars.slice(i, i + digits);
    const score = win.reduce((a, c) => a + c.score, 0) / digits;
    if (!win.every((c) => c.ok)) continue;
    if (!best || score < best.score) best = { win, score };
  }
  if (!best) {
    const worst = chars.slice(0, digits).find((c) => !c.ok);
    return fail(worst ? 'Zeichen unklar (andere Schriftart wählen?)' : 'Zeichen unklar', { binary: bin, rows: [top, bottom], text: chars.slice(0, digits).map((c) => (c.ok ? c.ch : '?')).join('') });
  }
  const win = best.win;
  let text = win.map((c) => c.ch).join('');
  let dec = decimals;
  const dot = symbols.find((s) => s.dot && s.x0 > win[0].x1 && s.x1 < win.at(-1).x0);
  if (dot) dec = digits - win.filter((c) => c.x1 < dot.x0).length; // Ziffern hinter dem Punkt
  const value = Number(text) / 10 ** dec;
  if (dec) text = `${text.slice(0, -dec) || '0'}.${text.slice(-dec)}`;
  return { ok: true, value, text, cells: win, binary: bin, rows: [top, bottom] };
}

/** Mittelt gleich große Graustufenbilder (senkt das Bildrauschen, z. B. im Infrarot-Nachtmodus). */
export function averageGray(list) {
  if (list.length === 1) return list[0];
  const out = new Uint8Array(list[0].length);
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (const g of list) sum += g[i];
    out[i] = Math.round(sum / list.length);
  }
  return out;
}

/** Schärfen (Unscharf maskieren): gray + amount · (gray − Weichzeichner 3×3). amount 0 = unverändert. */
export function unsharp(gray, width, height, amount) {
  if (!(amount > 0)) return gray;
  const out = new Uint8Array(gray.length);
  const at = (x, y) => gray[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let blur = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) blur += at(x + dx, y + dy);
      blur /= 9;
      const v = gray[y * width + x];
      out[y * width + x] = Math.max(0, Math.min(255, Math.round(v + amount * (v - blur))));
    }
  }
  return out;
}

/** Erlaubter Bereich je Messgröße prüfen. */
export function plausible(value, { min, max }) {
  return Number.isFinite(value) && value >= min && value <= max;
}
