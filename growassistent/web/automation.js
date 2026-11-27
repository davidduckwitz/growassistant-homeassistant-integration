/**
 * automation.js – Reine Logik der Automatisierungen (kein DOM, kein Speicher).
 *
 * Eine Regel beschreibt, in welchem Zustand eine Steckdose sein SOLL.
 * `evaluate()` liefert diesen Soll-Zustand; app.js vergleicht ihn mit dem
 * Ist-Zustand und schaltet bei Abweichung. Zustandsbasiert statt
 * ereignisbasiert: verpasste Zeitpunkte (App war zu) werden beim nächsten
 * Durchlauf nachgeholt.
 *
 * Regel = { id, name, enabled, type, locationId?, ...typspezifisch }
 *   schedule     deviceId, start 'HH:MM', end 'HH:MM', days[] (0 = So … 6 = Sa, leer = täglich)
 *   strain-light deviceId, locationId, start 'HH:MM', syncLamp  – Lichtdauer aus den Pflanzenphasen am Ort
 *   threshold    sourceId, metric, op '>'|'<', value, hysteresis, targetId, act 'on'|'off', revert,
 *                winStart?/winEnd? (Regel nur in diesem Zeitfenster aktiv)
 */
import { vpdOf, CLIMATE_MAX_AGE } from './advisor.js';

export const AUTOMATION_TYPES = {
  schedule: { label: 'Zeitplan', icon: 'clock', hint: 'Steckdose zu festen Uhrzeiten ein- und ausschalten.' },
  'strain-light': { label: 'Licht nach Empfehlung', icon: 'sun', hint: 'Lichtdauer folgt der Phase der Pflanzen am Ort (z. B. 18/6 → 12/12).' },
  threshold: { label: 'Wenn … dann …', icon: 'git-branch', hint: 'Steckdose schalten, wenn ein Messwert eine Grenze über- oder unterschreitet.' },
};

export const THRESHOLD_METRICS = {
  temperature: { label: 'Temperatur', unit: '°C', step: 0.5 },
  humidity: { label: 'Luftfeuchte', unit: '%', step: 1 },
  vpd: { label: 'VPD', unit: 'kPa', step: 0.1 },
  co2: { label: 'CO₂', unit: 'ppm', step: 50 },
};

export const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const validTime = (t) => HHMM.test(t ?? '');
const minutesOf = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/**
 * Liegt `date` im Fenster [start, start + minutes)? Das Fenster darf über Mitternacht reichen.
 * Liefert zusätzlich den Wochentag, an dem das Fenster begann (für die Tagesauswahl).
 */
export function windowState(startHHMM, durationMin, date) {
  if (durationMin >= 1440) return { on: true, startDay: date.getDay() };
  if (durationMin <= 0) return { on: false, startDay: date.getDay() };
  const now = date.getHours() * 60 + date.getMinutes();
  const since = (now - minutesOf(startHHMM) + 1440) % 1440;
  const on = since < durationMin;
  // Begann das Fenster gestern (Mitternachts-Übertritt), zählt der Vortag
  const startedYesterday = on && now < minutesOf(startHHMM);
  return { on, startDay: (date.getDay() + (startedYesterday ? 6 : 0)) % 7 };
}

const durationBetween = (start, end) => {
  const d = (minutesOf(end) - minutesOf(start) + 1440) % 1440;
  return d === 0 ? 1440 : d; // gleiche Zeiten = ganztägig
};

