/**
 * platform.js – Plattform-Schicht: Browser (localStorage), Desktop-Hub (Tauri 2 + SQLite) oder Remote-Client.
 *
 * Die App arbeitet mit einem Snapshot { version, plants, taskLog, locations, customStrains, devices, … }.
 * * Browser:  localStorage
 * * Desktop:  SQLite über Rust-Befehle; ist zugleich der „Hub“, an dem Handys per API hängen können
 * * Remote:   Mobile-App (oder Browser, der die Oberfläche vom Hub bekam) – Daten und Geräte liegen beim Hub.
 *             Änderungen gehen als Patch an den Hub, bei fehlender Verbindung werden sie zwischengespeichert.
 *
 * Gespeichert wird immer als Patch (sync.js), nie als ganzer Snapshot: So überschreiben sich Desktop und Handy nicht.
 */
import { indexSnapshot, diffSnapshots } from './sync.js';

const tauri = window.__TAURI__;

/** "desktop" (Hub), "mobile" (Tauri-App auf Android/iOS) oder "browser". */
const kind = tauri?.core?.invoke ? await tauri.core.invoke('platform_kind').catch(() => 'desktop') : 'browser';

/** true, wenn die App in der Tauri-Desktop-Version läuft. */
export const isDesktop = kind === 'desktop';
/** true in der Tauri-App auf Android/iOS. */
export const isMobileApp = kind === 'mobile';

export const invoke = (cmd, args) => tauri.core.invoke(cmd, args);
export const listen = (event, handler) => tauri.event.listen(event, handler);

/* ================================================================== */
/* Verbindung zu einem Hub                                             */
/* ================================================================== */
const HUB_KEY = 'growassistent.hub';
const STORAGE_KEY = 'growassistent.v1';
const CACHE_KEY = 'growassistent.hubcache';
const OUTBOX_KEY = 'growassistent.outbox';
const SAVE_DELAY = 200; // ms – fasst schnelle Änderungsfolgen zu einem Schreibvorgang zusammen

function readJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; } catch { return fallback; }
}
function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (err) { console.warn(`${key}:`, err); return false; }
}

/** { url, token } des Hubs; url '' = die Seite, von der die Oberfläche kam (Hub liefert sie selbst aus). */
export let hubConfig = isDesktop ? null : readJSON(HUB_KEY, null);

/** Ein Hub, der die Oberfläche selbst ausliefert (Browser am Handy): Adresse = Herkunft der Seite. */
async function detectSameOriginHub() {
  if (kind !== 'browser' || !/^https?:$/.test(location.protocol)) return null;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 1500);
    const res = await fetch('/api/v1/ping', { cache: 'no-store', signal: ctl.signal });
    clearTimeout(timer);
    const info = res.ok ? await res.json() : null;
    return info?.app === 'growassistent' ? { url: '', token: '' } : null;
  } catch { return null; }
}

if (!hubConfig) {
  const same = await detectSameOriginHub();
  if (same) { hubConfig = same; writeJSON(HUB_KEY, hubConfig); }
}
// Koppel-Link (QR-Code): http://hub:8787/#pair=<token>
const pairMatch = /^#pair=(gat_[0-9a-f]+)$/.exec(location.hash);
if (pairMatch && hubConfig?.url === '') {
  hubConfig = { ...hubConfig, token: pairMatch[1] };
  writeJSON(HUB_KEY, hubConfig);
  history.replaceState(null, '', location.pathname + location.search);
}

/** true, wenn Daten und Geräte von einem Hub kommen. */
export let isRemote = Boolean(hubConfig);

export class HubError extends Error {
  constructor(message, status = 0, offline = false) {
    super(message);
    this.status = status;
    this.offline = offline;
  }
}

