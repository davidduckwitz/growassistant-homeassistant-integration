/**
 * sync.js – Änderungen zwischen zwei Ständen als Patch beschreiben (Gegenstück: src-tauri/src/merge.rs).
 *
 * Mehrere Geräte (Desktop-Oberfläche, Handy) schreiben in dieselben Daten. Statt den ganzen Snapshot zu
 * schicken, wird nur gesendet, was sich seit dem letzten Abgleich geändert hat. Der Hub führt die Änderungen
 * je Eintrag zusammen („letzte Änderung gewinnt“); Einträge anderer Geräte bleiben dadurch erhalten.
 *
 * Patch: { collections: { plants|locations|devices|customStrains|automations: { upsert, remove, order } },
 *          journal: { upsert: [{ plantId, entry }], remove: [{ plantId, id }] },
 *          taskLog: { add: [[plantId, ruleId, datum]], remove: [...] },
 *          replace: { settings, calendar } }
 */

export const COLLECTIONS = ['plants', 'locations', 'devices', 'customStrains', 'automations'];
export const DOCUMENTS = ['settings', 'calendar'];

/** JSON mit sortierten Schlüsseln – gleiche Daten ergeben denselben Text, egal in welcher Reihenfolge. */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

const withoutJournal = ({ journal, ...rest }) => rest;

/** Merkt sich den Stand eines Snapshots in einer Form, die schnelle Vergleiche erlaubt. */
export function indexSnapshot(snap = {}) {
  const idx = { collections: {}, order: {}, journal: new Map(), tasks: new Set(), docs: {} };
  for (const name of COLLECTIONS) {
    const items = Array.isArray(snap?.[name]) ? snap[name] : [];
    const map = new Map();
    for (const item of items) {
      if (!item || typeof item.id !== 'string') continue;
      map.set(item.id, canonical(name === 'plants' ? withoutJournal(item) : item));
      if (name === 'plants') {
        const entries = new Map();
        for (const e of Array.isArray(item.journal) ? item.journal : []) if (e && typeof e.id === 'string') entries.set(e.id, canonical(e));
        idx.journal.set(item.id, entries);
      }
    }
    idx.collections[name] = map;
    idx.order[name] = [...map.keys()];
  }
  for (const [plantId, rules] of Object.entries(snap?.taskLog ?? {})) {
    for (const [ruleId, dates] of Object.entries(rules ?? {})) {
      for (const date of Array.isArray(dates) ? dates : []) idx.tasks.add(JSON.stringify([plantId, ruleId, date]));
    }
  }
  for (const name of DOCUMENTS) idx.docs[name] = snap?.[name] ? canonical(snap[name]) : '';
  return idx;
}

/** Patch von `baseIdx` (siehe indexSnapshot) zu `next`; null, wenn sich nichts geändert hat. */
export function diffSnapshots(baseIdx, next) {
  const nextIdx = indexSnapshot(next);
  const patch = {};

  const collections = {};
  for (const name of COLLECTIONS) {
    const before = baseIdx.collections[name];
    const after = nextIdx.collections[name];
    const items = Array.isArray(next?.[name]) ? next[name] : [];
    const upsert = items.filter((it) => it && typeof it.id === 'string' && before.get(it.id) !== after.get(it.id))
      .map((it) => (name === 'plants' ? withoutJournal(it) : it));
    const remove = [...before.keys()].filter((id) => !after.has(id));
    const orderChanged = canonical(baseIdx.order[name]) !== canonical(nextIdx.order[name]);
    if (upsert.length || remove.length || orderChanged) {
      collections[name] = { upsert, remove, ...(orderChanged ? { order: nextIdx.order[name] } : {}) };
    }
  }
  if (Object.keys(collections).length) patch.collections = collections;

  // Protokoll je Pflanze (gelöschte Pflanzen nehmen ihr Protokoll mit)
  const journal = { upsert: [], remove: [] };
  for (const plant of Array.isArray(next?.plants) ? next.plants : []) {
    const before = baseIdx.journal.get(plant.id) ?? new Map();
    const after = nextIdx.journal.get(plant.id) ?? new Map();
    for (const entry of Array.isArray(plant.journal) ? plant.journal : []) {
      if (entry && typeof entry.id === 'string' && before.get(entry.id) !== after.get(entry.id)) journal.upsert.push({ plantId: plant.id, entry });
    }
    for (const id of before.keys()) if (!after.has(id)) journal.remove.push({ plantId: plant.id, id });
  }
  if (journal.upsert.length || journal.remove.length) patch.journal = journal;

  const add = [...nextIdx.tasks].filter((t) => !baseIdx.tasks.has(t)).map((t) => JSON.parse(t));
  const remove = [...baseIdx.tasks].filter((t) => !nextIdx.tasks.has(t)).map((t) => JSON.parse(t));
  if (add.length || remove.length) patch.taskLog = { add, remove };

  const replace = {};
  for (const name of DOCUMENTS) if (next?.[name] && nextIdx.docs[name] !== baseIdx.docs[name]) replace[name] = next[name];
  if (Object.keys(replace).length) patch.replace = replace;

  return Object.keys(patch).length ? patch : null;
}
