/**
 * hubui.js – Oberfläche rund um den Hub: „Mobiler Zugriff (API)“ am Desktop, Verbindung am Handy,
 * Alarme per ntfy und der Koppel-Bildschirm.
 *
 * Das Modul kennt die App nur über die übergebenen Hilfen (esc, icon, rerender, devices) – so gibt es keinen
 * Importkreis mit app.js.
 */
import {
  isDesktop, isRemote, isMobileApp, hubConfig, connectHub, disconnectHub, hubStatus, refreshRemote, flushRemote,
  hubGetSettings, hubSaveSettings, hubCreateToken, hubRevokeToken, alertsGet, alertsSave, alertsTest,
} from './platform.js';

const SCOPES = {
  read: ['Nur ansehen', 'Werte, Kamerabilder, Pflanzen und Aufgaben ansehen'],
  write: ['Ansehen & bearbeiten', 'zusätzlich Aufgaben abhaken, Protokoll und Messwerte eintragen'],
  control: ['Vollzugriff', 'zusätzlich Steckdosen schalten sowie Geräte und Automatisierungen ändern'],
};
const ALERT_METRICS = { temperature: 'Temperatur (°C)', humidity: 'Luftfeuchte (%)', co2: 'CO₂ (ppm)' };
const SKIP_KEY = 'growassistent.skipHub';

