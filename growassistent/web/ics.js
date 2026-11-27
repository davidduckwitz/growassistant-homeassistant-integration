/**
 * ics.js – iCalendar-Export (RFC 5545) für Google Kalender, Apple Kalender, Outlook …
 *
 * Alle Termine sind ganztägig. Die UID ist stabil: ein erneuter Import
 * aktualisiert vorhandene Termine, statt sie zu verdoppeln.
 */
const pad = (n) => String(n).padStart(2, '0');

const escapeText = (s = '') => String(s)
  .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,')
  .replace(/\r?\n/g, '\\n');

/** Faltet Zeilen auf höchstens ~70 Zeichen (RFC: 75 Oktette; Umlaute zählen doppelt). */
function fold(line) {
  const chars = Array.from(line);
  const out = [];
  let cur = '';
  let bytes = 0;
  for (const ch of chars) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > (out.length ? 73 : 74)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const compact = (iso) => iso.replaceAll('-', '');
const nextDay = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}`;
};
const stamp = (d = new Date()) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

/**
 * @param {{ uid: string, date: string, title: string, description?: string, category?: string }[]} events
 * @param {{ name?: string }} [opts]
 * @returns {string}  ICS-Text (CRLF-getrennt)
 */
export function buildICS(events, { name = 'GrowAssistent' } = {}) {
  const now = stamp();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GrowAssistent//Kalender//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name)}`,
    'X-WR-TIMEZONE:Europe/Berlin',
  ];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@growassistent.local`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`,
      `DTEND;VALUE=DATE:${nextDay(e.date)}`,
      `SUMMARY:${escapeText(e.title)}`,
      ...(e.description ? [`DESCRIPTION:${escapeText(e.description)}`] : []),
      ...(e.category ? [`CATEGORIES:${escapeText(e.category)}`] : []),
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