/** Eine Anfrage an den Hub. Antwort: { json?, dataUrl?, text? }; Fehler als HubError (offline = Hub nicht erreichbar). */
async function hubFetch(method, path, body, cfg = hubConfig) {
  const base = (cfg.url ?? '').replace(/\/$/, '');
  const url = `${base || location.origin}/api/v1${path}`;
  let res;
  if (tauri?.core?.invoke) {
    // Über Rust: weder CORS noch die Klartext-Sperre von Android/iOS für http:// im Heimnetz greifen
    try { res = await invoke('hub_request', { method, url, token: cfg.token || null, body: body ?? null }); } catch (err) { throw new HubError(String(err), 0, true); }
  } else {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 20_000);
      const r = await fetch(url, {
        method, signal: ctl.signal,
        headers: { ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      clearTimeout(timer);
      const type = r.headers.get('content-type') ?? '';
      if (type.startsWith('image/')) {
        const blob = await r.blob();
        const dataUrl = await new Promise((resolve) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.readAsDataURL(blob); });
        res = { status: r.status, dataUrl };
      } else {
        const text = await r.text();
        let json = null;
        try { json = JSON.parse(text); } catch { /* kein JSON */ }
        res = { status: r.status, json, text: json ? null : text };
      }
    } catch (err) { throw new HubError(err?.name === 'AbortError' ? 'Hub antwortet nicht' : 'Hub nicht erreichbar', 0, true); }
  }
  if (res.status < 200 || res.status >= 300) {
    throw new HubError(res.json?.error ?? (res.status === 401 ? 'Zugang abgelehnt – bitte neu koppeln' : `Hub antwortet mit Fehler ${res.status}`), res.status);
  }
  return res;
}
const hubGet = async (path) => (await hubFetch('GET', path)).json;
const hubPost = async (path, body) => (await hubFetch('POST', path, body ?? {})).json;

