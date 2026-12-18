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

