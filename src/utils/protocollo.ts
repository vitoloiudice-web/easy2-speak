import {
  type AcronimoProtocollo,
  type ConvocazioneAssemblea,
  type VerbaleAssemblea,
  type ConvocazioneConsiglio,
  type VerbaleConsiglio,
  type AttoPresidente,
  type CaricaAssociativa,
  type Socio,
  type VoceAlboAutonoma,
  type VoceAlboProtocollo,
  type RichiestaRimborsoSpese,
  type FatturaTesoriere,
  type MovimentoPrimaNota,
} from '../types';

export const ACRONIMI_PROTOCOLLO: { id: AcronimoProtocollo; label: string; descrizione: string }[] = [
  { id: 'AS', label: 'AS — Assemblea Soci', descrizione: 'Convocazioni, verbali e delibere Assemblea' },
  { id: 'CD', label: 'CD — Consiglio Direttivo', descrizione: 'Convocazioni, verbali e delibere Consiglio' },
  { id: 'PR', label: 'PR — Presidente', descrizione: 'Atti Presidenza, mandati, rimborsi e atti PR' },
  { id: 'TE', label: 'TE — Tesoreria', descrizione: 'Prima Nota, rimborsi, fatture e mandati TE' },
];

export interface ProtocolloParsed {
  formato: 'nuovo' | 'legacy' | 'custom';
  prefisso: string;
  anno: string | null;
  acronimo: AcronimoProtocollo | null;
  progressivo: number | null;
  progressivoRaw: string | null;
  raw: string;
}

const REGEX_NUOVO_PROTOCOLLO = /^P\.(\d{4})_(AS|CD|PR|TE)_(\d{1,6})$/i;
const REGEX_LEGACY_PROTOCOLLO = /^PROT-(\d{4})-(\d+)$/i;

export function parseProtocollo(protocollo?: string): ProtocolloParsed {
  const raw = (protocollo || '').trim();
  const matchNuovo = REGEX_NUOVO_PROTOCOLLO.exec(raw);
  if (matchNuovo) {
    return {
      formato: 'nuovo',
      prefisso: 'P',
      anno: matchNuovo[1],
      acronimo: matchNuovo[2].toUpperCase() as AcronimoProtocollo,
      progressivo: parseInt(matchNuovo[3], 10),
      progressivoRaw: matchNuovo[3].padStart(4, '0'),
      raw,
    };
  }

  const matchLegacy = REGEX_LEGACY_PROTOCOLLO.exec(raw);
  if (matchLegacy) {
    return {
      formato: 'legacy',
      prefisso: 'PROT',
      anno: matchLegacy[1],
      acronimo: null,
      progressivo: parseInt(matchLegacy[2], 10),
      progressivoRaw: matchLegacy[2],
      raw,
    };
  }

  const fallbackAnno = /\b(20\d{2}|19\d{2})\b/.exec(raw)?.[1] || null;
  const fallbackAcronimo = /\b(AS|CD|PR|TE)\b/i.exec(raw)?.[1]?.toUpperCase() as
    | AcronimoProtocollo
    | undefined;

  return {
    formato: 'custom',
    prefisso: raw.split(/[._-]/)[0] || '',
    anno: fallbackAnno,
    acronimo: fallbackAcronimo || null,
    progressivo: null,
    progressivoRaw: null,
    raw,
  };
}

export function generaNumeroProtocollo(
  dataIso: string,
  protocolliEsistenti: string[],
  acronimo: AcronimoProtocollo = 'AS'
): string {
  const annoMatch = /^(\d{4})/.exec((dataIso || '').trim());
  const anno = annoMatch ? annoMatch[1] : new Date().toISOString().slice(0, 4);
  const acr = (acronimo || 'AS').toUpperCase() as AcronimoProtocollo;
  const prefisso = `P.${anno}_${acr}_`;

  let maxProgressivo = 0;
  for (const p of protocolliEsistenti) {
    if (!p) continue;
    const norm = p.trim().toUpperCase();
    if (norm.startsWith(prefisso.toUpperCase())) {
      const parteNum = norm.slice(prefisso.length);
      const num = parseInt(parteNum, 10);
      if (!Number.isNaN(num) && num > maxProgressivo) {
        maxProgressivo = num;
      }
    }
  }

  const prossimo = String(maxProgressivo + 1).padStart(4, '0');
  return `${prefisso}${prossimo}`;
}

