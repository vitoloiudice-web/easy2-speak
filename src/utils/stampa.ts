import { BRAND } from '../branding';
import { type AnagraficaEnte } from '../types';
import { generaPdfDaHtml } from './pdfHtmlEngine';
import { separaTitoloEDidascaliaPdf } from './pdfCore';

export type OrientamentoStampa = 'portrait' | 'landscape';

export interface OpzioniStampaDocumento {
  orientamento?: OrientamentoStampa;
  sottotitolo?: string;
  nomeEntePersonalizzato?: string;
  cfEntePersonalizzato?: string;
  anagraficaOverride?: AnagraficaEnte | null;
  stiliExtra?: string;
  mostraIntestazioneStandard?: boolean;
  notaFeq?: string;
  nomeFilePdf?: string;
}

export function calcolaEtichettaAnnoMese(dateList: Array<string | undefined | null>, annoFiltro?: string): string {
  const ymSet = new Set<string>();
  const ySet = new Set<string>();
  for (const raw of dateList) {
    const s = (raw || '').trim();
    if (/^\d{4}-\d{2}/.test(s)) {
      ymSet.add(s.slice(0, 7));
      ySet.add(s.slice(0, 4));
    } else if (/^\d{4}/.test(s)) {
      ySet.add(s.slice(0, 4));
    }
  }
  if (ymSet.size === 1) return Array.from(ymSet)[0];
  if (annoFiltro && annoFiltro !== 'tutti') return annoFiltro;
  if (ySet.size === 1) return Array.from(ySet)[0];
  return 'tutti';
}

let anagraficaEnteCorrente: AnagraficaEnte | null = null;

export function setAnagraficaEnteStampa(anagrafica: AnagraficaEnte | null): void {
  anagraficaEnteCorrente = anagrafica;
}

export function getAnagraficaEnteStampa(): AnagraficaEnte | null {
  return anagraficaEnteCorrente;
}

/**
 * Restituisce denominazione associazione con suffisso "ETS" se iscritta al RUNTS
 * (evitando duplicati se già presente nel testo).
 */
export function formatDenominazioneEnte(
  anagrafica?: Pick<AnagraficaEnte, 'denominazione' | 'iscrittaRunts'> | null,
  nomeFallback?: string
): string {
  const base = (anagrafica?.denominazione || nomeFallback || BRAND.nomeEnte).trim() || BRAND.nomeEnte;
  if (anagrafica?.iscrittaRunts && !/\bETS\b/i.test(base)) {
    return `${base} ETS`;
  }
  return base;
}

/**
 * Restituisce indirizzo completo della sede legale su una riga leggibile.
 */
export function formatIndirizzoSedeLegale(
  anagrafica?: Pick<
    AnagraficaEnte,
    'indirizzoSedeLegale' | 'capSedeLegale' | 'comuneSedeLegale' | 'provinciaSedeLegale'
  > | null
): string {
  if (!anagrafica) return '';
  const via = (anagrafica.indirizzoSedeLegale || '').trim();
  const cap = (anagrafica.capSedeLegale || '').trim();
  const comune = (anagrafica.comuneSedeLegale || '').trim();
  const prov = (anagrafica.provinciaSedeLegale || '').trim().toUpperCase();
  const loc = [cap, comune, prov ? `(${prov})` : ''].filter(Boolean).join(' ');
  return [via, loc].filter(Boolean).join(', ');
}

/**
 * Costruisce righe HTML compatte con i dati sociali sotto il nome associazione.
 */
