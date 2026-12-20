import {
  type FatturaTesoriere,
  type MovimentoPrimaNota,
  type RiservaAccantonamento,
  type TipologiaRiserva,
  type StatoRiserva,
  type TipoDocumentoFattura,
} from '../types';

export const ETICHETTE_TIPOLOGIA_RISERVA: Record<TipologiaRiserva, string> = {
  '5_per_mille': '5 per mille (vincolo rendicontazione)',
  progetto_finanziato: 'Progetto / Bando Finanziato',
  riserva_statutaria: 'Riserva Statutaria / Patrimonio Vincolato',
  fondo_emergenza: 'Fondo Emergenza / Liquidità Prudenziale',
  altro: 'Altro Accantonamento Vincolato',
};

export interface DettaglioRiservaCalcolato {
  riserva: RiservaAccantonamento;
  spesoCollegato: number;
  svincolatoManuale: number;
  residuoVincolato: number;
  statoEffettivo: StatoRiserva;
}

export interface SaldiLiquiditaCalcolati {
  cassa: number;
  banca: number;
  totale: number;
  numeroGiroconti: number;
  volumeGiroconti: number;
  dettaglioRiserve: DettaglioRiservaCalcolato[];
  totaleVincolato: number;
  vincolatoCassa: number;
  vincolatoBanca: number;
  vincolatoMisto: number;
  disponibilitaLibera: number;
  tensioneCassa: boolean;
}

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

export function getCanaleDestinazioneGiroconto(m: MovimentoPrimaNota): 'cassa' | 'banca' {
  if (m.canaleDestinazione && m.canaleDestinazione !== m.canale) {
    return m.canaleDestinazione;
  }
  return m.canale === 'cassa' ? 'banca' : 'cassa';
}

export function calcolaStatoRiserve(
  movimenti: MovimentoPrimaNota[],
  accantonamenti: RiservaAccantonamento[],
  finoAData?: string
): DettaglioRiservaCalcolato[] {
  const movValidi = finoAData
    ? movimenti.filter((m) => !m.data || m.data <= finoAData)
    : movimenti;

  const accValidi = finoAData
    ? accantonamenti.filter((a) => !a.dataCostituzione || a.dataCostituzione <= finoAData)
    : accantonamenti;

  return accValidi.map((riserva) => {
    const spesoCollegato = round2(
      movValidi
        .filter((m) => m.tipo === 'uscita' && m.accantonamentoId === riserva.id)
        .reduce((acc, m) => acc + (m.importo || 0), 0)
    );
    const svincolatoManuale = round2(riserva.importoSvincolatoManuale || 0);
    const base = round2(riserva.importoAccantonato || 0);
    const residuoGrezz = round2(Math.max(0, base - spesoCollegato - svincolatoManuale));

    let statoEffettivo: StatoRiserva = riserva.stato;
    let residuoVincolato = residuoGrezz;

    if (riserva.stato === 'svincolata') {
      residuoVincolato = 0;
      statoEffettivo = 'svincolata';
    } else if (residuoVincolato <= 0) {
      residuoVincolato = 0;
      statoEffettivo = 'esaurita';
    } else {
      statoEffettivo = 'attiva';
    }

    return {
      riserva,
      spesoCollegato,
      svincolatoManuale,
      residuoVincolato,
      statoEffettivo,
    };
  });
}

