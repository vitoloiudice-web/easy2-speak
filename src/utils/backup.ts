import { collection, doc, getDoc, getDocs, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import {
  type AnagraficaEnte,
  type AttoPresidente,
  type CaricaAssociativa,
  type ConvocazioneAssemblea,
  type ConvocazioneConsiglio,
  type DocumentoStatutario,
  type EventoAssocia,
  type FatturaTesoriere,
  type MovimentoPrimaNota,
  type PreventivoRunts,
  type RapportoIstituzionale,
  type RichiestaRimborsoSpese,
  type RiservaAccantonamento,
  type Socio,
  type StorageProviderAllegato,
  type Tirocinio,
  type TurnoEvento,
  type VerbaleAssemblea,
  type VerbaleConsiglio,
  type VoceAlboAutonoma,
  type VoceAlboProtocollo,
  type VoceRegistroGdpr,
} from '../types';

export interface AllegatoDocumentoBackup {
  id: string;
  nomeFile: string;
  estensione: string;
  mimeType: string;
  dimensioneByte: number;
  origine: string;
  caricatoIl: string;
  dataUrl?: string;
  storageProvider?: StorageProviderAllegato;
  storagePath?: string;
  downloadUrl?: string;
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
  gdprRegistri?: VoceRegistroGdpr[];
  preventiviRunts?: PreventivoRunts[];
  anagraficaEnte?: AnagraficaEnte[];
  tirocini?: Tirocinio[];
  allegatiDocumenti: AllegatoDocumentoBackup[];
  allegatiNonTrovati?: string[];
}

export interface VoceMappaCollezioneBackup {
  jsonKey: string;
  firestoreCollection: string;
  etichetta: string;
}

export const MAPPA_COLLEZIONI_BACKUP: VoceMappaCollezioneBackup[] = [
  { jsonKey: 'soci', firestoreCollection: 'soci', etichetta: 'Libro Soci' },
  { jsonKey: 'primanota', firestoreCollection: 'primanota', etichetta: 'Prima Nota' },
  { jsonKey: 'accantonamentiRiserve', firestoreCollection: 'accantonamenti_riserve', etichetta: 'Riserve & Accantonamenti' },
  { jsonKey: 'rimborsiSpese', firestoreCollection: 'rimborsi_spese', etichetta: 'Rimborsi Spese' },
  { jsonKey: 'fatture', firestoreCollection: 'fatture', etichetta: 'Fatture & Pro-Forma' },
  { jsonKey: 'rapportiIstituzionali', firestoreCollection: 'rapporti_istituzionali', etichetta: 'Rapporti & Contratti' },
  { jsonKey: 'eventi', firestoreCollection: 'eventi', etichetta: 'Eventi' },
  { jsonKey: 'turni', firestoreCollection: 'turni', etichetta: 'Turni Volontari' },
  { jsonKey: 'documentiStatutari', firestoreCollection: 'documenti_statutari', etichetta: 'Costituzione & Statuto' },
  { jsonKey: 'cariche', firestoreCollection: 'cariche', etichetta: 'Cariche Associative' },
  { jsonKey: 'convAssemblee', firestoreCollection: 'conv_assemblee', etichetta: 'Convocazioni Assemblea' },
  { jsonKey: 'verbAssemblee', firestoreCollection: 'verb_assemblee', etichetta: 'Verbali Assemblea' },
  { jsonKey: 'convConsigli', firestoreCollection: 'conv_consigli', etichetta: 'Convocazioni Consiglio' },
  { jsonKey: 'verbConsigli', firestoreCollection: 'verb_consigli', etichetta: 'Verbali Consiglio' },
  { jsonKey: 'attiPresidente', firestoreCollection: 'atti_presidente', etichetta: 'Atti Presidente' },
  { jsonKey: 'alboProtocollo', firestoreCollection: 'albo_protocollo', etichetta: 'Albo Protocollo (voci autonome)' },
  { jsonKey: 'gdprRegistri', firestoreCollection: 'gdpr_registri', etichetta: 'GDPR & Privacy' },
  { jsonKey: 'preventiviRunts', firestoreCollection: 'preventivi_runts', etichetta: 'Preventivi Modello D RUNTS' },
  { jsonKey: 'anagraficaEnte', firestoreCollection: 'anagrafica_ente', etichetta: 'Anagrafica Ente & Dati Sociali' },
  { jsonKey: 'tirocini', firestoreCollection: 'tirocini', etichetta: 'Tirocini & Convenzioni' },
  { jsonKey: 'allegatiDocumenti', firestoreCollection: 'allegati_documenti', etichetta: 'File Allegati (Base64 / Storage)' },
];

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
  const gdprRegistri = input.gdprRegistri || [];
  const preventiviRunts = input.preventiviRunts || [];
  const anagraficaEnte = input.anagraficaEnte || [];
  const tirocini = input.tirocini || [];
  const allegatiFirebaseStorage = input.allegatiDocumenti.filter(
    (a) => a.storageProvider === 'firebase_storage' || Boolean(a.storagePath)
  ).length;

  return {
    dataEsportazione,
    versione: '2.9',
    ente: anagraficaEnte[0]?.denominazione || BRAND.nomeEnte,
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
      gdprRegistri: gdprRegistri.length,
      preventiviRunts: preventiviRunts.length,
      anagraficaEnte: anagraficaEnte.length,
      tirocini: tirocini.length,
      allegatiDocumenti: input.allegatiDocumenti.length,
      allegatiFirebaseStorage,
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
    gdprRegistri,
    preventiviRunts,
    anagraficaEnte,
    tirocini,
    allegatiDocumenti: input.allegatiDocumenti,
    allegatiNonTrovati,
  };
}

