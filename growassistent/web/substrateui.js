/**
 * substrateui.js – Oberfläche für den Erden-Katalog, Mischrechner und die Erden-Auswahl der Pflanze
 * (Logik: substrates.js).
 *
 * Eigener Zustand: state.sub = { base, error, query, group, medium, notice, flash, mix }.
 * Gespeichert (mit den Einstellungen, also auch im Backup und beim Abgleich):
 *   state.settings.substrates = { custom: [Erde] }
 */
import { canonical } from './sync.js';
import {
  SUB_MEDIA, SUB_GROUPS, WATER_HOLD, normalizeSubstrate, normalizeSubstrateList, mergeSubstrates, matchesQuery, substrateLabel, mixPlan,
} from './substrates.js';

export const normalizeSubSettings = (s) => ({
  custom: normalizeSubstrateList(s?.custom),
  // Vorrat je Erde in Litern
  stock: Object.fromEntries(Object.entries(s?.stock ?? {}).filter(([id, v]) => typeof id === 'string' && Number.isFinite(Number(v)) && Number(v) >= 0).map(([id, v]) => [id, Number(v)])),
});

export const MIX_PRESETS = {
  'erde-perlite-70': { label: 'Erde + Perlite 70/30', parts: [['Blumenerde', 70], ['Perlite', 30], ['', '']] },
  'erde-perlite-80': { label: 'Erde + Perlite 80/20', parts: [['Blumenerde', 80], ['Perlite', 20], ['', '']] },
  'erde-humus': { label: 'Erde, Perlite, Wurmhumus', parts: [['Blumenerde', 60], ['Perlite', 20], ['Wurmhumus', 20]] },
  'kokos-perlite': { label: 'Kokos + Perlite 70/30', parts: [['Kokos', 70], ['Perlite', 30], ['', '']] },
};

export const MIX_DEFAULT = { potLiters: '11', pots: '1', reserve: '10', bagLiters: '', parts: [['Blumenerde', 70], ['Perlite', 20], ['Wurmhumus', 10]] };

