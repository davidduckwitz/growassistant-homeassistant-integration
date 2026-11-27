/**
 * plantart.js – Grafische Pflanzen als Inline-SVG, passend zu Art und Wachstumsphase.
 *
 * plantSvg({ typeId, phaseId, t, seed, planned, finished }) zeichnet die Pflanze in der Phase `phaseId`
 * bei Phasenfortschritt `t` (0–1). Reine Funktion ohne DOM; Zufall nur aus `seed` (stabile Optik je Pflanze).
 * Koordinatensystem: viewBox 0 0 120 140, Erdboden bei y = 118.
 */
const GROUND = 118;
const VIEW = '0 0 120 140';

const G = { dark: '#2f6f2e', mid: '#3f8f3a', light: '#6fb43f', pale: '#9fd062', stem: '#4a7c3a', soil: '#6b4a2f', soilLight: '#8a6340' };

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const lerp = (a, b, t) => a + (b - a) * t;
const f1 = (n) => Math.round(n * 10) / 10;

function rng(seed) {
  let s = 7;
  for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function mix(a, b, t) {
  const A = hex(a), B = hex(b);
  return `#${A.map((v, i) => Math.round(lerp(v, B[i], clamp01(t))).toString(16).padStart(2, '0')).join('')}`;
}

/* ---------------- Grundformen ---------------- */
/** Spitzes Blatt (Spitze bei (0,-len)); ang 0 = nach oben, positiv = nach rechts. */
const blade = (x, y, ang, len, w, fill) =>
  `<path transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(ang)}) scale(${f1(w)} ${f1(len / 22)})" d="M0 0 C3 -5 3 -14 0 -22 C-3 -14 -3 -5 0 0Z" fill="${fill}"/>`;

const line = (x1, y1, x2, y2, stroke, w) =>
  `<path d="M${f1(x1)} ${f1(y1)} L${f1(x2)} ${f1(y2)}" stroke="${stroke}" stroke-width="${f1(w)}" stroke-linecap="round" fill="none"/>`;

const circle = (x, y, r, fill, extra = '') => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${fill}" ${extra}/>`;

const ellipse = (x, y, rx, ry, fill, rot = 0) =>
  `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${fill}"${rot ? ` transform="rotate(${f1(rot)} ${f1(x)} ${f1(y)})"` : ''}/>`;

/** Erde: Hügel oder – für Wurzelgemüse – Schnitt durch das Beet. */
function ground(rand, cutaway = false) {
  const dots = Array.from({ length: cutaway ? 22 : 12 }, () => {
    const x = cutaway ? 16 + rand() * 88 : 22 + rand() * 76;
    const y = cutaway ? 118 + rand() * 20 : 115 + rand() * 9;
    return ellipse(x, y, 1 + rand() * 1.6, 0.8 + rand() * 0.8, rand() > 0.5 ? G.soilLight : '#4e3622');
  }).join('');
  if (cutaway) {
    return `<rect x="12" y="${GROUND}" width="96" height="22" rx="3" fill="${G.soil}"/><rect x="12" y="${GROUND}" width="96" height="3" rx="1.5" fill="${G.soilLight}"/>${dots}`;
  }
  return `<ellipse cx="60" cy="${GROUND + 3}" rx="46" ry="8" fill="${G.soil}"/><ellipse cx="60" cy="${GROUND + 1}" rx="40" ry="5" fill="${G.soilLight}" opacity=".55"/>${dots}`;
}

/* ---------------- Phasen → Aussehen ---------------- */
/** Schlüsselwerte je Phase; innerhalb der Phase wird mit t interpoliert. */
const LOOK = {
  sprout: { h: [0.03, 0.06], pairs: [0, 0] },
  seedling: { h: [0.07, 0.22], pairs: [0, 2] },
  emerge: { h: [0.1, 0.24], pairs: [1, 2] },
  young: { h: [0.22, 0.4], pairs: [2, 4] },
  root: { h: [0.15, 0.3], pairs: [1, 3], fruit: [0, 0.1] },
  veg: { h: [0.4, 0.8], pairs: [4, 8] },
  flower: { h: [0.8, 0.92], pairs: [8, 9], bloom: [0, 1] },
  fruit: { h: [0.92, 1], pairs: [9, 9], bloom: [1, 0.6], fruit: [0, 1] },
  'flower-early': { h: [0.72, 0.95], pairs: [8, 9], bloom: [0.05, 0.5] },
  'flower-late': { h: [0.95, 1], pairs: [9, 9], bloom: [0.5, 1] },
  flush: { h: [1, 1], pairs: [9, 9], bloom: [1, 1], ripe: true },
  dry: { h: [1, 1], pairs: [9, 9], bloom: [1, 1], ripe: true },
  head: { h: [0.55, 0.8], pairs: [7, 9], head: [0, 1] },
  harvest: { h: [0.85, 0.9], pairs: [9, 9], head: [1, 1], bloom: [1, 1], fruit: [1, 1], ripe: true },
  ripen: { h: [1, 1], pairs: [9, 9], bloom: [0.6, 0], fruit: [1, 1], ripe: true },
  runner: { h: [0.5, 0.5], pairs: [6, 6], fruit: [0.6, 0.2], runner: [0, 1] },
};

function lookOf(phaseId, t) {
  const k = LOOK[phaseId] ?? LOOK.veg;
  const at = (pair, fallback = 0) => (pair ? lerp(pair[0], pair[1], t) : fallback);
  return {
    h: at(k.h, 0.5), pairs: at(k.pairs, 4), bloom: at(k.bloom), fruit: at(k.fruit), head: at(k.head), runner: at(k.runner),
    ripe: Boolean(k.ripe), phaseId, t,
  };
}

/* ---------------- Cannabis ---------------- */
/** Fingerblatt mit `fingers` Fiedern (3–9). */
function fanLeaf(x, y, ang, size, fingers, fill) {
  const set = [[0, 1], [-26, 0.86], [26, 0.86], [-52, 0.64], [52, 0.64], [-76, 0.4], [76, 0.4]];
  const n = fingers <= 3 ? 3 : fingers <= 5 ? 5 : fingers <= 7 ? 7 : 7;
  const use = fingers <= 3 ? set.slice(0, 3) : fingers <= 5 ? set.slice(0, 5) : set.slice(0, n);
  const out = use.map(([a, k], i) => blade(x, y, ang + a * (fingers <= 3 ? 0.9 : 1), size * k, i === 0 ? 1.1 : 1, i % 2 ? G.mid : fill)).join('');
  return `${out}${fingers >= 9 ? blade(x, y, ang - 92, size * 0.25, 0.8, fill) + blade(x, y, ang + 92, size * 0.25, 0.8, fill) : ''}`;
}

function bud(x, y, r, bloom, ripe, rand, upward = true) {
  const calyx = ripe ? mix('#a9c957', '#d9d77a', 0.6) : mix('#7fb542', '#a6d46a', bloom);
  const hair = ripe ? '#b8651b' : '#f08a24';
  const n = Math.max(2, Math.round(2 + r * 0.9));
  let out = '';
  for (let k = 0; k < n; k++) {
    const kk = upward ? k : -k;
    const cy = y - kk * r * 0.95;
    const cr = r * (1 - Math.abs(k - (n - 1) * 0.45) / (n * 1.5));
    out += circle(x + (rand() - 0.5) * r * 0.5, cy, Math.max(1.4, cr), calyx);
    for (let j = 0; j < 3; j++) {
      const a = -90 + (rand() - 0.5) * 220;
      const len = r * (0.7 + rand() * 0.6);
      out += line(x, cy, x + Math.cos(a * Math.PI / 180) * (cr + len * 0.6), cy + Math.sin(a * Math.PI / 180) * (cr + len * 0.6), hair, 0.7);
    }
  }
  return out;
}

function cannabisPlant(L, rand) {
  const x = 60;
  const H = lerp(12, 100, L.h);
  const top = GROUND - H;
  const parts = [line(x, GROUND, x, top, G.stem, 1.4 + L.h * 2.4)];

  if (L.h < 0.14) { // Keimling mit Keimblättern
    parts.push(ellipse(x - 7, top + 1, 7, 2.8, '#8fcf5b', -18), ellipse(x + 7, top + 1, 7, 2.8, '#7cc04a', 18));
    if (L.h > 0.1) parts.push(blade(x, top - 1, -25, 7, 0.9, G.light), blade(x, top - 1, 25, 7, 0.9, G.light));
    return parts.join('');
  }
  const pairs = Math.max(1, Math.min(5, Math.round(L.pairs * 0.6)));
  const flowering = L.bloom > 0;
  const fill = flowering && L.ripe ? '#4f9a3b' : G.light;
  const buds = [];
  for (let i = 0; i < pairs; i++) {
    const f = i / pairs;
    const y = GROUND - H * (0.14 + 0.72 * f) - (i % 2) * 2.5;
    const size = lerp(6, 21, clamp01(L.h * 1.2)) * (1.1 - 0.45 * f);
    const fingers = size < 10 ? 3 : size < 15 ? 5 : size < 21 ? 7 : 9;
    const spread = lerp(98, 42, Math.pow(f, 0.8)) + (rand() - 0.5) * 8;
    for (const s of [-1, 1]) {
      const pet = size * 0.45;
      const bx = x + s * Math.sin(spread * Math.PI / 180) * pet;
      const by = y - Math.cos(spread * Math.PI / 180) * pet;
      parts.push(line(x, y, bx, by, G.stem, 0.9), fanLeaf(bx, by, s * (spread + (rand() - 0.5) * 6), size * (0.92 + rand() * 0.16), fingers, fill));
    }
    if (flowering && f > 0.3) {
      const r = (2.2 + 2.8 * L.bloom) * (1 - f * 0.4);
      buds.push(bud(x + (i % 2 ? 4 : -4), y - 3, r, L.bloom, L.ripe, rand));
    }
  }
  if (flowering) { // Haupt-Cola
    const r = 3 + 4.4 * L.bloom;
    parts.push(bud(x, top + r * (3 + 7 * L.bloom), r, L.bloom, L.ripe, rand));
    parts.push(...buds);
    parts.push(blade(x, top + 8, -16, 8 + L.h * 4, 0.8, fill), blade(x, top + 8, 16, 8 + L.h * 4, 0.8, fill));
  } else {
    parts.push(blade(x, top + 2, 0, 6 + L.h * 8, 0.8, G.pale), blade(x, top + 2, -28, 5 + L.h * 6, 0.7, G.pale), blade(x, top + 2, 28, 5 + L.h * 6, 0.7, G.pale));
  }
  return parts.join('');
}

/** Trocknung: kopfüber hängender Zweig an einer Leine. */
function hangingBuds(rand) {
  let out = line(14, 14, 106, 14, '#c9a56a', 1.4);
  for (const x of [34, 60, 86]) {
    out += line(x, 14, x, 40, '#c9a56a', 0.8) + line(x, 40, x, 58, G.stem, 2.2);
    out += bud(x, 56, 4.2, 1, true, rand, false);
    out += blade(x, 44, 180 - 40, 7, 0.8, '#7da54a') + blade(x, 44, 180 + 40, 7, 0.8, '#7da54a');
  }
  return out;
}

/** Fertig getrocknet: Glas mit Blüten. */
function jar(rand) {
  let out = '<rect x="38" y="62" width="44" height="52" rx="7" fill="#dff0f5" opacity=".75" stroke="#9cc3cf" stroke-width="1.5"/><rect x="42" y="54" width="36" height="9" rx="2" fill="#8a6340"/>';
  for (let k = 0; k < 16; k++) {
    out += circle(46 + rand() * 28, 74 + rand() * 36, 3.2 + rand() * 2.4, mix('#9ab85a', '#c9c777', rand()));
    out += circle(46 + rand() * 28, 74 + rand() * 36, 0.8, '#b8651b');
  }
  return out;
}

/* ---------------- Fruchtgemüse ---------------- */
const FRUITERS = {
  tomato: { leaf: 'compound', fruit: 'round', colors: ['#6aa84f', '#e53935'], flower: '#fdd835', count: 6, stake: true },
  pepper: { leaf: 'oval', fruit: 'block', colors: ['#5f9f3f', '#e53935'], flower: '#ffffff', count: 4 },
  chili: { leaf: 'oval', fruit: 'long', colors: ['#5f9f3f', '#d32f2f'], flower: '#ffffff', count: 8 },
  cucumber: { leaf: 'broad', fruit: 'cuke', colors: ['#5a9a34', '#3f8a2c'], flower: '#fdd835', count: 4, stake: true },
};

function leafShape(kind, x, y, ang, len, fill) {
  const g = (inner) => `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(ang)})">${inner}</g>`;
  if (kind === 'compound') {
    let s = line(0, 0, 0, -len, G.stem, 0.8);
    for (const k of [0.35, 0.6, 0.82]) {
      s += ellipse(-len * 0.17, -len * k, len * 0.09, len * 0.17, fill, -32) + ellipse(len * 0.17, -len * k, len * 0.09, len * 0.17, fill, 32);
    }
    return g(s + ellipse(0, -len, len * 0.1, len * 0.2, fill));
  }
  if (kind === 'broad') {
    return g(line(0, 0, 0, -len * 0.3, G.stem, 0.8) + `<path d="M0 ${f1(-len * 0.28)} C${f1(len * 0.55)} ${f1(-len * 0.35)} ${f1(len * 0.45)} ${f1(-len * 0.95)} 0 ${f1(-len * 0.9)} C${f1(-len * 0.45)} ${f1(-len * 0.95)} ${f1(-len * 0.55)} ${f1(-len * 0.35)} 0 ${f1(-len * 0.28)}Z" fill="${fill}"/>` + line(0, -len * 0.3, 0, -len * 0.8, G.dark, 0.5));
  }
  return g(line(0, 0, 0, -len * 0.25, G.stem, 0.7) + ellipse(0, -len * 0.58, len * 0.2, len * 0.34, fill));
}

function fruitShape(kind, x, y, size, color) {
  if (kind === 'round') return circle(x, y + size, size, color) + ellipse(x, y + 0.5, size * 0.55, size * 0.18, '#3f7d2e');
  if (kind === 'block') return `<path d="M${f1(x - size * 0.8)} ${f1(y + size * 0.3)} Q${f1(x)} ${f1(y - size * 0.3)} ${f1(x + size * 0.8)} ${f1(y + size * 0.3)} L${f1(x + size * 0.65)} ${f1(y + size * 2)} Q${f1(x)} ${f1(y + size * 2.5)} ${f1(x - size * 0.65)} ${f1(y + size * 2)}Z" fill="${color}"/>${ellipse(x, y + 0.5, size * 0.4, size * 0.15, '#3f7d2e')}`;
  if (kind === 'long') return `<path d="M${f1(x - size * 0.4)} ${f1(y)} Q${f1(x - size * 0.3)} ${f1(y + size * 2.2)} ${f1(x + size * 0.6)} ${f1(y + size * 3.6)} Q${f1(x + size * 0.7)} ${f1(y + size * 1.6)} ${f1(x + size * 0.6)} ${f1(y)}Z" fill="${color}"/>${ellipse(x, y, size * 0.45, size * 0.18, '#3f7d2e')}`;
  return `<rect x="${f1(x - size * 0.45)}" y="${f1(y)}" width="${f1(size * 0.9)}" height="${f1(size * 3.4)}" rx="${f1(size * 0.45)}" fill="${color}"/>${circle(x - size * 0.1, y + size * 1.2, 0.6, '#9ed17d')}${circle(x + size * 0.15, y + size * 2.2, 0.6, '#9ed17d')}`;
}

function fruitingPlant(cfg, L, rand) {
  const x = 60;
  const H = lerp(10, 100, L.h);
  const top = GROUND - H;
  const parts = [];
  if (cfg.stake && L.h > 0.25) parts.push(line(x + 9, GROUND, x + 9, GROUND - 104, '#c8a26b', 1.6));
  parts.push(line(x, GROUND, x, top, G.stem, 1.2 + L.h * 2));
  if (L.h < 0.13) { // Keimling
    parts.push(ellipse(x - 6, top + 1, 6, 2.6, '#8fcf5b', -15), ellipse(x + 6, top + 1, 6, 2.6, '#7cc04a', 15));
    return parts.join('');
  }
  const nodes = Math.max(2, Math.round(L.pairs * (cfg.leaf === 'compound' ? 1.6 : 2.2)));
  const fruits = [];
  const showFruit = L.fruit > 0 || (L.phaseId === 'harvest' && L.fruit > 0);
  for (let i = 0; i < nodes; i++) {
    const f = i / nodes;
    const y = GROUND - H * (0.14 + 0.8 * f);
    const side = i % 2 ? 1 : -1;
    const len = lerp(8, 30, clamp01(L.h * 1.1)) * (1.1 - 0.5 * f) * (cfg.leaf === 'compound' ? 1 : 0.8);
    const ang = side * (58 + (rand() - 0.5) * 18);
    parts.push(leafShape(cfg.leaf, x, y, ang, len, f > 0.5 ? G.light : G.mid));
    if (L.bloom > 0 && f > 0.45 && rand() < 0.4 + L.bloom * 0.5) {
      const fx = x + side * len * 0.7, fy = y - len * 0.25;
      for (let k = 0; k < 5; k++) parts.push(ellipse(fx + Math.cos(k * 1.256) * 1.8, fy + Math.sin(k * 1.256) * 1.8, 1.3, 1.3, cfg.flower));
      parts.push(circle(fx, fy, 1, '#f9a825'));
    }
    if (showFruit && f > 0.15 && f < 0.85 && fruits.length < cfg.count && (i % 2 === 0 || cfg.count > 6)) {
      const fx = x + side * (len * 0.25 + 4);
      const ripeT = clamp01(L.phaseId === 'fruit' || L.phaseId === 'harvest' ? L.fruit * 1.15 - f * 0.4 : 0);
      const size = lerp(1.8, 4.2, clamp01(L.fruit * 1.5)) * (cfg.fruit === 'cuke' ? 1 : 1);
      fruits.push([fx, y, size, mix(cfg.colors[0], cfg.colors[1], ripeT)]);
    }
  }
  for (const [fx, fy, size, color] of fruits) parts.push(line(fx, fy - 3, fx, fy, G.stem, 0.6), fruitShape(cfg.fruit, fx, fy, size, color));
  parts.push(leafShape(cfg.leaf, x, top + 2, 0, lerp(7, 15, L.h), G.pale), leafShape(cfg.leaf, x, top + 2, -35, lerp(6, 12, L.h), G.pale), leafShape(cfg.leaf, x, top + 2, 35, lerp(6, 12, L.h), G.pale));
  return parts.join('');
}

/* ---------------- Blattgemüse ---------------- */
function rosette(kind, L, rand) {
  const x = 60;
  const base = GROUND - 2;
  const n = Math.max(4, Math.round(5 + L.h * 10));
  const R = lerp(10, kind === 'cabbage' ? 34 : 30, clamp01(L.h * 1.2));
  const head = clamp01(L.head);
  const col = kind === 'cabbage' ? ['#4f8f6a', '#7fb88f'] : ['#6fb43f', '#a5d66b'];
  let out = '';
  for (let i = 0; i < n; i++) {
    const a = lerp(-78, 78, n === 1 ? 0.5 : i / (n - 1)) * lerp(1, 0.55, head);
    const len = R * (0.85 + rand() * 0.3) * (1 - Math.abs(a) / 260);
    const rot = a;
    const cx = x + Math.sin(a * Math.PI / 180) * len * 0.5;
    const cy = base - Math.cos(a * Math.PI / 180) * len * 0.5;
    out += ellipse(cx, cy, len * (kind === 'cabbage' ? 0.42 : 0.3), len * 0.5, i % 2 ? col[0] : col[1], rot);
  }
  if (head > 0) {
    const r = lerp(6, kind === 'cabbage' ? 22 : 18, head);
    const hy = base - r * 0.8;
    out += circle(x, hy, r, kind === 'cabbage' ? '#8fc79b' : '#b8dc7a');
    out += `<path d="M${f1(x - r * 0.7)} ${f1(hy - r * 0.3)} Q${f1(x)} ${f1(hy - r * 1.1)} ${f1(x + r * 0.7)} ${f1(hy - r * 0.3)}" stroke="${kind === 'cabbage' ? '#5e9e72' : '#8bbd4e'}" stroke-width="1" fill="none"/>`;
    out += `<path d="M${f1(x)} ${f1(hy - r)} Q${f1(x + r * 0.5)} ${f1(hy)} ${f1(x)} ${f1(hy + r * 0.9)}" stroke="${kind === 'cabbage' ? '#5e9e72' : '#8bbd4e'}" stroke-width="1" fill="none"/>`;
    for (const s of [-1, 1]) out += ellipse(x + s * r * 0.95, base - r * 0.5, r * 0.35, r * 0.85, col[0], s * 12);
  }
  return out;
}

function carrotPlant(L, rand) {
  const x = 60;
  const rootT = L.phaseId === 'root' ? lerp(0.15, 0.8, L.t) : L.phaseId === 'harvest' ? 1 : 0.08 + L.h * 0.15;
  const H = lerp(8, 56, L.h);
  let out = '';
  const stems = Math.max(2, Math.round(2 + L.h * 6));
  for (let i = 0; i < stems; i++) {
    const a = lerp(-30, 30, stems === 1 ? 0.5 : i / (stems - 1)) + (rand() - 0.5) * 6;
    const len = H * (0.75 + rand() * 0.35);
    const tx = x + Math.sin(a * Math.PI / 180) * len, ty = GROUND - Math.cos(a * Math.PI / 180) * len;
    out += line(x, GROUND, tx, ty, G.stem, 0.9);
    for (let k = 1; k <= 4; k++) {
      const px = lerp(x, tx, k / 4.4), py = lerp(GROUND, ty, k / 4.4);
      out += ellipse(px - 3, py, 1.2, 3 * (1.1 - k * 0.12), G.light, 40) + ellipse(px + 3, py, 1.2, 3 * (1.1 - k * 0.12), G.mid, -40);
    }
    out += ellipse(tx, ty - 2, 1.6, 3.5, G.pale, a);
  }
  const rl = lerp(4, 24, clamp01(rootT));
  const rw = lerp(1.2, 5.5, clamp01(rootT));
  const root = `<path d="M${f1(x - rw)} ${GROUND} Q${f1(x - rw * 0.9)} ${f1(GROUND + rl * 0.6)} ${x} ${f1(GROUND + rl)} Q${f1(x + rw * 0.9)} ${f1(GROUND + rl * 0.6)} ${f1(x + rw)} ${GROUND}Z" fill="#f08a24"/>`;
  return root + out;
}

function potatoPlant(L, rand) {
  const x = 60;
  let out = '';
  const tubers = L.phaseId === 'flower' ? lerp(0.15, 0.6, L.t) : ['ripen', 'harvest'].includes(L.phaseId) ? 1 : L.phaseId === 'veg' ? 0.1 : 0;
  if (L.phaseId === 'sprout') {
    out += ellipse(x, GROUND + 8, 9, 6, '#d8b878') + circle(x - 3, GROUND + 6, 1, '#8a6340') + circle(x + 3, GROUND + 9, 1, '#8a6340');
    out += line(x - 2, GROUND + 3, x - 4, GROUND - 3, '#9ccc65', 1.6) + line(x + 3, GROUND + 3, x + 5, GROUND - 2, '#9ccc65', 1.6);
    return out;
  }
  for (let i = 0; i < Math.round(tubers * 5); i++) {
    const tx = x - 20 + i * 10 + (rand() - 0.5) * 4;
    out += ellipse(tx, GROUND + 9 + (i % 2) * 7, 4 + tubers * 3.5, 3 + tubers * 2.4, '#d8b878', (rand() - 0.5) * 40);
    out += circle(tx - 1, GROUND + 8 + (i % 2) * 7, 0.6, '#a57e4a');
  }
  const cfg = { leaf: 'compound' };
  const H = lerp(8, 70, L.h);
  const yellow = L.phaseId === 'ripen' ? clamp01(L.t) : L.phaseId === 'harvest' ? 1 : 0;
  const leafCol = mix(G.mid, '#b9a84a', yellow);
  for (let s = -1; s <= 1; s++) {
    const sx = x + s * 6, h = H * (s === 0 ? 1 : 0.78);
    out += line(sx, GROUND, sx + s * 5, GROUND - h, mix(G.stem, '#8b7d3a', yellow), 1.6);
    for (let i = 1; i <= Math.max(1, Math.round(L.pairs / 1.5)); i++) {
      const y = GROUND - h * (i / (L.pairs / 1.5 + 1));
      const px = sx + s * 5 * (i / (L.pairs / 1.5 + 1));
      const len = lerp(7, 20, clamp01(L.h * 1.2));
      out += leafShape(cfg.leaf, px, y, -55, len, leafCol) + leafShape(cfg.leaf, px, y, 55, len, leafCol);
    }
    if (L.phaseId === 'flower' && s !== 0) for (let k = 0; k < 4; k++) out += circle(sx + s * 5 + (k - 1.5) * 2.4, GROUND - h - 2 - (k % 2) * 2, 1.9, k % 2 ? '#ffffff' : '#c9a0dc');
  }
  return out;
}

function strawberryPlant(L, rand) {
  const x = 60;
  let out = '';
  const leaves = Math.max(3, Math.round(3 + L.pairs));
  const size = lerp(12, 24, clamp01(L.h * 1.3));
  if (L.runner > 0) {
    for (const s of [-1, 1]) {
      const rx = x + s * lerp(10, 46, L.runner);
      out += `<path d="M${x} ${GROUND - 3} Q${f1(x + s * 24)} ${GROUND - 14} ${f1(rx)} ${GROUND - 2}" stroke="#a7c97a" stroke-width="1" fill="none"/>`;
      if (L.runner > 0.5) out += ellipse(rx, GROUND - 5, 3.5, 2, G.light, s * 20) + ellipse(rx + s * 3, GROUND - 6, 3, 1.8, G.mid, s * 40);
    }
  }
  for (let i = 0; i < leaves; i++) {
    const a = lerp(-70, 70, leaves === 1 ? 0.5 : i / (leaves - 1));
    const len = size * (0.8 + rand() * 0.3);
    const bx = x + Math.sin(a * Math.PI / 180) * 3, by = GROUND - 2;
    out += line(bx, by, bx + Math.sin(a * Math.PI / 180) * len * 0.7, by - Math.cos(a * Math.PI / 180) * len * 0.7, G.stem, 0.9);
    const lx = bx + Math.sin(a * Math.PI / 180) * len * 0.75, ly = by - Math.cos(a * Math.PI / 180) * len * 0.75;
    out += ellipse(lx - 3.2, ly, 3, 4.6, G.mid, a - 25) + ellipse(lx + 3.2, ly, 3, 4.6, G.light, a + 25) + ellipse(lx, ly - 3.6, 3, 4.8, G.mid, a);
  }
  if (L.bloom > 0) for (let k = 0; k < 3; k++) {
    const fx = x - 14 + k * 14, fy = GROUND - size * (0.9 + k * 0.1);
    for (let p = 0; p < 5; p++) out += circle(fx + Math.cos(p * 1.256) * 2.2, fy + Math.sin(p * 1.256) * 2.2, 1.7, '#ffffff', 'stroke="#e6e6e6" stroke-width=".3"');
    out += circle(fx, fy, 1.3, '#f9a825');
  }
  if (L.fruit > 0) for (let k = 0; k < 4; k++) {
    const bx = x - 18 + k * 12, by = GROUND - 8 - (k % 2) * 4;
    const col = mix('#9ccc65', '#e53935', clamp01(L.fruit * 1.3 - k * 0.1));
    out += `<path d="M${f1(bx)} ${f1(by + 8)} C${f1(bx - 5)} ${f1(by + 3)} ${f1(bx - 4)} ${f1(by - 2)} ${f1(bx)} ${f1(by - 2)} C${f1(bx + 4)} ${f1(by - 2)} ${f1(bx + 5)} ${f1(by + 3)} ${f1(bx)} ${f1(by + 8)}Z" fill="${col}"/>${circle(bx - 1.5, by + 2, 0.5, '#fff59d')}${circle(bx + 1.5, by + 4, 0.5, '#fff59d')}${ellipse(bx, by - 2, 2.6, 1, '#3f8f3a')}`;
  }
  return out;
}

function cressPlant(L, rand) {
  const n = Math.round(lerp(8, 26, clamp01(L.h * 1.2)));
  const H = lerp(6, 48, L.h);
  let out = '';
  for (let i = 0; i < n; i++) {
    const x = 28 + (i / (n - 1)) * 64 + (rand() - 0.5) * 3;
    const h = H * (0.7 + rand() * 0.4);
    const lean = (rand() - 0.5) * 5;
    out += line(x, GROUND, x + lean, GROUND - h, '#d9efc2', 1.1);
    out += ellipse(x + lean - 2.2, GROUND - h, 2.4, 1.6, G.light, -15) + ellipse(x + lean + 2.2, GROUND - h, 2.4, 1.6, G.mid, 15);
  }
  return out;
}

/* ---------------- Zusammenbau ---------------- */
const CUTAWAY = new Set(['carrot', 'potato']);

/**
 * @param {{ typeId: string, phaseId?: string, t?: number, seed?: string, planned?: boolean, finished?: boolean }} o
 * @returns {string} SVG-Markup
 */
export function plantSvg({ typeId, phaseId = 'veg', t = 0.5, seed = typeId, planned = false, finished = false, cls = 'h-full w-full', label = '' }) {
  const rand = rng(`${seed}|${typeId}`);
  const cut = CUTAWAY.has(typeId);
  let body;
  if (planned) {
    body = ellipse(60, GROUND + (cut ? 6 : 2), 5, 3, '#9b6b3a') + ellipse(59, GROUND + (cut ? 5 : 1), 1.6, 0.9, '#c79a62');
  } else if (typeId === 'cannabis' && finished) {
    body = jar(rand);
  } else if (typeId === 'cannabis' && phaseId === 'dry') {
    body = hangingBuds(rand);
  } else {
    const L = lookOf(phaseId, finished ? 1 : clamp01(t));
    if (typeId === 'cannabis') body = cannabisPlant(L, rand);
    else if (FRUITERS[typeId]) body = fruitingPlant(FRUITERS[typeId], L, rand);
    else if (typeId === 'lettuce' || typeId === 'cabbage') body = rosette(typeId, L, rand);
    else if (typeId === 'carrot') body = carrotPlant(L, rand);
    else if (typeId === 'potato') body = potatoPlant(L, rand);
    else if (typeId === 'strawberry') body = strawberryPlant(L, rand);
    else if (typeId === 'cress') body = cressPlant(L, rand);
    else body = cannabisPlant(L, rand);
  }
  const hideGround = typeId === 'cannabis' && (finished || phaseId === 'dry') && !planned;
  return `<svg viewBox="${VIEW}" class="${cls}" role="img" aria-label="${label}" preserveAspectRatio="xMidYMax meet" xmlns="http://www.w3.org/2000/svg">${hideGround ? '' : ground(rng(`${seed}|g`), cut)}${body}</svg>`;
}
