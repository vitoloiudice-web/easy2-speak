import {
  type MovimentoPrimaNota,
  type RiservaAccantonamento,
  type TipologiaRiserva,
  type StatoRiserva,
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
