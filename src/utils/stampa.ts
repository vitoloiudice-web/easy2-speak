/**
 * Utility di stampa HTML sicura basata su iframe nascosto same-origin.
 * Evita popup blocker e window.open negli ambienti iframe / PWA.
 */
export function stampaDocumentoHtml(titolo: string, corpoHtml: string, stiliExtra = ''): boolean {
  if (typeof document === 'undefined') return false;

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

  const html = `<!doctype html>
<html lang="it">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(titolo)}</title>
    <style>
      @page { size: A4 portrait; margin: 16mm; }
      body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 12px; line-height: 1.5; margin: 0; }
      .doc-box { border: 1.5px solid #1E3A6D; padding: 24px; border-radius: 6px; }
      .doc-header { border-bottom: 1px solid #cbd5e1; padding-bottom: 10px; margin-bottom: 16px; }
      .doc-title { font-size: 15px; font-weight: bold; color: #1E3A6D; margin: 4px 0 0 0; }
      .doc-sub { font-size: 11px; color: #475569; margin-top: 2px; }
      .doc-amount { font-size: 18px; font-weight: bold; background: #f1f5f9; padding: 8px 14px; display: inline-block; margin: 12px 0; border-radius: 6px; }
      .doc-note { font-size: 10.5px; color: #475569; margin-top: 18px; border-top: 1px dashed #cbd5e1; padding-top: 10px; }
      .doc-sign-row { margin-top: 34px; display: flex; justify-content: space-between; gap: 24px; font-size: 11px; }
      .doc-sign-col { flex: 1; }
      .doc-check { display: inline-block; width: 12px; height: 12px; border: 1px solid #334155; text-align: center; line-height: 11px; font-size: 10px; margin-right: 6px; font-weight: bold; }
      h3.doc-sec { font-size: 11.5px; text-transform: uppercase; color: #1E3A6D; margin: 14px 0 6px 0; border-bottom: 1px solid #e2e8f0; padding-bottom: 2px; }
      ${stiliExtra}
    </style>
  </head>
  <body>${corpoHtml}</body>
</html>`;

  docIframe.open();
  docIframe.write(html);
  docIframe.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  setTimeout(() => {
    try {
      win.focus();
      win.print();
    } finally {
      cleanup();
    }
  }, 150);

  return true;
}

export function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
