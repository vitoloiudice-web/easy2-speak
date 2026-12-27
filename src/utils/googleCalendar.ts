import {
  GoogleAuthProvider,
  linkWithPopup,
  reauthenticateWithPopup,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { auth } from '../firebase';

/**
 * Scope Google Calendar approvati per il progetto easy2-speak.
 */
export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.acls',
  'https://www.googleapis.com/auth/calendar.acls.readonly',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.calendars',
  'https://www.googleapis.com/auth/calendar.calendars.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.events.freebusy',
  'https://www.googleapis.com/auth/calendar.events.owned',
  'https://www.googleapis.com/auth/calendar.events.owned.readonly',
  'https://www.googleapis.com/auth/calendar.events.public.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/calendar.freebusy',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.settings.readonly',
] as const;

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const DEFAULT_TIMEZONE = 'Europe/Rome';

// Token mantenuto SOLO in memoria (mai in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedGoogleEmail: string | null = null;

export class GoogleCalendarAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'GoogleCalendarAuthError';
    this.status = status;
  }
}

export interface GoogleCalendarListItem {
  id: string;
  summary: string;
  summaryOverride?: string;
  description?: string;
  primary?: boolean;
  accessRole?: 'owner' | 'writer' | 'reader' | 'freeBusyReader';
  backgroundColor?: string;
  timeZone?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  status?: string;
  htmlLink?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: {
    date?: string; // YYYY-MM-DD (tutto il giorno)
    dateTime?: string; // RFC3339
    timeZone?: string;
  };
  end?: {
    date?: string;
    dateTime?: string;
    timeZone?: string;
  };
}

export interface GoogleCalendarEventPayload {
  summary: string;
  description?: string;
  location?: string;
  allDay: boolean;
  dateStart: string; // YYYY-MM-DD
  dateEnd?: string; // YYYY-MM-DD (inclusiva in UI, convertita +1 giorno per Google all-day)
  timeStart?: string; // HH:MM
  timeEnd?: string; // HH:MM
  timeZone?: string;
}

export interface GoogleCalendarSession {
  accessToken: string;
  googleEmail: string | null;
}

export function getGoogleCalendarToken(): string | null {
  return cachedAccessToken;
}

export function getGoogleCalendarEmail(): string | null {
  return cachedGoogleEmail;
}

export function clearGoogleCalendarSession(): void {
  cachedAccessToken = null;
  cachedGoogleEmail = null;
}

function buildProvider(loginHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_CALENDAR_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: 'select_account',
  };
  if (loginHint && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginHint.trim())) {
    params.login_hint = loginHint.trim();
  }
  provider.setCustomParameters(params);
  return provider;
}

function extractEmailFromUserOrProvider(user: User | null): string | null {
  if (!user) return null;
  const googleInfo = user.providerData.find((p) => p.providerId === 'google.com');
  return googleInfo?.email || user.email || null;
}

function extractEmailFromAdditionalToken(additionalEmail?: string | null, fallbackUser?: User | null): string | null {
  if (additionalEmail && additionalEmail.includes('@')) return additionalEmail;
  return extractEmailFromUserOrProvider(fallbackUser ?? null);
}

/**
 * Connette / rinnova l'accesso a Google Calendar riutilizzando l'istanza Firebase Auth esistente.
 * Mantiene la sessione Email/Password del gestionale quando possibile (linkWithPopup / reauthenticateWithPopup),
 * oppure estrae il token OAuth da GoogleAuthProvider.credentialFromError se l'account Google è già registrato.
 */
