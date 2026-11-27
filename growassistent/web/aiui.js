/**
 * aiui.js – Oberfläche des KI-Assistenten: Chat (Ansicht „KI-Assistent“) und Einstellungs-Karte
 * (Anbieter, Modell, Schlüssel, Datenschutz-Schalter). Logik: ai.js, Aufrufe: platform.js → ai.rs.
 *
 * Eigener Zustand: state.ai. Gespeichert (mit den Einstellungen): state.settings.ai = { enabled, allowImages, shareNotes, shareReadings }.
 * API-Schlüssel liegen nur im Backend (Datenbank, nicht im Backup).
 */
import { isDesktop, aiGet, aiSave, aiModels, aiChat } from './platform.js';
import {
  AI_PROVIDERS, AI_PROVIDER_ORDER, AI_DISCLAIMER, estimateTokens, diseaseCandidates, PHOTO_PROMPT, DAILY_PROMPT,
  parseActions, actionLabel, renderMarkdown, QUICK_PROMPTS,
} from './ai.js';

const USAGE_KEY = 'growassistent.aiUsage';
const HISTORY_SENT = 12; // so viele letzte Nachrichten gehen mit
const IMG_MAX = 1024;

export function createAiUI({ state, esc, icon, save, render, buildContext, applyAction, todayISO }) {
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const btn = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
  const primary = 'inline-flex items-center gap-1.5 rounded-lg bg-leaf-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-leaf-700 disabled:opacity-50';
  const $ = (sel) => document.querySelector(sel);

  const st = state.ai;
  const settings = () => state.settings.ai;
  const loadUsage = () => { try { return JSON.parse(localStorage.getItem(USAGE_KEY)) ?? {}; } catch { return {}; } };
  st.usage = loadUsage();
  const addUsage = (reply) => {
    const u = st.usage;
    u.requests = (u.requests ?? 0) + 1;
    u.input = (u.input ?? 0) + (reply.inputTokens ?? 0);
    u.output = (u.output ?? 0) + (reply.outputTokens ?? 0);
    try { localStorage.setItem(USAGE_KEY, JSON.stringify(u)); } catch { /* Zähler ist nur eine Anzeige */ }
  };

  /* ---------------- Zustand ---------------- */
  async function load() {
    if (!isDesktop) return;
    try { st.cfg = await aiGet(); st.cfgError = null; } catch (err) { st.cfgError = err?.message ?? String(err); }
  }

  const activeId = () => st.cfg?.provider ?? 'openai';
  const activeCfg = () => st.cfg?.providers?.[activeId()] ?? null;
  const isOn = () => settings().enabled;
  /** Bereit = Anbieter eingerichtet (Cloud: Schlüssel + Modell, lokal: Modell). */
  function readiness() {
    if (!isDesktop) return { ok: false, why: 'Der KI-Assistent ist nur in der Desktop-App verfügbar (dort liegen die API-Schlüssel sicher im Programm).' };
    if (!st.cfg) return { ok: false, why: st.cfgError ? `Einstellungen konnten nicht geladen werden: ${st.cfgError}` : 'Einstellungen werden geladen …' };
    const p = activeCfg();
    const meta = AI_PROVIDERS[activeId()];
    if (!meta.local && !p.hasKey) return { ok: false, why: `Für ${meta.name} fehlt der API-Schlüssel.`, settings: true };
    if (!p.model) return { ok: false, why: `Für ${meta.name} ist noch kein Modell gewählt.`, settings: true };
    return { ok: true };
  }

  const chatOf = (id) => (st.chats[id ?? ''] ??= []);

  /* ---------------- Senden ---------------- */
  async function send(text, { image = null, kind = 'chat' } = {}) {
    const q = String(text ?? '').trim();
    if ((!q && !image) || st.busy) return;
    const chat = chatOf(st.plantId);
    // Foto-Diagnose: Die Anweisung samt Krankheitsliste geht mit, ohne den Chat zu füllen
    const plantType = state.plants.find((p) => p.id === st.plantId)?.type ?? null;
    const raw = image ? `${PHOTO_PROMPT(diseaseCandidates(state.diseases, plantType))}${q ? `

Frage des Nutzers: ${q}` : ''}` : q;
    chat.push({ role: 'user', content: q || 'Foto-Diagnose', rawContent: raw, ...(image ? { images: [image] } : {}), kind });
    st.busy = true;
    st.draft = '';
    st.pendingImage = null;
    render();
    scrollThread();
    try {
      const { system } = buildContext(st.plantId, settings());
      const recent = chat.filter((m) => !m.error).slice(-HISTORY_SENT);
      const messages = recent.map((m, i) => ({ role: m.role, content: m.rawContent ?? m.content, images: i === recent.length - 1 && m.images ? m.images : [] }));
      const reply = await aiChat({ system, messages });
      addUsage(reply);
      const { text: clean, actions } = parseActions(reply.text);
      chat.push({ role: 'assistant', content: clean, rawContent: reply.text, actions: actions.map((a) => ({ ...a, state: 'open' })), meta: `${AI_PROVIDERS[reply.provider]?.name ?? reply.provider} · ${reply.model}` });
    } catch (err) {
      chat.push({ role: 'assistant', content: String(err?.message ?? err), error: true });
    } finally {
      st.busy = false;
      render();
      scrollThread();
    }
  }

  function scrollThread() {
    requestAnimationFrame(() => { const t = $('#ai-thread'); if (t) t.scrollTop = t.scrollHeight; });
  }

  /** Foto verkleinern (kürzere Übertragung, weniger Kosten) und als JPEG-Data-URL liefern. */
  function shrinkImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, IMG_MAX / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Das Bild konnte nicht gelesen werden')); };
      img.src = url;
    });
  }

  /* ---------------- Chat-Ansicht ---------------- */
  function lockedBox(title, text, buttons) {
    return `<div class="mx-auto max-w-xl py-10 text-center"><div class="rounded-2xl border border-slate-200 bg-white p-6">
      <span class="mx-auto grid h-11 w-11 place-items-center rounded-full bg-slate-100 text-slate-600">${icon('bot', 'h-5 w-5')}</span>
      <h2 class="mt-3 font-semibold text-slate-900">${esc(title)}</h2><p class="mt-1 text-sm text-slate-600">${esc(text)}</p>
      <div class="mt-4 flex flex-wrap justify-center gap-2">${buttons}</div></div></div>`;
  }

  const disclaimer = () => `<p class="mt-3 flex gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900" role="note">${icon('triangle-alert', 'mt-0.5 h-4 w-4 shrink-0')}<span><strong>Haftungshinweis:</strong> ${esc(AI_DISCLAIMER)}</span></p>`;

  function bubble(m, i) {
    if (m.role === 'user') {
      return `<div class="flex justify-end"><div class="max-w-[85%] rounded-2xl rounded-br-md bg-leaf-600 px-3.5 py-2 text-sm text-white">
        ${m.images?.map((u) => `<img src="${esc(u)}" alt="Foto" class="mb-2 max-h-40 rounded-lg">`).join('') ?? ''}<p class="whitespace-pre-wrap">${esc(m.content)}</p></div></div>`;
    }
    const acts = (m.actions ?? []).map((a, j) => `<div class="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-leaf-200 bg-leaf-50 p-2 text-xs text-leaf-900">
      <span class="min-w-0 flex-1">${icon('sparkles', 'mr-1 inline h-3.5 w-3.5')}${esc(actionLabel(a))}</span>
      ${a.state === 'done' ? '<span class="font-semibold text-leaf-700">Übernommen</span>' : a.state === 'dismissed' ? '<span class="text-slate-500">Verworfen</span>'
        : `<button data-action="ai-apply" data-msg="${i}" data-act="${j}" class="${primary} !px-2 !py-1 text-xs">Übernehmen</button><button data-action="ai-dismiss" data-msg="${i}" data-act="${j}" class="${btn} !px-2 !py-1 text-xs">Verwerfen</button>`}</div>`).join('');
    return `<div class="flex justify-start"><div class="max-w-[90%] rounded-2xl rounded-bl-md ${m.error ? 'bg-red-50 text-red-800' : 'bg-white text-slate-800'} border border-slate-200 px-3.5 py-2 text-sm">
      ${m.error ? `<p class="flex gap-2">${icon('circle-alert', 'mt-0.5 h-4 w-4 shrink-0')}${esc(m.content)}</p>` : `<div class="space-y-2">${renderMarkdown(m.content)}</div>`}${acts}
      ${m.meta ? `<p class="mt-1.5 text-[11px] text-slate-400">${esc(m.meta)}</p>` : ''}</div></div>`;
  }

  function renderView() {
    if (!isOn()) {
      return lockedBox('KI-Assistent ist ausgeschaltet', 'Du hast die KI-Funktion in den Einstellungen ausgeschaltet. Es werden keine Daten an eine KI gesendet.',
        `<button data-action="ai-enable" class="${primary}">${icon('power', 'h-4 w-4')}Wieder einschalten</button><button data-action="nav" data-view="settings" class="${btn}">Zu den Einstellungen</button>`);
    }
    const ready = readiness();
    if (!ready.ok) {
      return lockedBox('KI-Assistent einrichten', ready.why, `<button data-action="nav" data-view="settings" class="${primary}">${icon('settings', 'h-4 w-4')}Zu den Einstellungen</button>`);
    }
    const meta = AI_PROVIDERS[activeId()];
    const cfg = activeCfg();
    const chat = chatOf(st.plantId);
    const plant = state.plants.find((p) => p.id === st.plantId);
    const { system } = buildContext(st.plantId, settings());
    const tokens = estimateTokens(system);
    const imgOk = settings().allowImages;
    return `<div class="mx-auto flex max-w-3xl flex-col gap-3">
      <div class="flex flex-wrap items-center gap-2 rounded-xl bg-white p-3 text-sm ring-1 ring-slate-200">
        <label class="flex items-center gap-2 text-slate-600">${icon('sprout', 'h-4 w-4')}
          <select data-change="ai-plant" aria-label="Pflanze" class="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm">
            <option value="">Allgemein (alle Pflanzen)</option>
            ${state.plants.map((p) => `<option value="${esc(p.id)}" ${p.id === st.plantId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
          </select></label>
        <span class="ml-auto flex items-center gap-1.5 text-xs text-slate-500" title="${meta.local ? 'Läuft lokal auf diesem Rechner' : 'Die Anfrage geht an den Anbieter im Internet'}">
          ${icon(meta.local ? 'hard-drive' : 'cloud', 'h-3.5 w-3.5')}${esc(meta.name)} · ${esc(cfg.model)}</span>
        <button data-action="ai-clear" class="${btn} !px-2 !py-1 text-xs" ${chat.length ? '' : 'disabled'}>${icon('eraser', 'h-3.5 w-3.5')}Verlauf löschen</button>
      </div>
      ${meta.local ? '' : `<p class="text-xs text-slate-500">${icon('cloud', 'mr-1 inline h-3.5 w-3.5')}Mit „${esc(meta.name)}“ werden die angezeigten Pflanzendaten an den Anbieter im Internet gesendet. Was genau, siehst du unten unter „Gesendete Daten“.</p>`}
      <div id="ai-thread" class="max-h-[52vh] min-h-[16rem] space-y-3 overflow-y-auto rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
        ${chat.length ? chat.map(bubble).join('') : `<div class="grid h-56 place-items-center text-center text-sm text-slate-500"><div><span class="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-full bg-white text-leaf-700 ring-1 ring-slate-200">${icon('bot', 'h-5 w-5')}</span>
          ${plant ? `Frag etwas zu <strong>${esc(plant.name)}</strong> – oder starte den Tages-Check.` : 'Frag etwas zum Anbau – oder wähle oben eine Pflanze für konkrete Empfehlungen.'}</div></div>`}
        ${st.busy ? `<div class="flex justify-start"><div class="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-500">${icon('loader-circle', 'h-4 w-4 animate-spin')}Die KI denkt nach …</div></div>` : ''}
      </div>
      ${st.pendingImage ? `<div class="flex items-center gap-2 rounded-xl bg-white p-2 text-xs text-slate-600 ring-1 ring-slate-200"><img src="${esc(st.pendingImage)}" alt="Vorschau" class="h-14 rounded-lg">
        <span class="flex-1">Foto wird mit der nächsten Nachricht gesendet.${meta.local ? ' Dafür braucht das lokale Modell Bild-Unterstützung (Vision).' : ''}</span>
        <button data-action="ai-photo-remove" class="${btn} !px-2 !py-1 text-xs">Entfernen</button></div>` : ''}
      ${plant ? `<div class="flex flex-wrap gap-1.5" role="group" aria-label="Schnellfragen zu ${esc(plant.name)}">${QUICK_PROMPTS.map((q) => `<button type="button" data-action="ai-quick" data-id="${q.id}" class="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-leaf-500 hover:bg-leaf-50" ${st.busy ? 'disabled' : ''}>${esc(q.label)}</button>`).join('')}</div>` : ''}
      <form data-form="ai-chat" class="flex flex-col gap-2">
        <textarea id="ai-input" name="q" rows="2" data-input="ai-draft" placeholder="Frage stellen … (Enter sendet, Umschalt+Enter = neue Zeile)" class="${field} !mt-0 resize-y" ${st.busy ? 'disabled' : ''}>${esc(st.draft)}</textarea>
        <div class="flex flex-wrap items-center gap-2">
          <button class="${primary}" ${st.busy ? 'disabled' : ''}>${icon('send', 'h-4 w-4')}Senden</button>
          <button type="button" data-action="ai-daily" class="${btn}" ${plant && !st.busy ? '' : 'disabled'} title="${plant ? 'Empfehlungen für heute' : 'Wähle oben eine Pflanze'}">${icon('calendar-check', 'h-4 w-4')}Tages-Check</button>
          <button type="button" data-action="ai-photo" class="${btn}" ${imgOk && !st.busy ? '' : 'disabled'} title="${imgOk ? 'Foto der Pflanze analysieren' : 'Fotos sind in den Einstellungen ausgeschaltet'}">${icon('camera', 'h-4 w-4')}Foto-Diagnose</button>
          <input type="file" accept="image/*" data-change="ai-photo-file" class="hidden">
        </div>
      </form>
      <details class="rounded-xl bg-white p-3 text-xs text-slate-600 ring-1 ring-slate-200"><summary class="cursor-pointer font-medium text-slate-700">Gesendete Daten ansehen (ca. ${tokens.toLocaleString('de-DE')} Token Kontext)</summary>
        <p class="mt-2">Diese Anweisungen und Pflanzendaten gehen bei jeder Frage mit. Notizen, Messwerte und Fotos kannst du in den Einstellungen abschalten.</p>
        <pre class="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-[11px] leading-relaxed">${esc(system)}</pre></details>
      ${st.usage.requests ? `<p class="text-[11px] text-slate-400">Bisher ${st.usage.requests.toLocaleString('de-DE')} Anfragen · ${(st.usage.input ?? 0).toLocaleString('de-DE')} Token gesendet · ${(st.usage.output ?? 0).toLocaleString('de-DE')} Token empfangen (nur auf diesem Rechner gezählt, soweit der Anbieter es meldet).
        <button data-action="ai-usage-reset" class="underline hover:text-slate-600">Zähler zurücksetzen</button></p>` : ''}
      ${disclaimer()}
    </div>`;
  }

  /* ---------------- Einstellungs-Karte ---------------- */
  function settingsCard(card) {
    const s = settings();
    const formProvider = st.formProvider ?? activeId();
    const meta = AI_PROVIDERS[formProvider];
    const pc = st.cfg?.providers?.[formProvider];
    const toggle = (name, label, hint) => `<label class="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" class="mt-0.5" data-change="ai-toggle" data-key="${name}" ${s[name] ? 'checked' : ''}>
      <span>${label}<span class="block text-xs text-slate-500">${hint}</span></span></label>`;
    const models = st.models[formProvider] ?? [];
    const status = st.status;
    const body = `
      <div class="space-y-3">
        ${toggle('enabled', 'KI-Assistent verwenden', 'Aus = der Menüpunkt verschwindet und es werden keine Daten an eine KI gesendet.')}
        <div class="space-y-2 rounded-xl bg-slate-50 p-3 ${s.enabled ? '' : 'opacity-50'}">
          <p class="text-xs font-medium text-slate-600">Was darf zur KI?</p>
          ${toggle('shareReadings', 'Messwerte und Protokoll', 'Sensorwerte, Gieß-/Dünge-Einträge (Mengen, pH, EC).')}
          ${toggle('shareNotes', 'Freitexte', 'Notizen an Pflanzen und Protokolleinträgen.')}
          ${toggle('allowImages', 'Fotos für die Foto-Diagnose', 'Das Bild wird verkleinert und nur mit der jeweiligen Nachricht gesendet, nicht gespeichert.')}
        </div>
        ${!isDesktop ? '<p class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Anbieter und Schlüssel lassen sich nur in der Desktop-App einrichten.</p>' : !st.cfg ? `<p class="text-sm text-slate-500">${esc(st.cfgError ?? 'Lädt …')}</p>` : `
        <form data-form="ai-settings" class="space-y-3 ${s.enabled ? '' : 'opacity-50'}">
          <label class="block text-xs font-medium text-slate-600">Anbieter
            <select name="provider" data-change="ai-provider" class="${field}">${AI_PROVIDER_ORDER.map((id) => `<option value="${id}" ${id === formProvider ? 'selected' : ''}>${AI_PROVIDERS[id].name}${id === activeId() ? ' (aktiv)' : ''}</option>`).join('')}</select></label>
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="block text-xs font-medium text-slate-600">Modell
              <input name="model" list="ai-models" value="${esc(pc.model)}" placeholder="${esc(meta.modelHint)}" autocomplete="off" class="${field}">
              <datalist id="ai-models">${models.map((m) => `<option value="${esc(m)}"></option>`).join('')}</datalist></label>
            ${meta.local ? `<label class="block text-xs font-medium text-slate-600">Adresse des Programms
              <input name="baseUrl" value="${esc(pc.baseUrl && pc.baseUrl !== pc.defaultBase ? pc.baseUrl : '')}" placeholder="${esc(meta.baseHint)}" autocomplete="off" class="${field}"></label>` : ''}
            <label class="block text-xs font-medium text-slate-600 ${meta.local ? '' : 'sm:col-span-1'}">API-Schlüssel${meta.local ? ' (optional)' : ''}
              <input name="apiKey" type="password" autocomplete="off" placeholder="${pc.hasKey ? 'gespeichert – leer lassen zum Behalten' : esc(meta.keyHint)}" class="${field}"></label>
          </div>
          <p class="text-xs text-slate-500">${meta.local ? 'Läuft lokal: Deine Daten verlassen den Rechner nicht. Das Programm muss gestartet und ein Modell geladen sein.' : 'Cloud-Anbieter: Pflanzendaten gehen bei jeder Anfrage an den Anbieter; Kosten entstehen nach dessen Preisliste. Der Schlüssel wird nur lokal im Programm gespeichert (nicht im Backup).'}</p>
          ${status ? `<p class="text-sm ${status.ok ? 'text-leaf-700' : 'text-red-700'}" role="status">${esc(status.text)}</p>` : ''}
          <div class="flex flex-wrap gap-2">
            <button class="${primary}" ${st.saving ? 'disabled' : ''}>Speichern &amp; als aktiv verwenden</button>
            <button type="button" data-action="ai-models" class="${btn}" ${st.saving ? 'disabled' : ''}>${icon('plug-zap', 'h-4 w-4')}Verbindung testen &amp; Modelle laden</button>
            ${pc.hasKey ? `<button type="button" data-action="ai-clear-key" class="${btn}">${icon('trash-2', 'h-4 w-4')}Schlüssel löschen</button>` : ''}
          </div>
        </form>`}
      </div>`;
    return card('bot', 'KI-Assistent', 'Fragen zu deinen Pflanzen beantworten lassen. Anbieter: OpenAI, Anthropic, Unsloth Desktop, LM Studio oder Ollama.', body);
  }

  /* ---------------- Ereignisse ---------------- */
  async function saveForm(form) {
    const fd = new FormData(form);
    const provider = String(fd.get('provider'));
    const config = { model: String(fd.get('model') ?? ''), apiKey: String(fd.get('apiKey') ?? '') };
    if (AI_PROVIDERS[provider].local) config.baseUrl = String(fd.get('baseUrl') ?? '');
    st.saving = true;
    st.status = null;
    try {
      st.cfg = await aiSave({ active: provider, provider, config });
      st.formProvider = provider;
      st.status = { ok: true, text: `Gespeichert. ${AI_PROVIDERS[provider].name} ist jetzt aktiv.` };
    } catch (err) {
      st.status = { ok: false, text: String(err?.message ?? err) };
    }
    st.saving = false;
    render();
  }

  async function testModels() {
    const form = $('form[data-form="ai-settings"]');
    if (!form) return;
    const fd = new FormData(form);
    const provider = String(fd.get('provider'));
    st.saving = true;
    st.status = { ok: true, text: 'Verbindung wird geprüft …' };
    render();
    try {
      // Zuerst speichern (ohne den aktiven Anbieter zu ändern), damit der Test mit den eingegebenen Werten läuft
      const config = { model: String(fd.get('model') ?? ''), apiKey: String(fd.get('apiKey') ?? '') };
      if (AI_PROVIDERS[provider].local) config.baseUrl = String(fd.get('baseUrl') ?? '');
      st.cfg = await aiSave({ provider, config });
      const list = await aiModels(provider);
      st.models[provider] = list;
      st.status = { ok: true, text: list.length ? `Verbindung steht. ${list.length} Modell${list.length === 1 ? '' : 'e'} gefunden – wähle im Feld „Modell“ eines aus und speichere.` : 'Verbindung steht, aber der Anbieter meldet keine Modelle. Lade im Programm ein Modell.' };
    } catch (err) {
      st.status = { ok: false, text: String(err?.message ?? err) };
    }
    st.saving = false;
    render();
  }

  const actions = {
    'ai-enable': () => { settings().enabled = true; save(); render(); },
    'ai-clear': () => { st.chats[st.plantId ?? ''] = []; render(); },
    'ai-usage-reset': () => { st.usage = {}; try { localStorage.removeItem(USAGE_KEY); } catch { /* egal */ } render(); },
    'ai-daily': () => { const p = state.plants.find((x) => x.id === st.plantId); if (p) send(DAILY_PROMPT, { kind: 'daily' }); },
    'ai-quick': (el) => { const q = QUICK_PROMPTS.find((x) => x.id === el.dataset.id); if (q && state.plants.some((p) => p.id === st.plantId)) send(q.text, { kind: 'quick' }); },
    'ai-photo': (el) => el.closest('form').querySelector('input[type=file]').click(),
    'ai-photo-remove': () => { st.pendingImage = null; render(); },
    'ai-models': () => testModels(),
    'ai-clear-key': async () => {
      const provider = st.formProvider ?? activeId();
      if (!confirm('Gespeicherten API-Schlüssel für diesen Anbieter löschen?')) return;
      try { st.cfg = await aiSave({ provider, config: { clearKey: true } }); st.status = { ok: true, text: 'Schlüssel gelöscht.' }; } catch (err) { st.status = { ok: false, text: String(err?.message ?? err) }; }
      render();
    },
    'ai-apply': (el) => {
      const m = chatOf(st.plantId)[Number(el.dataset.msg)];
      const a = m?.actions?.[Number(el.dataset.act)];
      if (!a || a.state !== 'open') return;
      a.state = applyAction(st.plantId, a) ? 'done' : 'open';
      render();
    },
    'ai-dismiss': (el) => {
      const a = chatOf(st.plantId)[Number(el.dataset.msg)]?.actions?.[Number(el.dataset.act)];
      if (a) { a.state = 'dismissed'; render(); }
    },
  };

  return {
    load, renderView, settingsCard, actions, isOn, readiness,
    /** Für die Pflanzenansicht: Chat zu dieser Pflanze öffnen. */
    openFor(plantId) { st.plantId = plantId ?? ''; },
    submit(kind, form) {
      if (kind === 'ai-chat') { send(form.elements.q.value, { image: st.pendingImage, kind: st.pendingImage ? 'photo' : 'chat' }); return true; }
      if (kind === 'ai-settings') { saveForm(form); return true; }
      return false;
    },
    change(el) {
      const key = el.dataset.change;
      if (key === 'ai-plant') { st.plantId = el.value; st.pendingImage = null; render(); return true; }
      if (key === 'ai-provider') { st.formProvider = el.value; st.status = null; render(); return true; }
      if (key === 'ai-toggle') { settings()[el.dataset.key] = el.checked; save(); render(); return true; }
      if (key === 'ai-photo-file' && el.files[0]) {
        const file = el.files[0];
        el.value = '';
        shrinkImage(file).then((url) => { st.pendingImage = url; render(); }).catch((err) => alert(err.message));
        return true;
      }
      return false;
    },
    input(el) {
      if (el.dataset.input !== 'ai-draft') return false;
      st.draft = el.value;
      return true;
    },
    keydown(e) {
      if (e.target.id !== 'ai-input' || e.key !== 'Enter' || e.shiftKey || e.isComposing) return false;
      e.preventDefault();
      send(e.target.value, { image: st.pendingImage, kind: st.pendingImage ? 'photo' : 'chat' });
      return true;
    },
  };
}
