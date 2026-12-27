import {
  type CategoriaRapportoIstituzionale,
  type FatturaTesoriere,
  type MovimentoPrimaNota,
  type RapportoIstituzionale,
  type Tirocinio,
} from '../types';
import { diffGiorniIso, oggiLocaleIso, round2 } from './date';

export const SOGLIA_TRASPARENZA_L124 = 10000;

export const ETICHETTE_CATEGORIA_RAPPORTO: Record<CategoriaRapportoIstituzionale, string> = {
  banca: 'Banche & Conti Correnti',
  assicurazione: 'Assicurazioni & Polizze (Art. 18)',
  ente_pubblico: 'Enti Pubblici, Bandi & Patrocini',
  altra_associazione: 'Altre Associazioni, Reti & Tessere',
  fornitore_servizio: 'Fornitori, Auto, Carburante & Noleggi',
};

export const SOTTO_TIPI_PER_CATEGORIA: Record<CategoriaRapportoIstituzionale, string[]> = {
  banca: [
    'Conto Corrente Ordinario APS',
    'Conto Corrente Progetto / Dedicato',
    'Conto Postale',
    'Servizio POS / Gateway Pagamenti',
  ],
  assicurazione: [
    'Polizza Volontari Obbligatoria (Art. 18 CTS)',
    'Polizza RCT Tirocinanti',
    'Polizza RC Eventi / Manifestazioni',
    'Polizza RC Sede / Tutela Legale',
    'Polizza RCA / Kasko Automezzo Associativo',
  ],
  ente_pubblico: [
    'Co-programmazione / Co-progettazione (Art. 55 CTS)',
    'Convenzione Rimborso Costi Effettivi (Art. 56 CTS)',
    'Convenzione Quadro Tirocini (D.M. 142/1998 / L.R. Puglia 26/2023)',
    'Bando / Contributo Pubblico (Art. 12 L. 241/90)',
    'Patrocinio / Lettera di Intenti Istituzionale',
    'Accordo di Rete con Scuola / ASL / Ente Locale',
  ],
  altra_associazione: [
    'Affiliazione Rete & Acquisto Tessere Associative',
    'Accordo / Protocollo di Intesa Inter-Associativo',
    'Convenzione Quadro Tirocini (D.M. 142/1998 / L.R. Puglia 26/2023)',
    'Realizzazione Progetto Comune (Capofila / Partner)',
    'Scambio Servizi / Co-organizzazione Evento',
  ],
  fornitore_servizio: [
    'Noleggio / Acquisto Autovettura',
    'Carta Carburante / Pedaggi',
    'Noleggio / Comodato Stampante Multifunzione',
    'Utenze Sede (Luce, Gas, Fibra, Telefonia)',
    'Software Gestionale / Cloud / PEC / Firma Digitale',
    'Consulenza Fiscale / Lavoro / Sicurezza',
  ],
};

export const VOCE_RUNTS_CONSIGLIATA_RAPPORTO: Record<
  CategoriaRapportoIstituzionale,
  { entrata: string; uscita: string; nota: string }
> = {
  banca: {
    entrata: 'D.1',
    uscita: 'D.1',
    nota: 'Commissioni e bolli bancari in Uscite D.1 (tenuta conto in E.2); interessi attivi in Entrate D.1.',
  },
  assicurazione: {
    entrata: 'A.10',
    uscita: 'A.2',
    nota: 'Premi polizze volontari/attività in Uscite A.2 (generali E.2); eventuali indennizzi incassati in Entrate A.10.',
  },
  ente_pubblico: {
    entrata: 'A.8',
    uscita: 'A.2',
    nota: 'Contributi/convenzioni da PA in Entrate A.8 (verificare soglia trasparenza L. 124/2017 ≥ 10.000 €/anno entro 30/06).',
  },
  altra_associazione: {
    entrata: 'A.6',
    uscita: 'A.5',
    nota: 'Acquisto tessere/affiliazioni rete in Uscite A.5/A.2; quote o contributi da enti partner in A.6 o A.7.',
  },
  fornitore_servizio: {
    entrata: 'A.7',
    uscita: 'A.3',
    nota: 'Noleggi auto/stampanti in Uscite A.3 (godimento beni di terzi); carburante/consumabili in A.1; utenze/consulenze in A.2/E.2.',
  },
};

