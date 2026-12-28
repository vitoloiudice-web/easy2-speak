import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Link2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  CheckCircle2,
  Trash2,
  Unplug,
  Upload,
  X,
  Users,
  AlertTriangle,
  Building2,
} from 'lucide-react';
import { type AnagraficaEnte, type EventoAssocia, type TurnoEvento } from '../types';
import { oggiLocaleIso } from '../utils/date';
import {
  GoogleCalendarAuthError,
  clearGoogleCalendarSession,
  connectGoogleCalendar,
  createGoogleEvent,
  deleteGoogleEvent,
  fetchGoogleCalendars,
  fetchGoogleEvents,
  getGoogleCalendarDisplayName,
  getGoogleCalendarEmail,
  getGoogleCalendarToken,
  getGoogleEventDateIso,
  getGoogleEventEndDateInclusive,
  getGoogleEventTimeInput,
  getGoogleEventTimeRange,
  isCalendarWritable,
  updateGoogleEvent,
  type GoogleCalendarEvent,
  type GoogleCalendarEventPayload,
  type GoogleCalendarListItem,
} from '../utils/googleCalendar';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';
import { BottoneStampa } from './ui/BottoneStampa';
import { useDialog } from './DialogProvider';
import { escapeHtml, formatDenominazioneEnte, stampaDocumentoHtml } from '../utils/stampa';

interface Props {
  eventi: EventoAssocia[];
  turni: TurnoEvento[];
  anagraficaEnte: AnagraficaEnte | null;
  onApriEventi: () => void;
  onApriAnagrafica: () => void;
}

type FiltroFonte = 'tutti' | 'google' | 'e2s';

const NOMI_MESI = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
];

const GIORNI_SETTIMANA = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

function GoogleGlyph() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-4 h-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(y: number, mZeroBased: number, d: number): string {
  return `${y}-${pad2(mZeroBased + 1)}-${pad2(d)}`;
}

