/**
 * harvestui.js – Oberfläche für Ernte, Trocknen/Curing, Kosten (Reiter „Ernte“ in der Pflanze) und die Ansicht „Ernten“
 * mit Anbau-Vergleich. Logik: harvest.js. Daten: plant.harvest, plant.costs, settings.costs.
 *
 * Die App liefert über `metrics(plant)` die abgeleiteten Werte (Dauer, Lampenleistung, Anteil, Strom) – so bleibt das Modul
 * unabhängig von Phasenplan und Orten.
 */
import {
  COST_FIELDS, normalizeHarvest, normalizeCosts, normalizeCostSettings, costSummary, yieldStats, dryingPlan, curingPlan, harvestRow, better,
} from './harvest.js';

const fmt = (v, d = 1) => (v == null ? '—' : Number(v).toLocaleString('de-DE', { maximumFractionDigits: d }));
const eur = (v) => (v == null ? '—' : `${Number(v).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const fmtDate = (iso) => iso.split('-').reverse().join('.');

export function createHarvestUI({ state, esc, icon, save, render, rerenderDetail, metrics, todayISO, strainName, mediumLabel }) {
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const btn = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50';
  const primary = 'inline-flex items-center gap-1.5 rounded-lg bg-leaf-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-leaf-700';
  const st = state.harvestUI;
  const costSettings = () => (state.settings.costs ??= normalizeCostSettings());
  const plantOf = (id) => state.plants.find((p) => p.id === id);
  const isCannabis = (p) => p.type === 'cannabis';

  /* ---------------- Reiter „Ernte“ in der Pflanze ---------------- */
  const stat = (label, value, sub = '') => `<div class="rounded-xl bg-slate-50 p-3"><p class="text-xs text-slate-500">${label}</p><p class="mt-0.5 font-semibold text-slate-900">${value}</p>${sub ? `<p class="text-xs text-slate-500">${sub}</p>` : ''}</div>`;
  const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '—');

  function harvestForm(plant) {
    const h = plant.harvest ?? {};
    const cannabis = isCannabis(plant);
    return `<form data-form="harvest" data-id="${esc(plant.id)}" class="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-3">
      <label class="text-xs font-medium text-slate-600">Erntedatum
        <input type="date" name="date" value="${esc(h.date ?? todayISO())}" min="${esc(plant.germDate)}" required class="${field}"></label>
      ${cannabis ? `<label class="text-xs font-medium text-slate-600">Frischgewicht (g)
        <input type="number" name="wetG" min="0" step="any" inputmode="decimal" value="${h.wetG ?? ''}" placeholder="optional" class="${field}"></label>` : ''}
      <label class="text-xs font-medium text-slate-600">${cannabis ? 'Trockengewicht (g)' : 'Erntemenge (g)'}
        <input type="number" name="dryG" min="0" step="any" inputmode="decimal" value="${h.dryG ?? ''}" placeholder="${cannabis ? 'nach dem Trocknen' : 'optional'}" class="${field}"></label>
      <label class="text-xs font-medium text-slate-600">Bewertung
        <select name="rating" class="${field}"><option value="">—</option>${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${h.rating === n ? 'selected' : ''}>${'★'.repeat(n)}</option>`).join('')}</select></label>
      <label class="col-span-2 text-xs font-medium text-slate-600 sm:col-span-${cannabis ? 2 : 1}">Notiz (Geschmack, Geruch, Probleme …)
        <input name="notes" maxlength="500" value="${esc(h.notes ?? '')}" class="${field}"></label>
      <div class="col-span-2 flex gap-2 sm:col-span-3"><button class="${primary}">${icon('check', 'h-4 w-4')}${plant.harvest ? 'Speichern' : 'Ernte eintragen'}</button>
        ${plant.harvest ? `<button type="button" data-action="harvest-cancel" class="${btn}">Abbrechen</button>` : ''}</div>
    </form>`;
  }

  function curingBox(plant) {
    const h = plant.harvest;
    const today = todayISO();
    const dry = dryingPlan(h.date, today);
    if (!h.curingStart) {
      return `<div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        <p class="flex items-center gap-1.5 font-semibold">${icon('wind', 'h-4 w-4')}Trocknen · Tag ${dry.day + 1}</p>
        <p class="mt-1 text-xs">${esc(dry.text)}</p>
        <p class="mt-1 text-xs text-amber-800">Richtwert: 7–14 Tage trocknen, dann ins Glas.</p>
        <button data-action="harvest-curing" data-id="${esc(plant.id)}" class="${btn} mt-2 !text-xs">${icon('package', 'h-3.5 w-3.5')}Heute ins Glas gefüllt (Curing starten)</button></div>`;
    }
    const c = curingPlan(h.curingStart, today);
    return `<div class="rounded-xl border border-leaf-200 bg-leaf-50 p-3 text-sm text-leaf-900">
      <p class="flex items-center gap-1.5 font-semibold">${icon('package', 'h-4 w-4')}Curing · Tag ${c.day + 1} (${c.stage})</p>
      <p class="mt-1 text-xs">${esc(c.burp)} · ${esc(c.humidity)}</p>
      <p class="mt-1 text-xs">${c.great ? 'Mindestens vier Wochen erreicht – bereit zum Genießen.' : c.ready ? `Konsumierbar; noch ${28 - c.day} Tage bis zu den empfohlenen vier Wochen.` : `Noch ${c.readyIn} Tage bis zur Mindest-Curingzeit von 14 Tagen.`}</p>
      <button data-action="harvest-curing-reset" data-id="${esc(plant.id)}" class="mt-1 text-xs underline">Curing zurücksetzen</button></div>`;
  }

  function costBox(plant) {
    const m = metrics(plant);
    const c = plant.costs ?? {};
    const price = costSettings().kwhPrice;
    const stats = yieldStats({ harvest: plant.harvest, watts: m.watts, areaM2: m.areaM2, potLiters: plant.potLiters, cycleDays: m.cycleDays });
    const sum = costSummary({ kwh: m.kwh, price, costs: normalizeCosts(c), grams: stats.grams });
    return `<div class="space-y-3"><h3 class="text-sm font-semibold text-slate-900">Kosten</h3>
      <form data-form="harvest-costs" data-id="${esc(plant.id)}" class="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-3">
        ${Object.entries(COST_FIELDS).map(([k, l]) => `<label class="text-xs font-medium text-slate-600">${l} (€)<input type="number" name="${k}" min="0" step="any" inputmode="decimal" value="${c[k] ?? ''}" class="${field}"></label>`).join('')}
        <label class="text-xs font-medium text-slate-600">Strompreis (€/kWh)<input type="number" name="kwhPrice" min="0" max="5" step="0.01" inputmode="decimal" value="${price}" class="${field}"></label>
        <div class="col-span-2 sm:col-span-3"><button class="${btn}">Kosten speichern</button></div>
      </form>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        ${stat('Strom', m.watts ? `${fmt(m.kwh)} kWh` : '—', m.watts ? `${eur(sum.electricity)}${m.share < 1 ? ` · Anteil ${fmt(m.share * 100, 0)} %` : ''}` : 'Lampe am Ort fehlt')}
        ${stat('Gesamtkosten', sum.total > 0 ? eur(sum.total) : '—')}
        ${stat('Kosten je g', sum.perGram != null ? eur(sum.perGram) : '—', stats.grams ? '' : 'erst nach der Ernte')}
        ${stat('Dauer', `${m.cycleDays} Tage`, plant.harvest ? 'bis zur Ernte' : 'bis heute')}
      </div>
      <p class="text-xs text-slate-500">Strom = Lampenleistung des Ortes × Lichtstunden der Phasen${m.share < 1 ? `, geteilt durch ${fmt(1 / m.share, 0)} Pflanzen unter dieser Lampe` : ''}. Lüfter, Klimagerät und Entfeuchter sind nicht eingerechnet.</p></div>`;
  }

  function section(plant) {
    const m = metrics(plant);
    const h = plant.harvest;
    const editing = st.editId === plant.id;
    if (!h || editing) {
      return `<div class="space-y-5">
        ${h ? '' : '<p class="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Noch keine Ernte eingetragen. Trag das Gewicht ein, sobald du geerntet bzw. getrocknet hast – daraus entstehen Kennzahlen, Kosten je Gramm und der Anbau-Vergleich.</p>'}
        ${harvestForm(plant)}${costBox(plant)}</div>`;
    }
    const stats = yieldStats({ harvest: h, watts: m.watts, areaM2: m.areaM2, potLiters: plant.potLiters, cycleDays: m.cycleDays });
    const grams = stats.grams;
    return `<div class="space-y-5">
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        ${stat('Ertrag', grams != null ? `${fmt(grams)} g` : '—', stats.basis ? `${stats.basis}` : 'kein Gewicht eingetragen')}
        ${stat('Trocken/Frisch', stats.dryRatio != null ? `${fmt(stats.dryRatio)} %` : '—', stats.dryRatio != null ? 'üblich 20–25 %' : '')}
        ${stat('g je Watt', stats.gPerWatt != null ? fmt(stats.gPerWatt, 2) : '—', m.watts ? `${m.watts} W` : 'Lampe am Ort fehlt')}
        ${stat('g je m²', stats.gPerM2 != null ? fmt(stats.gPerM2) : '—', m.areaM2 ? `${fmt(m.areaM2)} m²` : 'Fläche am Ort fehlt')}
        ${stat('g je Liter Topf', stats.gPerLiter != null ? fmt(stats.gPerLiter) : '—', plant.potLiters ? `${plant.potLiters} l` : '')}
        ${stat('g je Tag', stats.gPerDay != null ? fmt(stats.gPerDay, 2) : '—', `${m.cycleDays} Tage`)}
        ${stat('Geerntet', fmtDate(h.date))}
        ${stat('Bewertung', stars(h.rating))}
      </div>
      ${h.notes ? `<p class="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">${esc(h.notes)}</p>` : ''}
      ${isCannabis(plant) ? curingBox(plant) : ''}
      <div class="flex gap-2"><button data-action="harvest-edit" data-id="${esc(plant.id)}" class="${btn}">${icon('pencil', 'h-4 w-4')}Ernte bearbeiten</button>
        <button data-action="harvest-delete" data-id="${esc(plant.id)}" class="${btn} !text-red-600">${icon('trash-2', 'h-4 w-4')}Ernte löschen</button></div>
      ${costBox(plant)}</div>`;
  }

  /* ---------------- Ansicht „Ernten“ ---------------- */
  const rowsAll = () => state.plants.filter((p) => p.harvest).map((p) => {
    const m = metrics(p);
    return { plant: p, ...harvestRow({ plant: p, cycleDays: m.cycleDays, watts: m.watts, share: m.share, areaM2: m.areaM2, kwhPrice: costSettings().kwhPrice, kwh: m.kwh }), strain: strainName(p), medium: mediumLabel(p), potLiters: p.potLiters ?? null, loc: m.locName };
  }).sort((a, b) => b.date.localeCompare(a.date));

  function compare(a, b) {
    const hl = (k, lower = false) => better(a[k], b[k], lower);
    const lines = [
      ['Ertrag', 'grams', (r) => (r.grams != null ? `${fmt(r.grams)} g` : '—'), false],
      ['g je Watt', 'gPerWatt', (r) => fmt(r.gPerWatt, 2), false],
      ['g je Tag', 'gPerDay', (r) => fmt(r.gPerDay, 2), false],
      ['Dauer (Tage)', 'cycleDays', (r) => fmt(r.cycleDays, 0), true],
      ['Kosten gesamt', null, (r) => (r.cost.total > 0 ? eur(r.cost.total) : '—'), true, () => (a.cost.total > 0 && b.cost.total > 0 ? better(a.cost.total, b.cost.total, true) : null)],
      ['Kosten je g', null, (r) => eur(r.cost.perGram), true, () => better(a.cost.perGram, b.cost.perGram, true)],
      ['Bewertung', 'rating', (r) => stars(r.rating), false],
      ['Sorte', null, (r) => esc(r.strain || '—'), null],
      ['Erde', null, (r) => esc(r.medium || '—'), null],
      ['Topf', null, (r) => (r.potLiters ? `${fmt(r.potLiters)} l` : '—'), null],
      ['Ort · Lampe', null, (r) => `${esc(r.loc || '—')}${r.watts ? ` · ${r.watts} W` : ''}`, null],
    ];
    const cell = (win, side, text) => `<td class="px-3 py-1.5 ${win === side ? 'bg-leaf-50 font-semibold text-leaf-800' : 'text-slate-800'}">${text}</td>`;
    return `<div class="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table class="w-full text-left text-sm">
      <thead class="bg-slate-50 text-xs text-slate-500"><tr><th class="px-3 py-2 font-medium"></th><th class="px-3 py-2 font-medium">${esc(a.name)}</th><th class="px-3 py-2 font-medium">${esc(b.name)}</th></tr></thead>
      <tbody>${lines.map(([label, key, show, lower, fn]) => {
        const win = lower === null ? null : fn ? fn() : hl(key, lower);
        return `<tr class="border-t border-slate-100"><td class="px-3 py-1.5 text-xs text-slate-500">${label}</td>${cell(win, 'a', show(a))}${cell(win, 'b', show(b))}</tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function renderView() {
    const rows = rowsAll();
    if (!rows.length) {
      return `<div class="mx-auto max-w-xl py-10 text-center"><div class="rounded-2xl border border-slate-200 bg-white p-6">
        <span class="mx-auto grid h-11 w-11 place-items-center rounded-full bg-slate-100 text-slate-600">${icon('scale', 'h-5 w-5')}</span>
        <h2 class="mt-3 font-semibold text-slate-900">Noch keine Ernte erfasst</h2>
        <p class="mt-1 text-sm text-slate-600">Öffne eine Pflanze und trag im Reiter „Ernte“ das Gewicht ein. Hier erscheinen dann alle Ernten mit Kennzahlen, Kosten je Gramm und dem Vergleich.</p></div></div>`;
    }
    const sel = st.compare.filter((id) => rows.some((r) => r.id === id));
    const A = rows.find((r) => r.id === sel[0]);
    const B = rows.find((r) => r.id === sel[1]);
    const total = rows.reduce((s, r) => s + (r.grams ?? 0), 0);
    const withW = rows.filter((r) => r.gPerWatt != null);
    return `<div class="mx-auto max-w-4xl space-y-4">
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        ${stat('Ernten', rows.length)}${stat('Ertrag gesamt', `${fmt(total)} g`)}
        ${stat('Ø g je Watt', withW.length ? fmt(withW.reduce((s, r) => s + r.gPerWatt, 0) / withW.length, 2) : '—')}
        ${stat('Kosten gesamt', rows.some((r) => r.cost.total > 0) ? eur(rows.reduce((s, r) => s + r.cost.total, 0)) : '—')}</div>
      <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table class="w-full text-left text-sm">
        <thead class="bg-slate-50 text-xs text-slate-500"><tr><th class="px-3 py-2"><span class="sr-only">Vergleich</span></th><th class="px-3 py-2 font-medium">Pflanze</th><th class="px-3 py-2 font-medium">Geerntet</th><th class="px-3 py-2 font-medium">Dauer</th><th class="px-3 py-2 font-medium">Ertrag</th><th class="px-3 py-2 font-medium">g/W</th><th class="px-3 py-2 font-medium">€/g</th><th class="px-3 py-2 font-medium">★</th></tr></thead>
        <tbody>${rows.map((r) => `<tr class="border-t border-slate-100 ${sel.includes(r.id) ? 'bg-leaf-50' : ''}">
          <td class="px-3 py-1.5"><input type="checkbox" data-change="harvest-cmp" data-id="${esc(r.id)}" ${sel.includes(r.id) ? 'checked' : ''} aria-label="Zum Vergleich wählen"></td>
          <td class="px-3 py-1.5"><button data-action="open-detail" data-id="${esc(r.id)}" data-tab="harvest" class="font-medium text-slate-900 hover:underline">${esc(r.name)}</button>${r.strain ? `<span class="block text-xs text-slate-500">${esc(r.strain)}</span>` : ''}</td>
          <td class="px-3 py-1.5 text-slate-600">${fmtDate(r.date)}</td><td class="px-3 py-1.5 text-slate-600">${r.cycleDays} T.</td>
          <td class="px-3 py-1.5 font-semibold text-slate-900">${r.grams != null ? `${fmt(r.grams)} g` : '—'}</td><td class="px-3 py-1.5 text-slate-600">${fmt(r.gPerWatt, 2)}</td>
          <td class="px-3 py-1.5 text-slate-600">${r.cost.perGram != null ? eur(r.cost.perGram) : '—'}</td><td class="px-3 py-1.5 text-amber-500">${r.rating ? '★'.repeat(r.rating) : ''}</td></tr>`).join('')}</tbody></table></div>
      <h3 class="pt-2 text-sm font-semibold text-slate-900">Vergleich</h3>
      ${A && B ? compare(A, B) : `<p class="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Wähle in der Tabelle zwei Ernten (Haken links), um sie nebeneinander zu vergleichen.${rows.length < 2 ? ' Dafür brauchst du mindestens zwei Ernten.' : ''}</p>`}
      <p class="text-xs text-slate-400">Kennzahlen sind Richtwerte; g/W und Strom setzen die Lampe am Ort der Pflanze voraus.</p></div>`;
  }

  /* ---------------- Ereignisse ---------------- */
  const actions = {
    'harvest-edit': (el) => { st.editId = el.dataset.id; rerenderDetail(); },
    'harvest-cancel': () => { st.editId = null; rerenderDetail(); },
    'harvest-delete': (el) => {
      const p = plantOf(el.dataset.id);
      if (!p || !confirm(`Ernte von „${p.name}“ löschen? Die Kosten bleiben erhalten.`)) return;
      delete p.harvest;
      st.editId = null;
      save();
      rerenderDetail();
    },
    'harvest-curing': (el) => { const p = plantOf(el.dataset.id); if (p?.harvest) { p.harvest.curingStart = todayISO(); save(); rerenderDetail(); } },
    'harvest-curing-reset': (el) => { const p = plantOf(el.dataset.id); if (p?.harvest && confirm('Curing zurücksetzen?')) { delete p.harvest.curingStart; save(); rerenderDetail(); } },
  };

  return {
    section, renderView, actions,
    submit(kind, form) {
      const plant = plantOf(form.dataset.id);
      if (kind === 'harvest') {
        if (!plant) return true;
        const fd = new FormData(form);
        const raw = { date: fd.get('date'), wetG: fd.get('wetG'), dryG: fd.get('dryG'), rating: fd.get('rating'), notes: fd.get('notes'), curingStart: plant.harvest?.curingStart };
        const h = normalizeHarvest(raw);
        if (!h) { alert('Bitte ein gültiges Erntedatum wählen.'); return true; }
        if (h.date < plant.germDate) { alert('Das Erntedatum liegt vor dem Keimdatum.'); return true; }
        if (h.wetG != null && h.dryG != null && h.dryG > h.wetG) { alert('Das Trockengewicht kann nicht größer sein als das Frischgewicht.'); return true; }
        plant.harvest = h;
        st.editId = null;
        save();
        rerenderDetail();
        return true;
      }
      if (kind === 'harvest-costs') {
        if (!plant) return true;
        const fd = new FormData(form);
        const costs = normalizeCosts(Object.fromEntries(Object.keys(COST_FIELDS).map((k) => [k, fd.get(k)])));
        if (costs) plant.costs = costs; else delete plant.costs;
        state.settings.costs = normalizeCostSettings({ kwhPrice: fd.get('kwhPrice') });
        save();
        rerenderDetail();
        return true;
      }
      return false;
    },
    change(el) {
      if (el.dataset.change !== 'harvest-cmp') return false;
      const id = el.dataset.id;
      st.compare = el.checked ? [...st.compare.filter((x) => x !== id), id].slice(-2) : st.compare.filter((x) => x !== id);
      render();
      return true;
    },
  };
}
