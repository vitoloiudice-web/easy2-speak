import {
  type AnagraficaEnte,
  type CategoriaBeneNatura,
  type ErogazioneNatura,
  type MezzoTracciabileErogazione,
  type MovimentoPrimaNota,
  type RicevutaFiscale,
  type Socio,
  type TipoRicevutaFiscale,
} from '../types';
import { BRAND } from '../branding';
import { formatEuro, oggiLocaleIso, round2 } from './date';
import {
  escapeHtml,
  formatDenominazioneEnte,
  formatIndirizzoSedeLegale,
  stampaDocumentoHtml,
} from './stampa';

/** Soglia oltre la quale la quietanza/ricevuta riporta esenzione bollo Art. 82 c. 5 CTS (D.P.R. 642/72). */
export const SOGLIA_BOLLO_RICEVUTA_EUR = 77.47;

/** Soglia oltre la quale l'erogazione liberale in natura richiede perizia giurata (D.M. 28/11/2019). */
export const SOGLIA_PERIZIA_NATURA_EUR = 30000;

export const ETICHETTE_MEZZO_TRACCIABILE: Record<MezzoTracciabileErogazione, string> = {
  bonifico: 'Bonifico bancario / postale',
  pos_carta: 'POS / Carta di credito o debito',
  assegno: 'Assegno bancario / circolare non trasferibile',
  paypal_wallet: 'PayPal / Satispay / Wallet elettronico tracciabile',
  altro_tracciabile: 'Altro sistema di pagamento tracciabile',
};

export const ETICHETTE_CATEGORIA_NATURA: Record<CategoriaBeneNatura, string> = {
  bene_nuovo: 'Bene mobile nuovo (valore normale / costo)',
  bene_usato: 'Bene mobile usato',
  bene_immobile: 'Bene immobile (richiede perizia giurata)',
  titolo_quotato: 'Titolo quotato / strumento finanziario',
  servizio_gratuito: 'Servizio gratuito (se ammissibile)',
  altro: 'Altro bene o utilità',
};

export const ETICHETTE_TIPO_RICEVUTA: Record<TipoRicevutaFiscale, string> = {
  erogazione_art83: 'Erogazione Liberale Art. 83 CTS',
  erogazione_contanti: 'Erogazione Contanti (Non Art. 83)',
  rimborso_art17: 'Rimborso Spese Art. 17 CTS',
  quota_contributo: 'Quota / Contributo Associativo',
  quietanza_uscita: 'Quietanza Uscita Ordinaria',
  erogazione_natura_art83: 'Erogazione in Natura Art. 83 CTS',
};

export const PREFISSI_TIPO_RICEVUTA: Record<TipoRicevutaFiscale, 'A83' | 'A17' | 'RIC' | 'NAT'> = {
  erogazione_art83: 'A83',
  erogazione_contanti: 'RIC',
  rimborso_art17: 'A17',
  quota_contributo: 'RIC',
  quietanza_uscita: 'RIC',
  erogazione_natura_art83: 'NAT',
};

export interface ClassificazioneMovimentoRicevuta {
  tipo: TipoRicevutaFiscale;
  prefisso: 'A83' | 'A17' | 'RIC' | 'NAT';
  etichetta: string;
  badgeClasse: string;
  isErogazioneA4: boolean;
  isRimborsoArt17: boolean;
  tracciabile: boolean;
  esenteBolloArt82: boolean;
}

