/**
 * vsensor.js – Virtuelle Sensoren: Messwerte aus einem Kamerabild lesen.
 *
 * Reine Logik (Konfiguration, Zeitsteuerung, Plausibilität, Speicherregeln) plus der
 * Bildausschnitt (Canvas). Das Laden des Kamerabilds, der Zustand und die Oberfläche
 * liegen in app.js; die Ziffernerkennung in ocr.js.
 *
 * config = {
 *   cameraId, metric, roi: { x, y, w, h, angle, skew },   Bereich relativ zum Bild (0–1), Drehung/Neigung in Grad
 *   digits, decimals, polarity, method,                   Ziffernanzahl, Nachkommastellen (Komma wird nicht gelesen)
 *   intervalMin, when, winStart, winEnd, times[],         wann auslesen
 *   saveMode, saveEveryMin, confirm, min, max, maxJump,   wann/was speichern
 *   enabled
 * }
 */
import { validTime, windowState } from './automation.js';
import { grayFromRGBA, averageGray, unsharp, glyphTemplate } from './ocr.js';

export const VSENSOR_METRICS = {
  temperature: { label: 'Temperatur', unit: '°C', digits: 3, decimals: 1, min: -10, max: 60, maxJump: 5 },
  humidity: { label: 'Luftfeuchte', unit: '%', digits: 2, decimals: 0, min: 5, max: 99, maxJump: 15 },
  co2: { label: 'CO₂', unit: 'ppm', digits: 4, decimals: 0, min: 300, max: 5000, maxJump: 800 },
};

export const FONT_OPTIONS = {
  seven: { label: 'Siebensegment (LCD/LED)', segment: true },
  sans: { label: 'Normal – Sans-Serif (Arial)', family: 'Arial, Helvetica, sans-serif', weight: 'normal' },
  sansBold: { label: 'Fett – Sans-Serif (Arial)', family: 'Arial, Helvetica, sans-serif', weight: 'bold' },
  segoe: { label: 'Normal – Segoe UI', family: '"Segoe UI", Tahoma, sans-serif', weight: 'normal' },
  serif: { label: 'Serifen (Times)', family: '"Times New Roman", Times, serif', weight: 'normal' },
  mono: { label: 'Festbreite (Consolas / Courier)', family: 'Consolas, "Courier New", monospace', weight: 'normal' },
  monoBold: { label: 'Festbreite fett', family: 'Consolas, "Courier New", monospace', weight: 'bold' },
};

const templateCache = new Map();