export async function connectGoogleCalendar(
  loginHint?: string,
  forceAccountSwitch = false
): Promise<GoogleCalendarSession> {
  const provider = buildProvider(loginHint);
  const currentUser = auth.currentUser;

  const finalize = (token: string | undefined | null, email: string | null): GoogleCalendarSession => {
    if (!token) {
      throw new Error('Impossibile ottenere il permesso temporaneo da Google Calendar.');
    }
    cachedAccessToken = token;
    cachedGoogleEmail = email;
    return { accessToken: token, googleEmail: email };
  };

  if (!currentUser) {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const tokenEmail =
      (result as unknown as { _tokenResponse?: { email?: string } })?._tokenResponse?.email || null;
    return finalize(credential?.accessToken, extractEmailFromAdditionalToken(tokenEmail, result.user));
  }

  const hasGoogleProvider = currentUser.providerData.some((p) => p.providerId === 'google.com');

  try {
    if (hasGoogleProvider && !forceAccountSwitch) {
      const result = await reauthenticateWithPopup(currentUser, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const tokenEmail =
        (result as unknown as { _tokenResponse?: { email?: string } })?._tokenResponse?.email || null;
      return finalize(credential?.accessToken, extractEmailFromAdditionalToken(tokenEmail, result.user));
    }

    if (!hasGoogleProvider && !forceAccountSwitch) {
      const result = await linkWithPopup(currentUser, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const tokenEmail =
        (result as unknown as { _tokenResponse?: { email?: string } })?._tokenResponse?.email || null;
      return finalize(credential?.accessToken, extractEmailFromAdditionalToken(tokenEmail, result.user));
    }

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const tokenEmail =
      (result as unknown as { _tokenResponse?: { email?: string } })?._tokenResponse?.email || null;
    return finalize(credential?.accessToken, extractEmailFromAdditionalToken(tokenEmail, result.user));
  } catch (err: unknown) {
    const fbErr = err as { code?: string; message?: string; customData?: { email?: string } };
    const code = fbErr?.code || '';

    // Se l'account Google esiste già come utente Firebase separato, prova a recuperare il token senza cambiare sessione
    if (
      code === 'auth/credential-already-in-use' ||
      code === 'auth/email-already-in-use' ||
      code === 'auth/account-exists-with-different-credential'
    ) {
      const credFromErr = GoogleAuthProvider.credentialFromError(err as never);
      if (credFromErr?.accessToken) {
        return finalize(credFromErr.accessToken, fbErr.customData?.email || loginHint?.trim() || null);
      }
      throw new Error(
        'Questo account Google è già collegato a un altro accesso. Usa "Cambia account Google" per completare la connessione.'
      );
    }

    if (code === 'auth/provider-already-linked') {
      const result = await reauthenticateWithPopup(currentUser, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const tokenEmail =
        (result as unknown as { _tokenResponse?: { email?: string } })?._tokenResponse?.email || null;
      return finalize(credential?.accessToken, extractEmailFromAdditionalToken(tokenEmail, result.user));
    }

    if (code === 'auth/user-mismatch') {
      throw new Error(
        'Hai selezionato un account Google diverso da quello già collegato al tuo profilo. Seleziona lo stesso account oppure usa "Cambia account Google".'
      );
    }

    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Accesso annullato prima del completamento.');
    }

    if (code === 'auth/popup-blocked') {
      throw new Error('Finestra pop-up bloccata dal browser. Consenti i pop-up per questo sito e riprova.');
    }

    throw new Error(fbErr?.message || 'Errore durante la connessione a Google Calendar.');
  }
}

async function googleFetch<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    clearGoogleCalendarSession();
    throw new GoogleCalendarAuthError(
      'Sessione Google Calendar scaduta o revocata. Riconnetti l\'account Google.',
      401
    );
  }

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || '';
    } catch {
      detail = '';
    }
    throw new Error(detail || `Errore Google Calendar (HTTP ${res.status}).`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export async function fetchGoogleCalendars(token: string): Promise<GoogleCalendarListItem[]> {
  const data = await googleFetch<{ items?: GoogleCalendarListItem[] }>(
    `${CALENDAR_API_BASE}/users/me/calendarList?minAccessRole=reader&showHidden=false`,
    token
  );
  return data.items || [];
}

export async function fetchGoogleEvents(
  token: string,
  calendarId: string,
  timeMinIso: string,
  timeMaxIso: string
): Promise<GoogleCalendarEvent[]> {
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: timeMinIso,
    timeMax: timeMaxIso,
    maxResults: '250',
  });
  const data = await googleFetch<{ items?: GoogleCalendarEvent[] }>(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
    token
  );
  return (data.items || []).filter((e) => e.status !== 'cancelled');
}