export function calcolaSaldiLiquidita(
  movimenti: MovimentoPrimaNota[],
  accantonamenti: RiservaAccantonamento[] = [],
  finoAData?: string
): SaldiLiquiditaCalcolati {
  let cassa = 0;
  let banca = 0;
  let numeroGiroconti = 0;
  let volumeGiroconti = 0;

  const movFiltrati = finoAData
    ? movimenti.filter((m) => !m.data || m.data <= finoAData)
    : movimenti;

  for (const m of movFiltrati) {
    const imp = Number.isFinite(m.importo) ? m.importo : 0;
    if (m.tipo === 'entrata') {
      if (m.canale === 'cassa') cassa += imp;
      else banca += imp;
    } else if (m.tipo === 'uscita') {
      if (m.canale === 'cassa') cassa -= imp;
      else banca -= imp;
    } else if (m.tipo === 'giroconto') {
      const dest = getCanaleDestinazioneGiroconto(m);
      if (m.canale === 'cassa') cassa -= imp;
      else banca -= imp;

      if (dest === 'cassa') cassa += imp;
      else banca += imp;

      numeroGiroconti += 1;
      volumeGiroconti += imp;
    }
  }

  const cassaR = round2(cassa);
  const bancaR = round2(banca);
  const totale = round2(cassaR + bancaR);

  const dettaglioRiserve = calcolaStatoRiserve(movimenti, accantonamenti, finoAData);

  let vincolatoCassa = 0;
  let vincolatoBanca = 0;
  let vincolatoMisto = 0;
  let totaleVincolato = 0;

  for (const d of dettaglioRiserve) {
    if (d.statoEffettivo !== 'attiva' || d.residuoVincolato <= 0) continue;
    totaleVincolato += d.residuoVincolato;
    if (d.riserva.canale === 'cassa') vincolatoCassa += d.residuoVincolato;
    else if (d.riserva.canale === 'banca') vincolatoBanca += d.residuoVincolato;
    else vincolatoMisto += d.residuoVincolato;
  }

  const totaleVincolatoR = round2(totaleVincolato);
  const disponibilitaLibera = round2(totale - totaleVincolatoR);

  return {
    cassa: cassaR,
    banca: bancaR,
    totale,
    numeroGiroconti,
    volumeGiroconti: round2(volumeGiroconti),
    dettaglioRiserve,
    totaleVincolato: totaleVincolatoR,
    vincolatoCassa: round2(vincolatoCassa),
    vincolatoBanca: round2(vincolatoBanca),
    vincolatoMisto: round2(vincolatoMisto),
    disponibilitaLibera,
    tensioneCassa: totaleVincolatoR > totale,
  };
}

export interface BilancioRuntsCalcolato {
  mappaEntrate: Record<string, number>;
  mappaUscite: Record<string, number>;
  totEntrate: number;
  totUscite: number;
  avanzo: number;
  girocontiAnnoNumero: number;
  girocontiAnnoVolume: number;
  saldiFineEsercizio: SaldiLiquiditaCalcolati;
}

export function calcolaBilancioRunts(
  movimenti: MovimentoPrimaNota[],
  accantonamenti: RiservaAccantonamento[],
  annoBilancio: string
): BilancioRuntsCalcolato {
  const movAnno = movimenti.filter((m) => m.data.startsWith(annoBilancio));
  const mappaEntrate: Record<string, number> = {};
  const mappaUscite: Record<string, number> = {};
  let totEntrate = 0;
  let totUscite = 0;
  let girocontiAnnoNumero = 0;
  let girocontiAnnoVolume = 0;

  for (const m of movAnno) {
    if (m.tipo === 'entrata') {
      mappaEntrate[m.categoriaRunts] = round2((mappaEntrate[m.categoriaRunts] || 0) + m.importo);
      totEntrate += m.importo;
    } else if (m.tipo === 'uscita') {
      mappaUscite[m.categoriaRunts] = round2((mappaUscite[m.categoriaRunts] || 0) + m.importo);
      totUscite += m.importo;
    } else if (m.tipo === 'giroconto') {
      girocontiAnnoNumero += 1;
      girocontiAnnoVolume += m.importo;
    }
  }

  const totEntrateR = round2(totEntrate);
  const totUsciteR = round2(totUscite);
  const saldiFineEsercizio = calcolaSaldiLiquidita(movimenti, accantonamenti, `${annoBilancio}-12-31`);

  return {
    mappaEntrate,
    mappaUscite,
    totEntrate: totEntrateR,
    totUscite: totUsciteR,
    avanzo: round2(totEntrateR - totUsciteR),
    girocontiAnnoNumero,
    girocontiAnnoVolume: round2(girocontiAnnoVolume),
    saldiFineEsercizio,
  };
}

export function getTipoDocumentoFattura(f: Pick<FatturaTesoriere, 'tipoDocumento'>): TipoDocumentoFattura {
  return f.tipoDocumento || 'fattura';
}

export type StatoScadenzaFattura =
  | 'saldata'
  | 'parziale'
  | 'da_pagare'
  | 'scaduta'
  | 'proforma_aperta'
  | 'annullata';

export interface StatoFatturaCalcolato {
  tipoDocumento: TipoDocumentoFattura;
  movimentiCollegati: MovimentoPrimaNota[];
  totaleRegolato: number;
  totaleStornato: number;
  residuoAperto: number;
  giorniRitardo: number;
  statoScadenza: StatoScadenzaFattura;
  ultimaDataMovimento: string | null;
  competenzaMistaAnno: boolean;
}

