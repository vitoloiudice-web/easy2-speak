import { collection, addDoc, getDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { type AllegatoDocumento } from '../types';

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
const MAX_DOCUMENTO_NON_IMMAGINE_BYTES = 700 * 1024; // 700 KB binari -> ~933 KB Base64 (< 1 MiB limite Firestore)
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

export function validaFileGiustificativo(
  file: File,
  estensioniConsentite: readonly string[] = ESTENSIONI_AMMESSE
): { valido: boolean; errore?: string } {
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
  } else {
    if (file.size > MAX_DOCUMENTO_NON_IMMAGINE_BYTES) {
      return {
        valido: false,
        errore: `Il file "${file.name}" pesa ${formatDimensioneFile(file.size)}. Sul piano gratuito senza Storage esterno il limite per PDF/Office/TXT/VCF è 700 KB (puoi comprimerlo o allegare una foto JPG/PNG che viene ottimizzata in automatico).`,
      };
    }
  }

  return { valido: true };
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

  let dataUrl = '';
  let mimeType = file.type || 'application/octet-stream';
  let dimensioneFinaleByte = file.size;

  if (isImmagine) {
    const comp = await comprimiImmagineDataUrl(file);
    dataUrl = comp.dataUrl;
    mimeType = comp.mimeType;
    dimensioneFinaleByte = comp.dimensioneFinaleByte;
  } else {
    dataUrl = await leggiComeDataURL(file);
  }

  // Controllo sicurezza assoluto sotto 1 MiB Firestore (1.048.576 byte)
  if (dataUrl.length > 980_000) {
    throw new Error(
      `Il file "${file.name}" codificato supera il limite tecnico di 1 MB di Firestore. Riduci la risoluzione o la dimensione del file.`
    );
  }

  const caricatoIl = new Date().toISOString();
  const docRef = await addDoc(collection(db, 'allegati_documenti'), {
    nomeFile: file.name,
    estensione: ext,
    mimeType,
    dimensioneByte: dimensioneFinaleByte,
    origine,
    caricatoIl,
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
  };
}

export async function apriScaricaGiustificativo(allegato: AllegatoDocumento): Promise<void> {
  if (!allegato.allegatoDocId) {
    throw new Error('Riferimento allegato non disponibile.');
  }

  const snap = await getDoc(doc(db, 'allegati_documenti', allegato.allegatoDocId));
  if (!snap.exists()) {
    throw new Error(`Allegato "${allegato.nomeFile}" non trovato in archivio.`);
  }

  const dataUrl = snap.data().dataUrl as string;
  if (!dataUrl) {
    throw new Error('Contenuto del file non disponibile.');
  }

  // Converte DataURL in Blob URL temporaneo per apertura o download pulito su tutti i browser
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = blobUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';

  // Immagini, PDF e TXT si aprono in anteprima; Office e VCF si scaricano direttamente
  const apribiliInline = ['jpg', 'jpeg', 'png', 'pdf', 'txt'];
  if (!apribiliInline.includes(allegato.estensione.toLowerCase())) {
    link.download = allegato.nomeFile;
  }

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

export async function eliminaGiustificativoFirestore(allegatoDocId?: string): Promise<void> {
  if (!allegatoDocId) return;
  try {
    await deleteDoc(doc(db, 'allegati_documenti', allegatoDocId));
  } catch (err) {
    console.warn('Allegato già rimosso o non trovato:', allegatoDocId, err);
  }
}