import {
  type AnagraficaEnte,
  type CaricaAssociativa,
  type FasciaDurataTirocinio,
  type FatturaTesoriere,
  type MovimentoPrimaNota,
  type RapportoIstituzionale,
  type RuoloCarica,
  type Socio,
  type TipoTirocinio,
  type Tirocinio,
} from '../types';
import { formatEuro, oggiLocaleIso, round2 } from './date';

/**
 * Riferimenti normativi cristallizzati (Richiesta #71):
 * - Extracurriculari Regione Puglia: L.R. 10 novembre 2023, n. 26 (abroga L.R. 23/2013 e R.R. 3/2014)
 *   allineata all'Accordo Conferenza Stato-Regioni 25 maggio 2017.
 * - Curriculari: D.M. 25 marzo 1998, n. 142 (attuazione L. 196/1997).
 * - ETS / APS: D.Lgs. 117/2017 (CTS) Artt. 17, 35, 36 + Note MLPS 27/02/2020 e n. 18244 del 30/11/2021.
 */
export const LIMITI_PUGLIA_LR26_2023 = {
  indennitaMinimaPrimi6MesiEur: 600,
  indennitaMinimaOltre6MesiEur: 700,
  indennitaMinimaRidottaEur: 300,
  sogliaOrarioRidottoPct: 70, // Sotto 70% CCNL indennità riducibile in proporzione ma min 300 €
  sogliaFrequenzaMensilePct: 70, // Frequenza minima mensile per maturazione indennità
  oreCcnlDefault: 40,
  durataMinOrdinariaMesi: 2,
  durataMinStagionaleMesi: 1,
  durataMaxOrdinariaMesi: 6,
  durataMaxSvantaggiatiMesi: 12,
  durataMaxDisabilitaMesi: 24,
  maxTirocinantiPerTutor: 3,
} as const;

export const LIMITI_CTS_TIROCINI = {
  quotaMaxSuVolontariPct: 50, // Art. 36 CTS: max 50% del numero dei volontari
  quotaMaxSuAssociatiPct: 5, // Art. 36 CTS: oppure max 5% del numero degli associati
} as const;

export const RUOLI_TUTOR_QUALIFICABILI: RuoloCarica[] = [
  'Presidente',
  'Vice-Presidente',
  'Segretario',
  'Tesoriere',
  'Consigliere Direttivo',
];

export const ETICHETTE_TIPO_TIROCINIO: Record<TipoTirocinio, string> = {
  curriculare: 'Curriculare (D.M. 142/1998)',
  extracurriculare: 'Extracurriculare (L.R. Puglia 26/2023)',
};

export const ETICHETTE_STATO_TIROCINIO: Record<Tirocinio['stato'], string> = {
  bozza: 'Bozza',
  in_attivazione: 'In attivazione',
  attivo: 'Attivo',
  sospeso: 'Sospeso',
  concluso: 'Concluso',
  interrotto: 'Interrotto',
};

export const ETICHETTE_FASCIA_DURATA: Record<FasciaDurataTirocinio, string> = {
  ordinario: 'Ordinario (2–6 mesi)',
  stagionale: 'Stagionale (1–6 mesi)',
  svantaggiato: 'Soggetti svantaggiati (fino 12 mesi)',
  disabilita: 'Disabilità (fino 24 mesi)',
};

export const ETICHETTE_TIPO_PROMOTORE: Record<Tirocinio['promotore']['tipologia'], string> = {
  universita: 'Università / Alta Formazione',
  scuola_its: 'Scuola Secondaria / ITS Academy',
  ente_accreditato: 'Ente Formativo Accreditato',
  cpi_arlpal: 'CPI / ARPAL Puglia',
  altro: 'Altro Soggetto Promotore',
};

export interface CandidatoTutor {
  caricaId: string;
  socioId: string;
  nomeCognome: string;
  ruoloCarica: string;
  email?: string;
  telefono?: string;
  tirociniAttiviSeguiti: number;
  disponibile: boolean;
}

export interface AvvisoConformitaTirocinio {
  codice: string;
  norma: string;
  messaggio: string;
  bloccante: boolean;
}

export interface MetricheTirocini {
  dipendentiMediAnno: number;
  quotaMaxPuglia: number;
  extracurriculariAttivi: number;
  curriculariAttivi: number;
  totaliAttivi: number;
  volontariAttivi: number;
  sociAttivi: number;
  limiteArt36Volontari: number;
  limiteArt36Soci: number;
  limiteArt36Applicabile: number;
  baseCalcoloArt36: 'volontari_50pct' | 'associati_5pct' | 'zero_entrambi';
  prevalenzaArt35Ok: boolean;
  zeroVolontari: boolean;
  caricoTutorCorrente: number;
  mesiDurata: number;
  indennitaMinimaRichiesta: number;
}

export interface EsitoValutazioneTirocinio {
  semaforo: 'conforme' | 'attenzione' | 'bloccato';
  bloccante: boolean;
  richiedeConfermaCurriculareZeroVolontari: boolean;
  errori: AvvisoConformitaTirocinio[];
  avvisi: AvvisoConformitaTirocinio[];
  metriche: MetricheTirocini;
}