const fmtDateTime = (ts) => (ts ? new Date(ts).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–');
const fmtAgo = (ts) => {
  if (!ts) return 'noch nie';
  const min = Math.round((Date.now() - ts) / 60_000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} min`;
  if (min < 48 * 60) return `vor ${Math.round(min / 60)} h`;
  return `vor ${Math.round(min / 1440)} Tagen`;
};

export function createHubUI({ esc, icon, rerender, getDevices }) {
  const hub = { settings: null, status: null, alerts: null, loading: false, loaded: false, error: null, busy: false, newCode: null, pairUrl: null, message: '' };
  const conn = { online: true, pending: 0, error: null };
  let remoteInfo = null;

  const field = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const btn = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50';
  const primary = 'rounded-lg bg-leaf-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-leaf-700 disabled:opacity-50';
  const card = (ic, title, intro, body, aside = '') => `<section class="rounded-2xl border border-slate-200 bg-white p-5">
    <div class="flex items-start gap-3">
      <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-leaf-100 text-leaf-700">${icon(ic, 'h-4 w-4')}</span>
      <div class="min-w-0 flex-1"><h2 class="font-semibold text-slate-900">${title}</h2><p class="text-sm text-slate-500">${intro}</p></div>${aside}
    </div>
    <div class="mt-4">${body}</div>
  </section>`;

  /* ---------------- Laden ---------------- */
  async function load() {
    if (!isDesktop || hub.loading) return;
    hub.loading = true;
    try {
      const [overview, alerts] = await Promise.all([hubGetSettings(), alertsGet()]);
      hub.settings = overview.settings;
      hub.status = overview.status;
      hub.alerts = alerts;
      hub.error = null;
    } catch (err) {
      hub.error = String(err?.message ?? err);
    }
    hub.loading = false;
    hub.loaded = true;
    rerender();
  }

  const applyOverview = (overview) => { hub.settings = overview.settings; hub.status = overview.status; };
  async function run(task) {
    hub.busy = true;
    hub.message = '';
    try { await task(); hub.error = null; } catch (err) { hub.error = String(err?.message ?? err); }
    hub.busy = false;
    rerender();
  }

  /* ---------------- Desktop: Mobiler Zugriff ---------------- */
  function qrSvg(text) {
    if (typeof qrcode !== 'function') return '';
    try {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      return qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
    } catch { return ''; }
  }

  function tokenRows(tokens) {
    if (!tokens.length) return '<p class="text-sm text-slate-500">Noch kein Gerät gekoppelt.</p>';
    return `<ul class="divide-y divide-slate-100 rounded-xl border border-slate-200">${tokens.map((t) => `<li class="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
      <span class="font-medium text-slate-900">${esc(t.name)}</span>
      <span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">${esc(SCOPES[t.scope]?.[0] ?? t.scope)}</span>
      <span class="text-xs text-slate-500">gekoppelt ${fmtDateTime(t.createdAt)} · zuletzt aktiv ${fmtAgo(t.lastSeen)}</span>
      <button data-action="hub-revoke" data-id="${esc(t.id)}" data-name="${esc(t.name)}" class="ml-auto rounded-lg px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50">Widerrufen</button>
    </li>`).join('')}</ul>`;
  }

  function pairingBox() {
    const code = hub.newCode;
    if (!code) return '';
    const link = `${hub.pairUrl}/#pair=${code.token}`;
    const svg = qrSvg(link);
    return `<div class="mt-4 rounded-xl border border-leaf-200 bg-leaf-50 p-4">
      <p class="text-sm font-semibold text-leaf-900">Gerät „${esc(code.name)}“ koppeln</p>
      <p class="mt-1 text-xs text-leaf-900/80">Dieser Code wird <strong>nur jetzt</strong> angezeigt. Kamera-App des Handys auf den QR-Code richten (öffnet die Oberfläche im Browser) oder den Link in der Mobile-App einfügen.</p>
      <div class="mt-3 flex flex-wrap items-start gap-4">
        ${svg ? `<div class="h-44 w-44 shrink-0 rounded-lg bg-white p-1" role="img" aria-label="QR-Code zum Koppeln">${svg}</div>` : ''}
        <div class="min-w-0 flex-1 space-y-2 text-xs">
          ${hub.status.urls.length > 1 ? `<label class="block font-medium text-slate-700">Adresse des Hubs
            <select data-change="hub-pair-url" class="${field}">${hub.status.urls.map((u) => `<option ${u === hub.pairUrl ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label>` : ''}
          <p class="font-medium text-slate-700">Koppel-Link</p>
          <p class="break-all rounded-lg bg-white p-2 font-mono text-[11px] text-slate-700">${esc(link)}</p>
          <div class="flex flex-wrap gap-2">
            <button data-action="copy-text" data-text="${esc(link)}" class="${btn}">Link kopieren</button>
            <button data-action="hub-code-close" class="${btn}">Fertig</button>
          </div>
        </div>
      </div>
    </div>`;
  }

  function hubCard() {
    if (!hub.loaded) return card('smartphone', 'Mobiler Zugriff (API)', 'Pflanzen unterwegs mit dem Handy überwachen.', '<p class="text-sm text-slate-400">Wird geladen …</p>');
    const s = hub.settings;
    const st = hub.status;
    const state = st.error ? `<span class="text-red-700">${esc(st.error)}</span>`
      : st.running ? `<span class="text-leaf-700">Läuft auf Port ${s.port} (${s.bind === 'local' ? 'nur dieser Rechner' : 'im Netzwerk erreichbar'})</span>`
        : '<span class="text-slate-500">Aus – es ist kein Port geöffnet.</span>';
    const toggle = `<label class="flex shrink-0 cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
      <input type="checkbox" data-change="hub-enabled" class="h-5 w-5 accent-leaf-600" ${s.enabled ? 'checked' : ''} ${hub.busy ? 'disabled' : ''}>
      ${s.enabled ? 'An' : 'Aus'}</label>`;
    const intro = 'Lässt Handy-Apps und Browser im Heimnetz (oder per VPN) Pflanzen, Messwerte und Kameras dieses Rechners ansehen. Standardmäßig ausgeschaltet.';

    let body = `<p class="text-sm">${state}</p>${hub.error ? `<p class="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-800">${esc(hub.error)}</p>` : ''}`;
    body += `<form data-form="hub-settings" class="mt-4 grid gap-3 sm:grid-cols-2">
      <label class="block text-xs font-medium text-slate-600">Port
        <input name="port" type="number" min="1024" max="65535" value="${s.port}" class="${field}"></label>
      <label class="block text-xs font-medium text-slate-600">Name des Hubs
        <input name="name" maxlength="40" value="${esc(s.name)}" class="${field}"></label>
      <label class="block text-xs font-medium text-slate-600 sm:col-span-2">Erreichbar für
        <select name="bind" class="${field}">
          <option value="lan" ${s.bind === 'lan' ? 'selected' : ''}>Das ganze Netzwerk (WLAN/LAN, VPN)</option>
          <option value="local" ${s.bind === 'local' ? 'selected' : ''}>Nur dieser Rechner (z. B. hinter „tailscale serve“ oder einem Reverse-Proxy)</option>
        </select></label>
      <label class="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2"><input type="checkbox" name="serveUi" class="accent-leaf-600" ${s.serveUi ? 'checked' : ''}> Weboberfläche für Handy-Browser mitliefern</label>
      <div class="sm:col-span-2"><button class="${primary}" ${hub.busy ? 'disabled' : ''}>Speichern</button>
        <span class="ml-2 text-xs text-slate-500">${hub.message ? esc(hub.message) : 'Änderungen starten den Server neu.'}</span></div>
    </form>`;

    if (st.running) {
      body += `<div class="mt-5"><h3 class="text-sm font-semibold text-slate-900">Adressen im Netzwerk</h3>
        <ul class="mt-1 space-y-1 text-sm text-slate-700">${st.urls.map((u) => `<li class="flex items-center gap-2"><code class="rounded bg-slate-100 px-1.5 py-0.5 text-xs">${esc(u)}</code>
          <button data-action="copy-text" data-text="${esc(u)}" class="text-xs underline hover:text-slate-900">kopieren</button></li>`).join('')}</ul></div>`;
    }

    body += `<div class="mt-5"><h3 class="text-sm font-semibold text-slate-900">Gekoppelte Geräte</h3><div class="mt-2">${tokenRows(st.tokens)}</div>
      <form data-form="hub-token" class="mt-3 flex flex-wrap items-end gap-3">
        <label class="block text-xs font-medium text-slate-600">Name des Geräts
          <input name="name" maxlength="60" required placeholder="z. B. Handy von Alex" class="${field} w-52"></label>
        <label class="block text-xs font-medium text-slate-600">Recht
          <select name="scope" class="${field} w-60">${Object.entries(SCOPES).map(([id, [label]]) => `<option value="${id}" ${id === 'write' ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <button class="${primary}" ${st.running && !hub.busy ? '' : 'disabled'}>Gerät koppeln</button>
      </form>
      ${st.running ? '' : '<p class="mt-2 text-xs text-slate-500">Zum Koppeln muss der Zugriff eingeschaltet sein.</p>'}
      <ul class="mt-2 space-y-0.5 text-xs text-slate-500">${Object.values(SCOPES).map(([label, text]) => `<li><strong>${label}:</strong> ${text}</li>`).join('')}</ul>
      ${pairingBox()}</div>`;

    if (st.audit.length) {
      body += `<details class="mt-5"><summary class="cursor-pointer text-sm font-semibold text-slate-900">Letzte Schaltvorgänge von Mobilgeräten</summary>
        <ul class="mt-2 space-y-0.5 text-xs text-slate-600">${st.audit.slice(0, 15).map((a) => `<li>${fmtDateTime(a.ts)} · ${esc(a.token)}: ${esc(a.action)}</li>`).join('')}</ul></details>`;
    }

    body += `<p class="mt-5 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">${icon('shield-alert', 'mr-1 inline h-3.5 w-3.5')}<strong>Sicherheit:</strong>
      Die Verbindung im Heimnetz ist unverschlüsselt (http). Für den Zugriff von unterwegs den Port <strong>nicht</strong> im Router freigeben, sondern ein VPN nutzen
      (z. B. Tailscale oder WireGuard) – Tailscale kann mit „tailscale serve“ zusätzlich HTTPS davorsetzen (dann oben „Nur dieser Rechner“ wählen).
      Jeder gekoppelte Zugang lässt sich oben jederzeit widerrufen; Zugangsdaten von Tuya und Home Assistant verlassen diesen Rechner nie.</p>`;
    return card('smartphone', 'Mobiler Zugriff (API)', intro, body, toggle);
  }

  /* ---------------- Desktop: Alarme ---------------- */
  function ruleText(r) {
    const dev = getDevices().find((d) => d.id === r.deviceId)?.name ?? 'Unbekanntes Gerät';
    if (r.kind === 'stale') return `${esc(dev)}: meldet sich ${r.minutes || 1} min nicht`;
    const range = [r.min != null ? `unter ${r.min}` : '', r.max != null ? `über ${r.max}` : ''].filter(Boolean).join(' oder ');
    return `${esc(dev)}: ${esc(ALERT_METRICS[r.metric] ?? r.metric)} ${range}${r.minutes ? ` seit ${r.minutes} min` : ''}`;
  }

  function alertsCard() {
    if (!hub.loaded || !hub.alerts) return '';
    const a = hub.alerts;
    const devices = getDevices().filter((d) => ['sensor', 'controller'].includes(d.kind));
    const rules = a.rules.length ? `<ul class="divide-y divide-slate-100 rounded-xl border border-slate-200">${a.rules.map((r) => `<li class="flex items-center gap-3 px-3 py-2 text-sm">
        <span class="min-w-0 flex-1">${ruleText(r)}</span>
        <button data-action="alert-rule-delete" data-id="${esc(r.id)}" class="rounded-lg px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50">Entfernen</button></li>`).join('')}</ul>`
      : '<p class="text-sm text-slate-500">Noch keine Alarmregel.</p>';
    const body = `
      <form data-form="alerts" class="grid gap-3 sm:grid-cols-2">
        <label class="flex items-center gap-2 text-sm font-medium text-slate-700 sm:col-span-2"><input type="checkbox" name="enabled" class="h-5 w-5 accent-leaf-600" ${a.enabled ? 'checked' : ''}> Benachrichtigungen senden</label>
        <label class="block text-xs font-medium text-slate-600">ntfy-Server
          <input name="server" value="${esc(a.server)}" class="${field}"></label>
        <label class="block text-xs font-medium text-slate-600">Thema <span class="font-normal">(geheim halten – wer es kennt, liest mit)</span>
          <span class="flex gap-2"><input name="topic" value="${esc(a.topic)}" maxlength="64" placeholder="grow-…" class="${field}">
          <button type="button" data-action="alert-topic" class="${btn} mt-1 shrink-0">Zufällig</button></span></label>
        <label class="block text-xs font-medium text-slate-600">Zugangstoken <span class="font-normal">(optional, für geschützte Themen)</span>
          <input name="token" type="password" autocomplete="off" placeholder="${a.hasToken ? 'gesetzt – leer lassen zum Behalten' : ''}" class="${field}"></label>
        <label class="block text-xs font-medium text-slate-600">Wiederholen frühestens alle (Minuten)
          <input name="cooldownMinutes" type="number" min="5" max="1440" value="${a.cooldownMinutes}" class="${field}"></label>
        <div class="flex flex-wrap items-center gap-2 sm:col-span-2">
          <button class="${primary}" ${hub.busy ? 'disabled' : ''}>Speichern</button>
          <button type="button" data-action="alert-test" class="${btn}" ${a.topic ? '' : 'disabled'}>Testmeldung senden</button>
          <span class="text-xs text-slate-500">${hub.message ? esc(hub.message) : ''}</span>
        </div>
      </form>
      <h3 class="mt-5 text-sm font-semibold text-slate-900">Alarmregeln</h3>
      <div class="mt-2">${rules}</div>
      <form data-form="alert-rule" class="mt-3 grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-3">
        <label class="block text-xs font-medium text-slate-600 sm:col-span-2">Gerät
          <select name="deviceId" class="${field}" required>${devices.length ? devices.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('') : '<option value="">Noch kein Sensor angelegt</option>'}</select></label>
        <label class="block text-xs font-medium text-slate-600">Art
          <select name="kind" class="${field}"><option value="threshold">Wert außerhalb des Bereichs</option><option value="stale">Gerät meldet sich nicht</option></select></label>
        <label class="block text-xs font-medium text-slate-600">Messgröße
          <select name="metric" class="${field}">${Object.entries(ALERT_METRICS).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>
        <label class="block text-xs font-medium text-slate-600">Untergrenze
          <input name="min" type="number" step="any" placeholder="leer = keine" class="${field}"></label>
        <label class="block text-xs font-medium text-slate-600">Obergrenze
          <input name="max" type="number" step="any" placeholder="leer = keine" class="${field}"></label>
        <label class="block text-xs font-medium text-slate-600">Dauer (Minuten)
          <input name="minutes" type="number" min="0" max="1440" value="10" class="${field}"></label>
        <div class="flex items-end sm:col-span-2"><button class="${btn}" ${devices.length ? '' : 'disabled'}>${icon('plus', 'h-4 w-4')}Regel hinzufügen</button></div>
      </form>
      <p class="mt-3 text-xs text-slate-500">So kommt die Meldung aufs Handy: Die kostenlose App <strong>ntfy</strong> (Android, iOS) installieren und dort das oben eingetragene Thema abonnieren
      (bei Android auch ohne Google-Dienste über UnifiedPush möglich). Der Hub prüft jede Minute; „Dauer“ verhindert Alarm bei kurzen Ausreißern, bei „meldet sich nicht“ ist sie die Zeit ohne Messwert.
      Wer mehr Datenschutz möchte, betreibt einen eigenen ntfy-Server und trägt ihn oben ein.</p>`;
    return card('bell-ring', 'Benachrichtigungen aufs Handy', 'Alarm, wenn Temperatur oder Luftfeuchte aus dem Bereich laufen oder ein Sensor ausfällt – auch bei geschlossener App.', body);
  }

  /* ---------------- Handy/Browser: Verbindung ---------------- */
  function connectForm(prefix = '') {
    const sameOrigin = isRemote && hubConfig?.url === '';
    return `<form data-form="hub-connect" class="space-y-3">
      ${sameOrigin ? '' : `<label class="block text-xs font-medium text-slate-600">Adresse des Hubs oder Koppel-Link
        <input name="address" required placeholder="http://192.168.1.20:8787" autocapitalize="off" autocorrect="off" class="${field}" value="${esc(prefix)}"></label>`}
      <label class="block text-xs font-medium text-slate-600">Zugangscode ${sameOrigin ? '' : '<span class="font-normal">(entfällt beim Koppel-Link)</span>'}
        <input name="token" ${sameOrigin ? 'required' : ''} placeholder="gat_…" autocapitalize="off" autocorrect="off" autocomplete="off" class="${field}"></label>
      <p data-connect-error class="hidden rounded-lg bg-red-50 p-2 text-sm text-red-800"></p>
      <button class="${primary} w-full sm:w-auto">Verbinden</button>
    </form>`;
  }

  function connectCard() {
    return card('link', 'Mit dem Desktop verbinden', 'Daten, Messwerte und Kameras vom PC mit der laufenden Desktop-App anzeigen.', `
      ${connectForm()}
      <p class="mt-3 text-xs text-slate-500">Am PC: <em>Einstellungen → Mobiler Zugriff</em> einschalten, „Gerät koppeln“ wählen und den Koppel-Link hier einfügen
      (oder Adresse und Zugangscode getrennt eintragen).</p>`);
  }

  function remoteCard() {
    if (!remoteInfo && !remoteInfo?.loading) {
      remoteInfo = { loading: true };
      hubStatus().then((s) => { remoteInfo = s; rerender(); }).catch((e) => { remoteInfo = { error: e.message }; rerender(); });
    }
    const where = hubConfig?.url || location.origin;
    const info = remoteInfo?.error ? `<span class="text-red-700">${esc(remoteInfo.error)}</span>`
      : remoteInfo?.name ? `Hub „${esc(remoteInfo.name)}“ · Version ${esc(remoteInfo.version)} · Recht: ${esc(SCOPES[remoteInfo.scope]?.[0] ?? remoteInfo.scope)}` : 'Wird abgefragt …';
    return card('link', 'Verbindung zum Hub', 'Diese App zeigt Daten und Geräte deines Desktop-PCs.', `
      <dl class="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt class="text-slate-500">Adresse</dt><dd class="break-all">${esc(where)}</dd>
        <dt class="text-slate-500">Hub</dt><dd>${info}</dd>
        <dt class="text-slate-500">Status</dt><dd>${conn.online ? '<span class="text-leaf-700">verbunden</span>' : `<span class="text-red-700">offline${conn.error ? ` – ${esc(conn.error)}` : ''}</span>`}
          ${conn.pending ? ` · ${conn.pending} Änderung${conn.pending > 1 ? 'en warten' : ' wartet'} auf den Hub` : ''}</dd>
      </dl>
      <div class="mt-4 flex flex-wrap gap-2">
        <button data-action="hub-sync" class="${btn}">${icon('refresh-cw', 'h-4 w-4')}Jetzt abgleichen</button>
        <button data-action="hub-disconnect" class="${btn} text-red-700">${icon('unlink', 'h-4 w-4')}Verbindung trennen</button>
      </div>`);
  }

  /** Karten für die Einstellungen (je nach Gerät). */
  /** `locked`: { hub, alerts } – gesperrte Karten (Lizenz) als fertiger HTML-Text statt der echten Karte. */
  function cards(locked = {}) {
    if (isDesktop) {
      if (!hub.loaded && !hub.loading) load();
      return `${locked.hub ?? hubCard()}${locked.alerts ?? alertsCard()}`;
    }
    return isRemote ? remoteCard() : connectCard();
  }

  /* ---------------- Koppel-Bildschirm ---------------- */
  function showConnectScreen(message = '') {
    document.getElementById('connect-screen')?.remove();
    const sameOrigin = isRemote && hubConfig?.url === '';
    const allowSkip = !isRemote && isMobileApp;
    const el = document.createElement('div');
    el.id = 'connect-screen';
    el.className = 'fixed inset-0 z-50 overflow-y-auto bg-slate-50 p-5';
    el.innerHTML = `<div class="mx-auto mt-10 max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div class="flex items-center gap-3"><img src="./img/icon.png" alt="" class="h-11 w-11 rounded-xl"><div><h1 class="text-lg font-bold text-slate-900">GrowAssistent</h1><p class="text-sm text-slate-500">Mit dem Desktop verbinden</p></div></div>
      <p class="mt-4 text-sm text-slate-600">${message ? esc(message) : sameOrigin
        ? 'Dieses Gerät ist noch nicht gekoppelt. Öffne am PC <em>Einstellungen → Mobiler Zugriff → Gerät koppeln</em> und scanne den QR-Code – oder gib den Zugangscode ein.'
        : 'Diese App zeigt die Daten deines PCs. Öffne dort <em>Einstellungen → Mobiler Zugriff → Gerät koppeln</em> und füge den Koppel-Link ein.'}</p>
      <div class="mt-4">${connectForm()}</div>
      ${allowSkip ? `<button data-action="hub-skip" class="mt-4 text-sm text-slate-500 underline">Ohne Desktop verwenden</button>` : ''}
    </div>`;
    document.body.append(el);
  }

  async function submitConnect(form) {
    const err = form.querySelector('[data-connect-error]');
    err?.classList.add('hidden');
    const address = form.elements.address?.value ?? hubConfig?.url ?? '';
    const submit = form.querySelector('button');
    if (submit) submit.disabled = true;
    try {
      await connectHub(address || location.origin, form.elements.token.value);
      location.reload();
    } catch (e) {
      if (err) { err.textContent = String(e?.message ?? e); err.classList.remove('hidden'); }
      if (submit) submit.disabled = false;
    }
  }

  /* ---------------- Aktionen ---------------- */
  const randomTopic = () => `grow-${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;

  async function saveAlertsDraft(mutate) {
    const draft = { ...hub.alerts, token: '', rules: hub.alerts.rules.map((r) => ({ ...r })) };
    mutate(draft);
    await run(async () => { hub.alerts = await alertsSave(draft); hub.message = 'Gespeichert.'; });
  }

  const actions = {
    'hub-revoke': (el) => {
      if (!confirm(`Zugang „${el.dataset.name}“ widerrufen? Das Gerät kann danach nicht mehr auf den Hub zugreifen.`)) return;
      run(async () => { await hubRevokeToken(el.dataset.id); applyOverview(await hubGetSettings()); });
    },
    'hub-code-close': () => { hub.newCode = null; rerender(); },
    'hub-sync': async () => { await flushRemote(); await refreshRemote(true); remoteInfo = null; rerender(); },
    'hub-disconnect': () => {
      if (!confirm('Verbindung zum Hub trennen? Nicht gesendete Änderungen gehen verloren.')) return;
      disconnectHub();
      location.reload();
    },
    'hub-skip': () => { try { localStorage.setItem(SKIP_KEY, '1'); } catch { /* egal */ } location.reload(); },
    'alert-topic': (el) => { el.closest('form').elements.topic.value = randomTopic(); },
    'alert-test': () => run(async () => { await alertsTest(); hub.message = 'Testmeldung gesendet – sie sollte gleich in der ntfy-App erscheinen.'; }),
    'alert-rule-delete': (el) => saveAlertsDraft((d) => { d.rules = d.rules.filter((r) => r.id !== el.dataset.id); }),
  };

  /** Formulare; true = behandelt. */
  function submit(kind, form) {
    const fd = Object.fromEntries(new FormData(form));
    if (kind === 'hub-connect') { submitConnect(form); return true; }
    if (kind === 'hub-settings') {
      run(async () => {
        applyOverview(await hubSaveSettings({ ...hub.settings, port: Number(fd.port), name: fd.name, bind: fd.bind, serveUi: 'serveUi' in fd }));
        hub.message = 'Gespeichert.';
      });
      return true;
    }
    if (kind === 'hub-token') {
      run(async () => {
        const created = await hubCreateToken(fd.name, fd.scope);
        applyOverview(await hubGetSettings());
        hub.newCode = { name: fd.name, token: created.token };
        hub.pairUrl = hub.status.urls[0] ?? '';
      });
      return true;
    }
    if (kind === 'alerts') {
      saveAlertsDraft((d) => {
        Object.assign(d, { enabled: 'enabled' in fd, server: fd.server, topic: fd.topic, token: fd.token, cooldownMinutes: Number(fd.cooldownMinutes) || 60 });
      });
      return true;
    }
    if (kind === 'alert-rule') {
      const num = (v) => (v === '' || v == null ? null : Number(v));
      if (fd.kind === 'threshold' && num(fd.min) == null && num(fd.max) == null) { alert('Bitte eine Unter- oder Obergrenze eintragen.'); return true; }
      saveAlertsDraft((d) => d.rules.push({ id: '', deviceId: fd.deviceId, kind: fd.kind, metric: fd.metric, min: num(fd.min), max: num(fd.max), minutes: Number(fd.minutes) || 0 }));
      return true;
    }
    return false;
  }

  /** Änderungen an Eingabefeldern; true = behandelt. */
  function change(el) {
    if (el.dataset.change === 'hub-enabled') {
      run(async () => { applyOverview(await hubSaveSettings({ ...hub.settings, enabled: el.checked })); });
      return true;
    }
    if (el.dataset.change === 'hub-pair-url') { hub.pairUrl = el.value; rerender(); return true; }
    return false;
  }

  /** Verbindungsstatus (Remote): Banner „offline / wartet auf Hub“. */
  function onConnection(next) {
    Object.assign(conn, next);
    const el = document.getElementById('hub-banner');
    if (!el) return;
    const show = isRemote && (!conn.online || conn.pending > 0);
    el.classList.toggle('hidden', !show);
    if (!show) { el.innerHTML = ''; return; }
    el.className = `flex flex-wrap items-center gap-3 border-b px-4 py-2 text-sm md:px-8 ${conn.online ? 'border-sky-200 bg-sky-50 text-sky-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`;
    el.innerHTML = `${icon(conn.online ? 'refresh-cw' : 'wifi-off', 'h-4 w-4 shrink-0')}<span class="min-w-0">${conn.online
      ? `${conn.pending} Änderung${conn.pending > 1 ? 'en werden' : ' wird'} an den Hub gesendet …`
      : `Hub nicht erreichbar – Anzeige zeigt den letzten Stand${conn.pending ? `, ${conn.pending} Änderung${conn.pending > 1 ? 'en werden' : ' wird'} später gesendet` : ''}.`}</span>
      ${conn.online ? '' : '<button data-action="hub-sync" class="ml-auto rounded-lg bg-white/70 px-3 py-1 font-semibold hover:bg-white">Erneut versuchen</button>'}`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  const wantsConnectScreen = () => {
    try { return isMobileApp && !isRemote && !localStorage.getItem(SKIP_KEY); } catch { return isMobileApp && !isRemote; }
  };

  return { cards, actions, submit, change, onConnection, showConnectScreen, wantsConnectScreen, load };
}