export function creaRigheDatiSocialiHtml(params: {
  anagrafica?: AnagraficaEnte | null;
  cfOverride?: string;
}): string {
  const a = params.anagrafica ?? anagraficaEnteCorrente;
  const cf = (params.cfOverride ?? a?.codiceFiscale ?? BRAND.codiceFiscaleEnte ?? '').trim();
  const piva = (a?.partitaIva || '').trim();
  const repRunts = (a?.numeroRepertorioRunts || '').trim();
  const sede = formatIndirizzoSedeLegale(a);
  const email = (a?.email || '').trim();
  const telefono = (a?.telefono || '').trim();

  const righe: string[] = [];

  const rigaFiscale = [
    cf ? `C.F.: <strong>${escapeHtml(cf)}</strong>` : '',
    piva ? `P.IVA: <strong>${escapeHtml(piva)}</strong>` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (rigaFiscale) {
    righe.push(`<div>${rigaFiscale}</div>`);
  }

  if (a?.iscrittaRunts && repRunts) {
    righe.push(`<div>RUNTS rep.: ${escapeHtml(repRunts)}</div>`);
  }

  if (sede) {
    righe.push(`<div>Sede legale: ${escapeHtml(sede)}</div>`);
  }

  const rigaContatti = [
    email ? `${escapeHtml(email)}` : '',
    telefono ? `Tel. ${escapeHtml(telefono)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (rigaContatti) {
    righe.push(`<div>${rigaContatti}</div>`);
  }

  if (righe.length === 0) {
    return '<div class="pdf-dati-mancanti">Dati sociali da completare in Anagrafica Ente</div>';
  }

  return righe.join('');
}

/**
 * Restituisce data e ora corrente in formato italiano DD/MM/YYYY, HH:MM.
 */
export function formatDataOraStampa(data: Date = new Date()): string {
  const giorno = String(data.getDate()).padStart(2, '0');
  const mese = String(data.getMonth() + 1).padStart(2, '0');
  const anno = data.getFullYear();
  const ore = String(data.getHours()).padStart(2, '0');
  const minuti = String(data.getMinutes()).padStart(2, '0');
  return `${giorno}/${mese}/${anno}, ${ore}:${minuti}`;
}

export function getLogoUrlAssoluto(): string {
  if (typeof window === 'undefined') return BRAND.logoUrl;
  return `${window.location.origin}${BRAND.logoUrl}`;
}

function escapeCssContent(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

export function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Intestazione PDF a 3 colonne:
 * - sinistra: logo + Easy2Speak APS (in grassetto, + ETS se iscritta RUNTS) + dati sociali sotto
 * - centro: titolo del documento (+ sottotitolo) sempre centrato
 * - destra: data/ora + Fonte: E2S gestionale
 */
export function creaIntestazioneStampaHtml(params: {
  titoloDocumento: string;
  sottotitoloHtml?: string;
  nomeEnte?: string;
  cfEnte?: string;
  anagrafica?: AnagraficaEnte | null;
  dataOra?: string;
}): string {
  const anag = params.anagrafica !== undefined ? params.anagrafica : anagraficaEnteCorrente;
  const logoSrc = getLogoUrlAssoluto();
  const ente = formatDenominazioneEnte(anag, params.nomeEnte);
  const datiSocialiHtml = creaRigheDatiSocialiHtml({
    anagrafica: anag,
    cfOverride: params.cfEnte,
  });
  const dataOra = params.dataOra || formatDataOraStampa();
  const { titoloPrincipale, didascalie } = separaTitoloEDidascaliaPdf(params.titoloDocumento);

  return `
    <div class="pdf-letterhead">
      <div class="pdf-lh-left">
        <img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(ente)}" class="pdf-logo" />
        <div class="pdf-lh-brand">
          <div class="pdf-ente"><strong>${escapeHtml(ente)}</strong></div>
          <div class="pdf-dati-sociali">${datiSocialiHtml}</div>
        </div>
      </div>
      <div class="pdf-lh-center">
        <div class="pdf-doc-title">
          ${escapeHtml(titoloPrincipale)}
          ${didascalie.map((d) => `<div class="pdf-doc-title-caption">${escapeHtml(d)}</div>`).join('')}
        </div>
        ${params.sottotitoloHtml ? `<div class="pdf-doc-sub">${params.sottotitoloHtml}</div>` : ''}
      </div>
      <div class="pdf-lh-right">
        <div class="pdf-source">Fonte: <strong>${escapeHtml(BRAND.nomeApp)}</strong></div>
      </div>
    </div>
  `;
}

/**
 * Regole CSS @page condivise con data/ora in alto a destra,
 * fonte "E2S gestionale" in basso a sinistra e numerazione "Pagina X di Y" in basso a destra.
 */
function creaCssPagina(orientamento: OrientamentoStampa, dataOra: string, nomeEnte: string): string {
  const margini = orientamento === 'landscape' ? '15mm 11mm 15mm 11mm' : '16mm 12mm 16mm 12mm';
  const dataOraCss = escapeCssContent(dataOra);
  const fonteCss = escapeCssContent(`${BRAND.nomeApp} — ${nomeEnte}`);

  return `
    @page {
      size: A4 ${orientamento};
      margin: ${margini};
      @top-left { content: ""; }
      @top-center { content: ""; }
      @top-right {
        content: "${dataOraCss}";
        font-family: Arial, Helvetica, sans-serif;
        font-size: 8.5pt;
        color: #475569;
        vertical-align: bottom;
        padding-bottom: 3mm;
      }
      @bottom-left {
        content: "${fonteCss}";
        font-family: Arial, Helvetica, sans-serif;
        font-size: 8pt;
        color: #64748b;
        vertical-align: top;
        padding-top: 3mm;
      }
      @bottom-center { content: ""; }
      @bottom-right {
        content: "Pagina " counter(page) " di " counter(pages);
        font-family: Arial, Helvetica, sans-serif;
        font-size: 8.5pt;
        font-weight: bold;
        color: #334155;
        vertical-align: top;
        padding-top: 3mm;
      }
    }
  `;
}

/**
 * Genera e scarica un file .pdf binario vettoriale (pdfmake + font Roboto offline Unicode)
 * eliminando righe native browser (about:blank, 1/1) e dipendenze dalla casella "Intestazioni e piè di pagina".
 * Mantiene il motore iframe come fallback automatico in caso di errore imprevisto.
 */
export function stampaDocumentoHtml(
  titolo: string,
  corpoHtml: string,
  stiliExtraOrOpzioni: string | OpzioniStampaDocumento = {}
): boolean {
  if (typeof document === 'undefined') return false;

  const opts: OpzioniStampaDocumento =
    typeof stiliExtraOrOpzioni === 'string'
      ? { stiliExtra: stiliExtraOrOpzioni }
      : stiliExtraOrOpzioni;

  const orientamento: OrientamentoStampa = opts.orientamento || 'portrait';
  const dataOra = formatDataOraStampa();
  const anag = opts.anagraficaOverride !== undefined ? opts.anagraficaOverride : anagraficaEnteCorrente;
  const ente = formatDenominazioneEnte(anag, opts.nomeEntePersonalizzato);
  const sedeLegale = formatIndirizzoSedeLegale(anag);

  void generaPdfDaHtml({
    titolo,
    corpoHtml,
    orientamento,
    sottotitolo: opts.sottotitolo,
    denominazioneEnte: ente,
    anagrafica: anag,
    cfOverride: opts.cfEntePersonalizzato,
    sedeLegale,
    dataOra,
    notaFeq: opts.notaFeq,
    nomeFilePdf: opts.nomeFilePdf,
  }).catch((err) => {
    console.error('[E2S PDF] Fallback stampa iframe dopo errore generazione binaria:', err);
    stampaDocumentoHtmlViaIframe(titolo, corpoHtml, opts);
  });

  return true;
}

function stampaDocumentoHtmlViaIframe(
  titolo: string,
  corpoHtml: string,
  opts: OpzioniStampaDocumento = {}
): boolean {
  if (typeof document === 'undefined') return false;

  const orientamento: OrientamentoStampa = opts.orientamento || 'portrait';
  const dataOra = formatDataOraStampa();
  const anag = opts.anagraficaOverride !== undefined ? opts.anagraficaOverride : anagraficaEnteCorrente;
  const ente = formatDenominazioneEnte(anag, opts.nomeEntePersonalizzato);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const docIframe = win?.document;
  if (!win || !docIframe) {
    document.body.removeChild(iframe);
    return false;
  }

  const headerHtml = opts.mostraIntestazioneStandard
    ? creaIntestazioneStampaHtml({
        titoloDocumento: titolo,
        sottotitoloHtml: opts.sottotitolo,
        nomeEnte: opts.nomeEntePersonalizzato,
        cfEnte: opts.cfEntePersonalizzato,
        anagrafica: anag,
        dataOra,
      })
    : '';

  const html = `<!doctype html>
<html lang="it">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(titolo)} — ${escapeHtml(ente)} (${escapeHtml(BRAND.nomeApp)})</title>
    <style>
      ${creaCssPagina(orientamento, dataOra, ente)}
      * {
        box-sizing: border-box;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      html, body {
        margin: 0;
        padding: 0;
        font-family: Arial, Helvetica, sans-serif;
        color: #0f172a;
        background: #ffffff;
        font-size: ${orientamento === 'landscape' ? '10px' : '11.5px'};
        line-height: 1.45;
      }
      .pdf-letterhead {
        display: grid;
        grid-template-columns: ${
          orientamento === 'landscape'
            ? 'minmax(0, 1.35fr) minmax(0, 1.5fr) auto'
            : 'minmax(0, 1.2fr) minmax(0, 1.15fr) auto'
        };
        align-items: center;
        gap: ${orientamento === 'landscape' ? '14px' : '10px'};
        border-bottom: 2px solid #012169;
        padding-bottom: 9px;
        margin-bottom: 13px;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .pdf-lh-left {
        display: flex;
        align-items: flex-start;
        gap: 9px;
        min-width: 0;
      }
      .pdf-logo {
        height: ${orientamento === 'landscape' ? '40px' : '38px'};
        width: auto;
        max-width: ${orientamento === 'landscape' ? '92px' : '78px'};
        object-fit: contain;
        flex-shrink: 0;
        margin-top: 1px;
      }
      .pdf-lh-brand {
        min-width: 0;
      }
      .pdf-ente {
        font-size: ${orientamento === 'landscape' ? '12px' : '11.5px'};
        color: #012169;
        line-height: 1.2;
      }
      .pdf-ente strong {
        font-weight: 700;
      }
      .pdf-dati-sociali {
        font-size: ${orientamento === 'landscape' ? '8px' : '7.5px'};
        color: #475569;
        line-height: 1.32;
        margin-top: 2px;
        overflow-wrap: anywhere;
      }
      .pdf-dati-sociali strong {
        color: #334155;
      }
      .pdf-dati-mancanti {
        color: #94a3b8;
        font-style: italic;
      }
      .pdf-lh-center {
        text-align: center;
        min-width: 0;
        padding: 0 4px;
      }
      .pdf-doc-title {
        font-size: ${orientamento === 'landscape' ? '13.5px' : '12px'};
        font-weight: bold;
        color: #1E3A6D;
        text-transform: uppercase;
        letter-spacing: 0.2px;
        line-height: 1.22;
      }
      .pdf-doc-title-caption {
        font-size: 0.84em;
        margin-top: 1.5px;
        line-height: 1.2;
      }
      .pdf-doc-sub {
        font-size: ${orientamento === 'landscape' ? '9.2px' : '8.5px'};
        color: #475569;
        margin-top: 3px;
        line-height: 1.32;
      }
      .pdf-lh-right {
        text-align: right;
        flex-shrink: 0;
        white-space: nowrap;
        font-size: ${orientamento === 'landscape' ? '8.8px' : '8.2px'};
        color: #475569;
        line-height: 1.35;
      }
      .pdf-datetime {
        font-weight: bold;
        color: #334155;
        font-variant-numeric: tabular-nums;
      }
      .pdf-source {
        color: #64748b;
        margin-top: 2px;
      }
      .pdf-source strong {
        color: #012169;
      }
      .doc-box {
        border: 1.5px solid #1E3A6D;
        padding: 18px 20px;
        border-radius: 6px;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .doc-header {
        border-bottom: 1px solid #cbd5e1;
        padding-bottom: 10px;
        margin-bottom: 14px;
      }
      .doc-title { font-size: 14px; font-weight: bold; color: #1E3A6D; margin: 4px 0 0 0; }
      .doc-sub { font-size: 10.5px; color: #475569; margin-top: 2px; }
      .doc-amount { font-size: 16px; font-weight: bold; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 8px 14px; display: inline-block; margin: 10px 0; border-radius: 6px; }
      .doc-note { font-size: 10px; color: #475569; margin-top: 14px; border-top: 1px dashed #cbd5e1; padding-top: 8px; break-inside: avoid; }
      .doc-sign-row { margin-top: 28px; display: flex; justify-content: space-between; gap: 24px; font-size: 10.5px; break-inside: avoid; page-break-inside: avoid; }
      .doc-sign-col { flex: 1; }
      .doc-check { display: inline-block; width: 12px; height: 12px; border: 1px solid #334155; text-align: center; line-height: 11px; font-size: 10px; margin-right: 6px; font-weight: bold; }
      h1, h2, h3, .sec-title, .sec, .doc-sec, .turno-title {
        break-after: avoid;
        page-break-after: avoid;
      }
      h3.doc-sec, .sec-title {
        font-size: 10.5px;
        font-weight: bold;
        text-transform: uppercase;
        color: #1E3A6D;
        margin: 12px 0 5px 0;
        border-bottom: 1px solid #e2e8f0;
        padding-bottom: 2px;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 8px;
        margin-bottom: 10px;
        overflow-wrap: anywhere;
        word-wrap: break-word;
      }
      thead { display: table-header-group; }
      tfoot { display: table-footer-group; }
      tr, .box, .decl, .delibera, .turno-box, .totals, .sign, .signs, .sign-area, .pdf-card {
        break-inside: avoid;
        page-break-inside: avoid;
      }
      th, td {
        border: 1px solid #94a3b8;
        padding: 5px 7px;
        text-align: left;
        vertical-align: top;
      }
      th {
        background: #eef2f7;
        color: #012169;
        text-transform: uppercase;
        font-size: 9px;
        font-weight: bold;
        letter-spacing: 0.25px;
      }
      .pdf-box {
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        padding: 9px 11px;
        margin-bottom: 10px;
        background: #f8fafc;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .pdf-grid-2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px 14px;
      }
      .pdf-pre {
        white-space: pre-line;
      }
      .pdf-text-right { text-align: right; }
      .pdf-text-center { text-align: center; }
      .pdf-nowrap { white-space: nowrap; }
      .pdf-sign-row {
        margin-top: 26px;
        display: flex;
        justify-content: space-between;
        gap: 24px;
        font-size: 10.5px;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .pdf-sign-col { flex: 1; }
      .pdf-sign-right { text-align: right; }
      .pdf-empty { color: #64748b; font-style: italic; }
      .pdf-footer-meta {
        margin-top: 14px;
        padding-top: 6px;
        border-top: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        font-size: 8.5px;
        color: #64748b;
        break-inside: avoid;
      }
      ${opts.stiliExtra || ''}
    </style>
  </head>
  <body>
    ${headerHtml}
    ${corpoHtml}
  </body>
</html>`;

  docIframe.open();
  docIframe.write(html);
  docIframe.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1200);
  };

  const attesaImmagini = async () => {
    const imgs = Array.from(docIframe.images || []);
    if (imgs.length === 0) return;
    await Promise.race([
      Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
              })
        )
      ),
      new Promise<void>((resolve) => setTimeout(resolve, 600)),
    ]);
  };

  setTimeout(() => {
    attesaImmagini().finally(() => {
      try {
        win.focus();
        win.print();
      } finally {
        cleanup();
      }
    });
  }, 120);

  return true;
}

/**
 * Stampa la pagina corrente (es. Rendiconto Modello D RUNTS) iniettando regole @page dinamiche
 * con data/ora aggiornata in alto a destra, fonte "E2S gestionale" e "Pagina X di Y" in basso a destra.
 */
export function stampaPaginaCorrente(params?: {
  orientamento?: OrientamentoStampa;
  nomeEnte?: string;
}): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const orientamento = params?.orientamento || 'portrait';
  const nomeEnte = formatDenominazioneEnte(anagraficaEnteCorrente, params?.nomeEnte);
  const dataOra = formatDataOraStampa();

  const styleId = 'e2s-dynamic-print-page-style';
  document.getElementById(styleId)?.remove();

  const styleEl = document.createElement('style');
  styleEl.id = styleId;
  styleEl.textContent = `@media print { ${creaCssPagina(orientamento, dataOra, nomeEnte)} }`;
  document.head.appendChild(styleEl);

  const rimuovi = () => {
    document.getElementById(styleId)?.remove();
    window.removeEventListener('afterprint', rimuovi);
  };
  window.addEventListener('afterprint', rimuovi);
  setTimeout(() => window.print(), 40);
}
