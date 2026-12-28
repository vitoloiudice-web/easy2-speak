import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { BRAND } from '../branding';
import { type AnagraficaEnte } from '../types';

export interface PdfMakeRuntime {
  createPdf: (docDef: TDocumentDefinitions) => {
    getBlob: () => Promise<Blob>;
    download?: (filename?: string) => Promise<void>;
  };
  addVirtualFileSystem?: (vfs: Record<string, string>) => void;
  addFonts?: (fonts: Record<string, unknown>) => void;
  vfs?: Record<string, string>;
  fonts?: Record<string, unknown>;
}

let pdfMakePromise: Promise<PdfMakeRuntime> | null = null;
let logoDataUrlCache: string | null | undefined = undefined;

export const COLORI_PDF = {
  bluLogo: '#012169',
  bluPrimario: '#1E3A6D',
  testo: '#0f172a',
  testoSecondario: '#334155',
  testoMuted: '#475569',
  testoChiaro: '#64748b',
  testoPlaceholder: '#94a3b8',
  bordo: '#94a3b8',
  bordoChiaro: '#cbd5e1',
  bordoSoft: '#e2e8f0',
  sfondoHeader: '#eef2f7',
  sfondoBox: '#f8fafc',
  sfondoBadge: '#f1f5f9',
  verde: '#1B7A54',
  verdeSfondo: '#ecfdf5',
  verdeBordo: '#a7f3d0',
  rosso: '#991b1b',
  rossoSfondo: '#fef2f2',
  rossoBordo: '#fecaca',
  ambra: '#92400e',
  ambraSfondo: '#fffbeb',
  ambraBordo: '#f59e0b',
  bluSoftSfondo: '#eff6ff',
  bluSoftBordo: '#bfdbfe',
  indaco: '#312e81',
  indacoSfondo: '#eef2ff',
  indacoBordo: '#c7d2fe',
} as const;

export function sanitizzaTestoPdf(input: string): string {
  return (input || '')
    .replace(/\u00A0/g, ' ')
    .replace(/\u2192/g, '->')
    .replace(/\u2713/g, 'X')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function creaNomeFilePdf(titolo: string, data: Date = new Date()): string {
  const iso = [
    data.getFullYear(),
    String(data.getMonth() + 1).padStart(2, '0'),
    String(data.getDate()).padStart(2, '0'),
  ].join('-');
  const slug = (titolo || 'documento')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `E2S_${slug || 'Documento'}_${iso}.pdf`;
}

export function sanitizzaNomeFilePdf(nomeFile: string): string {
  const pulito = (nomeFile || 'documento.pdf')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const base = pulito || 'documento';
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

export async function caricaPdfMake(): Promise<PdfMakeRuntime> {
  if (pdfMakePromise) return pdfMakePromise;
  pdfMakePromise = (async () => {
    const pmMod = (await import('pdfmake/build/pdfmake')) as unknown as {
      default?: PdfMakeRuntime;
    } & PdfMakeRuntime;
    const vfsMod = (await import('pdfmake/build/vfs_fonts')) as unknown as {
      default?: Record<string, string>;
      pdfMake?: { vfs?: Record<string, string> };
    } & Record<string, string>;

    const pm: PdfMakeRuntime =
      typeof pmMod.createPdf === 'function' ? pmMod : (pmMod.default as PdfMakeRuntime);
    if (!pm || typeof pm.createPdf !== 'function') {
      throw new Error('Impossibile inizializzare il motore PDF (pdfmake).');
    }

    const vfsCandidate =
      vfsMod.default && typeof vfsMod.default === 'object'
        ? vfsMod.default
        : vfsMod.pdfMake?.vfs
          ? vfsMod.pdfMake.vfs
          : vfsMod;

    if (typeof pm.addVirtualFileSystem === 'function') {
      pm.addVirtualFileSystem(vfsCandidate as Record<string, string>);
    } else {
      pm.vfs = vfsCandidate as Record<string, string>;
    }

    if (typeof pm.addFonts === 'function') {
      pm.addFonts({
        Roboto: {
          normal: 'Roboto-Regular.ttf',
          bold: 'Roboto-Medium.ttf',
          italics: 'Roboto-Italic.ttf',
          bolditalics: 'Roboto-MediumItalic.ttf',
        },
      });
    }
    return pm;
  })();

  try {
    return await pdfMakePromise;
  } catch (err) {
    pdfMakePromise = null;
    throw err;
  }
}

export async function caricaLogoDataUrl(): Promise<string | null> {
  if (logoDataUrlCache !== undefined) return logoDataUrlCache;
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    logoDataUrlCache = null;
    return null;
  }
  try {
    const url = `${window.location.origin}${BRAND.logoUrl}`;
    const res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) {
      logoDataUrlCache = null;
      return null;
    }
    const blob = await res.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    logoDataUrlCache = dataUrl;
    return dataUrl;
  } catch {
    logoDataUrlCache = null;
    return null;
  }
}

