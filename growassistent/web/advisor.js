/**
 * advisor.js – Standort-Analyse: Ort → Licht + Pflanzendaten → Empfehlungen & Warnungen.
 *
 * Reine Logik ohne DOM. Ergebnis je Ort:
 *   { light: { hours, daylight, wm2, ppfd }, issues: Issue[] }
 *   Issue = { level: 'danger'|'warn'|'info'|'ok', text, plantId?, action?, key? }
 *   key = ignorierbare Warnungsart (z. B. 'low-light'); der Nutzer kann sie je Ort ausblenden
 *   action = { type: 'set-light', hours } | { type: 'set-flip', plantId } | { type: 'edit-location' }
 */

import { LIGHT_TARGETS, lightTargetFor, ppfdOfLamp } from './light.js';

export const LOCATION_KINDS = {
  indoor: { label: 'Indoor / Growbox', icon: 'warehouse', natural: false },
  windowsill: { label: 'Fensterbank', icon: 'app-window', natural: true, weakLight: true },
  greenhouse: { label: 'Gewächshaus', icon: 'house', natural: true, season: ['04-15', '10-31'] },
  outdoor: { label: 'Freiland / Balkon', icon: 'trees', natural: true, season: ['05-15', '09-30'] },
};

/** factor = grobe Umrechnung auf LED-äquivalente Watt (Lichtausbeute). */
export const LAMP_TYPES = {
  led: { label: 'LED', factor: 1 },
  hps: { label: 'NDL / HPS', factor: 0.7 },
  cfl: { label: 'ESL / Leuchtstoffröhre', factor: 0.35 },
};

/** Ignorierbare Warnungsarten (Issue.key) mit Anzeigenamen. */
export const ISSUE_KEYS = {
  'low-light': 'Schwaches Licht',
  'high-light': 'Zu starkes Licht',
  'climate-temp': 'Temperatur außerhalb des Ziels',
  'climate-rh': 'Luftfeuchte außerhalb des Ziels',
  vpd: 'VPD außerhalb des Ziels',
};

export const DEFAULT_LATITUDE = 51; // Mitte Deutschlands

const LEVEL_ORDER = { danger: 0, warn: 1, info: 2, ok: 3 };
export const sortIssues = (issues) => [...issues].sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);

const fmtH = (h) => `${(Math.round(h * 10) / 10).toLocaleString('de-DE')} h`;
const fmtMD = (md) => { const [m, d] = md.split('-'); return `${d}.${m}.`; };

/**
 * Astronomische Tageslänge in Stunden (CBM-Modell, Forsythe et al. 1995).
 * @param {string} iso  Datum 'YYYY-MM-DD'
 * @param {number} lat  Breitengrad in Grad
 */
export function dayLength(iso, lat = DEFAULT_LATITUDE) {
  const [y, m, d] = iso.split('-').map(Number);
  const doy = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86_400_000);
  const rad = Math.PI / 180;
  const theta = 0.2163108 + 2 * Math.atan(0.9671396 * Math.tan(0.0086 * (doy - 186)));
  const phi = Math.asin(0.39795 * Math.cos(theta));
  const v = (Math.sin(0.8333 * rad) + Math.sin(lat * rad) * Math.sin(phi)) / (Math.cos(lat * rad) * Math.cos(phi));
  return 24 - (24 / Math.PI) * Math.acos(Math.max(-1, Math.min(1, v)));
}

