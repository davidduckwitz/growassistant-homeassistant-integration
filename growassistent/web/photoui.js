/**
 * photoui.js – Foto-Tagebuch (Reiter „Fotos“ in der Pflanze): Fotos hinzufügen, Raster, Vergleich zweier Tage und
 * Zeitraffer-Player. Die Fotos liegen in der Datenbank der Desktop-App (Rust: photo_*), nicht im Backup.
 *
 * Zustand: state.photoUI = { plantId, list, loading, error, cmpA, cmpB, idx, playing, speed }
 */
import { isDesktop, photoAdd, photoList, photoDelete, cameraFrame } from './platform.js';
import { normalizeAutoPhoto, autoPhotoDue, autoPhotoId, AUTO_NOTE, AUTO_WINDOW_MIN } from './autophoto.js';

const MAX_EDGE = 1280;
const fmtDate = (iso) => iso.split('-').reverse().join('.');

export function createPhotoUI({ state, esc, icon, rerenderDetail, newId, todayISO, weekOf, save = () => {}, isActive = () => true, canUse = () => true }) {
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const btn = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
  const primary = 'inline-flex items-center gap-1.5 rounded-lg bg-leaf-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-leaf-700 disabled:opacity-50';
  const st = state.photoUI;
  let timer = null;

  const stop = () => { if (timer) { clearInterval(timer); timer = null; } st.playing = false; };

  async function load(plantId) {
    stop();
    Object.assign(st, { plantId, list: [], loading: true, error: null, cmpA: null, cmpB: null, idx: 0 });
    try {
      st.list = await photoList(plantId);
      const n = st.list.length;
      st.cmpA = n ? st.list[0].id : null;
      st.cmpB = n > 1 ? st.list[n - 1].id : null;
      st.idx = 0;
    } catch (err) {
      st.error = String(err?.message ?? err);
    }
    st.loading = false;
    rerenderDetail();
  }

  /** Bild (Datei oder Data-URL) auf MAX_EDGE verkleinern und als JPEG-Data-URL liefern. */
  function shrink(source) {
    return new Promise((resolve, reject) => {
      const isFile = typeof source !== 'string';
      const url = isFile ? URL.createObjectURL(source) : source;
      const done = () => { if (isFile) URL.revokeObjectURL(url); };
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        done();
        resolve(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => { done(); reject(new Error('Das Bild konnte nicht gelesen werden')); };
      img.src = url;
    });
  }

  /* ---------------- Auto-Modus: täglich um dieselbe Zeit ein Kamerabild ---------------- */
  const cameras = (plant) => {
    const all = state.devices.filter((d) => d.kind === 'camera');
    return [...all.filter((d) => d.locationId && d.locationId === plant.locationId), ...all.filter((d) => !d.locationId || d.locationId !== plant.locationId)];
  };
  const autoState = {}; // { [plantId]: { lastTry, error, busy } } – nicht gespeichert

  /** Kamerabild holen, verkleinern und als Foto speichern. auto = Tages-Foto des Auto-Modus (feste Id je Tag). */
  async function capture(plant, device, { auto = false } = {}) {
    const date = todayISO();
    const frame = await cameraFrame(device, false);
    if (typeof frame !== 'string' || !frame.startsWith('data:image/')) throw new Error('Die Kamera lieferte kein Bild');
    const data = await shrink(frame);
    await photoAdd({ plantId: plant.id, id: auto ? autoPhotoId(plant.id, date) : newId(), date, note: auto ? AUTO_NOTE : 'Kamera', data });
    return date;
  }

  async function snapNow(plantId) {
    const plant = state.plants.find((p) => p.id === plantId);
    const sel = document.querySelector('[data-form="photo-auto"] [name="deviceId"]');
    const device = state.devices.find((d) => d.id === (sel?.value || plant?.autoPhoto?.deviceId)) ?? cameras(plant ?? {})[0];
    if (!plant || !device) { alert('Keine Kamera gewählt.'); return; }
    const a = (autoState[plant.id] ??= {});
    a.busy = true; a.error = null; rerenderDetail();
    try { await capture(plant, device); } catch (err) { a.error = String(err?.message ?? err); }
    a.busy = false;
    await load(plant.id);
  }

  /** Alle ~30 s von app.js aufgerufen: nimmt fällige Auto-Fotos auf. */
  let ticking = false;
  async function tick() {
    if (!isDesktop || ticking || !canUse()) return;
    ticking = true;
    try {
      const now = new Date();
      const today = todayISO();
      for (const plant of state.plants) {
        const cfg = plant.autoPhoto;
        const a = (autoState[plant.id] ??= {});
        if (!autoPhotoDue(cfg, now, today, { germDate: plant.germDate, lastTryMs: a.lastTry ?? 0, active: isActive(plant) })) continue;
        const device = state.devices.find((d) => d.id === cfg.deviceId);
        a.lastTry = Date.now();
        try {
          if (!device) throw new Error('Die gewählte Kamera existiert nicht mehr');
          cfg.last = await capture(plant, device, { auto: true });
          a.error = null;
          save();
        } catch (err) {
          a.error = String(err?.message ?? err);
          if (/Höchstens/.test(a.error)) { cfg.enabled = false; save(); } // Foto-Limit erreicht: nicht jeden Tag neu versuchen
        }
        if (st.plantId === plant.id) await load(plant.id);
      }
    } finally { ticking = false; }
  }

  function autoPanel(plant) {
    const cams = cameras(plant);
    if (!cams.length) return '';
    const cfg = normalizeAutoPhoto(plant.autoPhoto) ?? { enabled: false, deviceId: '', time: '12:00', last: null };
    const a = autoState[plant.id] ?? {};
    const today = todayISO();
    const statusLine = a.busy ? 'Foto wird aufgenommen …'
      : a.error ? `<span class="text-red-700">Letzter Versuch fehlgeschlagen: ${esc(a.error)}</span>`
        : !cfg.enabled ? 'Auto-Modus ist aus.'
          : cfg.last === today ? `Heute um ${esc(cfg.time)} Uhr aufgenommen.`
            : `Nächstes Foto täglich um ${esc(cfg.time)} Uhr (die App muss laufen; verpasste Zeiten werden bis ${AUTO_WINDOW_MIN / 60} h danach nachgeholt).`;
    return `<form data-form="photo-auto" data-id="${esc(plant.id)}" class="rounded-xl border border-slate-200 p-4">
      <div class="flex flex-wrap items-center justify-between gap-2"><h3 class="flex items-center gap-2 text-sm font-semibold text-slate-900">${icon('camera', 'h-4 w-4')}Auto-Modus: tägliches Kamerafoto</h3>
        <label class="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="enabled" ${cfg.enabled ? 'checked' : ''} class="h-4 w-4 rounded border-slate-300 text-leaf-600">aktiv</label></div>
      <div class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label class="text-xs font-medium text-slate-600">Kamera<select name="deviceId" class="${field}">${cams.map((d) => `<option value="${esc(d.id)}" ${d.id === cfg.deviceId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>
        <label class="text-xs font-medium text-slate-600">Uhrzeit<input type="time" name="time" value="${esc(cfg.time)}" required class="${field}"></label>
        <div class="col-span-2 flex items-end gap-2 sm:col-span-1"><button class="${primary}">Speichern</button>
          <button type="button" data-action="photo-snap" data-id="${esc(plant.id)}" class="${btn}" ${a.busy ? 'disabled' : ''}>Jetzt aufnehmen</button></div>
      </div>
      <p class="mt-2 text-xs text-slate-500">${statusLine} Wähle eine Zeit, zu der das Licht an ist – gleiche Zeit und Perspektive ergeben den besten Zeitraffer. Die Fotos erscheinen unten in der Galerie (Notiz „${AUTO_NOTE}“) und im Zeitraffer.</p>
    </form>`;
  }

  const label = (plant, p) => `${fmtDate(p.date)} · Woche ${weekOf(plant, p.date)}${p.note ? ` · ${p.note}` : ''}`;
  const byId = (id) => st.list.find((p) => p.id === id);

  function section(plant) {
    if (!isDesktop) return '<p class="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Das Foto-Tagebuch gibt es nur in der Desktop-App (die Fotos liegen in deren Datenbank).</p>';
    if (st.plantId !== plant.id) { load(plant.id); return '<p class="py-6 text-center text-sm text-slate-500">Fotos werden geladen …</p>'; }
    if (st.loading) return '<p class="py-6 text-center text-sm text-slate-500">Fotos werden geladen …</p>';
    if (st.error) return `<p class="rounded-xl bg-red-50 p-4 text-sm text-red-800">${esc(st.error)}</p>`;
    const list = st.list;
    const A = byId(st.cmpA);
    const B = byId(st.cmpB);
    const opts = (sel) => list.map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(fmtDate(p.date))} · Woche ${weekOf(plant, p.date)}</option>`).join('');
    const cur = list[Math.min(st.idx, list.length - 1)];
    return `<div class="space-y-5">
      ${autoPanel(plant)}
      <form data-form="photo-add" data-id="${esc(plant.id)}" class="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-4">
        <label class="text-xs font-medium text-slate-600">Datum<input type="date" name="date" value="${todayISO()}" max="${todayISO()}" min="${esc(plant.germDate)}" required class="${field}"></label>
        <label class="col-span-2 text-xs font-medium text-slate-600">Notiz (optional)<input name="note" maxlength="200" class="${field}"></label>
        <label class="text-xs font-medium text-slate-600">Foto<input type="file" name="file" accept="image/*" required class="${field} !py-1"></label>
        <div class="col-span-2 sm:col-span-4"><button class="${primary}">${icon('camera', 'h-4 w-4')}Foto hinzufügen</button>
          <span class="ml-2 text-xs text-slate-500">Wird auf ${MAX_EDGE} px verkleinert und in der App-Datenbank gespeichert (nicht im Backup).</span></div>
      </form>
      ${list.length ? `
      <div><div class="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 class="text-sm font-semibold text-slate-900">Zeitraffer</h3>
        <div class="flex items-center gap-2 text-xs text-slate-600">
          <button data-action="photo-play" class="${btn} !px-2 !py-1">${icon(st.playing ? 'pause' : 'play', 'h-4 w-4')}${st.playing ? 'Pause' : 'Abspielen'}</button>
          <label>Tempo <select data-change="photo-speed" class="rounded border border-slate-300 px-1 py-0.5">${[[1200, 'langsam'], [600, 'normal'], [250, 'schnell']].map(([ms, l]) => `<option value="${ms}" ${st.speed === ms ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div></div>
        <figure class="overflow-hidden rounded-xl bg-slate-900"><img id="photo-player" src="${esc(cur.data)}" alt="Foto vom ${esc(fmtDate(cur.date))}" class="mx-auto max-h-80 w-auto"><figcaption id="photo-player-cap" class="bg-slate-800 px-3 py-1.5 text-xs text-slate-200">${esc(label(plant, cur))}</figcaption></figure>
        <input type="range" min="0" max="${list.length - 1}" value="${Math.min(st.idx, list.length - 1)}" data-input="photo-seek" class="mt-2 w-full" aria-label="Foto wählen"></div>
      ${list.length > 1 ? `<div><h3 class="mb-2 text-sm font-semibold text-slate-900">Vergleich</h3>
        <div class="mb-2 grid grid-cols-2 gap-3"><select data-change="photo-cmp-a" class="${field} !mt-0">${opts(st.cmpA)}</select><select data-change="photo-cmp-b" class="${field} !mt-0">${opts(st.cmpB)}</select></div>
        <div class="grid grid-cols-2 gap-3">${[A, B].map((p) => (p ? `<figure><img src="${esc(p.data)}" alt="Foto vom ${esc(fmtDate(p.date))}" class="w-full rounded-lg"><figcaption class="mt-1 text-xs text-slate-500">${esc(label(plant, p))}</figcaption></figure>` : '<div></div>')).join('')}</div></div>` : ''}
      <div><h3 class="mb-2 text-sm font-semibold text-slate-900">Alle Fotos (${list.length})</h3>
        <div class="grid grid-cols-3 gap-2 sm:grid-cols-4">${[...list].reverse().map((p) => `<figure class="group relative"><img src="${esc(p.data)}" alt="Foto vom ${esc(fmtDate(p.date))}" loading="lazy" class="aspect-square w-full rounded-lg object-cover">
          <figcaption class="mt-0.5 truncate text-[11px] text-slate-500" title="${esc(label(plant, p))}">${esc(fmtDate(p.date))}</figcaption>
          <button data-action="photo-delete" data-id="${esc(p.id)}" aria-label="Foto löschen" class="absolute right-1 top-1 rounded bg-white/90 p-1 text-red-600 opacity-0 shadow group-hover:opacity-100 focus:opacity-100">${icon('trash-2', 'h-3.5 w-3.5')}</button></figure>`).join('')}</div></div>`
      : '<p class="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">Noch keine Fotos. Fotografiere die Pflanze regelmäßig (z. B. wöchentlich vom gleichen Standpunkt) – daraus entsteht der Zeitraffer.</p>'}
    </div>`;
  }

  function showFrame(plant) {
    const p = st.list[st.idx];
    const img = document.getElementById('photo-player');
    if (!p || !img) return;
    img.src = p.data;
    const cap = document.getElementById('photo-player-cap');
    if (cap) cap.textContent = label(plant, p);
    const seek = document.querySelector('[data-input="photo-seek"]');
    if (seek) seek.value = String(st.idx);
  }

  const plantNow = () => state.plants.find((p) => p.id === st.plantId);

  const actions = {
    'photo-play': () => {
      if (st.playing) { stop(); rerenderDetail(); return; }
      if (st.list.length < 2) return;
      st.playing = true;
      timer = setInterval(() => {
        const plant = plantNow();
        if (!plant || !document.getElementById('photo-player')) { stop(); return; }
        st.idx = (st.idx + 1) % st.list.length;
        showFrame(plant);
      }, st.speed);
      rerenderDetail();
    },
    'photo-snap': (el) => { snapNow(el.dataset.id); },
    'photo-delete': async (el) => {
      if (!confirm('Dieses Foto löschen?')) return;
      try { await photoDelete(el.dataset.id); } catch (err) { alert(String(err?.message ?? err)); return; }
      st.list = st.list.filter((p) => p.id !== el.dataset.id);
      st.idx = Math.min(st.idx, Math.max(0, st.list.length - 1));
      for (const k of ['cmpA', 'cmpB']) if (!byId(st[k])) st[k] = null;
      rerenderDetail();
    },
  };

  return {
    section, actions, stop, tick,
    /** Beim Verlassen des Reiters oder Schließen des Dialogs: Wiedergabe beenden. */
    leave() { stop(); },
    /** Dialog zu: Wiedergabe beenden und die Bilder aus dem Speicher nehmen. */
    reset() { stop(); Object.assign(st, { plantId: null, list: [], cmpA: null, cmpB: null, idx: 0 }); },
    async submit(kind, form) {
      if (kind === 'photo-auto') {
        const plant = state.plants.find((p) => p.id === form.dataset.id);
        if (!plant) return true;
        const fd = new FormData(form);
        const cfg = normalizeAutoPhoto({ enabled: fd.has('enabled'), deviceId: fd.get('deviceId'), time: fd.get('time'), last: plant.autoPhoto?.last });
        if (cfg.enabled && !state.devices.some((d) => d.id === cfg.deviceId && d.kind === 'camera')) { alert('Bitte eine Kamera wählen.'); return true; }
        // Zeit oder Kamera geändert: heute noch einmal zulassen
        if (plant.autoPhoto && (plant.autoPhoto.time !== cfg.time || plant.autoPhoto.deviceId !== cfg.deviceId)) cfg.last = null;
        plant.autoPhoto = cfg;
        (autoState[plant.id] ??= {}).lastTry = 0;
        save();
        rerenderDetail();
        return true;
      }
      if (kind !== 'photo-add') return false;
      const plant = state.plants.find((p) => p.id === form.dataset.id);
      const fd = new FormData(form);
      const file = fd.get('file');
      if (!plant || !(file instanceof File) || !file.size) return true;
      try {
        const data = await shrink(file);
        await photoAdd({ plantId: plant.id, id: newId(), date: String(fd.get('date')), note: String(fd.get('note') ?? '').trim(), data });
        await load(plant.id);
      } catch (err) {
        alert(`Foto konnte nicht gespeichert werden: ${err?.message ?? err}`);
      }
      return true;
    },
    change(el) {
      const k = el.dataset.change;
      if (k === 'photo-speed') { st.speed = Number(el.value); if (st.playing) { stop(); actions['photo-play'](); } return true; }
      if (k === 'photo-cmp-a') { st.cmpA = el.value; rerenderDetail(); return true; }
      if (k === 'photo-cmp-b') { st.cmpB = el.value; rerenderDetail(); return true; }
      return false;
    },
    input(el) {
      if (el.dataset.input !== 'photo-seek') return false;
      st.idx = Number(el.value);
      const plant = plantNow();
      if (plant) showFrame(plant);
      return true;
    },
  };
}