export function normalizeCf(cf?: string): string {
  return (cf || '').trim().toUpperCase().replace(/\s+/g, '');
}

export function isSocioAttivo(socio: Socio): boolean {
  return socio.stato !== 'cessato';
}

export function isVolontarioAttivo(socio: Socio): boolean {
  if (socio.stato !== 'attivo') return false;
  if (!socio.isVolontario) return false;
  if (socio.dataCessazioneVolontario && socio.dataCessazioneVolontario.trim()) return false;
  return true;
}

/**
 * Limiti numerici L.R. Puglia n. 26/2023 per unità operativa (dipendenti TI/TD esclusi apprendisti):
 * - 0–5 dipendenti: max 1 tirocinante contemporaneo
 * - 6–20 dipendenti: max 2 tirocinanti contemporanei
 * - > 20 dipendenti: max 10% arrotondato per eccesso
 */
export function calcolaQuotaTirocinantiPuglia(dipendentiMediAnno: number): number {
  const dip = Math.max(0, Math.floor(Number.isFinite(dipendentiMediAnno) ? dipendentiMediAnno : 0));
  if (dip <= 5) return 1;
  if (dip <= 20) return 2;
  return Math.ceil(dip * 0.1);
}

/**
 * Calcola durata approssimativa in mesi solari inclusivi tra due date ISO YYYY-MM-DD.
 */
export function calcolaMesiDurata(dataInizio?: string, dataFine?: string): number {
  if (!dataInizio || !dataFine) return 0;
  const p1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataInizio.trim());
  const p2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataFine.trim());
  if (!p1 || !p2) return 0;
  const d1 = new Date(Date.UTC(Number(p1[1]), Number(p1[2]) - 1, Number(p1[3])));
  const d2 = new Date(Date.UTC(Number(p2[1]), Number(p2[2]) - 1, Number(p2[3])));
  if (d2.getTime() < d1.getTime()) return -1;
  const diffGiorni = Math.floor((d2.getTime() - d1.getTime()) / 86_400_000) + 1;
  return round2(diffGiorni / 30.4375);
}

/**
 * Calcola indennità minima lorda mensile prevista da L.R. Puglia 26/2023:
 * - 600 €/mese primi 6 mesi; 700 €/mese oltre 6 mesi (se esteso validamente).
 * - Se ore settimanali < 70% orario CCNL: proporzionale ma mai inferiore a 300 €/mese.
 */
export function calcolaIndennitaMinimaPuglia(params: {
  oreSettimanali: number;
  oreCcnlSettimanali?: number;
  mesiDurata: number;
}): { minimaEur: number; basePienaEur: number; ridottaPerPartTime: boolean; percentualeOrario: number } {
  const oreCcnl =
    params.oreCcnlSettimanali && params.oreCcnlSettimanali > 0
      ? params.oreCcnlSettimanali
      : LIMITI_PUGLIA_LR26_2023.oreCcnlDefault;
  const oreSett = Math.max(0, Number.isFinite(params.oreSettimanali) ? params.oreSettimanali : 0);
  const basePienaEur =
    params.mesiDurata > LIMITI_PUGLIA_LR26_2023.durataMaxOrdinariaMesi
      ? LIMITI_PUGLIA_LR26_2023.indennitaMinimaOltre6MesiEur
      : LIMITI_PUGLIA_LR26_2023.indennitaMinimaPrimi6MesiEur;
  const percentualeOrario = oreCcnl > 0 ? round2((oreSett / oreCcnl) * 100) : 100;

  if (percentualeOrario < LIMITI_PUGLIA_LR26_2023.sogliaOrarioRidottoPct && oreSett > 0) {
    const proporzionale = round2(basePienaEur * (oreSett / oreCcnl));
    return {
      minimaEur: Math.max(LIMITI_PUGLIA_LR26_2023.indennitaMinimaRidottaEur, proporzionale),
      basePienaEur,
      ridottaPerPartTime: true,
      percentualeOrario,
    };
  }

  return {
    minimaEur: basePienaEur,
    basePienaEur,
    ridottaPerPartTime: false,
    percentualeOrario,
  };
}

/**
 * Restituisce candidati tutor ospitanti qualificabili tra Presidente e membri attivi del Consiglio Direttivo.
 */
