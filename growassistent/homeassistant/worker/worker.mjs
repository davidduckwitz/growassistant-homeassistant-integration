/**
 * worker.mjs – Hintergrund-Dienst der HA-App: fragt Geräte ab und führt Automatisierungen aus,
 * auch wenn keine Oberfläche offen ist. Wird vom Server gestartet (siehe server/src/worker.rs).
 *
 * Umgebung: GA_SERVER (z. B. http://127.0.0.1:8099), GA_WORKER_TOKEN
 */
import { indexSnapshot, diffSnapshots } from '../../web/sync.js';
import { readFileSync } from 'node:fs';
import { buildEntities } from './entities.mjs';
import { taskContext, markDone } from './tasks.mjs';
import { isPolled, readingValues, readingEntries, applyStrains, planAutomations, withLamps } from './logic.mjs';

const SERVER = (process.env.GA_SERVER ?? 'http://127.0.0.1:8099').replace(/\/$/, '');
const TOKEN = process.env.GA_WORKER_TOKEN ?? '';
const TICK_MS = 30_000; // wie AUTO_TICK_MS in app.js

/** Erden-Katalog der Oberfläche (für das Gießintervall der Aufgaben) */
const BASE_SUBSTRATES = (() => {
  try { return JSON.parse(readFileSync(new URL('../../web/data/substrates.json', import.meta.url), 'utf8')).substrates ?? []; } catch { return []; }
})();

const log = (...a) => console.log('[worker]', ...a);
const warn = (...a) => console.warn('[worker]', ...a);

async function rpc(cmd, args = {}) {
  const res = await fetch(`${SERVER}/api/v1/invoke/${cmd}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-GA-Worker': TOKEN },
    body: JSON.stringify(args),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data;
}

const runtime = {};
const status = { started: Date.now(), lastPoll: 0, lastAuto: 0, errors: {}, log: [] };
let lastPoll = 0;
let strainKey = '';

function note(text, ok = true) {
  status.log.unshift({ ts: Date.now(), text, ok });
  status.log.length = Math.min(status.log.length, 30);
  (ok ? log : warn)(text);
}

async function loadSnapshot() {
  const snap = (await rpc('load_state')) ?? {};
  // Sorten nur neu setzen, wenn sich die eigenen geändert haben (die Basis ändert sich nur mit der App-Version)
  const key = JSON.stringify(snap.customStrains ?? []);
  if (key !== strainKey) {
    applyStrains(await rpc('load_strains'), snap.customStrains);
    strainKey = key;
  }
  return snap;
}

async function pollDevice(d) {
  try {
    const values = readingValues(await rpc('device_read', { device: d }));
    const entries = readingEntries(d.id, values, Date.now());
    if (entries.length) await rpc('append_readings', { entries });
    delete status.errors[d.id];
  } catch (err) {
    status.errors[d.id] = String(err?.message ?? err);
  }
}

async function tick() {
  const snap = await loadSnapshot();
  const integrations = await rpc('get_integrations').catch(() => null);
  const pollMs = Math.max(1, integrations?.general?.pollMinutes ?? 5) * 60_000;

  if (Date.now() - lastPoll >= pollMs && (await rpc('license_can', { feature: 'devices' }))) {
    lastPoll = Date.now();
    await Promise.all((snap.devices ?? []).filter(isPolled).map(pollDevice));
    status.lastPoll = lastPoll;
  }

  if (await rpc('license_can', { feature: 'automation' })) {
    const readings = (await rpc('latest_readings')) ?? {};
    const { switches, lamps } = planAutomations(snap, readings, runtime);
    for (const { rule, device, on, reason } of switches) {
      try {
        if (isPolled(device)) {
          await rpc('device_switch', { device, on });
          await pollDevice(device);
        } else {
          await rpc('append_readings', { entries: readingEntries(device.id, { switch: on ? 1 : 0 }, Date.now()) });
        }
        runtime[rule.id].lastError = null;
        note(`${rule.name}: „${device.name}“ ${on ? 'eingeschaltet' : 'ausgeschaltet'} – ${reason}`);
      } catch (err) {
        runtime[rule.id].lastError = String(err?.message ?? err);
        note(`${rule.name}: Schalten von „${device.name}“ fehlgeschlagen – ${runtime[rule.id].lastError}`, false);
      }
    }
    if (lamps.length) {
      // Lampen-Zeitplan des Orts mitführen (wie syncLamp in app.js) – als Patch, damit nichts anderes überschrieben wird
      const patch = diffSnapshots(indexSnapshot(snap), withLamps(snap, lamps));
      if (patch) await rpc('apply_patch', { patch });
    }
    status.lastAuto = Date.now();
  }

  await publishEntities(snap);
}

/** Werte für Dashboard-Karten in Home Assistant (der Server veröffentlicht nur Änderungen). */
async function publishEntities(snap) {
  try {
    const readings = (await rpc('latest_readings')) ?? {};
    status.entities = await rpc('ha_entities', { entities: buildEntities(snap, readings, new Date(), { baseSubstrates: BASE_SUBSTRATES }) });
  } catch (err) {
    status.entities = { error: String(err?.message ?? err) };
  }
}

/** Ein gedrückter Knopf aus Home Assistant. */
async function runCommand(cmd) {
  if (cmd?.kind !== 'task_done') return;
  const snap = await loadSnapshot();
  const readings = (await rpc('latest_readings')) ?? {};
  const ctx = taskContext(snap, readings, BASE_SUBSTRATES);
  const next = markDone(snap, cmd.plantId, cmd.ruleId, ctx);
  const plant = (snap.plants ?? []).find((p) => p.id === cmd.plantId);
  if (!next) {
    log(`Knopf „${cmd.ruleId}“ für „${plant?.name ?? cmd.plantId}“: heute nicht fällig oder schon erledigt`);
    return;
  }
  // Als Patch, damit gleichzeitige Änderungen in der Oberfläche erhalten bleiben; offene Oberflächen laden neu
  await rpc('apply_patch', { patch: diffSnapshots(indexSnapshot(snap), next) });
  note(`Erledigt (aus Home Assistant): „${plant?.name}“ – ${cmd.ruleId}`);
  await publishEntities(next);
}

/** Wartet auf gedrückte Knöpfe (lange Abfrage, damit sie sofort ausgeführt werden). */
async function commandLoop() {
  for (;;) {
    try {
      const cmds = await rpc('worker_commands', { waitSeconds: 25 });
      for (const cmd of cmds ?? []) {
        try { await runCommand(cmd); } catch (err) { warn('Knopf fehlgeschlagen:', err?.message ?? err); }
      }
    } catch {
      await new Promise((r) => setTimeout(r, 5000)); // Server startet evtl. gerade neu
    }
  }
}

async function loop() {
  log(`gestartet, Server ${SERVER}`);
  for (;;) {
    try {
      await tick();
    } catch (err) {
      warn('Durchlauf fehlgeschlagen:', err?.message ?? err);
    }
    try {
      await rpc('worker_status', { status: { ...status, rules: runtime } });
    } catch { /* Server startet evtl. gerade neu */ }
    await new Promise((r) => setTimeout(r, TICK_MS));
  }
}

loop();
commandLoop();