function formatDataIt(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function buildMonthCells(year: number, monthZeroBased: number) {
  const firstDay = new Date(year, monthZeroBased, 1);
  const offsetMon = (firstDay.getDay() + 6) % 7; // 0 = Lun ... 6 = Dom
  const daysInMonth = new Date(year, monthZeroBased + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthZeroBased, 0).getDate();

  const cells: { iso: string; day: number; inMonth: boolean }[] = [];

  for (let i = offsetMon - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    const prevDate = new Date(year, monthZeroBased - 1, d);
    cells.push({
      iso: toIsoDate(prevDate.getFullYear(), prevDate.getMonth(), d),
      day: d,
      inMonth: false,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      iso: toIsoDate(year, monthZeroBased, d),
      day: d,
      inMonth: true,
    });
  }

  while (cells.length % 7 !== 0 || cells.length < 35) {
    const nextIdx = cells.length - offsetMon - daysInMonth + 1;
    const nextDate = new Date(year, monthZeroBased + 1, nextIdx);
    cells.push({
      iso: toIsoDate(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
      day: nextDate.getDate(),
      inMonth: false,
    });
  }

  return cells;
}

export default function ModuloAgenda({
  eventi,
  turni,
  anagraficaEnte,
  onApriEventi,
  onApriAnagrafica,
}: Props) {
  const { conferma, notifica } = useDialog();

  const oggiIso = oggiLocaleIso();
  const [annoVista, setAnnoVista] = useState(() => Number(oggiIso.slice(0, 4)));
  const [meseVista, setMeseVista] = useState(() => Number(oggiIso.slice(5, 7)) - 1);
  const [giornoSelezionato, setGiornoSelezionato] = useState<string | null>(null);
  const [filtroFonte, setFiltroFonte] = useState<FiltroFonte>('tutti');

  // Stato Google Calendar (token SOLO in memoria)
  const [token, setToken] = useState<string | null>(() => getGoogleCalendarToken());
  const [googleEmail, setGoogleEmail] = useState<string | null>(() => getGoogleCalendarEmail());
  const [connessioneInCorso, setConnessioneInCorso] = useState(false);
  const [erroreAuth, setErroreAuth] = useState<string | null>(null);

  const [calendari, setCalendari] = useState<GoogleCalendarListItem[]>([]);
  const [calendarIdSelezionato, setCalendarIdSelezionato] = useState<string>('primary');
  const [eventiGoogle, setEventiGoogle] = useState<GoogleCalendarEvent[]>([]);
  const [caricamentoCalendari, setCaricamentoCalendari] = useState(false);
  const [caricamentoEventi, setCaricamentoEventi] = useState(false);
  const [erroreApi, setErroreApi] = useState<string | null>(null);
  const [operazioneInCorso, setOperazioneInCorso] = useState(false);

  // Stato modale crea/modifica evento Google Calendar
  const [modaleAperta, setModaleAperta] = useState(false);
  const [eventoInModifica, setEventoInModifica] = useState<GoogleCalendarEvent | null>(null);
  const [formSummary, setFormSummary] = useState('');
  const [formAllDay, setFormAllDay] = useState(false);
  const [formDateStart, setFormDateStart] = useState(oggiIso);
  const [formDateEnd, setFormDateEnd] = useState(oggiIso);
  const [formTimeStart, setFormTimeStart] = useState('09:00');
  const [formTimeEnd, setFormTimeEnd] = useState('10:00');
  const [formLocation, setFormLocation] = useState('');
  const [formDescription, setFormDescription] = useState('');

  const emailAssociazione = (anagraficaEnte?.email || '').trim();
  const emailAssociazioneValida = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAssociazione);
  const denominazioneEnte = formatDenominazioneEnte(anagraficaEnte);

  const corrispondenzaEmail: 'match' | 'mismatch' | 'missing' | 'none' = !token
    ? 'none'
    : !emailAssociazioneValida
      ? 'missing'
      : googleEmail && googleEmail.toLowerCase() === emailAssociazione.toLowerCase()
        ? 'match'
        : 'mismatch';

  const calendarioAttivo = useMemo(
    () => calendari.find((c) => c.id === calendarIdSelezionato) || null,
    [calendari, calendarIdSelezionato]
  );

  const puoScrivereGoogle = Boolean(token) && (calendarioAttivo ? isCalendarWritable(calendarioAttivo) : true);

  const celleMese = useMemo(() => buildMonthCells(annoVista, meseVista), [annoVista, meseVista]);

  const caricaCalendari = useCallback(
    async (activeToken: string) => {
      setCaricamentoCalendari(true);
      setErroreApi(null);
      try {
        const list = await fetchGoogleCalendars(activeToken);
        setCalendari(list);
        if (list.length > 0) {
          const matchEnte = emailAssociazioneValida
            ? list.find((c) => c.id.toLowerCase() === emailAssociazione.toLowerCase())
            : null;
          const primary = list.find((c) => c.primary);
          const chosen = matchEnte || primary || list[0];
          setCalendarIdSelezionato((prev) => (list.some((c) => c.id === prev) ? prev : chosen.id));
        }
      } catch (err: unknown) {
        if (err instanceof GoogleCalendarAuthError) {
          setToken(null);
          setGoogleEmail(null);
          setCalendari([]);
          setEventiGoogle([]);
          setErroreAuth(err.message);
        } else {
          setErroreApi(err instanceof Error ? err.message : 'Errore caricamento calendari Google.');
        }
      } finally {
        setCaricamentoCalendari(false);
      }
    },
    [emailAssociazione, emailAssociazioneValida]
  );

  const caricaEventiPeriodo = useCallback(
    async (activeToken: string, calId: string, cells: { iso: string }[]) => {
      if (!activeToken || !calId || cells.length === 0) return;
      setCaricamentoEventi(true);
      setErroreApi(null);
      try {
        const startIso = `${cells[0].iso}T00:00:00Z`;
        const endIso = `${cells[cells.length - 1].iso}T23:59:59Z`;
        const items = await fetchGoogleEvents(activeToken, calId, startIso, endIso);
        setEventiGoogle(items);
      } catch (err: unknown) {
        if (err instanceof GoogleCalendarAuthError) {
          setToken(null);
          setGoogleEmail(null);
          setCalendari([]);
          setEventiGoogle([]);
          setErroreAuth(err.message);
        } else {
          setErroreApi(err instanceof Error ? err.message : 'Errore caricamento eventi Google Calendar.');
        }
      } finally {
        setCaricamentoEventi(false);
      }
    },
    []
  );

  useEffect(() => {
    if (token && calendari.length === 0 && !caricamentoCalendari) {
      void caricaCalendari(token);
    }
  }, [token, calendari.length, caricamentoCalendari, caricaCalendari]);

  useEffect(() => {
    if (token && calendarIdSelezionato && celleMese.length > 0) {
      void caricaEventiPeriodo(token, calendarIdSelezionato, celleMese);
    }
  }, [token, calendarIdSelezionato, celleMese, caricaEventiPeriodo]);

  const handleConnetti = async (forceAccountSwitch = false) => {
    setConnessioneInCorso(true);
    setErroreAuth(null);
    setErroreApi(null);
    try {
      const session = await connectGoogleCalendar(emailAssociazioneValida ? emailAssociazione : undefined, forceAccountSwitch);
      setToken(session.accessToken);
      setGoogleEmail(session.googleEmail);
      setCalendari([]);
      setEventiGoogle([]);
      await caricaCalendari(session.accessToken);
      notifica('Google Calendar collegato.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Errore connessione Google Calendar.';
      setErroreAuth(msg);
      notifica(msg, 'error');
    } finally {
      setConnessioneInCorso(false);
    }
  };

  const handleDisconnetti = () => {
    clearGoogleCalendarSession();
    setToken(null);
    setGoogleEmail(null);
    setCalendari([]);
    setEventiGoogle([]);
    setErroreAuth(null);
    setErroreApi(null);
    notifica('Connessione Google Calendar chiusa.', 'info');
  };

  const spostaMese = (delta: number) => {
    const next = new Date(annoVista, meseVista + delta, 1);
    setAnnoVista(next.getFullYear());
    setMeseVista(next.getMonth());
    setGiornoSelezionato(null);
  };

  const vaiAOggi = () => {
    setAnnoVista(Number(oggiIso.slice(0, 4)));
    setMeseVista(Number(oggiIso.slice(5, 7)) - 1);
    setGiornoSelezionato(oggiIso);
  };

  // Mappa conteggi turni per evento E2S
  const mappaTurniEvento = useMemo(() => {
    const m: Record<string, { tot: number; coperti: number }> = {};
    for (const t of turni) {
      if (!m[t.eventoId]) m[t.eventoId] = { tot: 0, coperti: 0 };
      m[t.eventoId].tot += 1;
      if ((t.assegnatiIds || []).length >= t.volontariRichiesti) {
        m[t.eventoId].coperti += 1;
      }
    }
    return m;
  }, [turni]);

  // Eventi unificati nel range visibile (solo dati reali Firestore / Google Calendar)
  const inizioRange = celleMese[0]?.iso || '';
  const fineRange = celleMese[celleMese.length - 1]?.iso || '';

  const chiaviGooglePresenti = useMemo(() => {
    const set = new Set<string>();
    for (const ev of eventiGoogle) {
      const d = getGoogleEventDateIso(ev);
      const t = (ev.summary || '').trim().toLowerCase();
      if (d && t) set.add(`${d}|${t}`);
    }
    return set;
  }, [eventiGoogle]);

  const eventiGoogleNelMese = useMemo(() => {
    if (!token) return [];
    return eventiGoogle.filter((ev) => {
      const d = getGoogleEventDateIso(ev);
      return d >= inizioRange && d <= fineRange;
    });
  }, [token, eventiGoogle, inizioRange, fineRange]);

  const eventiE2sNelMese = useMemo(() => {
    return eventi.filter((ev) => ev.data >= inizioRange && ev.data <= fineRange);
  }, [eventi, inizioRange, fineRange]);

  // Mappa per giorno YYYY-MM-DD per il rendering celle
  const mappaGiorni = useMemo(() => {
    const m: Record<string, { google: GoogleCalendarEvent[]; e2s: EventoAssocia[] }> = {};
    for (const ev of eventiGoogleNelMese) {
      const d = getGoogleEventDateIso(ev);
      if (!d) continue;
      if (!m[d]) m[d] = { google: [], e2s: [] };
      m[d].google.push(ev);
    }
    for (const ev of eventiE2sNelMese) {
      if (!m[ev.data]) m[ev.data] = { google: [], e2s: [] };
      m[ev.data].e2s.push(ev);
    }
    return m;
  }, [eventiGoogleNelMese, eventiE2sNelMese]);

  type RigaUnificata =
    | {
        chiave: string;
        fonte: 'google';
        data: string;
        oraOrdine: string;
        oraLabel: string;
        titolo: string;
        luogo?: string;
        raw: GoogleCalendarEvent;
      }
    | {
        chiave: string;
        fonte: 'e2s';
        data: string;
        oraOrdine: string;
        oraLabel: string;
        titolo: string;
        luogo?: string;
        raw: EventoAssocia;
      };

  const listaFiltrata = useMemo<RigaUnificata[]>(() => {
    const rows: RigaUnificata[] = [];

    if (filtroFonte === 'tutti' || filtroFonte === 'google') {
      for (const ev of eventiGoogleNelMese) {
        const d = getGoogleEventDateIso(ev);
        if (giornoSelezionato && d !== giornoSelezionato) continue;
        const range = getGoogleEventTimeRange(ev);
        rows.push({
          chiave: `g_${ev.id}`,
          fonte: 'google',
          data: d,
          oraOrdine: range ? range.slice(0, 5) : '00:00',
          oraLabel: range || 'Intera giornata',
          titolo: ev.summary || '(Senza titolo)',
          luogo: ev.location,
          raw: ev,
        });
      }
    }

    if (filtroFonte === 'tutti' || filtroFonte === 'e2s') {
      for (const ev of eventiE2sNelMese) {
        if (giornoSelezionato && ev.data !== giornoSelezionato) continue;
        rows.push({
          chiave: `e_${ev.id}`,
          fonte: 'e2s',
          data: ev.data,
          oraOrdine: ev.oraInizio || '00:00',
          oraLabel: ev.oraInizio && ev.oraFine ? `${ev.oraInizio} – ${ev.oraFine}` : ev.oraInizio || 'Orario n/d',
          titolo: ev.titolo,
          luogo: ev.luogo,
          raw: ev,
        });
      }
    }

    return rows.sort((a, b) => {
      if (a.data !== b.data) return a.data.localeCompare(b.data);
      if (a.oraOrdine !== b.oraOrdine) return a.oraOrdine.localeCompare(b.oraOrdine);
      return a.titolo.localeCompare(b.titolo, 'it');
    });
  }, [filtroFonte, eventiGoogleNelMese, eventiE2sNelMese, giornoSelezionato]);

  const apriNuovoEventoGoogle = (dataDefault?: string) => {
    setEventoInModifica(null);
    const d = dataDefault || giornoSelezionato || oggiIso;
    setFormSummary('');
    setFormAllDay(false);
    setFormDateStart(d);
    setFormDateEnd(d);
    setFormTimeStart('09:00');
    setFormTimeEnd('10:00');
    setFormLocation('');
    setFormDescription('');
    setModaleAperta(true);
  };

  const apriModificaEventoGoogle = (ev: GoogleCalendarEvent) => {
    setEventoInModifica(ev);
    const allDay = Boolean(ev.start?.date && !ev.start?.dateTime);
    setFormSummary(ev.summary || '');
    setFormAllDay(allDay);
    setFormDateStart(getGoogleEventDateIso(ev) || oggiIso);
    setFormDateEnd(getGoogleEventEndDateInclusive(ev) || oggiIso);
    setFormTimeStart(allDay ? '09:00' : getGoogleEventTimeInput(ev.start?.dateTime) || '09:00');
    setFormTimeEnd(allDay ? '10:00' : getGoogleEventTimeInput(ev.end?.dateTime) || '10:00');
    setFormLocation(ev.location || '');
    setFormDescription(ev.description || '');
    setModaleAperta(true);
  };

  const salvaEventoGoogle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setErroreAuth('Connetti Google Calendar prima di salvare eventi.');
      return;
    }
    if (!formSummary.trim() || !formDateStart) {
      notifica('Compila titolo e data di inizio.', 'error');
      return;
    }
    if (!formAllDay && formDateEnd === formDateStart && formTimeEnd <= formTimeStart) {
      notifica('L\'orario di fine deve essere successivo all\'inizio.', 'error');
      return;
    }

    const nomeCal = calendarioAttivo ? getGoogleCalendarDisplayName(calendarioAttivo) : 'Principale';
    const azioneLabel = eventoInModifica ? 'Aggiornare' : 'Creare';
    const ok = await conferma({
      titolo: eventoInModifica ? 'Conferma modifica su Google Calendar' : 'Conferma nuovo evento su Google Calendar',
      messaggio: `${azioneLabel} l'evento "${formSummary.trim()}" (${formatDataIt(formDateStart)}${
        formAllDay ? ', intera giornata' : `, ${formTimeStart}–${formTimeEnd}`
      }) sul calendario Google "${nomeCal}"?`,
      testoConferma: eventoInModifica ? 'Aggiorna evento' : 'Crea evento',
      testoAnnulla: 'Annulla',
      distruttiva: false,
    });
    if (!ok) return;

    const payload: GoogleCalendarEventPayload = {
      summary: formSummary.trim(),
      description: formDescription.trim() || undefined,
      location: formLocation.trim() || undefined,
      allDay: formAllDay,
      dateStart: formDateStart,
      dateEnd: formDateEnd || formDateStart,
      timeStart: formAllDay ? undefined : formTimeStart,
      timeEnd: formAllDay ? undefined : formTimeEnd,
      timeZone: calendarioAttivo?.timeZone || 'Europe/Rome',
    };

    setOperazioneInCorso(true);
    try {
      if (eventoInModifica) {
        await updateGoogleEvent(token, calendarIdSelezionato, eventoInModifica.id, payload);
        notifica('Evento Google Calendar aggiornato.', 'success');
      } else {
        await createGoogleEvent(token, calendarIdSelezionato, payload);
        notifica('Evento creato su Google Calendar.', 'success');
      }
      setModaleAperta(false);
      await caricaEventiPeriodo(token, calendarIdSelezionato, celleMese);
    } catch (err: unknown) {
      if (err instanceof GoogleCalendarAuthError) {
        setToken(null);
        setGoogleEmail(null);
        setErroreAuth(err.message);
      } else {
        notifica(err instanceof Error ? err.message : 'Errore salvataggio evento Google.', 'error');
      }
    } finally {
      setOperazioneInCorso(false);
    }
  };

  const eliminaEventoGoogleHandler = async (ev: GoogleCalendarEvent) => {
    if (!token) return;
    const nomeCal = calendarioAttivo ? getGoogleCalendarDisplayName(calendarioAttivo) : 'Principale';
    const dataIso = getGoogleEventDateIso(ev);
    const ok = await conferma({
      titolo: 'Elimina evento da Google Calendar',
      messaggio: `Eliminare definitivamente "${ev.summary || '(Senza titolo)'}" (${formatDataIt(
        dataIso
      )}) dal calendario Google "${nomeCal}"? L'operazione non è reversibile.`,
      testoConferma: 'Elimina evento',
      testoAnnulla: 'Annulla',
      distruttiva: true,
    });
    if (!ok) return;

    setOperazioneInCorso(true);
    try {
      await deleteGoogleEvent(token, calendarIdSelezionato, ev.id);
      notifica('Evento eliminato da Google Calendar.', 'success');
      await caricaEventiPeriodo(token, calendarIdSelezionato, celleMese);
    } catch (err: unknown) {
      if (err instanceof GoogleCalendarAuthError) {
        setToken(null);
        setGoogleEmail(null);
        setErroreAuth(err.message);
      } else {
        notifica(err instanceof Error ? err.message : 'Errore eliminazione evento Google.', 'error');
      }
    } finally {
      setOperazioneInCorso(false);
    }
  };

  const pubblicaEventoE2sSuGoogle = async (ev: EventoAssocia) => {
    if (!token) {
      notifica('Connetti prima il calendario Google dell\'associazione.', 'info');
      return;
    }
    if (!puoScrivereGoogle) {
      notifica('Il calendario Google selezionato è in sola lettura.', 'error');
      return;
    }
    const nomeCal = calendarioAttivo ? getGoogleCalendarDisplayName(calendarioAttivo) : 'Principale';
    const ok = await conferma({
      titolo: 'Pubblica evento E2S su Google Calendar',
      messaggio: `Creare una copia dell'evento "${ev.titolo}" (${formatDataIt(ev.data)}, ${ev.oraInizio}–${ev.oraFine}) sul calendario Google "${nomeCal}"?`,
      testoConferma: 'Pubblica su Google',
      testoAnnulla: 'Annulla',
      distruttiva: false,
    });
    if (!ok) return;

    const infoTurni = mappaTurniEvento[ev.id];
    const righeDesc = [
      `Evento gestito in E2S gestionale (${denominazioneEnte})`,
      ev.note ? ev.note : '',
      infoTurni ? `Turni programmati: ${infoTurni.tot} (${infoTurni.coperti} coperti)` : '',
    ]
      .filter(Boolean)
      .join('\n');

    setOperazioneInCorso(true);
    try {
      await createGoogleEvent(token, calendarIdSelezionato, {
        summary: ev.titolo,
        description: righeDesc,
        location: ev.luogo || undefined,
        allDay: false,
        dateStart: ev.data,
        dateEnd: ev.data,
        timeStart: ev.oraInizio || '09:00',
        timeEnd: ev.oraFine || '10:00',
        timeZone: calendarioAttivo?.timeZone || 'Europe/Rome',
      });
      notifica(`"${ev.titolo}" pubblicato su Google Calendar.`, 'success');
      await caricaEventiPeriodo(token, calendarIdSelezionato, celleMese);
    } catch (err: unknown) {
      if (err instanceof GoogleCalendarAuthError) {
        setToken(null);
        setGoogleEmail(null);
        setErroreAuth(err.message);
      } else {
        notifica(err instanceof Error ? err.message : 'Errore pubblicazione su Google Calendar.', 'error');
      }
    } finally {
      setOperazioneInCorso(false);
    }
  };

  const stampaElencoAgenda = () => {
    const nomeMese = NOMI_MESI[meseVista];
    const righeOrdinate = [...listaFiltrata].sort((a, b) => {
      if (a.data !== b.data) return a.data.localeCompare(b.data);
      if (a.oraOrdine !== b.oraOrdine) return a.oraOrdine.localeCompare(b.oraOrdine);
      return a.titolo.localeCompare(b.titolo, 'it');
    });

    const righeHtml =
      righeOrdinate.length > 0
        ? righeOrdinate
            .map(
              (r) => `
              <tr>
                <td class="pdf-nowrap">${escapeHtml(formatDataIt(r.data))}</td>
                <td class="pdf-nowrap">${escapeHtml(r.oraLabel)}</td>
                <td class="pdf-nowrap">${r.fonte === 'google' ? 'Google Calendar' : 'Eventi &amp; Turni'}</td>
                <td><strong>${escapeHtml(r.titolo)}</strong></td>
                <td>${escapeHtml(r.luogo || '-')}</td>
              </tr>`
            )
            .join('')
        : '<tr><td colspan="5" class="pdf-empty">Nessun evento presente nel periodo selezionato.</td></tr>';

    const corpoHtml = `
      <table>
        <thead>
          <tr>
            <th style="width:14%;">Data</th>
            <th style="width:16%;">Orario</th>
            <th style="width:17%;">Fonte</th>
            <th style="width:31%;">Titolo</th>
            <th style="width:22%;">Luogo</th>
          </tr>
        </thead>
        <tbody>${righeHtml}</tbody>
      </table>
      <div class="pdf-footer-meta">
        <div>Totale eventi: <strong>${righeOrdinate.length}</strong></div>
        <div>Filtro: ${escapeHtml(filtroFonte)}${giornoSelezionato ? ` · Giorno ${escapeHtml(formatDataIt(giornoSelezionato))}` : ''}</div>
      </div>
    `;

    stampaDocumentoHtml(`Agenda — ${nomeMese} ${annoVista}`, corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      nomeFilePdf: `Agenda_${nomeMese.toLowerCase()}.pdf`,
      sottotitolo: `Periodo: <strong>${escapeHtml(
        giornoSelezionato ? formatDataIt(giornoSelezionato) : `${nomeMese} ${annoVista}`
      )}</strong> · Elenco ordinato per data`,
    });
  };

  return (
    <div className="space-y-5">
      <GuidaModulo
        titolo="Guida Rapida Agenda & Sincronizzazione Google Calendar"
        sintesi="Calendario unificato con Google Calendar dell'associazione e gli eventi interni di Eventi & Turni."
        punti={[
          {
            titolo: '01. Email associativa & connessione',
            dettaglio:
              'Controlla che l\'indirizzo Gmail di Easy2Speak APS sia impostato nell\'Anagrafica Ente (accessibile dal Cruscotto o dal logo in alto a sinistra). Clicca "Accedi con Google" per collegare Google Calendar con il permesso dell\'utente e selezionare il calendario condiviso.',
          },
          {
            titolo: '02. Calendario mensile unificato',
            dettaglio:
              'Visualizza insieme gli eventi live di Google Calendar (blu) e gli eventi registrati in Eventi & Turni (verde). Clicca un giorno per filtrare i dettagli nella lista sottostante.',
          },
          {
            titolo: '03. Gestione & pubblicazione sicura',
            dettaglio:
              'Crea, modifica o elimina eventi Google Calendar (sempre previa conferma esplicita) oppure pubblica un evento interno di Eventi & Turni sul calendario dell\'associazione.',
          },
        ]}
        avvisoNormativo="Il token di accesso Google Calendar resta esclusivamente nella memoria temporanea della pagina e non viene salvato nel browser né nel backup JSON. Ogni modifica o eliminazione su Google Calendar richiede conferma esplicita."
      />

      {/* 01. Connessione Google Calendar Associazione */}
      <section className="bg-white rounded-xl border border-[#DDE3ED] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <HeaderCardInfo
              infoTitolo="01. Collegamento Google Calendar Associazione"
              infoTesto="L'email Google di riferimento viene letta automaticamente dall'Anagrafica Ente gestita nel Cruscotto e precompilata nella finestra di selezione account Google. Se l'account collegato ha accesso a un calendario condiviso dell'associazione, puoi sceglierlo dal menu a tendina."
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A6D] flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" />
                01. Connessione account Google associazione
              </div>
            </HeaderCardInfo>
            <p className="text-xs text-slate-600 mt-1">
              Email associativa in Anagrafica Ente:{' '}
              {emailAssociazioneValida ? (
                <span className="font-mono font-semibold text-slate-900">{emailAssociazione}</span>
              ) : (
                <span className="font-semibold text-[#B47B00]">Non ancora impostata</span>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onApriAnagrafica}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDE3ED] bg-[#F3F5F9] hover:bg-[#EAF0F8] text-xs font-semibold text-[#1E3A6D] cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5" />
            Modifica Anagrafica
          </button>
        </div>

        {!emailAssociazioneValida && (
          <div className="p-3 rounded-lg bg-[#FEF8E7] border border-[#EBD596] flex items-start gap-2.5 text-xs text-[#8A5D00]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              Inserisci l&apos;indirizzo Gmail di <strong>{denominazioneEnte}</strong> nell&apos;Anagrafica Ente per
              preselezionare automaticamente l&apos;account Google dell&apos;associazione e verificarne la corrispondenza.
            </div>
          </div>
        )}

        {erroreAuth && (
          <div className="p-3 rounded-lg bg-[#FDEEEF] border border-[#EBC0C6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#A62639]">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{erroreAuth}</span>
            </div>
            <button
              type="button"
              onClick={() => void handleConnetti(true)}
              disabled={connessioneInCorso}
              className="px-3 py-1 rounded-lg bg-white border border-[#EBC0C6] text-[#A62639] font-semibold hover:bg-red-50 cursor-pointer"
            >
              Cambia account Google
            </button>
          </div>
        )}

        {!token ? (
          <div className="rounded-xl border border-[#C8D6EA] bg-[#F8FAFC] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <div className="text-sm font-bold text-slate-900">
                Sincronizza Google Calendar di {denominazioneEnte}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Collegando l&apos;account Google dell&apos;associazione potrai consultare in tempo reale il calendario
                condiviso, creare o aggiornare appuntamenti e pubblicare gli eventi registrati in{' '}
                <strong>Eventi &amp; Turni</strong>. Nessun dato viene mostrato prima della connessione.
              </p>
            </div>
            <div className="flex flex-col sm:items-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleConnetti(false)}
                disabled={connessioneInCorso}
                className="inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg bg-white border border-[#747775] hover:bg-slate-50 text-[#1F1F1F] text-sm font-medium shadow-xs transition cursor-pointer disabled:opacity-60 min-h-[42px]"
              >
                <GoogleGlyph />
                <span>{connessioneInCorso ? 'Connessione...' : 'Accedi con Google'}</span>
              </button>
              <span className="text-[11px] text-slate-500">
                Accesso in memoria · Disattivabile in qualsiasi momento
              </span>
            </div>
          </div>
        ) : (
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {corrispondenzaEmail === 'match' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EDF7F2] border border-[#C6E5D6] text-[#1B7A54] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Account ente verificato: <span className="font-mono">{googleEmail}</span>
                  </span>
                )}
                {corrispondenzaEmail === 'mismatch' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FEF8E7] border border-[#EBD596] text-[#8A5D00] font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Connesso: <span className="font-mono">{googleEmail || 'Account Google'}</span> (diverso da Anagrafica)
                  </span>
                )}
                {corrispondenzaEmail === 'missing' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EAF0F8] border border-[#C8D6EA] text-[#1E3A6D] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Connesso: <span className="font-mono">{googleEmail || 'Account Google'}</span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void caricaEventiPeriodo(token, calendarIdSelezionato, celleMese)}
                  disabled={caricamentoEventi || caricamentoCalendari}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${caricamentoEventi ? 'animate-spin' : ''}`} />
                  Sincronizza
                </button>
                <button
                  type="button"
                  onClick={() => void handleConnetti(true)}
                  disabled={connessioneInCorso}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C8D6EA] bg-[#EAF0F8] hover:bg-[#DCE6F4] text-xs font-semibold text-[#1E3A6D] cursor-pointer"
                >
                  Cambia account
                </button>
                <button
                  type="button"
                  onClick={handleDisconnetti}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#EBC0C6] bg-[#FDEEEF] hover:bg-red-100 text-xs font-semibold text-[#A62639] cursor-pointer"
                >
                  <Unplug className="w-3.5 h-3.5" />
                  Disconnetti
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Calendario Google attivo
                </label>
                <select
                  value={calendarIdSelezionato}
                  onChange={(e) => setCalendarIdSelezionato(e.target.value)}
                  disabled={caricamentoCalendari || calendari.length === 0}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs sm:text-sm min-h-[40px]"
                >
                  {calendari.length === 0 ? (
                    <option value="primary">
                      {caricamentoCalendari ? 'Caricamento calendari...' : 'Calendario principale'}
                    </option>
                  ) : (
                    calendari.map((c) => (
                      <option key={c.id} value={c.id}>
                        {getGoogleCalendarDisplayName(c)}
                        {c.primary ? ' (Principale)' : ''}
                        {!isCalendarWritable(c) ? ' — Sola lettura' : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="text-xs text-slate-500">
                {calendarioAttivo && !isCalendarWritable(calendarioAttivo) ? (
                  <span className="text-[#8A5D00] font-semibold">
                    Questo calendario è condiviso in sola lettura: puoi consultare gli eventi ma non modificarli.
                  </span>
                ) : (
                  <span>
                    Gli eventi creati, modificati o eliminati vengono aggiornati sul calendario selezionato previa tua
                    conferma.
                  </span>
                )}
              </div>
            </div>

            {erroreApi && (
              <div className="p-3 rounded-lg bg-[#FDEEEF] border border-[#EBC0C6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#A62639]">
                <span>{erroreApi}</span>
                <button
                  type="button"
                  onClick={() => void caricaEventiPeriodo(token, calendarIdSelezionato, celleMese)}
                  className="px-2.5 py-1 rounded bg-white border border-[#EBC0C6] font-semibold cursor-pointer"
                >
                  Riprova
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 02. Vista Agenda Mensile */}
      <section className="bg-white rounded-xl border border-[#DDE3ED] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <HeaderCardInfo
            infoTitolo="02. Calendario Mensile Unificato"
            infoTesto="Mostra insieme gli eventi di Google Calendar (blu, quando connesso) e gli eventi interni del modulo Eventi & Turni (verde). Clicca un giorno per filtrare i dettagli nella lista sottostante."
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A6D] flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5" />
              02. Vista agenda mensile
            </div>
          </HeaderCardInfo>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => spostaMese(-1)}
              aria-label="Mese precedente"
              className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="min-w-[145px] text-center font-bold text-sm text-slate-900">
              {NOMI_MESI[meseVista]} {annoVista}
            </div>
            <button
              type="button"
              onClick={() => spostaMese(1)}
              aria-label="Mese successivo"
              className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={vaiAOggi}
              className="px-3 py-1.5 rounded-lg border border-[#C8D6EA] bg-[#EAF0F8] hover:bg-[#DCE6F4] text-xs font-semibold text-[#1E3A6D] cursor-pointer"
            >
              Oggi
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#1E3A6D]" />
            Google Calendar {token ? `(${eventiGoogleNelMese.length})` : '(non connesso)'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#1B7A54]" />
            Eventi &amp; Turni E2S ({eventiE2sNelMese.length})
          </span>
          {giornoSelezionato && (
            <button
              type="button"
              onClick={() => setGiornoSelezionato(null)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
            >
              Filtro giorno: {formatDataIt(giornoSelezionato)} <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {caricamentoEventi && token ? (
          <div className="grid grid-cols-7 gap-1.5 animate-pulse" aria-label="Caricamento eventi Google Calendar">
            {Array.from({ length: 35 }).map((_, i) => (
              <div key={i} className="h-16 sm:h-20 rounded-lg bg-slate-100 border border-slate-200" />
            ))}
          </div>
        ) : (
          <div className="border border-[#DDE3ED] rounded-xl overflow-hidden">
            <div className="grid grid-cols-7 bg-[#F3F5F9] border-b border-[#DDE3ED]">
              {GIORNI_SETTIMANA.map((g) => (
                <div
                  key={g}
                  className="py-2 text-center text-[10px] sm:text-[11px] font-bold uppercase tracking-wide text-slate-600"
                >
                  {g}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-[#E7ECF3] bg-white">
              {celleMese.map((cell) => {
                const isOggi = cell.iso === oggiIso;
                const isSel = cell.iso === giornoSelezionato;
                const info = mappaGiorni[cell.iso];
                const nG = info?.google.length || 0;
                const nE = info?.e2s.length || 0;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setGiornoSelezionato((prev) => (prev === cell.iso ? null : cell.iso))}
                    className={`min-h-[64px] sm:min-h-[88px] p-1.5 text-left align-top flex flex-col gap-1 transition cursor-pointer ${
                      isSel
                        ? 'bg-[#EAF0F8] ring-2 ring-inset ring-[#1E3A6D]'
                        : !cell.inMonth
                          ? 'bg-slate-50/70 text-slate-400 hover:bg-slate-100'
                          : 'bg-white hover:bg-[#F8FAFC] text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-[11px] font-mono tabular-nums font-bold w-6 h-6 inline-flex items-center justify-center rounded-md ${
                          isOggi ? 'bg-[#012169] text-[#FFDC00]' : ''
                        }`}
                      >
                        {cell.day}
                      </span>
                      {(nG > 0 || nE > 0) && (
                        <span className="sm:hidden flex gap-0.5">
                          {nG > 0 && <span className="w-1.5 h-1.5 rounded-full bg-[#1E3A6D]" />}
                          {nE > 0 && <span className="w-1.5 h-1.5 rounded-full bg-[#1B7A54]" />}
                        </span>
                      )}
                    </div>

                    <div className="hidden sm:flex flex-col gap-0.5 w-full overflow-hidden">
                      {(info?.google || []).slice(0, 2).map((ev) => (
                        <div
                          key={`mg_${ev.id}`}
                          className="truncate text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EAF0F8] text-[#1E3A6D]"
                        >
                          {ev.summary || '(Senza titolo)'}
                        </div>
                      ))}
                      {(info?.e2s || []).slice(0, 2).map((ev) => (
                        <div
                          key={`me_${ev.id}`}
                          className="truncate text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EDF7F2] text-[#1B7A54]"
                        >
                          {ev.titolo}
                        </div>
                      ))}
                      {nG + nE > 2 && (
                        <div className="text-[9.5px] text-slate-500 font-semibold px-1">
                          +{nG + nE - Math.min(nG, 2) - Math.min(nE, 2)} altri
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 03. Elenco Eventi del Periodo / Giorno */}
      <section className="bg-white rounded-xl border border-[#DDE3ED] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <HeaderCardInfo
            infoTitolo="03. Dettaglio Eventi & Azioni Rapide"
            infoTesto="Gestisci gli eventi del mese o del giorno selezionato. Da qui puoi creare, modificare o eliminare eventi Google Calendar (con conferma esplicita) oppure pubblicare un evento di Eventi & Turni sul calendario dell'associazione."
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A6D]">
              03. Eventi {giornoSelezionato ? `del ${formatDataIt(giornoSelezionato)}` : `di ${NOMI_MESI[meseVista]} ${annoVista}`}
            </div>
          </HeaderCardInfo>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onApriEventi}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#C6E5D6] bg-[#EDF7F2] hover:bg-[#DCEFE5] text-xs font-semibold text-[#1B7A54] cursor-pointer"
            >
              <CalendarRange className="w-3.5 h-3.5" />
              Apri Eventi &amp; Turni
            </button>
            <button
              type="button"
              onClick={() => apriNuovoEventoGoogle()}
              disabled={!token || !puoScrivereGoogle || operazioneInCorso}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1E3A6D] hover:bg-[#162D56] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Nuovo Evento Google
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
          {(
            [
              { id: 'tutti', label: 'Tutti' },
              { id: 'google', label: `Google Calendar (${eventiGoogleNelMese.length})` },
              { id: 'e2s', label: `Eventi & Turni (${eventiE2sNelMese.length})` },
            ] as { id: FiltroFonte; label: string }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltroFonte(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                filtroFonte === f.id
                  ? 'bg-[#1E3A6D] text-white border-[#1E3A6D]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {listaFiltrata.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-1.5">
            <div className="text-sm font-semibold text-slate-700">
              Nessun evento presente nel periodo selezionato
            </div>
            <p className="text-xs text-slate-500">
              {!token && filtroFonte === 'google'
                ? 'Connetti l\'account Google dell\'associazione per visualizzare gli eventi di Google Calendar.'
                : 'Aggiungi un nuovo evento Google oppure registra attività nella sezione Eventi & Turni.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 border border-[#DDE3ED] rounded-xl overflow-hidden">
            {listaFiltrata.map((row) => {
              if (row.fonte === 'google') {
                const ev = row.raw;
                return (
                  <div
                    key={row.chiave}
                    className="p-3.5 sm:p-4 bg-white hover:bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#EAF0F8] text-[#1E3A6D] border border-[#C8D6EA]">
                          Google
                        </span>
                        <span className="text-xs font-mono tabular-nums font-semibold text-slate-700">
                          {formatDataIt(row.data)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500 font-mono tabular-nums">
                          <Clock className="w-3 h-3" />
                          {row.oraLabel}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 break-words">{row.titolo}</div>
                      {row.luogo && (
                        <div className="inline-flex items-center gap-1 text-xs text-slate-600">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="break-words">{row.luogo}</span>
                        </div>
                      )}
                      {ev.description && (
                        <p className="text-xs text-slate-500 line-clamp-2 whitespace-pre-line">{ev.description}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Google
                        </a>
                      )}
                      {puoScrivereGoogle && (
                        <>
                          <button
                            type="button"
                            onClick={() => apriModificaEventoGoogle(ev)}
                            disabled={operazioneInCorso}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#C8D6EA] bg-[#EAF0F8] hover:bg-[#DCE6F4] text-xs font-semibold text-[#1E3A6D] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Modifica
                          </button>
                          <button
                            type="button"
                            onClick={() => void eliminaEventoGoogleHandler(ev)}
                            disabled={operazioneInCorso}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#EBC0C6] bg-[#FDEEEF] hover:bg-red-100 text-xs font-semibold text-[#A62639] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Elimina
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              }

              const ev = row.raw;
              const tInfo = mappaTurniEvento[ev.id];
              const giaSuGoogle = token && chiaviGooglePresenti.has(`${ev.data}|${ev.titolo.trim().toLowerCase()}`);

              return (
                <div
                  key={row.chiave}
                  className="p-3.5 sm:p-4 bg-white hover:bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#EDF7F2] text-[#1B7A54] border border-[#C6E5D6]">
                        Eventi &amp; Turni
                      </span>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-700">
                        {formatDataIt(row.data)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500 font-mono tabular-nums">
                        <Clock className="w-3 h-3" />
                        {row.oraLabel}
                      </span>
                      {tInfo && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                          <Users className="w-3 h-3" />
                          Turni: {tInfo.coperti}/{tInfo.tot}
                        </span>
                      )}
                      {giaSuGoogle && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B7A54]">
                          <CheckCircle2 className="w-3 h-3" />
                          Presente su Google
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-slate-900 break-words">{row.titolo}</div>
                    {row.luogo && (
                      <div className="inline-flex items-center gap-1 text-xs text-slate-600">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="break-words">{row.luogo}</span>
                      </div>
                    )}
                    {ev.note && <p className="text-xs text-slate-500 line-clamp-2">{ev.note}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {token && puoScrivereGoogle && !giaSuGoogle && (
                      <button
                        type="button"
                        onClick={() => void pubblicaEventoE2sSuGoogle(ev)}
                        disabled={operazioneInCorso}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#C8D6EA] bg-[#EAF0F8] hover:bg-[#DCE6F4] text-xs font-semibold text-[#1E3A6D] cursor-pointer disabled:opacity-60"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Pubblica su Google
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onApriEventi}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Gestisci turni
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="pt-3 border-t border-slate-200 flex justify-end">
          <BottoneStampa
            onClick={stampaElencoAgenda}
            title={`Stampa Agenda_${NOMI_MESI[meseVista].toLowerCase()}.pdf (A4 verticale)`}
          />
        </div>
      </section>

      {/* Modale Crea / Modifica Evento Google Calendar */}
      {modaleAperta && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl border border-[#DDE3ED] shadow-xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-200">
              <HeaderCardInfo
                infoTitolo={eventoInModifica ? 'Modifica Evento Google Calendar' : 'Nuovo Evento Google Calendar'}
                infoTesto="L'evento verrà salvato direttamente sul calendario Google selezionato dopo la tua conferma esplicita. Usa la sezione Eventi & Turni se vuoi gestire turni volontari e presenze interne."
              >
                <h3 className="font-bold text-base text-slate-900">
                  {eventoInModifica ? 'Modifica Evento Google' : 'Nuovo Evento Google'}
                </h3>
              </HeaderCardInfo>
              <button
                type="button"
                onClick={() => setModaleAperta(false)}
                aria-label="Chiudi modale"
                className="text-slate-500 hover:text-slate-800 p-1 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void salvaEventoGoogle(e)} className="p-5 space-y-4 text-xs sm:text-sm">
              {/* 01. Titolo & calendario */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  01. Titolo &amp; calendario *
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Titolo evento *</label>
                  <input
                    type="text"
                    required
                    value={formSummary}
                    onChange={(e) => setFormSummary(e.target.value)}
                    placeholder="es. Riunione Direttivo / Laboratorio"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="text-[11px] text-slate-500">
                  Calendario destinazione:{' '}
                  <strong className="text-slate-800">
                    {calendarioAttivo ? getGoogleCalendarDisplayName(calendarioAttivo) : 'Principale'}
                  </strong>
                </div>
              </div>

              {/* 02. Data & orario */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  02. Data &amp; orario *
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formAllDay}
                    onChange={(e) => setFormAllDay(e.target.checked)}
                    className="rounded"
                  />
                  Intera giornata
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Data inizio *</label>
                    <input
                      type="date"
                      required
                      value={formDateStart}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormDateStart(val);
                        if (formDateEnd < val) setFormDateEnd(val);
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Data fine</label>
                    <input
                      type="date"
                      min={formDateStart}
                      value={formDateEnd}
                      onChange={(e) => setFormDateEnd(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  {!formAllDay && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Ora inizio *</label>
                        <input
                          type="time"
                          required
                          value={formTimeStart}
                          onChange={(e) => setFormTimeStart(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Ora fine *</label>
                        <input
                          type="time"
                          required
                          value={formTimeEnd}
                          onChange={(e) => setFormTimeEnd(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* 03. Luogo & descrizione */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  03. Luogo &amp; descrizione (opzionali)
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Luogo</label>
                  <input
                    type="text"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="es. Sede sociale Easy2Speak APS"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Descrizione / note</label>
                  <textarea
                    rows={3}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={operazioneInCorso}
                  onClick={() => setModaleAperta(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={operazioneInCorso}
                  className="px-4 py-2 rounded-lg bg-[#1E3A6D] hover:bg-[#162D56] text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {operazioneInCorso
                    ? 'Salvataggio...'
                    : eventoInModifica
                      ? 'Aggiorna su Google'
                      : 'Crea su Google'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