export function classificaMovimentoRicevuta(
  m: Pick<MovimentoPrimaNota, 'tipo' | 'canale' | 'categoriaRunts' | 'richiestaRimborsoId' | 'importo'>
): ClassificazioneMovimentoRicevuta {
  const isErogazioneA4 = m.tipo === 'entrata' && m.categoriaRunts === 'A.4';
  const tracciabile = m.canale === 'banca';
  const isRimborsoArt17 =
    m.tipo === 'uscita' && (Boolean(m.richiestaRimborsoId) || m.categoriaRunts === 'A.5');
  const esenteBolloArt82 = Number(m.importo || 0) > SOGLIA_BOLLO_RICEVUTA_EUR;

  if (isErogazioneA4 && tracciabile) {
    return {
      tipo: 'erogazione_art83',
      prefisso: 'A83',
      etichetta: ETICHETTE_TIPO_RICEVUTA.erogazione_art83,
      badgeClasse: 'bg-[#EDF7F2] text-[#1B7A54] border-[#C6E5D6]',
      isErogazioneA4: true,
      isRimborsoArt17: false,
      tracciabile: true,
      esenteBolloArt82,
    };
  }
  if (isErogazioneA4 && !tracciabile) {
    return {
      tipo: 'erogazione_contanti',
      prefisso: 'RIC',
      etichetta: ETICHETTE_TIPO_RICEVUTA.erogazione_contanti,
      badgeClasse: 'bg-[#FEF8E7] text-[#8A5D00] border-[#EBD596]',
      isErogazioneA4: true,
      isRimborsoArt17: false,
      tracciabile: false,
      esenteBolloArt82,
    };
  }
  if (isRimborsoArt17) {
    return {
      tipo: 'rimborso_art17',
      prefisso: 'A17',
      etichetta: ETICHETTE_TIPO_RICEVUTA.rimborso_art17,
      badgeClasse: 'bg-[#EAF0F8] text-[#1E3A6D] border-[#C8D6EA]',
      isErogazioneA4: false,
      isRimborsoArt17: true,
      tracciabile,
      esenteBolloArt82,
    };
  }
  if (m.tipo === 'uscita') {
    return {
      tipo: 'quietanza_uscita',
      prefisso: 'RIC',
      etichetta: ETICHETTE_TIPO_RICEVUTA.quietanza_uscita,
      badgeClasse: 'bg-slate-100 text-slate-700 border-slate-300',
      isErogazioneA4: false,
      isRimborsoArt17: false,
      tracciabile,
      esenteBolloArt82,
    };
  }
  return {
    tipo: 'quota_contributo',
    prefisso: 'RIC',
    etichetta: ETICHETTE_TIPO_RICEVUTA.quota_contributo,
    badgeClasse: 'bg-sky-50 text-sky-900 border-sky-200',
    isErogazioneA4: false,
    isRimborsoArt17: false,
    tracciabile,
    esenteBolloArt82,
  };
}

export interface SoggettoRicevutaRisolto {
  soggettoNome: string;
  soggettoCfPiva: string | null;
  soggettoIndirizzo: string | null;
  soggettoQualifica: string | null;
  origine: 'donatore_esterno' | 'socio' | 'non_indicato';
}

export function determinaSoggettoRicevuta(
  m: Pick<MovimentoPrimaNota, 'socioId' | 'donatoreNome' | 'donatoreCfPiva' | 'donatoreIndirizzo'>,
  soci: Socio[]
): SoggettoRicevutaRisolto {
  const donNome = (m.donatoreNome || '').trim();
  if (donNome) {
    return {
      soggettoNome: donNome,
      soggettoCfPiva: (m.donatoreCfPiva || '').trim() || null,
      soggettoIndirizzo: (m.donatoreIndirizzo || '').trim() || null,
      soggettoQualifica: 'Donatore / Erogatore',
      origine: 'donatore_esterno',
    };
  }

  const socio = m.socioId ? soci.find((s) => s.id === m.socioId) : undefined;
  if (socio) {
    return {
      soggettoNome: `${socio.cognome} ${socio.nome}`.trim(),
      soggettoCfPiva: (socio.codiceFiscale || '').trim() || null,
      soggettoIndirizzo: (socio.indirizzo || '').trim() || null,
      soggettoQualifica: socio.isVolontario
        ? `Socio Volontario #${socio.numeroTessera}`
        : `Socio #${socio.numeroTessera}`,
      origine: 'socio',
    };
  }

  return {
    soggettoNome: '',
    soggettoCfPiva: null,
    soggettoIndirizzo: null,
    soggettoQualifica: null,
    origine: 'non_indicato',
  };
}