export interface StatoRapportoCalcolato {
  rapporto: RapportoIstituzionale;
  movimentiCollegati: MovimentoPrimaNota[];
  fattureCollegate: FatturaTesoriere[];
  tirociniCollegati: Tirocinio[];
  totaleEntrate: number;
  totaleUscite: number;
  saldoNettoMovimenti: number;
  totaleFattureEmesse: number;
  totaleFattureRicevute: number;
  residuoBudget: number | null;
  percentualeBudgetUtilizzato: number | null;
  giorniAllaScadenza: number | null;
  scaduto: boolean;
  preavvisoDisdettaAttivo: boolean;
  rendicontoInScadenza: boolean;
  costoAnnuoFissoStimato: number;
}

export function stimaCostoAnnuoFisso(r: Pick<RapportoIstituzionale, 'periodicitaFissa' | 'costoFissoEur'>): number {
  const imp = Number(r.costoFissoEur) || 0;
  if (imp <= 0) return 0;
  switch (r.periodicitaFissa) {
    case 'mensile':
      return round2(imp * 12);
    case 'trimestrale':
      return round2(imp * 4);
    case 'semestrale':
      return round2(imp * 2);
    case 'annuale':
    case 'una_tantum':
      return round2(imp);
    default:
      return 0;
  }
}

export function calcolaStatoRapporti(
  rapporti: RapportoIstituzionale[],
  movimenti: MovimentoPrimaNota[],
  fatture: FatturaTesoriere[] = [],
  options?: { dataOggi?: string; tirocini?: Tirocinio[] }
): StatoRapportoCalcolato[] {
  const oggi = options?.dataOggi || oggiLocaleIso();
  const tirociniInput = options?.tirocini || [];

  return rapporti.map((rapporto) => {
    const movCollegati = movimenti
      .filter((m) => m.rapportoId === rapporto.id && m.tipo !== 'giroconto')
      .sort((a, b) => b.data.localeCompare(a.data));

    const fatCollegate = fatture
      .filter((f) => f.rapportoId === rapporto.id && f.statoPagamento !== 'annullata')
      .sort((a, b) => b.dataEmissione.localeCompare(a.dataEmissione));

    const tirociniCollegati = tirociniInput
      .filter((t) => Boolean(t.rapportoId) && t.rapportoId === rapporto.id)
      .sort((a, b) => (b.dataInizio || '').localeCompare(a.dataInizio || ''));

    const totaleEntrate = round2(
      movCollegati.filter((m) => m.tipo === 'entrata').reduce((s, m) => s + (m.importo || 0), 0)
    );
    const totaleUscite = round2(
      movCollegati.filter((m) => m.tipo === 'uscita').reduce((s, m) => s + (m.importo || 0), 0)
    );
    const totaleFattureEmesse = round2(
      fatCollegate
        .filter((f) => f.direzione === 'emessa_vs_terzi' && (f.tipoDocumento || 'fattura') === 'fattura')
        .reduce((s, f) => s + (f.totaleDocumento || 0), 0)
    );
    const totaleFattureRicevute = round2(
      fatCollegate
        .filter((f) => f.direzione === 'ricevuta_da_terzi' && (f.tipoDocumento || 'fattura') === 'fattura')
        .reduce((s, f) => s + (f.totaleDocumento || 0), 0)
    );

    const budget = Number(rapporto.budgetTotaleEur) || 0;
    const residuoBudget = budget > 0 ? round2(budget - totaleUscite) : null;
    const percentualeBudgetUtilizzato =
      budget > 0 ? Math.min(999, Math.round((totaleUscite / budget) * 100)) : null;

    const giorniAllaScadenza =
      rapporto.dataScadenza && rapporto.stato !== 'chiuso'
        ? diffGiorniIso(oggi, rapporto.dataScadenza)
        : null;

    const scaduto = giorniAllaScadenza !== null && giorniAllaScadenza < 0;
    const sogliaPreavviso = Number(rapporto.preavvisoDisdettaGiorni) || 30;
    const preavvisoDisdettaAttivo =
      giorniAllaScadenza !== null && giorniAllaScadenza >= 0 && giorniAllaScadenza <= sogliaPreavviso;

    const giorniRendiconto =
      rapporto.prossimaScadenzaRendiconto && rapporto.stato !== 'chiuso'
        ? diffGiorniIso(oggi, rapporto.prossimaScadenzaRendiconto)
        : null;
    const rendicontoInScadenza = giorniRendiconto !== null && giorniRendiconto <= 30;

    return {
      rapporto,
      movimentiCollegati: movCollegati,
      fattureCollegate: fatCollegate,
      tirociniCollegati,
      totaleEntrate,
      totaleUscite,
      saldoNettoMovimenti: round2(totaleEntrate - totaleUscite),
      totaleFattureEmesse,
      totaleFattureRicevute,
      residuoBudget,
      percentualeBudgetUtilizzato,
      giorniAllaScadenza,
      scaduto,
      preavvisoDisdettaAttivo,
      rendicontoInScadenza,
      costoAnnuoFissoStimato: stimaCostoAnnuoFisso(rapporto),
    };
  });
}