export function matchRicercaProtocollo(params: {
  protocollo?: string;
  data?: string;
  acronimoFallback?: AcronimoProtocollo | null;
  filtroAnno?: string;
  filtroAcronimo?: 'tutti' | AcronimoProtocollo;
  query?: string;
  altriCampi?: (string | undefined | null)[];
}): boolean {
  const parsed = parseProtocollo(params.protocollo);
  const annoRecord = parsed.anno || (params.data ? params.data.slice(0, 4) : null);
  const acronimoRecord = parsed.acronimo || params.acronimoFallback || null;

  if (params.filtroAnno && params.filtroAnno !== 'tutti') {
    if (annoRecord !== params.filtroAnno) return false;
  }

  if (params.filtroAcronimo && params.filtroAcronimo !== 'tutti') {
    if (acronimoRecord !== params.filtroAcronimo) return false;
  }

  const q = (params.query || '').trim().toLowerCase();
  if (!q) return true;

  const protLower = (params.protocollo || '').toLowerCase();
  const campiTesto = [
    protLower,
    annoRecord || '',
    acronimoRecord ? acronimoRecord.toLowerCase() : '',
    parsed.progressivo !== null ? String(parsed.progressivo) : '',
    parsed.progressivoRaw || '',
    ...(params.altriCampi || []).map((c) => (c || '').toLowerCase()),
  ];

  // Match diretto sull'intera stringa di ricerca
  if (campiTesto.some((c) => c && c.includes(q))) {
    return true;
  }

  // Match multi-token sui parametri di composizione separati da spazi (es. "2026 PR 12" o "P.2026 TE")
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    return tokens.every((tok) => {
      if (campiTesto.some((c) => c && c.includes(tok))) return true;
      if (/^\d+$/.test(tok) && parsed.progressivo !== null) {
        return parsed.progressivo === parseInt(tok, 10);
      }
      return false;
    });
  }

  return false;
}

export function formatEuro(valore: number): string {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
  }).format(Number.isFinite(valore) ? valore : 0);
}

const ETICHETTA_CATEGORIA_ATTO: Record<AttoPresidente['categoria'], string> = {
  lettera_intenti_proposta: 'Lettera Intenti / Proposta Incarico',
  affidamento_incarico: 'Affidamento Incarico Professionale',
  atto_nomina: 'Atto di Nomina',
  mandato_pagamento: 'Mandato di Pagamento',
  convenzione_terzi: 'Convenzione vs Terzi',
  progetto_formativo: 'Progetto Formativo',
};