// ============================================================
// SPRINT 20 — Validazione, Dry-Run Diff e Ripristino Batch
// ============================================================

export interface RecordBackupConId {
  id: string;
  [key: string]: unknown;
}

export interface RisultatoValidazioneBackup {
  valido: boolean;
  errore?: string;
  versione: string;
  ente: string;
  dataEsportazione: string;
  collezioni: Record<string, RecordBackupConId[]>;
  conteggi: Record<string, number>;
  totaleRecord: number;
  allegatiEsterniCount: number;
  warning: string[];
}

export interface RigaDiffBackup {
  jsonKey: string;
  firestoreCollection: string;
  etichetta: string;
  attuale: number;
  nelBackup: number;
  diff: number;
}

export function validaBackupJson(raw: unknown): RisultatoValidazioneBackup {
  const vuoto: RisultatoValidazioneBackup = {
    valido: false,
    errore: 'Formato file JSON non valido.',
    versione: '',
    ente: '',
    dataEsportazione: '',
    collezioni: {},
    conteggi: {},
    totaleRecord: 0,
    allegatiEsterniCount: 0,
    warning: [],
  };

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return vuoto;
  }

  const obj = raw as Record<string, unknown>;
  const versione = typeof obj.versione === 'string' ? obj.versione.trim() : '';
  const ente = typeof obj.ente === 'string' ? obj.ente.trim() : 'Non specificato';
  const dataEsportazione = typeof obj.dataEsportazione === 'string' ? obj.dataEsportazione : '';

  if (!versione || (!versione.startsWith('2.') && !Array.isArray(obj.soci))) {
    return {
      ...vuoto,
      errore: `Versione backup "${versione || 'assente'}" non supportata. Sono compatibili i backup v2.x del gestionale.`,
    };
  }

  const warning: string[] = [];
  const collezioni: Record<string, RecordBackupConId[]> = {};
  const conteggi: Record<string, number> = {};
  let totaleRecord = 0;
  let allegatiEsterniCount = 0;

  for (const mappa of MAPPA_COLLEZIONI_BACKUP) {
    const val = obj[mappa.jsonKey];
    if (val === undefined || val === null) {
      collezioni[mappa.jsonKey] = [];
      conteggi[mappa.jsonKey] = 0;
      if (mappa.jsonKey === 'gdprRegistri' || mappa.jsonKey === 'preventiviRunts') {
        if (versione !== '2.6') {
          // silenzioso per retrocompatibilità v2.6
        }
      }
      continue;
    }

    if (!Array.isArray(val)) {
      return {
        ...vuoto,
        errore: `La sezione "${mappa.jsonKey}" non è un array valido.`,
      };
    }

    const puliti: RecordBackupConId[] = [];
    for (let idx = 0; idx < val.length; idx++) {
      const item = val[idx];
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        warning.push(`Elemento non valido saltato in "${mappa.etichetta}" (indice ${idx}).`);
        continue;
      }
      const rec = item as Record<string, unknown>;
      const id =
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : `restored_${mappa.firestoreCollection}_${idx}_${Date.now()}`;
      puliti.push({ ...rec, id });

      if (
        mappa.jsonKey === 'allegatiDocumenti' &&
        (rec.storageProvider === 'firebase_storage' || Boolean(rec.storagePath))
      ) {
        allegatiEsterniCount += 1;
      }
    }

    collezioni[mappa.jsonKey] = puliti;
    conteggi[mappa.jsonKey] = puliti.length;
    totaleRecord += puliti.length;
  }

  const isV26 = versione === '2.6';
  const isPreV28 = versione.startsWith('2.') && versione < '2.8';
  const isPreV29 = versione.startsWith('2.') && versione < '2.9';

  if (isV26) {
    warning.push(
      'Backup v2.6 rilevato: le nuove sezioni GDPR & Privacy e Preventivi RUNTS non sono presenti nel file e resteranno invariate.'
    );
  }
  if (isPreV28 && (conteggi.anagraficaEnte || 0) === 0) {
    warning.push(
      `Backup v${versione} rilevato: la sezione Anagrafica Ente & Firma Riutilizzabile non è presente nel file e resterà preservata anche in modalità Sovrascrivi.`
    );
  }
  if (isPreV29 && (conteggi.tirocini || 0) === 0) {
    warning.push(
      `Backup v${versione} rilevato: la sezione Tirocini & Convenzioni non è presente nel file e resterà preservata anche in modalità Sovrascrivi.`
    );
  }
  if (allegatiEsterniCount > 0) {
    warning.push(
      `${allegatiEsterniCount} file allegati risiedono su Firebase Storage esterno: il backup ripristina i collegamenti e i metadati, non i file binari remoti.`
    );
  }
  const rapportiIds = new Set(
    ((collezioni.rapportiIstituzionali as Record<string, unknown>[]) || [])
      .map((r) => (typeof r.id === 'string' ? r.id.trim() : ''))
      .filter(Boolean)
  );
  const tirociniOrfani = ((collezioni.tirocini as Record<string, unknown>[]) || []).filter((t) => {
    const rid = typeof t.rapportoId === 'string' ? t.rapportoId.trim() : '';
    return rid && !rapportiIds.has(rid);
  }).length;
  if (tirociniOrfani > 0) {
    warning.push(
      `${tirociniOrfani} tirocinio/i riferiscono un ID rapportoId assente in rapportiIstituzionali nel backup (verificare i collegamenti dopo il ripristino).`
    );
  }
  const tirociniIds = new Set(
    ((collezioni.tirocini as Record<string, unknown>[]) || [])
      .map((t) => (typeof t.id === 'string' ? t.id.trim() : ''))
      .filter(Boolean)
  );
  const contaTirocinioOrfani = (lista: Record<string, unknown>[] | undefined) =>
    (lista || []).filter((rec) => {
      const tid = typeof rec.tirocinioId === 'string' ? rec.tirocinioId.trim() : '';
      return tid && !tirociniIds.has(tid);
    }).length;
  const movTirocinioOrfani = contaTirocinioOrfani(collezioni.primanota as Record<string, unknown>[]);
  const fatTirocinioOrfani = contaTirocinioOrfani(collezioni.fatture as Record<string, unknown>[]);
  if (movTirocinioOrfani > 0 || fatTirocinioOrfani > 0) {
    warning.push(
      `Collegamenti tirocinioId orfani rilevati nel backup (${movTirocinioOrfani} movimenti Prima Nota, ${fatTirocinioOrfani} fatture). Verificare dopo il ripristino.`
    );
  }

  return {
    valido: true,
    versione,
    ente,
    dataEsportazione,
    collezioni,
    conteggi,
    totaleRecord,
    allegatiEsterniCount,
    warning,
  };
}

