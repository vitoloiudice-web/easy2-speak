import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import { BRAND } from '../branding';
import {
  type AnagraficaEnte,
  type MovimentoPrimaNota,
  type RapportoIstituzionale,
  VOCI_RUNTS_ENTRATE,
  VOCI_RUNTS_USCITE,
} from '../types';
import {
  ETICHETTE_TIPOLOGIA_RISERVA,
  type calcolaBilancioRunts,
  type calcolaCreditiDebitiApertiAl31Dic,
  type calcolaIndicatoriFiscali2026,
  type calcolaSoglieLegge104,
  type calcolaTestAttivitaDiverseArt6,
} from './contabilita';
import { formatEuro as formatEuroPdf } from './date';
import { SOGLIA_TRASPARENZA_L124, type calcolaTrasparenzaLegge124 } from './rapporti';
import { formatDataOraStampa, formatDenominazioneEnte, formatIndirizzoSedeLegale } from './stampa';
import {
  COLORI_PDF,
  caricaLogoDataUrl,
  creaHeaderFooterPdfMake,
  creaIntestazionePdfMake,
  creaNomeFilePdf,
  creaNotaFeqPdfMake,
  generaEScaricaPdf,
  sanitizzaNomeFilePdf,
  sanitizzaTestoPdf,
} from './pdfCore';

function creaBarraProgressoSvg(pct: number, sogliaPct: number, ok: boolean, widthPt: number): string {
  const ratio = Math.max(0, Math.min(1, pct / sogliaPct));
  const fillW = (ratio * widthPt).toFixed(1);
  const color = ok ? COLORI_PDF.verde : '#A62639';
  return `<svg width="${widthPt}" height="6" viewBox="0 0 ${widthPt} 6" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${widthPt}" height="6" rx="3" fill="#e2e8f0"/><rect x="0" y="0" width="${fillW}" height="6" rx="3" fill="${color}"/></svg>`;
}

export interface DatiPdfModelloD {
  annoBilancio: string;
  nomeAssociazione: string;
  cfAssociazione: string;
  anagraficaEnte: AnagraficaEnte | null;
  bilancioRunts: ReturnType<typeof calcolaBilancioRunts>;
  creditiDebiti31Dic: ReturnType<typeof calcolaCreditiDebitiApertiAl31Dic>;
  contiCorrentiAttivi: RapportoIstituzionale[];
  trasparenzaL124: ReturnType<typeof calcolaTrasparenzaLegge124>;
  testArt6: ReturnType<typeof calcolaTestAttivitaDiverseArt6>;
  indicatoriFiscali2026?: ReturnType<typeof calcolaIndicatoriFiscali2026>;
  soglieLegge104?: ReturnType<typeof calcolaSoglieLegge104>;
  movimentiAnno?: MovimentoPrimaNota[];
  nomeFilePdf?: string;
}

