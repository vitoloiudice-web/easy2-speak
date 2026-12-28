import { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import {
  type AnagraficaEnte,
  type CaricaAssociativa,
  type FasciaDurataTirocinio,
  type FatturaTesoriere,
  type MovimentoPrimaNota,
  type OrganoEmittenteProtocollo,
  type RapportoIstituzionale,
  type Socio,
  type StatoTirocinio,
  type TipoTirocinio,
  type Tirocinio,
} from '../types';
import { formatEuro, oggiLocaleIso } from '../utils/date';
import { generaNumeroProtocollo } from '../utils/protocollo';
import { ETICHETTE_CATEGORIA_RAPPORTO } from '../utils/rapporti';
import {
  ETICHETTE_FASCIA_DURATA,
  ETICHETTE_STATO_TIROCINIO,
  ETICHETTE_TIPO_PROMOTORE,
  ETICHETTE_TIPO_TIROCINIO,
  LIMITI_PUGLIA_LR26_2023,
  calcolaIndennitaMinimaPuglia,
  calcolaMesiDurata,
  calcolaRendicontoEconomicoTirocinio,
  calcolaStatoGlobaleTirocini,
  ottieniCandidatiTutor,
  valutaAmmissibilitaTirocinio,
} from '../utils/tirocini';
import {
  generaSchemaConvenzioneTirocinio,
  stampaConvenzioneTirocinioPdf,
  stampaProgettoFormativoPdf,
} from '../utils/templateConvenzioniTirocinio';
import { GuidaModulo } from './ui/GuidaModulo';
import { BottoneStampa } from './ui/BottoneStampa';
import { calcolaEtichettaAnnoMese, escapeHtml, stampaDocumentoHtml } from '../utils/stampa';
import { useDialog } from './DialogProvider';
import {
  AlertTriangle,
  CheckCircle2,
  FileSignature,
  FileText,
  GraduationCap,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';

interface ModuloTirociniProps {
  tirocini: Tirocinio[];
  soci: Socio[];
  cariche: CaricaAssociativa[];
  rapporti: RapportoIstituzionale[];
  movimenti?: MovimentoPrimaNota[];
  fatture?: FatturaTesoriere[];
  protocolliEsistenti: string[];
  anagraficaEnte: AnagraficaEnte | null;
  onApriPrimaNota?: () => void;
  onApriAnagrafica?: () => void;
  onApriRapporti?: () => void;
}

type TabEditor = 'dati' | 'convenzione' | 'progetto';

function creaTirocinioVuoto(
  anagrafica: AnagraficaEnte | null,
  oggi: string,
  protocolliEsistenti: string[]
): Tirocinio {
  const fine = new Date(`${oggi}T12:00:00Z`);
  fine.setUTCMonth(fine.getUTCMonth() + 6);
  fine.setUTCDate(fine.getUTCDate() - 1);
  const fineIso = fine.toISOString().slice(0, 10);

  const scadConv = new Date(`${oggi}T12:00:00Z`);
  scadConv.setUTCFullYear(scadConv.getUTCFullYear() + 1);
  const scadConvIso = scadConv.toISOString().slice(0, 10);

  const base: Tirocinio = {
    id: '__nuovo__',
    protocollo: generaNumeroProtocollo(oggi, protocolliEsistenti, 'PR'),
    organoEmittente: 'PR',
    tipo: 'curriculare',
    stato: 'bozza',
    fasciaDurata: 'ordinario',
    nomeTirocinante: '',
    cognomeTirocinante: '',
    codiceFiscaleTirocinante: '',
    dataNascita: '',
    emailTirocinante: '',
    telefonoTirocinante: '',
    minorenne: false,
    tutoreLegaleMinore: '',
    socioIdCollegato: '',
    promotore: {
      denominazione: '',
      tipologia: 'universita',
      cfPiva: '',
      sede: '',
      referenteNome: '',
      referenteEmail: '',
      referenteTelefono: '',
      pec: '',
    },
    tutorOspitante: {
      caricaId: '',
      socioId: '',
      nomeCognome: '',
      ruoloCarica: '',
      competenze: '',
      email: '',
      telefono: '',
    },
    tutorPromotoreNome: '',
    tutorPromotoreContatti: '',
    dataInizio: oggi,
    dataFine: fineIso,
    sedeSvolgimento: '',
    oreSettimanali: 20,
    oreCcnlSettimanali: LIMITI_PUGLIA_LR26_2023.oreCcnlDefault,
    monteOreTotale: undefined,
    indennitaMensileEur: 0,
    rimborsoSpesePrevisto: false,
    polizza: {
      inailPosizione: '',
      inailCarico: 'promotore',
      rctCompagnia: '',
      rctNumeroPolizza: '',
      rctScadenza: '',
      rctCarico: 'promotore',
    },
    unilavInviato: false,
    unilavCodice: '',
    unilavData: '',
    sicurezza81FormazioneOk: false,
    divietoSostituzioneConfermato: false,
    confermaCurriculareZeroVolontari: false,
    rispettoLegge68: true,
    areaAttivita: '',
    obiettiviFormativi: '',
    attivitaPreviste: '',
    convenzione: {
      numeroRiferimento: '',
      dataStipula: oggi,
      dataScadenza: scadConvIso,
      testoEditato: '',
      personalizzata: false,
      ultimoAggiornamento: oggi,
    },
    rapportoId: '',
    note: '',
    creatoIl: new Date().toISOString(),
  };

  base.convenzione.testoEditato = generaSchemaConvenzioneTirocinio(base, anagrafica);
  return base;
}

function sanitizeForFirestore(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = sanitizeForFirestore(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

const GUIDE_CAMPI_TIROCINIO: Record<string, { titolo: string; norma?: string; testo: string }> = {
  tipologia: {
    titolo: 'Curriculare vs Extracurriculare',
    norma: 'D.M. 142/1998 · L.R. Puglia 26/2023',
    testo:
      'Curriculare: svolto durante un percorso di studi (università, scuola, ITS) senza indennità obbligatoria. Extracurriculare: attivato fuori dal percorso scolastico con indennità mensile obbligatoria, quota massima per numero dipendenti e UNILAV preventivo.',
  },
  stato: {
    titolo: 'Stato del fascicolo e blocchi',
    testo:
      'In "Bozza" puoi salvare anche con dati parziali. In "In attivazione" o "Attivo" il gestionale applica tutti i controlli bloccanti (limiti Puglia, incompatibilità Art. 17 CTS, polizze, tutor, D.Lgs. 81/2008 e UNILAV per stato Attivo). "Sospeso" esclude l\'indennità per il periodo di sospensione formale.',
  },
  fasciaDurata: {
    titolo: 'Limiti di durata (proroghe incluse)',
    norma: 'L.R. Puglia 26/2023',
    testo:
      'Ordinario: min 2 mesi, max 6 mesi (inclusi eventuali rinnovi/proroghe). Stagionale: min 1 mese, max 6 mesi. Soggetti svantaggiati: fino a 12 mesi. Disabilità: fino a 24 mesi previa validazione dei servizi competenti.',
  },
  protocollo: {
    titolo: 'Codice protocollo associativo',
    testo:
      'Usa i tasti rapidi PR (Presidenza) o TE (Tesoreria) per generare il progressivo univoco P.YYYY_AA_NNNN, che compare automaticamente nell\'Albo & Protocollo sotto l\'area "Tirocini".',
  },
  socioCollegato: {
    titolo: 'Collegamento a Libro Soci & Art. 17 CTS',
    norma: 'Art. 17 CTS · Nota MLPS 27/02/2020',
    testo:
      'Puoi collegare un socio già registrato per precompilare i dati. Un volontario attivo nel Registro Volontari NON può attivare contemporaneamente un tirocinio extracurriculare o indennizzato nella stessa APS (blocco automatico). Con 0 volontari attivi si applica la Policy A.',
  },
  minorenne: {
    titolo: 'Tirocinante minorenne',
    norma: 'D.M. 142/1998 · PFO tripartito',
    testo:
      'Se il tirocinante è minorenne è obbligatorio indicare nome e cognome del genitore o tutore legale che sottoscrive il Progetto Formativo (PFO/PFI) insieme a promotore e associazione.',
  },
  promotore: {
    titolo: 'Chi può essere Soggetto Promotore',
    norma: 'D.M. 142/1998 · L.R. Puglia 26/2023',
    testo:
      'Per curriculari: Università, Scuole Secondarie, ITS o enti formativi accreditati. Per extracurriculari in Puglia: CPI/ARPAL Puglia, enti accreditati ai servizi al lavoro, Università/Scuole autorizzate. Inserisci la PEC per l\'invio formale della convenzione.',
  },
  tutorOspitante: {
    titolo: 'Tutor ospitante (anche con 0 dipendenti)',
    norma: 'L.R. Puglia 26/2023 · Standard tutoraggio',
    testo:
      'In assenza di personale dipendente può fare da tutor il Presidente/Legale Rappresentante o un membro attivo del Consiglio Direttivo con affiancamento effettivo. Limite standard: massimo 3 tirocinanti contemporanei per lo stesso tutor.',
  },
  tutorCompetenze: {
    titolo: 'Qualificazione del tutor',
    testo:
      'Descrivi titoli, anni di esperienza o ruolo coerenti con le attività formative previste nel PFO/PFI (es. coordinamento didattico, amministrazione APS, mediazione linguistica). Campo obbligatorio prima dell\'attivazione.',
  },
  oreSettimanali: {
    titolo: 'Orario settimanale e soglia 70% CCNL',
    norma: 'L.R. Puglia 26/2023',
    testo:
      'Confrontato con le ore settimanali del CCNL di riferimento (default 40 h). Se l\'orario è inferiore al 70% del CCNL, la L.R. Puglia 26/2023 consente un\'indennità proporzionale purché mai inferiore a 300,00 €/mese lordi.',
  },
  oreCcnl: {
    titolo: 'Ore CCNL di riferimento',
    testo:
      'Di norma 40 ore/settimana (salvo diverso CCNL di settore, es. 36 o 38 h). Serve solo per verificare automaticamente se il tirocinio rientra nella soglia < 70% per riduzione proporzionale dell\'indennità.',
  },
  indennita: {
    titolo: 'Indennità minima lorda mensile Puglia',
    norma: 'L.R. Puglia 26/2023 · Art. 36 CTS',
    testo:
      'Minimo 600,00 €/mese nei primi 6 mesi; 700,00 €/mese oltre i 6 mesi se validamente esteso; min 300,00 €/mese se part-time < 70% CCNL. Matura solo con frequenza mensile ≥ 70% del PFI ed è esclusa in sospensione formale. Classificazione contabile/CU/IRAP (voce Modello D A.4 / A.5 / E.2) da verificare con commercialista.',
  },
  inail: {
    titolo: 'Copertura assicurativa INAIL',
    norma: 'D.M. 142/1998 · L.R. Puglia 26/2023',
    testo:
      'Obbligatoria contro gli infortuni sul lavoro. Nei tirocini curriculari è spesso a carico del Soggetto Promotore; negli extracurriculari verifica in convenzione se è in capo al promotore o all\'APS ospitante.',
  },
  rct: {
    titolo: 'Polizza Responsabilità Civile Terzi (RCT)',
    testo:
      'Copre eventuali danni cagionati dal tirocinante a terzi o cose durante le attività. Controlla numero polizza e data di scadenza: se scaduta, il gestionale blocca l\'attivazione.',
  },
  unilav: {
    titolo: 'Comunicazione preventiva telematica UNILAV',
    norma: 'L.R. Puglia 26/2023',
    testo:
      'Per gli extracurriculari va inviata telematicamente PRIMA dell\'inizio del tirocinio (e per proroghe, variazioni, sospensioni o cessazioni anticipate). Spunta e registra codice e data prima di impostare lo stato "Attivo".',
  },
  sicurezza81: {
    titolo: 'Salute e sicurezza (D.Lgs. 81/2008)',
    norma: 'D.Lgs. 81/2008',
    testo:
      'Il tirocinante è equiparato al lavoratore per la sicurezza: occorrono informazione, formazione specifica adeguata ai rischi, eventuali DPI e sorveglianza sanitaria ove prevista dalla mansione.',
  },
  divietoSostituzione: {
    titolo: 'Divieto di sostituzione del personale',
    norma: 'Accordo Stato-Regioni 25/05/2017 · L.R. Puglia 26/2023',
    testo:
      'Il tirocinio è una misura formativa e NON può sostituire dipendenti assenti per ferie, malattia, maternità né coprire picchi stagionali o attività ordinarie continuative prive di tutoraggio.',
  },
  policyZeroVolontari: {
    titolo: 'Policy A — Assenza di volontari attivi',
    norma: 'Art. 35 c.1 D.Lgs. 117/2017',
    testo:
      'Con 0 volontari nel Registro Volontari decade il requisito di prevalenza APS. Un tirocinio curriculare gratuito può essere attivato solo come percorso formativo circoscritto previa presa d\'atto esplicita dell\'organo direttivo.',
  },
  rapportoId: {
    titolo: 'Collegamento a Rapporti & Contratti',
    testo:
      'Opzionale e bidirezionale: collega il tirocinio a un fascicolo attivo in "Rapporti & Contratti" (es. convenzione quadro o polizza RCT). Consente di importare con 1 click anagrafica promotore/date/estremi polizza, rilevare automaticamente rapporti scaduti/chiusi e visualizzare il tirocinio nella scheda e nel PDF A4 del rapporto.',
  },
  convRiferimento: {
    titolo: 'Numero riferimento convenzione',
    testo:
      'Identificativo della convenzione quadro tra Soggetto Promotore e APS (può coincidere col protocollo PR/TE oppure usare la numerazione esterna assegnata dall\'Università/Ente).',
  },
  convDate: {
    titolo: 'Durata convenzione quadro vs singolo tirocinio',
    testo:
      'La data di stipula e scadenza riguardano l\'accordo quadro tra enti (spesso 1–3 anni) e possono essere più ampie rispetto alle date di inizio e fine del singolo tirocinante.',
  },
  convRigenera: {
    titolo: 'Rigenerazione dallo schema precompilato',
    testo:
      'Ricostruisce il testo base (D.M. 142/1998 o L.R. Puglia 26/2023) usando i dati live della scheda e di Anagrafica Ente. Attenzione: sovrascrive eventuali modifiche manuali effettuate nella casella di testo.',
  },
  convTesto: {
    titolo: 'Clausole essenziali e firma elettronica',
    testo:
      'Conserva gli articoli su oggetto/natura non lavorativa, PFO/PFI, tutor, INAIL/RCT, D.Lgs. 81/2008, privacy GDPR e limiti Art. 35/36 CTS. L\'eventuale immagine di firma PNG nel PDF ha solo valore grafico interno e non sostituisce FEQ AgID o firma autografa.',
  },
  sedeOperativa: {
    titolo: 'Sede operativa di svolgimento',
    testo:
      'Indica l\'indirizzo effettivo dove il tirocinante svolge le attività (anche se diverso dalla sede legale APS). Se vuoto, il PDF PFO/PFI usa la sede legale da Anagrafica Ente.',
  },
  monteOre: {
    titolo: 'Monte ore complessivo (opzionale)',
    testo:
      'Totale ore formative dell\'intero percorso (es. ore settimanali × numero settimane effettive), utile soprattutto per i tirocini universitari legati a CFU.',
  },
  tutorPromotore: {
    titolo: 'Doppio tutor obbligatorio',
    norma: 'D.M. 142/1998 · L.R. Puglia 26/2023',
    testo:
      'Oltre al tutor ospitante (Presidente o membro CD), deve essere indicato il tutor didattico-organizzativo designato dal Soggetto Promotore con relativi contatti per monitoraggio ed eventuali infortuni.',
  },
  areaObiettivi: {
    titolo: 'Obiettivi formativi vs mansioni lavorative',
    testo:
      'Descrivi cosa il tirocinante apprenderà e sperimenterà in affiancamento al tutor (competenze trasversali e tecnico-organizzative), evitando elenchi di compiti produttivi autonomi o sostitutivi.',
  },
};

export default function ModuloTirocini({
  tirocini,
  soci,
  cariche,
  rapporti,
  movimenti = [],
  fatture = [],
  protocolliEsistenti,
  anagraficaEnte,
  onApriPrimaNota,
  onApriAnagrafica,
  onApriRapporti,
}: ModuloTirociniProps) {
  const { conferma, notifica } = useDialog();
  const oggiIso = oggiLocaleIso();

  const [filtroTipo, setFiltroTipo] = useState<'tutti' | TipoTirocinio>('tutti');
  const [filtroStato, setFiltroStato] = useState<'tutti' | StatoTirocinio>('tutti');
  const [ricerca, setRicerca] = useState('');

  const [editorAperto, setEditorAperto] = useState(false);
  const [tabEditor, setTabEditor] = useState<TabEditor>('dati');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Tirocinio>(() =>
    creaTirocinioVuoto(anagraficaEnte, oggiIso, protocolliEsistenti)
  );
  const [salvataggio, setSalvataggio] = useState(false);
  const [infoApertaId, setInfoApertaId] = useState<string | null>(null);

  const toggleInfo = (id: string) => {
    setInfoApertaId((prev) => (prev === id ? null : id));
  };

  const renderInfoBtn = (id: string) => {
    const guida = GUIDE_CAMPI_TIROCINIO[id];
    if (!guida) return null;
    const aperta = infoApertaId === id;
    return (
      <button
        type="button"
        onClick={() => toggleInfo(id)}
        aria-expanded={aperta}
        aria-label={`Info: ${guida.titolo}`}
        title={`Info: ${guida.titolo}`}
        className={`inline-flex items-center justify-center w-4 h-4 rounded-full ml-1 align-middle transition cursor-pointer ${
          aperta
            ? 'bg-[#1E3A6D] text-white'
            : 'bg-[#EAF0F8] text-[#1E3A6D] hover:bg-[#1E3A6D]/15'
        }`}
      >
        <Info className="w-2.5 h-2.5" />
      </button>
    );
  };

  const renderInfoBox = (id: string) => {
    if (infoApertaId !== id) return null;
    const guida = GUIDE_CAMPI_TIROCINIO[id];
    if (!guida) return null;
    return (
      <div className="mt-1.5 rounded-lg border border-[#C8D6EA] bg-[#EAF0F8]/70 px-2.5 py-2 text-[11px] leading-relaxed text-slate-800 space-y-0.5">
        <div className="flex items-start justify-between gap-2">
          <div className="font-bold text-[#1E3A6D]">
            {guida.titolo}
            {guida.norma ? (
              <span className="ml-1.5 font-semibold text-[10px] text-[#526075]">({guida.norma})</span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setInfoApertaId(null)}
            className="text-slate-500 hover:text-slate-800 shrink-0 cursor-pointer"
            aria-label="Chiudi info"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        <p>{guida.testo}</p>
      </div>
    );
  };

  const statoGlobale = useMemo(
    () => calcolaStatoGlobaleTirocini(tirocini, soci, anagraficaEnte, oggiIso),
    [tirocini, soci, anagraficaEnte, oggiIso]
  );

  const candidatiTutor = useMemo(
    () => ottieniCandidatiTutor(cariche, soci, tirocini, editingId || undefined),
    [cariche, soci, tirocini, editingId]
  );

  const rapportiSelezionabili = useMemo(
    () =>
      [...rapporti]
        .filter((r) => r.stato !== 'chiuso' || r.id === form.rapportoId)
        .sort((a, b) => a.denominazioneControparte.localeCompare(b.denominazioneControparte)),
    [rapporti, form.rapportoId]
  );

  const polizzeDisponibili = useMemo(
    () =>
      [...rapporti]
        .filter((r) => r.categoria === 'assicurazione' && r.stato !== 'chiuso')
        .sort((a, b) => a.denominazioneControparte.localeCompare(b.denominazioneControparte)),
    [rapporti]
  );

  const rapportoSelezionatoForm = useMemo(
    () => (form.rapportoId ? rapporti.find((r) => r.id === form.rapportoId) || null : null),
    [rapporti, form.rapportoId]
  );

  const valutazioneForm = useMemo(
    () =>
      valutaAmmissibilitaTirocinio({
        tirocinio: { ...form, id: editingId || '__nuovo__' },
        tuttiTirocini: tirocini,
        soci,
        cariche,
        rapporti,
        anagraficaEnte,
        oggiIso,
      }),
    [form, editingId, tirocini, soci, cariche, rapporti, anagraficaEnte, oggiIso]
  );

  const tirociniFiltrati = useMemo(() => {
    const q = ricerca.trim().toLowerCase();
    return [...tirocini]
      .filter((t) => {
        if (filtroTipo !== 'tutti' && t.tipo !== filtroTipo) return false;
        if (filtroStato !== 'tutti' && t.stato !== filtroStato) return false;
        if (!q) return true;
        return [
          t.nomeTirocinante,
          t.cognomeTirocinante,
          t.codiceFiscaleTirocinante,
          t.promotore.denominazione,
          t.tutorOspitante.nomeCognome,
          t.protocollo || '',
          t.areaAttivita || '',
        ].some((s) => s.toLowerCase().includes(q));
      })
      .sort((a, b) => (b.dataInizio || '').localeCompare(a.dataInizio || ''));
  }, [tirocini, filtroTipo, filtroStato, ricerca]);

  const stampaElencoTirocini = () => {
    const ordinati = [...tirociniFiltrati].sort((a, b) => {
      const cmp = (a.dataInizio || '').localeCompare(b.dataInizio || '');
      if (cmp !== 0) return cmp;
      return `${a.cognomeTirocinante} ${a.nomeTirocinante}`.localeCompare(
        `${b.cognomeTirocinante} ${b.nomeTirocinante}`
      );
    });
    const annoLabel = calcolaEtichettaAnnoMese(ordinati.map((t) => t.dataInizio)).slice(0, 4);
    const annoFile = /^\d{4}$/.test(annoLabel) ? annoLabel : 'tutti';
    const righeHtml = ordinati
      .map(
        (t) => `
        <tr>
          <td class="pdf-nowrap">${escapeHtml(t.dataInizio || '—')}</td>
          <td class="pdf-nowrap">${escapeHtml(t.dataFine || '—')}</td>
          <td class="pdf-nowrap">${escapeHtml(t.protocollo || '—')}</td>
          <td><strong>${escapeHtml(t.cognomeTirocinante)} ${escapeHtml(t.nomeTirocinante)}</strong><br /><small>${escapeHtml(t.codiceFiscaleTirocinante || '')}</small></td>
          <td>${escapeHtml(ETICHETTE_TIPO_TIROCINIO[t.tipo])}</td>
          <td>${escapeHtml(t.promotore?.denominazione || '—')}</td>
          <td>${escapeHtml(t.tutorOspitante?.nomeCognome || '—')}</td>
          <td class="pdf-nowrap">${escapeHtml(ETICHETTE_STATO_TIROCINIO[t.stato])}</td>
        </tr>
      `
      )
      .join('');

    const corpoHtml = `
      <table>
        <thead>
          <tr>
            <th>Inizio</th>
            <th>Fine</th>
            <th>Protocollo</th>
            <th>Tirocinante</th>
            <th>Tipo</th>
            <th>Soggetto Promotore</th>
            <th>Tutor</th>
            <th>Stato</th>
          </tr>
        </thead>
        <tbody>
          ${righeHtml || '<tr><td colspan="8" class="pdf-empty">Nessun tirocinio trovato per i filtri selezionati.</td></tr>'}
        </tbody>
      </table>
    `;

    stampaDocumentoHtml('Elenco Tirocini', corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      nomeFilePdf: `Tirocini_${annoFile}_${filtroTipo}-${filtroStato}.pdf`,
      sottotitolo: `Anno: <strong>${escapeHtml(annoFile)}</strong> · Tipo: <strong>${escapeHtml(filtroTipo)}</strong> · Stato: <strong>${escapeHtml(filtroStato)}</strong> · Elementi: <strong>${ordinati.length}</strong>`,
      stiliExtra: 'table { font-size: 7.8px; } th, td { padding: 3.5px 4.5px; }',
    });
  };

  const apriNuovo = (tipoIniziale: TipoTirocinio = 'curriculare') => {
    const vuoto = creaTirocinioVuoto(anagraficaEnte, oggiIso, protocolliEsistenti);
    vuoto.tipo = tipoIniziale;
    if (tipoIniziale === 'extracurriculare') {
      vuoto.oreSettimanali = 30;
      vuoto.indennitaMensileEur = LIMITI_PUGLIA_LR26_2023.indennitaMinimaPrimi6MesiEur;
      vuoto.polizza.inailCarico = 'ospitante';
      vuoto.polizza.rctCarico = 'ospitante';
    }
    vuoto.convenzione.testoEditato = generaSchemaConvenzioneTirocinio(vuoto, anagraficaEnte);
    setEditingId(null);
    setForm(vuoto);
    setTabEditor('dati');
    setInfoApertaId(null);
    setEditorAperto(true);
  };

  const apriModifica = (t: Tirocinio, tabIniziale: TabEditor = 'dati') => {
    const clone: Tirocinio = JSON.parse(JSON.stringify(t));
    if (!clone.convenzione?.testoEditato?.trim()) {
      clone.convenzione = {
        ...clone.convenzione,
        testoEditato: generaSchemaConvenzioneTirocinio(clone, anagraficaEnte),
        personalizzata: false,
      };
    }
    setEditingId(t.id);
    setForm(clone);
    setTabEditor(tabIniziale);
    setInfoApertaId(null);
    setEditorAperto(true);
  };

  const aggiornaCampo = <K extends keyof Tirocinio>(chiave: K, valore: Tirocinio[K]) => {
    setForm((prev) => {
      const next = { ...prev, [chiave]: valore };
      if (!prev.convenzione.personalizzata) {
        next.convenzione = {
          ...prev.convenzione,
          testoEditato: generaSchemaConvenzioneTirocinio(next, anagraficaEnte),
        };
      }
      return next;
    });
  };

  const aggiornaPromotore = (patch: Partial<Tirocinio['promotore']>) => {
    setForm((prev) => {
      const next = { ...prev, promotore: { ...prev.promotore, ...patch } };
      if (!prev.convenzione.personalizzata) {
        next.convenzione = {
          ...prev.convenzione,
          testoEditato: generaSchemaConvenzioneTirocinio(next, anagraficaEnte),
        };
      }
      return next;
    });
  };

  const aggiornaPolizza = (patch: Partial<Tirocinio['polizza']>) => {
    setForm((prev) => {
      const next = { ...prev, polizza: { ...prev.polizza, ...patch } };
      if (!prev.convenzione.personalizzata) {
        next.convenzione = {
          ...prev.convenzione,
          testoEditato: generaSchemaConvenzioneTirocinio(next, anagraficaEnte),
        };
      }
      return next;
    });
  };

  const aggiornaTutor = (patch: Partial<Tirocinio['tutorOspitante']>) => {
    setForm((prev) => {
      const next = { ...prev, tutorOspitante: { ...prev.tutorOspitante, ...patch } };
      if (!prev.convenzione.personalizzata) {
        next.convenzione = {
          ...prev.convenzione,
          testoEditato: generaSchemaConvenzioneTirocinio(next, anagraficaEnte),
        };
      }
      return next;
    });
  };

  const cambiaTipoTirocinio = (nuovoTipo: TipoTirocinio) => {
    setForm((prev) => {
      const next: Tirocinio = {
        ...prev,
        tipo: nuovoTipo,
        indennitaMensileEur:
          nuovoTipo === 'extracurriculare'
            ? Math.max(prev.indennitaMensileEur || 0, LIMITI_PUGLIA_LR26_2023.indennitaMinimaPrimi6MesiEur)
            : 0,
      };
      if (!prev.convenzione.personalizzata) {
        next.convenzione = {
          ...prev.convenzione,
          testoEditato: generaSchemaConvenzioneTirocinio(next, anagraficaEnte),
        };
      }
      return next;
    });
  };

  const selezionaTutorDaCarica = (caricaId: string) => {
    if (!caricaId) {
      aggiornaTutor({ caricaId: '', socioId: '', nomeCognome: '', ruoloCarica: '', email: '', telefono: '' });
      return;
    }
    const cand = candidatiTutor.find((c) => c.caricaId === caricaId);
    if (!cand) return;
    aggiornaTutor({
      caricaId: cand.caricaId,
      socioId: cand.socioId,
      nomeCognome: cand.nomeCognome,
      ruoloCarica: cand.ruoloCarica,
      email: cand.email || '',
      telefono: cand.telefono || '',
    });
  };

  const selezionaSocioCollegato = (socioId: string) => {
    if (!socioId) {
      aggiornaCampo('socioIdCollegato', '');
      return;
    }
    const s = soci.find((x) => x.id === socioId);
    if (!s) return;
    setForm((prev) => {
      const next: Tirocinio = {
        ...prev,
        socioIdCollegato: s.id,
        nomeTirocinante: prev.nomeTirocinante || s.nome,
        cognomeTirocinante: prev.cognomeTirocinante || s.cognome,
        codiceFiscaleTirocinante: prev.codiceFiscaleTirocinante || s.codiceFiscale,
        dataNascita: prev.dataNascita || s.dataNascita,
        emailTirocinante: prev.emailTirocinante || s.email,
        telefonoTirocinante: prev.telefonoTirocinante || s.telefono,
      };
      return next;
    });
  };

  const rigeneraConvenzione = async () => {
    if (form.convenzione.personalizzata) {
      const ok = await conferma({
        titolo: 'Rigenerare schema convenzione?',
        messaggio:
          'Il testo personalizzato corrente verrà sostituito dal modello standard precompilato con i dati aggiornati della scheda.',
        testoConferma: 'Rigenera modello',
        distruttiva: true,
      });
      if (!ok) return;
    }
    setForm((prev) => ({
      ...prev,
      convenzione: {
        ...prev.convenzione,
        testoEditato: generaSchemaConvenzioneTirocinio(prev, anagraficaEnte),
        personalizzata: false,
        ultimoAggiornamento: oggiIso,
      },
    }));
    notifica('Schema convenzione rigenerato con i dati correnti.', 'success');
  };

  const applicaIndennitaMinimaPuglia = () => {
    const mesi = calcolaMesiDurata(form.dataInizio, form.dataFine);
    const calc = calcolaIndennitaMinimaPuglia({
      oreSettimanali: form.oreSettimanali,
      oreCcnlSettimanali: form.oreCcnlSettimanali,
      mesiDurata: Math.max(0, mesi),
    });
    aggiornaCampo('indennitaMensileEur', calc.minimaEur);
    notifica(`Indennità minima regionale impostata: ${formatEuro(calc.minimaEur)}/mese.`, 'info');
  };

  const importaPolizzaDaRapporto = (rapportoPolizzaId: string) => {
    if (!rapportoPolizzaId) return;
    const pol = rapporti.find((r) => r.id === rapportoPolizzaId);
    if (!pol) return;
    setForm((prev) => {
      const next: Tirocinio = {
        ...prev,
        polizza: {
          ...prev.polizza,
          rctCompagnia: pol.denominazioneControparte || prev.polizza.rctCompagnia,
          rctNumeroPolizza: pol.numeroPolizza || prev.polizza.rctNumeroPolizza,
          rctScadenza: pol.dataScadenza || prev.polizza.rctScadenza,
          rctCarico: 'ospitante',
        },
      };
      if (!prev.convenzione.personalizzata) {
        next.convenzione = {
          ...prev.convenzione,
          testoEditato: generaSchemaConvenzioneTirocinio(next, anagraficaEnte),
        };
      }
      return next;
    });
    notifica(`Estremi polizza RCT importati da "${pol.denominazioneControparte}".`, 'success');
  };

  const importaDatiDaRapportoCollegato = () => {
    if (!rapportoSelezionatoForm) return;
    const r = rapportoSelezionatoForm;
    setForm((prev) => {
      let next: Tirocinio;
      if (r.categoria === 'assicurazione') {
        next = {
          ...prev,
          polizza: {
            ...prev.polizza,
            rctCompagnia: r.denominazioneControparte || prev.polizza.rctCompagnia,
            rctNumeroPolizza: r.numeroPolizza || prev.polizza.rctNumeroPolizza,
            rctScadenza: r.dataScadenza || prev.polizza.rctScadenza,
            rctCarico: 'ospitante',
          },
        };
      } else {
        next = {
          ...prev,
          promotore: {
            ...prev.promotore,
            denominazione: r.denominazioneControparte || prev.promotore.denominazione,
            cfPiva: r.cfPivaControparte || prev.promotore.cfPiva,
            referenteNome: r.referenteContatto || prev.promotore.referenteNome,
            tipologia:
              r.categoria === 'ente_pubblico'
                ? prev.promotore.tipologia === 'universita'
                  ? 'universita'
                  : 'ente_accreditato'
                : prev.promotore.tipologia,
          },
          convenzione: {
            ...prev.convenzione,
            numeroRiferimento: r.protocollo || prev.convenzione.numeroRiferimento,
            dataStipula: r.dataInizio || prev.convenzione.dataStipula,
            dataScadenza: r.dataScadenza || prev.convenzione.dataScadenza,
          },
        };
      }
      if (!prev.convenzione.personalizzata) {
        next.convenzione = {
          ...next.convenzione,
          testoEditato: generaSchemaConvenzioneTirocinio(next, anagraficaEnte),
        };
      }
      return next;
    });
    notifica(
      r.categoria === 'assicurazione'
        ? `Polizza RCT importata da "${r.denominazioneControparte}".`
        : `Dati promotore e convenzione importati da "${r.denominazioneControparte}".`,
      'success'
    );
  };

  const generaNuovoProt = (organo: OrganoEmittenteProtocollo) => {
    const pool = editingId
      ? protocolliEsistenti.filter((p) => p !== form.protocollo)
      : protocolliEsistenti;
    const nuovoProt = generaNumeroProtocollo(form.dataInizio || oggiIso, pool, organo);
    setForm((prev) => ({ ...prev, organoEmittente: organo, protocollo: nuovoProt }));
  };

  const salvaTirocinio = async () => {
    if (!form.cognomeTirocinante.trim() || !form.nomeTirocinante.trim()) {
      notifica('Inserire nome e cognome del tirocinante.', 'error');
      setTabEditor('dati');
      return;
    }
    if (!form.dataInizio || !form.dataFine) {
      notifica('Inserire date di inizio e fine tirocinio.', 'error');
      setTabEditor('dati');
      return;
    }
    if (valutazioneForm.bloccante) {
      const primoErrore = valutazioneForm.errori.find((e) => e.bloccante);
      notifica(
        `Impossibile salvare in stato "${ETICHETTE_STATO_TIROCINIO[form.stato]}": ${primoErrore?.messaggio || 'verifica requisiti obbligatori.'}`,
        'error'
      );
      return;
    }

    setSalvataggio(true);
    try {
      const { id: _ignoreId, ...rest } = form;
      const nowIso = new Date().toISOString();
      const payload = sanitizeForFirestore({
        ...rest,
        codiceFiscaleTirocinante: (rest.codiceFiscaleTirocinante || '').trim().toUpperCase(),
        rapportoId: rest.rapportoId?.trim() || null,
        convenzione: {
          ...rest.convenzione,
          testoEditato:
            rest.convenzione.testoEditato?.trim() ||
            generaSchemaConvenzioneTirocinio(form, anagraficaEnte),
          ultimoAggiornamento: oggiIso,
        },
        aggiornatoIl: nowIso,
      });

      if (editingId) {
        await updateDoc(doc(db, 'tirocini', editingId), payload);
        notifica('Tirocinio aggiornato correttamente.', 'success');
      } else {
        await addDoc(collection(db, 'tirocini'), { ...payload, creatoIl: nowIso });
        notifica('Nuovo tirocinio salvato.', 'success');
      }
      setEditorAperto(false);
    } catch (err: any) {
      notifica(`Errore salvataggio tirocinio: ${err?.message || 'operazione non riuscita'}.`, 'error');
    } finally {
      setSalvataggio(false);
    }
  };

  const eliminaTirocinio = async (t: Tirocinio) => {
    const movDaScollegare = movimenti.filter((m) => m.tirocinioId === t.id);
    const fatDaScollegare = fatture.filter((f) => f.tirocinioId === t.id);
    const nMov = movDaScollegare.length;
    const nFat = fatDaScollegare.length;
    const notaCollegamenti =
      nMov > 0 || nFat > 0
        ? ` Attenzione: risultano ${nMov} movimenti Prima Nota e ${nFat} fatture/pro-forma collegati. Il collegamento verrà rimosso automaticamente lasciando intatti registrazioni e saldi RUNTS.`
        : '';

    const ok = await conferma({
      titolo: 'Eliminare tirocinio?',
      messaggio: `Eliminare definitivamente il fascicolo di ${t.cognomeTirocinante} ${t.nomeTirocinante} (${ETICHETTE_TIPO_TIROCINIO[t.tipo]})?${notaCollegamenti}`,
      testoConferma: 'Elimina',
      distruttiva: true,
    });
    if (!ok) return;
    try {
      if (nMov > 0 || nFat > 0) {
        const batch = writeBatch(db);
        for (const m of movDaScollegare) {
          batch.update(doc(db, 'primanota', m.id), { tirocinioId: null });
        }
        for (const f of fatDaScollegare) {
          batch.update(doc(db, 'fatture', f.id), { tirocinioId: null });
        }
        batch.delete(doc(db, 'tirocini', t.id));
        await batch.commit();
        notifica(
          `Tirocinio eliminato e scollegato da ${nMov} mov. e ${nFat} fatt./pro-forma.`,
          'success'
        );
      } else {
        await deleteDoc(doc(db, 'tirocini', t.id));
        notifica('Tirocinio eliminato.', 'success');
      }
    } catch (err: any) {
      notifica(`Errore eliminazione: ${err?.message || 'operazione fallita'}.`, 'error');
    }
  };

  const indennitaCalcForm = calcolaIndennitaMinimaPuglia({
    oreSettimanali: form.oreSettimanali,
    oreCcnlSettimanali: form.oreCcnlSettimanali,
    mesiDurata: Math.max(0, calcolaMesiDurata(form.dataInizio, form.dataFine)),
  });

  return (
    <div className="space-y-5">
      <GuidaModulo
        titolo="Guida Rapida Tirocini APS — Puglia (L.R. 26/2023) & CTS"
        sintesi="Norme chiave, limiti numerici e gestione del caso 0 volontari"
        punti={[
          {
            titolo: '1. Extracurriculari Regione Puglia (L.R. 10/11/2023, n. 26)',
            dettaglio:
              'La L.R. 26/2023 abroga integralmente L.R. 23/2013 e R.R. 3/2014. Indennità minima: 600 €/mese (primi 6 mesi), 700 €/mese (oltre 6 mesi), riducibile proporzionalmente sotto il 70% orario CCNL ma mai sotto 300 €/mese (frequenza ≥ 70%). Limiti numerici: 0–5 dip → max 1, 6–20 → max 2, >20 → 10%. UNILAV preventivo obbligatorio, INAIL + RCT e D.Lgs. 81/2008.',
          },
          {
            titolo: '2. Curriculari (D.M. 25/03/1998, n. 142)',
            dettaglio:
              'Promossi da Università, Scuole, ITS o enti formativi accreditati. Richiedono Convenzione quadro e Progetto Formativo (PFO) tripartito, doppio tutor (promotore + ospitante), polizze INAIL e RCT. Indennità non obbligatoria a livello nazionale.',
          },
          {
            titolo: '3. Prevalenza volontariato & Incompatibilità CTS (Artt. 17, 35, 36)',
            dettaglio:
              'Un volontario attivo NON può essere contemporaneamente tirocinante indennizzato nella stessa APS (Art. 17 CTS). Con 0 volontari decade la prevalenza APS (Art. 35) e il limite 50% dei volontari è 0: il tirocinio non sostituisce i volontari. Verificare con commercialista/consulente del lavoro CU, IRAP e voce Modello D (A.4 / A.5 / E.2) per le indennità.',
          },
        ]}
        avvisoNormativo="Le bozze di convenzione e PFO/PFI sono modelli editabili: prima dell'attivazione reale e dell'invio UNILAV verificare con Soggetto Promotore e consulente del lavoro eventuali clausole di bando o incompatibilità soggettive."
      />

      {/* Banner stato critico zero volontari */}
      {statoGlobale.volontariAttivi === 0 && (
        <div className="bg-red-50 border border-red-300 rounded-xl p-4 flex flex-wrap items-start justify-between gap-3 text-xs text-red-900">
          <div className="flex items-start gap-2.5 max-w-3xl">
            <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-red-900">
                Attenzione normativa critica: 0 volontari attivi nel Registro Volontari
              </div>
              <p className="leading-relaxed">
                Senza volontari attivi decade il requisito di <strong>prevalenza del volontariato (Art. 35 c.1 CTS)</strong> e il tetto del 50% dei volontari (Art. 36) è pari a <strong>0</strong> (resta solo il 5% di {statoGlobale.sociAttivi} soci attivi = {Math.floor(statoGlobale.sociAttivi * 0.05)} unità).
                Con la policy attiva, i tirocini <strong>extracurriculari indennizzati</strong> sono bloccati in attivazione; i <strong>curriculari gratuiti</strong> richiedono presa d&apos;atto esplicita del responsabile.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* KPI Live conformità Puglia + CTS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-[#DDE3ED] p-4">
          <div className="text-[11px] font-semibold uppercase text-[#526075]">
            Quota Puglia L.R. 26/2023
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#1E3A6D] mt-1">
            {statoGlobale.extracurriculariAttivi} / {statoGlobale.quotaMaxPuglia}
          </div>
          <div className="text-[11px] text-[#526075] mt-1 flex items-center justify-between gap-2">
            <span>Dipendenti dichiarati: {statoGlobale.dipendentiMediAnno}</span>
            {onApriAnagrafica && (
              <button
                type="button"
                onClick={onApriAnagrafica}
                className="text-[#1E3A6D] font-semibold underline cursor-pointer"
              >
                Modifica
              </button>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#DDE3ED] p-4">
          <div className="text-[11px] font-semibold uppercase text-[#526075]">
            Tirocini Curriculari Attivi
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {statoGlobale.curriculariAttivi}
          </div>
          <div className="text-[11px] text-[#526075] mt-1">D.M. 25/03/1998, n. 142</div>
        </div>

        <div className="bg-white rounded-xl border border-[#DDE3ED] p-4">
          <div className="text-[11px] font-semibold uppercase text-[#526075]">
            Prevalenza Volontari (CTS)
          </div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              statoGlobale.volontariAttivi === 0 ? 'text-[#A62639]' : 'text-[#1B7A54]'
            }`}
          >
            {statoGlobale.volontariAttivi} volontari
          </div>
          <div className="text-[11px] text-[#526075] mt-1">
            Tetto Art. 36 max: {statoGlobale.limiteArt36Applicabile} ({statoGlobale.sociAttivi} soci)
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#DDE3ED] p-4">
          <div className="text-[11px] font-semibold uppercase text-[#526075]">
            Tutor Qualificabili (CD)
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {candidatiTutor.length}
          </div>
          <div className="text-[11px] text-[#526075] mt-1">
            Max {LIMITI_PUGLIA_LR26_2023.maxTirocinantiPerTutor} tirocinanti per tutor
          </div>
        </div>
      </div>

      {/* Barra filtri e azioni */}
      <div className="bg-white rounded-xl border border-[#DDE3ED] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={ricerca}
            onChange={(e) => setRicerca(e.target.value)}
            placeholder="Cerca tirocinante, CF, promotore, tutor..."
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs w-60 focus:outline-none focus:border-[#1E3A6D]"
          />
          <select
            value={filtroTipo}
            onChange={(e) => setFiltroTipo(e.target.value as 'tutti' | TipoTirocinio)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
          >
            <option value="tutti">Tutti i tipi</option>
            <option value="curriculare">Curriculari</option>
            <option value="extracurriculare">Extracurriculari</option>
          </select>
          <select
            value={filtroStato}
            onChange={(e) => setFiltroStato(e.target.value as 'tutti' | StatoTirocinio)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
          >
            <option value="tutti">Tutti gli stati</option>
            {(Object.keys(ETICHETTE_STATO_TIROCINIO) as StatoTirocinio[]).map((st) => (
              <option key={st} value={st}>
                {ETICHETTE_STATO_TIROCINIO[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => apriNuovo('curriculare')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1E3A6D] hover:bg-[#294982] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuovo Curriculare
          </button>
          <button
            type="button"
            onClick={() => apriNuovo('extracurriculare')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#1E3A6D] text-[#1E3A6D] hover:bg-[#EAF0F8] text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuovo Extracurriculare (Puglia)
          </button>
          <BottoneStampa
            onClick={stampaElencoTirocini}
            title="Stampa elenco tirocini in PDF A4 verticale"
          />
        </div>
      </div>

      {/* Elenco tirocini */}
      {tirociniFiltrati.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#DDE3ED] p-10 text-center text-sm text-[#526075] space-y-2">
          <GraduationCap className="w-10 h-10 mx-auto text-slate-300" />
          <div className="font-semibold text-slate-700">Nessun tirocinio registrato</div>
          <p className="text-xs max-w-md mx-auto">
            Avvia un fascicolo curriculare (D.M. 142/1998) o extracurriculare Regione Puglia (L.R. 26/2023) con verifica automatica dei limiti CTS, abbinamento tutor e convenzione editabile precompilata.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {tirociniFiltrati.map((t) => {
            const esito = valutaAmmissibilitaTirocinio({
              tirocinio: t,
              tuttiTirocini: tirocini,
              soci,
              cariche,
              rapporti,
              anagraficaEnte,
              oggiIso,
            });
            const rapCollegato = t.rapportoId
              ? rapporti.find((r) => r.id === t.rapportoId) || null
              : null;
            const rendEco = calcolaRendicontoEconomicoTirocinio(t, movimenti, fatture);
            return (
              <div
                key={t.id}
                className="bg-white rounded-xl border border-[#DDE3ED] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900">
                      {t.cognomeTirocinante} {t.nomeTirocinante}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EAF0F8] text-[#1E3A6D]">
                      {t.tipo === 'curriculare' ? 'Curriculare' : 'Extracurriculare Puglia'}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                      {ETICHETTE_STATO_TIROCINIO[t.stato]}
                    </span>
                    {esito.semaforo === 'conforme' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EDF7F2] text-[#1B7A54]">
                        <CheckCircle2 className="w-3 h-3" /> Conforme
                      </span>
                    )}
                    {esito.semaforo === 'attenzione' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#FEF8E7] text-[#8A5D00]">
                        <AlertTriangle className="w-3 h-3" /> {esito.avvisi.length} avvisi
                      </span>
                    )}
                    {esito.semaforo === 'bloccato' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-red-50 text-[#A62639]">
                        <ShieldAlert className="w-3 h-3" /> {esito.errori.length} criticità
                      </span>
                    )}
                    {t.protocollo && (
                      <span className="text-[11px] font-mono text-slate-500">{t.protocollo}</span>
                    )}
                  </div>

                  <div className="text-xs text-[#526075] flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      <strong>Promotore:</strong> {t.promotore.denominazione || 'Da indicare'}
                    </span>
                    <span>
                      <strong>Periodo:</strong> {t.dataInizio} → {t.dataFine} ({t.oreSettimanali} h/sett.)
                    </span>
                    <span>
                      <strong>Tutor:</strong>{' '}
                      {t.tutorOspitante.nomeCognome
                        ? `${t.tutorOspitante.nomeCognome} (${t.tutorOspitante.ruoloCarica})`
                        : 'Non assegnato'}
                    </span>
                    {t.tipo === 'extracurriculare' && (
                      <span>
                        <strong>Indennità:</strong> {formatEuro(t.indennitaMensileEur)}/mese ·{' '}
                        <strong>UNILAV:</strong>{' '}
                        {t.unilavInviato ? 'Inviato' : 'Da inviare'}
                      </span>
                    )}
                    {t.rapportoId && (
                      <span>
                        <strong>Rapporto:</strong>{' '}
                        {rapCollegato ? (
                          onApriRapporti ? (
                            <button
                              type="button"
                              onClick={onApriRapporti}
                              className="text-[#1E3A6D] hover:underline font-semibold cursor-pointer"
                            >
                              {rapCollegato.denominazioneControparte}
                              {rapCollegato.protocollo ? ` (${rapCollegato.protocollo})` : ''}
                              {rapCollegato.stato !== 'attivo' ? ` [${rapCollegato.stato}]` : ''}
                            </button>
                          ) : (
                            <span>
                              {rapCollegato.denominazioneControparte}
                              {rapCollegato.protocollo ? ` (${rapCollegato.protocollo})` : ''}
                            </span>
                          )
                        ) : (
                          <span className="text-[#A62639] font-semibold">
                            Collegamento mancante (rapporto eliminato)
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                  {(rendEco.totalePrevistoIndennitaEur > 0 ||
                    rendEco.movimentiCollegati.length > 0 ||
                    rendEco.fattureCollegate.length > 0) && (
                    <div className="text-[11px] flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#F8FAFC] border border-[#DDE3ED] rounded-lg px-2.5 py-1 text-slate-700 font-mono tabular-nums">
                      {rendEco.totalePrevistoIndennitaEur > 0 && (
                        <span>
                          Previsto: <strong>{formatEuro(rendEco.totalePrevistoIndennitaEur)}</strong>
                        </span>
                      )}
                      <span>
                        Pagato: <strong className="text-[#1B7A54]">{formatEuro(rendEco.totalePagatoUsciteEur)}</strong>
                      </span>
                      {rendEco.residuoStimatoEur !== null && (
                        <span>
                          Residuo:{' '}
                          <strong
                            className={
                              rendEco.residuoStimatoEur > 0 ? 'text-[#8A5D00]' : 'text-[#1B7A54]'
                            }
                          >
                            {formatEuro(rendEco.residuoStimatoEur)}
                          </strong>
                        </span>
                      )}
                      <span className="font-sans text-slate-500">
                        ({rendEco.movimentiCollegati.length} mov. · {rendEco.fattureCollegate.length} fatt.)
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => apriModifica(t, 'convenzione')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    title="Apri editor convenzione editabile"
                  >
                    <FileSignature className="w-3.5 h-3.5 text-[#1E3A6D]" />
                    Convenzione
                  </button>
                  <BottoneStampa
                    size="xs"
                    onClick={() => stampaConvenzioneTirocinioPdf(t, anagraficaEnte)}
                    title="Stampa PDF Convenzione"
                  />
                  <BottoneStampa
                    size="xs"
                    onClick={() => stampaProgettoFormativoPdf(t, anagraficaEnte)}
                    title="Stampa PDF PFO / PFI tripartito"
                  />
                  <button
                    type="button"
                    onClick={() => apriModifica(t, 'dati')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#C8D6EA] bg-[#EAF0F8] hover:bg-[#DCE7F4] text-xs font-semibold text-[#1E3A6D] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Modifica
                  </button>
                  <button
                    type="button"
                    onClick={() => eliminaTirocinio(t)}
                    className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                    title="Elimina tirocinio"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modale editor completo */}
      {editorAperto && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl border border-[#DDE3ED] w-full max-w-5xl max-h-[92vh] flex flex-col shadow-xl overflow-hidden">
            {/* Header modale */}
            <div className="px-5 py-3.5 border-b border-[#DDE3ED] flex items-center justify-between gap-3 bg-[#F8FAFC]">
              <div>
                <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                  {editingId ? 'Modifica Tirocinio' : 'Nuovo Tirocinio'} —{' '}
                  {ETICHETTE_TIPO_TIROCINIO[form.tipo]}
                </h3>
                <div className="text-[11px] text-[#526075]">
                  Semaforo conformità:{' '}
                  <strong
                    className={
                      valutazioneForm.semaforo === 'conforme'
                        ? 'text-[#1B7A54]'
                        : valutazioneForm.semaforo === 'attenzione'
                          ? 'text-[#8A5D00]'
                          : 'text-[#A62639]'
                    }
                  >
                    {valutazioneForm.semaforo.toUpperCase()}
                  </strong>
                  {valutazioneForm.metriche.mesiDurata > 0
                    ? ` · Durata stimata: ${valutazioneForm.metriche.mesiDurata} mesi`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditorAperto(false)}
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-5 pt-2.5 border-b border-[#DDE3ED] flex flex-wrap gap-2 bg-white">
              {[
                { id: 'dati' as TabEditor, label: 'Dati, Tutor & Conformità', icon: <UserCheck className="w-3.5 h-3.5" /> },
                { id: 'convenzione' as TabEditor, label: 'Convenzione Editabile', icon: <FileSignature className="w-3.5 h-3.5" /> },
                { id: 'progetto' as TabEditor, label: 'Obiettivi PFO / PFI', icon: <FileText className="w-3.5 h-3.5" /> },
              ].map((tb) => (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => {
                    setTabEditor(tb.id);
                    setInfoApertaId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition cursor-pointer ${
                    tabEditor === tb.id
                      ? 'border-[#1E3A6D] text-[#1E3A6D]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {tb.icon}
                  {tb.label}
                </button>
              ))}
            </div>

            {/* Corpo scorrevole */}
            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {/* Esito live engine */}
              {(valutazioneForm.errori.length > 0 || valutazioneForm.avvisi.length > 0) && (
                <div className="space-y-2">
                  {valutazioneForm.errori.map((err) => (
                    <div
                      key={err.codice}
                      className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-900 flex items-start gap-2"
                    >
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                      <div>
                        <strong>{err.norma}:</strong> {err.messaggio}
                      </div>
                    </div>
                  ))}
                  {valutazioneForm.avvisi.map((av) => (
                    <div
                      key={av.codice}
                      className="rounded-lg bg-[#FEF8E7] border border-[#EBD596] px-3 py-2 text-xs text-[#704A00] flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B47B00]" />
                      <div>
                        <strong>{av.norma}:</strong> {av.messaggio}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <GuidaModulo
                titolo="Guida Rapida Compilazione Scheda Tirocinio"
                sintesi="Clicca le icone (i) accanto ai campi per istruzioni normative puntuali"
                punti={[
                  {
                    titolo: '1. Salvataggio graduale',
                    dettaglio:
                      'Imposta lo stato "Bozza" mentre raccogli dati, polizze o firma della convenzione: i blocchi severi scattano solo su "In attivazione" o "Attivo".',
                  },
                  {
                    titolo: '2. Controllo Puglia & CTS live',
                    dettaglio:
                      'Il semaforo in alto aggiorna subito quote dipendenti (L.R. Puglia 26/2023), incompatibilità Art. 17, prevalenza volontari (Art. 35/36) e carico tutor.',
                  },
                  {
                    titolo: '3. Convenzione & PFO/PFI',
                    dettaglio:
                      'I dati inseriti nel primo tab precompilano automaticamente il modello editabile di convenzione e il PDF tripartito del Progetto Formativo.',
                  },
                ]}
              />

              {tabEditor === 'dati' && (
                <div className="space-y-5 text-xs">
                  {/* 01. Regime, Stato e Protocollo */}
                  <div className="space-y-2.5">
                    <div className="font-bold text-[#1E3A6D] uppercase tracking-wider text-[11px]">
                      01. Regime, stato &amp; protocollo
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#F8FAFC] p-3.5 rounded-xl border border-[#DDE3ED]">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Tipologia {renderInfoBtn('tipologia')}
                      </label>
                      <select
                        value={form.tipo}
                        onChange={(e) => cambiaTipoTirocinio(e.target.value as TipoTirocinio)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="curriculare">Curriculare (D.M. 142/1998)</option>
                        <option value="extracurriculare">Extracurriculare (L.R. Puglia 26/2023)</option>
                      </select>
                      {renderInfoBox('tipologia')}
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Stato {renderInfoBtn('stato')}
                      </label>
                      <select
                        value={form.stato}
                        onChange={(e) => aggiornaCampo('stato', e.target.value as StatoTirocinio)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        {(Object.keys(ETICHETTE_STATO_TIROCINIO) as StatoTirocinio[]).map((st) => (
                          <option key={st} value={st}>
                            {ETICHETTE_STATO_TIROCINIO[st]}
                          </option>
                        ))}
                      </select>
                      {renderInfoBox('stato')}
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Fascia Durata {renderInfoBtn('fasciaDurata')}
                      </label>
                      <select
                        value={form.fasciaDurata}
                        onChange={(e) =>
                          aggiornaCampo('fasciaDurata', e.target.value as FasciaDurataTirocinio)
                        }
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        {(Object.keys(ETICHETTE_FASCIA_DURATA) as FasciaDurataTirocinio[]).map((f) => (
                          <option key={f} value={f}>
                            {ETICHETTE_FASCIA_DURATA[f]}
                          </option>
                        ))}
                      </select>
                      {renderInfoBox('fasciaDurata')}
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Protocollo {renderInfoBtn('protocollo')}
                      </label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={form.protocollo || ''}
                          onChange={(e) => aggiornaCampo('protocollo', e.target.value)}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-mono text-[11px] bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => generaNuovoProt('PR')}
                          title="Genera protocollo PR"
                          className="px-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold cursor-pointer"
                        >
                          PR
                        </button>
                        <button
                          type="button"
                          onClick={() => generaNuovoProt('TE')}
                          title="Genera protocollo TE"
                          className="px-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold cursor-pointer"
                        >
                          TE
                        </button>
                      </div>
                      {renderInfoBox('protocollo')}
                    </div>
                  </div>
                  </div>

                  {/* 02. Tirocinante */}
                  <div className="pt-4 border-t border-slate-200 space-y-2.5">
                    <div className="font-bold text-[#1E3A6D] uppercase tracking-wider text-[11px]">
                      02. Anagrafica tirocinante &amp; eventuale tutore
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Collega da Libro Soci (opz.) {renderInfoBtn('socioCollegato')}
                        </label>
                        <select
                          value={form.socioIdCollegato || ''}
                          onChange={(e) => selezionaSocioCollegato(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">— Esterno / Non socio —</option>
                          {soci.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.cognome} {s.nome}
                              {s.isVolontario && s.stato === 'attivo' && !s.dataCessazioneVolontario
                                ? ' [VOLONTARIO]'
                                : ''}
                            </option>
                          ))}
                        </select>
                        {renderInfoBox('socioCollegato')}
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Cognome *</label>
                        <input
                          type="text"
                          value={form.cognomeTirocinante}
                          onChange={(e) => aggiornaCampo('cognomeTirocinante', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Nome *</label>
                        <input
                          type="text"
                          value={form.nomeTirocinante}
                          onChange={(e) => aggiornaCampo('nomeTirocinante', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Codice Fiscale</label>
                        <input
                          type="text"
                          value={form.codiceFiscaleTirocinante}
                          onChange={(e) =>
                            aggiornaCampo('codiceFiscaleTirocinante', e.target.value.toUpperCase())
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono uppercase"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Data nascita</label>
                        <input
                          type="date"
                          value={form.dataNascita || ''}
                          onChange={(e) => aggiornaCampo('dataNascita', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Email</label>
                        <input
                          type="email"
                          value={form.emailTirocinante || ''}
                          onChange={(e) => aggiornaCampo('emailTirocinante', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Telefono</label>
                        <input
                          type="text"
                          value={form.telefonoTirocinante || ''}
                          onChange={(e) => aggiornaCampo('telefonoTirocinante', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="flex flex-col justify-end pb-1">
                        <div className="inline-flex items-center gap-1">
                          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                            <input
                              type="checkbox"
                              checked={Boolean(form.minorenne)}
                              onChange={(e) => aggiornaCampo('minorenne', e.target.checked)}
                            />
                            Tirocinante minorenne
                          </label>
                          {renderInfoBtn('minorenne')}
                        </div>
                        {renderInfoBox('minorenne')}
                      </div>
                    </div>
                    {form.minorenne && (
                      <div className="max-w-md">
                        <label className="block font-semibold text-slate-700 mb-1">
                          Genitore / Tutore Legale Firmatario *
                        </label>
                        <input
                          type="text"
                          value={form.tutoreLegaleMinore || ''}
                          onChange={(e) => aggiornaCampo('tutoreLegaleMinore', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                    )}
                  </div>

                  {/* 03. Soggetto Promotore */}
                  <div className="pt-4 border-t border-slate-200 space-y-2.5">
                    <div className="font-bold text-[#1E3A6D] uppercase tracking-wider text-[11px]">
                      03. Soggetto promotore (ente formativo) {renderInfoBtn('promotore')}
                    </div>
                    {renderInfoBox('promotore')}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Denominazione</label>
                        <input
                          type="text"
                          value={form.promotore.denominazione}
                          onChange={(e) => aggiornaPromotore({ denominazione: e.target.value })}
                          placeholder="es. Università degli Studi di Bari / ITS"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Tipologia</label>
                        <select
                          value={form.promotore.tipologia}
                          onChange={(e) =>
                            aggiornaPromotore({
                              tipologia: e.target.value as Tirocinio['promotore']['tipologia'],
                            })
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          {(
                            Object.keys(
                              ETICHETTE_TIPO_PROMOTORE
                            ) as Tirocinio['promotore']['tipologia'][]
                          ).map((k) => (
                            <option key={k} value={k}>
                              {ETICHETTE_TIPO_PROMOTORE[k]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">C.F. / P.IVA</label>
                        <input
                          type="text"
                          value={form.promotore.cfPiva || ''}
                          onChange={(e) => aggiornaPromotore({ cfPiva: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Sede legale</label>
                        <input
                          type="text"
                          value={form.promotore.sede || ''}
                          onChange={(e) => aggiornaPromotore({ sede: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Referente / Dirigente</label>
                        <input
                          type="text"
                          value={form.promotore.referenteNome || ''}
                          onChange={(e) => aggiornaPromotore({ referenteNome: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Email / PEC</label>
                        <input
                          type="text"
                          value={form.promotore.pec || form.promotore.referenteEmail || ''}
                          onChange={(e) =>
                            aggiornaPromotore({ pec: e.target.value, referenteEmail: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 04. Tutor Ospitante */}
                  <div className="pt-4 border-t border-slate-200 space-y-2.5">
                    <div className="font-bold text-[#1E3A6D] uppercase tracking-wider text-[11px]">
                      04. Tutor ospitante qualificabile (Presidente / CD) {renderInfoBtn('tutorOspitante')}
                    </div>
                    <div className="space-y-2.5 bg-[#EAF0F8]/50 border border-[#C8D6EA] p-3.5 rounded-xl">
                    {renderInfoBox('tutorOspitante')}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Seleziona da Cariche Attive
                        </label>
                        <select
                          value={form.tutorOspitante.caricaId || ''}
                          onChange={(e) => selezionaTutorDaCarica(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">— Seleziona membro organo —</option>
                          {candidatiTutor.map((c) => (
                            <option key={c.caricaId} value={c.caricaId}>
                              {c.nomeCognome} ({c.ruoloCarica}) — {c.tirociniAttiviSeguiti}/
                              {LIMITI_PUGLIA_LR26_2023.maxTirocinantiPerTutor}
                              {!c.disponibile ? ' [PIENO]' : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Nome e Cognome</label>
                        <input
                          type="text"
                          value={form.tutorOspitante.nomeCognome}
                          onChange={(e) => aggiornaTutor({ nomeCognome: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Ruolo / Carica</label>
                        <input
                          type="text"
                          value={form.tutorOspitante.ruoloCarica}
                          onChange={(e) => aggiornaTutor({ ruoloCarica: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="block font-semibold text-slate-700 mb-1">
                          Competenze ed esperienze qualificanti del tutor (coerenti col PFO/PFI) * {renderInfoBtn('tutorCompetenze')}
                        </label>
                        <input
                          type="text"
                          value={form.tutorOspitante.competenze}
                          onChange={(e) => aggiornaTutor({ competenze: e.target.value })}
                          placeholder="es. Laurea in Lingue / 10 anni coordinamento didattico ed eventi interculturali APS"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                        {renderInfoBox('tutorCompetenze')}
                      </div>
                    </div>
                  </div>
                  </div>

                  {/* 05. Periodo, Orario e Indennità */}
                  <div className="pt-4 border-t border-slate-200 space-y-2.5">
                    <div className="font-bold text-[#1E3A6D] uppercase tracking-wider text-[11px]">
                      05. Periodo, orario &amp; indennità mensile
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Data inizio *</label>
                        <input
                          type="date"
                          value={form.dataInizio}
                          onChange={(e) => aggiornaCampo('dataInizio', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Data fine *</label>
                        <input
                          type="date"
                          value={form.dataFine}
                          onChange={(e) => aggiornaCampo('dataFine', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Ore / sett. {renderInfoBtn('oreSettimanali')}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={40}
                          value={form.oreSettimanali}
                          onChange={(e) =>
                            aggiornaCampo('oreSettimanali', Number(e.target.value) || 0)
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                        {renderInfoBox('oreSettimanali')}
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Ore CCNL rif. {renderInfoBtn('oreCcnl')}
                        </label>
                        <input
                          type="number"
                          min={20}
                          max={48}
                          value={form.oreCcnlSettimanali || 40}
                          onChange={(e) =>
                            aggiornaCampo('oreCcnlSettimanali', Number(e.target.value) || 40)
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                        {renderInfoBox('oreCcnl')}
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Indennità (€/mese) {renderInfoBtn('indennita')}
                        </label>
                        <div className="flex gap-1">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={form.indennitaMensileEur}
                            onChange={(e) =>
                              aggiornaCampo('indennitaMensileEur', Number(e.target.value) || 0)
                            }
                            className="w-full px-2 py-1.5 border border-slate-300 rounded-lg"
                          />
                          {form.tipo === 'extracurriculare' && (
                            <button
                              type="button"
                              onClick={applicaIndennitaMinimaPuglia}
                              title={`Imposta minimo Puglia: ${formatEuro(indennitaCalcForm.minimaEur)}`}
                              className="px-2 rounded-lg border border-[#1E3A6D] text-[#1E3A6D] hover:bg-[#EAF0F8] font-semibold shrink-0 cursor-pointer"
                            >
                              Min
                            </button>
                          )}
                        </div>
                        {renderInfoBox('indennita')}
                      </div>
                    </div>
                    {form.tipo === 'extracurriculare' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-700">
                        <span>
                          Minimo L.R. Puglia 26/2023 calcolato:{' '}
                          <strong>{formatEuro(indennitaCalcForm.minimaEur)}/mese</strong> (orario{' '}
                          {indennitaCalcForm.percentualeOrario}% CCNL; soglia frequenza ≥ 70%).
                          Classificazione contabile/CU/IRAP da verificare con commercialista (voce A.4 / A.5 / E.2).
                        </span>
                        {onApriPrimaNota && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditorAperto(false);
                              onApriPrimaNota();
                            }}
                            className="text-[#1E3A6D] font-semibold underline cursor-pointer shrink-0"
                          >
                            Apri Prima Nota →
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 06. Polizze & UNILAV */}
                  <div className="pt-4 border-t border-slate-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-[#1E3A6D] uppercase tracking-wider text-[11px]">
                        06. Assicurazioni (INAIL + RCT), sicurezza &amp; UNILAV
                      </div>
                      {polizzeDisponibili.length > 0 && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            importaPolizzaDaRapporto(e.target.value);
                            e.target.value = '';
                          }}
                          className="px-2 py-1 border border-[#C8D6EA] bg-[#EAF0F8] text-[#1E3A6D] rounded-lg text-[11px] font-semibold cursor-pointer"
                        >
                          <option value="">Importa polizza RCT da Rapporti &amp; Contratti...</option>
                          {polizzeDisponibili.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.denominazioneControparte}
                              {p.numeroPolizza ? ` — n. ${p.numeroPolizza}` : ''}
                              {p.dataScadenza ? ` (scad. ${p.dataScadenza})` : ''}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Posizione INAIL {renderInfoBtn('inail')}
                        </label>
                        <input
                          type="text"
                          value={form.polizza.inailPosizione || ''}
                          onChange={(e) => aggiornaPolizza({ inailPosizione: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                        {renderInfoBox('inail')}
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">INAIL a carico di</label>
                        <select
                          value={form.polizza.inailCarico || 'promotore'}
                          onChange={(e) =>
                            aggiornaPolizza({
                              inailCarico: e.target.value as 'promotore' | 'ospitante',
                            })
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="promotore">Soggetto Promotore</option>
                          <option value="ospitante">Soggetto Ospitante (APS)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Compagnia RCT {renderInfoBtn('rct')}
                        </label>
                        <input
                          type="text"
                          value={form.polizza.rctCompagnia || ''}
                          onChange={(e) => aggiornaPolizza({ rctCompagnia: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                        {renderInfoBox('rct')}
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Numero Polizza RCT
                        </label>
                        <input
                          type="text"
                          value={form.polizza.rctNumeroPolizza || ''}
                          onChange={(e) => aggiornaPolizza({ rctNumeroPolizza: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Scadenza RCT
                        </label>
                        <input
                          type="date"
                          value={form.polizza.rctScadenza || ''}
                          onChange={(e) => aggiornaPolizza({ rctScadenza: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">RCT a carico di</label>
                        <select
                          value={form.polizza.rctCarico || 'promotore'}
                          onChange={(e) =>
                            aggiornaPolizza({
                              rctCarico: e.target.value as 'promotore' | 'ospitante',
                            })
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="promotore">Soggetto Promotore</option>
                          <option value="ospitante">Soggetto Ospitante (APS)</option>
                        </select>
                      </div>
                    </div>

                    {form.tipo === 'extracurriculare' && (
                      <div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                          <div className="inline-flex items-center gap-1">
                            <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(form.unilavInviato)}
                                onChange={(e) => aggiornaCampo('unilavInviato', e.target.checked)}
                              />
                              UNILAV preventivo inviato
                            </label>
                            {renderInfoBtn('unilav')}
                          </div>
                          <input
                            type="text"
                            value={form.unilavCodice || ''}
                            onChange={(e) => aggiornaCampo('unilavCodice', e.target.value)}
                            placeholder="Codice comunicazione UNILAV"
                            className="px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                          />
                          <input
                            type="date"
                            value={form.unilavData || ''}
                            onChange={(e) => aggiornaCampo('unilavData', e.target.value)}
                            className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                          />
                        </div>
                        {renderInfoBox('unilav')}
                      </div>
                    )}

                    <div className="space-y-1.5 pt-2">
                      <div>
                        <div className="flex items-start gap-1">
                          <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                            <input
                              type="checkbox"
                              className="mt-0.5"
                              checked={Boolean(form.sicurezza81FormazioneOk)}
                              onChange={(e) => aggiornaCampo('sicurezza81FormazioneOk', e.target.checked)}
                            />
                            <span>
                              Adempimenti sicurezza <strong>D.Lgs. 81/2008</strong> verificati (tirocinante equiparato a lavoratore).
                            </span>
                          </label>
                          {renderInfoBtn('sicurezza81')}
                        </div>
                        {renderInfoBox('sicurezza81')}
                      </div>
                      {form.tipo === 'extracurriculare' && (
                        <div>
                          <div className="flex items-start gap-1">
                            <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                              <input
                                type="checkbox"
                                className="mt-0.5"
                                checked={Boolean(form.divietoSostituzioneConfermato)}
                                onChange={(e) =>
                                  aggiornaCampo('divietoSostituzioneConfermato', e.target.checked)
                                }
                              />
                              <span>
                                Confermo che il tirocinio <strong>non sostituisce personale</strong> in ferie, malattia o picchi stagionali (Accordo Stato-Regioni 25/05/2017 · L.R. Puglia 26/2023).
                              </span>
                            </label>
                            {renderInfoBtn('divietoSostituzione')}
                          </div>
                          {renderInfoBox('divietoSostituzione')}
                        </div>
                      )}
                      {valutazioneForm.richiedeConfermaCurriculareZeroVolontari && (
                        <div className="bg-red-50 border border-red-200 rounded-lg p-2.5 text-red-900">
                          <div className="flex items-start gap-1">
                            <label className="flex items-start gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                className="mt-0.5"
                                checked={Boolean(form.confermaCurriculareZeroVolontari)}
                                onChange={(e) =>
                                  aggiornaCampo('confermaCurriculareZeroVolontari', e.target.checked)
                                }
                              />
                              <span>
                                <strong>Policy A (0 volontari attivi):</strong> prendo atto che il tirocinio curriculare gratuito non sostituisce il volontariato prevalente ex Art. 35 c.1 CTS e confermo l&apos;attivazione sotto responsabilità dell&apos;organo direttivo.
                              </span>
                            </label>
                            {renderInfoBtn('policyZeroVolontari')}
                          </div>
                          {renderInfoBox('policyZeroVolontari')}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 07. Collegamento Rapporti & Note */}
                  <div className="pt-4 border-t border-slate-200 space-y-2.5">
                    <div className="font-bold text-[#1E3A6D] uppercase tracking-wider text-[11px]">
                      07. Collegamento rapporti &amp; note interne
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Collega a Rapporto / Contratto esistente (opz.) {renderInfoBtn('rapportoId')}
                      </label>
                      <select
                        value={form.rapportoId || ''}
                        onChange={(e) => aggiornaCampo('rapportoId', e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">— Nessun collegamento —</option>
                        {form.rapportoId && !rapporti.some((r) => r.id === form.rapportoId) && (
                          <option value={form.rapportoId}>
                            [Rapporto eliminato / ID orfano: {form.rapportoId}]
                          </option>
                        )}
                        {rapportiSelezionabili.map((r) => (
                          <option key={r.id} value={r.id}>
                            [{ETICHETTE_CATEGORIA_RAPPORTO[r.categoria]}] {r.denominazioneControparte} — {r.oggetto}
                            {r.protocollo ? ` · ${r.protocollo}` : ''}
                            {r.stato !== 'attivo' ? ` [${r.stato.toUpperCase()}]` : ''}
                          </option>
                        ))}
                      </select>
                      {rapportoSelezionatoForm && (
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] bg-[#F8FAFC] border border-[#DDE3ED] rounded-lg px-2.5 py-1.5">
                          <span className="text-slate-600">
                            {rapportoSelezionatoForm.stato === 'attivo' ? 'Attivo' : `Stato: ${rapportoSelezionatoForm.stato.toUpperCase()}`}
                            {rapportoSelezionatoForm.dataScadenza
                              ? ` · Scad. ${rapportoSelezionatoForm.dataScadenza}`
                              : ''}
                          </span>
                          <button
                            type="button"
                            onClick={importaDatiDaRapportoCollegato}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EAF0F8] border border-[#C8D6EA] text-[#1E3A6D] font-semibold hover:bg-[#DCE7F4] cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            {rapportoSelezionatoForm.categoria === 'assicurazione'
                              ? 'Importa polizza RCT'
                              : 'Importa promotore & date'}
                          </button>
                        </div>
                      )}
                      {renderInfoBox('rapportoId')}
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Note interne</label>
                      <input
                        type="text"
                        value={form.note || ''}
                        onChange={(e) => aggiornaCampo('note', e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  </div>

                  {editingId && (() => {
                    const rendForm = calcolaRendicontoEconomicoTirocinio(
                      { ...form, id: editingId },
                      movimenti,
                      fatture
                    );
                    if (
                      rendForm.totalePrevistoIndennitaEur === 0 &&
                      rendForm.movimentiCollegati.length === 0 &&
                      rendForm.fattureCollegate.length === 0
                    ) {
                      return null;
                    }
                    return (
                      <div className="rounded-xl border border-[#C8D6EA] bg-[#EAF0F8]/60 p-3 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-[#1E3A6D]">
                            Rendiconto economico collegato (Prima Nota &amp; Fatture)
                          </div>
                          {onApriPrimaNota && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditorAperto(false);
                                onApriPrimaNota();
                              }}
                              className="text-[11px] font-semibold text-[#1E3A6D] underline cursor-pointer"
                            >
                              Registra / vedi in Prima Nota →
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-4 font-mono tabular-nums text-slate-800">
                          {rendForm.totalePrevistoIndennitaEur > 0 && (
                            <span>
                              Previsto ({rendForm.mesiDurata} mesi):{' '}
                              <strong>{formatEuro(rendForm.totalePrevistoIndennitaEur)}</strong>
                            </span>
                          )}
                          <span>
                            Pagato (uscite):{' '}
                            <strong className="text-[#1B7A54]">
                              {formatEuro(rendForm.totalePagatoUsciteEur)}
                            </strong>
                          </span>
                          {rendForm.residuoStimatoEur !== null && (
                            <span>
                              Residuo stimato:{' '}
                              <strong
                                className={
                                  rendForm.residuoStimatoEur > 0 ? 'text-[#8A5D00]' : 'text-[#1B7A54]'
                                }
                              >
                                {formatEuro(rendForm.residuoStimatoEur)}
                              </strong>
                            </span>
                          )}
                          <span className="font-sans text-slate-600">
                            {rendForm.movimentiCollegati.length} mov. · {rendForm.fattureCollegate.length} fatt./pro-forma
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {tabEditor === 'convenzione' && (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFC] border border-[#DDE3ED] rounded-xl p-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <div>
                        <label className="block font-semibold text-slate-600 text-[11px]">
                          N. Riferimento {renderInfoBtn('convRiferimento')}
                        </label>
                        <input
                          type="text"
                          value={form.convenzione.numeroRiferimento || ''}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              convenzione: {
                                ...prev.convenzione,
                                numeroRiferimento: e.target.value,
                              },
                            }))
                          }
                          placeholder={form.protocollo || 'es. CONV-2026-01'}
                          className="px-2 py-1 border border-slate-300 rounded-lg bg-white font-mono"
                        />
                        {renderInfoBox('convRiferimento')}
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 text-[11px]">
                          Data stipula {renderInfoBtn('convDate')}
                        </label>
                        <input
                          type="date"
                          value={form.convenzione.dataStipula || ''}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              convenzione: { ...prev.convenzione, dataStipula: e.target.value },
                            }))
                          }
                          className="px-2 py-1 border border-slate-300 rounded-lg bg-white"
                        />
                        {renderInfoBox('convDate')}
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 text-[11px]">
                          Scadenza convenzione
                        </label>
                        <input
                          type="date"
                          value={form.convenzione.dataScadenza || ''}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              convenzione: { ...prev.convenzione, dataScadenza: e.target.value },
                            }))
                          }
                          className="px-2 py-1 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={rigeneraConvenzione}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-700 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Rigenera da schema precompilato
                      </button>
                      {renderInfoBtn('convRigenera')}
                      <BottoneStampa
                        onClick={() => stampaConvenzioneTirocinioPdf(form, anagraficaEnte)}
                        title="Stampa PDF Convenzione"
                      />
                    </div>
                  </div>
                  {renderInfoBox('convRigenera')}

                  <div className="flex items-center justify-between text-[11px] text-[#526075]">
                    <span>
                      Stato testo:{' '}
                      <strong>
                        {form.convenzione.personalizzata
                          ? 'Personalizzato manualmente'
                          : 'Sincronizzato automaticamente con schema precompilato'}
                      </strong>{' '}
                      {renderInfoBtn('convTesto')}
                    </span>
                    <span>
                      {form.tipo === 'curriculare'
                        ? 'Schema D.M. 142/1998'
                        : 'Schema L.R. Puglia 26/2023'}
                    </span>
                  </div>
                  {renderInfoBox('convTesto')}

                  <textarea
                    value={form.convenzione.testoEditato}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        convenzione: {
                          ...prev.convenzione,
                          testoEditato: e.target.value,
                          personalizzata: true,
                          ultimoAggiornamento: oggiIso,
                        },
                      }))
                    }
                    rows={18}
                    className="w-full p-3.5 border border-slate-300 rounded-xl font-mono text-[11.5px] leading-relaxed focus:outline-none focus:border-[#1E3A6D]"
                  />
                </div>
              )}

              {tabEditor === 'progetto' && (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <div className="font-semibold text-slate-700">
                      Contenuti del {form.tipo === 'curriculare' ? 'Progetto Formativo e di Orientamento (PFO)' : 'Progetto Formativo Individuale (PFI)'}
                    </div>
                    <BottoneStampa
                      onClick={() => stampaProgettoFormativoPdf(form, anagraficaEnte)}
                      title="Stampa PDF PFO/PFI Tripartito"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Sede operativa svolgimento {renderInfoBtn('sedeOperativa')}
                      </label>
                      <input
                        type="text"
                        value={form.sedeSvolgimento || ''}
                        onChange={(e) => aggiornaCampo('sedeSvolgimento', e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                      />
                      {renderInfoBox('sedeOperativa')}
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Monte ore complessivo (opz.) {renderInfoBtn('monteOre')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={form.monteOreTotale ?? ''}
                        onChange={(e) =>
                          aggiornaCampo(
                            'monteOreTotale',
                            e.target.value ? Number(e.target.value) : undefined
                          )
                        }
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                      />
                      {renderInfoBox('monteOre')}
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Tutor Soggetto Promotore {renderInfoBtn('tutorPromotore')}
                      </label>
                      <input
                        type="text"
                        value={form.tutorPromotoreNome || ''}
                        onChange={(e) => aggiornaCampo('tutorPromotoreNome', e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                      />
                      {renderInfoBox('tutorPromotore')}
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Contatti Tutor Promotore
                      </label>
                      <input
                        type="text"
                        value={form.tutorPromotoreContatti || ''}
                        onChange={(e) => aggiornaCampo('tutorPromotoreContatti', e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Area di attività {renderInfoBtn('areaObiettivi')}
                    </label>
                    <input
                      type="text"
                      value={form.areaAttivita || ''}
                      onChange={(e) => aggiornaCampo('areaAttivita', e.target.value)}
                      placeholder="es. Didattica linguistica, mediazione culturale, segreteria associativa"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                    />
                    {renderInfoBox('areaObiettivi')}
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Obiettivi formativi e competenze attese
                    </label>
                    <textarea
                      rows={4}
                      value={form.obiettiviFormativi || ''}
                      onChange={(e) => aggiornaCampo('obiettiviFormativi', e.target.value)}
                      className="w-full p-2.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Attività previste (affiancate dal tutor ospitante)
                    </label>
                    <textarea
                      rows={4}
                      value={form.attivitaPreviste || ''}
                      onChange={(e) => aggiornaCampo('attivitaPreviste', e.target.value)}
                      className="w-full p-2.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Footer modale */}
            <div className="px-5 py-3 border-t border-[#DDE3ED] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-[#526075]">
                {valutazioneForm.bloccante
                  ? 'Risolvi gli errori bloccanti o salva come Bozza per completare in seguito.'
                  : 'Controlli bloccanti superati.'}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditorAperto(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  disabled={salvataggio}
                  onClick={salvaTirocinio}
                  className="px-4 py-2 rounded-lg bg-[#1E3A6D] hover:bg-[#294982] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {salvataggio ? 'Salvataggio...' : editingId ? 'Salva modifiche' : 'Crea tirocinio'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