export function calcolaDiffBackup(
  conteggiAttuali: Record<string, number>,
  backup: RisultatoValidazioneBackup
): RigaDiffBackup[] {
  return MAPPA_COLLEZIONI_BACKUP.map((m) => {
    const attuale = conteggiAttuali[m.jsonKey] ?? 0;
    const nelBackup = backup.conteggi[m.jsonKey] ?? 0;
    return {
      jsonKey: m.jsonKey,
      firestoreCollection: m.firestoreCollection,
      etichetta: m.etichetta,
      attuale,
      nelBackup,
      diff: nelBackup - attuale,
    };
  });
}

const MAX_OPS_PER_BATCH = 400; // Margine sicuro sotto limite Firestore 500 ops/batch

function sanitizeDocBody(record: RecordBackupConId): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (k === 'id' || v === undefined) continue;
    body[k] = v;
  }
  return body;
}

export async function eseguiRipristinoBackup(
  backup: RisultatoValidazioneBackup,
  modalita: 'unisci' | 'sovrascrivi',
  onProgress?: (info: { fase: string; completate: number; totali: number }) => void
): Promise<{ scritti: number; eliminati: number; collezioniAggiornate: number }> {
  if (!backup.valido) {
    throw new Error(backup.errore || 'Backup non valido.');
  }

  const operazioniTotaliStimate =
    backup.totaleRecord + (modalita === 'sovrascrivi' ? backup.totaleRecord : 0);
  let completate = 0;
  let scritti = 0;
  let eliminati = 0;
  let collezioniAggiornate = 0;

  for (const mappa of MAPPA_COLLEZIONI_BACKUP) {
    const docsBackup = backup.collezioni[mappa.jsonKey] || [];
    const colRef = collection(db, mappa.firestoreCollection);

    if (modalita === 'sovrascrivi') {
      onProgress?.({
        fase: `Pulizia ${mappa.etichetta}...`,
        completate,
        totali: Math.max(1, operazioniTotaliStimate),
      });

      // In modalità sovrascrivi non cancelliamo collezioni introdotte in versioni successive al backup
      const saltoCollezioneNuovaV26 =
        backup.versione === '2.6' &&
        (mappa.jsonKey === 'gdprRegistri' || mappa.jsonKey === 'preventiviRunts') &&
        docsBackup.length === 0;
      const saltoAnagraficaPreV28 =
        backup.versione.startsWith('2.') &&
        backup.versione < '2.8' &&
        mappa.jsonKey === 'anagraficaEnte' &&
        docsBackup.length === 0;
      const saltoTirociniPreV29 =
        backup.versione.startsWith('2.') &&
        backup.versione < '2.9' &&
        mappa.jsonKey === 'tirocini' &&
        docsBackup.length === 0;

      if (!saltoCollezioneNuovaV26 && !saltoAnagraficaPreV28 && !saltoTirociniPreV29) {
        const snap = await getDocs(colRef);
        const idsDaEliminare = snap.docs.map((d) => d.id);
        for (let i = 0; i < idsDaEliminare.length; i += MAX_OPS_PER_BATCH) {
          const chunk = idsDaEliminare.slice(i, i + MAX_OPS_PER_BATCH);
          const batch = writeBatch(db);
          for (const docId of chunk) {
            batch.delete(doc(db, mappa.firestoreCollection, docId));
          }
          await batch.commit();
          eliminati += chunk.length;
        }
      }
    }

    if (docsBackup.length === 0) continue;

    onProgress?.({
      fase: `Ripristino ${mappa.etichetta} (${docsBackup.length})...`,
      completate,
      totali: Math.max(1, operazioniTotaliStimate),
    });

    for (let i = 0; i < docsBackup.length; i += MAX_OPS_PER_BATCH) {
      const chunk = docsBackup.slice(i, i + MAX_OPS_PER_BATCH);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const targetRef = doc(db, mappa.firestoreCollection, item.id);
        batch.set(targetRef, sanitizeDocBody(item), { merge: modalita === 'unisci' });
      }
      await batch.commit();
      scritti += chunk.length;
      completate += chunk.length;
      onProgress?.({
        fase: `Ripristino ${mappa.etichetta} (${Math.min(i + chunk.length, docsBackup.length)}/${docsBackup.length})...`,
        completate,
        totali: Math.max(1, operazioniTotaliStimate),
      });
    }

    collezioniAggiornate += 1;
  }

  return { scritti, eliminati, collezioniAggiornate };
}