export async function scaricaPdfModelloD(dati: DatiPdfModelloD): Promise<Blob> {
  const orientamento = 'portrait' as const;
  const marginX = 32;
  const dataOra = formatDataOraStampa();
  const denominazione = formatDenominazioneEnte(dati.anagraficaEnte, dati.nomeAssociazione);
  const sedeLegale = formatIndirizzoSedeLegale(dati.anagraficaEnte);
  const logoDataUrl = await caricaLogoDataUrl();
  const saldiFine = dati.bilancioRunts.saldiFineEsercizio;
  const avanzoPos = dati.bilancioRunts.avanzo >= 0;

  const headerNode = creaIntestazionePdfMake({
    orientamento,
    logoDataUrl,
    denominazioneEnte: denominazione,
    titoloDocumento: 'Rendiconto per Cassa (Modello D — D.M. 05/03/2020)',
    sottotitoloHtml: `Esercizio Finanziario <strong>${dati.annoBilancio}</strong> · Riclassificazione automatica`,
    anagrafica: dati.anagraficaEnte,
    cfOverride: dati.cfAssociazione || undefined,
    sedeLegale,
  });

  // Tabelle Uscite & Entrate affiancate
  const creaTabellaSezione = (
    titolo: string,
    headerBg: string,
    headerColor: string,
    borderColor: string,
    voci: readonly { codice: string; label: string }[],
    mappa: Record<string, number>,
    totaleLabel: string,
    totaleVal: number
  ): Content => {
    const body: TableCell[][] = [
      [
        {
          text: titolo.toUpperCase(),
          bold: true,
          fontSize: 7.2,
          color: headerColor,
          fillColor: headerBg,
          colSpan: 2,
        },
        {},
      ],
    ];
    for (const v of voci) {
      const val = mappa[v.codice] || 0;
      body.push([
        {
          text: sanitizzaTestoPdf(v.label),
          fontSize: 6.8,
          color: val > 0 ? COLORI_PDF.testo : COLORI_PDF.testoPlaceholder,
          bold: val > 0,
        },
        {
          text: formatEuroPdf(val),
          fontSize: 6.8,
          alignment: 'right',
          bold: val > 0,
          color: val > 0 ? COLORI_PDF.testo : COLORI_PDF.testoPlaceholder,
          noWrap: true,
        },
      ]);
    }
    body.push([
      {
        text: totaleLabel,
        bold: true,
        fontSize: 7.5,
        color: headerColor,
        fillColor: COLORI_PDF.sfondoBadge,
      },
      {
        text: formatEuroPdf(totaleVal),
        bold: true,
        fontSize: 7.5,
        alignment: 'right',
        color: headerColor,
        fillColor: COLORI_PDF.sfondoBadge,
        noWrap: true,
      },
    ]);

    return {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: ['*', 'auto'],
        body,
      },
      layout: {
        hLineWidth: (i, node) =>
          i === 0 || i === 1 || i === node.table.body.length ? 0.6 : 0.3,
        vLineWidth: (i, node) => (i === 0 || i === node.table.widths!.length ? 0.6 : 0),
        hLineColor: (i) => (i === 0 || i === 1 ? borderColor : COLORI_PDF.bordoSoft),
        vLineColor: () => borderColor,
        paddingLeft: () => 5,
        paddingRight: () => 5,
        paddingTop: () => 2.5,
        paddingBottom: () => 2.5,
      },
    };
  };

  const content: Content[] = [
    headerNode,

    // Avanzo / Disavanzo Banner
    {
      table: {
        widths: ['*', 'auto'],
        body: [
          [
            {
              text: `AVANZO / DISAVANZO ESERCIZIO ${dati.annoBilancio}`,
              bold: true,
              fontSize: 8,
              color: COLORI_PDF.testoSecondario,
              fillColor: COLORI_PDF.sfondoBox,
            },
            {
              text: formatEuroPdf(dati.bilancioRunts.avanzo),
              bold: true,
              fontSize: 10,
              color: avanzoPos ? COLORI_PDF.verde : COLORI_PDF.rosso,
              fillColor: COLORI_PDF.sfondoBox,
              alignment: 'right',
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.7,
        vLineWidth: () => 0.7,
        hLineColor: () => COLORI_PDF.bordoChiaro,
        vLineColor: () => COLORI_PDF.bordoChiaro,
        paddingLeft: () => 8,
        paddingRight: () => 8,
        paddingTop: () => 5,
        paddingBottom: () => 5,
      },
      margin: [0, 0, 0, 8],
      unbreakable: true,
    },

    // Due colonne Uscite & Entrate
    {
      columns: [
        creaTabellaSezione(
          'Uscite di Esercizio',
          COLORI_PDF.rossoSfondo,
          COLORI_PDF.rosso,
          COLORI_PDF.rossoBordo,
          VOCI_RUNTS_USCITE,
          dati.bilancioRunts.mappaUscite,
          'TOTALE USCITE',
          dati.bilancioRunts.totUscite
        ),
        creaTabellaSezione(
          'Entrate di Esercizio',
          COLORI_PDF.verdeSfondo,
          COLORI_PDF.verde,
          COLORI_PDF.verdeBordo,
          VOCI_RUNTS_ENTRATE,
          dati.bilancioRunts.mappaEntrate,
          'TOTALE ENTRATE',
          dati.bilancioRunts.totEntrate
        ),
      ],
      columnGap: 10,
      margin: [0, 0, 0, 10],
    },

    // Cassa, Banca & Giroconti Interni
    {
      table: {
        widths: ['*'],
        body: [
          [
            {
              fillColor: COLORI_PDF.sfondoBox,
              stack: [
                {
                  columns: [
                    {
                      text: `CASSA, BANCA & GIROCONTI INTERNI AL 31/12/${dati.annoBilancio} (FUORI TOTALI ENTRATE/USCITE)`,
                      bold: true,
                      fontSize: 7,
                      color: COLORI_PDF.testo,
                    },
                    {
                      text: `Giroconti anno: ${dati.bilancioRunts.girocontiAnnoNumero} (${formatEuroPdf(dati.bilancioRunts.girocontiAnnoVolume)}) · Esclusi Mod. D`,
                      fontSize: 6.4,
                      color: COLORI_PDF.indaco,
                      alignment: 'right',
                    },
                  ],
                  margin: [0, 0, 0, 5],
                },
                {
                  columns: [
                    {
                      stack: [
                        { text: `Cassa 31/12/${dati.annoBilancio}`, fontSize: 6.2, color: COLORI_PDF.testoChiaro },
                        { text: formatEuroPdf(saldiFine.cassa), bold: true, fontSize: 8.2 },
                      ],
                    },
                    {
                      stack: [
                        { text: `Banca 31/12/${dati.annoBilancio}`, fontSize: 6.2, color: COLORI_PDF.testoChiaro },
                        { text: formatEuroPdf(saldiFine.banca), bold: true, fontSize: 8.2, color: COLORI_PDF.bluLogo },
                      ],
                    },
                    {
                      stack: [
                        { text: 'Liquidità Totale', fontSize: 6.2, color: COLORI_PDF.testoChiaro },
                        { text: formatEuroPdf(saldiFine.totale), bold: true, fontSize: 8.2 },
                      ],
                    },
                    {
                      stack: [
                        { text: 'Liquidità Vincolata', fontSize: 6.2, color: COLORI_PDF.ambra },
                        { text: formatEuroPdf(saldiFine.totaleVincolato), bold: true, fontSize: 8.2, color: COLORI_PDF.ambra },
                      ],
                    },
                    {
                      stack: [
                        { text: 'Disponibilità Libera', fontSize: 6.2, color: COLORI_PDF.verde },
                        {
                          text: formatEuroPdf(saldiFine.disponibilitaLibera),
                          bold: true,
                          fontSize: 8.2,
                          color: saldiFine.disponibilitaLibera >= 0 ? COLORI_PDF.verde : COLORI_PDF.rosso,
                        },
                      ],
                    },
                  ],
                  columnGap: 6,
                },
              ],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.6,
        vLineWidth: () => 0.6,
        hLineColor: () => COLORI_PDF.bordoChiaro,
        vLineColor: () => COLORI_PDF.bordoChiaro,
        paddingLeft: () => 7,
        paddingRight: () => 7,
        paddingTop: () => 6,
        paddingBottom: () => 6,
      },
      margin: [0, 0, 0, 8],
      unbreakable: true,
    },
  ];

  // Prospetto Riserve Vincolate
  const riserveBody: TableCell[][] = [
    [
      {
        text: `PROSPETTO RISERVE DI LIQUIDITÀ & ACCANTONAMENTI VINCOLATI (${dati.annoBilancio})`,
        bold: true,
        fontSize: 7,
        color: COLORI_PDF.ambra,
        fillColor: COLORI_PDF.ambraSfondo,
        colSpan: 6,
      },
      {},
      {},
      {},
      {},
      {},
    ],
  ];
  if (saldiFine.dettaglioRiserve.length === 0) {
    riserveBody.push([
      {
        text: `Nessun accantonamento o riserva vincolata attiva fino al 31/12/${dati.annoBilancio}.`,
        italics: true,
        fontSize: 6.8,
        color: COLORI_PDF.testoChiaro,
        colSpan: 6,
      },
      {},
      {},
      {},
      {},
      {},
    ]);
  } else {
    riserveBody.push([
      { text: 'RISERVA / VINCOLO', bold: true, fontSize: 6.4, fillColor: COLORI_PDF.sfondoBox },
      { text: 'TIPOLOGIA / CANALE', bold: true, fontSize: 6.4, fillColor: COLORI_PDF.sfondoBox },
      { text: 'ACCANTONATO', bold: true, fontSize: 6.4, alignment: 'right', fillColor: COLORI_PDF.sfondoBox },
      { text: 'UTILIZZATO', bold: true, fontSize: 6.4, alignment: 'right', fillColor: COLORI_PDF.sfondoBox },
      { text: 'RESIDUO', bold: true, fontSize: 6.4, alignment: 'right', fillColor: COLORI_PDF.sfondoBox },
      { text: 'STATO', bold: true, fontSize: 6.4, alignment: 'right', fillColor: COLORI_PDF.sfondoBox },
    ]);
    for (const d of saldiFine.dettaglioRiserve) {
      riserveBody.push([
        {
          text: `${sanitizzaTestoPdf(d.riserva.titolo)}\n${d.riserva.protocollo ? `${d.riserva.protocollo} · ` : ''}Dal ${d.riserva.dataCostituzione}`,
          fontSize: 6.6,
        },
        {
          text: `${sanitizzaTestoPdf(ETICHETTE_TIPOLOGIA_RISERVA[d.riserva.tipologia])}\n${d.riserva.canale.toUpperCase()}`,
          fontSize: 6.6,
        },
        { text: formatEuroPdf(d.riserva.importoAccantonato), alignment: 'right', fontSize: 6.6, noWrap: true },
        { text: formatEuroPdf(d.spesoCollegato + d.svincolatoManuale), alignment: 'right', fontSize: 6.6, noWrap: true },
        { text: formatEuroPdf(d.residuoVincolato), alignment: 'right', bold: true, color: COLORI_PDF.ambra, fontSize: 6.6, noWrap: true },
        {
          text: d.statoEffettivo === 'attiva' ? 'VINCOLATA' : d.statoEffettivo === 'esaurita' ? 'ESAURITA' : 'SVINCOLATA',
          alignment: 'right',
          bold: true,
          fontSize: 6.2,
        },
      ]);
    }
    const totAccantonato = saldiFine.dettaglioRiserve.reduce((acc, d) => acc + (d.riserva.importoAccantonato || 0), 0);
    const totUtilizzato = saldiFine.dettaglioRiserve.reduce((acc, d) => acc + (d.spesoCollegato + d.svincolatoManuale), 0);
    const totResiduo = saldiFine.dettaglioRiserve.reduce((acc, d) => acc + (d.residuoVincolato || 0), 0);
    riserveBody.push([
      { text: 'TOTALE RISERVE DI LIQUIDITÀ', bold: true, fontSize: 6.5, fillColor: COLORI_PDF.ambraSfondo, colSpan: 2 },
      {},
      { text: formatEuroPdf(totAccantonato), bold: true, alignment: 'right', fontSize: 6.5, fillColor: COLORI_PDF.ambraSfondo, noWrap: true },
      { text: formatEuroPdf(totUtilizzato), bold: true, alignment: 'right', fontSize: 6.5, fillColor: COLORI_PDF.ambraSfondo, noWrap: true },
      { text: formatEuroPdf(totResiduo), bold: true, alignment: 'right', fontSize: 6.5, color: COLORI_PDF.ambra, fillColor: COLORI_PDF.ambraSfondo, noWrap: true },
      { text: `${saldiFine.dettaglioRiserve.length} voci`, bold: true, alignment: 'right', fontSize: 6.1, fillColor: COLORI_PDF.ambraSfondo, noWrap: true },
    ]);
  }
  content.push({
    table: { headerRows: 1, dontBreakRows: true, widths: ['*', '20%', 'auto', 'auto', 'auto', 'auto'], body: riserveBody },
    layout: {
      hLineWidth: () => 0.45,
      vLineWidth: () => 0.45,
      hLineColor: () => '#fde68a',
      vLineColor: () => '#fde68a',
      paddingLeft: () => 5,
      paddingRight: () => 5,
      paddingTop: () => 3,
      paddingBottom: () => 3,
    },
    margin: [0, 0, 0, 8],
  });

  // Crediti & Debiti al 31/12
  const cdItems = [
    ...dati.creditiDebiti31Dic.creditiAperti.map((item) => ({ ...item, natura: 'Credito (Emessa)' })),
    ...dati.creditiDebiti31Dic.debitiAperti.map((item) => ({ ...item, natura: 'Debito (Ricevuta)' })),
  ];
  const cdStack: Content[] = [
    {
      text: `PROSPETTO INFORMATIVO CREDITI & DEBITI APERTI AL 31/12/${dati.annoBilancio}`,
      bold: true,
      fontSize: 7,
      color: COLORI_PDF.bluPrimario,
      margin: [0, 0, 0, 4],
    },
    {
      columns: [
        {
          stack: [
            { text: `Crediti vs Terzi (${dati.creditiDebiti31Dic.creditiAperti.length} fatt.)`, fontSize: 6.2, color: COLORI_PDF.verde },
            { text: formatEuroPdf(dati.creditiDebiti31Dic.totaleCreditiAperti), bold: true, fontSize: 8.2, color: COLORI_PDF.verde },
          ],
        },
        {
          stack: [
            { text: `Debiti vs Fornitori (${dati.creditiDebiti31Dic.debitiAperti.length} fatt.)`, fontSize: 6.2, color: COLORI_PDF.rosso },
            { text: formatEuroPdf(dati.creditiDebiti31Dic.totaleDebitiAperti), bold: true, fontSize: 8.2, color: COLORI_PDF.rosso },
          ],
        },
        {
          stack: [
            { text: 'Pro-Forma Aperte (Non fiscali)', fontSize: 6.2, color: COLORI_PDF.testoChiaro },
            { text: `${dati.creditiDebiti31Dic.proformaAperteCount}`, bold: true, fontSize: 8.2 },
          ],
        },
      ],
      columnGap: 8,
      margin: [0, 0, 0, cdItems.length > 0 ? 5 : 0],
    },
  ];
  if (cdItems.length === 0) {
    cdStack.push({
      text: `Nessuna fattura fiscale emessa/ricevuta entro il 31/12/${dati.annoBilancio} risultava aperta a fine esercizio.`,
      italics: true,
      fontSize: 6.6,
      color: COLORI_PDF.testoChiaro,
      margin: [0, 3, 0, 0],
    });
  } else {
    const cdBody: TableCell[][] = [
      [
        { text: 'NATURA & DOC.', bold: true, fontSize: 6.4, fillColor: COLORI_PDF.sfondoBox },
        { text: 'CONTROPARTE', bold: true, fontSize: 6.4, fillColor: COLORI_PDF.sfondoBox },
        { text: 'EMISSIONE / SCAD.', bold: true, fontSize: 6.4, fillColor: COLORI_PDF.sfondoBox },
        { text: 'TOTALE', bold: true, fontSize: 6.4, alignment: 'right', fillColor: COLORI_PDF.sfondoBox },
        { text: 'REGOLATO', bold: true, fontSize: 6.4, alignment: 'right', fillColor: COLORI_PDF.sfondoBox },
        { text: 'RESIDUO', bold: true, fontSize: 6.4, alignment: 'right', fillColor: COLORI_PDF.sfondoBox },
      ],
      ...cdItems.map(({ fattura: f, stato, natura }) => [
        { text: `${natura}\n${sanitizzaTestoPdf(f.numeroFattura)}`, fontSize: 6.5 },
        { text: sanitizzaTestoPdf(f.soggettoTerzo), fontSize: 6.5 },
        { text: `${f.dataEmissione}${f.dataScadenza ? ` · sc. ${f.dataScadenza}` : ''}`, fontSize: 6.4 },
        { text: formatEuroPdf(f.totaleDocumento), alignment: 'right' as const, fontSize: 6.5, noWrap: true },
        { text: formatEuroPdf(stato.totaleRegolato + stato.totaleStornato), alignment: 'right' as const, fontSize: 6.5, noWrap: true },
        { text: formatEuroPdf(stato.residuoAperto), alignment: 'right' as const, bold: true, fontSize: 6.5, noWrap: true },
      ]),
    ];
    cdStack.push({
      table: { headerRows: 1, dontBreakRows: true, widths: ['18%', '*', '18%', 'auto', 'auto', 'auto'], body: cdBody },
      layout: {
        hLineWidth: () => 0.4,
        vLineWidth: () => 0.4,
        hLineColor: () => COLORI_PDF.bordoChiaro,
        vLineColor: () => COLORI_PDF.bordoChiaro,
        paddingLeft: () => 4,
        paddingRight: () => 4,
        paddingTop: () => 2.5,
        paddingBottom: () => 2.5,
      },
    });
  }
  content.push({
    table: { widths: ['*'], body: [[{ fillColor: '#ffffff', stack: cdStack }]] },
    layout: {
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      hLineColor: () => COLORI_PDF.bluSoftBordo,
      vLineColor: () => COLORI_PDF.bluSoftBordo,
      paddingLeft: () => 7,
      paddingRight: () => 7,
      paddingTop: () => 5,
      paddingBottom: () => 5,
    },
    margin: [0, 0, 0, 8],
    unbreakable: cdItems.length <= 6,
  });

  // Conti Correnti (IBAN) & L. 124/2017 (solo se presenti)
  if (dati.contiCorrentiAttivi.length > 0 || dati.trasparenzaL124.totaleComplessivoPubblico > 0) {
    const l124Stack: Content[] = [
      {
        text: `CONTI CORRENTI (IBAN) & TRASPARENZA CONTRIBUTI PUBBLICI L. 124/2017 (${dati.annoBilancio})`,
        bold: true,
        fontSize: 7,
        color: COLORI_PDF.indaco,
        margin: [0, 0, 0, 4],
      },
    ];
    for (const b of dati.contiCorrentiAttivi) {
      l124Stack.push({
        text: [
          { text: `${sanitizzaTestoPdf(b.denominazioneControparte)} — ${sanitizzaTestoPdf(b.oggetto)}: `, bold: true },
          { text: sanitizzaTestoPdf(b.iban || 'IBAN non inserito'), color: COLORI_PDF.bluLogo },
          ...(b.bicSwift ? [` · BIC ${sanitizzaTestoPdf(b.bicSwift)}`] : []),
          ...(b.filialeBanca ? [` · Filiale: ${sanitizzaTestoPdf(b.filialeBanca)}`] : []),
        ],
        fontSize: 6.7,
        margin: [0, 0, 0, 2],
      });
    }
    l124Stack.push({
      text: `Totale Sovvenzioni / Contributi / Convenzioni PA (${dati.annoBilancio}): ${formatEuroPdf(dati.trasparenzaL124.totaleComplessivoPubblico)} — ${
        dati.trasparenzaL124.obbligoPubblicazione
          ? `Soglia ≥ ${formatEuroPdf(SOGLIA_TRASPARENZA_L124)} superata (pubblicazione obbligatoria entro ${dati.trasparenzaL124.scadenzaPubblicazione}).`
          : `Sotto soglia di ${formatEuroPdf(SOGLIA_TRASPARENZA_L124)} (pubblicazione facoltativa).`
      }`,
      fontSize: 6.7,
      color: dati.trasparenzaL124.obbligoPubblicazione ? COLORI_PDF.ambra : COLORI_PDF.testoSecondario,
      bold: dati.trasparenzaL124.obbligoPubblicazione,
      margin: [0, 3, 0, 0],
    });
    content.push({
      table: { widths: ['*'], body: [[{ fillColor: COLORI_PDF.indacoSfondo, stack: l124Stack }]] },
      layout: {
        hLineWidth: () => 0.6,
        vLineWidth: () => 0.6,
        hLineColor: () => COLORI_PDF.indacoBordo,
        vLineColor: () => COLORI_PDF.indacoBordo,
        paddingLeft: () => 7,
        paddingRight: () => 7,
        paddingTop: () => 5,
        paddingBottom: () => 5,
      },
      margin: [0, 0, 0, 8],
      unbreakable: true,
    });
  }

  // Test Secondarietà Attività Diverse — Art. 6 CTS
  const art6 = dati.testArt6;
  const barW = 240;
  content.push({
    table: {
      widths: ['*'],
      body: [
        [
          {
            fillColor: art6.conforme ? COLORI_PDF.verdeSfondo : COLORI_PDF.rossoSfondo,
            stack: [
              {
                columns: [
                  {
                    text: `VERIFICA SECONDARIETÀ ATTIVITÀ DIVERSE — ART. 6 CTS / DM 107/2021 (${dati.annoBilancio})`,
                    bold: true,
                    fontSize: 7,
                    color: COLORI_PDF.testo,
                  },
                  {
                    text: art6.conforme ? 'CONFORME' : 'SOGLIE SUPERATE',
                    bold: true,
                    fontSize: 7,
                    color: art6.conforme ? COLORI_PDF.verde : COLORI_PDF.rosso,
                    alignment: 'right',
                  },
                ],
                margin: [0, 0, 0, 5],
              },
              {
                columns: [
                  {
                    stack: [
                      {
                        text: `Criterio 1 — Entrate B / Tot. Entrate (≤ 30%): ${art6.quotaEntratePct.toFixed(2)}%`,
                        fontSize: 6.6,
                        bold: true,
                        color: art6.rispettaSoglia30 ? COLORI_PDF.verde : COLORI_PDF.rosso,
                        margin: [0, 0, 0, 2],
                      },
                      { svg: creaBarraProgressoSvg(art6.quotaEntratePct, 30, art6.rispettaSoglia30, barW) },
                      {
                        text: `Attività diverse (B): ${formatEuroPdf(art6.entrateB)} su ${formatEuroPdf(art6.totaleEntrate)}`,
                        fontSize: 6.2,
                        color: COLORI_PDF.testoMuted,
                        margin: [0, 2, 0, 0],
                      },
                    ],
                  },
                  {
                    stack: [
                      {
                        text: `Criterio 2 — Entrate B / Tot. Costi (≤ 66%): ${art6.quotaCostiPct.toFixed(2)}%`,
                        fontSize: 6.6,
                        bold: true,
                        color: art6.rispettaSoglia66 ? COLORI_PDF.verde : COLORI_PDF.rosso,
                        margin: [0, 0, 0, 2],
                      },
                      { svg: creaBarraProgressoSvg(art6.quotaCostiPct, 66, art6.rispettaSoglia66, barW) },
                      {
                        text: `Attività diverse (B): ${formatEuroPdf(art6.entrateB)} su costi ${formatEuroPdf(art6.totaleUscite)}`,
                        fontSize: 6.2,
                        color: COLORI_PDF.testoMuted,
                        margin: [0, 2, 0, 0],
                      },
                    ],
                  },
                ],
                columnGap: 14,
              },
            ],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      hLineColor: () => (art6.conforme ? COLORI_PDF.verdeBordo : COLORI_PDF.rossoBordo),
      vLineColor: () => (art6.conforme ? COLORI_PDF.verdeBordo : COLORI_PDF.rossoBordo),
      paddingLeft: () => 7,
      paddingRight: () => 7,
      paddingTop: () => 5,
      paddingBottom: () => 5,
    },
    unbreakable: true,
  });

  // Sintesi Riforma Fiscale ETS 2026 (Art. 79/86) & Soglie L. 104/2024 (Art. 13/30/31)
  if (dati.indicatoriFiscali2026 || dati.soglieLegge104) {
    const f26 = dati.indicatoriFiscali2026;
    const l104 = dati.soglieLegge104;
    content.push({
      table: {
        widths: ['*', '*'],
        body: [
          [
            {
              fillColor: COLORI_PDF.sfondoBox,
              stack: f26
                ? [
                    { text: 'INDICATORI FISCALI ETS 2026 (ART. 79 / 86 CTS)', bold: true, fontSize: 6.4, color: COLORI_PDF.bluPrimario, margin: [0, 0, 0, 2] },
                    { text: `Entrate non comm.: ${formatEuroPdf(f26.entrateNonCommercialiStimate)} · Potenz. comm.: ${formatEuroPdf(f26.entratePotenzialmenteCommerciali)}`, fontSize: 6.2 },
                    { text: `Art. 79: ${f26.rispettaTestEnteNonCommercialeArt79 ? 'Prevalenza non commerciale' : 'ATTENZIONE verificare test'} · Art. 86 (85k/3%): ${f26.superaSogliaForfettarioArt86 ? 'Soglia superata' : `IRES stima ${formatEuroPdf(f26.impostaIresStimataArt86)}`}`, fontSize: 6.1, color: COLORI_PDF.testoSecondario },
                    { text: 'IVA associativa Art. 4 DPR 633/72 prorogata al 31/12/2035.', fontSize: 5.8, color: COLORI_PDF.testoMuted },
                  ]
                : [{ text: '', fontSize: 6 }],
            },
            {
              fillColor: COLORI_PDF.sfondoBox,
              stack: l104
                ? [
                    { text: 'SOGLIE DIMENSIONALI L. 104/2024 (ART. 13 / 30 / 31)', bold: true, fontSize: 6.4, color: COLORI_PDF.bluPrimario, margin: [0, 0, 0, 2] },
                    { text: `Bilancio: ${sanitizzaTestoPdf(l104.etichettaBilancio)}`, fontSize: 6.2 },
                    { text: `Organo controllo Art. 30: ${l104.parametriSuperatiOrganoControllo}/3 · Revisione Art. 31: ${l104.parametriSuperatiRevisione}/3 (dip. medi: ${l104.dipendentiMedi})`, fontSize: 6.1, color: COLORI_PDF.testoSecondario },
                    ...(l104.note.length > 0 ? [{ text: sanitizzaTestoPdf(l104.note.join(' ')), fontSize: 5.8, color: COLORI_PDF.ambra }] : []),
                  ]
                : [{ text: '', fontSize: 6 }],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        hLineColor: () => COLORI_PDF.bordoChiaro,
        vLineColor: () => COLORI_PDF.bordoChiaro,
        paddingLeft: () => 6,
        paddingRight: () => 6,
        paddingTop: () => 4,
        paddingBottom: () => 4,
      },
      margin: [0, 6, 0, 0],
      unbreakable: true,
    });
  }

  // Elenco cronologico ordinato per data (movimenti dell'esercizio)
  if (dati.movimentiAnno && dati.movimentiAnno.length > 0) {
    const movOrdinati = [...dati.movimentiAnno].sort((a, b) => {
      const cmp = (a.data || '').localeCompare(b.data || '');
      if (cmp !== 0) return cmp;
      return (a.protocollo || '').localeCompare(b.protocollo || '');
    });
    const movBody: TableCell[][] = [
      [
        {
          text: `ELENCO MOVIMENTI DI CASSA ORDINATO PER DATA (${dati.annoBilancio}) — ${movOrdinati.length} REGISTRAZIONI`,
          bold: true,
          fontSize: 6.8,
          color: COLORI_PDF.bluPrimario,
          fillColor: COLORI_PDF.sfondoHeader,
          colSpan: 5,
        },
        {},
        {},
        {},
        {},
      ],
      [
        { text: 'DATA', bold: true, fontSize: 6.2, fillColor: COLORI_PDF.sfondoBox },
        { text: 'PROTOCOLLO', bold: true, fontSize: 6.2, fillColor: COLORI_PDF.sfondoBox },
        { text: 'DESCRIZIONE', bold: true, fontSize: 6.2, fillColor: COLORI_PDF.sfondoBox },
        { text: 'VOCE / CANALE', bold: true, fontSize: 6.2, fillColor: COLORI_PDF.sfondoBox },
        { text: 'IMPORTO', bold: true, fontSize: 6.2, alignment: 'right', fillColor: COLORI_PDF.sfondoBox },
      ],
      ...movOrdinati.map((m) => {
        const isGiro = m.tipo === 'giroconto';
        const segno = isGiro ? '⇄ ' : m.tipo === 'entrata' ? '+ ' : '- ';
        const colore = isGiro ? COLORI_PDF.indaco : m.tipo === 'entrata' ? COLORI_PDF.verde : COLORI_PDF.rosso;
        return [
          { text: sanitizzaTestoPdf(m.data || '-'), fontSize: 6.1, noWrap: true },
          { text: sanitizzaTestoPdf(m.protocollo || '-'), fontSize: 6.0, noWrap: true },
          { text: sanitizzaTestoPdf(m.descrizione || '-'), fontSize: 6.1 },
          {
            text: sanitizzaTestoPdf(
              isGiro ? `Giroconto (${m.canale})` : `${m.categoriaRunts} · ${m.canale.toUpperCase()}`
            ),
            fontSize: 6.0,
            noWrap: true,
          },
          {
            text: `${segno}${formatEuroPdf(m.importo)}`,
            fontSize: 6.1,
            alignment: 'right' as const,
            bold: true,
            color: colore,
            noWrap: true,
          },
        ];
      }),
    ];
    content.push({
      table: {
        headerRows: 2,
        dontBreakRows: true,
        widths: ['auto', 'auto', '*', 'auto', 'auto'],
        body: movBody,
      },
      layout: {
        hLineWidth: (i, node) => (i === 0 || i === 1 || i === 2 || i === node.table.body.length ? 0.55 : 0.3),
        vLineWidth: () => 0.35,
        hLineColor: () => COLORI_PDF.bordoChiaro,
        vLineColor: () => COLORI_PDF.bordoSoft,
        paddingLeft: () => 4,
        paddingRight: () => 4,
        paddingTop: () => 2.2,
        paddingBottom: () => 2.2,
      },
      margin: [0, 8, 0, 0],
    });
  }

  // Blocco firma obbligatorio Presidente / Legale Rappresentante (Art. 13 CTS / D.M. 05/03/2020)
  const qualifica = (
    dati.anagraficaEnte?.qualificaFirmatario || 'Il Presidente / Legale Rappresentante'
  ).trim();
  const nomeFirmatario = (dati.anagraficaEnte?.nomeCognomePresidente || '').trim();
  const usaImmagineFirma = Boolean(
    dati.anagraficaEnte?.applicaFirmaSuPdf && dati.anagraficaEnte?.firmaGraficaDataUrl
  );

  const stackFirmaModelloD: Content[] = [
    {
      text: sanitizzaTestoPdf(qualifica),
      bold: true,
      fontSize: 7.6,
      color: COLORI_PDF.testoSecondario,
      alignment: 'right',
      margin: [0, 0, 0, usaImmagineFirma ? 2 : 14],
    },
  ];
  if (usaImmagineFirma && dati.anagraficaEnte?.firmaGraficaDataUrl) {
    stackFirmaModelloD.push({
      image: dati.anagraficaEnte.firmaGraficaDataUrl,
      fit: [124, 34],
      alignment: 'right',
      margin: [0, 0, 0, 1],
    });
  }
  stackFirmaModelloD.push({
    text: '__________________________________',
    fontSize: 7.2,
    color: COLORI_PDF.testoMuted,
    alignment: 'right',
  });
  if (nomeFirmatario) {
    stackFirmaModelloD.push({
      text: sanitizzaTestoPdf(nomeFirmatario),
      fontSize: 7,
      color: COLORI_PDF.testoMuted,
      alignment: 'right',
      margin: [0, 1.5, 0, 0],
    });
  }

  content.push({
    columns: [
      {
        stack: [
          {
            text: 'Il presente Rendiconto per Cassa (Modello D — D.M. 05/03/2020) è redatto in conformità alle scritture contabili dell’ente e approvato dall’organo competente.',
            fontSize: 6.8,
            color: COLORI_PDF.testoMuted,
            lineHeight: 1.25,
          },
          {
            text: 'Luogo e data: __________________________',
            fontSize: 7,
            color: COLORI_PDF.testoSecondario,
            margin: [0, 12, 0, 0],
          },
        ],
        width: '54%',
      },
      {
        stack: stackFirmaModelloD,
        width: '46%',
      },
    ],
    columnGap: 16,
    margin: [0, 16, 0, 2],
    unbreakable: true,
  });

  if (dati.anagraficaEnte?.mostraDicituraFeq !== false) {
    content.push(
      creaNotaFeqPdfMake(
        'Per il deposito telematico sul portale RUNTS (D.M. 106/2020) il Rendiconto per Cassa va convertito in formato PDF/A e sottoscritto esternamente dal Legale Rappresentante con Firma Elettronica Qualificata (FEQ / Firma Digitale PAdES o CAdES .p7m). Eventuale firma grafica qui visibile ha valore solo per copia interna.'
      )
    );
  }

  const docDef: TDocumentDefinitions = {
    pageSize: 'A4',
    pageOrientation: orientamento,
    pageMargins: [marginX, 34, marginX, 34],
    info: {
      title: `Rendiconto per Cassa Modello D ${dati.annoBilancio} — ${denominazione}`,
      author: `${BRAND.nomeApp} — ${denominazione}`,
      creator: BRAND.nomeApp,
      producer: BRAND.nomeApp,
    },
    defaultStyle: {
      font: 'Roboto',
      fontSize: 7.5,
      color: COLORI_PDF.testo,
      lineHeight: 1.25,
    },
    ...creaHeaderFooterPdfMake({
      orientamento,
      dataOra,
      denominazioneEnte: denominazione,
    }),
    content,
  };

  const nomeFileFinale = dati.nomeFilePdf
    ? sanitizzaNomeFilePdf(dati.nomeFilePdf)
    : creaNomeFilePdf(`Rendiconto_Modello_D_${dati.annoBilancio}`);
  return generaEScaricaPdf(docDef, nomeFileFinale);
}