export function ottieniCandidatiTutor(
  cariche: CaricaAssociativa[],
  soci: Socio[],
  tirocini: Tirocinio[] = [],
  excludeTirocinioId?: string
): CandidatoTutor[] {
  const oggi = oggiLocaleIso();
  const sociMap = new Map(soci.map((s) => [s.id, s]));
  const result: CandidatoTutor[] = [];

  for (const c of cariche) {
    if (!c.attiva) continue;
    if (c.dataScadenza && c.dataScadenza < oggi) continue;
    if (!RUOLI_TUTOR_QUALIFICABILI.includes(c.ruolo)) continue;
    const socio = sociMap.get(c.socioId);
    if (!socio || socio.stato === 'cessato') continue;

    const nomeCognome = `${socio.cognome} ${socio.nome}`.trim();
    const seguiti = tirocini.filter(
      (t) =>
        t.id !== excludeTirocinioId &&
        (t.stato === 'attivo' || t.stato === 'in_attivazione' || t.stato === 'sospeso') &&
        ((t.tutorOspitante.caricaId && t.tutorOspitante.caricaId === c.id) ||
          (t.tutorOspitante.socioId && t.tutorOspitante.socioId === socio.id))
    ).length;

    result.push({
      caricaId: c.id,
      socioId: socio.id,
      nomeCognome,
      ruoloCarica: c.ruolo,
      email: socio.email || undefined,
      telefono: socio.telefono || undefined,
      tirociniAttiviSeguiti: seguiti,
      disponibile: seguiti < LIMITI_PUGLIA_LR26_2023.maxTirocinantiPerTutor,
    });
  }

  return result.sort((a, b) => {
    const idxA = RUOLI_TUTOR_QUALIFICABILI.indexOf(a.ruoloCarica as RuoloCarica);
    const idxB = RUOLI_TUTOR_QUALIFICABILI.indexOf(b.ruoloCarica as RuoloCarica);
    if (idxA !== idxB) return idxA - idxB;
    return a.nomeCognome.localeCompare(b.nomeCognome);
  });
}

function isTirocinioOccupanteQuota(t: Pick<Tirocinio, 'stato'>): boolean {
  return t.stato === 'attivo' || t.stato === 'in_attivazione' || t.stato === 'sospeso';
}

/**
 * Motore normativo deterministico per verifica ammissibilità di un singolo tirocinio
 * rispetto a L.R. Puglia 26/2023, D.M. 142/1998 e D.Lgs. 117/2017 (Artt. 17, 35, 36).
 *
 * Policy A su zero volontari (volontariAttivi === 0):
 * - Extracurriculare indennizzato: BLOCCO DURO sullo stato 'attivo'/'in_attivazione'.
 * - Curriculare gratuito: ALERT ROSSO motivato + richiesta conferma esplicita del responsabile.
 */
