const pad = (n: number) => String(n).padStart(2, '0');

/** The user's local calendar day as YYYY-MM-DD (streaks must follow the student's clock, not the server's). */
export const localISODate = (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });

export const fmtRange = (start: string, end: string) => `${fmtTime(start)}–${fmtTime(end)}`;

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Value for <input type="datetime-local"> (local time, no seconds). */
export const toLocalInput = (d: Date) => `${localISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
