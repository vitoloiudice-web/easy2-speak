import {
  type RichiestaRimborsoSpese,
  type Socio,
  type VoceSpesaRimborso,
} from '../types';

export const LIMITE_AUTOCERT_GIORNO = 10;
export const LIMITE_AUTOCERT_MESE = 150;
export const LIMITE_AUTOCERT_ANNO_TEORICO = 1800; // 12 * 150 €
export const TARIFFA_KM_PRUDENZIALE_DEFAULT = 0.35; // €/km riferimento prudenziale ACI utilitaria

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

export interface AggregatoSoglia {
  chiave: string;
  storico: number;
  bozza: number;
  totale: number;
}

export interface PlafondRimborsiCalcolato {
  giorniAuto: AggregatoSoglia[];
  mesiAuto: AggregatoSoglia[];
  giorniViolazione: AggregatoSoglia[];
  mesiViolazione: AggregatoSoglia[];
  superaLimiteGiornalieroCumulativo: boolean;
  superaLimiteMensileCumulativo: boolean;
  meseRiferimento: string;
  annoRiferimento: string;
  autoMeseStorico: number;
  autoMeseBozza: number;
  autoMeseTotale: number;
  residuoAutoMese: number;
  docAnnoStorico: number;
  docAnnoBozza: number;
  docAnnoTotale: number;
  autoAnnoStorico: number;
  autoAnnoBozza: number;
  autoAnnoTotale: number;
  totaleAnnoGenerale: number;
  bozzaDocumentato: number;
  bozzaAutocertificato: number;
  bozzaTotale: number;
  numeroRichiesteStoricheValide: number;
  polizzaArt18: {
    isVolontarioAnagrafica: boolean;
    stato: 'valida' | 'scaduta' | 'mancante';
    scadenza: string | null;
    dataControllo: string;
  };
}