export function costruisciAlboProtocollo(params: {
  convAssemblee: ConvocazioneAssemblea[];
  verbAssemblee: VerbaleAssemblea[];
  convConsigli: ConvocazioneConsiglio[];
  verbConsigli: VerbaleConsiglio[];
  attiPresidente: AttoPresidente[];
  cariche: CaricaAssociativa[];
  soci: Socio[];
  alboAutonomo?: VoceAlboAutonoma[];
  rimborsi?: RichiestaRimborsoSpese[];
  fatture?: FatturaTesoriere[];
  movimenti?: MovimentoPrimaNota[];
}): VoceAlboProtocollo[] {
  const voci: VoceAlboProtocollo[] = [];

  for (const aa of params.alboAutonomo || []) {
    const parsed = parseProtocollo(aa.protocollo);
    voci.push({
      id: `albo-${aa.id}`,
      protocollo: aa.protocollo,
      data: aa.data,
      area: 'Protocollo Generale',
      acronimo: aa.acronimo || parsed.acronimo || undefined,
      tipologia: aa.tipologia,
      oggetto: aa.oggetto,
      soggettoRiferimento: aa.soggettoRiferimento,
      direzione: aa.direzione,
      note: aa.note,
      sourceCollection: 'albo_protocollo',
      sourceId: aa.id,
    });
  }

  for (const c of params.convAssemblee) {
    const parsed = parseProtocollo(c.protocollo);
    voci.push({
      id: `conv-ass-${c.id}`,
      protocollo: c.protocollo,
      data: c.dataConvocazione,
      area: 'Assemblea',
      acronimo: parsed.acronimo || 'AS',
      tipologia: `Convocazione Assemblea (${c.tipoAssemblea}) — 1ª/2ª`,
      oggetto: c.ordineDelGiorno,
      soggettoRiferimento: `1ª: ${c.primaData} ${c.primaOra} · 2ª: ${c.secondaData} ${c.secondaOra}`,
      sourceCollection: 'conv_assemblee',
      sourceId: c.id,
    });
  }

  for (const v of params.verbAssemblee) {
    const parsed = parseProtocollo(v.protocollo);
    voci.push({
      id: `verb-ass-${v.id}`,
      protocollo: v.protocollo,
      data: v.dataSeduta,
      area: 'Assemblea',
      acronimo: parsed.acronimo || 'AS',
      tipologia: `Verbale Assemblea (${v.numeroVerbale})`,
      oggetto: v.ordineDelGiorno,
      soggettoRiferimento: v.convocazioneRiferimento,
      sourceCollection: 'verb_assemblee',
      sourceId: v.id,
    });
  }

  for (const cc of params.convConsigli) {
    const parsed = parseProtocollo(cc.protocollo);
    voci.push({
      id: `conv-cd-${cc.id}`,
      protocollo: cc.protocollo,
      data: cc.dataInvio || cc.dataSeduta,
      area: 'Consiglio Direttivo',
      acronimo: parsed.acronimo || 'CD',
      tipologia: `Convocazione Consiglio (${cc.tipoSeduta})`,
      oggetto: cc.ordineDelGiorno,
      soggettoRiferimento: `Seduta ${cc.dataSeduta} ${cc.oraSeduta}`,
      sourceCollection: 'conv_consigli',
      sourceId: cc.id,
    });
  }

  for (const vc of params.verbConsigli) {
    const parsed = parseProtocollo(vc.protocollo);
    voci.push({
      id: `verb-cd-${vc.id}`,
      protocollo: vc.protocollo,
      data: vc.dataSeduta,
      area: 'Consiglio Direttivo',
      acronimo: parsed.acronimo || 'CD',
      tipologia: `Verbale Consiglio (${vc.numeroVerbale})`,
      oggetto: vc.ordineDelGiorno,
      soggettoRiferimento: `Delibere: ${vc.delibere?.length || 0}`,
      sourceCollection: 'verb_consigli',
      sourceId: vc.id,
    });

    for (const del of vc.delibere || []) {
      if (!del.protocollo) continue;
      const parsedDel = parseProtocollo(del.protocollo);
      voci.push({
        id: `delib-cd-${vc.id}-${del.id}`,
        protocollo: del.protocollo,
        data: vc.dataSeduta,
        area: 'Consiglio Direttivo',
        acronimo: parsedDel.acronimo || 'CD',
        tipologia: `${del.numero} (${del.esito.toUpperCase()})`,
        oggetto: del.oggetto,
        soggettoRiferimento: `${vc.numeroVerbale} · Fav ${del.votiFavorevoli} / Contr ${del.votiContrari} / Ast ${del.astenuti}`,
        sourceCollection: 'verb_consigli',
        sourceId: vc.id,
        deliberaId: del.id,
      });
    }
  }

  for (const ap of params.attiPresidente) {
    const parsed = parseProtocollo(ap.protocollo);
    const acr = ap.organoEmittente || parsed.acronimo || 'PR';
    voci.push({
      id: `atto-pres-${ap.id}`,
      protocollo: ap.protocollo,
      data: ap.dataAtto,
      area: acr === 'TE' ? 'Tesoreria' : 'Presidenza',
      acronimo: acr,
      tipologia: ETICHETTA_CATEGORIA_ATTO[ap.categoria] || ap.categoria,
      oggetto: ap.titolo,
      soggettoRiferimento: ap.controparte,
      sourceCollection: 'atti_presidente',
      sourceId: ap.id,
    });
  }

  for (const ca of params.cariche) {
    if (ca.protocolloNomina) {
      const parsed = parseProtocollo(ca.protocolloNomina);
      const socio = params.soci.find((s) => s.id === ca.socioId);
      const ruoloTxt = ca.ruolo === 'Altro' && ca.ruoloPersonalizzato ? ca.ruoloPersonalizzato : ca.ruolo;
      voci.push({
        id: `carica-${ca.id}`,
        protocollo: ca.protocolloNomina,
        data: ca.dataInizio,
        area: 'Cariche',
        acronimo: parsed.acronimo || 'AS',
        tipologia: `Nomina Carica: ${ruoloTxt}`,
        oggetto: `Assegnazione carica ${ruoloTxt}`,
        soggettoRiferimento: socio ? `${socio.cognome} ${socio.nome}` : undefined,
        sourceCollection: 'cariche',
        sourceId: ca.id,
      });
    }
  }

  for (const rim of params.rimborsi || []) {
    if (!rim.protocollo) continue;
    const parsed = parseProtocollo(rim.protocollo);
    const acr = rim.organoEmittente || parsed.acronimo || 'TE';
    const socio = params.soci.find((s) => s.id === rim.socioId);
    voci.push({
      id: `rimborso-${rim.id}`,
      protocollo: rim.protocollo,
      data: rim.dataRichiesta,
      area: acr === 'PR' ? 'Presidenza' : 'Rimborsi Spese',
      acronimo: acr,
      tipologia: `Rimborso Spese (${rim.stato.toUpperCase()}) · RUNTS A.5`,
      oggetto: rim.attivitaOEventoRiferimento,
      soggettoRiferimento: `${socio ? `${socio.cognome} ${socio.nome} · ` : ''}${formatEuro(rim.totaleRimborso)}`,
      direzione: 'uscita',
      sourceCollection: 'rimborsi_spese',
      sourceId: rim.id,
    });
  }

  for (const fat of params.fatture || []) {
    if (!fat.protocollo) continue;
    const parsed = parseProtocollo(fat.protocollo);
    const acr = fat.organoEmittente || parsed.acronimo || 'TE';
    const isEmessa = fat.direzione === 'emessa_vs_terzi';
    voci.push({
      id: `fattura-${fat.id}`,
      protocollo: fat.protocollo,
      data: fat.dataEmissione,
      area: acr === 'PR' ? 'Presidenza' : 'Tesoreria',
      acronimo: acr,
      tipologia: isEmessa ? `Fattura Emessa ${fat.numeroFattura}` : `Fattura Ricevuta ${fat.numeroFattura}`,
      oggetto: `${fat.soggettoTerzo} — ${formatEuro(fat.totaleDocumento)}`,
      soggettoRiferimento: `${fat.statoPagamento.replace('_', ' ').toUpperCase()}${fat.cfPivaTerzo ? ` · ${fat.cfPivaTerzo}` : ''}`,
      direzione: isEmessa ? 'uscita' : 'entrata',
      sourceCollection: 'fatture',
      sourceId: fat.id,
    });
  }

  for (const mov of params.movimenti || []) {
    // I movimenti generati da Rimborso/Fattura/Mandato mantengono il collegamento al protocollo d'origine senza duplicare la voce in Albo
    if (!mov.protocollo || mov.richiestaRimborsoId || mov.fatturaId || mov.attoPresidenteId) continue;
    const parsed = parseProtocollo(mov.protocollo);
    const acr = mov.organoEmittente || parsed.acronimo || 'TE';
    const socio = mov.socioId ? params.soci.find((s) => s.id === mov.socioId) : undefined;
    voci.push({
      id: `primanota-${mov.id}`,
      protocollo: mov.protocollo,
      data: mov.data,
      area: acr === 'PR' ? 'Presidenza' : 'Prima Nota',
      acronimo: acr,
      tipologia: `Prima Nota (${mov.tipo.toUpperCase()} · ${mov.canale.toUpperCase()} · RUNTS ${mov.categoriaRunts})`,
      oggetto: mov.descrizione,
      soggettoRiferimento: `${formatEuro(mov.importo)}${socio ? ` · ${socio.cognome} ${socio.nome}` : ''}${mov.numeroRicevuta ? ` · Rif: ${mov.numeroRicevuta}` : ''}`,
      direzione: mov.tipo === 'entrata' ? 'entrata' : 'uscita',
      sourceCollection: 'primanota',
      sourceId: mov.id,
    });
  }

  return voci.sort((a, b) => {
    const cmpData = b.data.localeCompare(a.data);
    if (cmpData !== 0) return cmpData;
    return b.protocollo.localeCompare(a.protocollo);
  });
}