function addDaysIso(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function buildGoogleEventBody(input: GoogleCalendarEventPayload) {
  const tz = input.timeZone || DEFAULT_TIMEZONE;
  const base: Record<string, unknown> = {
    summary: input.summary.trim(),
    description: input.description?.trim() || undefined,
    location: input.location?.trim() || undefined,
  };

  if (input.allDay) {
    const inclusiveEnd = input.dateEnd && input.dateEnd >= input.dateStart ? input.dateEnd : input.dateStart;
    return {
      ...base,
      start: { date: input.dateStart },
      end: { date: addDaysIso(inclusiveEnd, 1) },
    };
  }

  const startTime = input.timeStart && /^\d{2}:\d{2}$/.test(input.timeStart) ? input.timeStart : '09:00';
  const endTime = input.timeEnd && /^\d{2}:\d{2}$/.test(input.timeEnd) ? input.timeEnd : '10:00';
  const endDate = input.dateEnd && input.dateEnd >= input.dateStart ? input.dateEnd : input.dateStart;

  const startIsoLocal = `${input.dateStart}T${startTime}:00`;
  const endIsoLocal =
    endDate === input.dateStart && endTime <= startTime
      ? `${addDaysIso(endDate, 1)}T${endTime}:00`
      : `${endDate}T${endTime}:00`;

  return {
    ...base,
    start: { dateTime: startIsoLocal, timeZone: tz },
    end: { dateTime: endIsoLocal, timeZone: tz },
  };
}

export async function createGoogleEvent(
  token: string,
  calendarId: string,
  input: GoogleCalendarEventPayload
): Promise<GoogleCalendarEvent> {
  return googleFetch<GoogleCalendarEvent>(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`,
    token,
    {
      method: 'POST',
      body: JSON.stringify(buildGoogleEventBody(input)),
    }
  );
}

export async function updateGoogleEvent(
  token: string,
  calendarId: string,
  eventId: string,
  input: GoogleCalendarEventPayload
): Promise<GoogleCalendarEvent> {
  return googleFetch<GoogleCalendarEvent>(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify(buildGoogleEventBody(input)),
    }
  );
}

export async function deleteGoogleEvent(
  token: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  await googleFetch<void>(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    token,
    { method: 'DELETE' }
  );
}

/** Estrae la data locale YYYY-MM-DD da un evento Google Calendar */
export function getGoogleEventDateIso(ev: GoogleCalendarEvent): string {
  if (ev.start?.date) return ev.start.date.slice(0, 10);
  if (ev.start?.dateTime) {
    const dt = new Date(ev.start.dateTime);
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    return ev.start.dateTime.slice(0, 10);
  }
  return '';
}

/** Estrae la data finale inclusiva YYYY-MM-DD (Google all-day usa end esclusivo) */
export function getGoogleEventEndDateInclusive(ev: GoogleCalendarEvent): string {
  if (ev.end?.date) {
    const start = ev.start?.date || ev.end.date;
    const endMinus = addDaysIso(ev.end.date.slice(0, 10), -1);
    return endMinus >= start ? endMinus : start;
  }
  if (ev.end?.dateTime) {
    const dt = new Date(ev.end.dateTime);
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    return ev.end.dateTime.slice(0, 10);
  }
  return getGoogleEventDateIso(ev);
}

/** Estrae orario HH:MM leggibile (o null se evento giornata intera) */
export function getGoogleEventTimeRange(ev: GoogleCalendarEvent): string | null {
  if (ev.start?.date && !ev.start?.dateTime) return null;
  const fmt = (iso?: string) => {
    if (!iso) return '';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso.slice(11, 16);
    return dt.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  };
  const s = fmt(ev.start?.dateTime);
  const e = fmt(ev.end?.dateTime);
  if (!s) return null;
  return e ? `${s} – ${e}` : s;
}

export function getGoogleEventTimeInput(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(11, 16);
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

export function isCalendarWritable(cal?: GoogleCalendarListItem | null): boolean {
  return cal?.accessRole === 'owner' || cal?.accessRole === 'writer';
}

export function getGoogleCalendarDisplayName(cal: GoogleCalendarListItem): string {
  return cal.summaryOverride || cal.summary || cal.id;
}
