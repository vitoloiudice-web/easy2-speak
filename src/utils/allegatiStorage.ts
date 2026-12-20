import { collection, addDoc, getDoc, deleteDoc, doc } from 'firebase/firestore';
import { ref as storageRef, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { db, storage } from '../firebase';
import { type AllegatoDocumento, type StorageProviderAllegato } from '../types';

export const ESTENSIONI_AMMESSE = [
  'jpg',
  'jpeg',
  'png',
  'txt',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'vcf',
  'pdf',
] as const;

export const ESTENSIONI_COSTITUZIONE_STATUTO = [
  'doc',
  'docx',
  'xls',
  'xlsx',
  'vcf',
  'txt',
  'pdf',
  'jpg',
  'jpeg',
  'png',
] as const;

export const ACCEPT_ATTRIBUTO_INPUT =
  '.jpg,.jpeg,.png,.txt,.doc,.docx,.xls,.xlsx,.vcf,.pdf,image/jpeg,image/png,text/plain,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/vcard,text/x-vcard';

export const ACCEPT_COSTITUZIONE_STATUTO =
  '.doc,.docx,.xls,.xlsx,.vcf,.txt,.pdf,.jpg,.jpeg,.png,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/vcard,text/x-vcard,text/plain,application/pdf,image/jpeg,image/png';

const ESTENSIONI_IMMAGINE = ['jpg', 'jpeg', 'png'];
export const MAX_FIRESTORE_BASE64_BYTES = 700 * 1024; // <= 700 KB -> salvataggio diretto Firestore Base64 (< 1 MiB)
export const MAX_STORAGE_BYTES = 10 * 1024 * 1024; // fino a 10 MB via Firebase Storage
const MAX_IMMAGINE_INGRESSO_BYTES = 15 * 1024 * 1024; // 15 MB foto originale prima della compressione

export function estraiEstensione(nomeFile: string): string {
  const parti = nomeFile.toLowerCase().trim().split('.');
  return parti.length > 1 ? parti[parti.length - 1] : '';
}

export function formatDimensioneFile(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function determinaProviderAllegato(dimensioneByte: number): StorageProviderAllegato {
  return dimensioneByte > MAX_FIRESTORE_BASE64_BYTES ? 'firebase_storage' : 'firestore_base64';
}

export function sanitizzaNomeFileStorage(nomeFile: string): string {
  return nomeFile
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 120);
}

export function validaFileGiustificativo(
  file: File,
  estensioniConsentite: readonly string[] = ESTENSIONI_AMMESSE
): { valido: boolean; errore?: string; providerStimato?: StorageProviderAllegato } {
  const ext = estraiEstensione(file.name);
  if (!estensioniConsentite.includes(ext)) {
    return {
      valido: false,
      errore: `Formato ".${ext || 'sconosciuto'}" non consentito per "${file.name}". Formati ammessi: ${estensioniConsentite.join(', ')}.`,
    };
  }
  if (file.size <= 0) {
    return { valido: false, errore: `Il file "${file.name}" risulta vuoto (0 byte).` };
  }

  const isImmagine = ESTENSIONI_IMMAGINE.includes(ext);
  if (isImmagine) {
    if (file.size > MAX_IMMAGINE_INGRESSO_BYTES) {
      return {
        valido: false,
        errore: `L'immagine "${file.name}" supera i 15 MB (${formatDimensioneFile(file.size)}).`,
      };
    }
    return { valido: true, providerStimato: 'firestore_base64' };
  }

  if (file.size > MAX_STORAGE_BYTES) {
    return {
      valido: false,
      errore: `Il file "${file.name}" pesa ${formatDimensioneFile(file.size)}. Il limite massimo consentito è 10 MB.`,
    };
  }

  return {
    valido: true,
    providerStimato: determinaProviderAllegato(file.size),
  };
}

function leggiComeDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Impossibile leggere il file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function comprimiImmagineDataUrl(
  file: File,
  maxLatoPx = 1400,
  qualitaJpeg = 0.78
): Promise<{ dataUrl: string; mimeType: string; dimensioneFinaleByte: number }> {
  return new Promise((resolve, reject) => {
    const urlOggetto = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(urlOggetto);
      let { width, height } = img;
      if (width > maxLatoPx || height > maxLatoPx) {
        if (width >= height) {
          height = Math.round((height * maxLatoPx) / width);
          width = maxLatoPx;
        } else {
          width = Math.round((width * maxLatoPx) / height);
          height = maxLatoPx;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Errore contesto grafico durante la compressione immagine.'));
        return;
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      const dataUrl = canvas.toDataURL('image/jpeg', qualitaJpeg);
      const base64Parte = dataUrl.split(',')[1] || '';
      const dimensioneFinaleByte = Math.round((base64Parte.length * 3) / 4);

      resolve({
        dataUrl,
        mimeType: 'image/jpeg',
        dimensioneFinaleByte,
      });
    };

    img.onerror = () => {
      URL.revokeObjectURL(urlOggetto);
      reject(new Error(`Impossibile elaborare l'immagine "${file.name}".`));
    };

    img.src = urlOggetto;
  });
}

async function caricaSuFirebaseStorage(
  fileOrBlob: Blob,
  nomeFile: string,
  mimeType: string,
  origine: string
): Promise<{ storagePath: string; downloadUrl: string }> {
  const safeName = sanitizzaNomeFileStorage(nomeFile);
  const path = `allegati/${origine}/${Date.now()}_${safeName}`;
  const fileRef = storageRef(storage, path);

  try {
    await uploadBytes(fileRef, fileOrBlob, { contentType: mimeType });
    const downloadUrl = await getDownloadURL(fileRef);
    return { storagePath: path, downloadUrl };
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
      throw new Error(
        `Upload Firebase Storage bloccato dai permessi (${code}). Verifica che Firebase Storage sia attivo e consenta scrittura agli utenti autenticati, oppure comprimi "${nomeFile}" sotto 700 KB.`
      );
    }
    throw new Error(
      `Impossibile caricare "${nomeFile}" su Firebase Storage (${err?.message || 'servizio non attivo o offline'}). Per salvare offline/Base64 riduci il file sotto 700 KB.`
    );
  }
}

export async function salvaGiustificativoFirestore(
  file: File,
  origine = 'rimborsi_spese',
  estensioniConsentite: readonly string[] = ESTENSIONI_AMMESSE
): Promise<AllegatoDocumento> {
  const check = validaFileGiustificativo(file, estensioniConsentite);
  if (!check.valido) {
    throw new Error(check.errore);
  }

  const ext = estraiEstensione(file.name);
  const isImmagine = ESTENSIONI_IMMAGINE.includes(ext);
  const caricatoIl = new Date().toISOString();

  let dataUrl = '';
  let mimeType = file.type || 'application/octet-stream';
  let dimensioneFinaleByte = file.size;
  let blobPerStorage: Blob | null = null;

  if (isImmagine) {
    const comp = await comprimiImmagineDataUrl(file);
    dataUrl = comp.dataUrl;
    mimeType = comp.mimeType;
    dimensioneFinaleByte = comp.dimensioneFinaleByte;
    if (dataUrl.length > 980_000) {
      const res = await fetch(dataUrl);
      blobPerStorage = await res.blob();
    }
  } else if (file.size <= MAX_FIRESTORE_BASE64_BYTES) {
    dataUrl = await leggiComeDataURL(file);
    if (dataUrl.length > 980_000) {
      blobPerStorage = file;
    }
  } else {
    blobPerStorage = file;
  }

  // Percorso B: file pesante (> 700 KB o > 980k char Base64) -> Firebase Storage + metadati in Firestore
  if (blobPerStorage) {
    const { storagePath, downloadUrl } = await caricaSuFirebaseStorage(
      blobPerStorage,
      file.name,
      mimeType,
      origine
    );

    const docRef = await addDoc(collection(db, 'allegati_documenti'), {
      nomeFile: file.name,
      estensione: ext,
      mimeType,
      dimensioneByte: dimensioneFinaleByte,
      origine,
      caricatoIl,
      storageProvider: 'firebase_storage',
      storagePath,
      downloadUrl,
    });

    return {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      allegatoDocId: docRef.id,
      nomeFile: file.name,
      estensione: ext,
      mimeType,
      dimensioneByte: dimensioneFinaleByte,
      caricatoIl,
      storageProvider: 'firebase_storage',
      storagePath,
      downloadUrl,
    };
  }

  // Percorso A: <= 700 KB -> Firestore Base64 (retrocompatibile e offline-first)
  const docRef = await addDoc(collection(db, 'allegati_documenti'), {
    nomeFile: file.name,
    estensione: ext,
    mimeType,
    dimensioneByte: dimensioneFinaleByte,
    origine,
    caricatoIl,
    storageProvider: 'firestore_base64',
    dataUrl,
  });

  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    allegatoDocId: docRef.id,
    nomeFile: file.name,
    estensione: ext,
    mimeType,
    dimensioneByte: dimensioneFinaleByte,
    caricatoIl,
    storageProvider: 'firestore_base64',
  };
}