export function valutaAmmissibilitaTirocinio(params: {
  tirocinio: Tirocinio;
  tuttiTirocini: Tirocinio[];
  soci: Socio[];
  cariche: CaricaAssociativa[];
  rapporti?: RapportoIstituzionale[];
  anagraficaEnte?: AnagraficaEnte | null;
  oggiIso?: string;
}): EsitoValutazioneTirocinio {
  const { tirocinio, tuttiTirocini, soci, cariche, rapporti, anagraficaEnte } = params;
  const oggi = params.oggiIso || oggiLocaleIso();
  const errori: AvvisoConformitaTirocinio[] = [];
  const avvisi: AvvisoConformitaTirocinio[] = [];

  const dipendentiMediAnno = Math.max(0, Math.floor(anagraficaEnte?.dipendentiMediAnno ?? 0));
  const quotaMaxPuglia = calcolaQuotaTirocinantiPuglia(dipendentiMediAnno);

  const altriOccupanti = tuttiTirocini.filter(
    (t) => t.id !== tirocinio.id && isTirocinioOccupanteQuota(t)
  );
  const contaQuesto = isTirocinioOccupanteQuota(tirocinio);
  const extracurriculariAttivi =
    altriOccupanti.filter((t) => t.tipo === 'extracurriculare').length +
    (contaQuesto && tirocinio.tipo === 'extracurriculare' ? 1 : 0);
  const curriculariAttivi =
    altriOccupanti.filter((t) => t.tipo === 'curriculare').length +
    (contaQuesto && tirocinio.tipo === 'curriculare' ? 1 : 0);
  const totaliAttivi = extracurriculariAttivi + curriculariAttivi;

  const volontariAttivi = soci.filter(isVolontarioAttivo).length;
  const sociAttivi = soci.filter(isSocioAttivo).length;
  const zeroVolontari = volontariAttivi === 0;

  const limiteArt36Volontari = Math.floor(
    (volontariAttivi * LIMITI_CTS_TIROCINI.quotaMaxSuVolontariPct) / 100
  );
  const limiteArt36Soci = Math.floor(
    (sociAttivi * LIMITI_CTS_TIROCINI.quotaMaxSuAssociatiPct) / 100
  );
  const limiteArt36Applicabile = Math.max(limiteArt36Volontari, limiteArt36Soci);
  const baseCalcoloArt36: MetricheTirocini['baseCalcoloArt36'] =
    limiteArt36Applicabile === 0
      ? 'zero_entrambi'
      : limiteArt36Volontari >= limiteArt36Soci
        ? 'volontari_50pct'
        : 'associati_5pct';

  const prevalenzaArt35Ok = volontariAttivi > 0 && volontariAttivi >= extracurriculariAttivi;

  const mesiDurata = calcolaMesiDurata(tirocinio.dataInizio, tirocinio.dataFine);
  const indCalc = calcolaIndennitaMinimaPuglia({
    oreSettimanali: tirocinio.oreSettimanali,
    oreCcnlSettimanali: tirocinio.oreCcnlSettimanali,
    mesiDurata: Math.max(0, mesiDurata),
  });

  const caricoTutorCorrente =
    altriOccupanti.filter(
      (t) =>
        (tirocinio.tutorOspitante.caricaId &&
          t.tutorOspitante.caricaId === tirocinio.tutorOspitante.caricaId) ||
        (tirocinio.tutorOspitante.socioId &&
          t.tutorOspitante.socioId === tirocinio.tutorOspitante.socioId)
    ).length + (contaQuesto ? 1 : 0);

  const isAttivazioneOAttivo =
    tirocinio.stato === 'attivo' || tirocinio.stato === 'in_attivazione';
  const isExtracurriculare = tirocinio.tipo === 'extracurriculare';
  const hasIndennita = (tirocinio.indennitaMensileEur || 0) > 0;

  let richiedeConfermaCurriculareZeroVolontari = false;

  // 1. Incompatibilità Art. 17 CTS (Volontario attivo NON può essere tirocinante indennizzato nella stessa APS)
  const cfNorm = normalizeCf(tirocinio.codiceFiscaleTirocinante);
  const socioVolontarioMatch = soci.find(
    (s) =>
      isVolontarioAttivo(s) &&
      ((tirocinio.socioIdCollegato && s.id === tirocinio.socioIdCollegato) ||
        (cfNorm && normalizeCf(s.codiceFiscale) === cfNorm))
  );
  if (socioVolontarioMatch && (isExtracurriculare || hasIndennita)) {
    errori.push({
      codice: 'ART17_INCOMPATIBILITA_VOLONTARIO',
      norma: 'Art. 17 CTS · Nota MLPS 27/02/2020',
      messaggio: `${socioVolontarioMatch.cognome} ${socioVolontarioMatch.nome} risulta volontario attivo nel Registro Volontari: vietata la contemporanea attivazione di tirocinio extracurriculare o indennizzato nella stessa APS.`,
      bloccante: true,
    });
  } else if (socioVolontarioMatch && !isExtracurriculare) {
    avvisi.push({
      codice: 'ART17_VOLONTARIO_CURRICULARE',
      norma: 'Art. 17 CTS',
      messaggio: `${socioVolontarioMatch.cognome} ${socioVolontarioMatch.nome} è iscritto al Registro Volontari: verificare che il tirocinio curriculare sia completamente gratuito e distinto dai turni di volontariato.`,
      bloccante: false,
    });
  }

  // 2. Caso critico: assenza volontari (volontariAttivi === 0) — Art. 35 c.1 e Art. 36 CTS
  if (zeroVolontari) {
    if (isExtracurriculare || hasIndennita) {
      errori.push({
        codice: 'ART35_ZERO_VOLONTARI_EXTRACURRICULARE',
        norma: 'Art. 35 c.1 e Art. 36 D.Lgs. 117/2017',
        messaggio:
          `Assenza di volontari attivi (0 nel Registro Volontari): decade la prevalenza del volontariato e il tetto 50% dei volontari è 0. Resta solo il parametro 5% dei soci (${limiteArt36Soci} unità su ${sociAttivi} soci attivi). Un tirocinante non sostituisce un volontario (rischio diffida/cancellazione RUNTS).`,
        bloccante: isAttivazioneOAttivo,
      });
    } else {
      richiedeConfermaCurriculareZeroVolontari = true;
      avvisi.push({
        codice: 'ART35_ZERO_VOLONTARI_CURRICULARE',
        norma: 'Art. 35 c.1 D.Lgs. 117/2017',
        messaggio:
          'Assenza di volontari attivi (0 nel Registro Volontari): il tirocinio curriculare gratuito ha minor rischio economico ma NON può sostituire attività associativa continuativa né sanare il requisito di prevalenza del volontariato per restare APS nel RUNTS. Richiesta conferma esplicita del responsabile.',
        bloccante: false,
      });
    }
  } else if (isExtracurriculare || hasIndennita) {
    // Verifica prudenziale Art. 36 CTS (50% volontari o 5% soci "per teste" — Nota MLPS 18244/2021)
    const lavoratoriPlusTirocinanti = dipendentiMediAnno + extracurriculariAttivi;
    if (lavoratoriPlusTirocinanti > limiteArt36Applicabile) {
      avvisi.push({
        codice: 'ART36_SOGLIA_SUPERATA',
        norma: 'Art. 36 CTS · Nota MLPS 18244/2021',
        messaggio: `Attenzione prudenziale: dipendenti (${dipendentiMediAnno}) + tirocini extracurriculari attivi (${extracurriculariAttivi}) = ${lavoratoriPlusTirocinanti}, superiore al limite Art. 36 (${limiteArt36Applicabile}, pari al ${baseCalcoloArt36 === 'volontari_50pct' ? '50% dei volontari' : '5% dei soci'}). Verificare col consulente del lavoro / commercialista.`,
        bloccante: false,
      });
    }
    if (!prevalenzaArt35Ok) {
      avvisi.push({
        codice: 'ART35_PREVALENZA_A_RISCHIO',
        norma: 'Art. 35 c.1 CTS',
        messaggio: `Volontari attivi (${volontariAttivi}) inferiori o non prevalenti rispetto ai tirocini extracurriculari attivi (${extracurriculariAttivi}).`,
        bloccante: false,
      });
    }
  }

  // 3. Limiti numerici Regione Puglia L.R. 26/2023 (extracurriculari)
  if (isExtracurriculare && extracurriculariAttivi > quotaMaxPuglia) {
    errori.push({
      codice: 'LR26_QUOTA_NUMERICA_SUPERATA',
      norma: 'L.R. Puglia 26/2023',
      messaggio: `Quota massima contemporanea superata: con ${dipendentiMediAnno} dipendenti il limite è ${quotaMaxPuglia} tirocinante/i extracurriculare/i (attivi/previsti: ${extracurriculariAttivi}).`,
      bloccante: isAttivazioneOAttivo,
    });
  }

  // 4. Durata e date
  if (mesiDurata < 0) {
    errori.push({
      codice: 'DATE_INVERTITE',
      norma: 'Validità documentale',
      messaggio: 'La data di fine tirocinio è precedente alla data di inizio.',
      bloccante: true,
    });
  } else if (isExtracurriculare && mesiDurata > 0) {
    const minMesi =
      tirocinio.fasciaDurata === 'stagionale'
        ? LIMITI_PUGLIA_LR26_2023.durataMinStagionaleMesi
        : LIMITI_PUGLIA_LR26_2023.durataMinOrdinariaMesi;
    const maxMesi =
      tirocinio.fasciaDurata === 'disabilita'
        ? LIMITI_PUGLIA_LR26_2023.durataMaxDisabilitaMesi
        : tirocinio.fasciaDurata === 'svantaggiato'
          ? LIMITI_PUGLIA_LR26_2023.durataMaxSvantaggiatiMesi
          : LIMITI_PUGLIA_LR26_2023.durataMaxOrdinariaMesi;
    if (mesiDurata < minMesi - 0.1) {
      errori.push({
        codice: 'LR26_DURATA_SOTTO_MINIMO',
        norma: 'L.R. Puglia 26/2023',
        messaggio: `Durata stimata ${mesiDurata} mesi inferiore al minimo di ${minMesi} mesi per fascia "${ETICHETTE_FASCIA_DURATA[tirocinio.fasciaDurata]}".`,
        bloccante: isAttivazioneOAttivo,
      });
    }
    if (mesiDurata > maxMesi + 0.1) {
      errori.push({
        codice: 'LR26_DURATA_OLTRE_MASSIMO',
        norma: 'L.R. Puglia 26/2023',
        messaggio: `Durata stimata ${mesiDurata} mesi superiore al massimo di ${maxMesi} mesi (proroghe/rinnovi inclusi) per fascia "${ETICHETTE_FASCIA_DURATA[tirocinio.fasciaDurata]}".`,
        bloccante: isAttivazioneOAttivo,
      });
    }
  }

  // 5. Indennità minima mensile Regione Puglia (solo extracurriculare)
  if (isExtracurriculare) {
    if ((tirocinio.indennitaMensileEur || 0) < indCalc.minimaEur) {
      errori.push({
        codice: 'LR26_INDENNITA_SOTTO_MINIMO',
        norma: 'L.R. Puglia 26/2023',
        messaggio: `Indennità inserita (${formatEuro(tirocinio.indennitaMensileEur)}) inferiore al minimo lordo mensile previsto (${formatEuro(indCalc.minimaEur)}${indCalc.ridottaPerPartTime ? `, ridotta per orario ${indCalc.percentualeOrario}% CCNL con soglia minima 300 €` : ''}). Subordinata a frequenza ≥ 70%.`,
        bloccante: isAttivazioneOAttivo,
      });
    }
    if (indCalc.ridottaPerPartTime) {
      avvisi.push({
        codice: 'LR26_INDENNITA_RIDOTTA_PARTTIME',
        norma: 'L.R. Puglia 26/2023',
        messaggio: `Orario pari al ${indCalc.percentualeOrario}% del CCNL (<70%): ammessa indennità proporzionale purché ≥ 300,00 €/mese lordi.`,
        bloccante: false,
      });
    }
  }

  // 6. Qualifica tutor ospitante e limite max 3 tirocinanti/tutor
  const tutor = tirocinio.tutorOspitante;
  const haCaricaAttivaValida =
    !tutor.caricaId ||
    cariche.some(
      (c) =>
        c.id === tutor.caricaId &&
        c.attiva &&
        (!c.dataScadenza || c.dataScadenza >= oggi) &&
        RUOLI_TUTOR_QUALIFICABILI.includes(c.ruolo)
    );
  if (!tutor.nomeCognome.trim()) {
    errori.push({
      codice: 'TUTOR_MANCANTE',
      norma: 'L.R. Puglia 26/2023 · D.M. 142/1998',
      messaggio: 'Tutor ospitante non abbinato (selezionare Presidente o membro attivo del Consiglio Direttivo).',
      bloccante: isAttivazioneOAttivo,
    });
  } else if (!haCaricaAttivaValida) {
    avvisi.push({
      codice: 'TUTOR_CARICA_SCADUTA',
      norma: 'Governance APS',
      messaggio: 'La carica associativa collegata al tutor risulta cessata o scaduta: verificare nomina aggiornata.',
      bloccante: false,
    });
  }
  if (!tutor.competenze.trim()) {
    errori.push({
      codice: 'TUTOR_COMPETENZE_MANCANTI',
      norma: 'L.R. Puglia 26/2023 · D.M. 142/1998',
      messaggio: 'Specificare competenze ed esperienze del tutor ospitante coerenti con il PFO/PFI.',
      bloccante: isAttivazioneOAttivo,
    });
  }
  if (tutor.nomeCognome.trim() && caricoTutorCorrente > LIMITI_PUGLIA_LR26_2023.maxTirocinantiPerTutor) {
    errori.push({
      codice: 'TUTOR_LIMITE_SUPERATO',
      norma: 'Standard attuativo tutoraggio',
      messaggio: `Il tutor ${tutor.nomeCognome} segue ${caricoTutorCorrente} tirocinanti contemporanei (limite massimo standard: ${LIMITI_PUGLIA_LR26_2023.maxTirocinantiPerTutor}).`,
      bloccante: isAttivazioneOAttivo,
    });
  }

  // 7. Obblighi assicurativi, sicurezza D.Lgs. 81/2008 e UNILAV
  const mancaInail = !tirocinio.polizza.inailPosizione?.trim();
  const mancaRct = !tirocinio.polizza.rctNumeroPolizza?.trim();
  if (mancaInail || mancaRct) {
    const msg = `Estremi assicurativi incompleti: ${[mancaInail ? 'INAIL' : '', mancaRct ? 'RCT' : ''].filter(Boolean).join(' e ')}.`;
    if (isAttivazioneOAttivo) {
      errori.push({
        codice: 'POLIZZE_INAIL_RCT_MANCANTI',
        norma: 'D.M. 142/1998 · L.R. Puglia 26/2023',
        messaggio: msg,
        bloccante: true,
      });
    } else {
      avvisi.push({
        codice: 'POLIZZE_INAIL_RCT_MANCANTI',
        norma: 'D.M. 142/1998 · L.R. Puglia 26/2023',
        messaggio: `${msg} Completare prima dell'avvio.`,
        bloccante: false,
      });
    }
  }
  if (tirocinio.polizza.rctScadenza && tirocinio.polizza.rctScadenza < oggi && isAttivazioneOAttivo) {
    errori.push({
      codice: 'POLIZZA_RCT_SCADUTA',
      norma: 'Copertura RCT obbligatoria',
      messaggio: `Polizza RCT scaduta il ${tirocinio.polizza.rctScadenza}.`,
      bloccante: true,
    });
  }
  if (!tirocinio.sicurezza81FormazioneOk) {
    const item: AvvisoConformitaTirocinio = {
      codice: 'DLGS81_SICUREZZA',
      norma: 'D.Lgs. 81/2008',
      messaggio: 'Confermare adempimenti sicurezza D.Lgs. 81/2008 (tirocinante equiparato a lavoratore).',
      bloccante: isAttivazioneOAttivo,
    };
    if (isAttivazioneOAttivo) errori.push(item);
    else avvisi.push(item);
  }
  if (isExtracurriculare && !tirocinio.divietoSostituzioneConfermato) {
    const item: AvvisoConformitaTirocinio = {
      codice: 'DIVIETO_SOSTITUZIONE',
      norma: 'Accordo Stato-Regioni 25/05/2017 · L.R. 26/2023',
      messaggio: 'Confermare che il tirocinio non sostituisce personale in ferie, malattia o picchi stagionali.',
      bloccante: isAttivazioneOAttivo,
    };
    if (isAttivazioneOAttivo) errori.push(item);
    else avvisi.push(item);
  }
  if (isExtracurriculare && !tirocinio.unilavInviato) {
    const item: AvvisoConformitaTirocinio = {
      codice: 'UNILAV_MANCANTE',
      norma: 'L.R. Puglia 26/2023 · Comunicazione obbligatoria',
      messaggio: 'Comunicazione preventiva telematica UNILAV non ancora registrata come inviata.',
      bloccante: tirocinio.stato === 'attivo',
    };
    if (tirocinio.stato === 'attivo') errori.push(item);
    else avvisi.push(item);
  }

  // 8. Policy A su curriculare gratuito con zero volontari
  if (
    richiedeConfermaCurriculareZeroVolontari &&
    isAttivazioneOAttivo &&
    !tirocinio.confermaCurriculareZeroVolontari
  ) {
    errori.push({
      codice: 'CONFERMA_RESPONSABILE_ZERO_VOLONTARI',
      norma: 'Art. 35 c.1 CTS · Policy interna',
      messaggio:
        'Spuntare la conferma motivata del responsabile per attivare un tirocinio curriculare gratuito in assenza di volontari attivi.',
      bloccante: true,
    });
  }

  // 9. Soggetto promotore e convenzione
  if (!tirocinio.promotore.denominazione.trim()) {
    avvisi.push({
      codice: 'PROMOTORE_MANCANTE',
      norma: 'D.M. 142/1998 · L.R. Puglia 26/2023',
      messaggio: 'Indicare la denominazione del Soggetto Promotore.',
      bloccante: false,
    });
  }
  if (tirocinio.minorenne && !tirocinio.tutoreLegaleMinore?.trim()) {
    errori.push({
      codice: 'MINORE_TUTORE_MANCANTE',
      norma: 'D.M. 142/1998 · PFO tripartito',
      messaggio: 'Tirocinante minorenne: indicare nome/cognome del genitore o tutore legale firmatario.',
      bloccante: isAttivazioneOAttivo,
    });
  }

  // 10. Coerenza collegamento a Rapporti & Contratti (opzionale)
  const rapIdTrim = (tirocinio.rapportoId || '').trim();
  if (rapIdTrim && rapporti) {
    const rap = rapporti.find((r) => r.id === rapIdTrim);
    if (!rap) {
      avvisi.push({
        codice: 'RAPPORTO_ORFANO',
        norma: 'Integrità archivio',
        messaggio:
          'Il Rapporto / Contratto collegato non esiste più (eliminato o ID obsoleto): scollegarlo o ricollegare un fascicolo valido.',
        bloccante: false,
      });
    } else {
      if (rap.stato === 'chiuso') {
        avvisi.push({
          codice: 'RAPPORTO_CHIUSO',
          norma: 'Coerenza documentale',
          messaggio: `Il Rapporto collegato ("${rap.denominazioneControparte} — ${rap.oggetto}") risulta CHIUSO / CESSATO.`,
          bloccante: false,
        });
      } else if (rap.stato === 'sospeso') {
        avvisi.push({
          codice: 'RAPPORTO_SOSPESO',
          norma: 'Coerenza documentale',
          messaggio: `Il Rapporto collegato ("${rap.denominazioneControparte} — ${rap.oggetto}") risulta SOSPESO.`,
          bloccante: false,
        });
      }
      if (rap.dataScadenza && rap.dataScadenza < oggi && rap.stato !== 'chiuso') {
        avvisi.push({
          codice: 'RAPPORTO_SCADUTO',
          norma: 'Validità convenzione / polizza',
          messaggio: `Il Rapporto collegato ("${rap.denominazioneControparte}") è scaduto il ${rap.dataScadenza}.`,
          bloccante: false,
        });
      }
      if (
        rap.dataScadenza &&
        tirocinio.convenzione?.dataScadenza &&
        tirocinio.convenzione.dataScadenza > rap.dataScadenza
      ) {
        avvisi.push({
          codice: 'RAPPORTO_SCADENZA_CONVENZIONE',
          norma: 'Validità convenzione quadro',
          messaggio: `La scadenza della convenzione tirocinio (${tirocinio.convenzione.dataScadenza}) supera quella del Rapporto collegato (${rap.dataScadenza}).`,
          bloccante: false,
        });
      }
      if (
        rap.categoria === 'assicurazione' &&
        rap.dataScadenza &&
        tirocinio.polizza?.rctScadenza &&
        tirocinio.polizza.rctScadenza > rap.dataScadenza
      ) {
        avvisi.push({
          codice: 'RAPPORTO_SCADENZA_POLIZZA',
          norma: 'Copertura RCT obbligatoria',
          messaggio: `La scadenza RCT indicata nel tirocinio (${tirocinio.polizza.rctScadenza}) supera la scadenza della polizza in Rapporti & Contratti (${rap.dataScadenza}).`,
          bloccante: false,
        });
      }
    }
  }

  const bloccante = errori.some((e) => e.bloccante);
  const semaforo: EsitoValutazioneTirocinio['semaforo'] =
    bloccante || errori.length > 0
      ? 'bloccato'
      : avvisi.length > 0
        ? 'attenzione'
        : 'conforme';

  return {
    semaforo,
    bloccante,
    richiedeConfermaCurriculareZeroVolontari,
    errori,
    avvisi,
    metriche: {
      dipendentiMediAnno,
      quotaMaxPuglia,
      extracurriculariAttivi,
      curriculariAttivi,
      totaliAttivi,
      volontariAttivi,
      sociAttivi,
      limiteArt36Volontari,
      limiteArt36Soci,
      limiteArt36Applicabile,
      baseCalcoloArt36,
      prevalenzaArt35Ok,
      zeroVolontari,
      caricoTutorCorrente,
      mesiDurata: Math.max(0, mesiDurata),
      indennitaMinimaRichiesta: isExtracurriculare ? indCalc.minimaEur : 0,
    },
  };
}