/** Adresse (auch ein Koppel-Link mit #pair=…) und Token zerlegen. */
export function parseHubAddress(input, token = '') {
  let text = String(input ?? '').trim();
  if (!text) throw new Error('Bitte die Adresse des Hubs eingeben');
  if (!/^[a-z]+:\/\//i.test(text)) text = `http://${text}`;
  let u;
  try { u = new URL(text); } catch { throw new Error('Die Adresse ist ungültig'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Die Adresse muss mit http:// oder https:// beginnen');
  const fromLink = /^#pair=(gat_[0-9a-f]+)$/.exec(u.hash)?.[1];
  return { url: u.origin, token: String(token || fromLink || '').trim() };
}

/** Prüft Adresse und Token. Speichert die Verbindung erst, wenn sie funktioniert (danach: Seite neu laden). */
export async function connectHub(input, token = '') {
  const cfg = parseHubAddress(input, token);
  if (!cfg.token) throw new Error('Bitte den Zugangscode (Token) eingeben oder den Koppel-Link einfügen');
  const status = (await hubFetch('GET', '/status', null, cfg)).json;
  hubConfig = cfg;
  writeJSON(HUB_KEY, cfg);
  return status;
}

/** Trennt die Verbindung und verwirft Zwischenspeicher (danach: Seite neu laden). */
export function disconnectHub() {
  for (const key of [HUB_KEY, CACHE_KEY, OUTBOX_KEY]) { try { localStorage.removeItem(key); } catch { /* egal */ } }
  hubConfig = null;
  isRemote = false;
}

export const hubStatus = () => hubGet('/status');

/* ================================================================== */
/* Snapshot laden/speichern                                            */
/* ================================================================== */
const handlers = { remoteState: () => {}, connection: () => {}, remoteError: () => {} };
/** Der Stand hat sich durch ein anderes Gerät geändert: fn(snapshot) übernimmt ihn in die Oberfläche. */
export const onRemoteState = (fn) => { handlers.remoteState = fn; };
/** Verbindungsstatus (nur Remote): fn({ online, pending, error? }). */
export const onConnection = (fn) => { handlers.connection = fn; };
/** Der Hub hat eine Änderung abgelehnt (z. B. fehlendes Recht): fn(message). */
export const onRemoteError = (fn) => { handlers.remoteError = fn; };

/** Stand, den der Hub kennt – Grundlage, um Änderungen als Patch zu berechnen. Setzt die App nach jedem Laden. */
let baseIdx = indexSnapshot({});
export const markSynced = (snapshot) => { baseIdx = indexSnapshot(snapshot); };

function readLocal() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch (err) {
    console.warn('Gespeicherte Daten konnten nicht gelesen werden:', err);
    return null;
  }
}

/* ---------------- Remote ---------------- */
let remoteRev = 0;
let outbox = isRemote ? readJSON(OUTBOX_KEY, []) : [];
let flushing = false;
let flushTimer = null;
let online = true;

function setOnline(value, error = null) {
  online = value;
  handlers.connection({ online, pending: outbox.length, error });
}
const persistOutbox = () => writeJSON(OUTBOX_KEY, outbox);

/** Sendet gespeicherte Änderungen an den Hub. Ergebnis: true, wenn alles angekommen ist. */
export async function flushRemote() {
  if (!isRemote || flushing || !hubConfig?.token) return outbox.length === 0;
  flushing = true;
  let last = null;
  let foreign = false;
  try {
    while (outbox.length) {
      let res;
      try {
        res = await hubPost('/state/patch', { patch: outbox[0] });
      } catch (err) {
        if (err.offline) { setOnline(false, err.message); clearTimeout(flushTimer); flushTimer = setTimeout(flushRemote, 15_000); return false; }
        if (err.status === 401) { setOnline(false, err.message); return false; }
        // Vom Hub abgelehnt (z. B. fehlendes Recht): verwerfen und den Stand des Hubs übernehmen
        outbox.shift(); persistOutbox();
        handlers.remoteError(err.message);
        flushing = false;
        await refreshRemote(true);
        return false;
      }
      outbox.shift(); persistOutbox();
      if (res.rev !== remoteRev + 1) foreign = true; // zwischendurch hat ein anderes Gerät geschrieben
      remoteRev = res.rev;
      last = res.snapshot;
    }
    setOnline(true);
    if (foreign && last) { writeJSON(CACHE_KEY, { snapshot: last, savedAt: Date.now() }); handlers.remoteState(last); }
    return true;
  } finally {
    flushing = false;
  }
}

/** Fragt den Hub nach Änderungen anderer Geräte. `force` lädt den Stand in jedem Fall. */
export async function refreshRemote(force = false) {
  if (!isRemote || !hubConfig?.token || (!force && (flushing || outbox.length))) return false;
  try {
    if (!force) {
      const st = await hubGet('/status');
      setOnline(true);
      if (st.rev === remoteRev) return false;
    }
    const res = await hubGet('/state');
    remoteRev = res.rev;
    setOnline(true);
    if (!res.snapshot) return false;
    writeJSON(CACHE_KEY, { snapshot: res.snapshot, savedAt: Date.now() });
    handlers.remoteState(res.snapshot);
    return true;
  } catch (err) {
    setOnline(false, err.message);
    return false;
  }
}

async function loadRemote() {
  if (!hubConfig.token) throw new HubError('Dieses Gerät ist noch nicht mit dem Hub gekoppelt.', 401);
  await flushRemote(); // Änderungen aus der letzten Sitzung zuerst senden
  try {
    const res = await hubGet('/state');
    remoteRev = res.rev;
    setOnline(true);
    if (res.snapshot) writeJSON(CACHE_KEY, { snapshot: res.snapshot, savedAt: Date.now() });
    return res.snapshot;
  } catch (err) {
    const cached = err.offline ? readJSON(CACHE_KEY, null) : null;
    if (!cached) throw err;
    setOnline(false, err.message);
    return cached.snapshot;
  }
}

function saveRemote(snapshot) {
  const patch = diffSnapshots(baseIdx, snapshot);
  if (!patch) return;
  baseIdx = indexSnapshot(snapshot);
  outbox.push(patch);
  persistOutbox();
  writeJSON(CACHE_KEY, { snapshot, savedAt: Date.now() });
  handlers.connection({ online, pending: outbox.length });
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flushRemote, 300);
}

/* ---------------- Gemeinsam ---------------- */

/** Lädt den gespeicherten Snapshot (oder null). */
export async function loadSnapshot() {
  if (isRemote) return loadRemote();
  if (!isDesktop) return readLocal();
  const data = await invoke('load_state');
  if (data) return data;
  // Erster Start der Desktop-App: evtl. vorhandene WebView-Daten nach SQLite übernehmen
  const legacy = readLocal();
  if (legacy?.plants?.length) {
    await invoke('save_state', { snapshot: legacy });
    return legacy;
  }
  return null;
}

let pending = null;
let timer = null;
let chain = Promise.resolve();
let errorHandler = (err) => console.error(err);

export const onSaveError = (fn) => { errorHandler = fn; };

/**
 * Speichert einen Snapshot. Im Browser sofort (wirft bei vollem Speicher), in der Desktop-App verzögert
 * und als Patch (Änderungen anderer Geräte bleiben erhalten), als Remote-Client über den Hub.
 */
export function saveSnapshot(snapshot) {
  if (isRemote) return saveRemote(snapshot);
  if (!isDesktop) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    return;
  }
  pending = structuredClone(snapshot);
  clearTimeout(timer);
  timer = setTimeout(flush, SAVE_DELAY);
}

