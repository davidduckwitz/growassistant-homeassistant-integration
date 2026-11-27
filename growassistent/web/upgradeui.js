/**
 * upgradeui.js – Oberfläche des Lizenzsystems: Reiter „Upgrade“ (Lizenzdaten, Key eingeben, Shop,
 * Stufen-Vergleich), Sperr-Hinweise („Nur in der XXX-Version verfügbar“) und die Admin-Werkzeuge
 * (Stufe simulieren, Zuordnung Funktion → Stufe ändern und exportieren).
 *
 * Wie hubui.js kennt das Modul die App nur über die übergebenen Hilfen – kein Importkreis mit app.js.
 * Die Regeln selbst (Matrix, can, requiredTier) stehen in license.js und sind getestet.
 */
import { isDesktop, licenseGet, licenseActivate, licenseExport, licenseRemove, licenseSetPreview, licenseSetOverrides, openTextFile } from './platform.js';
import { tierRank, tierName, requiredTier, can as matrixCan, lockedText, licenseView } from './license.js';

export const SHOP_URL = 'https://www.davidduckwitz.de/shop/software/grow-assistant-windows/';

const fmtDate = (secs) => new Date(secs * 1000).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function createUpgradeUI({ esc, icon, rerender, goUpgrade, downloadText }) {
  const st = { matrix: null, info: null, busy: false, msg: null };

  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const btn = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50';
  const primary = 'inline-flex items-center gap-1.5 rounded-lg bg-leaf-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-leaf-700 disabled:opacity-50';
  const card = (ic, title, intro, body) => `<section class="rounded-2xl border border-slate-200 bg-white p-5">
    <div class="flex items-start gap-3">
      <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">${icon(ic, 'h-5 w-5')}</span>
      <div class="min-w-0 flex-1"><h2 class="font-semibold text-slate-900">${title}</h2><p class="text-sm text-slate-500">${intro}</p></div>
    </div>
    <div class="mt-4">${body}</div>
  </section>`;

  /** Aktive Überschreibungen der Zuordnung (nur Admin). */
  const overrides = () => (st.info?.realTier === 'admin' ? st.info.overrides ?? {} : {});

  /* ---------------- Laden ---------------- */
  async function load() {
    try {
      const res = await fetch('data/license-features.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      st.matrix = await res.json();
    } catch (err) {
      console.warn('Lizenz-Matrix konnte nicht geladen werden:', err);
    }
    await refresh();
  }

  async function refresh() {
    try {
      st.info = await licenseGet();
    } catch (err) {
      console.warn('Lizenz konnte nicht gelesen werden:', err);
      st.info = { tier: 'free', realTier: '' };
    }
  }

  /* ---------------- Abfragen ---------------- */
  const ready = () => !!(st.matrix && st.info);

  /** Darf die aktuelle Stufe die Funktion nutzen? Solange nichts geladen ist, wird nichts gesperrt (kein Flackern). */
  function can(feature) {
    if (!ready()) return true;
    return matrixCan(st.matrix, st.info.tier, feature, overrides());
  }

  const needText = (feature) => (ready() ? lockedText(st.matrix, feature, overrides()) : '');

  /** Hinweisblock statt gesperrtem Inhalt. */
  function locked(feature, { compact = false } = {}) {
    const text = needText(feature);
    const name = st.matrix?.features[feature]?.name ?? 'Diese Funktion';
    return `<div class="mx-auto ${compact ? '' : 'max-w-xl py-10'} text-center">
      <div class="rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <span class="mx-auto grid h-11 w-11 place-items-center rounded-full bg-amber-100 text-amber-700">${icon('lock', 'h-5 w-5')}</span>
        <h2 class="mt-3 font-semibold text-slate-900">${esc(name)}</h2>
        <p class="mt-1 text-sm text-amber-900">${esc(text)}</p>
        <button data-action="nav" data-view="upgrade" class="${primary} mt-4">${icon('rocket', 'h-4 w-4')}Upgrade ansehen</button>
      </div>
    </div>`;
  }

  /** Gesperrte Einstellungs-Karte (kleiner als der Vollbild-Hinweis). */
  const lockedCard = (feature) => `<section class="rounded-2xl border border-amber-200 bg-amber-50 p-5">
    <div class="flex items-start gap-3">
      <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700">${icon('lock', 'h-5 w-5')}</span>
      <div class="min-w-0 flex-1"><h2 class="font-semibold text-slate-900">${esc(st.matrix?.features[feature]?.name ?? '')}</h2>
        <p class="text-sm text-amber-900">${esc(needText(feature))}</p></div>
      <button data-action="nav" data-view="upgrade" class="${btn} shrink-0">Upgrade</button>
    </div></section>`;

  /** Prüft vor einer Aktion; sonst Hinweis mit Angebot, zum Upgrade-Reiter zu wechseln. */
  function guard(feature) {
    if (can(feature)) return true;
    if (confirm(`${needText(feature)}.\n\nZum Reiter „Upgrade“ wechseln?`)) goUpgrade();
    return false;
  }

  /** Schloss-Symbole an Menüpunkten, deren Funktion gesperrt ist (`featureOf`: Ansicht → Funktions-ID). */
  function markNav(featureOf) {
    document.querySelectorAll('.nav-btn').forEach((b) => {
      b.querySelector('.lock-mark')?.remove();
      const f = featureOf[b.dataset.view];
      if (f && !can(f)) b.insertAdjacentHTML('beforeend', `<span class="lock-mark ml-auto text-leaf-100/50" title="${esc(needText(f))}">${icon('lock', 'h-3.5 w-3.5')}</span>`);
    });
  }

  /* ---------------- Reiter „Upgrade“ ---------------- */
  function renderView() {
    if (!ready()) return `<p class="text-sm text-slate-500">Lizenz wird geladen …</p>`;
    const m = st.matrix;
    const v = licenseView(m, st.info);
    const badgeColor = { free: 'bg-slate-100 text-slate-700', light: 'bg-sky-100 text-sky-800', full: 'bg-leaf-100 text-leaf-800', admin: 'bg-violet-100 text-violet-800' }[v.tier] ?? 'bg-slate-100 text-slate-700';
    const realIsAdmin = st.info.realTier === 'admin';

    const rows = [
      ['Stufe', `<span class="rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeColor}">${esc(v.tierName)}</span>${realIsAdmin && st.info.preview ? ' <span class="text-xs text-slate-500">(Vorschau – Lizenz ist Admin)</span>' : ''}`],
      v.name && ['Lizenziert für', esc(v.name)],
      v.email && ['E-Mail', esc(v.email)],
      v.id && ['Lizenz-ID', `<span class="font-mono text-xs">${esc(v.id)}</span>`],
      ['Gültig bis', v.expires ? `${fmtDate(v.expires)}${v.expired ? ' <span class="font-semibold text-red-700">(abgelaufen)</span>' : ''}` : st.info.hasKey ? 'unbegrenzt' : '–'],
    ].filter(Boolean);

    const msg = st.msg ? `<p class="mt-2 text-sm ${st.msg.ok ? 'text-leaf-700' : 'text-red-700'}">${esc(st.msg.text)}</p>` : '';
    const keyForm = isDesktop ? `
      <form data-form="license-activate" class="mt-4 space-y-2">
        <label class="block text-xs font-medium text-slate-600">Lizenzschlüssel
          <textarea name="key" rows="3" required spellcheck="false" placeholder="GROW-XXXXX-XXXXX-…" class="${field} font-mono text-xs"></textarea></label>
        <div class="flex flex-wrap gap-2">
          <button class="${primary}" ${st.busy ? 'disabled' : ''}>${icon('key-round', 'h-4 w-4')}Aktivieren</button>
          <button type="button" data-action="license-import" class="${btn}">${icon('folder-open', 'h-4 w-4')}Aus Datei importieren</button>
          ${st.info.hasKey ? `<button type="button" data-action="license-export" class="${btn}">${icon('download', 'h-4 w-4')}Lizenz exportieren</button>
          <button type="button" data-action="license-remove" class="${btn}">${icon('trash-2', 'h-4 w-4')}Lizenz entfernen</button>` : ''}
        </div>${msg}
        <p class="text-xs text-slate-500">Eine exportierte Lizenzdatei (.lic) kannst du auf einem anderen Rechner importieren, z. B. nach einer Neuinstallation. Den Schlüssel selbst kannst du auch oben einfügen.</p>
      </form>` : `<p class="mt-4 text-sm text-slate-500">Die Lizenz wird am Desktop eingegeben. Dieses Gerät nutzt die Stufe des Desktop-Hubs.</p>`;

    return `<div class="mx-auto max-w-3xl space-y-5">
      ${card('badge-check', 'Deine Lizenz', 'Aktuelle Stufe und Lizenzdaten.', `
        <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">${rows.map(([k, val]) => `<dt class="text-slate-500">${k}</dt><dd class="text-slate-900">${val}</dd>`).join('')}</dl>
        ${keyForm}`)}

      ${card('shopping-cart', 'Upgrade kaufen', 'Mehr Funktionen mit Light oder Full. Nach dem Kauf erhältst du einen Lizenzschlüssel per E-Mail.', `
        <a href="${SHOP_URL}" target="_blank" rel="noopener noreferrer" class="${primary}">${icon('external-link', 'h-4 w-4')}Zum Shop</a>`)}

      ${card('list-checks', 'Was ist in welcher Stufe enthalten?', 'Dein Stand ist hervorgehoben.', compareTable(m, v.tier))}

      ${realIsAdmin ? adminCard(m) : ''}
    </div>`;
  }

  function compareTable(m, current) {
    const tiers = m.tiers.filter((t) => t.id !== 'admin');
    const feats = Object.entries(m.features).filter(([, f]) => f.min !== 'admin');
    const head = tiers.map((t) => `<th class="px-3 py-2 text-center font-semibold ${t.id === current ? 'bg-leaf-50 text-leaf-800' : 'text-slate-600'}">${esc(t.name)}</th>`).join('');
    const body = feats.map(([id, f]) => {
      const need = tierRank(m, requiredTier(m, id, overrides()));
      return `<tr class="border-t border-slate-100"><td class="py-1.5 pr-3 text-slate-800">${esc(f.name)}</td>${tiers.map((t, i) => `<td class="px-3 py-1.5 text-center ${t.id === current ? 'bg-leaf-50' : ''}">${i >= need ? `<span class="text-leaf-600">${icon('check', 'inline h-4 w-4')}</span>` : '<span class="text-slate-300">–</span>'}</td>`).join('')}</tr>`;
    }).join('');
    return `<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function adminCard(m) {
    const o = st.info.overrides ?? {};
    const tierOptions = (sel) => m.tiers.filter((t) => t.id !== 'admin').map((t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
    const rows = Object.entries(m.features).filter(([, f]) => f.min !== 'admin').map(([id, f]) => {
      const cur = o[id] ?? f.min;
      return `<tr class="border-t border-slate-100"><td class="py-1.5 pr-3">${esc(f.name)}${o[id] && o[id] !== f.min ? ' <span class="text-xs text-amber-700">(geändert)</span>' : ''}</td>
        <td class="py-1.5"><select data-change="license-override" data-feature="${id}" class="${field} mt-0 w-32">${tierOptions(cur)}</select></td></tr>`;
    }).join('');
    return card('wrench', 'Entwickler: Stufen testen & zuordnen', 'Nur mit Admin-Schlüssel sichtbar. Gilt nur für diese Installation; „Exportieren“ liefert die Datei für die Auslieferung.', `
      <label class="block text-xs font-medium text-slate-600">App so anzeigen, als wäre die Lizenz …
        <select data-change="license-preview" class="${field} w-48">
          <option value="">Admin (alles frei)</option>
          ${tierOptions(st.info.preview ?? '')}
        </select></label>
      <table class="mt-4 w-full text-sm"><thead><tr><th class="text-left text-xs font-medium text-slate-500">Funktion</th><th class="text-left text-xs font-medium text-slate-500">Ab Stufe</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="mt-4 flex flex-wrap gap-2">
        <button data-action="license-export-matrix" class="${btn}">${icon('download', 'h-4 w-4')}Zuordnung exportieren (license-features.json)</button>
        <button data-action="license-reset-overrides" class="${btn}">Zurücksetzen</button>
      </div>
      <p class="mt-2 text-xs text-slate-500">Die exportierte Datei ersetzt <code>web/data/license-features.json</code> im Projekt (die Rust-Seite bettet dieselbe Datei ein).</p>`);
  }

  /* ---------------- Aktionen ---------------- */
  async function run(fn, okText) {
    st.busy = true;
    try {
      st.info = await fn();
      st.msg = okText ? { ok: true, text: okText } : null;
    } catch (err) {
      st.msg = { ok: false, text: String(err?.message ?? err) };
    }
    st.busy = false;
    rerender();
  }

  const actions = {
    'license-export': async () => {
      try {
        await downloadText(await licenseExport(), 'growassistent-lizenz.lic', 'text/plain');
        st.msg = null;
      } catch (err) {
        st.msg = { ok: false, text: String(err?.message ?? err) };
      }
      rerender();
    },
    'license-import': async () => {
      let file;
      try {
        file = await openTextFile(['lic', 'txt', 'json']);
      } catch (err) {
        st.msg = { ok: false, text: `Datei konnte nicht geöffnet werden: ${err?.message ?? err}` };
        rerender();
        return;
      }
      if (file) run(() => licenseActivate(file.content), `Lizenz aus „${file.name}“ importiert und aktiviert.`);
    },
    'license-remove': () => {
      if (confirm('Lizenz von diesem Gerät entfernen? Die App läuft danach als Free-Version.')) run(licenseRemove, 'Lizenz entfernt.');
    },
    'license-reset-overrides': () => run(() => licenseSetOverrides({}), 'Zuordnung zurückgesetzt.'),
    'license-export-matrix': () => {
      const out = structuredClone(st.matrix);
      for (const [id, tier] of Object.entries(overrides())) if (out.features[id]) out.features[id].min = tier;
      downloadText(`${JSON.stringify(out, null, 2)}\n`, 'license-features.json');
    },
  };

  function change(el) {
    if (el.dataset.change === 'license-preview') {
      run(() => licenseSetPreview(el.value || null));
      return true;
    }
    if (el.dataset.change === 'license-override') {
      // Nur Abweichungen von der ausgelieferten Matrix speichern
      const next = { ...(st.info.overrides ?? {}) };
      const base = st.matrix.features[el.dataset.feature]?.min;
      if (el.value === base) delete next[el.dataset.feature]; else next[el.dataset.feature] = el.value;
      run(() => licenseSetOverrides(next));
      return true;
    }
    return false;
  }

  function submit(kind, form) {
    if (kind !== 'license-activate') return false;
    const key = new FormData(form).get('key');
    run(() => licenseActivate(String(key ?? '')), 'Lizenz aktiviert. Vielen Dank!');
    return true;
  }

  return { load, refresh, can, locked, lockedCard, guard, markNav, renderView, actions, change, submit, tierName: (id) => (st.matrix ? tierName(st.matrix, id) : id) };
}