export interface StatoGlobaleTirocini {
  attivi: number;
  extracurriculariAttivi: number;
  curriculariAttivi: number;
  unilavMancanti: number;
  inScadenza30gg: number;
  quotaMaxPuglia: number;
  dipendentiMediAnno: number;
  volontariAttivi: number;
  sociAttivi: number;
  limiteArt36Applicabile: number;
  zeroVolontariConTirocini: boolean;
  alertaQuotaSuperata: boolean;
}

export function calcolaStatoGlobaleTirocini(
  tirocini: Tirocinio[],
  soci: Socio[],
  anagraficaEnte?: AnagraficaEnte | null,
  oggiIso?: string
): StatoGlobaleTirocini {
  const oggi = oggiIso || oggiLocaleIso();
  const limit30 = new Date(`${oggi}T12:00:00Z`);
  limit30.setUTCDate(limit30.getUTCDate() + 30);
  const limite30Iso = limit30.toISOString().slice(0, 10);

  const occupanti = tirocini.filter(isTirocinioOccupanteQuota);
  const extracurriculariAttivi = occupanti.filter((t) => t.tipo === 'extracurriculare').length;
  const curriculariAttivi = occupanti.filter((t) => t.tipo === 'curriculare').length;
  const unilavMancanti = occupanti.filter(
    (t) => t.tipo === 'extracurriculare' && !t.unilavInviato
  ).length;
  const inScadenza30gg = occupanti.filter(
    (t) => t.dataFine && t.dataFine >= oggi && t.dataFine <= limite30Iso
  ).length;

  const dipendentiMediAnno = Math.max(0, Math.floor(anagraficaEnte?.dipendentiMediAnno ?? 0));
  const quotaMaxPuglia = calcolaQuotaTirocinantiPuglia(dipendentiMediAnno);
  const volontariAttivi = soci.filter(isVolontarioAttivo).length;
  const sociAttivi = soci.filter(isSocioAttivo).length;
  const limiteArt36Volontari = Math.floor(
    (volontariAttivi * LIMITI_CTS_TIROCINI.quotaMaxSuVolontariPct) / 100
  );
  const limiteArt36Soci = Math.floor(
    (sociAttivi * LIMITI_CTS_TIROCINI.quotaMaxSuAssociatiPct) / 100
  );

  return {
    attivi: occupanti.length,
    extracurriculariAttivi,
    curriculariAttivi,
    unilavMancanti,
    inScadenza30gg,
    quotaMaxPuglia,
    dipendentiMediAnno,
    volontariAttivi,
    sociAttivi,
    limiteArt36Applicabile: Math.max(limiteArt36Volontari, limiteArt36Soci),
    zeroVolontariConTirocini: volontariAttivi === 0 && occupanti.length > 0,
    alertaQuotaSuperata: extracurriculariAttivi > quotaMaxPuglia,
  };
}