/** Schablonen der Ziffern 0–9 in der gewählten Schriftart (über Canvas gerendert, gecacht). */
export function buildFontTemplates(fontKey) {
  const font = FONT_OPTIONS[fontKey];
  if (!font || font.segment) return null;
  if (templateCache.has(fontKey)) return templateCache.get(fontKey);
  const W = 120, H = 170;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const templates = [];
  for (const ch of '0123456789') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#000';
    ctx.font = `${font.weight} 120px ${font.family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(ch, W / 2, 130);
    const data = ctx.getImageData(0, 0, W, H).data;
    const bin = new Uint8Array(W * H);
    for (let i = 0; i < bin.length; i++) bin[i] = data[i * 4] < 128 ? 1 : 0;
    const t = glyphTemplate(bin, W, H);
    if (t) templates.push({ ch, ...t });
  }
  if (templates.length === 10) templateCache.set(fontKey, templates);
  return templates.length === 10 ? templates : null;
}

export const WHEN_OPTIONS = {
  always: 'immer (im Intervall)',
  lightOn: 'nur wenn das Licht an ist',
  lightOff: 'nur wenn das Licht aus ist (Nachtmodus)',
  window: 'nur in einem Zeitfenster',
  times: 'zu festen Uhrzeiten',
};

export const SAVE_MODES = {
  always: 'jeden gültigen Wert speichern',
  changed: 'nur speichern, wenn sich der Wert ändert',
};

const num = (v, fallback, lo, hi) => {
  if (v == null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

/** Bereinigt eine gespeicherte Konfiguration. */
export function normalizeVConfig(raw = {}) {
  const metric = VSENSOR_METRICS[raw.metric] ? raw.metric : 'temperature';
  const m = VSENSOR_METRICS[metric];
  const roi = raw.roi && typeof raw.roi === 'object' ? raw.roi : null;
  const digits = Math.round(num(raw.digits, m.digits, 1, 6));
  const times = (Array.isArray(raw.times) ? raw.times : []).filter(validTime).slice(0, 12);
  return {
    cameraId: raw.cameraId ? String(raw.cameraId) : '',
    metric,
    roi: roi ? {
      x: num(roi.x, 0, 0, 1), y: num(roi.y, 0, 0, 1),
      w: num(roi.w, 0.1, 0.01, 1), h: num(roi.h, 0.1, 0.01, 1),
      angle: num(roi.angle, 0, -90, 90), skew: num(roi.skew, 0, -45, 45),
    } : null,
    digits,
    decimals: Math.round(num(raw.decimals, m.decimals, 0, digits - 1)),
    font: FONT_OPTIONS[raw.font] ? raw.font : 'seven',
    polarity: ['dark', 'light', 'auto'].includes(raw.polarity) ? raw.polarity : 'auto',
    method: raw.method === 'adaptive' ? 'adaptive' : 'otsu',
    intervalMin: Math.round(num(raw.intervalMin, 10, 1, 1440)),
    when: WHEN_OPTIONS[raw.when] ? raw.when : 'always',
    winStart: validTime(raw.winStart) ? raw.winStart : '08:00',
    winEnd: validTime(raw.winEnd) ? raw.winEnd : '20:00',
    times,
    saveMode: SAVE_MODES[raw.saveMode] ? raw.saveMode : 'always',
    saveEveryMin: Math.round(num(raw.saveEveryMin, 0, 0, 1440)),
    confirm: raw.confirm !== false,
    min: num(raw.min, m.min, -1000, 100000),
    max: num(raw.max, m.max, -1000, 100000),
    maxJump: num(raw.maxJump, m.maxJump, 0, 100000),
    enabled: raw.enabled !== false,
  };
}

const minutesOf = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const TIME_SLOT_GRACE = 30 * 60_000; // feste Uhrzeit: bis 30 min danach noch nachholen

/** Beschreibung für die Gerätekarte. */
export function describeSchedule(cfg) {
  const every = `alle ${cfg.intervalMin} min`;
  if (cfg.when === 'lightOn') return `${every}, nur bei Licht an`;
  if (cfg.when === 'lightOff') return `${every}, nur bei Licht aus`;
  if (cfg.when === 'window') return `${every}, ${cfg.winStart}–${cfg.winEnd} Uhr`;
  if (cfg.when === 'times') return cfg.times.length ? `um ${cfg.times.join(', ')} Uhr` : 'keine Uhrzeit gewählt';
  return every;
}

/**
 * Ist jetzt ein Auslesen fällig?
 * @param {object} ctx { now: Date, lastRun: ms|null, retryAt?: ms|null, lightOn: boolean|null }
 * @returns {{ due: boolean, reason: string }}
 */
export function dueState(cfg, ctx) {
  const nowMs = ctx.now.getTime();
  if (!cfg.enabled) return { due: false, reason: 'pausiert' };
  if (!cfg.cameraId || !cfg.roi) return { due: false, reason: 'nicht fertig eingerichtet' };

  // Bestätigungs-Wiederholung: gleich noch einmal lesen, unabhängig vom Intervall
  if (ctx.retryAt && nowMs >= ctx.retryAt) return { due: true, reason: 'Wiederholung zur Bestätigung' };

  if (cfg.when === 'times') {
    if (!cfg.times.length) return { due: false, reason: 'keine Uhrzeit gewählt' };
    const midnight = new Date(ctx.now).setHours(0, 0, 0, 0);
    for (const t of cfg.times) {
      const slot = midnight + minutesOf(t) * 60_000;
      if (nowMs >= slot && nowMs < slot + TIME_SLOT_GRACE && (ctx.lastRun ?? 0) < slot) return { due: true, reason: `Uhrzeit ${t}` };
    }
    return { due: false, reason: 'wartet auf die nächste Uhrzeit' };
  }

  if (ctx.lastRun && nowMs - ctx.lastRun < cfg.intervalMin * 60_000) return { due: false, reason: 'Intervall läuft' };

  if (cfg.when === 'lightOn' || cfg.when === 'lightOff') {
    if (ctx.lightOn == null) return { due: false, reason: 'Lichtzustand unbekannt (Lampe am Ort oder Licht-Steckdose fehlt)' };
    const want = cfg.when === 'lightOn';
    if (ctx.lightOn !== want) return { due: false, reason: want ? 'Licht ist aus – wartet' : 'Licht ist an – wartet' };
  }
  if (cfg.when === 'window') {
    const dur = (minutesOf(cfg.winEnd) - minutesOf(cfg.winStart) + 1440) % 1440 || 1440;
    if (!windowState(cfg.winStart, dur, ctx.now).on) return { due: false, reason: `außerhalb ${cfg.winStart}–${cfg.winEnd}` };
  }
  return { due: true, reason: 'fällig' };
}

const PENDING_MAX_AGE = 30 * 60_000;
const JUMP_MAX_AGE = 6 * 3600_000;

/**
 * Soll ein erkannter Wert gespeichert werden?
 * @param {object} ctx { now: ms, last: { value, ts }|null  (zuletzt gespeichert), pending: { value, ts }|null, lastStoredTs: ms|null }
 * @returns {{ action: 'store'|'wait'|'reject'|'skip', reason: string }}
 *   store = speichern · wait = erst bestätigen lassen (pending merken) · reject = unplausibel · skip = gültig, aber nicht speichern
 */
export function judgeReading(cfg, value, ctx) {
  const m = VSENSOR_METRICS[cfg.metric];
  const fmt = (v) => `${v.toLocaleString('de-DE')} ${m.unit}`.trim();
  if (!Number.isFinite(value)) return { action: 'reject', reason: 'kein Zahlenwert' };
  if (value < cfg.min || value > cfg.max) return { action: 'reject', reason: `${fmt(value)} außerhalb ${cfg.min}–${cfg.max} ${m.unit}` };

  const last = ctx.last && ctx.now - ctx.last.ts <= JUMP_MAX_AGE ? ctx.last : null;
  const jump = Boolean(last && cfg.maxJump > 0 && Math.abs(value - last.value) > cfg.maxJump);
  if (cfg.confirm || jump) {
    const step = 10 ** -cfg.decimals;
    const p = ctx.pending;
    const confirmed = p && ctx.now - p.ts <= PENDING_MAX_AGE && Math.abs(p.value - value) <= step * 1.01;
    if (!confirmed) {
      return { action: 'wait', reason: jump ? `Sprung ${fmt(last.value)} → ${fmt(value)} – wartet auf Bestätigung` : `${fmt(value)} – wartet auf Bestätigung` };
    }
  }
  if (cfg.saveMode === 'changed' && ctx.last && ctx.last.value === value) return { action: 'skip', reason: `${fmt(value)} unverändert` };
  if (cfg.saveEveryMin > 0 && ctx.lastStoredTs && ctx.now - ctx.lastStoredTs < cfg.saveEveryMin * 60_000) {
    return { action: 'skip', reason: `${fmt(value)} – Mindestabstand ${cfg.saveEveryMin} min zum letzten Speichern` };
  }
  return { action: 'store', reason: fmt(value) };
}

export const VISION_DEFAULTS = { frames: 3, frameGapMs: 300, sharpen: 0.6, targetH: 160 };

/** Einstellungen der Bildanalyse (Einstellungs-Seite), auf gültige Werte begrenzt. */
export function normalizeVision(raw = {}) {
  return {
    frames: Math.round(num(raw.frames, VISION_DEFAULTS.frames, 1, 10)),
    frameGapMs: Math.round(num(raw.frameGapMs, VISION_DEFAULTS.frameGapMs, 0, 3000)),
    sharpen: Math.round(num(raw.sharpen, VISION_DEFAULTS.sharpen, 0, 2) * 10) / 10,
    targetH: Math.round(num(raw.targetH, VISION_DEFAULTS.targetH, 60, 480)),
  };
}

/** Schneidet den Bereich aus einem Bild: gedreht, entzerrt (Neigung) und auf feste Höhe skaliert. */
function extractOne(source, roi, targetH) {
  const W = source.naturalWidth || source.width;
  const H = source.naturalHeight || source.height;
  const s = targetH / (roi.h * H);
  const ow = Math.max(8, Math.round(roi.w * W * s));
  const oh = Math.round(targetH);
  const canvas = document.createElement('canvas');
  canvas.width = ow;
  canvas.height = oh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, ow, oh);
  ctx.translate(ow / 2, oh / 2);
  ctx.transform(1, 0, Math.tan((roi.skew * Math.PI) / 180), 1, 0, 0); // kursive Ziffern aufrichten
  ctx.rotate((-roi.angle * Math.PI) / 180);
  ctx.scale(s, s);
  ctx.translate(-(roi.x + roi.w / 2) * W, -(roi.y + roi.h / 2) * H);
  ctx.drawImage(source, 0, 0);
  const data = ctx.getImageData(0, 0, ow, oh);
  return { width: ow, height: oh, gray: grayFromRGBA(data.data, ow, oh) };
}

/**
 * Schneidet den markierten Bereich aus einem oder mehreren Bildern (Mittelung gegen Rauschen), schärft ihn
 * und liefert ihn als Graustufen plus Vorschau-Canvas.
 * @param {CanvasImageSource | CanvasImageSource[]} sources
 * @param {{ targetH?: number, sharpen?: number }} [opts]
 * @throws bei „tainted canvas“ (Kamera ohne CORS im Browser)
 */
export function extractRoi(sources, roi, { targetH = VISION_DEFAULTS.targetH, sharpen = 0 } = {}) {
  const list = Array.isArray(sources) ? sources : [sources];
  const parts = list.map((src) => extractOne(src, roi, targetH));
  const { width, height } = parts[0];
  const gray = unsharp(averageGray(parts.map((p) => p.gray)), width, height, sharpen);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const img = canvas.getContext('2d').createImageData(width, height);
  gray.forEach((v, i) => img.data.set([v, v, v, 255], i * 4));
  canvas.getContext('2d').putImageData(img, 0, 0);
  return { canvas, width, height, gray, frames: list.length };
}
