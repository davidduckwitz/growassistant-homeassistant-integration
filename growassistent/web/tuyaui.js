/**
 * tuyaui.js – Import-Dialog für Geräte aus dem Tuya-Konto (Tuya Cloud, LSC Smart Connect, Smart Life).
 * Liest die Geräteliste über den Desktop-Hub; Mehrfachsteckdosen werden je Kanal zu einem eigenen Gerät.
 * Kameras werden mit Konto-ID (uid) importiert; der Livestream läuft über go2rtc (siehe streams.rs).
 */
const PLUG_CHANNEL = /^switch_(\d+)$/;

/** Aus der Geräteliste die importierbaren Einträge bauen (eine Zeile je Gerät bzw. Schalter-Kanal). */
export function buildTuyaItems(list, existing) {
  const have = new Set(existing.filter((d) => d.driver === 'tuya').map((d) => `${d.config?.deviceId}|${d.config?.switchCode ?? ''}`));
  const items = [];
  let cameras = 0;
  let unknown = 0;
  for (const d of list) {
    if (!d.kind) { unknown++; continue; }
    const base = { product: d.product, online: d.online, kind: d.kind, category: d.category, uid: d.uid ?? '' };
    if (d.kind === 'camera') cameras++;
    if (d.kind === 'plug' && d.channels?.length > 1) {
      for (const code of d.channels) {
        const n = code.match(PLUG_CHANNEL)?.[1] ?? code;
        items.push({ ...base, key: `${d.id}|${code}`, deviceId: d.id, switchCode: code, name: `${d.name} ${n}` });
      }
    } else {
      items.push({ ...base, key: `${d.id}|`, deviceId: d.id, switchCode: '', name: d.name });
    }
  }
  for (const it of items) { it.already = have.has(it.key); it.selected = !it.already; }
  return { items, cameras, unknown };
}

export function createTuyaUI({ state, esc, icon, kinds, listDevices, add, locationOptions }) {
  let source = 'cloud';
  const st = () => (state.tuyaImport ??= { loading: false, items: [] });
  const field = 'rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs';
  const chosen = () => st().items.filter((i) => i.selected && !i.already);

  async function open(from = 'cloud') {
    source = from;
    state.tuyaImport = { loading: true, items: [] };
    document.querySelector('#dialog-tuya-import').showModal();
    render();
    try {
      const list = await listDevices(source);
      const { items, cameras, unknown } = buildTuyaItems(list, state.devices);
      const first = state.locations[0]?.id ?? '';
      for (const it of items) it.locationId = first;
      state.tuyaImport = { loading: false, items, cameras, unknown, total: list.length };
    } catch (err) {
      state.tuyaImport = { loading: false, items: [], error: String(err?.message ?? err) };
    }
    render();
  }

  function render() {
    const s = st();
    let body;
    if (s.loading) body = `<p class="flex items-center gap-2 py-10 text-sm text-slate-500">${icon('loader-circle', 'h-4 w-4 animate-spin')}Lese Geräte aus dem Tuya-Konto …</p>`;
    else if (s.error) body = `<p class="rounded-lg bg-red-50 p-3 text-sm text-red-800">${esc(s.error)}</p>
      <p class="mt-2 text-xs text-slate-500">Tipp: Im Tuya-IoT-Projekt muss unter „Geräte → App-Konto verknüpfen“ dein Smart-Life- bzw. LSC-Konto stehen.</p>`;
    else if (!s.items.length) body = `<p class="py-10 text-center text-sm text-slate-500">Keine passenden Geräte gefunden${s.total ? ` (${s.total} im Konto, aber keine Steckdose, Sensor oder Kamera)` : ''}.</p>`;
    else {
      const n = chosen().length;
      body = `<div class="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <button type="button" data-action="tuya-select-all" data-value="1" class="rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50">Alle auswählen</button>
          <button type="button" data-action="tuya-select-all" data-value="0" class="rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50">Keine</button>
          <span class="text-slate-500">${s.items.length} Geräte${s.cameras ? ` · davon ${s.cameras} Kamera${s.cameras > 1 ? 's' : ''}` : ''}${s.unknown ? ` · ${s.unknown} nicht unterstützt` : ''}</span>
        </div>
        <ul class="max-h-[55vh] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
        ${s.items.map((it, i) => `<li class="flex flex-wrap items-start gap-3 p-3 ${it.already ? 'opacity-50' : ''}">
            <input type="checkbox" data-change="tuya-select" data-index="${i}" ${it.selected ? 'checked' : ''} ${it.already ? 'disabled' : ''} class="mt-1 h-4 w-4 rounded border-slate-300 text-leaf-600">
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium text-slate-900">${esc(it.name)} ${it.already ? '<span class="text-xs font-normal text-slate-500">· bereits importiert</span>' : ''}</p>
              <p class="truncate text-xs text-slate-500">${esc(it.product || it.category || '–')} · ${it.online ? 'online' : '<span class="text-amber-700">offline</span>'}</p>
            </div>
            <div class="flex gap-2">
              <select data-change="tuya-kind" data-index="${i}" class="${field}" ${it.already ? 'disabled' : ''}>${(it.kind === 'camera' ? ['camera'] : ['sensor', 'plug']).map((k) => `<option value="${k}" ${k === it.kind ? 'selected' : ''}>${kinds[k].label}</option>`).join('')}</select>
              <select data-change="tuya-location" data-index="${i}" class="${field}" ${it.already ? 'disabled' : ''}>${locationOptions(it.locationId)}</select>
            </div>
          </li>`).join('')}
        </ul>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" data-action="close-dialog" class="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Abbrechen</button>
          <button type="button" data-action="tuya-import-run" ${n ? '' : 'disabled'} class="rounded-lg bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700 disabled:opacity-40">${n} Gerät${n === 1 ? '' : 'e'} importieren</button>
        </div>`;
    }
    document.querySelector('#tuya-import-content').innerHTML = body;
    window.lucide?.createIcons();
  }

  function run() {
    add(chosen().map((it) => ({
      name: it.name, kind: it.kind, locationId: it.locationId || null,
      config: {
        deviceId: it.deviceId,
        ...(it.switchCode ? { switchCode: it.switchCode } : {}),
        ...(source === 'share' ? { source: 'share' } : {}),
        ...(it.kind === 'camera' ? { uid: it.uid, mode: source === 'share' ? 'share' : 'cloud' } : {}),
      },
    })));
    document.querySelector('#dialog-tuya-import').close();
  }

  const actions = {
    'tuya-import': () => open('cloud'),
    'tuya-import-share': () => open('share'),
    'tuya-select-all': (el) => { for (const it of st().items) if (!it.already) it.selected = el.dataset.value === '1'; render(); },
    'tuya-import-run': () => run(),
  };

  /** Änderungen in der Liste; `true`, wenn das Element hierher gehörte. */
  function handleChange(el) {
    const it = st().items[Number(el.dataset.index)];
    if (!it) return false;
    if (el.dataset.change === 'tuya-select') it.selected = el.checked;
    else if (el.dataset.change === 'tuya-location') it.locationId = el.value;
    else if (el.dataset.change === 'tuya-kind') it.kind = el.value;
    else return false;
    render();
    return true;
  }

  return { actions, handleChange, open };
}