export interface RendicontoEconomicoTirocinio {
  movimentiCollegati: MovimentoPrimaNota[];
  fattureCollegate: FatturaTesoriere[];
  mesiDurata: number;
  totalePrevistoIndennitaEur: number;
  totalePagatoUsciteEur: number;
  totaleEntrateCollegateEur: number;
  totaleFattureCollegateEur: number;
  residuoStimatoEur: number | null;
}

/**
 * Calcola in modo puro e deterministico il riepilogo economico di un tirocinio
 * aggregando movimenti Prima Nota e fatture/pro-forma collegati tramite tirocinioId.
 */
export function calcolaRendicontoEconomicoTirocinio(
  tirocinio: Pick<Tirocinio, 'id' | 'tipo' | 'dataInizio' | 'dataFine' | 'indennitaMensileEur'>,
  movimenti: MovimentoPrimaNota[] = [],
  fatture: FatturaTesoriere[] = []
): RendicontoEconomicoTirocinio {
  const movCollegati = movimenti
    .filter((m) => m.tirocinioId === tirocinio.id && m.tipo !== 'giroconto')
    .sort((a, b) => (b.data || '').localeCompare(a.data || ''));

  const fatCollegate = fatture
    .filter((f) => f.tirocinioId === tirocinio.id && f.statoPagamento !== 'annullata')
    .sort((a, b) => (b.dataEmissione || '').localeCompare(a.dataEmissione || ''));

  const mesiDurata = Math.max(0, calcolaMesiDurata(tirocinio.dataInizio, tirocinio.dataFine));
  const totalePrevistoIndennitaEur =
    tirocinio.tipo === 'extracurriculare' || (tirocinio.indennitaMensileEur || 0) > 0
      ? round2(Math.max(0, tirocinio.indennitaMensileEur || 0) * mesiDurata)
      : 0;

  const totalePagatoUsciteEur = round2(
    movCollegati.filter((m) => m.tipo === 'uscita').reduce((s, m) => s + (m.importo || 0), 0)
  );
  const totaleEntrateCollegateEur = round2(
    movCollegati.filter((m) => m.tipo === 'entrata').reduce((s, m) => s + (m.importo || 0), 0)
  );
  const totaleFattureCollegateEur = round2(
    fatCollegate
      .filter((f) => (f.tipoDocumento || 'fattura') === 'fattura')
      .reduce((s, f) => s + (f.totaleDocumento || 0), 0)
  );

  const residuoStimatoEur =
    totalePrevistoIndennitaEur > 0
      ? round2(totalePrevistoIndennitaEur - totalePagatoUsciteEur)
      : null;

  return {
    movimentiCollegati: movCollegati,
    fattureCollegate: fatCollegate,
    mesiDurata,
    totalePrevistoIndennitaEur,
    totalePagatoUsciteEur,
    totaleEntrateCollegateEur,
    totaleFattureCollegateEur,
    residuoStimatoEur,
  };
}
