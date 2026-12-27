/**
 * Utility centralizzate per date locali italiane (Europe/Rome), differenza giorni e formattazione valuta.
 * Evita lo slittamento di giorno prodotto da toISOString().split('T')[0] tra le 00:00 e le 02:00 ora italiana.
 */

const ROMA_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function oggiLocaleIso(data: Date = new Date()): string {
  return ROMA_DATE_FORMATTER.format(data);
}

export function annoLocale(data: Date = new Date()): string {
  return oggiLocaleIso(data).slice(0, 4);
}

export function diffGiorniIso(dataA: string, dataB: string): number {
  const a = Date.parse(`${dataA}T00:00:00Z`);
  const b = Date.parse(`${dataB}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.floor((b - a) / 86_400_000);
}

export function formatEuro(valore: number): string {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
  }).format(Number.isFinite(valore) ? valore : 0);
}

export function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}