/** Schreibt ausstehende Änderungen sofort (z. B. vor dem Beenden). */
export function flush() {
  clearTimeout(timer);
  if (pending) {
    const snapshot = pending;
    pending = null;
    const patch = diffSnapshots(baseIdx, snapshot);
    if (patch) {
      const before = baseIdx;
      baseIdx = indexSnapshot(snapshot);
      chain = chain
        .then(() => invoke('apply_patch', { patch }))
        .catch((err) => { baseIdx = before; errorHandler(err); }); // beim nächsten Speichern erneut versuchen
    }
  }
  return isRemote ? flushRemote() : chain;
}

/** Rohdaten der Basis-Sorten: Desktop aus SQLite, sonst aus data/strains.json (gehört zur Oberfläche, geht auch offline). */
export async function loadStrainRecords() {
  if (isDesktop) return invoke('load_strains');
  const res = await fetch('./data/strains.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : data.strains;
  if (!Array.isArray(list)) throw new Error('Feld "strains" fehlt');
  return list;
}

/** Infos für die „Info & Lizenzen“-Seite. */
export async function appInfo() {
  if (isRemote) {
    const st = await hubStatus().catch(() => null);
    const where = hubConfig.url || location.origin;
    return { platform: `${isMobileApp ? 'Mobile-App' : 'Browser'} · Hub ${st?.version ?? '?'}`, storage: `Hub „${st?.name ?? where}“ (${where}) – die Daten liegen auf dem Desktop` };
  }
  if (!isDesktop) return { platform: 'Browser', storage: 'localStorage dieses Browsers' };
  const info = await invoke('get_app_info');
  return { platform: `Desktop-App ${info.version}`, storage: `SQLite: ${info.dbPath}`, ...info };
}

/* ---------------- Updates (nur Desktop) ---------------- */
/** Fragt den Update-Server: { version, notes } oder null, wenn die App aktuell ist. */
export const checkUpdate = isDesktop ? () => invoke('check_update') : async () => null;
/** Sichert die Daten, lädt und installiert das Update; die App startet danach neu. */
export const installUpdate = () => (isDesktop ? invoke('install_update') : Promise.reject(new Error('Update ist nur in der Desktop-App verfügbar')));
export const onUpdateProgress = (fn) => { if (isDesktop) listen('update-progress', (e) => fn(e.payload)); };

/* ---------------- Messwerte ---------------- */
const READINGS_KEY = 'growassistent.readings';
const READINGS_LIMIT = 3000; // Browser: begrenzte Historie

function localReadings() {
  try { return JSON.parse(localStorage.getItem(READINGS_KEY) ?? '[]'); } catch { return []; }
}

/** Hängt Messwerte an: [{ deviceId, ts, metric, value }] (nur Zahlen). */
export async function appendReadings(entries) {
  const numeric = entries.filter((e) => typeof e.value === 'number' && Number.isFinite(e.value));
  if (!numeric.length) return;
  if (isRemote) { await hubPost('/readings', { entries: numeric }); return; }
  if (isDesktop) { await invoke('append_readings', { entries: numeric }); return; }
  const all = [...localReadings(), ...numeric].slice(-READINGS_LIMIT);
  try { localStorage.setItem(READINGS_KEY, JSON.stringify(all)); } catch (err) { console.warn('Messwerte:', err); }
}

/** Letzter Wert je Gerät und Messgröße: { deviceId: { metric: { value, ts } } }. */
export async function loadLatestReadings() {
  if (isRemote) return hubGet('/readings/latest').catch((err) => { if (err.offline) return null; throw err; });
  if (isDesktop) return invoke('latest_readings');
  const latest = {};
  for (const r of localReadings()) {
    const dev = (latest[r.deviceId] ??= {});
    if (!dev[r.metric] || dev[r.metric].ts <= r.ts) dev[r.metric] = { value: r.value, ts: r.ts };
  }
  return latest;
}

/** Verlauf eines Geräts seit `since` (ms). */
export async function readingHistory(deviceId, since) {
  if (isRemote) return hubGet(`/readings/${encodeURIComponent(deviceId)}?since=${Math.floor(since)}`);
  if (isDesktop) return invoke('reading_history', { deviceId, since });
  return localReadings().filter((r) => r.deviceId === deviceId && r.ts >= since);
}

/** Entfernt die Browser-Historie gelöschter Geräte (Desktop erledigt das beim Speichern, der Hub ebenso). */
export function pruneReadings(deviceIds) {
  if (isDesktop || isRemote) return;
  const keep = new Set(deviceIds);
  const all = localReadings();
  const filtered = all.filter((r) => keep.has(r.deviceId));
  if (filtered.length !== all.length) localStorage.setItem(READINGS_KEY, JSON.stringify(filtered));
}

/* ---------------- Integrationen & Live-Geräte (Desktop; Remote über den Hub) ---------------- */
const desktopOnly = (name) => () => Promise.reject(new Error(`${name} ist nur in der Desktop-App verfügbar`));

/* ---------------- Foto-Tagebuch (nur Desktop: Fotos liegen in der Datenbank) ---------------- */
export const photoAdd = isDesktop ? (args) => invoke('photo_add', args) : desktopOnly('Foto-Tagebuch');
export const photoList = isDesktop ? (plantId) => invoke('photo_list', { plantId }) : desktopOnly('Foto-Tagebuch');
export const photoDelete = isDesktop ? (id) => invoke('photo_delete', { id }) : desktopOnly('Foto-Tagebuch');
export const photoClear = isDesktop ? (plantId) => invoke('photo_clear', { plantId }) : async () => {};

/* ---------------- KI-Assistent (nur Desktop: das Backend ruft die Anbieter auf, Schlüssel bleiben dort) ---------------- */
export const aiGet = isDesktop ? () => invoke('ai_get') : desktopOnly('KI-Assistent');
export const aiSave = isDesktop ? (args) => invoke('ai_save', args) : desktopOnly('KI-Assistent');
export const aiModels = isDesktop ? (provider) => invoke('ai_models', { provider }) : desktopOnly('KI-Assistent');
export const aiChat = isDesktop ? (args) => invoke('ai_chat', args) : desktopOnly('KI-Assistent');

export const getIntegrations = isDesktop ? () => invoke('get_integrations') : desktopOnly('Integrationen');
export const saveIntegration = isDesktop ? (name, config) => invoke('save_integration', { name, config }) : desktopOnly('Integrationen');
export const testIntegration = isDesktop ? (name) => invoke('test_integration', { name }) : desktopOnly('Integrationen');
// Remote: der Hub liest/schaltet selbst (er kennt Konfiguration und Zugangsdaten); die Antwort enthält nur die Werte
export const deviceRead = isRemote ? async (device) => (await hubPost(`/devices/${encodeURIComponent(device.id)}/read`)).readings
  : isDesktop ? (device) => invoke('device_read', { device }) : desktopOnly('Live-Abfrage');
export const deviceSwitch = isRemote ? (device, on) => hubPost(`/devices/${encodeURIComponent(device.id)}/switch`, { on })
  : isDesktop ? (device, on) => invoke('device_switch', { device, on }) : desktopOnly('Schalten');
/**
 * Einzelbild einer Kamera als Bild-Adresse (Desktop: Data-URL über Rust, Remote: Data-URL vom Hub,
 * Browser: die URL selbst, braucht CORS).
 * analysis = true bevorzugt die hinterlegte Analyse-Quelle (HD-Stream) statt der Vorschau.
 */
export const cameraFrame = isRemote
  ? async (device, analysis = false) => (await hubFetch('GET', `/devices/${encodeURIComponent(device.id)}/frame?analysis=${analysis ? 1 : 0}`)).dataUrl
  : isDesktop
    ? (device, analysis = false) => invoke('camera_frame', { device, analysis })
    : async (device, analysis = false) => {
      if (device.driver !== 'camera-url') throw new Error('Dieser Kameratyp liefert Bilder nur in der Desktop-App');
      const url = (analysis && device.config?.analysisUrl) || device.config?.snapshotUrl;
      if (!/^https?:\/\//i.test(url ?? '')) throw new Error('Keine Bild-URL hinterlegt');
      return `${url}${url.includes('?') ? '&' : '?'}_t=${Date.now()}`;
    };
export const usbCameras = isDesktop ? () => invoke('usb_cameras') : desktopOnly('USB-Kameras');
export const haDiscover =isDesktop ? () => invoke('ha_discover') : desktopOnly('Suche nach Home Assistant');
export const tuyaDevices = isDesktop ? (source = 'cloud') => invoke('tuya_devices', { source }) : desktopOnly('Tuya-Import');
export const tuyaShareStart = isDesktop ? (userCode) => invoke('tuya_share_start', { userCode }) : desktopOnly('Tuya-Anmeldung');
export const tuyaSharePoll = isDesktop ? (token, userCode) => invoke('tuya_share_poll', { token, userCode }) : desktopOnly('Tuya-Anmeldung');
export const tuyaShareLogout = isDesktop ? () => invoke('tuya_share_logout') : desktopOnly('Tuya-Anmeldung');
export const haRegistry = isDesktop ? () => invoke('ha_registry') : desktopOnly('Home-Assistant-Import');

/* ---------------- Lizenz ---------------- */
// Desktop: Stufe und Daten kommen aus Rust (license.rs). Mobil/Browser über den Hub: nur die Stufe des Hubs.
// Der reine Browser (ohne Hub) ist Free; zum Testen lässt sich localStorage "growassistent.devTier" setzen.
export const licenseGet = isDesktop ? () => invoke('license_get')
  : isRemote ? async () => {
    const st = await hubStatus().catch(() => null);
    // Ein älterer Hub kennt keine Lizenz und sperrt nichts: dann nichts sperren. Nicht erreichbar → Free.
    return { tier: st ? st.tier ?? 'admin' : 'free', realTier: '' };
  }
    : async () => {
      let tier = 'free';
      try { tier = localStorage.getItem('growassistent.devTier') || 'free'; } catch { /* ohne Speicher bleibt es Free */ }
      return { tier, realTier: '' };
    };
export const licenseActivate = isDesktop ? (key) => invoke('license_activate', { key }) : desktopOnly('Lizenz-Aktivierung');
export const licenseExport = isDesktop ? () => invoke('license_export') : desktopOnly('Lizenz-Export');
export const licenseRemove = isDesktop ? () => invoke('license_remove') : desktopOnly('Lizenz-Aktivierung');
export const licenseSetPreview = isDesktop ? (tier) => invoke('license_set_preview', { tier }) : desktopOnly('Stufen-Vorschau');
export const licenseSetOverrides = isDesktop ? (overrides) => invoke('license_set_overrides', { overrides }) : desktopOnly('Stufen-Zuordnung');

/* ---------------- Externe Links ---------------- */
/** Web-Adresse im Standardbrowser öffnen. In der Tauri-App bewirkt `target="_blank"` nichts, daher über Rust. */
export const openExternal = isDesktop ? (url) => invoke('open_external', { url }) : async (url) => { window.open(url, '_blank', 'noopener,noreferrer'); };

/* ---------------- Mobiler Zugriff & Benachrichtigungen (nur Desktop-Hub) ---------------- */
export const hubGetSettings = isDesktop ? () => invoke('hub_get_settings') : desktopOnly('Mobiler Zugriff');
export const hubSaveSettings = isDesktop ? (settings) => invoke('hub_save_settings', { settings }) : desktopOnly('Mobiler Zugriff');
export const hubCreateToken = isDesktop ? (name, scope) => invoke('hub_create_token', { name, scope }) : desktopOnly('Mobiler Zugriff');
export const hubRevokeToken = isDesktop ? (id) => invoke('hub_revoke_token', { id }) : desktopOnly('Mobiler Zugriff');
export const alertsGet = isDesktop ? () => invoke('alerts_get') : desktopOnly('Benachrichtigungen');
export const alertsSave = isDesktop ? (settings) => invoke('alerts_save', { settings }) : desktopOnly('Benachrichtigungen');
export const alertsTest = isDesktop ? () => invoke('alerts_test') : desktopOnly('Benachrichtigungen');

/* ---------------- Dateien (nativer Dialog in der Desktop-App) ---------------- */
/** „Speichern unter“ → Pfad der gespeicherten Datei, null bei Abbruch. */
export const saveTextFile = (filename, content) => invoke('save_text_file', { filename, content });
/** „Öffnen“ → { name, content } oder null bei Abbruch. */
export const openTextFile = (extensions = ['json']) => invoke('open_text_file', { extensions });

/* ---------------- Desktop-Bridge ---------------- */
let lastTray = null;

/** Aktualisiert Tooltip und Titel des Tray-Symbols (nur Desktop). */
export function setTrayStatus(openTasks) {
  if (!isDesktop || openTasks === lastTray) return;
  lastTray = openTasks;
  invoke('set_tray_status', { openTasks }).catch((err) => console.warn('Tray-Status:', err));
}

/**
 * Verbindet Menü- und Tray-Ereignisse aus Rust mit der App.
 * @param {{ onMenu: (id: string) => void }} handlers
 */
export function initDesktop({ onMenu }) {
  if (!isDesktop) return;
  listen('menu', (e) => onMenu(e.payload));
  // Ein Handy hat Daten geändert: eigene Änderungen zuerst sichern, dann den Stand neu laden
  listen('state-changed', async () => {
    try {
      await flush();
      const data = await invoke('load_state');
      if (data) handlers.remoteState(data);
    } catch (err) { console.warn('Abgleich:', err); }
  });
  // „Beenden“ aus Menü/Tray: erst speichern, dann Rust das Beenden bestätigen
  listen('quit-requested', async () => {
    try { await flush(); } finally { invoke('quit_app'); }
  });
  document.documentElement.classList.add('is-desktop');
}
