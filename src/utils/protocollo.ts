import {
  type ConvocazioneAssemblea,
  type VerbaleAssemblea,
  type ConvocazioneConsiglio,
  type VerbaleConsiglio,
  type AttoPresidente,
  type CaricaAssociativa,
  type Socio,
  type VoceAlboAutonoma,
  type VoceAlboProtocollo
} from '../types';

export function generaNumeroProtocollo(
  dataIso: string,
  protocolliEsistenti: string[]
): string {
  const anno = (dataIso || new Date().toISOString().slice(0, 10)).slice(0, 4);
  const prefisso = `PROT-${anno}-`;

  let maxProgressivo = 0;
  for (const p of protocolliEsistenti) {
    if (p && p.startsWith(prefisso)) {
      const numParte = parseInt(p.slice(prefisso.length), 10);
      if (!Number.isNaN(numParte) && numParte > maxProgressivo) {
        maxProgressivo = numParte;
      }
    }
  }

  const prossimo = String(maxProgressivo + 1).padStart(3, '0');
  return `${prefisso}${prossimo}`;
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
}): VoceAlboProtocollo[] {
  const voci: VoceAlboProtocollo[] = [];

  for (const aa of params.alboAutonomo || []) {
    voci.push({
      id: `albo-${aa.id}`,
      protocollo: aa.protocollo,
      data: aa.data,
      area: 'Protocollo Generale',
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
    voci.push({
      id: `conv-ass-${c.id}`,
      protocollo: c.protocollo,
      data: c.dataConvocazione,
      area: 'Assemblea',
      tipologia: `Convocazione Assemblea (${c.tipoAssemblea}) — 1ª/2ª`,
      oggetto: c.ordineDelGiorno,
      soggettoRiferimento: `1ª: ${c.primaData} ${c.primaOra} · 2ª: ${c.secondaData} ${c.secondaOra}`,
      sourceCollection: 'conv_assemblee',
      sourceId: c.id,
    });
  }

  for (const v of params.verbAssemblee) {
    voci.push({
      id: `verb-ass-${v.id}`,
      protocollo: v.protocollo,
      data: v.dataSeduta,
      area: 'Assemblea',
      tipologia: `Verbale Assemblea (${v.numeroVerbale})`,
      oggetto: v.ordineDelGiorno,
      soggettoRiferimento: v.convocazioneRiferimento,
      sourceCollection: 'verb_assemblee',
      sourceId: v.id,
    });
  }

  for (const cc of params.convConsigli) {
    voci.push({
      id: `conv-cd-${cc.id}`,
      protocollo: cc.protocollo,
      data: cc.dataInvio || cc.dataSeduta,
      area: 'Consiglio Direttivo',
      tipologia: `Convocazione Consiglio (${cc.tipoSeduta})`,
      oggetto: cc.ordineDelGiorno,
      soggettoRiferimento: `Seduta ${cc.dataSeduta} ${cc.oraSeduta}`,
      sourceCollection: 'conv_consigli',
      sourceId: cc.id,
    });
  }

  for (const vc of params.verbConsigli) {
    voci.push({
      id: `verb-cd-${vc.id}`,
      protocollo: vc.protocollo,
      data: vc.dataSeduta,
      area: 'Consiglio Direttivo',
      tipologia: `Verbale Consiglio (${vc.numeroVerbale})`,
      oggetto: vc.ordineDelGiorno,
      soggettoRiferimento: `Delibere: ${vc.delibere?.length || 0}`,
      sourceCollection: 'verb_consigli',
      sourceId: vc.id,
    });
  }

  for (const ap of params.attiPresidente) {
    voci.push({
      id: `atto-pres-${ap.id}`,
      protocollo: ap.protocollo,
      data: ap.dataAtto,
      area: 'Presidenza',
      tipologia: ETICHETTA_CATEGORIA_ATTO[ap.categoria] || ap.categoria,
      oggetto: ap.titolo,
      soggettoRiferimento: ap.controparte,
      sourceCollection: 'atti_presidente',
      sourceId: ap.id,
    });
  }

  for (const ca of params.cariche) {
    if (ca.protocolloNomina) {
      const socio = params.soci.find((s) => s.id === ca.socioId);
      const ruoloTxt = ca.ruolo === 'Altro' && ca.ruoloPersonalizzato ? ca.ruoloPersonalizzato : ca.ruolo;
      voci.push({
        id: `carica-${ca.id}`,
        protocollo: ca.protocolloNomina,
        data: ca.dataInizio,
        area: 'Cariche',
        tipologia: `Nomina Carica: ${ruoloTxt}`,
        oggetto: `Assegnazione carica ${ruoloTxt}`,
        soggettoRiferimento: socio ? `${socio.cognome} ${socio.nome}` : undefined,
        sourceCollection: 'cariche',
        sourceId: ca.id,
      });
    }
  }

  return voci.sort((a, b) => {
    const cmpData = b.data.localeCompare(a.data);
    if (cmpData !== 0) return cmpData;
    return b.protocollo.localeCompare(a.protocollo);
  });
}