/**
 * tuyashareui.js – Anmeldung per QR-Code über Tuyas „Device Sharing“ (wie Home Assistant).
 * Ablauf: User Code aus der Smart-Life-/LSC-App eintragen → QR-Code erscheint → in der App scannen und bestätigen.
 * Die Token liegen nur in Rust (tuyashare.rs); hier gibt es nur „angemeldet als …“.
 */
const POLL_MS = 3000;
const TIMEOUT_MS = 180_000;

export function createTuyaShareUI({ state, esc, icon, rerender, reload, api }) {
  const st = () => (state.tuyaShare ??= { userCode: '', qr: '', token: '', busy: false, error: '', startedAt: 0 });
  let timer = null;

  function qrSvg(text) {
    if (typeof qrcode !== 'function') return '';
    try {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      return qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
    } catch { return ''; }
  }

  function stop() {
    clearInterval(timer);
    timer = null;
  }

  async function poll() {
    const s = st();
    if (!s.token) return stop();
    if (Date.now() - s.startedAt > TIMEOUT_MS) {
      stop();
      Object.assign(s, { qr: '', token: '', error: 'Zeit abgelaufen – bitte den QR-Code neu anfordern.' });
      return rerender();
    }
    try {
      if (await api.poll(s.token, s.userCode)) {
        stop();
        Object.assign(s, { qr: '', token: '', error: '' });
        await reload();
        rerender();
      }
    } catch (err) {
      stop();
      Object.assign(s, { qr: '', token: '', error: String(err?.message ?? err) });
      rerender();
    }
  }

  async function start(userCode) {
    const s = st();
    s.userCode = userCode.trim();
    s.error = '';
    s.busy = true;
    rerender();
    try {
      const res = await api.start(s.userCode);
      Object.assign(s, { token: res.token, qr: qrSvg(res.payload), startedAt: Date.now() });
      stop();
      timer = setInterval(poll, POLL_MS);
    } catch (err) {
      s.error = String(err?.message ?? err);
    }
    s.busy = false;
    rerender();
  }

  function panel(cfg) {
    const s = st();
    const connected = cfg.share?.connected;
    const btn = 'rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50';
    const primary = 'rounded-lg bg-leaf-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-leaf-700';
    const field = 'mt-1 w-full max-w-xs rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
    let body;
    if (connected) {
      body = `<p class="text-sm text-slate-700">${icon('circle-check', 'mr-1 inline h-4 w-4 text-leaf-600')}Angemeldet${cfg.share.username ? ` als <strong>${esc(cfg.share.username)}</strong>` : ''}.</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <button type="button" data-action="tuya-import-share" class="${primary}">Geräte importieren</button>
          <button type="button" data-action="tuya-share-logout" class="${btn}">Abmelden</button>
        </div>`;
    } else if (s.qr) {
      body = `<div class="flex flex-wrap items-start gap-4">
          <div class="w-44 shrink-0 rounded-xl border border-slate-200 bg-white p-2">${s.qr}</div>
          <div class="min-w-0 flex-1 text-sm text-slate-700">
            <p class="font-medium">Jetzt in der Smart-Life-/LSC-App scannen</p>
            <ol class="mt-1 list-decimal space-y-0.5 pl-5 text-xs text-slate-600">
              <li>App öffnen → Reiter „Ich“ → Scan-Symbol oben rechts.</li>
              <li>QR-Code scannen und die Anmeldung bestätigen.</li>
            </ol>
            <p class="mt-2 flex items-center gap-2 text-xs text-slate-500">${icon('loader-circle', 'h-4 w-4 animate-spin')}Warte auf Bestätigung …</p>
            <button type="button" data-action="tuya-share-cancel" class="${btn} mt-2">Abbrechen</button>
          </div></div>`;
    } else {
      body = `<label class="block text-xs text-slate-600">User Code
          <input id="share-usercode" value="${esc(s.userCode)}" autocomplete="off" placeholder="z. B. A1B2C3D4" class="${field}"></label>
        <p class="mt-1 text-[11px] text-slate-500">In der App: Ich → Zahnrad (Einstellungen) → Konto und Sicherheit → Benutzercode. Groß-/Kleinschreibung beachten.</p>
        <button type="button" data-action="tuya-share-start" ${s.busy ? 'disabled' : ''} class="${primary} mt-2 disabled:opacity-40">QR-Code anzeigen</button>`;
    }
    return `<div class="border-t border-slate-100 p-4">
        <h3 class="text-sm font-semibold text-slate-800">Tuya / LSC per QR-Code <span class="font-normal text-slate-500">(ohne IoT-Projekt)</span></h3>
        <p class="mt-1 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900">${icon('triangle-alert', 'mr-1 inline h-3.5 w-3.5')}Inoffizieller Weg: Die Anmeldung läuft über die für Home Assistant freigegebene Tuya-Schnittstelle (die Client-ID gehört Home Assistant, nicht dieser App). Tuya kann sie jederzeit ändern oder sperren – dann hilft der Zugang über ein eigenes Tuya-IoT-Projekt.</p>
        <div class="mt-3">${body}</div>
        ${s.error ? `<p class="mt-2 text-xs text-red-700">${esc(s.error)}</p>` : ''}
      </div>`;
  }

  const actions = {
    'tuya-share-start': () => start(document.querySelector('#share-usercode')?.value ?? st().userCode),
    'tuya-share-cancel': () => { stop(); Object.assign(st(), { qr: '', token: '', error: '' }); rerender(); },
    'tuya-share-logout': async () => {
      if (!confirm('Vom Tuya-Konto abmelden? Importierte Geräte über das QR-Konto liefern dann keine Werte mehr.')) return;
      try { await api.logout(); } catch (err) { st().error = String(err?.message ?? err); }
      await reload();
      rerender();
    },
  };

  return { panel, actions };
}