export async function apriScaricaGiustificativo(allegato: AllegatoDocumento): Promise<void> {
  if (!allegato.allegatoDocId && !allegato.downloadUrl) {
    throw new Error('Riferimento allegato non disponibile.');
  }

  const apribiliInline = ['jpg', 'jpeg', 'png', 'pdf', 'txt'];
  const apriLinkDiretto = (url: string) => {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    if (!apribiliInline.includes(allegato.estensione.toLowerCase())) {
      link.download = allegato.nomeFile;
    }
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (allegato.storageProvider === 'firebase_storage' && allegato.downloadUrl) {
    apriLinkDiretto(allegato.downloadUrl);
    return;
  }

  const snap = await getDoc(doc(db, 'allegati_documenti', allegato.allegatoDocId));
  if (!snap.exists()) {
    throw new Error(`Allegato "${allegato.nomeFile}" non trovato in archivio.`);
  }

  const dati = snap.data() as {
    dataUrl?: string;
    downloadUrl?: string;
    storagePath?: string;
    storageProvider?: StorageProviderAllegato;
  };

  if (dati.storageProvider === 'firebase_storage' || (!dati.dataUrl && (dati.downloadUrl || dati.storagePath))) {
    const url = dati.downloadUrl
      ? dati.downloadUrl
      : await getDownloadURL(storageRef(storage, dati.storagePath!));
    apriLinkDiretto(url);
    return;
  }

  const dataUrl = dati.dataUrl;
  if (!dataUrl) {
    throw new Error('Contenuto del file non disponibile.');
  }

  // Converte DataURL in Blob URL temporaneo per apertura o download pulito su tutti i browser
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);

  apriLinkDiretto(blobUrl);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

export async function eliminaGiustificativoFirestore(allegatoDocId?: string): Promise<void> {
  if (!allegatoDocId) return;
  try {
    const docRef = doc(db, 'allegati_documenti', allegatoDocId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const storagePath = snap.data().storagePath as string | undefined;
      if (storagePath) {
        try {
          await deleteObject(storageRef(storage, storagePath));
        } catch (errStorage) {
          console.warn('File Firebase Storage già rimosso:', storagePath, errStorage);
        }
      }
    }
    await deleteDoc(docRef);
  } catch (err) {
    console.warn('Allegato già rimosso o non trovato:', allegatoDocId, err);
  }
}