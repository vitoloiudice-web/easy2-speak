import type { Alignment, Content, ContentText, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import { BRAND } from '../branding';
import { type AnagraficaEnte } from '../types';
import {
  COLORI_PDF,
  creaHeaderFooterPdfMake,
  creaIntestazionePdfMake,
  creaNomeFilePdf,
  creaNotaFeqPdfMake,
  generaEScaricaPdf,
  caricaLogoDataUrl,
  isSlotFirmaLegaleRappresentante,
  sanitizzaNomeFilePdf,
  sanitizzaTestoPdf,
} from './pdfCore';

interface TextRunStyle {
  bold?: boolean;
  italics?: boolean;
  color?: string;
  fontSize?: number;
  background?: string;
  underline?: boolean;
}

const CHECKBOX_VUOTO_SVG = `<svg width="9" height="9" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg"><rect x="0.8" y="0.8" width="10.4" height="10.4" rx="1" fill="#ffffff" stroke="#334155" stroke-width="1.2"/></svg>`;
const CHECKBOX_SPUNTATO_SVG = `<svg width="9" height="9" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg"><rect x="0.8" y="0.8" width="10.4" height="10.4" rx="1" fill="#eef2f7" stroke="#012169" stroke-width="1.2"/><path d="M2.6 6.2L5 8.6L9.4 3.4" fill="none" stroke="#012169" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function parseInlineStyle(styleAttr: string | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (!styleAttr) return map;
  for (const part of styleAttr.split(';')) {
    const idx = part.indexOf(':');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (key && val) map[key] = val;
  }
  return map;
}

function parsePxToPt(val: string | undefined, fallback?: number): number | undefined {
  if (!val) return fallback;
  const m = val.match(/([\d.]+)\s*(px|pt)?/i);
  if (!m) return fallback;
  const num = parseFloat(m[1]);
  if (!Number.isFinite(num)) return fallback;
  const unit = (m[2] || 'px').toLowerCase();
  return unit === 'pt' ? num : Number((num * 0.78).toFixed(2));
}

function getAlignment(el: Element, inherited?: Alignment): Alignment | undefined {
  if (el.classList.contains('pdf-text-right') || el.classList.contains('pdf-sign-right')) return 'right';
  if (el.classList.contains('pdf-text-center')) return 'center';
  const st = parseInlineStyle(el.getAttribute('style'));
  const ta = st['text-align']?.toLowerCase();
  if (ta === 'right' || ta === 'center' || ta === 'left' || ta === 'justify') return ta;
  return inherited;
}

function hasClass(el: Element, cls: string): boolean {
  return el.classList.contains(cls);
}

function parseInlineRuns(
  node: Node,
  style: TextRunStyle,
  preserveNewlines: boolean,
  out: Array<Content | string>
): void {
  if (node.nodeType === 3) {
    let txt = sanitizzaTestoPdf(node.textContent || '');
    if (!preserveNewlines) {
      txt = txt.replace(/\s+/g, ' ');
    }
    if (!txt) return;
    const hasStyle =
      style.bold || style.italics || style.color || style.fontSize || style.background || style.underline;
    if (!hasStyle) {
      out.push(txt);
    } else {
      out.push({
        text: txt,
        ...(style.bold ? { bold: true } : {}),
        ...(style.italics ? { italics: true } : {}),
        ...(style.color ? { color: style.color } : {}),
        ...(style.fontSize ? { fontSize: style.fontSize } : {}),
        ...(style.background ? { background: style.background } : {}),
        ...(style.underline ? { decoration: 'underline' } : {}),
      });
    }
    return;
  }
  if (node.nodeType !== 1) return;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') {
    out.push('\n');
    return;
  }

  // Checkbox marker in Domanda Ammissione GDPR
  if (hasClass(el, 'doc-check')) {
    const raw = (el.textContent || '').trim();
    const checked = raw.includes('✓') || raw.toLowerCase() === 'x';
    out.push(checked ? '[✓] ' : '[  ] ');
    return;
  }

  const st = parseInlineStyle(el.getAttribute('style'));
  const nextStyle: TextRunStyle = { ...style };
  if (tag === 'strong' || tag === 'b' || st['font-weight'] === 'bold' || Number(st['font-weight']) >= 600) {
    nextStyle.bold = true;
  }
  if (tag === 'em' || tag === 'i' || hasClass(el, 'pdf-empty')) {
    nextStyle.italics = true;
  }
  if (hasClass(el, 'pdf-empty')) {
    nextStyle.color = COLORI_PDF.testoChiaro;
  }
  if (st.color) nextStyle.color = st.color;
  if (st['font-size']) nextStyle.fontSize = parsePxToPt(st['font-size'], nextStyle.fontSize);

  el.childNodes.forEach((child) => parseInlineRuns(child, nextStyle, preserveNewlines, out));
}

function buildTextContent(
  el: Element,
  baseStyle: TextRunStyle,
  alignment: Alignment | undefined,
  preserveNewlines: boolean,
  margin?: [number, number, number, number]
): ContentText {
  const runs: Array<Content | string> = [];
  el.childNodes.forEach((child) => parseInlineRuns(child, baseStyle, preserveNewlines, runs));

  // Trim leading/trailing whitespace-only fragments when not preformatted
  if (!preserveNewlines && runs.length > 0) {
    const first = runs[0];
    if (typeof first === 'string') {
      runs[0] = first.replace(/^\s+/, '');
    } else if (typeof (first as { text?: unknown }).text === 'string') {
      (first as { text: string }).text = (first as { text: string }).text.replace(/^\s+/, '');
    }
    const last = runs[runs.length - 1];
    if (typeof last === 'string') {
      runs[runs.length - 1] = last.replace(/\s+$/, '');
    } else if (typeof (last as { text?: unknown }).text === 'string') {
      (last as { text: string }).text = (last as { text: string }).text.replace(/\s+$/, '');
    }
  }

  return {
    text: runs as unknown as string,
    ...(alignment ? { alignment } : {}),
    ...(baseStyle.fontSize ? { fontSize: baseStyle.fontSize } : {}),
    ...(baseStyle.color ? { color: baseStyle.color } : {}),
    ...(baseStyle.bold ? { bold: true } : {}),
    ...(baseStyle.italics ? { italics: true } : {}),
    ...(margin ? { margin } : {}),
    lineHeight: 1.32,
  };
}

function isSimpleInlineOnly(el: Element): boolean {
  const blockTags = new Set([
    'div',
    'p',
    'table',
    'ul',
    'ol',
    'h1',
    'h2',
    'h3',
    'h4',
    'section',
    'article',
  ]);
  for (const child of Array.from(el.children)) {
    if (blockTags.has(child.tagName.toLowerCase())) return false;
    if (hasClass(child, 'doc-check')) return false;
  }
  return true;
}

function parseCheckboxParagraph(el: Element, baseStyle: TextRunStyle): Content | null {
  if (!el.querySelector('.doc-check')) return null;
  // Split lines by <br> keeping each checkbox line crisp with vector SVG icon
  const lines: Array<{ checked: boolean; rest: Array<Content | string> }> = [];
  let current: { checked: boolean; rest: Array<Content | string> } | null = null;

  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 1) {
      const cEl = child as Element;
      const tag = cEl.tagName.toLowerCase();
      if (tag === 'br') {
        if (current) {
          lines.push(current);
          current = null;
        }
        continue;
      }
      if (hasClass(cEl, 'doc-check')) {
        if (current) lines.push(current);
        const raw = (cEl.textContent || '').trim();
        current = {
          checked: raw.includes('✓') || raw.toLowerCase() === 'x',
          rest: [],
        };
        continue;
      }
    }
    if (!current) current = { checked: false, rest: [] };
    parseInlineRuns(child, baseStyle, false, current.rest);
  }
  if (current) lines.push(current);

  const stack: Content[] = lines.map((ln) => ({
    columns: [
      {
        svg: ln.checked ? CHECKBOX_SPUNTATO_SVG : CHECKBOX_VUOTO_SVG,
        width: 12,
        margin: [0, 1, 0, 0],
      },
      {
        text: ln.rest as unknown as string,
        fontSize: baseStyle.fontSize,
        color: baseStyle.color,
        lineHeight: 1.28,
        width: '*',
      },
    ],
    columnGap: 4,
    margin: [0, 0, 0, 3],
  }));

  return { stack, margin: [0, 5, 0, 5] };
}

function parseTableElement(
  tableEl: Element,
  defaultFontSize: number,
  attachedTopBar = false
): Content {
  const theadRows = Array.from(tableEl.querySelectorAll(':scope > thead > tr'));
  const tbodyRows = Array.from(tableEl.querySelectorAll(':scope > tbody > tr'));
  const tfootRows = Array.from(tableEl.querySelectorAll(':scope > tfoot > tr'));
  const fallbackRows =
    theadRows.length === 0 && tbodyRows.length === 0 && tfootRows.length === 0
      ? Array.from(tableEl.querySelectorAll(':scope > tr'))
      : [];

  const allHeaderRows = theadRows;
  const allBodyRows = [...tbodyRows, ...fallbackRows, ...tfootRows];

  // Determine column count and percentage widths from header row
  let colCount = 0;
  const rawWidths: Array<number | null> = [];
  const firstRefRow = allHeaderRows[0] || allBodyRows[0];
  if (firstRefRow) {
    for (const cell of Array.from(firstRefRow.children)) {
      const colspan = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);
      const st = parseInlineStyle(cell.getAttribute('style'));
      const wStr = st.width || '';
      const pctMatch = wStr.match(/([\d.]+)\s*%/);
      const pctVal = pctMatch ? parseFloat(pctMatch[1]) : null;
      for (let i = 0; i < colspan; i++) {
        rawWidths.push(pctVal !== null ? pctVal / colspan : null);
      }
      colCount += colspan;
    }
  }
  if (colCount === 0) colCount = 1;

  let widths: Array<string | number>;
  const knownSum = rawWidths.reduce<number>((acc, w) => acc + (w ?? 0), 0);
  const unknownCount = rawWidths.filter((w) => w === null).length;
  if (unknownCount === 0 && knownSum > 0) {
    widths = rawWidths.map((w) => `${(((w ?? 0) / knownSum) * 100).toFixed(2)}%`);
  } else if (knownSum > 0 && unknownCount > 0 && knownSum < 100) {
    const share = (100 - knownSum) / unknownCount;
    widths = rawWidths.map((w) => `${(w ?? share).toFixed(2)}%`);
  } else {
    widths = Array(colCount).fill('*');
  }

  const body: TableCell[][] = [];
  const tableFontSize = Math.max(6.8, defaultFontSize - 0.8);

  const convertRow = (tr: Element, isHeader: boolean): TableCell[] => {
    const cells = Array.from(tr.children).filter(
      (c) => c.tagName.toLowerCase() === 'th' || c.tagName.toLowerCase() === 'td'
    );
    const outRow: TableCell[] = [];
    for (const cell of cells) {
      const colspan = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);
      const rowspan = Math.max(1, parseInt(cell.getAttribute('rowspan') || '1', 10) || 1);
      const align = getAlignment(cell, isHeader ? 'left' : undefined);
      const st = parseInlineStyle(cell.getAttribute('style'));
      const isEmptyMsg = hasClass(cell, 'pdf-empty');
      const isNoWrap = hasClass(cell, 'pdf-nowrap');

      const runs: Array<Content | string> = [];
      cell.childNodes.forEach((child) =>
        parseInlineRuns(
          child,
          {
            bold: isHeader,
            italics: isEmptyMsg,
            color: isHeader ? COLORI_PDF.bluLogo : isEmptyMsg ? COLORI_PDF.testoChiaro : COLORI_PDF.testo,
            fontSize: isHeader ? Math.max(6.6, tableFontSize - 0.4) : tableFontSize,
          },
          false,
          runs
        )
      );

      // Clean extra spaces in header/cells
      const rawTextCheck = runs
        .map((r) => (typeof r === 'string' ? r : (r as { text?: string }).text || ''))
        .join('')
        .trim();

      const minHeightPad = st.height && parseFloat(st.height) >= 20 ? 9 : 3.5;

      const pdfCell: TableCell = {
        text: (isHeader
          ? rawTextCheck.toUpperCase()
          : (runs as unknown as string)) as unknown as string,
        ...(colspan > 1 ? { colSpan: colspan } : {}),
        ...(rowspan > 1 ? { rowSpan: rowspan } : {}),
        ...(align ? { alignment: align } : {}),
        ...(isHeader ? { fillColor: COLORI_PDF.sfondoHeader, bold: true, color: COLORI_PDF.bluLogo, fontSize: Math.max(6.6, tableFontSize - 0.4) } : {}),
        ...(isEmptyMsg ? { italics: true, color: COLORI_PDF.testoChiaro } : {}),
        ...(isNoWrap ? { noWrap: true } : {}),
        margin: [0, 1, 0, minHeightPad > 4 ? minHeightPad - 2 : 1],
        lineHeight: 1.25,
      };
      outRow.push(pdfCell);
      for (let i = 1; i < colspan; i++) {
        outRow.push({});
      }
    }
    while (outRow.length < colCount) outRow.push({ text: '' });
    return outRow.slice(0, colCount);
  };

  for (const tr of allHeaderRows) body.push(convertRow(tr, true));
  for (const tr of allBodyRows) body.push(convertRow(tr, false));

  if (body.length === 0) {
    body.push([{ text: '', colSpan: colCount }, ...Array(Math.max(0, colCount - 1)).fill({})]);
  }

  return {
    table: {
      headerRows: allHeaderRows.length,
      dontBreakRows: true,
      widths,
      body,
    },
    layout: {
      hLineWidth: () => 0.5,
      vLineWidth: () => 0.5,
      hLineColor: () => COLORI_PDF.bordo,
      vLineColor: () => COLORI_PDF.bordo,
      paddingLeft: () => 4.5,
      paddingRight: () => 4.5,
      paddingTop: () => 3,
      paddingBottom: () => 3,
    },
    margin: [0, attachedTopBar ? 0 : 4, 0, 7],
  };
}

function parseSignatureRow(
  el: Element,
  baseFontSize: number,
  anagrafica?: AnagraficaEnte | null
): Content {
  const cols = Array.from(el.children).filter(
    (c) => hasClass(c, 'pdf-sign-col') || hasClass(c, 'doc-sign-col') || c.tagName.toLowerCase() === 'div'
  );
  if (cols.length === 0) return { text: '' };

  const usaImmagineFirma = Boolean(
    anagrafica?.applicaFirmaSuPdf && anagrafica?.firmaGraficaDataUrl
  );
  const nomeFirmatario = (anagrafica?.nomeCognomePresidente || '').trim();

  return {
    columns: cols.map((c) => {
      const align = getAlignment(c, 'left') || 'left';
      const testoSlot = (c.textContent || '').replace(/\s+/g, ' ').trim();
      const matchPresidente = isSlotFirmaLegaleRappresentante(testoSlot);

      if (matchPresidente && (usaImmagineFirma || nomeFirmatario)) {
        const etichettaPulita = sanitizzaTestoPdf(testoSlot.replace(/_+/g, '').trim());
        const stackFirma: Content[] = [
          {
            text: etichettaPulita,
            bold: true,
            fontSize: Math.max(7.2, baseFontSize - 0.5),
            color: COLORI_PDF.testoSecondario,
            alignment: align,
            margin: [0, 0, 0, usaImmagineFirma ? 2 : 12],
          },
        ];
        if (usaImmagineFirma && anagrafica?.firmaGraficaDataUrl) {
          stackFirma.push({
            image: anagrafica.firmaGraficaDataUrl,
            fit: [118, 34],
            alignment: align,
            margin: [0, 0, 0, 1],
          });
        }
        stackFirma.push({
          text: '___________________________',
          fontSize: Math.max(7, baseFontSize - 0.8),
          color: COLORI_PDF.testoMuted,
          alignment: align,
        });
        if (nomeFirmatario) {
          stackFirma.push({
            text: sanitizzaTestoPdf(nomeFirmatario),
            fontSize: Math.max(6.8, baseFontSize - 1),
            color: COLORI_PDF.testoMuted,
            alignment: align,
            margin: [0, 1.5, 0, 0],
          });
        }
        return { stack: stackFirma, width: '*' };
      }

      return {
        ...buildTextContent(
          c,
          { fontSize: Math.max(7.2, baseFontSize - 0.5), color: COLORI_PDF.testoSecondario },
          align,
          false
        ),
        width: '*',
      };
    }),
    columnGap: 18,
    margin: [0, 18, 0, 4],
    unbreakable: true,
  };
}

function parseFooterMeta(el: Element, baseFontSize: number): Content {
  const children = Array.from(el.children);
  return {
    table: {
      widths: children.map(() => '*'),
      body: [
        children.map((c, idx) => ({
          ...buildTextContent(
            c,
            { fontSize: Math.max(6.8, baseFontSize - 1), color: COLORI_PDF.testoChiaro },
            idx === children.length - 1 ? 'right' : 'left',
            false
          ),
          border: [false, true, false, false],
        })),
      ],
    },
    layout: {
      hLineWidth: (i) => (i === 0 ? 0.5 : 0),
      vLineWidth: () => 0,
      hLineColor: () => COLORI_PDF.bordoSoft,
      paddingLeft: () => 0,
      paddingRight: () => 0,
      paddingTop: () => 4,
      paddingBottom: () => 0,
    },
    margin: [0, 10, 0, 0],
    unbreakable: true,
  };
}

function wrapInBox(
  inner: Content[],
  opts: {
    fillColor?: string;
    borderColor: string;
    borderWidth: number;
    paddingX?: number;
    paddingY?: number;
    marginBottom?: number;
    marginTop?: number;
    unbreakable?: boolean;
  }
): Content {
  return {
    table: {
      widths: ['*'],
      body: [
        [
          {
            stack: inner.length > 0 ? inner : [{ text: '' }],
            ...(opts.fillColor ? { fillColor: opts.fillColor } : {}),
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => opts.borderWidth,
      vLineWidth: () => opts.borderWidth,
      hLineColor: () => opts.borderColor,
      vLineColor: () => opts.borderColor,
      paddingLeft: () => opts.paddingX ?? 9,
      paddingRight: () => opts.paddingX ?? 9,
      paddingTop: () => opts.paddingY ?? 7,
      paddingBottom: () => opts.paddingY ?? 7,
    },
    margin: [0, opts.marginTop ?? 0, 0, opts.marginBottom ?? 8],
    ...(opts.unbreakable !== undefined ? { unbreakable: opts.unbreakable } : {}),
  };
}

function parseElements(
  nodes: NodeListOf<ChildNode> | Element[],
  baseFontSize: number,
  inheritedAlign?: Alignment,
  anagrafica?: AnagraficaEnte | null
): Content[] {
  const result: Content[] = [];
  for (const node of Array.from(nodes)) {
    if (node.nodeType === 3) {
      const t = sanitizzaTestoPdf((node.textContent || '').replace(/\s+/g, ' ')).trim();
      if (t) {
        result.push({
          text: t,
          fontSize: baseFontSize,
          color: COLORI_PDF.testo,
          ...(inheritedAlign ? { alignment: inheritedAlign } : {}),
          margin: [0, 0, 0, 3],
          lineHeight: 1.32,
        });
      }
      continue;
    }
    if (node.nodeType !== 1) continue;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    const st = parseInlineStyle(el.getAttribute('style'));
    const align = getAlignment(el, inheritedAlign);
    const localFontSize = parsePxToPt(st['font-size'], baseFontSize) ?? baseFontSize;

    // 1. Section headers
    if (hasClass(el, 'sec-title') || hasClass(el, 'doc-sec') || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      const txt = sanitizzaTestoPdf((el.textContent || '').replace(/\s+/g, ' ').trim()).toUpperCase();
      result.push({
        stack: [
          {
            text: txt,
            bold: true,
            fontSize: Math.max(7.6, localFontSize - 0.1),
            color: COLORI_PDF.bluPrimario,
            margin: [0, st['margin-top'] === '0' || st['margin-top'] === '0px' ? 0 : 8, 0, 2],
          },
          {
            canvas: [
              {
                type: 'line',
                x1: 0,
                y1: 0,
                x2: 520,
                y2: 0,
                lineWidth: 0.5,
                lineColor: COLORI_PDF.bordoSoft,
              },
            ],
            margin: [0, 0, 0, 4],
          },
        ],
        // Keep section title together with following block
        margin: [0, 0, 0, 0],
      });
      continue;
    }

    // 2. Signature row
    if (hasClass(el, 'pdf-sign-row') || hasClass(el, 'doc-sign-row')) {
      result.push(parseSignatureRow(el, baseFontSize, anagrafica));
      continue;
    }

    // 3. Footer meta strip
    if (hasClass(el, 'pdf-footer-meta')) {
      result.push(parseFooterMeta(el, baseFontSize));
      continue;
    }

    // 4. Amount badge
    if (hasClass(el, 'doc-amount')) {
      result.push({
        table: {
          widths: ['auto'],
          body: [
            [
              {
                text: sanitizzaTestoPdf((el.textContent || '').replace(/\s+/g, ' ').trim()),
                bold: true,
                fontSize: localFontSize + 2.5,
                color: COLORI_PDF.testo,
                fillColor: COLORI_PDF.sfondoBadge,
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.7,
          vLineWidth: () => 0.7,
          hLineColor: () => COLORI_PDF.bordoChiaro,
          vLineColor: () => COLORI_PDF.bordoChiaro,
          paddingLeft: () => 10,
          paddingRight: () => 10,
          paddingTop: () => 6,
          paddingBottom: () => 6,
        },
        margin: [0, 6, 0, 8],
        unbreakable: true,
      });
      continue;
    }

    // 5. Note footer (dashed top rule)
    if (hasClass(el, 'doc-note')) {
      result.push({
        table: {
          widths: ['*'],
          body: [
            [
              {
                ...buildTextContent(
                  el,
                  { fontSize: Math.max(7.2, baseFontSize - 1), color: COLORI_PDF.testoMuted },
                  align,
                  false
                ),
                border: [false, true, false, false],
              },
            ],
          ],
        },
        layout: {
          hLineWidth: (i) => (i === 0 ? 0.6 : 0),
          vLineWidth: () => 0,
          hLineColor: () => COLORI_PDF.bordoChiaro,
          hLineStyle: () => ({ dash: { length: 3, space: 2 } }),
          paddingLeft: () => 0,
          paddingRight: () => 0,
          paddingTop: () => 6,
          paddingBottom: () => 0,
        },
        margin: [0, 10, 0, 2],
        unbreakable: true,
      });
      continue;
    }

    // 6. Document box (.doc-box)
    if (hasClass(el, 'doc-box')) {
      const inner = parseElements(el.childNodes, baseFontSize, align, anagrafica);
      result.push(
        wrapInBox(inner, {
          borderColor: COLORI_PDF.bluPrimario,
          borderWidth: 1.2,
          paddingX: 13,
          paddingY: 11,
          marginBottom: 8,
          unbreakable: true,
        })
      );
      continue;
    }

    // 7. Turno box (.turno-box: title bar + attached table)
    if (hasClass(el, 'turno-box')) {
      const turnoParts: Content[] = [];
      for (const ch of Array.from(el.children)) {
        if (hasClass(ch, 'turno-title')) {
          turnoParts.push({
            table: {
              widths: ['*'],
              body: [
                [
                  {
                    ...buildTextContent(
                      ch,
                      { fontSize: Math.max(7.4, baseFontSize - 0.3), color: COLORI_PDF.bluLogo },
                      'left',
                      false
                    ),
                    fillColor: COLORI_PDF.sfondoHeader,
                  },
                ],
              ],
            },
            layout: {
              hLineWidth: (i) => (i === 0 ? 0.5 : 0),
              vLineWidth: () => 0.5,
              hLineColor: () => COLORI_PDF.bordo,
              vLineColor: () => COLORI_PDF.bordo,
              paddingLeft: () => 6,
              paddingRight: () => 6,
              paddingTop: () => 4,
              paddingBottom: () => 4,
            },
            margin: [0, 0, 0, 0],
          });
        } else if (ch.tagName.toLowerCase() === 'table') {
          turnoParts.push(parseTableElement(ch, baseFontSize, true));
        } else {
          turnoParts.push(...parseElements([ch], baseFontSize, align));
        }
      }
      result.push({ stack: turnoParts, margin: [0, 0, 0, 8], unbreakable: true });
      continue;
    }

    // 8. PDF box (.pdf-box, optionally .pdf-grid-2 or .delibera)
    if (hasClass(el, 'pdf-box')) {
      if (hasClass(el, 'pdf-grid-2')) {
        const items = Array.from(el.children);
        const rows: TableCell[][] = [];
        for (let i = 0; i < items.length; i += 2) {
          const left = items[i];
          const right = items[i + 1];
          rows.push([
            buildTextContent(
              left,
              { fontSize: localFontSize, color: COLORI_PDF.testo },
              'left',
              false
            ) as TableCell,
            right
              ? (buildTextContent(
                  right,
                  { fontSize: localFontSize, color: COLORI_PDF.testo },
                  'left',
                  false
                ) as TableCell)
              : { text: '' },
          ]);
        }
        result.push(
          wrapInBox(
            [
              {
                table: { widths: ['50%', '50%'], body: rows },
                layout: {
                  hLineWidth: () => 0,
                  vLineWidth: () => 0,
                  paddingLeft: (i) => (i === 0 ? 0 : 8),
                  paddingRight: (i) => (i === 0 ? 8 : 0),
                  paddingTop: () => 1.5,
                  paddingBottom: () => 1.5,
                },
              },
            ],
            {
              fillColor: COLORI_PDF.sfondoBox,
              borderColor: COLORI_PDF.bordoChiaro,
              borderWidth: 0.7,
              paddingX: 9,
              paddingY: 7,
              marginBottom: 8,
              unbreakable: true,
            }
          )
        );
      } else {
        const inner = parseElements(el.childNodes, localFontSize, align);
        result.push(
          wrapInBox(inner, {
            fillColor: COLORI_PDF.sfondoBox,
            borderColor: COLORI_PDF.bordoChiaro,
            borderWidth: 0.7,
            paddingX: 9,
            paddingY: 7,
            marginTop: st['margin-top'] ? parsePxToPt(st['margin-top'], 0) : 0,
            marginBottom: 8,
            unbreakable: true,
          })
        );
      }
      continue;
    }

    // 9. Declaration box (.decl)
    if (hasClass(el, 'decl')) {
      const inner = parseElements(el.childNodes, Math.max(7, localFontSize), align);
      result.push(
        wrapInBox(inner, {
          fillColor: '#ffffff',
          borderColor: COLORI_PDF.bordo,
          borderWidth: 0.7,
          paddingX: 9,
          paddingY: 7,
          marginBottom: 8,
          unbreakable: true,
        })
      );
      continue;
    }

    // 10. Pro-Forma amber callout banner
    if (st.background && st.background.toLowerCase().includes('#fffbeb')) {
      const inner = parseElements(el.childNodes, localFontSize, align);
      result.push(
        wrapInBox(inner, {
          fillColor: COLORI_PDF.ambraSfondo,
          borderColor: COLORI_PDF.ambraBordo,
          borderWidth: 0.8,
          paddingX: 9,
          paddingY: 6,
          marginBottom: 8,
          unbreakable: true,
        })
      );
      continue;
    }

    // 11. Tables
    if (tag === 'table') {
      result.push(parseTableElement(el, baseFontSize, false));
      continue;
    }

    // 12. Lists (ul / ol)
    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.querySelectorAll(':scope > li')).map((li) =>
        buildTextContent(li, { fontSize: localFontSize, color: COLORI_PDF.testo }, align, false)
      );
      result.push({
        ...(tag === 'ul' ? { ul: items } : { ol: items }),
        fontSize: localFontSize,
        margin: [6, 2, 0, 4],
      } as Content);
      continue;
    }

    // 13. Preformatted multiline text (.pdf-pre)
    if (hasClass(el, 'pdf-pre')) {
      result.push(
        buildTextContent(
          el,
          { fontSize: localFontSize, color: st.color || COLORI_PDF.testo },
          align,
          true,
          [0, 1, 0, 5]
        )
      );
      continue;
    }

    // 14. Empty state div/p
    if (hasClass(el, 'pdf-empty')) {
      result.push({
        text: sanitizzaTestoPdf((el.textContent || '').trim()),
        italics: true,
        color: COLORI_PDF.testoChiaro,
        fontSize: localFontSize,
        margin: [0, 2, 0, 5],
      });
      continue;
    }

    // 15. Paragraphs & generic divs
    if (tag === 'p' || tag === 'div') {
      const checkboxBlock = parseCheckboxParagraph(el, {
        fontSize: localFontSize,
        color: st.color || COLORI_PDF.testo,
      });
      if (checkboxBlock) {
        result.push(checkboxBlock);
        continue;
      }

      if (isSimpleInlineOnly(el)) {
        const marginTop = st['margin-top'] ? parsePxToPt(st['margin-top'], 0) ?? 0 : 0;
        const marginBottom = tag === 'p' ? 5 : 2;
        result.push(
          buildTextContent(
            el,
            {
              fontSize: localFontSize,
              color: st.color || COLORI_PDF.testo,
              bold: st['font-weight'] === 'bold' || Number(st['font-weight']) >= 600,
            },
            align,
            false,
            [0, marginTop, 0, marginBottom]
          )
        );
      } else {
        result.push(...parseElements(el.childNodes, localFontSize, align));
      }
      continue;
    }

    // Fallback
    if (el.childNodes.length > 0) {
      result.push(...parseElements(el.childNodes, localFontSize, align));
    }
  }
  return result;
}

export async function generaPdfDaHtml(params: {
  titolo: string;
  corpoHtml: string;
  orientamento: 'portrait' | 'landscape';
  sottotitolo?: string;
  denominazioneEnte: string;
  anagrafica?: AnagraficaEnte | null;
  cfOverride?: string;
  sedeLegale: string;
  dataOra: string;
  notaFeq?: string;
  nomeFilePdf?: string;
}): Promise<Blob> {
  const isLandscape = params.orientamento === 'landscape';
  const baseFontSize = isLandscape ? 7.8 : 8.5;

  const logoDataUrl = await caricaLogoDataUrl();
  const parsedDoc = new DOMParser().parseFromString(`<div>${params.corpoHtml}</div>`, 'text/html');
  const root = parsedDoc.body.firstElementChild || parsedDoc.body;
  const bodyContent = parseElements(root.childNodes, baseFontSize, undefined, params.anagrafica);
  if (params.notaFeq && params.anagrafica?.mostraDicituraFeq !== false) {
    bodyContent.push(creaNotaFeqPdfMake(params.notaFeq));
  }

  const marginX = isLandscape ? 30 : 34;
  const headerNode = creaIntestazionePdfMake({
    orientamento: params.orientamento,
    logoDataUrl,
    denominazioneEnte: params.denominazioneEnte,
    titoloDocumento: params.titolo,
    sottotitoloHtml: params.sottotitolo,
    anagrafica: params.anagrafica,
    cfOverride: params.cfOverride,
    sedeLegale: params.sedeLegale,
  });

  // Dynamically stretch .sec-title hairline rule to exact printable width
  const printableWidth = isLandscape ? 841.89 - marginX * 2 : 595.28 - marginX * 2;
  const adjustRules = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(adjustRules);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (Array.isArray(obj.canvas)) {
      for (const item of obj.canvas as Array<Record<string, unknown>>) {
        if (item.type === 'line' && item.x2 === 520) {
          item.x2 = printableWidth;
        }
      }
    }
    if (Array.isArray(obj.stack)) obj.stack.forEach(adjustRules);
    if (Array.isArray(obj.columns)) obj.columns.forEach(adjustRules);
    if (obj.table && typeof obj.table === 'object') {
      const tb = obj.table as { body?: unknown[][] };
      if (Array.isArray(tb.body)) {
        for (const r of tb.body) {
          if (Array.isArray(r)) r.forEach(adjustRules);
        }
      }
    }
  };
  adjustRules(bodyContent);

  const docDef: TDocumentDefinitions = {
    pageSize: 'A4',
    pageOrientation: params.orientamento,
    pageMargins: [marginX, 34, marginX, 34],
    info: {
      title: sanitizzaTestoPdf(`${params.titolo} — ${params.denominazioneEnte}`),
      author: `${BRAND.nomeApp} — ${params.denominazioneEnte}`,
      creator: BRAND.nomeApp,
      producer: BRAND.nomeApp,
    },
    defaultStyle: {
      font: 'Roboto',
      fontSize: baseFontSize,
      color: COLORI_PDF.testo,
      lineHeight: 1.3,
    },
    ...creaHeaderFooterPdfMake({
      orientamento: params.orientamento,
      dataOra: params.dataOra,
      denominazioneEnte: params.denominazioneEnte,
    }),
    content: [headerNode, ...bodyContent],
  };

  const fileName = params.nomeFilePdf
    ? sanitizzaNomeFilePdf(params.nomeFilePdf)
    : creaNomeFilePdf(params.titolo);
  return generaEScaricaPdf(docDef, fileName);
}