const fmtHours = (h) => `${(Math.round(h * 10) / 10).toLocaleString('de-DE')} h`;
const addTime = (hhmm, minutes) => {
  const total = (minutesOf(hhmm) + Math.round(minutes)) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** Messwert einer Regelquelle (inkl. berechnetem VPD). */
function readMetric(ctx, deviceId, metric) {
  if (metric === 'vpd') {
    const t = ctx.reading(deviceId, 'temperature');
    const h = ctx.reading(deviceId, 'humidity');
    if (!t || !h) return null;
    return { value: vpdOf(t.value, h.value), ts: Math.min(t.ts, h.ts) };
  }
  return ctx.reading(deviceId, metric);
}

/**
 * Soll-Zustand einer Regel.
 * @param {object} rule
 * @param {{ now: Date, reading: (deviceId, metric) => {value, ts}|null,
 *           lightHours: (locationId) => ({ hours: number, plants: string[], conflict?: boolean })|null }} ctx
 * @param {{ cond?: boolean }} [runtime]  Zustand zwischen zwei Durchläufen (Hysterese)
 * @returns {{ on: boolean|null, reason: string, cond?: boolean, hours?: number }}  on = null → nichts tun
 */
export function evaluate(rule, ctx, runtime = {}) {
  const now = ctx.now;
  const nowMs = now.getTime();

  if (rule.type === 'schedule') {
    if (!validTime(rule.start) || !validTime(rule.end)) return { on: null, reason: 'Zeiten unvollständig' };
    const win = windowState(rule.start, durationBetween(rule.start, rule.end), now);
    const days = rule.days ?? [];
    const dayOk = !days.length || days.includes(win.startDay);
    const on = win.on && dayOk;
    return { on, reason: on ? `Zeitfenster ${rule.start}–${rule.end} läuft` : `außerhalb ${rule.start}–${rule.end}${win.on && !dayOk ? ' (anderer Wochentag)' : ''}` };
  }

  if (rule.type === 'strain-light') {
    if (!validTime(rule.start)) return { on: null, reason: 'Einschaltzeit fehlt' };
    const rec = rule.locationId ? ctx.lightHours(rule.locationId) : null;
    if (!rec) return { on: null, reason: 'keine aktive Pflanze am Ort – keine Empfehlung' };
    // Wachstum (18/6) und Blüte (12/12) am selben Ort: die kürzeste Dauer würde die Wachstumspflanzen in die Blüte zwingen
    if (rec.conflict) return { on: null, reason: `Phasenkonflikt (${rec.plants.join(', ')}) – keine automatische Umschaltung; Pflanzen auf getrennte Orte verteilen` };
    const win = windowState(rule.start, rec.hours * 60, now);
    return {
      on: win.on,
      hours: rec.hours,
      reason: `Empfehlung ${rec.hours}/${24 - rec.hours} h (${rec.plants.join(', ')})${rec.conflict ? ' – Phasenkonflikt, kürzeste Dauer gewählt' : ''}; ${rec.hours > 0 && rec.hours < 24 ? `an ${rule.start}–${addTime(rule.start, rec.hours * 60)}` : rec.hours >= 24 ? 'dauerhaft an' : 'aus'}`,
    };
  }

  if (rule.type === 'threshold') {
    const metric = THRESHOLD_METRICS[rule.metric];
    if (!metric || !Number.isFinite(rule.value)) return { on: null, reason: 'Regel unvollständig' };
    if (validTime(rule.winStart) && validTime(rule.winEnd)) {
      const win = windowState(rule.winStart, durationBetween(rule.winStart, rule.winEnd), now);
      if (!win.on) return { on: null, reason: `inaktiv (nur ${rule.winStart}–${rule.winEnd})`, cond: runtime.cond };
    }
    const r = readMetric(ctx, rule.sourceId, rule.metric);
    // Sicherheitsnetz: fällt der Sensor aus, schaltet die Regel in den gewählten Zustand (failsafe 'on' | 'off')
    const failsafe = rule.failsafe === 'on' || rule.failsafe === 'off' ? rule.failsafe : null;
    if (!r) return failsafe ? { on: failsafe === 'on', reason: `kein Messwert – Sicherheitszustand ${failsafe === 'on' ? 'ein' : 'aus'}`, cond: runtime.cond } : { on: null, reason: 'kein Messwert vorhanden', cond: runtime.cond };
    if (nowMs - r.ts > CLIMATE_MAX_AGE) return failsafe ? { on: failsafe === 'on', reason: `Messwert veraltet – Sicherheitszustand ${failsafe === 'on' ? 'ein' : 'aus'}`, cond: runtime.cond } : { on: null, reason: 'Messwert veraltet – keine Aktion', cond: runtime.cond };

    const hyst = Math.max(0, Number(rule.hysteresis) || 0);
    const v = r.value;
    const above = rule.op === '>';
    // Auslösen an der Grenze, Zurückfallen erst nach der Hysterese
    const tripped = above ? v > rule.value : v < rule.value;
    const released = above ? v < rule.value - hyst : v > rule.value + hyst;
    const cond = tripped ? true : released ? false : Boolean(runtime.cond);
    const shown = `${v.toLocaleString('de-DE', { maximumFractionDigits: 2 })} ${metric.unit}`;
    const trigger = `${metric.label} ${shown} ${above ? '>' : '<'} ${rule.value.toLocaleString('de-DE')}`;
    if (cond) {
      const holding = !tripped ? ` (hält bis ${(above ? rule.value - hyst : rule.value + hyst).toLocaleString('de-DE')} ${metric.unit}, Hysterese)` : '';
      return { on: rule.act === 'on', reason: tripped ? `${trigger} → ${rule.act === 'on' ? 'ein' : 'aus'}` : `${metric.label} ${shown}${holding} → ${rule.act === 'on' ? 'ein' : 'aus'}`, cond };
    }
    if (rule.revert) return { on: rule.act !== 'on', reason: `${metric.label} ${shown} im Zielbereich → ${rule.act === 'on' ? 'aus' : 'ein'}`, cond };
    return { on: null, reason: `${metric.label} ${shown} im Zielbereich`, cond };
  }

  return { on: null, reason: 'unbekannter Regeltyp' };
}

/** Kurzbeschreibung für Karten: Gerätenamen löst `nameOf(deviceId)` auf. */
export function describeRule(rule, nameOf, locationName = () => '') {
  const target = (id) => `„${nameOf(id) ?? '?'}“`;
  if (rule.type === 'schedule') {
    const days = rule.days?.length && rule.days.length < 7 ? ` · ${[...rule.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAYS[d]).join(' ')}` : ' · täglich';
    return `${target(rule.deviceId)} an ${rule.start} Uhr, aus ${rule.end} Uhr${days}`;
  }
  if (rule.type === 'strain-light') {
    return `${target(rule.deviceId)} folgt der Lichtempfehlung der Pflanzen${locationName(rule.locationId) ? ` in ${locationName(rule.locationId)}` : ''} · Start ${rule.start} Uhr${rule.syncLamp ? ' · Lampen-Zeitplan des Orts wird mitgeführt' : ''}`;
  }
  if (rule.type === 'threshold') {
    const m = THRESHOLD_METRICS[rule.metric];
    const win = validTime(rule.winStart) && validTime(rule.winEnd) ? ` · nur ${rule.winStart}–${rule.winEnd}` : '';
    return `Wenn ${m?.label ?? rule.metric} von ${target(rule.sourceId)} ${rule.op === '>' ? 'über' : 'unter'} ${rule.value} ${m?.unit ?? ''} → ${target(rule.targetId)} ${rule.act === 'on' ? 'ein' : 'aus'}${rule.revert ? ' (sonst umgekehrt)' : ''}${win}`;
  }
  return '';
}

/** Bereinigt eine gespeicherte Regel (unbekannte Typen fallen heraus). */
export function normalizeAutomation(raw) {
  if (!raw || !raw.id || !AUTOMATION_TYPES[raw.type]) return null;
  const base = {
    id: String(raw.id),
    name: String(raw.name ?? AUTOMATION_TYPES[raw.type].label).slice(0, 60),
    enabled: raw.enabled !== false,
    type: raw.type,
    locationId: raw.locationId ? String(raw.locationId) : null,
  };
  const time = (t, fallback) => (validTime(t) ? t : fallback);
  if (raw.type === 'schedule') {
    const days = [...new Set((raw.days ?? []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];
    return { ...base, deviceId: String(raw.deviceId ?? ''), start: time(raw.start, '06:00'), end: time(raw.end, '22:00'), days };
  }
  if (raw.type === 'strain-light') {
    return { ...base, deviceId: String(raw.deviceId ?? ''), start: time(raw.start, '06:00'), syncLamp: raw.syncLamp !== false };
  }
  const value = Number(raw.value);
  const out = {
    ...base,
    sourceId: String(raw.sourceId ?? ''),
    metric: THRESHOLD_METRICS[raw.metric] ? raw.metric : 'temperature',
    op: raw.op === '<' ? '<' : '>',
    value: Number.isFinite(value) ? value : 28,
    hysteresis: Math.max(0, Number(raw.hysteresis) || 0),
    targetId: String(raw.targetId ?? ''),
    act: raw.act === 'off' ? 'off' : 'on',
    revert: raw.revert !== false,
    ...(raw.failsafe === 'on' || raw.failsafe === 'off' ? { failsafe: raw.failsafe } : {}),
  };
  if (validTime(raw.winStart) && validTime(raw.winEnd)) { out.winStart = raw.winStart; out.winEnd = raw.winEnd; }
  return out;
}

/** Zielgerät (Steckdose) einer Regel. */
export const targetOf = (rule) => (rule.type === 'threshold' ? rule.targetId : rule.deviceId);