export interface RiepilogoLegge124 {
  anno: string;
  scadenzaPubblicazione: string;
  dettaglioEnti: {
    ente: string;
    cfPiva: string;
    cup: string;
    rapportoTitolo: string;
    incassatoAnno: number;
  }[];
  totaleIncassiPubbliciNonCollegatiA8: number;
  totaleComplessivoPubblico: number;
  obbligoPubblicazione: boolean;
}

export function calcolaTrasparenzaLegge124(
  rapporti: RapportoIstituzionale[],
  movimenti: MovimentoPrimaNota[],
  anno: string
): RiepilogoLegge124 {
  const mappaEntiPubblici = new Map<string, RapportoIstituzionale>();
  for (const r of rapporti) {
    if (r.categoria === 'ente_pubblico' && r.rilevanteLegge124 !== false) {
      mappaEntiPubblici.set(r.id, r);
    }
  }

  const perRapporto: Record<string, number> = {};
  let nonCollegatiA8 = 0;

  for (const m of movimenti) {
    if (m.tipo !== 'entrata' || !m.data?.startsWith(anno)) continue;
    // I corrispettivi da contratti/appalti sinallagmatici (A.9) non rientrano tra i contributi L. 124/2017
    if (m.categoriaRunts === 'A.9') continue;
    if (m.rapportoId && mappaEntiPubblici.has(m.rapportoId)) {
      perRapporto[m.rapportoId] = round2((perRapporto[m.rapportoId] || 0) + (m.importo || 0));
    } else if (!m.rapportoId && m.categoriaRunts === 'A.8') {
      nonCollegatiA8 += m.importo || 0;
    }
  }

  const dettaglioEnti = Array.from(mappaEntiPubblici.values())
    .map((r) => ({
      ente: r.denominazioneControparte,
      cfPiva: r.cfPivaControparte || '',
      cup: r.cupCodice || '',
      rapportoTitolo: r.oggetto,
      incassatoAnno: round2(perRapporto[r.id] || 0),
    }))
    .filter((d) => d.incassatoAnno > 0)
    .sort((a, b) => b.incassatoAnno - a.incassatoAnno);

  const totaleEntiCollegati = dettaglioEnti.reduce((acc, d) => acc + d.incassatoAnno, 0);
  const totaleNonCollegati = round2(nonCollegatiA8);
  const totaleComplessivoPubblico = round2(totaleEntiCollegati + totaleNonCollegati);

  return {
    anno,
    scadenzaPubblicazione: `${Number(anno) + 1}-06-30`,
    dettaglioEnti,
    totaleIncassiPubbliciNonCollegatiA8: totaleNonCollegati,
    totaleComplessivoPubblico,
    obbligoPubblicazione: totaleComplessivoPubblico >= SOGLIA_TRASPARENZA_L124,
  };
}
