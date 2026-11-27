/**
 * fertui.js – Oberfläche für Dünger-Katalog und Düngeplan (Logik: feeding.js).
 *
 * Eigener Zustand: state.fert = { base, error, query, group, kind, strength }.
 * Gespeichert (mit den Einstellungen, also auch im Backup und beim Abgleich):
 *   state.settings.fertilizers = { selected: [id], custom: [Dünger] }
 */
import { canonical } from './sync.js';
import { parseRange } from './db.js';
import { normalizeWater, normalizePhCal, hardnessClass, waterHints, phCorrection, tankPlan } from './water.js';
import {
  FERT_KINDS, FERT_GROUPS, MEDIA, STAGES, STRENGTH, DROP_ML,
  normalizeFertilizer, normalizeFertilizerList, mergeCatalog, feedingPlan, stageOf, fmtRange, matchesQuery, fitsPlant, consumption, dosesLeft, fmtNum,
} from './feeding.js';

export const FERT_DEFAULT = { selected: [], custom: [], stock: {} };

const WATER_FIELDS = [['phDown', 'pH-Down'], ['phUp', 'pH-Up']];

export const normalizeFertSettings = (s) => ({
  selected: [...new Set((Array.isArray(s?.selected) ? s.selected : []).filter((id) => typeof id === 'string'))],
  custom: normalizeFertilizerList(s?.custom),
  // Vorrat je Dünger in ml bzw. g
  stock: Object.fromEntries(Object.entries(s?.stock ?? {}).filter(([id, v]) => typeof id === 'string' && Number.isFinite(Number(v)) && Number(v) >= 0).map(([id, v]) => [id, Number(v)])),
});

const BRAND_HUES = {};
const hueOf = (brand) => {
  if (BRAND_HUES[brand] == null) {
    let h = 0;
    for (const ch of brand || '?') h = (h * 31 + ch.charCodeAt(0)) % 360;
    BRAND_HUES[brand] = h;
  }
  return BRAND_HUES[brand];
};