export function createSubstrateUI({ state, esc, icon, save, render, downloadText, newId, todayISO }) {
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const btn = 'flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50';
  const $ = (sel) => document.querySelector(sel);
  const settings = () => (state.settings.substrates ??= normalizeSubSettings());
  const catalog = () => mergeSubstrates(state.sub.base, settings().custom);
  const find = (id) => catalog().find((s) => s.id === id) ?? null;
  const stockOf = (id) => settings().stock?.[id];
  const isOverride = (s) => s.custom && state.sub.base.some((b) => b.id === s.id);

  /** Erde einer Pflanze aus dem Katalog (null, wenn keine gewählt oder inzwischen gelöscht). */
  const ofPlant = (plant) => (plant?.substrateId ? find(plant.substrateId) : null);

  /* ---------------- Katalog ---------------- */
  function filtered() {
    const { query, group, medium } = state.sub;
    return catalog().filter((s) => (group === 'all' || s.group === group) && (medium === 'all' || s.medium === medium) && matchesQuery(s, query))
      .sort((a, b) => a.group.localeCompare(b.group) || (a.brand || 'zzz').localeCompare(b.brand || 'zzz', 'de') || a.name.localeCompare(b.name, 'de'));
  }

  const fmtPh = (r) => (r ? (r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`).toString().replace(/\./g, ',') : '—');

  function card(s) {
    const warn = !s.checked && !s.custom;
    const used = state.plants.filter((p) => p.substrateId === s.id).length;
    return `<article id="sub-${esc(s.id)}" class="flex flex-col rounded-2xl border ${state.sub.flash === s.id ? 'animate-pulse ' : ''}border-slate-200 bg-white p-4">
      <div class="flex items-start gap-3">
        <span class="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-800">${icon(s.medium === 'coco' ? 'leaf' : s.medium === 'hydro' ? 'droplets' : 'mountain', 'h-6 w-6')}</span>
        <div class="min-w-0 flex-1">
          ${s.brand ? `<p class="truncate text-xs font-medium text-slate-500">${esc(s.brand)}</p>` : ''}
          <h3 class="font-semibold leading-tight text-slate-900">${esc(s.name)}</h3>
          <div class="mt-1 flex flex-wrap gap-1 text-[11px] font-medium">
            <span class="rounded-md bg-leaf-100 px-1.5 py-0.5 text-leaf-800">${SUB_MEDIA[s.medium]}</span>
            <span class="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600">${s.group === 'cannabis' ? 'Cannabis' : 'Garten'}</span>
            ${s.custom ? '<span class="rounded-md bg-sky-100 px-1.5 py-0.5 text-sky-800">Eigene</span>' : ''}
            ${s.needsCalMag ? '<span class="rounded-md bg-violet-100 px-1.5 py-0.5 text-violet-800">CalMag nötig</span>' : ''}
          </div>
        </div>
      </div>
      <dl class="mt-3 space-y-1 text-xs text-slate-600">
        <div class="flex gap-2"><dt class="w-24 shrink-0 text-slate-400">Vordüngung</dt><dd>${s.preFeedWeeks > 0 ? `ca. ${s.preFeedWeeks.toLocaleString('de-DE')} Wochen ohne Dünger` : 'keine – von Anfang an düngen'}</dd></div>
        <div class="flex gap-2"><dt class="w-24 shrink-0 text-slate-400">Wasser</dt><dd>${WATER_HOLD[s.waterHold].label}</dd></div>
        <div class="flex gap-2"><dt class="w-24 shrink-0 text-slate-400">pH Gießwasser</dt><dd>${fmtPh(s.ph)}</dd></div>
        ${s.structure ? `<div class="flex gap-2"><dt class="w-24 shrink-0 text-slate-400">Aufbau</dt><dd>${esc(s.structure)}</dd></div>` : ''}
        ${s.bagLiters ? `<div class="flex gap-2"><dt class="w-24 shrink-0 text-slate-400">Sack</dt><dd>${s.bagLiters.toLocaleString('de-DE')} l</dd></div>` : ''}
      </dl>
      ${s.note ? `<p class="mt-2 text-xs text-slate-500">${esc(s.note)}</p>` : ''}
      ${s.checked && !s.custom ? `<p class="mt-2 text-[11px] text-slate-400">Abgeglichen am ${esc(s.checked.split('-').reverse().join('.'))}${/^https?:\/\//.test(s.source ?? '') ? ` · <a href="${esc(s.source)}" target="_blank" rel="noopener noreferrer" class="underline hover:text-slate-600">Quelle</a>` : ''}</p>` : ''}
      ${warn ? '<p class="mt-2 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-900">Richtwert, noch nicht gegen die Packung geprüft – bitte Herstellerangabe abgleichen.</p>' : ''}
      ${state.sub.stockEdit === s.id ? `<form data-form="sub-stock" data-id="${esc(s.id)}" class="mt-3 flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
        <label class="flex flex-1 items-center gap-1.5 text-slate-500">Vorrat (l)
          <input id="sub-stock-input" name="stock" type="number" min="0" step="any" inputmode="decimal" value="${stockOf(s.id) ?? ''}" placeholder="z. B. 50" class="w-full rounded-md border border-slate-300 px-2 py-1 text-xs"></label>
        <button class="rounded-md bg-leaf-600 px-2 py-1 font-semibold text-white">OK</button>
        <button type="button" data-action="sub-stock-cancel" class="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-200">Abbrechen</button>
      </form>` : `<div class="mt-3 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
        <span class="text-slate-500">Vorrat: <strong class="${stockOf(s.id) != null && stockOf(s.id) <= 0 ? 'text-red-600' : 'text-slate-800'}">${stockOf(s.id) != null ? `${stockOf(s.id).toLocaleString('de-DE', { maximumFractionDigits: 1 })} l` : 'nicht erfasst'}</strong></span>
        <button data-action="sub-stock" data-id="${esc(s.id)}" class="font-medium text-leaf-700 hover:underline">${stockOf(s.id) != null ? 'Ändern' : 'Eintragen'}</button>
      </div>`}
      <div class="mt-auto flex items-center gap-1 pt-3">
        <span class="flex-1 text-xs text-slate-400">${used ? `${used} Pflanze${used === 1 ? '' : 'n'}` : ''}</span>
        <button data-action="sub-edit" data-id="${esc(s.id)}" aria-label="Bearbeiten" title="Bearbeiten" class="rounded-lg p-2 text-slate-500 hover:bg-slate-100">${icon('pencil')}</button>
        ${s.custom ? `<button data-action="sub-delete" data-id="${esc(s.id)}" aria-label="${isOverride(s) ? 'Zurücksetzen' : 'Löschen'}" title="${isOverride(s) ? 'Auf Katalogwerte zurücksetzen' : 'Löschen'}" class="rounded-lg p-2 text-red-500 hover:bg-red-50">${icon(isOverride(s) ? 'rotate-ccw' : 'trash-2')}</button>` : ''}
      </div>
    </article>`;
  }

  function grid() {
    const list = filtered();
    if (!list.length) return '<p class="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Keine Erden gefunden.</p>';
    return `<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">${list.map(card).join('')}</div>`;
  }

  /* ---------------- Mischrechner ---------------- */
  function mixInput() {
    const m = state.sub.mix;
    return {
      potLiters: m.potLiters, pots: m.pots, reserve: m.reserve, bagLiters: m.bagLiters,
      parts: m.parts.map(([name, pct]) => ({ name, pct })),
    };
  }

  function mixResult() {
    const res = mixPlan(mixInput());
    const fmt = (v) => v.toLocaleString('de-DE', { maximumFractionDigits: 1 });
    if (!res.rows.length) return `<p class="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">${esc(res.warnings[0] ?? '')}</p>`;
    return `<div class="overflow-x-auto rounded-xl border border-slate-200"><table class="w-full text-left text-sm">
        <thead class="bg-slate-50 text-xs text-slate-500"><tr><th class="px-3 py-2 font-medium">Komponente</th><th class="px-3 py-2 font-medium">Anteil</th><th class="px-3 py-2 font-medium">Menge</th>${res.rows.some((r) => r.bags) ? '<th class="px-3 py-2 font-medium">Säcke</th>' : ''}</tr></thead>
        <tbody>${res.rows.map((r) => `<tr class="border-t border-slate-100"><td class="px-3 py-1.5 text-slate-800">${esc(r.name)}</td><td class="px-3 py-1.5 text-slate-600">${fmt(r.pct)} %</td><td class="px-3 py-1.5 font-medium text-slate-900">${fmt(r.liters)} l</td>${r.bags ? `<td class="px-3 py-1.5 text-slate-600">${r.bags}</td>` : ''}</tr>`).join('')}</tbody></table></div>
      <p class="mt-2 text-sm text-slate-700">Gesamt: <strong>${fmt(res.total)} l</strong> Mischung (inkl. Zuschlag).</p>
      ${res.warnings.map((w) => `<p class="mt-2 flex gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">${icon('triangle-alert', 'mt-0.5 h-4 w-4 shrink-0')}${esc(w)}</p>`).join('')}`;
  }

  function mixCalc() {
    const m = state.sub.mix;
    const num = (name, label, val, extra = '') => `<label class="block text-xs font-medium text-slate-600">${label}<input name="${name}" data-input="sub-mix" value="${esc(val)}" type="number" min="0" step="any" inputmode="decimal" ${extra} class="${field}"></label>`;
    return `<details id="sub-mix" class="rounded-2xl border border-slate-200 bg-white p-4" ${state.sub.mixOpen ? 'open' : ''}>
      <summary class="cursor-pointer text-sm font-semibold text-slate-800">${icon('calculator', 'mr-1.5 inline h-4 w-4')}Mischrechner: Erde mischen &amp; Einkaufsliste</summary>
      <div class="mt-3 space-y-3">
        <div class="flex flex-wrap gap-2">${Object.entries(MIX_PRESETS).map(([id, p]) => `<button data-action="sub-mix-preset" data-preset="${id}" class="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:border-slate-300">${esc(p.label)}</button>`).join('')}</div>
        <div class="grid gap-3 sm:grid-cols-4">
          ${num('potLiters', 'Topfgröße (l)', m.potLiters)}${num('pots', 'Anzahl Töpfe', m.pots, 'min="1" step="1"')}${num('reserve', 'Zuschlag (%)', m.reserve)}${num('bagLiters', 'Sackgröße (l, optional)', m.bagLiters)}
        </div>
        <div class="space-y-2">${m.parts.map(([name, pct], i) => `<div class="grid grid-cols-[1fr_6rem] gap-2">
          <input name="name-${i}" data-input="sub-mix" value="${esc(name)}" placeholder="Komponente ${i + 1}" class="${field} !mt-0">
          <input name="pct-${i}" data-input="sub-mix" value="${esc(pct)}" type="number" min="0" step="any" inputmode="decimal" placeholder="% Anteil" class="${field} !mt-0"></div>`).join('')}</div>
        <div id="sub-mix-result">${mixResult()}</div>
      </div>
    </details>`;
  }

  function readMix() {
    const root = $('#sub-mix');
    if (!root) return;
    const m = state.sub.mix;
    for (const k of ['potLiters', 'pots', 'reserve', 'bagLiters']) m[k] = root.querySelector(`[name="${k}"]`).value;
    m.parts = m.parts.map((_, i) => [root.querySelector(`[name="name-${i}"]`).value, root.querySelector(`[name="pct-${i}"]`).value]);
    state.sub.mixOpen = true;
    $('#sub-mix-result').innerHTML = mixResult();
    lucide.createIcons();
  }

  /* ---------------- Ansicht ---------------- */
  function renderView() {
    const groups = [['all', 'Alle'], ['cannabis', SUB_GROUPS.cannabis], ['garden', SUB_GROUPS.garden]];
    return `<div class="space-y-4">
      ${state.sub.notice ? `<p id="sub-notice" role="status" class="flex items-center gap-2 rounded-xl bg-leaf-600 px-4 py-2.5 text-sm font-medium text-white">${icon('check', 'h-4 w-4 shrink-0')}${esc(state.sub.notice)}</p>` : ''}
      ${state.sub.error ? `<p class="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">${icon('triangle-alert', 'mt-0.5 h-4 w-4 shrink-0')}<span><strong>data/substrates.json</strong> konnte nicht geladen werden (${esc(state.sub.error)}). Eigene Erden sind trotzdem verfügbar.</span></p>` : ''}
      <p class="rounded-xl bg-leaf-50 p-3 text-sm text-leaf-900">Wähle in der Pflanze die Erde, die du benutzt. Daraus berechnet die App <strong>Gießintervall und -menge</strong> (Wasserhaltevermögen), den <strong>Düngestart</strong> bei vorgedüngter Erde sowie Hinweise zu CalMag und Topfgröße. Alle Werte sind Richtwerte – es gelten die Angaben auf der Packung.</p>
      ${mixCalc()}
      <div class="flex flex-wrap items-center gap-2">
        <label class="relative min-w-[12rem] flex-1">
          <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">${icon('search')}</span>
          <input type="search" data-input="sub-search" value="${esc(state.sub.query)}" placeholder="Marke, Name oder Aufbau …" class="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30">
        </label>
        <select data-change="sub-medium" aria-label="Medium" class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
          <option value="all">Alle Medien</option>
          ${Object.entries(SUB_MEDIA).map(([id, l]) => `<option value="${id}" ${state.sub.medium === id ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <button data-action="sub-add" class="flex items-center gap-2 rounded-xl bg-leaf-600 px-3 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('plus')}Eigene Erde hinzufügen</button>
        <button data-action="sub-import" class="${btn}">${icon('upload')}Importieren</button>
        <input type="file" accept="application/json,.json" data-change="sub-import" class="hidden">
        ${settings().custom.length ? `<button data-action="sub-export" class="${btn}">${icon('download')}Eigene exportieren</button>` : ''}
      </div>
      <div class="flex flex-wrap gap-2">${groups.map(([id, label]) => `<button data-action="sub-group" data-group="${id}"
        class="rounded-full border px-3 py-1.5 text-sm font-medium ${state.sub.group === id ? 'border-leaf-600 bg-leaf-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}">${label}</button>`).join('')}</div>
      <div id="sub-grid">${grid()}</div>
      <p class="text-xs text-slate-400">Vordüngung, Wasserhaltevermögen und pH sind Erfahrungswerte; Marken-Einträge sind als „Richtwert“ gekennzeichnet, bis sie gegen die Herstellerangabe abgeglichen sind. Über „Bearbeiten“ passt du jeden Eintrag an deine Packung an.</p>
    </div>`;
  }

  /* ---------------- Auswahl im Pflanzen-Dialog ---------------- */
  function plantOptions(selectedId) {
    const list = catalog().sort((a, b) => a.group.localeCompare(b.group) || substrateLabel(a).localeCompare(substrateLabel(b), 'de'));
    return `<option value="">— nur Medium, keine bestimmte Erde —</option>${Object.entries(SUB_GROUPS).map(([g, gl]) => {
      const opts = list.filter((s) => s.group === g).map((s) => `<option value="${esc(s.id)}" ${s.id === selectedId ? 'selected' : ''}>${esc(substrateLabel(s))} (${SUB_MEDIA[s.medium]})</option>`).join('');
      return opts ? `<optgroup label="${gl}">${opts}</optgroup>` : '';
    }).join('')}`;
  }

  /* ---------------- Dialog: Erde hinzufügen / bearbeiten ---------------- */
  const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  function openDialog(s = null) {
    const d = s ?? { group: state.sub.group === 'garden' ? 'garden' : 'cannabis', medium: 'soil', preFeedWeeks: 0, waterHold: 'mid' };
    const text = (name, label, val = '', extra = '') => `<label class="block text-xs font-medium text-slate-600">${label}<input name="${name}" value="${esc(val)}" ${extra} class="${field}"></label>`;
    const sel = (name, label, opts, val) => `<label class="block text-xs font-medium text-slate-600">${label}<select name="${name}" class="${field}">${opts.map(([v, l]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    $('#form-sub').reset();
    $('#form-sub').elements.subId.value = s?.id ?? '';
    $('#dialog-sub-title').textContent = s ? `Erde bearbeiten: ${s.name}` : 'Eigene Erde hinzufügen';
    $('#sub-form-body').innerHTML = `
      <p id="sub-form-error" role="alert" class="hidden rounded-lg bg-red-50 p-3 text-sm text-red-800"></p>
      <div class="grid gap-3 sm:grid-cols-2">
        ${text('brand', 'Marke / Hersteller', d.brand, 'placeholder="z. B. Mein Händler"')}
        ${text('name', 'Name *', d.name, 'required')}
        ${sel('medium', 'Medium', Object.entries(SUB_MEDIA), d.medium)}
        ${sel('group', 'Gruppe im Katalog', Object.entries(SUB_GROUPS), d.group)}
        ${sel('waterHold', 'Wasserhaltevermögen', Object.entries(WATER_HOLD).map(([k, v]) => [k, v.label]), d.waterHold)}
        ${text('preFeedWeeks', 'Wochen ohne Dünger (Vordüngung)', d.preFeedWeeks, 'type="number" min="0" max="12" step="0.5" inputmode="decimal"')}
        ${text('phMin', 'pH Gießwasser von', d.ph?.[0] ?? '', 'type="number" min="0" max="14" step="0.1" inputmode="decimal"')}
        ${text('phMax', 'pH Gießwasser bis', d.ph?.[1] ?? '', 'type="number" min="0" max="14" step="0.1" inputmode="decimal"')}
        ${text('bagLiters', 'Sackgröße (l)', d.bagLiters ?? '', 'type="number" min="0" step="any" inputmode="decimal"')}
        <label class="flex items-center gap-2 self-end pb-2 text-sm text-slate-700"><input type="checkbox" name="needsCalMag" ${d.needsCalMag ? 'checked' : ''}>CalMag nötig (z. B. Kokos)</label>
      </div>
      ${text('structure', 'Aufbau / Zusammensetzung', d.structure ?? '')}
      <label class="block text-xs font-medium text-slate-600">Notiz<textarea name="note" rows="2" class="${field}">${esc(d.note ?? '')}</textarea></label>`;
    $('#dialog-sub').showModal();
    lucide.createIcons();
    $('#form-sub').elements.name.focus();
  }

  function formError(message) {
    const box = $('#sub-form-error');
    box.textContent = message;
    box.classList.remove('hidden');
    box.scrollIntoView({ block: 'nearest' });
  }

  function afterSave(s, text) {
    state.sub.query = '';
    state.sub.medium = 'all';
    state.sub.group = 'all';
    state.sub.notice = text;
    state.sub.flash = s.id;
    save();
    render();
    document.getElementById(`sub-${s.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => { state.sub.notice = ''; state.sub.flash = null; document.getElementById('sub-notice')?.remove(); document.getElementById(`sub-${s.id}`)?.classList.remove('animate-pulse'); }, 4000);
  }

  function submitDialog(form) {
    const el = form.elements;
    const raw = (n) => String(el[n]?.value ?? '').trim();
    const val = (n) => raw(n).replace(',', '.');
    try {
      const name = raw('name');
      if (!name) throw new Error('Bitte einen Namen eingeben.');
      const a = val('phMin');
      const b = val('phMax');
      const ph = a === '' && b === '' ? null : [Number(a === '' ? b : a), Number(b === '' ? a : b)];
      if (ph && (ph.some((v) => !Number.isFinite(v)) || ph[0] > ph[1])) throw new Error('pH: „von“ darf nicht größer sein als „bis“.');
      const editingId = raw('subId');
      const brand = raw('brand');
      const taken = new Set(catalog().map((s) => s.id));
      let id = editingId || slug(`${brand}-${name}`) || newId();
      if (!editingId) { const root = id; let n = 2; while (taken.has(id)) id = `${root}-${n++}`; }
      const s = normalizeSubstrate({
        id, brand, name, medium: raw('medium'), group: raw('group'), waterHold: raw('waterHold'),
        preFeedWeeks: val('preFeedWeeks') || 0, ph, bagLiters: val('bagLiters') || null,
        needsCalMag: el.needsCalMag.checked, structure: raw('structure'), note: raw('note'), custom: true,
      });
      const existing = catalog().find((c) => c.id === s.id);
      if (existing?.source) s.source = existing.source;
      const canon = (x) => canonical({ ...x, custom: undefined, checked: undefined });
      if (existing && canon(existing) === canon(s)) { $('#dialog-sub').close(); afterSave(s, 'Keine Änderungen – nichts zu speichern.'); return; }
      const st = settings();
      st.custom = [...st.custom.filter((c) => c.id !== s.id), s];
      $('#dialog-sub').close();
      afterSave(s, editingId ? `„${s.name}“ gespeichert.` : `„${s.name}“ hinzugefügt.`);
    } catch (err) {
      formError(err.message);
    }
  }

  /* ---------------- Import/Export ---------------- */
  function importText(text) {
    try {
      const data = JSON.parse(text);
      const list = Array.isArray(data) ? data : data.substrates;
      if (!Array.isArray(list)) throw new Error('Erwartet wird ein Array oder { "substrates": [...] }');
      const ok = [];
      const errors = [];
      for (const r of list) { try { ok.push(normalizeSubstrate({ ...r, custom: true })); } catch (err) { errors.push(err.message); } }
      if (!ok.length) throw new Error(errors[0] ?? 'Keine gültigen Erden gefunden');
      const ids = new Set(ok.map((s) => s.id));
      const st = settings();
      st.custom = [...st.custom.filter((c) => !ids.has(c.id)), ...ok];
      save();
      state.sub.notice = `${ok.length} Erde${ok.length === 1 ? '' : 'n'} importiert${errors.length ? `, ${errors.length} übersprungen (${errors[0]})` : ''}.`;
      render();
      setTimeout(() => { state.sub.notice = ''; document.getElementById('sub-notice')?.remove(); }, 6000);
    } catch (err) {
      alert(`Import fehlgeschlagen: ${err.message}`);
    }
  }

  /* ---------------- Ereignisse (von app.js weitergeleitet) ---------------- */
  const actions = {
    'sub-group': (el) => { state.sub.group = el.dataset.group; render(); },
    'sub-add': () => openDialog(),
    'sub-edit': (el) => openDialog(find(el.dataset.id)),
    'sub-delete': (el) => {
      const s = find(el.dataset.id);
      if (!s) return;
      const reset = isOverride(s);
      if (!confirm(reset ? `„${s.name}“ auf die Katalogwerte zurücksetzen?` : `„${s.name}“ löschen? Pflanzen mit dieser Erde behalten ihr Medium.`)) return;
      settings().custom = settings().custom.filter((c) => c.id !== s.id);
      save();
      render();
    },
    'sub-stock': (el) => { state.sub.stockEdit = el.dataset.id; render(); document.getElementById('sub-stock-input')?.focus(); },
    'sub-stock-cancel': () => { state.sub.stockEdit = null; render(); },
    'sub-import': (el) => el.closest('div').querySelector('input[type=file]').click(),
    'sub-export': () => downloadText(JSON.stringify({ version: 1, substrates: settings().custom }, null, 2), `growassistent-erden-${todayISO()}.json`),
    'sub-mix-preset': (el) => {
      const p = MIX_PRESETS[el.dataset.preset];
      if (!p) return;
      state.sub.mix.parts = p.parts.map(([n, v]) => [n, v]);
      state.sub.mixOpen = true;
      render();
    },
  };

  return {
    renderView, actions, submitDialog, importText, find, ofPlant, plantOptions, catalog,
    saveStock(form) {
      const raw = String(new FormData(form).get('stock') ?? '').trim().replace(',', '.');
      const st = settings();
      st.stock ??= {};
      if (raw === '') delete st.stock[form.dataset.id];
      else if (Number.isFinite(Number(raw)) && Number(raw) >= 0) st.stock[form.dataset.id] = Number(raw);
      else return;
      state.sub.stockEdit = null;
      save();
      render();
    },
    /**
     * Beim Einpflanzen/Umtopfen: Topfvolumen vom Vorrat abziehen (nur wenn ein Vorrat erfasst ist).
     * Ergebnis { used, left, short } oder null; `short` = Vorrat reichte nicht (er wird dann auf 0 gesetzt).
     */
    consume(id, liters) {
      const st = settings();
      const have = st.stock?.[id];
      if (have == null || !(liters > 0)) return null;
      const left = Math.max(0, Math.round((have - liters) * 10) / 10);
      st.stock[id] = left;
      return { used: liters, left, short: have < liters };
    },
    change(el) {
      if (el.dataset.change === 'sub-medium') { state.sub.medium = el.value; render(); return true; }
      if (el.dataset.change === 'sub-import' && el.files[0]) { el.files[0].text().then(importText); el.value = ''; return true; }
      return false;
    },
    input(el) {
      if (el.dataset.input === 'sub-search') { state.sub.query = el.value; $('#sub-grid').innerHTML = grid(); lucide.createIcons(); return true; }
      if (el.dataset.input === 'sub-mix') { readMix(); return true; }
      return false;
    },
  };
}