export function calcolaPlafondRimborsiSocio(params: {
  socio?: Socio;
  socioId: string;
  richiesteEsistenti: RichiestaRimborsoSpese[];
  vociBozza: VoceSpesaRimborso[];
  richiestaInModificaId?: string | null;
  dataRichiesta: string;
}): PlafondRimborsiCalcolato {
  const {
    socio,
    socioId,
    richiesteEsistenti,
    vociBozza,
    richiestaInModificaId,
    dataRichiesta,
  } = params;

  const dataBase = dataRichiesta || new Date().toISOString().split('T')[0];
  const annoRiferimento = dataBase.slice(0, 4);

  // Determina il mese prevalente dalla prima voce autocertificata o da dataRichiesta
  const primaDataBozza = vociBozza.find((v) => Boolean(v.dataSpesa))?.dataSpesa;
  const meseRiferimento = (primaDataBozza || dataBase).slice(0, 7);

  const mappaGiorni: Record<string, { storico: number; bozza: number }> = {};
  const mappaMesi: Record<string, { storico: number; bozza: number }> = {};

  let docAnnoStorico = 0;
  let autoAnnoStorico = 0;
  let docAnnoBozza = 0;
  let autoAnnoBozza = 0;
  let bozzaDocumentato = 0;
  let bozzaAutocertificato = 0;
  let numeroRichiesteStoricheValide = 0;
  let maxDataSpesaBozza = dataBase;

  if (socioId) {
    for (const r of richiesteEsistenti) {
      if (r.socioId !== socioId) continue;
      if (richiestaInModificaId && r.id === richiestaInModificaId) continue;
      if (r.stato === 'respinta') continue;

      numeroRichiesteStoricheValide += 1;

      if (r.vociSpesa && r.vociSpesa.length > 0) {
        for (const v of r.vociSpesa) {
          const imp = round2(Number(v.importo) || 0);
          const dataV = v.dataSpesa || r.dataRichiesta || '';
          const annoV = dataV.slice(0, 4);
          const meseV = dataV.slice(0, 7);

          if (v.modalitaGiustificazione === 'autocertificata_art17_c4') {
            if (annoV === annoRiferimento) autoAnnoStorico += imp;
            if (dataV) {
              if (!mappaGiorni[dataV]) mappaGiorni[dataV] = { storico: 0, bozza: 0 };
              mappaGiorni[dataV].storico += imp;
            }
            if (meseV) {
              if (!mappaMesi[meseV]) mappaMesi[meseV] = { storico: 0, bozza: 0 };
              mappaMesi[meseV].storico += imp;
            }
          } else {
            if (annoV === annoRiferimento) docAnnoStorico += imp;
          }
        }
      } else {
        // Fallback legacy se mancassero voci analitiche
        const annoR = (r.dataRichiesta || '').slice(0, 4);
        const meseR = (r.dataRichiesta || '').slice(0, 7);
        if (annoR === annoRiferimento) {
          docAnnoStorico += round2(r.totaleDocumentato || 0);
          autoAnnoStorico += round2(r.totaleAutocertificato || 0);
        }
        if ((r.totaleAutocertificato || 0) > 0 && meseR) {
          if (!mappaMesi[meseR]) mappaMesi[meseR] = { storico: 0, bozza: 0 };
          mappaMesi[meseR].storico += round2(r.totaleAutocertificato || 0);
        }
      }
    }
  }

  for (const v of vociBozza) {
    const imp = round2(Number(v.importo) || 0);
    const dataV = v.dataSpesa || dataBase;
    if (dataV > maxDataSpesaBozza) maxDataSpesaBozza = dataV;
    const annoV = dataV.slice(0, 4);
    const meseV = dataV.slice(0, 7);

    if (v.modalitaGiustificazione === 'autocertificata_art17_c4') {
      bozzaAutocertificato += imp;
      if (annoV === annoRiferimento) autoAnnoBozza += imp;
      if (dataV) {
        if (!mappaGiorni[dataV]) mappaGiorni[dataV] = { storico: 0, bozza: 0 };
        mappaGiorni[dataV].bozza += imp;
      }
      if (meseV) {
        if (!mappaMesi[meseV]) mappaMesi[meseV] = { storico: 0, bozza: 0 };
        mappaMesi[meseV].bozza += imp;
      }
    } else {
      bozzaDocumentato += imp;
      if (annoV === annoRiferimento) docAnnoBozza += imp;
    }
  }

  const giorniAuto: AggregatoSoglia[] = Object.entries(mappaGiorni)
    .map(([chiave, val]) => ({
      chiave,
      storico: round2(val.storico),
      bozza: round2(val.bozza),
      totale: round2(val.storico + val.bozza),
    }))
    .sort((a, b) => a.chiave.localeCompare(b.chiave));

  const mesiAuto: AggregatoSoglia[] = Object.entries(mappaMesi)
    .map(([chiave, val]) => ({
      chiave,
      storico: round2(val.storico),
      bozza: round2(val.bozza),
      totale: round2(val.storico + val.bozza),
    }))
    .sort((a, b) => a.chiave.localeCompare(b.chiave));

  // Segnala violazioni solo se c'è contributo nella bozza corrente (o se supera il tetto sul giorno/mese toccato dalla bozza)
  const giorniViolazione = giorniAuto.filter(
    (g) => g.bozza > 0 && g.totale > LIMITE_AUTOCERT_GIORNO + 0.0001
  );
  const mesiViolazione = mesiAuto.filter(
    (m) => m.bozza > 0 && m.totale > LIMITE_AUTOCERT_MESE + 0.0001
  );

  const recMese = mesiAuto.find((m) => m.chiave === meseRiferimento);
  const autoMeseStorico = recMese ? recMese.storico : 0;
  const autoMeseBozza = recMese ? recMese.bozza : 0;
  const autoMeseTotale = recMese ? recMese.totale : 0;
  const residuoAutoMese = round2(Math.max(0, LIMITE_AUTOCERT_MESE - autoMeseTotale));

  const docAnnoStoricoR = round2(docAnnoStorico);
  const docAnnoBozzaR = round2(docAnnoBozza);
  const docAnnoTotale = round2(docAnnoStoricoR + docAnnoBozzaR);
  const autoAnnoStoricoR = round2(autoAnnoStorico);
  const autoAnnoBozzaR = round2(autoAnnoBozza);
  const autoAnnoTotale = round2(autoAnnoStoricoR + autoAnnoBozzaR);

  const isVolontarioAnagrafica = Boolean(socio?.isVolontario);
  const scadenzaPolizza = socio?.scadenzaAssicurazioneVolontario || null;
  let statoPolizza: 'valida' | 'scaduta' | 'mancante' = 'mancante';
  if (scadenzaPolizza) {
    statoPolizza = scadenzaPolizza >= maxDataSpesaBozza ? 'valida' : 'scaduta';
  }

  return {
    giorniAuto,
    mesiAuto,
    giorniViolazione,
    mesiViolazione,
    superaLimiteGiornalieroCumulativo: giorniViolazione.length > 0,
    superaLimiteMensileCumulativo: mesiViolazione.length > 0,
    meseRiferimento,
    annoRiferimento,
    autoMeseStorico,
    autoMeseBozza,
    autoMeseTotale,
    residuoAutoMese,
    docAnnoStorico: docAnnoStoricoR,
    docAnnoBozza: docAnnoBozzaR,
    docAnnoTotale,
    autoAnnoStorico: autoAnnoStoricoR,
    autoAnnoBozza: autoAnnoBozzaR,
    autoAnnoTotale,
    totaleAnnoGenerale: round2(docAnnoTotale + autoAnnoTotale),
    bozzaDocumentato: round2(bozzaDocumentato),
    bozzaAutocertificato: round2(bozzaAutocertificato),
    bozzaTotale: round2(bozzaDocumentato + bozzaAutocertificato),
    numeroRichiesteStoricheValide,
    polizzaArt18: {
      isVolontarioAnagrafica,
      stato: statoPolizza,
      scadenza: scadenzaPolizza,
      dataControllo: maxDataSpesaBozza,
    },
  };
}