function diffGiorniIso(dataA: string, dataB: string): number {
  const a = Date.parse(`${dataA}T00:00:00Z`);
  const b = Date.parse(`${dataB}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.floor((b - a) / 86_400_000);
}

export function calcolaStatoFattura(
  fattura: FatturaTesoriere,
  movimenti: MovimentoPrimaNota[],
  tutteFatture: FatturaTesoriere[] = [],
  options?: { finoAData?: string; dataRiferimentoOggi?: string }
): StatoFatturaCalcolato {
  const tipoDocumento = getTipoDocumentoFattura(fattura);
  const oggiIso = options?.dataRiferimentoOggi || new Date().toISOString().split('T')[0];
  const finoAData = options?.finoAData;

  const tuttiMovCollegati = movimenti
    .filter((m) => m.fatturaId === fattura.id && m.tipo !== 'giroconto')
    .sort((a, b) => a.data.localeCompare(b.data));

  const movimentiNelPeriodo = finoAData
    ? tuttiMovCollegati.filter((m) => !m.data || m.data <= finoAData)
    : tuttiMovCollegati;

  // Movimento principale = stessa natura di fattura (entrata per emessa, uscita per ricevuta;
  // oppure per nota_credito uscita su emessa / entrata su ricevuta se rimborsata)
  const movPrincipali = movimentiNelPeriodo.filter((m) => {
    if (tipoDocumento === 'nota_credito') {
      return fattura.direzione === 'emessa_vs_terzi' ? m.tipo === 'uscita' : m.tipo === 'entrata';
    }
    return fattura.direzione === 'emessa_vs_terzi' ? m.tipo === 'entrata' : m.tipo === 'uscita';
  });

  // Se nessuna distinzione di tipo, somma comunque i movimenti principali collegati
  let totaleRegolato = round2(
    movPrincipali.reduce((acc, m) => acc + (Number.isFinite(m.importo) ? m.importo : 0), 0)
  );

  // Eventuali Note di Credito collegate riducono il residuo esigibile/dovuto
  const noteCreditoCollegate = tutteFatture.filter(
    (altra) =>
      altra.id !== fattura.id &&
      getTipoDocumentoFattura(altra) === 'nota_credito' &&
      altra.riferimentoFatturaStornataId === fattura.id &&
      altra.statoPagamento !== 'annullata' &&
      (!finoAData || !altra.dataEmissione || altra.dataEmissione <= finoAData)
  );
  const totaleStornato = round2(
    noteCreditoCollegate.reduce((acc, nc) => acc + Math.max(0, nc.totaleDocumento || 0), 0)
  );

  // Fallback legacy: vecchie fatture già segnate come registrataInPrimaNota o saldate senza movimentiId collegati
  const haStatoLegacySaldata =
    tuttiMovCollegati.length === 0 &&
    (fattura.registrataInPrimaNota === true ||
      fattura.statoPagamento === 'incassata' ||
      fattura.statoPagamento === 'pagata');

  let ultimaDataMovimento =
    movPrincipali.length > 0 ? movPrincipali[movPrincipali.length - 1].data : fattura.dataSaldoEffettivo || null;

  if (haStatoLegacySaldata) {
    const dataSaldoFallback = fattura.dataSaldoEffettivo || fattura.dataEmissione;
    if (!finoAData || !dataSaldoFallback || dataSaldoFallback <= finoAData) {
      totaleRegolato = round2(fattura.totaleDocumento || 0);
      ultimaDataMovimento = dataSaldoFallback || null;
    }
  }

  const totaleDoc = round2(Math.max(0, fattura.totaleDocumento || 0));
  const residuoAperto = round2(Math.max(0, totaleDoc - totaleRegolato - totaleStornato));

  const annoEmissione = (fattura.dataEmissione || '').slice(0, 4);
  const competenzaMistaAnno = Boolean(
    annoEmissione &&
      tuttiMovCollegati.some((m) => m.data && m.data.slice(0, 4) !== annoEmissione)
  );

  const isProformaOAnnullata =
    tipoDocumento === 'proforma' ||
    fattura.statoPagamento === 'annullata';

  const ritardoGrezzo =
    !isProformaOAnnullata && fattura.dataScadenza && residuoAperto > 0.005
      ? diffGiorniIso(fattura.dataScadenza, finoAData || oggiIso)
      : 0;
  const giorniRitardo = Math.max(0, ritardoGrezzo);

  let statoScadenza: StatoScadenzaFattura = 'da_pagare';
  if (fattura.statoPagamento === 'annullata' || (tipoDocumento === 'proforma' && fattura.numeroFatturaDefinitiva)) {
    statoScadenza = 'annullata';
  } else if (tipoDocumento === 'proforma') {
    statoScadenza = 'proforma_aperta';
  } else if (residuoAperto <= 0.005) {
    statoScadenza = 'saldata';
  } else if (totaleRegolato > 0.005) {
    statoScadenza = giorniRitardo > 0 ? 'scaduta' : 'parziale';
  } else if (giorniRitardo > 0) {
    statoScadenza = 'scaduta';
  } else {
    statoScadenza = 'da_pagare';
  }

  return {
    tipoDocumento,
    movimentiCollegati: movimentiNelPeriodo,
    totaleRegolato,
    totaleStornato,
    residuoAperto,
    giorniRitardo,
    statoScadenza,
    ultimaDataMovimento,
    competenzaMistaAnno,
  };
}

export interface RiepilogoCreditiDebiti31Dic {
  annoBilancio: string;
  dataTaglio: string;
  creditiAperti: { fattura: FatturaTesoriere; stato: StatoFatturaCalcolato }[];
  debitiAperti: { fattura: FatturaTesoriere; stato: StatoFatturaCalcolato }[];
  totaleCreditiAperti: number;
  totaleDebitiAperti: number;
  proformaAperteCount: number;
}

export function calcolaCreditiDebitiApertiAl31Dic(
  fatture: FatturaTesoriere[],
  movimenti: MovimentoPrimaNota[],
  annoBilancio: string
): RiepilogoCreditiDebiti31Dic {
  const dataTaglio = `${annoBilancio}-12-31`;
  const creditiAperti: { fattura: FatturaTesoriere; stato: StatoFatturaCalcolato }[] = [];
  const debitiAperti: { fattura: FatturaTesoriere; stato: StatoFatturaCalcolato }[] = [];
  let totaleCreditiAperti = 0;
  let totaleDebitiAperti = 0;
  let proformaAperteCount = 0;

  for (const f of fatture) {
    if (!f.dataEmissione || f.dataEmissione > dataTaglio) continue;
    const tipo = getTipoDocumentoFattura(f);
    if (f.statoPagamento === 'annullata') continue;

    const statoAl31Dic = calcolaStatoFattura(f, movimenti, fatture, {
      finoAData: dataTaglio,
      dataRiferimentoOggi: dataTaglio,
    });

    if (tipo === 'proforma') {
      if (statoAl31Dic.statoScadenza === 'proforma_aperta') {
        proformaAperteCount += 1;
      }
      continue; // Pro-forma non fiscali non costituiscono crediti/debiti contabili
    }

    if (tipo === 'nota_credito') continue;
    if (statoAl31Dic.residuoAperto <= 0.005) continue;

    if (f.direzione === 'emessa_vs_terzi') {
      creditiAperti.push({ fattura: f, stato: statoAl31Dic });
      totaleCreditiAperti += statoAl31Dic.residuoAperto;
    } else {
      debitiAperti.push({ fattura: f, stato: statoAl31Dic });
      totaleDebitiAperti += statoAl31Dic.residuoAperto;
    }
  }

  creditiAperti.sort((a, b) => a.fattura.dataEmissione.localeCompare(b.fattura.dataEmissione));
  debitiAperti.sort((a, b) => a.fattura.dataEmissione.localeCompare(b.fattura.dataEmissione));

  return {
    annoBilancio,
    dataTaglio,
    creditiAperti,
    debitiAperti,
    totaleCreditiAperti: round2(totaleCreditiAperti),
    totaleDebitiAperti: round2(totaleDebitiAperti),
    proformaAperteCount,
  };
}

// ============================================================
// SPRINT 19 — Check Secondarietà Attività Diverse (Art. 6 CTS / DM 107/2021)
// ============================================================

export interface RisultatoTestArt6Cts {
  annoBilancio: string;
  entrateA: number;
  entrateB: number;
  totaleEntrate: number;
  totaleUscite: number;
  quotaEntratePct: number; // Entrate B / Totale Entrate %
  quotaCostiPct: number; // Entrate B / Totale Uscite %
  rispettaSoglia30: boolean; // Entrate B <= 30% Entrate complessive
  rispettaSoglia66: boolean; // Entrate B <= 66% Costi complessivi
  conforme: boolean; // Rispetta almeno uno dei due criteri DM 107/2021
  hasAttivitaDiverse: boolean;
}

export function calcolaTestAttivitaDiverseArt6(
  bilancio: BilancioRuntsCalcolato,
  annoBilancio = ''
): RisultatoTestArt6Cts {
  const entrateA = round2(
    Object.entries(bilancio.mappaEntrate)
      .filter(([cod]) => cod.startsWith('A.'))
      .reduce((acc, [, v]) => acc + (v || 0), 0)
  );
  const entrateB = round2(
    Object.entries(bilancio.mappaEntrate)
      .filter(([cod]) => cod.startsWith('B.'))
      .reduce((acc, [, v]) => acc + (v || 0), 0)
  );
  const totaleEntrate = round2(bilancio.totEntrate);
  const totaleUscite = round2(bilancio.totUscite);

  const hasAttivitaDiverse = entrateB > 0.005;
  const quotaEntratePct = totaleEntrate > 0 ? round2((entrateB / totaleEntrate) * 100) : 0;
  const quotaCostiPct = totaleUscite > 0 ? round2((entrateB / totaleUscite) * 100) : hasAttivitaDiverse ? 100 : 0;

  const rispettaSoglia30 = !hasAttivitaDiverse || (totaleEntrate > 0 && quotaEntratePct <= 30);
  const rispettaSoglia66 = !hasAttivitaDiverse || (totaleUscite > 0 && quotaCostiPct <= 66);
  const conforme = !hasAttivitaDiverse || rispettaSoglia30 || rispettaSoglia66;

  return {
    annoBilancio,
    entrateA,
    entrateB,
    totaleEntrate,
    totaleUscite,
    quotaEntratePct,
    quotaCostiPct,
    rispettaSoglia30,
    rispettaSoglia66,
    conforme,
    hasAttivitaDiverse,
  };
}

// ============================================================
// SPRINT 19 — Guida Fiscale Automatica per Voce RUNTS
// ============================================================

export type NaturaFiscaleRunts =
  | 'istituzionale'
  | 'commerciale'
  | 'raccolta_fondi'
  | 'finanziaria'
  | 'supporto';

export interface GuidaFiscaleVoceRunts {
  natura: NaturaFiscaleRunts;
  etichettaBreve: string;
  documentoSuggerito: string;
  notaOperativa: string;
  classeBadge: string;
}

export function getGuidaFiscaleVoceRunts(
  tipo: 'entrata' | 'uscita' | 'giroconto',
  codice: string
): GuidaFiscaleVoceRunts | null {
  if (tipo === 'giroconto' || !codice || codice === 'GIROCONTO') return null;
  const sezione = codice.charAt(0).toUpperCase();

  if (sezione === 'A') {
    if (tipo === 'entrata' && codice === 'A.4') {
      return {
        natura: 'istituzionale',
        etichettaBreve: 'Istituzionale · Erogazione Liberale',
        documentoSuggerito: 'Ricevuta Art. 83 CTS (pagamento tracciabile obbligatorio per detrazione)',
        notaOperativa: 'Fuori campo IVA. Indicare CF del donatore e mezzo tracciabile (bonifico/POS).',
        classeBadge: 'bg-[#EDF7F2] text-[#1B7A54] border-[#C6E5D6]',
      };
    }
    if (tipo === 'entrata' && codice === 'A.7') {
      return {
        natura: 'istituzionale',
        etichettaBreve: 'Attività IG vs Terzi · Verifica IVA/Fiscale',
        documentoSuggerito: 'Ricevuta / Fattura secondo corrispettivo e regime ETS',
        notaOperativa: 'Entrate da non soci: verifica se operazione commerciale o decommercializzata (Art. 79 CTS).',
        classeBadge: 'bg-[#FEF8E7] text-[#8A5D00] border-[#EBD596]',
      };
    }
    return {
      natura: 'istituzionale',
      etichettaBreve: 'Istituzionale · Interesse Generale',
      documentoSuggerito:
        tipo === 'entrata' ? 'Ricevuta non fiscale / quietanza' : 'Fattura passiva, scontrino o nota rimborso Art. 17',
      notaOperativa:
        tipo === 'entrata'
          ? 'Normalmente fuori campo IVA (Art. 4 DPR 633/72 / Art. 148 TUIR) per quote ed entrate associative.'
          : 'Conserva giustificativo originale allegato per rendiconto per cassa RUNTS.',
      classeBadge: 'bg-[#EDF7F2] text-[#1B7A54] border-[#C6E5D6]',
    };
  }

  if (sezione === 'B') {
    return {
      natura: 'commerciale',
      etichettaBreve: 'Attività Diverse (Art. 6) · Possibile Commerciale',
      documentoSuggerito:
        tipo === 'entrata' ? 'Fattura elettronica TD01 / Corrispettivo (se P.IVA attiva)' : 'Fattura passiva separata per attività diversa',
      notaOperativa:
        'Rileva ai fini dei limiti di secondarietà DM 107/2021 (≤ 30% entrate totali o ≤ 66% costi totali).',
      classeBadge: 'bg-[#FDF0F2] text-[#A62639] border-[#F2C6CD]',
    };
  }

  if (sezione === 'C') {
    return {
      natura: 'raccolta_fondi',
      etichettaBreve: 'Raccolta Fondi (Art. 7 CTS)',
      documentoSuggerito:
        codice === 'C.2'
          ? 'Relazione illustrativa raccolta fondi occasionale + ricevute offerte'
          : 'Rendiconto dedicato raccolta fondi abituale',
      notaOperativa: 'Le raccolte fondi occasionali richiedono rendiconto separato allegato al bilancio.',
      classeBadge: 'bg-[#EAF0F8] text-[#1E3A6D] border-[#C8D6EA]',
    };
  }

  if (sezione === 'D') {
    return {
      natura: 'finanziaria',
      etichettaBreve: 'Finanziaria / Patrimoniale',
      documentoSuggerito: 'Estratto conto / contabile bancaria',
      notaOperativa: 'Interessi attivi, commissioni o imposte di bollo su rapporti bancari.',
      classeBadge: 'bg-slate-100 text-slate-700 border-slate-300',
    };
  }

  if (sezione === 'E') {
    return {
      natura: 'supporto',
      etichettaBreve: 'Supporto Generale',
      documentoSuggerito: 'Fattura, F24 o ricevuta spese di sede/amministrazione',
      notaOperativa: 'Costi o rimborsi trasversali non imputabili a una singola attività.',
      classeBadge: 'bg-slate-100 text-slate-700 border-slate-300',
    };
  }

  return null;
}

// ============================================================
// SPRINT 24 — Riepilogo per Progetto / Tag & Monitoraggio 5x1000
// ============================================================

export interface RigaRiepilogoTagProgetto {
  tag: string;
  entrate: number;
  uscite: number;
  saldo: number;
  numeroMovimenti: number;
}

export function calcolaRiepilogoTagProgetto(
  movimenti: MovimentoPrimaNota[],
  annoBilancio?: string
): RigaRiepilogoTagProgetto[] {
  const mappa = new Map<string, { entrate: number; uscite: number; count: number }>();

  for (const m of movimenti) {
    if (m.tipo === 'giroconto') continue;
    if (annoBilancio && (!m.data || !m.data.startsWith(annoBilancio))) continue;
    const tag = (m.tagProgetto || '').trim();
    if (!tag) continue;

    const cur = mappa.get(tag) || { entrate: 0, uscite: 0, count: 0 };
    const imp = Number.isFinite(m.importo) ? m.importo : 0;
    if (m.tipo === 'entrata') cur.entrate += imp;
    else cur.uscite += imp;
    cur.count += 1;
    mappa.set(tag, cur);
  }

  return Array.from(mappa.entries())
    .map(([tag, d]) => ({
      tag,
      entrate: round2(d.entrate),
      uscite: round2(d.uscite),
      saldo: round2(d.entrate - d.uscite),
      numeroMovimenti: d.count,
    }))
    .sort((a, b) => b.entrate + b.uscite - (a.entrate + a.uscite));
}

export interface RigaTracciamento5x1000 {
  id: string;
  titolo: string;
  dataAccredito: string;
  scadenzaRendiconto: string;
  giorniAllaScadenza: number;
  importoRicevuto: number;
  importoSpeso: number;
  residuoDaSpendere: number;
  statoScadenza: 'in_regola' | 'in_scadenza' | 'scaduto' | 'esaurito';
  origine: 'riserva' | 'movimento_a5';
}

function aggiungi12MesiIso(dataIso: string): string {
  const [y, m, d] = dataIso.split('-').map(Number);
  if (!y || !m || !d) return dataIso;
  const dt = new Date(Date.UTC(y + 1, m - 1, d));
  return dt.toISOString().split('T')[0];
}

export function calcolaRiepilogo5x1000(
  movimenti: MovimentoPrimaNota[],
  accantonamenti: RiservaAccantonamento[],
  dataOggiIso?: string
): {
  righe: RigaTracciamento5x1000[];
  totaleRicevuto: number;
  totaleSpeso: number;
  totaleResiduo: number;
  avvisiScadenza: number;
} {
  const oggiIso = dataOggiIso || new Date().toISOString().split('T')[0];
  const righe: RigaTracciamento5x1000[] = [];

  const riserve5x = accantonamenti.filter((a) => a.tipologia === '5_per_mille');
  const dettaglioRis = calcolaStatoRiserve(movimenti, riserve5x);

  for (const d of dettaglioRis) {
    const dataAccredito = d.riserva.dataCostituzione || oggiIso;
    const scadenzaRendiconto = d.riserva.dataScadenzaVincolo || aggiungi12MesiIso(dataAccredito);
    const giorniAllaScadenza = diffGiorniIso(oggiIso, scadenzaRendiconto);
    const importoRicevuto = round2(d.riserva.importoAccantonato || 0);
    const importoSpeso = round2(d.spesoCollegato);
    const residuoDaSpendere = round2(Math.max(0, d.residuoVincolato));

    let statoScadenza: RigaTracciamento5x1000['statoScadenza'] = 'in_regola';
    if (d.statoEffettivo !== 'attiva' || residuoDaSpendere <= 0.005) {
      statoScadenza = 'esaurito';
    } else if (giorniAllaScadenza < 0) {
      statoScadenza = 'scaduto';
    } else if (giorniAllaScadenza <= 60) {
      statoScadenza = 'in_scadenza';
    }

    righe.push({
      id: d.riserva.id,
      titolo: d.riserva.titolo,
      dataAccredito,
      scadenzaRendiconto,
      giorniAllaScadenza,
      importoRicevuto,
      importoSpeso,
      residuoDaSpendere,
      statoScadenza,
      origine: 'riserva',
    });
  }

  // Eventuali incassi A.5 in Prima Nota non ancora vincolati in una riserva 5x1000 dedicata
  const movA5 = movimenti.filter((m) => m.tipo === 'entrata' && m.categoriaRunts === 'A.5');
  for (const m of movA5) {
    const giaCoperto = riserve5x.some(
      (r) =>
        (r.riferimentoAtto && m.protocollo && r.riferimentoAtto.includes(m.protocollo)) ||
        (r.dataCostituzione.slice(0, 4) === (m.data || '').slice(0, 4) &&
          Math.abs((r.importoAccantonato || 0) - (m.importo || 0)) < 0.01)
    );
    if (giaCoperto) continue;

    const scadenzaRendiconto = aggiungi12MesiIso(m.data || oggiIso);
    const giorniAllaScadenza = diffGiorniIso(oggiIso, scadenzaRendiconto);
    const statoScadenza: RigaTracciamento5x1000['statoScadenza'] =
      giorniAllaScadenza < 0 ? 'scaduto' : giorniAllaScadenza <= 60 ? 'in_scadenza' : 'in_regola';

    righe.push({
      id: `a5_${m.id}`,
      titolo: `${m.descrizione} (Entrata A.5)`,
      dataAccredito: m.data,
      scadenzaRendiconto,
      giorniAllaScadenza,
      importoRicevuto: round2(m.importo),
      importoSpeso: 0,
      residuoDaSpendere: round2(m.importo),
      statoScadenza,
      origine: 'movimento_a5',
    });
  }

  righe.sort((a, b) => a.scadenzaRendiconto.localeCompare(b.scadenzaRendiconto));

  const totaleRicevuto = round2(righe.reduce((acc, r) => acc + r.importoRicevuto, 0));
  const totaleSpeso = round2(righe.reduce((acc, r) => acc + r.importoSpeso, 0));
  const totaleResiduo = round2(righe.reduce((acc, r) => acc + r.residuoDaSpendere, 0));
  const avvisiScadenza = righe.filter(
    (r) => r.statoScadenza === 'scaduto' || r.statoScadenza === 'in_scadenza'
  ).length;

  return { righe, totaleRicevuto, totaleSpeso, totaleResiduo, avvisiScadenza };
}