export function salvaBlobPdf(blob: Blob, nomeFile: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeFile;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function parsePlainTextWithBoldFromHtml(html: string): Content[] {
  if (!html) return [];
  if (typeof DOMParser === 'undefined') {
    return [{ text: sanitizzaTestoPdf(html.replace(/<[^>]+>/g, '')) }];
  }
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild || doc.body;
  const spans: Content[] = [];
  const walk = (node: Node, bold: boolean, italic: boolean) => {
    if (node.nodeType === 3) {
      const t = sanitizzaTestoPdf(node.textContent || '');
      if (t) spans.push({ text: t, bold, italics: italic });
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') {
      spans.push({ text: '\n' });
      return;
    }
    const nextBold = bold || tag === 'strong' || tag === 'b';
    const nextItalic = italic || tag === 'em' || tag === 'i';
    el.childNodes.forEach((child) => walk(child, nextBold, nextItalic));
  };
  root.childNodes.forEach((child) => walk(child, false, false));
  return spans;
}

export function creaDatiSocialiPdfStack(params: {
  anagrafica?: AnagraficaEnte | null;
  cfOverride?: string;
  sedeLegale: string;
}): Content[] {
  const a = params.anagrafica;
  const cf = (params.cfOverride ?? a?.codiceFiscale ?? BRAND.codiceFiscaleEnte ?? '').trim();
  const piva = (a?.partitaIva || '').trim();
  const repRunts = (a?.numeroRepertorioRunts || '').trim();
  const email = (a?.email || '').trim();
  const telefono = (a?.telefono || '').trim();

  const righe: Content[] = [];
  if (cf || piva) {
    const parts: Content[] = [];
    if (cf) parts.push('C.F.: ', { text: sanitizzaTestoPdf(cf), bold: true, color: COLORI_PDF.testoSecondario });
    if (cf && piva) parts.push(' · ');
    if (piva) parts.push('P.IVA: ', { text: sanitizzaTestoPdf(piva), bold: true, color: COLORI_PDF.testoSecondario });
    righe.push({ text: parts, fontSize: 6.4, color: COLORI_PDF.testoMuted, lineHeight: 1.2 });
  }
  if (a?.iscrittaRunts && repRunts) {
    righe.push({
      text: `RUNTS rep.: ${sanitizzaTestoPdf(repRunts)}`,
      fontSize: 6.4,
      color: COLORI_PDF.testoMuted,
      lineHeight: 1.2,
    });
  }
  if (params.sedeLegale) {
    righe.push({
      text: `Sede legale: ${sanitizzaTestoPdf(params.sedeLegale)}`,
      fontSize: 6.4,
      color: COLORI_PDF.testoMuted,
      lineHeight: 1.2,
    });
  }
  const contatti = [email, telefono ? `Tel. ${telefono}` : ''].filter(Boolean).join(' · ');
  if (contatti) {
    righe.push({
      text: sanitizzaTestoPdf(contatti),
      fontSize: 6.4,
      color: COLORI_PDF.testoMuted,
      lineHeight: 1.2,
    });
  }
  if (righe.length === 0) {
    righe.push({
      text: 'Dati sociali da completare in Anagrafica Ente',
      fontSize: 6.4,
      italics: true,
      color: COLORI_PDF.testoPlaceholder,
      lineHeight: 1.2,
    });
  }
  return righe;
}

export interface TitoloPdfScomposto {
  titoloPrincipale: string;
  didascalie: string[];
}

/**
 * Separa il titolo principale da eventuali didascalie finali tra parentesi "(...)",
 * rimuovendo eventuali trattini separatori ("-", "–", "—") che le precedono.
 * Esempio: "Titolo - (Didascalia)" -> { titoloPrincipale: "Titolo", didascalie: ["(Didascalia)"] }.
 */
export function separaTitoloEDidascaliaPdf(titolo: string): TitoloPdfScomposto {
  const pulito = (titolo || '').replace(/\s+/g, ' ').trim();
  if (!pulito) return { titoloPrincipale: '', didascalie: [] };

  let resto = pulito;
  const didascalie: string[] = [];

  while (resto.endsWith(')')) {
    let depth = 0;
    let openIdx = -1;
    for (let i = resto.length - 1; i >= 0; i--) {
      const ch = resto[i];
      if (ch === ')') depth++;
      else if (ch === '(') {
        depth--;
        if (depth === 0) {
          openIdx = i;
          break;
        }
      }
    }
    if (openIdx <= 0) break;

    const blocco = resto.slice(openIdx).trim();
    const prima = resto.slice(0, openIdx).replace(/[\s\-–—]+$/, '').trim();
    if (!prima) break;

    didascalie.unshift(blocco);
    resto = prima;
  }

  return {
    titoloPrincipale: resto,
    didascalie,
  };
}

/**
 * Testata istituzionale a 3 colonne (sinistra: logo + nome grassetto [+ ETS] + dati sociali;
 * centro: titolo sempre centrato + eventuali didascalie tra parentesi a capo + sottotitolo; destra: Fonte: E2S gestionale).
 * Data e orario compaiono SOLO nel margine @top-right su ogni pagina (zero duplicazioni).
 */
export function creaIntestazionePdfMake(params: {
  orientamento: 'portrait' | 'landscape';
  logoDataUrl: string | null;
  denominazioneEnte: string;
  titoloDocumento: string;
  sottotitoloHtml?: string;
  anagrafica?: AnagraficaEnte | null;
  cfOverride?: string;
  sedeLegale: string;
}): Content {
  const isLandscape = params.orientamento === 'landscape';
  const datiSociali = creaDatiSocialiPdfStack({
    anagrafica: params.anagrafica,
    cfOverride: params.cfOverride,
    sedeLegale: params.sedeLegale,
  });

  const leftBrandStack: Content[] = [
    {
      text: sanitizzaTestoPdf(params.denominazioneEnte),
      bold: true,
      fontSize: isLandscape ? 10.2 : 9.5,
      color: COLORI_PDF.bluLogo,
      margin: [0, 0, 0, 1.5],
      lineHeight: 1.15,
    },
    ...datiSociali,
  ];

  const leftCell: Content = params.logoDataUrl
    ? {
        columns: [
          {
            image: params.logoDataUrl,
            fit: isLandscape ? [62, 30] : [54, 27],
            width: isLandscape ? 64 : 56,
            margin: [0, 1, 6, 0],
          },
          {
            stack: leftBrandStack,
            width: '*',
          },
        ],
        columnGap: 6,
      }
    : { stack: leftBrandStack };

  const { titoloPrincipale, didascalie } = separaTitoloEDidascaliaPdf(params.titoloDocumento);

  const centerStack: Content[] = [
    {
      text: sanitizzaTestoPdf(titoloPrincipale).toUpperCase(),
      bold: true,
      fontSize: isLandscape ? 11 : 9.8,
      color: COLORI_PDF.bluPrimario,
      alignment: 'center',
      lineHeight: 1.18,
    },
    ...didascalie.map(
      (d): Content => ({
        text: sanitizzaTestoPdf(d).toUpperCase(),
        bold: true,
        fontSize: isLandscape ? 9.2 : 8.2,
        color: COLORI_PDF.bluPrimario,
        alignment: 'center',
        margin: [0, 1.5, 0, 0],
        lineHeight: 1.18,
      })
    ),
  ];
  if (params.sottotitoloHtml) {
    centerStack.push({
      text: parsePlainTextWithBoldFromHtml(params.sottotitoloHtml),
      fontSize: isLandscape ? 7.6 : 7.2,
      color: COLORI_PDF.testoMuted,
      alignment: 'center',
      margin: [0, 2.5, 0, 0],
      lineHeight: 1.25,
    });
  }

  return {
    table: {
      widths: isLandscape ? ['34%', '50%', '16%'] : ['37%', '46%', '17%'],
      body: [
        [
          { stack: [leftCell], margin: [0, 0, 4, 6], border: [false, false, false, true] },
          { stack: centerStack, margin: [3, 0, 3, 6], border: [false, false, false, true] },
          {
            stack: [
              {
                text: [
                  { text: 'Fonte:\n', color: COLORI_PDF.testoChiaro, fontSize: 6.8 },
                  { text: BRAND.nomeApp, bold: true, color: COLORI_PDF.bluLogo, fontSize: 7.4 },
                ],
                alignment: 'right',
                lineHeight: 1.22,
              },
            ],
            margin: [4, 2, 0, 6],
            border: [false, false, false, true],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: (i) => (i === 1 ? 1.4 : 0),
      vLineWidth: () => 0,
      hLineColor: () => COLORI_PDF.bluLogo,
      paddingLeft: () => 0,
      paddingRight: () => 0,
      paddingTop: () => 0,
      paddingBottom: () => 0,
    },
    margin: [0, 0, 0, 10],
  };
}

export function creaHeaderFooterPdfMake(params: {
  orientamento: 'portrait' | 'landscape';
  dataOra: string;
  denominazioneEnte: string;
}): Pick<TDocumentDefinitions, 'header' | 'footer'> {
  const marginX = params.orientamento === 'landscape' ? 30 : 34;
  return {
    header: () => ({
      text: sanitizzaTestoPdf(params.dataOra),
      alignment: 'right',
      bold: true,
      fontSize: 7.5,
      color: COLORI_PDF.testoMuted,
      margin: [marginX, 14, marginX, 0],
    }),
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        {
          text: `${BRAND.nomeApp} — ${sanitizzaTestoPdf(params.denominazioneEnte)}`,
          fontSize: 7.2,
          color: COLORI_PDF.testoChiaro,
          alignment: 'left',
        },
        {
          text: `Pagina ${currentPage} di ${pageCount}`,
          fontSize: 7.5,
          bold: true,
          color: COLORI_PDF.testoSecondario,
          alignment: 'right',
        },
      ],
      margin: [marginX, 6, marginX, 0],
    }),
  };
}

export function isSlotFirmaLegaleRappresentante(testoSlot: string): boolean {
  const norm = (testoSlot || '').replace(/\s+/g, ' ').trim();
  if (!norm) return false;
  // Esclusioni tassative: firme di terzi/richiedente/segretario/metadati
  if (
    /richiedente|segretario|data e firma|luogo e data|pagina vidimata|redatto il/i.test(norm)
  ) {
    return false;
  }
  return /(presidente|legale rappresentante|titolare del trattamento|tesoriere|responsabile\s*\/\s*presidente)/i.test(
    norm
  );
}

export function creaNotaFeqPdfMake(testoNota: string): Content {
  return {
    table: {
      widths: ['*'],
      body: [
        [
          {
            text: [
              { text: 'Nota firma elettronica (CAD / eIDAS / CTS): ', bold: true, color: COLORI_PDF.bluPrimario },
              { text: sanitizzaTestoPdf(testoNota), color: COLORI_PDF.testoMuted },
            ],
            fontSize: 6.6,
            lineHeight: 1.28,
            fillColor: COLORI_PDF.sfondoBox,
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0.5,
      vLineWidth: () => 0.5,
      hLineColor: () => COLORI_PDF.bordoChiaro,
      vLineColor: () => COLORI_PDF.bordoChiaro,
      paddingLeft: () => 7,
      paddingRight: () => 7,
      paddingTop: () => 4.5,
      paddingBottom: () => 4.5,
    },
    margin: [0, 10, 0, 2],
    unbreakable: true,
  };
}

export async function generaEScaricaPdf(
  docDef: TDocumentDefinitions,
  nomeFile: string
): Promise<Blob> {
  const pdfMake = await caricaPdfMake();
  const blob = await pdfMake.createPdf(docDef).getBlob();
  salvaBlobPdf(blob, nomeFile);
  return blob;
}