export function createFertUI({ state, esc, icon, save, render, downloadText, newId, todayISO, plantExtras = () => ({}) }) {
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const btn = 'flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50';
  const settings = () => (state.settings.fertilizers ??= normalizeFertSettings());
  const catalog = () => mergeCatalog(state.fert.base, settings().custom);
  const selectedSet = () => new Set(settings().selected);
  const selectedFerts = () => { const s = selectedSet(); return catalog().filter((f) => s.has(f.id)); };
  const waterProfile = () => (state.settings.water ??= normalizeWater());
  const isOverride = (f) => f.custom && state.fert.base.some((b) => b.id === f.id);

  /* ---------------- Symbolbild (kein Produktfoto: Urheberrecht) ---------------- */
  function symbol(f, cls = 'h-14 w-14') {
    if (f.image) return `<img src="${esc(f.image)}" alt="${esc(f.name)}" loading="lazy" class="${cls} rounded-xl object-cover">`;
    const h = hueOf(f.brand);
    const body = `hsl(${h} 55% 45%)`;
    const light = `hsl(${h} 60% 92%)`;
    const shape = f.form === 'powder'
      ? `<path d="M9 8h14l2 4v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V12z" fill="${body}"/><path d="M9 8h14l2 4H7z" fill="rgba(0,0,0,.18)"/><rect x="11" y="16" width="10" height="7" rx="1.5" fill="${light}"/>`
      : `<rect x="12" y="3" width="8" height="5" rx="1.2" fill="rgba(0,0,0,.35)"/><path d="M12 8h8v3c3 1 5 3 5 6v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V17c0-3 2-5 5-6z" fill="${body}"/><rect x="10" y="16" width="12" height="8" rx="1.5" fill="${light}"/><path d="M13 20h6M13 22.5h4" stroke="${body}" stroke-width="1.2" stroke-linecap="round"/>`;
    return `<span class="grid ${cls} shrink-0 place-items-center rounded-xl" style="background:${light}" role="img" aria-label="Symbolbild ${esc(f.name)}">
      <svg viewBox="0 0 32 32" class="h-4/5 w-4/5">${shape}</svg></span>`;
  }

  /* ---------------- Katalog ---------------- */
  const doseSummary = (f) => {
    const parts = Object.entries(STAGES)
      .map(([k, label]) => { const r = f.dose[k] ?? f.dose.all; return r && r[1] > 0 ? `${label} ${fmtRange(f, r).replace(`${f.unit}/l`, '')}`.trim() : null; })
      .filter(Boolean);
    return parts.length ? `${parts.join(' · ')} ${f.unit}/l` : '—';
  };

  function filtered() {
    const { query, group, kind } = state.fert;
    const sel = selectedSet();
    return catalog().filter((f) => (group === 'all' || (group === 'mine' ? sel.has(f.id) : f.group === group))
      && (kind === 'all' || f.kind === kind) && matchesQuery(f, query))
      .sort((a, b) => a.group.localeCompare(b.group) || a.brand.localeCompare(b.brand, 'de') || a.name.localeCompare(b.name, 'de'));
  }

  function card(f, sel) {
    const kind = FERT_KINDS[f.kind];
    const warn = !f.checked && !f.custom;
    const stock = settings().stock[f.id];
    const fmtStock = (v) => `${fmtNum(v, 1)} ${f.unit}`;
    return `<article id="fert-${esc(f.id)}" class="flex flex-col rounded-2xl border ${state.fert.flash === f.id ? 'animate-pulse ' : ''}${sel ? 'border-leaf-500 ring-2 ring-leaf-500/30' : 'border-slate-200'} bg-white p-4">
      <div class="flex items-start gap-3">
        ${symbol(f)}
        <div class="min-w-0 flex-1">
          <p class="truncate text-xs font-medium text-slate-500">${esc(f.brand)}</p>
          <h3 class="font-semibold leading-tight text-slate-900">${esc(f.name)}</h3>
          <div class="mt-1 flex flex-wrap gap-1 text-[11px] font-medium">
            <span class="rounded-md bg-leaf-100 px-1.5 py-0.5 text-leaf-800">${kind.label}</span>
            <span class="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600">${f.group === 'cannabis' ? 'Cannabis' : 'Garten'}</span>
            ${f.custom ? '<span class="rounded-md bg-sky-100 px-1.5 py-0.5 text-sky-800">Eigener</span>' : ''}
            ${f.form === 'powder' ? '<span class="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600">Pulver</span>' : ''}
          </div>
        </div>
      </div>
      <dl class="mt-3 space-y-1 text-xs text-slate-600">
        <div class="flex gap-2"><dt class="w-16 shrink-0 text-slate-400">Dosis</dt><dd>${esc(doseSummary(f))}${f.cap ? ` <span class="text-slate-400">(1 ${esc(f.cap.label)} = ${f.cap.ml} ml)</span>` : ''}</dd></div>
        <div class="flex gap-2"><dt class="w-16 shrink-0 text-slate-400">Medium</dt><dd>${f.media.map((m) => MEDIA[m]).join(', ')}</dd></div>
        ${f.npk ? `<div class="flex gap-2"><dt class="w-16 shrink-0 text-slate-400">NPK</dt><dd>${f.npk.join('-')}</dd></div>` : ''}
      </dl>
      ${f.freq ? `<p class="mt-2 text-xs text-slate-600"><span class="text-slate-400">Anwendung:</span> ${esc(f.freq)}</p>` : ''}
      ${f.note ? `<p class="mt-1 text-xs text-slate-500">${esc(f.note)}</p>` : ''}
      ${f.checked && !f.custom ? `<p class="mt-2 text-[11px] text-slate-400">Abgeglichen am ${esc(f.checked.split('-').reverse().join('.'))}${/^https?:\/\//.test(f.source ?? '') ? ` · <a href="${esc(f.source)}" target="_blank" rel="noopener noreferrer" class="underline hover:text-slate-600">Quelle</a>` : ''} – Packung hat Vorrang.</p>` : ''}
      ${warn ? '<p class="mt-2 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-900">Richtwert, noch nicht gegen die Packung geprüft – bitte Herstellerangabe abgleichen.</p>' : ''}
      ${state.fert.stockEdit === f.id ? `<form data-form="fert-stock" data-id="${esc(f.id)}" class="mt-3 flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
        <label class="flex flex-1 items-center gap-1.5 text-slate-500">Vorrat (${f.unit})
          <input id="fert-stock-input" name="stock" type="number" min="0" step="any" inputmode="decimal" value="${stock ?? ''}" placeholder="z. B. 1000" class="w-full rounded-md border border-slate-300 px-2 py-1 text-xs"></label>
        <button class="rounded-md bg-leaf-600 px-2 py-1 font-semibold text-white">OK</button>
        <button type="button" data-action="fert-stock-cancel" class="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-200">Abbrechen</button>
      </form>` : `<div class="mt-3 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
        <span class="text-slate-500">Vorrat: <strong class="${stock != null && stock <= 0 ? 'text-red-600' : 'text-slate-800'}">${stock != null ? fmtStock(stock) : 'nicht erfasst'}</strong></span>
        <button data-action="fert-stock" data-id="${esc(f.id)}" class="font-medium text-leaf-700 hover:underline">${stock != null ? 'Ändern' : 'Eintragen'}</button>
      </div>`}
      <div class="mt-auto flex items-center gap-1 pt-3">
        <button data-action="fert-toggle" data-id="${esc(f.id)}" aria-pressed="${sel}" class="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${sel ? 'bg-leaf-600 text-white hover:bg-leaf-700' : 'border border-slate-200 text-slate-700 hover:bg-slate-50'}">${icon(sel ? 'check' : 'plus')}${sel ? 'Ich nutze das' : 'Auswählen'}</button>
        <button data-action="fert-edit" data-id="${esc(f.id)}" aria-label="Bearbeiten" title="Bearbeiten (Dosierung anpassen)" class="rounded-lg p-2 text-slate-500 hover:bg-slate-100">${icon('pencil')}</button>
        ${f.custom ? `<button data-action="fert-delete" data-id="${esc(f.id)}" aria-label="${isOverride(f) ? 'Zurücksetzen' : 'Löschen'}" title="${isOverride(f) ? 'Auf Katalogwerte zurücksetzen' : 'Löschen'}" class="rounded-lg p-2 text-red-500 hover:bg-red-50">${icon(isOverride(f) ? 'rotate-ccw' : 'trash-2')}</button>` : ''}
      </div>
    </article>`;
  }

  function grid() {
    const sel = selectedSet();
    const list = filtered();
    if (!list.length) return `<p class="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">${state.fert.group === 'mine' ? 'Noch nichts ausgewählt. Wähle im Katalog die Dünger aus, die du benutzt.' : 'Keine Dünger gefunden.'}</p>`;
    return `<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">${list.map((f) => card(f, sel.has(f.id))).join('')}</div>`;
  }

  /* ---------------- Wasserprofil ---------------- */
  function waterCard() {
    const w = waterProfile();
    const cls = hardnessClass(w.hardness);
    const num = (name, label, val, extra = '') => `<label class="block text-xs font-medium text-slate-600">${label}<input name="${name}" value="${val ?? ''}" type="number" step="any" min="0" inputmode="decimal" ${extra} class="${field}"></label>`;
    const cal = (key, label) => {
      const c = w[key];
      return `<fieldset class="rounded-lg border border-slate-200 p-3"><legend class="px-1 text-xs font-medium text-slate-600">Eichung ${label} <span class="font-normal text-slate-400">(optional)</span></legend>
        <p class="mb-2 text-xs text-slate-500">Miss einmal: Wie viel ${label} senkt/hebt wie viel Wasser von welchem pH auf welchen?</p>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">${num(`${key}-ml`, 'ml', c?.ml)}${num(`${key}-liters`, 'in Liter', c?.liters)}${num(`${key}-from`, 'pH vorher', c?.from)}${num(`${key}-to`, 'pH nachher', c?.to)}</div></fieldset>`;
    };
    return `<details class="rounded-2xl border border-slate-200 bg-white p-4" ${state.fert.waterOpen ? 'open' : ''}>
      <summary class="cursor-pointer text-sm font-semibold text-slate-800">${icon('droplet', 'mr-1.5 inline h-4 w-4')}Mein Gießwasser${w.hardness != null || w.ec != null ? ` <span class="font-normal text-slate-500">· ${[cls && `${cls.label} (${w.hardness} °dH)`, w.ec != null && `EC ${w.ec}`, w.ph != null && `pH ${w.ph}`].filter(Boolean).join(' · ')}</span>` : ''}</summary>
      <form data-form="fert-water" class="mt-3 space-y-3">
        <p class="text-xs text-slate-500">Härte, EC und pH deines Leitungswassers (Wasserversorger oder Messgerät). Daraus rechnet die App die CalMag-Dosis (hartes Wasser bringt Calcium und Magnesium selbst mit), das EC-Budget für Dünger und die pH-Korrektur.</p>
        <div class="grid gap-3 sm:grid-cols-3">${num('hardness', 'Gesamthärte (°dH)', w.hardness)}${num('ec', 'EC (mS/cm)', w.ec)}${num('ph', 'pH', w.ph)}</div>
        ${WATER_FIELDS.map(([k, l]) => cal(k, l)).join('')}
        <button class="rounded-lg bg-leaf-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-leaf-700">Speichern</button>
      </form></details>`;
  }

  function saveWater(form) {
    const el = form.elements;
    const raw = {};
    for (const k of ['hardness', 'ec', 'ph']) raw[k] = el[k].value;
    for (const [k] of WATER_FIELDS) raw[k] = { ml: el[`${k}-ml`].value, liters: el[`${k}-liters`].value, from: el[`${k}-from`].value, to: el[`${k}-to`].value };
    const next = normalizeWater(raw);
    // unvollständige Eichung nicht stillschweigend verwerfen
    for (const [k, l] of WATER_FIELDS) {
      const touched = Object.values(raw[k]).some((v) => String(v).trim() !== '');
      if (touched && !next[k]) { alert(`Eichung ${l}: bitte alle vier Werte eintragen (pH vorher und nachher müssen sich unterscheiden).`); return; }
    }
    state.settings.water = next;
    state.fert.waterOpen = true;
    state.fert.notice = 'Wasserprofil gespeichert.';
    save();
    render();
    setTimeout(() => { state.fert.notice = ''; document.getElementById('fert-notice')?.remove(); }, 3000);
  }

  function renderView() {
    const sel = selectedSet();
    const groups = [['all', 'Alle'], ['cannabis', FERT_GROUPS.cannabis], ['garden', FERT_GROUPS.garden], ['mine', `Meine Auswahl (${sel.size})`]];
    return `<div class="space-y-4">
      ${state.fert.notice ? `<p id="fert-notice" role="status" class="flex items-center gap-2 rounded-xl bg-leaf-600 px-4 py-2.5 text-sm font-medium text-white">${icon('check', 'h-4 w-4 shrink-0')}${esc(state.fert.notice)}</p>` : ''}
      ${state.fert.error ? `<p class="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">${icon('triangle-alert', 'mt-0.5 h-4 w-4 shrink-0')}<span><strong>data/fertilizers.json</strong> konnte nicht geladen werden (${esc(state.fert.error)}). Eigene Dünger sind trotzdem verfügbar.</span></p>` : ''}
      <p class="rounded-xl bg-leaf-50 p-3 text-sm text-leaf-900">Wähle die Dünger, die du benutzt. In jeder Pflanze zeigt der Reiter <strong>Düngeplan</strong> dann die Menge pro Liter Gießwasser für die aktuelle Phase. Alle Mengen sind Richtwerte – es gelten immer die Angaben auf der Packung.</p>
      ${waterCard()}
      <div class="flex flex-wrap items-center gap-2">
        <label class="relative min-w-[12rem] flex-1">
          <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">${icon('search')}</span>
          <input type="search" data-input="fert-search" value="${esc(state.fert.query)}" placeholder="Marke, Produkt oder Art …" class="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30">
        </label>
        <select data-change="fert-kind" aria-label="Art" class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
          <option value="all">Alle Arten</option>
          ${Object.entries(FERT_KINDS).map(([id, k]) => `<option value="${id}" ${state.fert.kind === id ? 'selected' : ''}>${k.label}</option>`).join('')}
        </select>
        <button data-action="fert-add" class="flex items-center gap-2 rounded-xl bg-leaf-600 px-3 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('plus')}Eigenen Dünger hinzufügen</button>
        <button data-action="fert-import" class="${btn}">${icon('upload')}Importieren</button>
        <input type="file" accept="application/json,.json" data-change="fert-import" class="hidden">
        ${settings().custom.length ? `<button data-action="fert-export" class="${btn}">${icon('download')}Eigene exportieren</button>` : ''}
      </div>
      <div class="flex flex-wrap gap-2">${groups.map(([id, label]) => `<button data-action="fert-group" data-group="${id}"
        class="rounded-full border px-3 py-1.5 text-sm font-medium ${state.fert.group === id ? 'border-leaf-600 bg-leaf-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}">${label}</button>`).join('')}</div>
      <div id="fert-grid">${grid()}</div>
      <p class="text-xs text-slate-400">Symbolbilder statt Produktfotos (Urheberrecht). Mengen stammen aus Herstellerangaben und sind je Produkt als „Richtwert“ oder „geprüft“ gekennzeichnet. Tropfen (≈ ${DROP_ML.toLocaleString('de-DE')} ml) und Messkappen sind Näherungen. Über „Bearbeiten“ passt du jede Dosierung an deine Packung an.</p>
    </div>`;
  }

  /* ---------------- Düngeplan in der Pflanzenansicht ---------------- */
  function planSection(plant, status, water) {
    const { type, phase } = status;
    const selected = selectedFerts();
    if (!selected.length) {
      return `<div class="rounded-xl border border-dashed border-slate-300 p-6 text-center">
        <p class="text-sm text-slate-600">Du hast noch keine Dünger ausgewählt.</p>
        <button data-action="nav" data-view="fertilizers" data-close-detail class="mt-3 rounded-lg bg-leaf-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-leaf-700">Zum Dünger-Katalog</button></div>`;
    }
    const waterMl = water?.ml ?? null;
    const plan = feedingPlan({ selected, typeId: plant.type, phaseId: phase?.id, substrate: plant.substrate, strength: state.fert.strength, waterMl, ...plantExtras(plant) });
    const stage = plan.stage;
    const unchecked = plan.rows.filter((r) => !r.fert.checked && !r.fert.custom);
    const head = `<div class="flex flex-wrap items-end justify-between gap-3">
      <div><h3 class="font-semibold text-slate-900">Düngeplan für 1 Liter Gießwasser</h3>
        <p class="text-xs text-slate-500">${phase ? `Phase „${esc(phase.name)}“` : 'Keine aktive Phase'}${stage ? ` · Düngephase ${STAGES[stage]}` : ''}${waterMl ? ` · Gießmenge ${waterMl >= 1000 ? `${(waterMl / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })} l` : `${waterMl} ml`} je Gabe` : ''}</p></div>
      <label class="text-xs font-medium text-slate-600">Stärke
        <select data-change="fert-strength" class="${field} !mt-0 w-auto">${Object.entries(STRENGTH).map(([id, s]) => `<option value="${id}" ${state.fert.strength === id ? 'selected' : ''}>${s.label}</option>`).join('')}</select></label>
    </div>`;

    if (!plan.rows.length) {
      return `${head}<p class="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">${plan.warnings[0] ?? 'Keiner deiner gewählten Dünger passt zu dieser Pflanze, diesem Substrat und dieser Phase.'}</p>${skippedList(plan)}`;
    }
    const rows = plan.rows.map((r) => `<tr class="border-t border-slate-100 align-top">
      <td class="py-2 pr-3"><div class="flex items-center gap-2">${symbol(r.fert, 'h-9 w-9')}<div><p class="text-xs text-slate-500">${esc(r.fert.brand)}</p><p class="font-medium text-slate-900">${esc(r.fert.name)}</p>${r.fert.freq ? `<p class="text-[11px] text-slate-400">${esc(r.fert.freq)}</p>` : ''}</div></div></td>
      <td class="py-2 pr-3 text-slate-800"><strong>${esc(r.amountLabel)}</strong><p class="text-xs text-slate-400">Bereich ${esc(r.rangeLabel)}</p></td>
      <td class="py-2 text-slate-800">${r.perWatering ? esc(r.perWatering) : '<span class="text-slate-400">—</span>'}${stockHint(r, waterMl)}</td></tr>`).join('');
    const order = plan.steps.map((id, i) => `${i + 1}. ${esc(plan.rows.find((r) => r.fert.id === id).fert.name)}`).join(' → ');
    return `${head}
      <div class="mt-4 overflow-x-auto rounded-xl border border-slate-200"><table class="w-full px-3 text-left text-sm">
        <thead class="bg-slate-50 text-xs text-slate-500"><tr><th class="px-3 py-2 font-medium">Dünger</th><th class="px-3 py-2 font-medium">Pro 1 Liter</th><th class="px-3 py-2 font-medium">${waterMl ? 'Pro Gabe' : 'Pro Gabe (Topfgröße fehlt)'}</th></tr></thead>
        <tbody class="[&_td]:px-3">${rows}</tbody></table></div>
      <p class="mt-3 text-xs text-slate-600"><strong>Ansetzen:</strong> erst Wasser, dann ${order}; pH zuletzt messen und korrigieren.</p>
      ${waterHints(waterProfile(), { ecRange: parseRange(phase?.ec), medium: plant.substrate === 'coco' ? 'coco' : plant.substrate === 'hydro' ? 'hydro' : 'soil' }).map((h) => `<p class="mt-2 flex gap-2 rounded-lg ${h.level === 'warn' ? 'bg-amber-50 text-amber-900' : 'bg-sky-50 text-sky-900'} p-2.5 text-xs">${icon(h.level === 'warn' ? 'triangle-alert' : 'droplet', 'mt-0.5 h-4 w-4 shrink-0')}${esc(h.text)}</p>`).join('')}
      ${toolsBox(plan.rows, phase)}
      ${plan.warnings.map((w) => `<p class="mt-2 flex gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">${icon('triangle-alert', 'mt-0.5 h-4 w-4 shrink-0')}${esc(w)}</p>`).join('')}
      ${unchecked.length ? `<p class="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">Hinweis: Für ${unchecked.map((r) => esc(r.fert.name)).join(', ')} sind die Mengen Richtwerte. Bitte mit der Packung abgleichen und ggf. im Katalog anpassen.</p>` : ''}
      <button data-action="fert-log" data-id="${plant.id}" class="mt-4 flex items-center gap-2 rounded-lg bg-leaf-600 px-3 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('flask-conical')}Düngung heute protokollieren</button>
      ${skippedList(plan)}`;
  }

  /* ---------------- Tank-Rechner und pH-Hilfe ---------------- */
  const tankLiters = () => Number(String(state.fert.tankL).replace(',', '.'));

  function tankResult() {
    const rows = tankPlan(state.fert.lastRows ?? [], tankLiters(), settings().stock);
    if (!rows.length) return '<p class="text-xs text-slate-500">Bitte eine Tankgröße eingeben.</p>';
    return `<table class="w-full text-left text-sm"><tbody>${rows.map((r) => `<tr class="border-t border-slate-100"><td class="py-1 pr-3 text-slate-700">${esc(r.name)}</td><td class="py-1 pr-3 font-semibold text-slate-900">${fmtNum(r.amount, r.amount < 1 ? 2 : 1)} ${r.unit}</td><td class="py-1 text-xs ${r.tanksLeft != null && r.tanksLeft <= 1 ? 'font-medium text-red-600' : 'text-slate-400'}">${r.tanksLeft != null ? (r.tanksLeft <= 0 ? 'Vorrat reicht nicht' : `Vorrat für ${r.tanksLeft} Tank${r.tanksLeft === 1 ? '' : 's'}`) : ''}</td></tr>`).join('')}</tbody></table>`;
  }

  function phResult() {
    const L = tankLiters();
    const from = state.fert.phFrom;
    const to = state.fert.phTo;
    if (!(L > 0) || String(from).trim() === '' || String(to).trim() === '') return '<p class="text-xs text-slate-500">Gib Tankgröße, gemessenen pH und Ziel-pH ein.</p>';
    const r = phCorrection(waterProfile(), { liters: L, from, to });
    if (!r) return '<p class="text-xs text-slate-500">pH ist schon im Ziel (oder die Eingabe ist unvollständig).</p>';
    const name = r.direction === 'down' ? 'pH-Down' : 'pH-Up';
    if (r.missing) return `<p class="text-xs text-amber-900">Für ${name} fehlt die Eichung (oben unter „Mein Gießwasser“). Ohne Eichung: in kleinen Schritten (z. B. 0,5 ml je 10 l) zugeben, umrühren, nach 2 Minuten neu messen.</p>`;
    return `<p class="text-sm text-slate-800">${name}: erst <strong>${fmtNum(r.first, 1)} ml</strong> zugeben, umrühren, messen – Gesamtmenge etwa <strong>${fmtNum(r.ml, 1)} ml</strong>.</p><p class="mt-1 text-xs text-slate-500">Wasser puffert nicht linear; deshalb in zwei Schritten. Nach dem Dünger-Ansetzen messen, nicht davor.</p>`;
  }

  function toolsBox(rows, phase) {
    state.fert.lastRows = rows;
    const ph = parseRange(phase?.ph);
    if (state.fert.phTo === '' && ph) state.fert.phTo = String(Math.round(((ph[0] + ph[1]) / 2) * 10) / 10);
    const inp = (name, label, val, step = 'any') => `<label class="block text-xs font-medium text-slate-600">${label}<input data-input="fert-tool" name="${name}" value="${esc(val)}" type="number" min="0" step="${step}" inputmode="decimal" class="${field}"></label>`;
    return `<details class="mt-4 rounded-xl border border-slate-200 p-3" ${state.fert.toolsOpen ? 'open' : ''}>
      <summary class="cursor-pointer text-sm font-semibold text-slate-800">${icon('calculator', 'mr-1.5 inline h-4 w-4')}Tank-Rechner &amp; pH-Hilfe</summary>
      <div id="fert-tools" class="mt-3 space-y-3">
        <div class="grid gap-3 sm:grid-cols-3">${inp('tankL', 'Tankgröße (Liter)', state.fert.tankL)}${inp('phFrom', 'gemessener pH', state.fert.phFrom, '0.1')}${inp('phTo', 'Ziel-pH', state.fert.phTo, '0.1')}</div>
        <div><p class="mb-1 text-xs font-medium text-slate-600">Menge für den Tank</p><div id="fert-tank-result">${tankResult()}</div></div>
        <div><p class="mb-1 text-xs font-medium text-slate-600">pH-Korrektur</p><div id="fert-ph-result">${phResult()}</div></div>
      </div></details>`;
  }

  function stockHint(r, waterMl) {
    const stock = settings().stock[r.fert.id];
    if (stock == null || !(waterMl > 0)) return '';
    const left = dosesLeft(stock, (r.perLiter * waterMl) / 1000);
    if (left == null) return '';
    return `<p class="text-[11px] ${left <= 2 ? 'font-medium text-red-600' : 'text-slate-400'}">${left <= 0 ? 'Vorrat leer' : `Vorrat reicht noch für ${left} Gabe${left === 1 ? '' : 'n'}`}</p>`;
  }

  const skippedList = (plan) => (plan.skipped.length
    ? `<details class="mt-4 text-xs text-slate-500"><summary class="cursor-pointer font-medium">${plan.skipped.length} gewählte${plan.skipped.length > 1 ? '' : 'r'} Dünger nicht berücksichtigt</summary>
        <ul class="mt-2 list-disc space-y-0.5 pl-5">${plan.skipped.map((s) => `<li><strong>${esc(s.fert.name)}</strong>: ${esc(s.reason)}</li>`).join('')}</ul></details>`
    : '');

  /** Protokoll-Eintrag „Düngen“ mit der aktuellen Mischung (pro Liter) in der Notiz. */
  function logFeeding(plant, status, water) {
    const plan = feedingPlan({ selected: selectedFerts(), typeId: plant.type, phaseId: status.phase?.id, substrate: plant.substrate, strength: state.fert.strength, waterMl: water?.ml ?? null, ...plantExtras(plant) });
    if (!plan.rows.length) return null;
    // Verbrauch vom erfassten Vorrat abziehen
    const s = settings();
    for (const [id, amount] of Object.entries(consumption(plan.rows, water?.ml ?? null))) {
      if (s.stock[id] != null) s.stock[id] = Math.max(0, Math.round((s.stock[id] - amount) * 100) / 100);
    }
    return {
      id: newId(), date: todayISO(), kind: 'feed',
      ...(water?.ml ? { amount: water.ml } : {}),
      note: `Mix pro Liter: ${plan.rows.map((r) => `${r.fert.brand ? `${r.fert.brand} ` : ''}${r.fert.name} ${r.amountLabel.split(' · ')[0]}`).join(', ')}`,
    };
  }

  /* ---------------- Dialog: Dünger hinzufügen / bearbeiten ---------------- */
  const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  function openDialog(f = null) {
    const g = state.fert.group === 'cannabis' ? 'cannabis' : 'garden';
    const d0 = f ?? { group: g, kind: 'base', form: 'liquid', unit: 'ml', media: g === 'cannabis' ? ['soil'] : ['soil'], plants: [g === 'cannabis' ? 'cannabis' : '@garden'], dose: {} };
    // Dosierung „für alle Phasen“ (dose.all) in die Phasenfelder übertragen, sonst wären sie leer
    const d = { ...d0, dose: Object.fromEntries(Object.keys(STAGES).map((k) => [k, d0.dose[k] ?? d0.dose.all]).filter(([, v]) => v)) };
    const text = (name, label, val = '', extra = '') => `<label class="block text-xs font-medium text-slate-600">${label}<input name="${name}" value="${esc(val)}" ${extra} class="${field}"></label>`;
    const sel = (name, label, opts, val) => `<label class="block text-xs font-medium text-slate-600">${label}<select name="${name}" class="${field}">${opts.map(([v, l]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    const plantsVal = d.plants.includes('*') ? '*' : d.plants.includes('@garden') ? '@garden' : 'cannabis';
    const doseRow = (key, label) => {
      const r = d.dose[key];
      return `<div class="grid grid-cols-[6rem_1fr_1fr] items-center gap-2 text-xs"><span class="font-medium text-slate-600">${label}</span>
        <input name="dose-${key}-min" type="number" min="0" step="any" inputmode="decimal" placeholder="von" value="${r ? r[0] : ''}" class="${field} !mt-0">
        <input name="dose-${key}-max" type="number" min="0" step="any" inputmode="decimal" placeholder="bis" value="${r ? r[1] : ''}" class="${field} !mt-0"></div>`;
    };
    $('#form-fert').reset();
    $('#form-fert').elements.fertId.value = f?.id ?? '';
    $('#dialog-fert-title').textContent = f ? `Dünger bearbeiten: ${f.name}` : 'Eigenen Dünger hinzufügen';
    $('#fert-form-body').innerHTML = `
      <p id="fert-form-error" role="alert" class="hidden rounded-lg bg-red-50 p-3 text-sm text-red-800"></p>
      <div class="grid gap-3 sm:grid-cols-2">
        ${text('brand', 'Marke / Hersteller', d.brand, 'placeholder="z. B. Mein Hersteller"')}
        ${text('name', 'Produktname *', d.name, 'required')}
        ${sel('kind', 'Art', Object.entries(FERT_KINDS).map(([id, k]) => [id, k.label]), d.kind)}
        ${sel('form', 'Form', [['liquid', 'Flüssig'], ['powder', 'Pulver']], d.form)}
        ${sel('group', 'Gruppe im Katalog', [['cannabis', 'Cannabis-Marken'], ['garden', 'Garten-Marken']], d.group)}
        ${sel('plants', 'Geeignet für', [['@garden', 'Alle Pflanzen außer Cannabis'], ['cannabis', 'Nur Cannabis'], ['*', 'Alle Pflanzen']], plantsVal)}
      </div>
      <fieldset><legend class="text-xs font-medium text-slate-600">Geeignete Substrate</legend>
        <div class="mt-1 flex flex-wrap gap-4 text-sm text-slate-700">${Object.entries(MEDIA).map(([id, l]) => `<label class="flex items-center gap-1.5"><input type="checkbox" name="media-${id}" ${d.media.includes(id) ? 'checked' : ''}>${l}</label>`).join('')}</div></fieldset>
      <fieldset class="space-y-2"><legend class="text-xs font-medium text-slate-600">Mischverhältnis pro 1 Liter Gießwasser (Herstellerangabe)</legend>
        <div class="grid gap-3 sm:grid-cols-2">${sel('unit', 'Einheit', [['ml', 'ml pro Liter'], ['g', 'g pro Liter']], d.unit)}</div>
        ${doseRow('seedling', 'Keimling')}${doseRow('veg', 'Wachstum')}${doseRow('flower', 'Blüte')}${doseRow('flush', 'Spülen')}
        <p class="text-xs text-slate-400">Leer lassen = in dieser Phase nicht verwenden. Nur ein Wert in „von“ gilt als feste Menge. Gilt die Angabe für alle Phasen gleich, in jede Phase dasselbe eintragen.</p></fieldset>
      <details class="rounded-lg border border-slate-200 p-3"><summary class="cursor-pointer text-sm font-medium text-slate-700">Tropfen, Messkappe, NPK, Notiz (optional)</summary>
        <div class="mt-3 grid gap-3 sm:grid-cols-3">
          ${text('capMl', 'Messkappe: ml je Kappe', d.cap?.ml ?? '', 'type="number" min="0" step="any" inputmode="decimal"')}
          ${text('capLabel', 'Name der Kappe', d.cap?.label ?? '', 'placeholder="Kappe, Deckel, Pipette …"')}
          ${text('dropMl', 'ml je Tropfen', d.dropMl ?? '', `type="number" min="0" step="any" inputmode="decimal" placeholder="${DROP_ML}"`)}
          ${text('ecPer', 'EC-Beitrag (mS/cm je ml/g pro l)', d.ecPer ?? '', 'type="number" min="0" step="any" inputmode="decimal" placeholder="aus eigener Messung"')}
        </div>
        <div class="mt-3 grid grid-cols-3 gap-3">${['N', 'P', 'K'].map((n, i) => text(`npk-${n}`, n, d.npk?.[i] ?? '', 'type="number" min="0" step="any" inputmode="decimal"')).join('')}</div>
        ${text('freq', 'Anwendung (z. B. „bei jedem Gießen“, „wöchentlich“)', d.freq ?? '')}
        <label class="mt-3 block text-xs font-medium text-slate-600">Notiz<textarea name="note" rows="2" class="${field}">${esc(d.note ?? '')}</textarea></label>
      </details>`;
    $('#dialog-fert').showModal();
    lucide.createIcons();
    $('#form-fert').elements.name.focus();
  }

  const canon = (f) => canonical({ ...f, custom: undefined });

  /** Zeigt eine Meldung im Dialog statt eines Pop-ups (alert wird in der Desktop-Hülle leicht übersehen). */
  function formError(message) {
    const box = $('#fert-form-error');
    box.textContent = message;
    box.classList.remove('hidden');
    box.scrollIntoView({ block: 'nearest' });
  }

  /** Nach dem Speichern: Filter zurücksetzen, damit der Dünger sichtbar ist, und Rückmeldung geben. */
  function afterSave(f, text, { select = false } = {}) {
    state.fert.query = '';
    state.fert.kind = 'all';
    if (state.fert.group !== 'mine') state.fert.group = 'all';
    if (select && !settings().selected.includes(f.id)) { settings().selected.push(f.id); }
    state.fert.notice = text;
    state.fert.flash = f.id;
    save();
    render();
    document.getElementById(`fert-${f.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => { state.fert.notice = ''; state.fert.flash = null; document.getElementById('fert-notice')?.remove(); document.getElementById(`fert-${f.id}`)?.classList.remove('animate-pulse'); }, 4000);
  }

  function submitDialog(form) {
    const el = form.elements;
    const raw = (n) => String(el[n]?.value ?? '').trim();
    const val = (n) => raw(n).replace(',', '.');
    const stageLabels = STAGES;
    try {
      const dose = {};
      for (const key of Object.keys(STAGES)) {
        const a = val(`dose-${key}-min`);
        const b = val(`dose-${key}-max`);
        if (a === '' && b === '') continue;
        const lo = Number(a === '' ? b : a);
        const hi = Number(b === '' ? a : b);
        if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo < 0) throw new Error(`${stageLabels[key]}: bitte gültige Zahlen eingeben.`);
        if (lo > hi) throw new Error(`${stageLabels[key]}: „von“ darf nicht größer sein als „bis“.`);
        dose[key] = [lo, hi];
      }
      const name = raw('name');
      if (!name) throw new Error('Bitte einen Produktnamen eingeben.');
      if (!Object.keys(dose).length) throw new Error('Bitte für mindestens eine Phase eine Dosierung pro Liter eintragen.');
      const media = Object.keys(MEDIA).filter((m) => el[`media-${m}`].checked);
      if (!media.length) throw new Error('Bitte mindestens ein Substrat wählen.');
      const capMl = val('capMl');
      if (capMl !== '' && !(Number(capMl) > 0)) throw new Error('Messkappe: bitte eine Menge größer als 0 eingeben.');

      const editingId = raw('fertId');
      const brand = raw('brand');
      const plantsSel = raw('plants');
      const taken = new Set(catalog().map((f) => f.id));
      let id = editingId || slug(`${brand}-${name}`) || newId();
      if (!editingId) { const root = id; let n = 2; while (taken.has(id)) id = `${root}-${n++}`; }
      const npk = ['N', 'P', 'K'].map((n) => val(`npk-${n}`));
      const f = normalizeFertilizer({
        id, brand, name, kind: raw('kind'), form: raw('form'), group: raw('group'),
        plants: plantsSel === '*' ? ['*'] : plantsSel === 'cannabis' ? ['cannabis'] : ['@garden'],
        unit: raw('unit'), dose, media,
        npk: npk.every((v) => v !== '') ? npk : null,
        cap: capMl !== '' ? { ml: capMl, label: raw('capLabel') || 'Kappe' } : null,
        dropMl: val('dropMl') || null,
        ecPer: val('ecPer') || null,
        freq: raw('freq'), note: raw('note'), custom: true,
      });

      const s = settings();
      const existing = catalog().find((c) => c.id === f.id);
      if (existing) {
        // Herkunft behalten; das Prüfdatum gilt nur, solange die Dosierung unverändert ist
        if (existing.source) f.source = existing.source;
        if (existing.checked && canonical(existing.dose) === canonical(f.dose) && existing.unit === f.unit) f.checked = existing.checked;
      }
      if (existing && canon(existing) === canon(f)) { $('#dialog-fert').close(); afterSave(f, 'Keine Änderungen – nichts zu speichern.'); return; }
      s.custom = [...s.custom.filter((c) => c.id !== f.id), f];
      $('#dialog-fert').close();
      afterSave(f, editingId ? `„${f.name}“ gespeichert.` : `„${f.name}“ hinzugefügt und ausgewählt.`, { select: !editingId });
    } catch (err) {
      formError(err.message);
    }
  }

  const $ = (sel) => document.querySelector(sel);

  /* ---------------- Import/Export ---------------- */
  function importText(text) {
    try {
      const data = JSON.parse(text);
      const list = Array.isArray(data) ? data : data.fertilizers;
      if (!Array.isArray(list)) throw new Error('Erwartet wird ein Array oder { "fertilizers": [...] }');
      const ok = [];
      const errors = [];
      for (const raw of list) { try { ok.push(normalizeFertilizer({ ...raw, custom: true })); } catch (err) { errors.push(err.message); } }
      if (!ok.length) throw new Error(errors[0] ?? 'Keine gültigen Dünger gefunden');
      const ids = new Set(ok.map((f) => f.id));
      const s = settings();
      s.custom = [...s.custom.filter((c) => !ids.has(c.id)), ...ok];
      save();
      state.fert.notice = `${ok.length} Dünger importiert${errors.length ? `, ${errors.length} übersprungen (${errors[0]})` : ''}.`;
      render();
      setTimeout(() => { state.fert.notice = ''; document.getElementById('fert-notice')?.remove(); }, 6000);
    } catch (err) {
      alert(`Import fehlgeschlagen: ${err.message}`);
    }
  }

  /* ---------------- Ereignisse (von app.js weitergeleitet) ---------------- */
  const actions = {
    'fert-toggle': (el) => {
      const s = settings();
      s.selected = s.selected.includes(el.dataset.id) ? s.selected.filter((id) => id !== el.dataset.id) : [...s.selected, el.dataset.id];
      save();
      render();
    },
    'fert-group': (el) => { state.fert.group = el.dataset.group; render(); },
    'fert-add': () => openDialog(),
    'fert-edit': (el) => openDialog(catalog().find((f) => f.id === el.dataset.id) ?? null),
    'fert-delete': (el) => {
      const f = catalog().find((x) => x.id === el.dataset.id);
      if (!f) return;
      const reset = isOverride(f);
      if (!confirm(reset ? `„${f.name}“ auf die Katalogwerte zurücksetzen?` : `„${f.name}“ löschen?`)) return;
      const s = settings();
      s.custom = s.custom.filter((c) => c.id !== f.id);
      if (!reset) { s.selected = s.selected.filter((id) => id !== f.id); delete s.stock[f.id]; }
      save();
      render();
    },
    'fert-stock': (el) => { state.fert.stockEdit = el.dataset.id; render(); document.getElementById('fert-stock-input')?.focus(); },
    'fert-stock-cancel': () => { state.fert.stockEdit = null; render(); },
    'fert-import': (el) => el.closest('div').querySelector('input[type=file]').click(),
    'fert-export': () => downloadText(JSON.stringify({ version: 1, fertilizers: settings().custom }, null, 2), `growassistent-duenger-${todayISO()}.json`),
  };

  return {
    saveStock(form) {
      const id = form.dataset.id;
      const raw = String(new FormData(form).get('stock') ?? '').trim().replace(',', '.');
      const s = settings();
      if (raw === '') delete s.stock[id];
      else if (Number.isFinite(Number(raw)) && Number(raw) >= 0) s.stock[id] = Number(raw);
      else return;
      state.fert.stockEdit = null;
      save();
      render();
    },
    renderView, planSection, logFeeding, selectedFerts, actions, submitDialog, importText,
    change(el) {
      if (el.dataset.change === 'fert-kind') { state.fert.kind = el.value; render(); return true; }
      if (el.dataset.change === 'fert-strength') { state.fert.strength = el.value; render(); return true; }
      if (el.dataset.change === 'fert-import' && el.files[0]) { el.files[0].text().then(importText); el.value = ''; return true; }
      return false;
    },
    saveWater,
    input(el) {
      if (el.dataset.input === 'fert-tool') {
        state.fert[el.name] = el.value;
        state.fert.toolsOpen = true;
        $('#fert-tank-result').innerHTML = tankResult();
        $('#fert-ph-result').innerHTML = phResult();
        return true;
      }
      if (el.dataset.input !== 'fert-search') return false;
      state.fert.query = el.value;
      $('#fert-grid').innerHTML = grid();
      lucide.createIcons();
      return true;
    },
    stageOf, fitsPlant,
  };
}