export function generaNumeroRicevutaProgressivo(
  anno: number,
  prefisso: 'A83' | 'A17' | 'RIC' | 'NAT',
  ricevuteEsistenti: Pick<RicevutaFiscale, 'numeroProgressivo' | 'anno'>[]
): string {
  const rx = new RegExp(`^${prefisso}-${anno}-(\\d+)$`);
  let max = 0;
  for (const r of ricevuteEsistenti) {
    const m = rx.exec((r.numeroProgressivo || '').trim());
    if (!m) continue;
    const n = parseInt(m[1], 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefisso}-${anno}-${String(max + 1).padStart(4, '0')}`;
}

export function formatModalitaPagamentoRicevuta(
  m: Pick<MovimentoPrimaNota, 'canale' | 'mezzoTracciabile'>
): string {
  if (m.canale !== 'banca') return 'Contanti (non tracciabile)';
  if (m.mezzoTracciabile && ETICHETTE_MEZZO_TRACCIABILE[m.mezzoTracciabile]) {
    return ETICHETTE_MEZZO_TRACCIABILE[m.mezzoTracciabile];
  }
  return 'Mezzo tracciabile (Banca / Bonifico / POS)';
}

function buildSnapshotEnte(
  anagraficaEnte: AnagraficaEnte | null | undefined,
  nomeFallback?: string,
  cfFallback?: string
) {
  const denominazione = formatDenominazioneEnte(anagraficaEnte, nomeFallback);
  const sede = formatIndirizzoSedeLegale(anagraficaEnte);
  return {
    enteDenominazione: denominazione,
    enteCf: (cfFallback || anagraficaEnte?.codiceFiscale || BRAND.codiceFiscaleEnte || '').trim() || null,
    entePiva: (anagraficaEnte?.partitaIva || '').trim() || null,
    enteIscrittaRunts: Boolean(anagraficaEnte?.iscrittaRunts),
    enteNumeroRepertorioRunts: (anagraficaEnte?.numeroRepertorioRunts || '').trim() || null,
    enteSedeLegale: sede || null,
    enteEmail: (anagraficaEnte?.email || '').trim() || null,
    enteTelefono: (anagraficaEnte?.telefono || '').trim() || null,
    enteQualificaFirmatario:
      (anagraficaEnte?.qualificaFirmatario || '').trim() || 'Il Presidente / Legale Rappresentante',
    enteNomeFirmatario: (anagraficaEnte?.nomeCognomePresidente || '').trim() || null,
  };
}

export function costruisciSnapshotRicevutaDaMovimento(params: {
  movimento: MovimentoPrimaNota;
  soci: Socio[];
  ricevuteEsistenti: Pick<RicevutaFiscale, 'numeroProgressivo' | 'anno'>[];
  anagraficaEnte?: AnagraficaEnte | null;
  nomeEnteFallback?: string;
  cfEnteFallback?: string;
  emessaIl?: string;
}): Omit<RicevutaFiscale, 'id'> {
  const { movimento: m, soci, ricevuteEsistenti, anagraficaEnte } = params;
  const classif = classificaMovimentoRicevuta(m);
  const anno = parseInt((m.data || oggiLocaleIso()).slice(0, 4), 10) || new Date().getFullYear();
  const numeroProgressivo = generaNumeroRicevutaProgressivo(anno, classif.prefisso, ricevuteEsistenti);
  const soggetto = determinaSoggettoRicevuta(m, soci);
  const ente = buildSnapshotEnte(anagraficaEnte, params.nomeEnteFallback, params.cfEnteFallback);
  const datiIncompletiArt83 =
    classif.tipo === 'erogazione_art83' &&
    (!soggetto.soggettoNome.trim() || !(soggetto.soggettoCfPiva || '').trim());

  return {
    numeroProgressivo,
    anno,
    tipo: classif.tipo,
    stato: 'emessa',
    movimentoId: m.id,
    erogazioneNaturaId: null,
    protocolloOrigine: (m.protocollo || m.numeroRicevuta || '').trim() || null,
    dataOperazione: m.data,
    emessaIl: params.emessaIl || new Date().toISOString(),
    annullataIl: null,
    motivoAnnullamento: null,
    ...ente,
    soggettoNome: soggetto.soggettoNome,
    soggettoCfPiva: soggetto.soggettoCfPiva,
    soggettoIndirizzo: soggetto.soggettoIndirizzo,
    soggettoQualifica: soggetto.soggettoQualifica,
    categoriaRunts: m.categoriaRunts || null,
    causale: m.descrizione,
    importo: round2(m.importo),
    tracciabile: classif.tracciabile,
    modalitaPagamentoLabel: formatModalitaPagamentoRicevuta(m),
    mezzoTracciabile: m.canale === 'banca' ? m.mezzoTracciabile || null : null,
    riferimentoTransazione: (m.riferimentoTransazione || '').trim() || null,
    esenteBolloArt82: classif.esenteBolloArt82,
    datiIncompletiArt83,
    naturaDescrizioneBene: null,
    naturaCategoriaBene: null,
    naturaQuantita: null,
    naturaCriterioValutazione: null,
    naturaPeriziaGiurataRichiesta: null,
    naturaPeriziaEstremi: null,
    naturaDichiarazioneDonatoreOk: null,
    note: null,
  };
}

export function costruisciSnapshotRicevutaDaErogazioneNatura(params: {
  erogazione: ErogazioneNatura;
  ricevuteEsistenti: Pick<RicevutaFiscale, 'numeroProgressivo' | 'anno'>[];
  anagraficaEnte?: AnagraficaEnte | null;
  nomeEnteFallback?: string;
  cfEnteFallback?: string;
  emessaIl?: string;
}): Omit<RicevutaFiscale, 'id'> {
  const { erogazione: er, ricevuteEsistenti, anagraficaEnte } = params;
  const anno = parseInt((er.data || oggiLocaleIso()).slice(0, 4), 10) || new Date().getFullYear();
  const numeroProgressivo = generaNumeroRicevutaProgressivo(anno, 'NAT', ricevuteEsistenti);
  const ente = buildSnapshotEnte(anagraficaEnte, params.nomeEnteFallback, params.cfEnteFallback);
  const periziaRichiesta =
    Boolean(er.periziaGiurataRichiesta) ||
    er.valoreNormaleEur > SOGLIA_PERIZIA_NATURA_EUR ||
    er.categoriaBene === 'bene_immobile';
  const datiIncompletiArt83 =
    !er.donatoreNome.trim() || !er.donatoreCfPiva.trim() || (periziaRichiesta && !(er.periziaEstremi || '').trim());

  return {
    numeroProgressivo,
    anno,
    tipo: 'erogazione_natura_art83',
    stato: 'emessa',
    movimentoId: null,
    erogazioneNaturaId: er.id,
    protocolloOrigine: (er.protocollo || '').trim() || null,
    dataOperazione: er.data,
    emessaIl: params.emessaIl || new Date().toISOString(),
    annullataIl: null,
    motivoAnnullamento: null,
    ...ente,
    soggettoNome: er.donatoreNome.trim(),
    soggettoCfPiva: er.donatoreCfPiva.trim() || null,
    soggettoIndirizzo: (er.donatoreIndirizzo || '').trim() || null,
    soggettoQualifica: 'Donatore (Erogazione in natura)',
    categoriaRunts: 'NATURA',
    causale: `Erogazione liberale in natura: ${er.descrizioneBene.trim()}`,
    importo: round2(er.valoreNormaleEur),
    tracciabile: true,
    modalitaPagamentoLabel: 'Conferimento in natura (D.M. 28/11/2019 — escluso da cassa Modello D)',
    mezzoTracciabile: null,
    riferimentoTransazione: null,
    esenteBolloArt82: er.valoreNormaleEur > SOGLIA_BOLLO_RICEVUTA_EUR,
    datiIncompletiArt83,
    naturaDescrizioneBene: er.descrizioneBene.trim(),
    naturaCategoriaBene: er.categoriaBene,
    naturaQuantita: (er.quantita || '').trim() || null,
    naturaCriterioValutazione: er.criterioValutazione.trim(),
    naturaPeriziaGiurataRichiesta: periziaRichiesta,
    naturaPeriziaEstremi: (er.periziaEstremi || '').trim() || null,
    naturaDichiarazioneDonatoreOk: Boolean(er.dichiarazioneDonatoreOk),
    note: (er.note || '').trim() || null,
  };
}

export function generaTitoloDocumentoRicevuta(tipo: TipoRicevutaFiscale): string {
  switch (tipo) {
    case 'erogazione_art83':
      return 'RICEVUTA DI EROGAZIONE LIBERALE IN DENARO (Art. 83 D.Lgs. 117/2017)';
    case 'erogazione_contanti':
      return 'RICEVUTA SEMPLICE DI CONTRIBUTO IN CONTANTI (Non valida Art. 83 CTS)';
    case 'rimborso_art17':
      return 'DISTINTA DI RIMBORSO SPESE DOCUMENTATE (Art. 17 D.Lgs. 117/2017)';
    case 'erogazione_natura_art83':
      return 'RICEVUTA DI EROGAZIONE LIBERALE IN NATURA (Art. 83 CTS — D.M. 28/11/2019)';
    case 'quietanza_uscita':
      return 'QUIETANZA DI PAGAMENTO / USCITA ORDINARIA';
    case 'quota_contributo':
    default:
      return 'RICEVUTA DI INCASSO QUOTA / CONTRIBUTO ASSOCIATIVO';
  }
}

export function generaCorpoHtmlRicevuta(ric: RicevutaFiscale): string {
  const isAnnullata = ric.stato === 'annullata';
  const notaRegimeFiscale = ric.enteIscrittaRunts
    ? 'Operazione non rilevante ai fini IVA fino al 31/12/2035 (art. 4 D.P.R. 633/72) e disciplinata ai fini IRES dal Codice del Terzo Settore (artt. 79 e 85 D.Lgs. 117/2017, in vigore dal 01/01/2026).'
    : 'Operazione fuori campo IVA ai sensi art. 4 D.P.R. 633/72 (proroga 31/12/2035); verificare inquadramento IRES (ETS RUNTS art. 79/85 CTS o regime ordinario).';

  const soggettoHtml = ric.soggettoNome
    ? `${escapeHtml(ric.soggettoNome)}${ric.soggettoQualifica ? ` (${escapeHtml(ric.soggettoQualifica)})` : ''}${
        ric.soggettoCfPiva ? ` — C.F./P.IVA: <strong>${escapeHtml(ric.soggettoCfPiva)}</strong>` : ' — C.F./P.IVA: <em>non indicato</em>'
      }${ric.soggettoIndirizzo ? `<br/><span style="font-size:0.9em;color:#475569;">Indirizzo: ${escapeHtml(ric.soggettoIndirizzo)}</span>` : ''}`
    : '<em>Non specificato — vedi causale</em>';

  const qualificaFirma =
    (ric.enteQualificaFirmatario || '').trim() || 'Il Presidente / Legale Rappresentante';

  const avvisoAnnullata = isAnnullata
    ? `<div class="doc-note" style="border:1.5px solid #A62639;background:#FDF0F2;color:#A62639;margin-bottom:10px;"><strong>DOCUMENTO ANNULLATO</strong>${
        ric.annullataIl ? ` in data ${escapeHtml(ric.annullataIl.slice(0, 10))}` : ''
      }${ric.motivoAnnullamento ? ` — Motivo: ${escapeHtml(ric.motivoAnnullamento)}` : ''}. Copia conservata esclusivamente ai fini di audit trail cronologico.</div>`
    : '';

  const avvisoDatiIncompleti =
    ric.datiIncompletiArt83 && ric.tipo === 'erogazione_art83'
      ? `<div class="doc-note" style="border:1.5px solid #A62639;background:#FDF0F2;color:#A62639;margin-bottom:8px;"><strong>AVVISO CONFORMITÀ ART. 83 CTS:</strong> dati anagrafici o Codice Fiscale/P.IVA del donatore mancanti o incompleti nello snapshot. Per la fruizione di detrazioni/deduzioni è necessario identificare integralmente l'erogatore.</div>`
      : ric.datiIncompletiArt83 && ric.tipo === 'erogazione_natura_art83'
      ? `<div class="doc-note" style="border:1.5px solid #A62639;background:#FDF0F2;color:#A62639;margin-bottom:8px;"><strong>AVVISO CONFORMITÀ D.M. 28/11/2019:</strong> verificare completezza dati donatore ed estremi della perizia giurata obbligatoria per beni/servizi di valore superiore a ${escapeHtml(formatEuro(SOGLIA_PERIZIA_NATURA_EUR))} o immobili.</div>`
      : '';

  const dettaglioNaturaHtml =
    ric.tipo === 'erogazione_natura_art83'
      ? `
        <div style="margin-top:8px;padding:8px 10px;border:1px solid #cbd5e1;background:#f8fafc;border-radius:4px;">
          <p style="margin:2px 0;"><strong>Categoria bene/servizio:</strong> ${escapeHtml(
            ric.naturaCategoriaBene ? ETICHETTE_CATEGORIA_NATURA[ric.naturaCategoriaBene] : 'Altro'
          )}</p>
          <p style="margin:2px 0;"><strong>Descrizione bene:</strong> ${escapeHtml(ric.naturaDescrizioneBene || ric.causale)}${
            ric.naturaQuantita ? ` · Quantità: ${escapeHtml(ric.naturaQuantita)}` : ''
          }</p>
          <p style="margin:2px 0;"><strong>Criterio di valutazione (valore normale):</strong> ${escapeHtml(
            ric.naturaCriterioValutazione || 'Non specificato'
          )}</p>
          <p style="margin:2px 0;"><strong>Dichiarazione scritta donatore (D.M. 28/11/2019):</strong> ${
            ric.naturaDichiarazioneDonatoreOk ? 'Acquisita e allegata agli atti' : 'Da acquisire'
          }</p>
          ${
            ric.naturaPeriziaGiurataRichiesta
              ? `<p style="margin:2px 0;color:${ric.naturaPeriziaEstremi ? '#1B7A54' : '#A62639'};"><strong>Perizia giurata di stima (art. 4 D.M. 28/11/2019):</strong> ${
                  ric.naturaPeriziaEstremi ? escapeHtml(ric.naturaPeriziaEstremi) : 'OBBLIGATORIA — estremi non ancora indicati'
                }</p>`
              : ''
          }
          <p style="margin:4px 0 0;font-size:0.88em;color:#475569;"><em>Nota contabile: erogazione in natura esclusa dai totali per cassa del Modello D (D.M. 05/03/2020) e tracciata separatamente.</em></p>
        </div>
      `
      : '';

  const notaSpecificheTipo =
    ric.tipo === 'erogazione_art83'
      ? `<div class="doc-note">Ai fini della detrazione/deduzione fiscale prevista dall'art. 83 del D.Lgs. 117/2017 (Codice del Terzo Settore), si attesta che l'erogazione liberale è stata effettuata esclusivamente tramite sistema di pagamento tracciabile.</div>`
      : ric.tipo === 'erogazione_contanti'
      ? `<div class="doc-note"><strong>Avviso fiscale (Art. 83 c. 5 D.Lgs. 117/2017):</strong> l'erogazione liberale in contanti <strong>non consente</strong> detrazione o deduzione fiscale. Per i benefici fiscali è obbligatorio il versamento tracciabile (banca, bonifico, carta, assegno).</div>`
      : ric.tipo === 'erogazione_natura_art83'
      ? `<div class="doc-note">Ricevuta emessa ai sensi dell'art. 83 del D.Lgs. 117/2017 e del D.M. 28/11/2019. L'ente si impegna a utilizzare il bene ricevuto per lo svolgimento esclusivo dell'attività statutaria ai fini di utilità generale (art. 5 CTS).</div>`
      : ric.tipo === 'rimborso_art17'
      ? `<div class="doc-note">Rimborso analitico di spese effettivamente sostenute e documentate ai sensi dell'art. 17 c. 3 del D.Lgs. 117/2017 (non costituisce retribuzione e non è soggetto a imposizione fiscale). ${notaRegimeFiscale}</div>`
      : `<div class="doc-note">${notaRegimeFiscale}</div>`;

  const notaBollo = ric.esenteBolloArt82
    ? `<div class="doc-note" style="margin-top:6px;"><strong>Imposta di bollo:</strong> esente in modo assoluto ai sensi dell'art. 82 c. 5 del D.Lgs. 117/2017 (ETS iscritto al RUNTS) — importo superiore a ${escapeHtml(formatEuro(SOGLIA_BOLLO_RICEVUTA_EUR))}.</div>`
    : '';

  return `
    <div class="doc-box">
      ${avvisoAnnullata}
      ${avvisoDatiIncompleti}
      <p><strong>Ricevuta N.:</strong> ${escapeHtml(ric.numeroProgressivo)} &nbsp;|&nbsp; <strong>Data operazione:</strong> ${escapeHtml(ric.dataOperazione)} &nbsp;|&nbsp; <strong>Emessa il:</strong> ${escapeHtml(ric.emessaIl.slice(0, 10))}${
        ric.protocolloOrigine ? ` &nbsp;|&nbsp; <strong>Rif. Prot.:</strong> ${escapeHtml(ric.protocolloOrigine)}` : ''
      }</p>
      <p><strong>Soggetto:</strong> ${soggettoHtml}</p>
      <p><strong>Causale:</strong> ${escapeHtml(ric.causale)}</p>
      <p><strong>Modalità:</strong> ${escapeHtml(ric.modalitaPagamentoLabel)}${
        ric.riferimentoTransazione ? ` &nbsp;|&nbsp; <strong>Rif. CRO/TRN:</strong> ${escapeHtml(ric.riferimentoTransazione)}` : ''
      }</p>
      ${dettaglioNaturaHtml}
      <div class="doc-amount">${ric.tipo === 'erogazione_natura_art83' ? 'Valore normale stimato: ' : 'Importo: '}${escapeHtml(formatEuro(ric.importo))}</div>
      ${notaSpecificheTipo}
      ${notaBollo}
      <div class="doc-sign-row">
        <div class="doc-sign-col"></div>
        <div class="doc-sign-col" style="text-align:right;">${escapeHtml(qualificaFirma)}<br/><br/>___________________________</div>
      </div>
    </div>
  `;
}

export function stampaRicevutaDaSnapshot(
  ric: RicevutaFiscale,
  anagraficaEnte?: AnagraficaEnte | null
): boolean {
  const titoloDoc = generaTitoloDocumentoRicevuta(ric.tipo);
  const bodyHtml = generaCorpoHtmlRicevuta(ric);

  const anagOverride: AnagraficaEnte | null = {
    id: anagraficaEnte?.id || 'profilo_principale',
    denominazione: ric.enteDenominazione || anagraficaEnte?.denominazione || BRAND.nomeEnte,
    codiceFiscale: ric.enteCf || anagraficaEnte?.codiceFiscale || BRAND.codiceFiscaleEnte || '',
    partitaIva: ric.entePiva || '',
    iscrittaRunts: ric.enteIscrittaRunts,
    numeroRepertorioRunts: ric.enteNumeroRepertorioRunts || '',
    indirizzoSedeLegale: ric.enteSedeLegale || anagraficaEnte?.indirizzoSedeLegale || '',
    capSedeLegale: ric.enteSedeLegale ? '' : anagraficaEnte?.capSedeLegale || '',
    comuneSedeLegale: ric.enteSedeLegale ? '' : anagraficaEnte?.comuneSedeLegale || '',
    provinciaSedeLegale: ric.enteSedeLegale ? '' : anagraficaEnte?.provinciaSedeLegale || '',
    email: ric.enteEmail || '',
    telefono: ric.enteTelefono || '',
    qualificaFirmatario: ric.enteQualificaFirmatario || anagraficaEnte?.qualificaFirmatario || 'Il Presidente / Legale Rappresentante',
    nomeCognomePresidente: ric.enteNomeFirmatario || anagraficaEnte?.nomeCognomePresidente || '',
    firmaGraficaDataUrl: anagraficaEnte?.firmaGraficaDataUrl || '',
    applicaFirmaSuPdf: Boolean(anagraficaEnte?.applicaFirmaSuPdf && anagraficaEnte?.firmaGraficaDataUrl),
  };

  return stampaDocumentoHtml(titoloDoc, bodyHtml, {
    orientamento: 'portrait',
    mostraIntestazioneStandard: true,
    anagraficaOverride: anagOverride,
    nomeEntePersonalizzato: ric.enteDenominazione,
    cfEntePersonalizzato: ric.enteCf || undefined,
    sottotitolo: `Ricevuta N.: <strong>${escapeHtml(ric.numeroProgressivo)}</strong> · Data op.: <strong>${escapeHtml(ric.dataOperazione)}</strong>${
      ric.stato === 'annullata' ? ' · <strong>ANNULLATA</strong>' : ''
    }`,
    notaFeq:
      ric.tipo === 'erogazione_art83' || ric.tipo === 'erogazione_natura_art83'
        ? 'Attestazione fiscale erogazione liberale (Art. 83 CTS): per trasmissione formale/archiviazione digitale esterna apporre Firma Elettronica Qualificata (FEQ PAdES/CAdES); la firma grafica PNG ha valore per copia interna e non sostituisce la FEQ.'
        : 'Per invio digitale formale o conservazione sostitutiva è raccomandata Firma Elettronica Qualificata (FEQ PAdES/CAdES).',
  });
}
