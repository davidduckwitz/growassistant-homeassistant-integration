/**
 * autophoto.js – Reine Logik des Auto-Modus im Foto-Tagebuch (kein DOM, kein Speicher).
 *
 * Pflanze.autoPhoto = { enabled, deviceId, time: 'HH:MM', last: 'JJJJ-MM-TT' | null }
 * Einmal täglich nach `time` wird ein Bild der Kamera als Tagebuch-Foto gespeichert. Die App muss dafür laufen;
 * wurde die Zeit verpasst (App war zu), wird bis AUTO_WINDOW_MIN danach nachgeholt, sonst fällt der Tag aus –
 * ein Foto zu einer ganz anderen Tageszeit (Licht aus!) würde den Zeitraffer flackern lassen.
 */

export const AUTO_WINDOW_MIN = 240;
export const AUTO_RETRY_MS = 5 * 60_000;
export const AUTO_NOTE = 'Auto';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Bereinigt die gespeicherte Einstellung; null = nicht eingerichtet. */
export function normalizeAutoPhoto(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    enabled: raw.enabled === true,
    deviceId: String(raw.deviceId ?? ''),
    time: HHMM.test(raw.time ?? '') ? raw.time : '12:00',
    last: ISO.test(raw.last ?? '') ? raw.last : null,
  };
}

/** Eindeutige Foto-Id je Pflanze und Tag – ein erneuter Lauf überschreibt statt zu verdoppeln. */
export const autoPhotoId = (plantId, iso) => `auto-${plantId}-${iso}`;

/**
 * Ist jetzt ein Auto-Foto fällig?
 * @param {object} cfg  Einstellung der Pflanze
 * @param {Date}   now
 * @param {string} today  'JJJJ-MM-TT' (lokal)
 * @param {{ germDate: string, lastTryMs?: number, nowMs?: number, active?: boolean }} ctx
 */
export function autoPhotoDue(cfg, now, today, { germDate, lastTryMs = 0, nowMs = now.getTime(), active = true } = {}) {
  if (!cfg?.enabled || !cfg.deviceId || !HHMM.test(cfg.time ?? '') || !active) return false;
  if (cfg.last === today || today < germDate) return false;
  const [h, m] = cfg.time.split(':').map(Number);
  const since = now.getHours() * 60 + now.getMinutes() - (h * 60 + m);
  if (since < 0 || since > AUTO_WINDOW_MIN) return false;
  return nowMs - lastTryMs >= AUTO_RETRY_MS;
}