/** Effektive Lichtsituation eines Orts an einem Tag. */
export function locationLight(loc, iso) {
  const kind = LOCATION_KINDS[loc.kind] ?? LOCATION_KINDS.indoor;
  const daylight = kind.natural ? dayLength(iso, loc.latitude ?? DEFAULT_LATITUDE) : null;
  const lampHours = loc.lamp ? loc.lamp.hours : 0;
  // Natürliche Orte: Lampe verlängert ggf. den Tag; Indoor: nur die Lampe zählt
  const hours = kind.natural ? Math.max(daylight, lampHours) : lampHours;
  const factor = LAMP_TYPES[loc.lamp?.type]?.factor ?? 1;
  const wm2 = loc.lamp && loc.lamp.watts > 0 && loc.area > 0 ? (loc.lamp.watts * factor) / loc.area : null;
  // PPFD aus Leistung, Lampentyp (Lichtausbeute) und Fläche – dieselbe Rechnung wie im Lichtrechner
  const litArea = loc.usedArea > 0 ? loc.usedArea : loc.area; // genutzte Fläche unter den Pflanzen, sonst die ganze Fläche
  const ppfd = loc.lamp && loc.lamp.watts > 0 && litArea > 0 ? ppfdOfLamp({ watts: loc.lamp.watts, type: loc.lamp.type }, litArea) : null;
  return { hours, daylight, wm2, ppfd, kind };
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
/** Grobe mittlere PPFD (µmol/m²/s) tagsüber an einem Fenster je Monat; Nordfenster ca. 40 %, sonst Ost/West 70 %. */
const WINDOW_PPFD = [40, 70, 110, 170, 230, 260, 250, 210, 140, 90, 50, 35];
export const windowPpfd = (iso, orientation = 'south') => Math.round(WINDOW_PPFD[Number(iso.slice(5, 7)) - 1] * (orientation === 'north' ? 0.4 : orientation === 'east' || orientation === 'west' ? 0.7 : 1));

const inSeason = (iso, [from, to]) => { const md = iso.slice(5); return md >= from && md <= to; };

/** Messwerte gelten so lange als aktuell. */
export const CLIMATE_MAX_AGE = 3 * 3600_000;
export const SWITCH_MAX_AGE = 30 * 60_000;

/** Dampfdruckdefizit (VPD) in kPa aus Lufttemperatur (°C) und relativer Feuchte (%). */
export function vpdOf(temp, rh) {
  const svp = 0.6108 * Math.exp((17.27 * temp) / (temp + 237.3));
  return svp * (1 - rh / 100);
}

/** Ziel-VPD (kPa) für Cannabis je Phase. */
const VPD_TARGETS = { seedling: [0.4, 0.8], veg: [0.8, 1.2], 'flower-early': [1.0, 1.5], 'flower-late': [1.2, 1.6], flush: [1.2, 1.6] };
/** Allgemeine VPD-Bänder für alle übrigen Arten: Jungpflanzen feucht, Blattgemüse moderat, fruchtende Pflanzen etwas trockener. */
const VPD_GENERIC = { start: [0.4, 0.8], leafy: [0.6, 1.0], fruiting: [0.8, 1.3] };

/** Ziel-VPD [min, max] in kPa für Pflanzenart und Phase; null, wenn die Phase kein Licht/Klima braucht. */
export function vpdTargetFor(typeId, phaseId) {
  if (typeId === 'cannabis') return VPD_TARGETS[phaseId] ?? null;
  const target = lightTargetFor(typeId, phaseId);
  if (!target) return null;
  return VPD_GENERIC[target === 'seedling' ? 'start' : target === 'fruiting' ? 'fruiting' : 'leafy'];
}

/** Liest Temperatur- und Feuchteziele aus Texten wie „22–28 °C · 50–60 % RLF“. */
export function climateTargets(text = '') {
  const num = (s) => parseFloat(s.replace(',', '.'));
  const t = /(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)\s*°C/.exec(text);
  const rhRange = /(\d+)\s*[–-]\s*(\d+)\s*%/.exec(text);
  const rhSingle = !rhRange && /(\d+)\s*%\s*RLF/.exec(text);
  return {
    temp: t ? [num(t[1]), num(t[2])] : null,
    rh: rhRange ? [num(rhRange[1]), num(rhRange[2])] : rhSingle ? [num(rhSingle[1]) - 5, num(rhSingle[1]) + 5] : null,
  };
}

/** Ist laut Zeitplan der Lampe gerade Licht an? */
export function lampOnAt(lamp, date) {
  if (!lamp || !(lamp.hours > 0)) return false;
  if (lamp.hours >= 24) return true;
  const [h, m] = lamp.start.split(':').map(Number);
  const start = h * 60 + m;
  const now = date.getHours() * 60 + date.getMinutes();
  return (now - start + 1440) % 1440 < lamp.hours * 60;
}

const fmtNum = (v, d = 1) => v.toLocaleString('de-DE', { maximumFractionDigits: d });
const ageText = (ms) => (ms < 3600_000 ? `${Math.round(ms / 60_000)} min` : `${fmtNum(ms / 3600_000, 1)} h`);

/**
 * Analysiert einen Ort mit seinen Pflanzen.
 * @param {object}   loc       Ort
 * @param {object[]} plants    Pflanzen an diesem Ort
 * @param {Function} statusOf  (plant) => Status (siehe getStatus in app.js)
 * @param {string}   iso       Stichtag
 */
/**
 * @param {object} [ctx]  Gerätedaten des Orts:
 *   { climate: { temperature?, humidity? } (je { value, ts }), plugs: [{ name, role, on, ts }], now: ms,
 *     others?: [{ name, hours }] (Lichtdauer anderer Orte, für Umzugsvorschläge bei Lichtkonflikten) }
 */
export function analyzeLocation(loc, plants, statusOf, iso, ctx = {}) {
  const light = locationLight(loc, iso);
  const { kind, hours } = light;
  const issues = [];
  const add = (level, text, extra = {}) => issues.push({ level, text, ...extra });

  if (!kind.natural && !loc.lamp) {
    add('danger', 'Kein Licht hinterlegt – Indoor-Pflanzen brauchen eine Lampe.', { action: { type: 'edit-location' } });
  }
  if (loc.lamp && !(loc.area > 0)) {
    add('info', 'Fläche (m²) angeben, damit die Lichtstärke geprüft werden kann.', { action: { type: 'edit-location' } });
  }

  const active = plants
    .map((plant) => ({ plant, status: statusOf(plant) }))
    .filter(({ status }) => status.phase);
  const lit = [];   // Pflanzen, die Licht brauchen, mit ihrem Bereich

  for (const { plant, status } of active) {
    const { type: prof, phase } = status;
    const who = `${plant.name} (${phase.name})`;
    const firstPhase = status.schedule[0].id === phase.id;

    // Trocknung: braucht Dunkelheit
    if (phase.light.on === 0) {
      if (hours > 0) add('warn', `${plant.name} trocknet – dunkel lagern, nicht unter Licht.`, { plantId: plant.id });
      continue;
    }

    // Frost: frostempfindliche Arten außerhalb der Saison im Freien
    if (kind.season && prof.frostTender && !inSeason(iso, kind.season)) {
      add('warn', `${who}: ${prof.name} ist frostempfindlich – ${kind.label} nur vom ${fmtMD(kind.season[0])} bis ${fmtMD(kind.season[1])}`, { plantId: plant.id });
    }

    // Sortenspezifisch (Cannabis mit gewählter Sorte)
    const strain = prof.strain;
    if (strain) {
      const flowering = /^flower|^flush/.test(phase.id);
      if (loc.kind === 'outdoor' && strain.type === 'photo' && (strain.flowerWeeks?.[1] ?? 0) >= 10 && !['flush', 'dry'].includes(phase.id)) {
        add('warn', `${who}: ${strain.name} blüht ${strain.flowerWeeks[0]}–${strain.flowerWeeks[1]} Wochen – im mitteleuropäischen Freiland oft erst Ende Oktober reif (Regen, Frost, Schimmel).`, { plantId: plant.id });
      }
      if (kind.natural && !kind.weakLight && strain.moldResistance === 'niedrig' && flowering) {
        add('warn', `${who}: ${strain.name} ist wenig schimmelresistent – bei feuchtem Wetter Blüten täglich auf Grauschimmel prüfen.`, { plantId: plant.id });
      }
      if (!kind.natural && strain.smell === 'stark' && flowering) {
        add('info', `${who}: ${strain.name} riecht in der Blüte stark – Aktivkohlefilter einplanen.`, { plantId: plant.id });
      }
    }

    const range = phase.lightRange ?? prof.lightRange;
    if (range) lit.push({ plant, phase, range });

    let handled = false;
    if (prof.photoperiod && range) {
      const vegetative = range[0] >= 14;
      if (vegetative && hours < 14.5) {
        handled = true;
        add('danger', `${who}: nur ${fmtH(hours)} Licht – photoperiodische Pflanzen gehen unter ca. 14,5 h in die Blüte.`, {
          plantId: plant.id,
          ...(kind.natural && !plant.flipDate ? { action: { type: 'set-flip', plantId: plant.id, label: 'Blütebeginn heute eintragen' } } : {}),
        });
      } else if (!vegetative && hours > 13) {
        handled = true;
        add('danger', `${who}: ${fmtH(hours)} Licht – die Blüte braucht 12/12, sonst stockt sie oder die Pflanze revegetiert.`, { plantId: plant.id });
      } else if (vegetative && kind.natural && hours >= 14.5) {
        handled = true; // draußen bleibt die Pflanze trotz < 16 h im Wachstum
      }
      if (phase.triggerOverdue && hours <= 12.5) {
        add('info', `Am Ort laufen bereits ${fmtH(hours)} – Blütebeginn für ${plant.name} eintragen?`, {
          plantId: plant.id, action: { type: 'set-flip', plantId: plant.id, label: 'Heute umgestellt' },
        });
      }
    }

    if (!handled && range) {
      if (hours < range[0] - 0.25) {
        add('warn', `${who}: ${fmtH(hours)} Licht – empfohlen sind mindestens ${range[0]} h.${kind.natural ? ' Zusatzlampe erwägen.' : ''}`, { plantId: plant.id });
      } else if (hours > range[1] + 0.25) {
        add('warn', `${who}: ${fmtH(hours)} Licht – höchstens ${range[1]} h${prof.lightNote ? ` (${prof.lightNote})` : ''}.`, { plantId: plant.id });
      }
    }

    // Lichtstärke: PPFD der Lampe gegen das Ziel der Art/Phase (Zusatzlicht an natürlichen Orten wird nicht bewertet)
    const target = LIGHT_TARGETS[lightTargetFor(prof.id, phase.id)] ?? null;
    if (target && light.ppfd != null && !kind.natural) {
      if (light.ppfd < target.ppfd[0] * 0.8) {
        add('warn', `${who}: Lampe liefert ca. ${light.ppfd} µmol/m²/s (PPFD) – empfohlen sind ${target.ppfd[0]}–${target.ppfd[1]}. Lampe näher heranhängen, hochdimmen oder stärkere Lampe/kleinere Fläche.`, { plantId: plant.id, key: 'low-light' });
      } else if (light.ppfd > target.ppfd[1] * 1.3) {
        add('warn', `${who}: Lampe liefert ca. ${light.ppfd} µmol/m²/s (PPFD) – mehr als ${target.ppfd[1]} verbrennt Blätter ohne CO₂-Zugabe. Dimmen (ca. ${Math.round(((target.ppfd[0] + target.ppfd[1]) / 2 / light.ppfd) * 100)} %) oder höher hängen.`, { plantId: plant.id, key: 'high-light' });
      } else if (hours > 0 && light.ppfd >= target.ppfd[0]) {
        const day = (light.ppfd * hours * 3600) / 1e6;
        if (day < target.dli[0] * 0.85) add('info', `${who}: DLI ca. ${fmtNum(day)} mol/m²/Tag – Ziel ${target.dli[0]}–${target.dli[1]}; die Lichtdauer reicht bei dieser Stärke nicht.`, { plantId: plant.id, key: 'low-light' });
      }
    }
    if (kind.weakLight && !loc.lamp && !firstPhase && target) {
      const win = windowPpfd(iso, loc.orientation);
      if (win < target.ppfd[0] * 0.5) {
        add('warn', `${who}: Fensterbank-Licht (im ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${loc.orientation === 'north' ? 'am Nordfenster ' : ''}etwa ${win} µmol/m²/s) reicht für ${prof.plural} meist nicht – Zusatzlampe, Gewächshaus oder Freiland.`, { plantId: plant.id, key: 'low-light' });
      }
    }
  }

  // Klima aus Sensoren/Controllern
  const now = ctx.now ?? Date.now();
  const { temperature, humidity } = ctx.climate ?? {};
  const fresh = (r) => r && now - r.ts <= CLIMATE_MAX_AGE;
  const stale = [temperature, humidity].filter((r) => r && !fresh(r));
  if (stale.length) {
    const oldest = Math.max(...stale.map((r) => now - r.ts));
    add('info', `Letzte Klima-Messung ist ${ageText(oldest)} alt – Werte werden nicht bewertet.`);
  }
  const growing = active.filter(({ status }) => status.phase.light.on > 0);
  // Dunkelphase der Lampe: nachts gelten kühlere Temperatur und höhere Feuchte als normal
  const night = loc.lamp && !kind.natural && loc.lamp.start ? !lampOnAt(loc.lamp, new Date(now)) : false;
  if (fresh(temperature) || fresh(humidity)) {
    for (const { plant, status } of growing) {
      const { phase, type: prof } = status;
      const target = climateTargets(phase.temp);
      if (phase.tempRange) target.temp = phase.tempRange;
      if (phase.rhRange) target.rh = phase.rhRange;
      const who = `${plant.name} (${phase.name})${night ? ' – Dunkelphase' : ''}`;
      if (fresh(temperature) && target.temp) {
        const t = temperature.value;
        const lo = target.temp[0] - (night ? 5 : 0);
        if (t < lo - 1) add('warn', `${who}: ${fmtNum(t)} °C – zu kalt, Ziel ${lo}–${target.temp[1]} °C.`, { plantId: plant.id, key: 'climate-temp' });
        else if (t > target.temp[1] + 1) add('warn', `${who}: ${fmtNum(t)} °C – zu warm, Ziel ${target.temp[0]}–${target.temp[1]} °C.`, { plantId: plant.id, key: 'climate-temp' });
      }
      if (fresh(humidity) && target.rh) {
        const h = humidity.value;
        const hi = target.rh[1] + (night ? 5 : 0);
        if (h < target.rh[0] - 5 && !night) add('warn', `${who}: ${fmtNum(h, 0)} % Luftfeuchte – zu trocken, Ziel ${target.rh[0]}–${target.rh[1]} %.`, { plantId: plant.id, key: 'climate-rh' });
        else if (h > hi + 5) {
          const flowering = /^flower|^flush/.test(phase.id);
          add(flowering ? 'danger' : 'warn', `${who}: ${fmtNum(h, 0)} % Luftfeuchte – zu feucht, Ziel ${target.rh[0]}–${hi} %${flowering ? ' (Schimmelgefahr in der Blüte)' : ''}.`, { plantId: plant.id, key: 'climate-rh' });
        }
      }
      const vpdTarget = vpdTargetFor(prof.id, phase.id);
      if (!night && vpdTarget && fresh(temperature) && fresh(humidity)) {
        const vpd = vpdOf(temperature.value + (Number(loc.leafOffset) || 0), humidity.value); // Blatt- statt Lufttemperatur
        const [lo, hi] = vpdTarget;
        if (vpd < lo - 0.1 || vpd > hi + 0.1) {
          add('info', `${who}: VPD ${fmtNum(vpd, 2)} kPa – empfohlen ${fmtNum(lo)}–${fmtNum(hi)} kPa (${vpd < lo ? 'Luft zu feucht/kühl' : 'Luft zu trocken/warm'}).`, { plantId: plant.id, key: 'vpd' });
        }
      }
    }
  }

  // Licht-Steckdosen gegen den Zeitplan der Lampe prüfen
  const lightPlugs = (ctx.plugs ?? []).filter((p) => p.role === 'light' && p.on != null && now - p.ts <= SWITCH_MAX_AGE);
  if (loc.lamp && !kind.natural) {
    const shouldBeOn = lampOnAt(loc.lamp, new Date(now));
    const photoFlowering = growing.some(({ status }) => status.type.photoperiod && (status.phase.lightRange?.[1] ?? 24) <= 13);
    for (const plug of lightPlugs) {
      if (plug.on && !shouldBeOn) {
        add(photoFlowering ? 'danger' : 'warn', `Licht-Steckdose „${plug.name}“ ist AN, obwohl laut Zeitplan (${loc.lamp.start} Uhr, ${loc.lamp.hours} h) Dunkelphase ist${photoFlowering ? ' – Lichtstress für blühende Pflanzen' : ''}.`);
      } else if (!plug.on && shouldBeOn) {
        add('warn', `Licht-Steckdose „${plug.name}“ ist AUS, obwohl laut Zeitplan Licht an sein sollte.`);
      }
    }
  }

  // Ortsweite Empfehlung zur Lichtdauer (nur wenn sie sich per Lampe steuern lässt)
  if (lit.length && loc.lamp) {
    const lo = Math.max(...lit.map((x) => x.range[0]));
    const hi = Math.min(...lit.map((x) => x.range[1]));
    if (lo > hi) {
      const groups = new Map();
      for (const x of lit) {
        const key = `${x.range[0]}–${x.range[1]} h`;
        groups.set(key, [...(groups.get(key) ?? []), x.plant.name]);
      }
      // kleinere Gruppe zum Umziehen vorschlagen – wenn möglich an einen Ort, dessen Lichtdauer für sie passt
      const byRange = new Map();
      for (const x of lit) byRange.set(`${x.range[0]}|${x.range[1]}`, [...(byRange.get(`${x.range[0]}|${x.range[1]}`) ?? []), x]);
      let smallest = null;
      let fit = null;
      for (const group of [...byRange.values()].sort((x, y) => x.length - y.length)) {
        const glo = Math.max(...group.map((x) => x.range[0]));
        const ghi = Math.min(...group.map((x) => x.range[1]));
        const match = (ctx.others ?? []).find((o) => o.hours >= glo - 0.25 && o.hours <= ghi + 0.25);
        if (match) { smallest = group; fit = match; break; }
      }
      smallest ??= [...byRange.values()].sort((x, y) => x.length - y.length)[0];
      const tip = fit ? ` Vorschlag: ${smallest.map((x) => x.plant.name).join(', ')} nach „${fit.name}“ (${fmtH(fit.hours)} Licht) umziehen.` : ' Pflanzen auf getrennte Orte verteilen.';
      add('danger', `Lichtkonflikt: keine Lichtdauer passt für alle Pflanzen (${[...groups].map(([k, names]) => `${k}: ${names.join(', ')}`).join(' · ')}).${tip}`);
    } else if (!kind.natural && (hours < lo - 0.25 || hours > hi + 0.25)) {
      const target = Math.round(Math.min(hi, Math.max(lo, hours)) * 2) / 2;
      add('warn', `Empfohlene Lichtdauer für alle Pflanzen hier: ${lo === hi ? `${lo} h` : `${lo}–${hi} h`}.`, {
        action: { type: 'set-light', hours: target, label: `Lampe auf ${target}/${24 - target} stellen` },
      });
    } else if (!issues.some((i) => i.level === 'danger' || i.level === 'warn')) {
      add('ok', `Licht passt: ${fmtH(hours)} für alle ${lit.length} Pflanze(n).`);
    }
  } else if (!active.length) {
    add('info', 'Keine aktiven Pflanzen an diesem Ort.');
  } else if (!issues.some((i) => i.level === 'danger' || i.level === 'warn')) {
    add('ok', `Keine Probleme erkannt (${fmtH(hours)} Licht heute).`);
  }

  return { light, issues: sortIssues(issues) };
}
