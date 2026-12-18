import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import {
  type AttoPresidente,
  type CaricaAssociativa,
  type ConvocazioneAssemblea,
  type ConvocazioneConsiglio,
  type DocumentoStatutario,
  type EventoAssocia,
  type FatturaTesoriere,
  type MovimentoPrimaNota,
  type RapportoIstituzionale,
  type RichiestaRimborsoSpese,
  type RiservaAccantonamento,
  type Socio,
  type TurnoEvento,
  type VerbaleAssemblea,
  type VerbaleConsiglio,
  type VoceAlboAutonoma,
  type VoceAlboProtocollo,
} from '../types';

export interface AllegatoDocumentoBackup {
  id: string;
  nomeFile: string;
  estensione: string;
  mimeType: string;
  dimensioneByte: number;
  origine: string;
  caricatoIl: string;
  dataUrl: string;
}

export interface DatiBackupIntegraleInput {
  dataEsportazione?: string;
  soci: Socio[];
  primanota: MovimentoPrimaNota[];
  accantonamentiRiserve: RiservaAccantonamento[];
  rimborsiSpese: RichiestaRimborsoSpese[];
  fatture: FatturaTesoriere[];
  rapportiIstituzionali?: RapportoIstituzionale[];
  eventi: EventoAssocia[];
  turni: TurnoEvento[];
  documentiStatutari: DocumentoStatutario[];
  cariche: CaricaAssociativa[];
  convAssemblee: ConvocazioneAssemblea[];
  verbAssemblee: VerbaleAssemblea[];
  convConsigli: ConvocazioneConsiglio[];
  verbConsigli: VerbaleConsiglio[];
  attiPresidente: AttoPresidente[];
  alboProtocollo: VoceAlboAutonoma[];
  alboProtocolloUnificato: VoceAlboProtocollo[];
  allegatiDocumenti: AllegatoDocumentoBackup[];
  allegatiNonTrovati?: string[];
}

export function estraiAllegatoDocIdsAttesi(params: {
  primanota: MovimentoPrimaNota[];
  rimborsiSpese: RichiestaRimborsoSpese[];
  documentiStatutari: DocumentoStatutario[];
  rapportiIstituzionali?: RapportoIstituzionale[];
}): string[] {
  const ids = new Set<string>();
  for (const m of params.primanota) {
    for (const a of m.allegati || []) {
      if (a.allegatoDocId) ids.add(a.allegatoDocId);
    }
  }
  for (const r of params.rimborsiSpese) {
    for (const a of r.allegati || []) {
      if (a.allegatoDocId) ids.add(a.allegatoDocId);
    }
  }
  for (const d of params.documentiStatutari) {
    for (const a of d.allegati || []) {
      if (a.allegatoDocId) ids.add(a.allegatoDocId);
    }
  }
  for (const rap of params.rapportiIstituzionali || []) {
    for (const a of rap.allegati || []) {
      if (a.allegatoDocId) ids.add(a.allegatoDocId);
    }
  }
  return Array.from(ids);
}

export async function caricaAllegatiPerBackup(
  allegatiIdsAttesi: string[]
): Promise<{ allegati: AllegatoDocumentoBackup[]; idMancanti: string[] }> {
  const mappa = new Map<string, AllegatoDocumentoBackup>();

  try {
    const snap = await getDocs(collection(db, 'allegati_documenti'));
    for (const d of snap.docs) {
      mappa.set(d.id, {
        id: d.id,
        ...(d.data() as Omit<AllegatoDocumentoBackup, 'id'>),
      });
    }
  } catch (err) {
    console.warn('Lettura completa allegati_documenti non riuscita, fallback per singoli ID:', err);
  }

  const idMancanti: string[] = [];
  for (const idAtteso of allegatiIdsAttesi) {
    if (mappa.has(idAtteso)) continue;
    try {
      const singolo = await getDoc(doc(db, 'allegati_documenti', idAtteso));
      if (singolo.exists()) {
        mappa.set(singolo.id, {
          id: singolo.id,
          ...(singolo.data() as Omit<AllegatoDocumentoBackup, 'id'>),
        });
      } else {
        idMancanti.push(idAtteso);
      }
    } catch {
      idMancanti.push(idAtteso);
    }
  }

  return {
    allegati: Array.from(mappa.values()),
    idMancanti,
  };
}

export function costruisciPayloadBackupIntegrale(input: DatiBackupIntegraleInput) {
  const dataEsportazione = input.dataEsportazione || new Date().toISOString();
  const allegatiNonTrovati = input.allegatiNonTrovati || [];
  const rapportiIstituzionali = input.rapportiIstituzionali || [];

  return {
    dataEsportazione,
    versione: '2.6',
    ente: BRAND.nomeEnte,
    riepilogoConteggi: {
      soci: input.soci.length,
      primanota: input.primanota.length,
      accantonamentiRiserve: input.accantonamentiRiserve.length,
      rimborsiSpese: input.rimborsiSpese.length,
      fatture: input.fatture.length,
      rapportiIstituzionali: rapportiIstituzionali.length,
      eventi: input.eventi.length,
      turni: input.turni.length,
      documentiStatutari: input.documentiStatutari.length,
      cariche: input.cariche.length,
      convAssemblee: input.convAssemblee.length,
      verbAssemblee: input.verbAssemblee.length,
      convConsigli: input.convConsigli.length,
      verbConsigli: input.verbConsigli.length,
      attiPresidente: input.attiPresidente.length,
      alboProtocollo: input.alboProtocollo.length,
      alboProtocolloUnificato: input.alboProtocolloUnificato.length,
      allegatiDocumenti: input.allegatiDocumenti.length,
      allegatiNonTrovati: allegatiNonTrovati.length,
    },
    soci: input.soci,
    primanota: input.primanota,
    accantonamentiRiserve: input.accantonamentiRiserve,
    rimborsiSpese: input.rimborsiSpese,
    fatture: input.fatture,
    rapportiIstituzionali,
    eventi: input.eventi,
    turni: input.turni,
    documentiStatutari: input.documentiStatutari,
    cariche: input.cariche,
    convAssemblee: input.convAssemblee,
    verbAssemblee: input.verbAssemblee,
    convConsigli: input.convConsigli,
    verbConsigli: input.verbConsigli,
    attiPresidente: input.attiPresidente,
    alboProtocollo: input.alboProtocollo,
    alboProtocolloUnificato: input.alboProtocolloUnificato,
    allegatiDocumenti: input.allegatiDocumenti,
    allegatiNonTrovati,
  };
}
