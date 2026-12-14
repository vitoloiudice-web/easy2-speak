import { useState, useMemo } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import {
  formatEuro,
  generaNumeroProtocollo,
  matchRicercaProtocollo,
  parseProtocollo,
} from '../utils/protocollo';
import {
  type FatturaTesoriere,
  type OrganoEmittenteProtocollo,
  type RigaFattura
} from '../types';
import { useDialog } from './DialogProvider';
import {
  Receipt, Plus, Printer, Download, Trash2, CheckCircle2, Wallet, X, Edit2, Search
} from 'lucide-react';

interface Props {
  fatture: FatturaTesoriere[];
  protocolliEsistenti: string[];
}

function escapeXml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function calcolaTotaliRighe(righe: RigaFattura[]) {
  let imponibile = 0;
  let ivaTotale = 0;

  for (const r of righe) {
    const q = Number(r.quantita) || 0;
    const p = Number(r.prezzoUnitario) || 0;
    const aliq = Number(r.aliquotaIvaPct) || 0;
    const rigaImp = q * p;
    const rigaIva = rigaImp * (aliq / 100);
    imponibile += rigaImp;
    ivaTotale += rigaIva;
  }

  return {
    imponibile: Number(imponibile.toFixed(2)),
    ivaTotale: Number(ivaTotale.toFixed(2)),
    totaleDocumento: Number((imponibile + ivaTotale).toFixed(2)),
  };
}

export default function ModuloTesoreriaFatture({ fatture, protocolliEsistenti }: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = new Date().toISOString().split('T')[0];

  const [filtroDirezione, setFiltroDirezione] = useState<'tutte' | FatturaTesoriere['direzione']>('tutte');
  const [filtroAnno, setFiltroAnno] = useState<string>('tutti');
  const [filtroAcronimo, setFiltroAcronimo] = useState<'tutti' | OrganoEmittenteProtocollo>('tutti');
  const [ricerca, setRicerca] = useState('');
  const [modaleAperta, setModaleAperta] = useState(false);
  const [fatturaInModifica, setFatturaInModifica] = useState<FatturaTesoriere | null>(null);

  // Form fattura (nuova / modifica)
  const [organoEmittente, setOrganoEmittente] = useState<OrganoEmittenteProtocollo>('TE');
  const [protocollo, setProtocollo] = useState('');
  const [direzione, setDirezione] = useState<FatturaTesoriere['direzione']>('emessa_vs_terzi');
  const [numeroFattura, setNumeroFattura] = useState('');
  const [dataEmissione, setDataEmissione] = useState(oggi);
  const [dataScadenza, setDataScadenza] = useState('');
  const [soggettoTerzo, setSoggettoTerzo] = useState('');
  const [cfPivaTerzo, setCfPivaTerzo] = useState('');
  const [codiceDestinatarioSdi, setCodiceDestinatarioSdi] = useState('0000000');
  const [pecTerzo, setPecTerzo] = useState('');
  const [statoPagamento, setStatoPagamento] = useState<FatturaTesoriere['statoPagamento']>('da_pagare');
  const [righe, setRighe] = useState<RigaFattura[]>([
    { descrizione: '', quantita: 1, prezzoUnitario: 0, aliquotaIvaPct: 0 },
  ]);
  const [note, setNote] = useState('');

  const anteprimaTotali = useMemo(() => calcolaTotaliRighe(righe), [righe]);

  const anniDisponibili = useMemo(() => {
    const s = new Set<string>([oggi.slice(0, 4)]);
    for (const f of fatture) {
      const yr = parseProtocollo(f.protocollo).anno || f.dataEmissione?.slice(0, 4);
      if (yr) s.add(yr);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [fatture, oggi]);

  const fattureFiltrate = useMemo(() => {
    return [...fatture]
      .filter((f) => {
        if (filtroDirezione !== 'tutte' && f.direzione !== filtroDirezione) return false;
        const acr = f.organoEmittente || parseProtocollo(f.protocollo).acronimo || 'TE';
        return matchRicercaProtocollo({
          protocollo: f.protocollo,
          data: f.dataEmissione,
          acronimoFallback: acr,
          filtroAnno,
          filtroAcronimo,
          query: ricerca,
          altriCampi: [f.numeroFattura, f.soggettoTerzo, f.cfPivaTerzo, f.note],
        });
      })
      .sort((a, b) => b.dataEmissione.localeCompare(a.dataEmissione));
  }, [fatture, filtroDirezione, filtroAnno, filtroAcronimo, ricerca]);

  const totaleEmesso = useMemo(
    () =>
      fatture
        .filter((f) => f.direzione === 'emessa_vs_terzi')
        .reduce((acc, f) => acc + (f.totaleDocumento || 0), 0),
    [fatture]
  );

  const totaleRicevuto = useMemo(
    () =>
      fatture
        .filter((f) => f.direzione === 'ricevuta_da_terzi')
        .reduce((acc, f) => acc + (f.totaleDocumento || 0), 0),
    [fatture]
  );

  const apriNuovaFattura = (dir: FatturaTesoriere['direzione']) => {
    const prog = String(fatture.filter((f) => f.direzione === dir).length + 1).padStart(3, '0');
    const anno = oggi.slice(0, 4);
    setFatturaInModifica(null);
    setOrganoEmittente('TE');
    setProtocollo(generaNumeroProtocollo(oggi, protocolliEsistenti, 'TE'));
    setDirezione(dir);
    setNumeroFattura(dir === 'emessa_vs_terzi' ? `FE-${anno}-${prog}` : `FR-${anno}-${prog}`);
    setDataEmissione(oggi);
    setDataScadenza('');
    setSoggettoTerzo('');
    setCfPivaTerzo('');
    setCodiceDestinatarioSdi('0000000');
    setPecTerzo('');
    setStatoPagamento('da_pagare');
    setRighe([{ descrizione: '', quantita: 1, prezzoUnitario: 0, aliquotaIvaPct: 0 }]);
    setNote('');
    setModaleAperta(true);
  };

  const handleCambioOrganoNuovo = (nuovoOrgano: OrganoEmittenteProtocollo) => {
    setOrganoEmittente(nuovoOrgano);
    if (!fatturaInModifica) {
      setProtocollo(generaNumeroProtocollo(dataEmissione, protocolliEsistenti, nuovoOrgano));
    }
  };

  const apriModificaFattura = (f: FatturaTesoriere) => {
    const acrParsed = parseProtocollo(f.protocollo).acronimo;
    const org: OrganoEmittenteProtocollo =
      f.organoEmittente || (acrParsed === 'PR' ? 'PR' : 'TE');
    setFatturaInModifica(f);
    setOrganoEmittente(org);
    setProtocollo(f.protocollo || generaNumeroProtocollo(f.dataEmissione, protocolliEsistenti, org));
    setDirezione(f.direzione);
    setNumeroFattura(f.numeroFattura);
    setDataEmissione(f.dataEmissione);
    setDataScadenza(f.dataScadenza || '');
    setSoggettoTerzo(f.soggettoTerzo);
    setCfPivaTerzo(f.cfPivaTerzo || '');
    setCodiceDestinatarioSdi(f.codiceDestinatarioSdi || '0000000');
    setPecTerzo(f.pecTerzo || '');
    setStatoPagamento(f.statoPagamento);
    setRighe(
      f.righe?.length
        ? f.righe.map((r) => ({ ...r }))
        : [{ descrizione: '', quantita: 1, prezzoUnitario: 0, aliquotaIvaPct: 0 }]
    );
    setNote(f.note || '');
    setModaleAperta(true);
  };

  const aggiornaRiga = (idx: number, campo: keyof RigaFattura, valore: string | number) => {
    setRighe((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        if (campo === 'descrizione') return { ...r, descrizione: String(valore) };
        return { ...r, [campo]: Number(valore) };
      })
    );
  };

  const aggiungiRiga = () => {
    setRighe((prev) => [...prev, { descrizione: '', quantita: 1, prezzoUnitario: 0, aliquotaIvaPct: 0 }]);
  };

  const rimuoviRiga = (idx: number) => {
    if (righe.length <= 1) return;
    setRighe((prev) => prev.filter((_, i) => i !== idx));
  };

  const salvaFattura = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!soggettoTerzo.trim() || !numeroFattura.trim()) return;

    const righeValide = righe.map((r) => ({
      descrizione: r.descrizione.trim() || 'Prestazione / Servizio',
      quantita: Math.max(0.01, Number(r.quantita) || 1),
      prezzoUnitario: Number(r.prezzoUnitario) || 0,
      aliquotaIvaPct: Number(r.aliquotaIvaPct) || 0,
    }));

    const tot = calcolaTotaliRighe(righeValide);
    const prot =
      protocollo.trim() ||
      generaNumeroProtocollo(dataEmissione, protocolliEsistenti, organoEmittente);
    const payload = {
      protocollo: prot,
      organoEmittente,
      direzione,
      numeroFattura: numeroFattura.trim(),
      dataEmissione,
      dataScadenza: dataScadenza || null,
      soggettoTerzo: soggettoTerzo.trim(),
      cfPivaTerzo: cfPivaTerzo.trim() || null,
      codiceDestinatarioSdi: codiceDestinatarioSdi.trim() || '0000000',
      pecTerzo: pecTerzo.trim() || null,
      righe: righeValide,
      imponibile: tot.imponibile,
      ivaTotale: tot.ivaTotale,
      totaleDocumento: tot.totaleDocumento,
      statoPagamento,
      note: note.trim() || null,
    };

    if (fatturaInModifica) {
      await updateDoc(doc(db, 'fatture', fatturaInModifica.id), payload);
    } else {
      await addDoc(collection(db, 'fatture'), {
        ...payload,
        registrataInPrimaNota: false,
      });
    }

    setModaleAperta(false);
    setFatturaInModifica(null);
  };

  const segnaSaldata = async (f: FatturaTesoriere) => {
    const nuovoStato: FatturaTesoriere['statoPagamento'] =
      f.direzione === 'emessa_vs_terzi' ? 'incassata' : 'pagata';
    await updateDoc(doc(db, 'fatture', f.id), { statoPagamento: nuovoStato });
  };

  const registraInPrimaNota = async (f: FatturaTesoriere) => {
    if (f.registrataInPrimaNota) return;
    const isEmessa = f.direzione === 'emessa_vs_terzi';
    const org: OrganoEmittenteProtocollo =
      f.organoEmittente || (parseProtocollo(f.protocollo).acronimo === 'PR' ? 'PR' : 'TE');
    const protOrigine =
      f.protocollo || generaNumeroProtocollo(f.dataEmissione, protocolliEsistenti, org);

    await addDoc(collection(db, 'primanota'), {
      protocollo: protOrigine,
      organoEmittente: org,
      data: f.dataEmissione,
      tipo: isEmessa ? 'entrata' : 'uscita',
      canale: 'banca',
      importo: f.totaleDocumento,
      categoriaRunts: isEmessa ? 'A.7' : 'A.2',
      descrizione: `${isEmessa ? 'Fattura emessa' : 'Fattura ricevuta'} n. ${f.numeroFattura} (${protOrigine}) — ${f.soggettoTerzo}`,
      socioId: null,
      numeroRicevuta: f.numeroFattura,
      allegati: [],
      fatturaId: f.id,
    });
    await updateDoc(doc(db, 'fatture', f.id), {
      registrataInPrimaNota: true,
      protocollo: protOrigine,
      organoEmittente: org,
    });
  };

  const eliminaFattura = async (f: FatturaTesoriere) => {
    const ok = await conferma({
      titolo: 'Elimina Fattura',
      messaggio: `Eliminare la fattura ${f.numeroFattura}?`,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'fatture', f.id));
      if (fatturaInModifica?.id === f.id) {
        setFatturaInModifica(null);
        setModaleAperta(false);
      }
      notifica(`Fattura ${f.numeroFattura} eliminata.`, 'success');
    } catch (err: any) {
      notifica(err?.message || "Errore durante l'eliminazione della fattura.", 'error');
    }
  };

  const esportaXmlFatturaElettronica = (f: FatturaTesoriere) => {
    const dettaglioXml = (f.righe || [])
      .map(
        (r, index) => `
      <DettaglioLinee>
        <NumeroLinea>${index + 1}</NumeroLinea>
        <Descrizione>${escapeXml(r.descrizione)}</Descrizione>
        <Quantita>${(Number(r.quantita) || 1).toFixed(2)}</Quantita>
        <PrezzoUnitario>${(Number(r.prezzoUnitario) || 0).toFixed(2)}</PrezzoUnitario>
        <PrezzoTotale>${((Number(r.quantita) || 1) * (Number(r.prezzoUnitario) || 0)).toFixed(2)}</PrezzoTotale>
        <AliquotaIVA>${(Number(r.aliquotaIvaPct) || 0).toFixed(2)}</AliquotaIVA>
      </DettaglioLinee>`
      )
      .join('');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<p:FatturaElettronica versione="FPR12" xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2">
  <FatturaElettronicaHeader>
    <DatiTrasmissione>
      <IdTrasmittente>
        <IdPaese>IT</IdPaese>
        <IdCodice>${escapeXml(BRAND.codiceFiscaleEnte || '00000000000')}</IdCodice>
      </IdTrasmittente>
      <ProgressivoInvio>${escapeXml(f.numeroFattura)}</ProgressivoInvio>
      <FormatoTrasmissione>FPR12</FormatoTrasmissione>
      <CodiceDestinatario>${escapeXml(f.codiceDestinatarioSdi || '0000000')}</CodiceDestinatario>
      ${f.pecTerzo ? `<PECDestinatario>${escapeXml(f.pecTerzo)}</PECDestinatario>` : ''}
    </DatiTrasmissione>
    <CedentePrestatore>
      <DatiAnagrafici>
        <CodiceFiscale>${escapeXml(BRAND.codiceFiscaleEnte || '00000000000')}</CodiceFiscale>
        <Anagrafica>
          <Denominazione>${escapeXml(BRAND.nomeEnte)}</Denominazione>
        </Anagrafica>
      </DatiAnagrafici>
    </CedentePrestatore>
    <CessionarioCommittente>
      <DatiAnagrafici>
        <CodiceFiscale>${escapeXml(f.cfPivaTerzo || '00000000000')}</CodiceFiscale>
        <Anagrafica>
          <Denominazione>${escapeXml(f.soggettoTerzo)}</Denominazione>
        </Anagrafica>
      </DatiAnagrafici>
    </CessionarioCommittente>
  </FatturaElettronicaHeader>
  <FatturaElettronicaBody>
    <DatiGenerali>
      <DatiGeneraliDocumento>
        <TipoDocumento>TD01</TipoDocumento>
        <Divisa>EUR</Divisa>
        <Data>${escapeXml(f.dataEmissione)}</Data>
        <Numero>${escapeXml(f.numeroFattura)}</Numero>
        <ImportoTotaleDocumento>${(f.totaleDocumento || 0).toFixed(2)}</ImportoTotaleDocumento>
      </DatiGeneraliDocumento>
    </DatiGenerali>
    <DatiBeniServizi>${dettaglioXml}
    </DatiBeniServizi>
  </FatturaElettronicaBody>
</p:FatturaElettronica>`;

    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FatturaPA_${f.numeroFattura}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const stampaFattura = (f: FatturaTesoriere) => {
    const w = window.open('', '_blank', 'width=900,height=650');
    if (!w) return;

    const righeHtml = (f.righe || [])
      .map(
        (r) => `
        <tr>
          <td>${r.descrizione}</td>
          <td style="text-align:right">${r.quantita}</td>
          <td style="text-align:right">${formatEuro(r.prezzoUnitario)}</td>
          <td style="text-align:right">${r.aliquotaIvaPct}%</td>
          <td style="text-align:right">${formatEuro(r.quantita * r.prezzoUnitario)}</td>
        </tr>
      `
      )
      .join('');

    w.document.write(`
      <html>
        <head>
          <title>Fattura ${f.numeroFattura}</title>
          <style>
            @page { size: A4 portrait; margin: 18mm; }
            body { font-family: Arial, sans-serif; color: #0f172a; font-size: 12px; }
            h1 { font-size: 16px; margin: 0 0 4px 0; color: ${BRAND.colorePrimarioHex}; }
            .meta { font-size: 11px; color: #475569; margin-bottom: 16px; border-bottom: 1px solid #cbd5e1; padding-bottom: 8px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { border: 1px solid #94a3b8; padding: 6px 8px; text-align: left; font-size: 11px; }
            th { background: #f1f5f9; text-transform: uppercase; font-size: 10px; }
            .totals { margin-top: 14px; text-align: right; font-size: 12px; }
          </style>
        </head>
        <body>
          <h1>${BRAND.nomeEnte} — ${f.direzione === 'emessa_vs_terzi' ? 'FATTURA EMESSA VS TERZI' : 'FATTURA RICEVUTA DA TERZI'}</h1>
          <div class="meta">
            Numero: <strong>${f.numeroFattura}</strong> · Data: <strong>${f.dataEmissione}</strong> · Controparte: <strong>${f.soggettoTerzo}</strong>
            ${f.cfPivaTerzo ? ` · C.F./P.IVA: ${f.cfPivaTerzo}` : ''}
          </div>
          <table>
            <thead>
              <tr>
                <th>Descrizione</th>
                <th style="text-align:right">Q.tà</th>
                <th style="text-align:right">Prezzo Un.</th>
                <th style="text-align:right">IVA</th>
                <th style="text-align:right">Imponibile Riga</th>
              </tr>
            </thead>
            <tbody>${righeHtml}</tbody>
          </table>
          <div class="totals">
            <div>Imponibile: <strong>${formatEuro(f.imponibile)}</strong></div>
            <div>IVA: <strong>${formatEuro(f.ivaTotale)}</strong></div>
            <div>Totale Documento: <strong>${formatEuro(f.totaleDocumento)}</strong></div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    w.document.close();
  };

  return (
    <div className="space-y-6">
      {/* KPI TESORERIA */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs font-bold uppercase text-slate-500">Fatture Emesse vs Terzi</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{formatEuro(totaleEmesso)}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs font-bold uppercase text-slate-500">Fatture Ricevute da Terzi</div>
          <div className="text-2xl font-bold text-rose-700 mt-1">{formatEuro(totaleRicevuto)}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs font-bold uppercase text-slate-500">Documenti Registrati</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{fatture.length}</div>
        </div>
      </div>

      {/* BARRA AZIONI E FILTRI */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4" style={{ color: BRAND.colorePrimarioHex }} />
            <select
              value={filtroDirezione}
              onChange={(e) => setFiltroDirezione(e.target.value as any)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
            >
              <option value="tutte">Tutte le fatture ({fatture.length})</option>
              <option value="emessa_vs_terzi">Emesse vs Terzi</option>
              <option value="ricevuta_da_terzi">Ricevute da Terzi</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => apriNuovaFattura('emessa_vs_terzi')}
              style={{ backgroundColor: BRAND.colorePrimarioHex }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 hover:opacity-95 text-white rounded-lg text-xs font-semibold"
            >
              <Plus className="w-4 h-4" /> Emetti Fattura vs Terzi
            </button>
            <button
              type="button"
              onClick={() => apriNuovaFattura('ricevuta_da_terzi')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold"
            >
              <Plus className="w-4 h-4" /> Registra Fattura da Terzi
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cerca P.2026_TE_0001, anno, PR/TE, progressivo, n. fattura, controparte..."
              value={ricerca}
              onChange={(e) => setRicerca(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <select
            value={filtroAnno}
            onChange={(e) => setFiltroAnno(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="tutti">Tutti gli anni</option>
            {anniDisponibili.map((y) => (
              <option key={y} value={y}>
                Anno {y}
              </option>
            ))}
          </select>
          <select
            value={filtroAcronimo}
            onChange={(e) => setFiltroAcronimo(e.target.value as any)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="tutti">TE + PR</option>
            <option value="TE">Solo TE (Tesoreria)</option>
            <option value="PR">Solo PR (Presidente)</option>
          </select>
        </div>
      </div>

      {/* TABELLA FATTURE */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                <th className="py-2.5 px-4 font-bold">Protocollo / N. / Data</th>
                <th className="py-2.5 px-4 font-bold">Tipo & Soggetto Terzo</th>
                <th className="py-2.5 px-4 font-bold text-right">Totale</th>
                <th className="py-2.5 px-4 font-bold">Stato & Prima Nota</th>
                <th className="py-2.5 px-4 font-bold text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {fattureFiltrate.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Nessuna fattura registrata per i filtri selezionati.
                  </td>
                </tr>
              ) : (
                fattureFiltrate.map((f) => {
                  const isEmessa = f.direzione === 'emessa_vs_terzi';
                  const saldata = f.statoPagamento === 'incassata' || f.statoPagamento === 'pagata';

                  return (
                    <tr key={f.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                        {f.protocollo && (
                          <div className="inline-block font-bold px-1.5 py-0.5 mb-0.5 rounded bg-slate-100 text-slate-800">
                            {f.protocollo}
                          </div>
                        )}
                        <div className="font-bold text-slate-900">{f.numeroFattura}</div>
                        <div className="text-slate-500">{f.dataEmissione}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                            isEmessa ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {isEmessa ? 'Emessa vs Terzi' : 'Ricevuta da Terzi'}
                        </span>
                        <div className="font-bold text-slate-900 mt-1">{f.soggettoTerzo}</div>
                        {f.cfPivaTerzo && <div className="text-xs font-mono text-slate-500">{f.cfPivaTerzo}</div>}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatEuro(f.totaleDocumento)}
                      </td>
                      <td className="py-3 px-4 text-xs space-y-1">
                        <div>
                          <span
                            className={`px-2 py-0.5 rounded-full font-semibold border ${
                              saldata
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {f.statoPagamento.replace('_', ' ')}
                          </span>
                        </div>
                        <div>
                          {f.registrataInPrimaNota ? (
                            <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> In Prima Nota
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => registraInPrimaNota(f)}
                              className="text-blue-800 hover:underline font-semibold inline-flex items-center gap-1"
                            >
                              <Wallet className="w-3.5 h-3.5" /> Registra in Prima Nota
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                        {!saldata && (
                          <button
                            type="button"
                            onClick={() => segnaSaldata(f)}
                            className="px-2 py-1 text-xs bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-semibold"
                          >
                            {isEmessa ? 'Incassata' : 'Pagata'}
                          </button>
                        )}
                        {isEmessa && (
                          <button
                            type="button"
                            onClick={() => esportaXmlFatturaElettronica(f)}
                            className="p-1.5 text-slate-700 hover:bg-slate-100 rounded-lg inline-flex items-center"
                            title="Scarica XML FatturaPA"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => stampaFattura(f)}
                          className="p-1.5 text-slate-700 hover:bg-slate-100 rounded-lg inline-flex items-center"
                          title="Stampa fattura"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => apriModificaFattura(f)}
                          className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg inline-flex items-center"
                          title="Modifica fattura"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => eliminaFattura(f)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg inline-flex items-center"
                          title="Elimina fattura"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODALE NUOVA / MODIFICA FATTURA */}
      {modaleAperta && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {fatturaInModifica
                  ? `Modifica Fattura ${fatturaInModifica.numeroFattura}`
                  : direzione === 'emessa_vs_terzi'
                    ? 'Nuova Fattura Emessa vs Terzi'
                    : 'Registra Fattura Ricevuta da Terzi'}
              </h3>
              <button onClick={() => setModaleAperta(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaFattura} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Emanato da *</label>
                  <select
                    value={organoEmittente}
                    onChange={(e) => handleCambioOrganoNuovo(e.target.value as OrganoEmittenteProtocollo)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                  >
                    <option value="TE">TE — Tesoreria</option>
                    <option value="PR">PR — Presidente</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Protocollo Albo *</label>
                  <input type="text" required value={protocollo} onChange={(e) => setProtocollo(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Numero Fattura *</label>
                  <input type="text" required value={numeroFattura} onChange={(e) => setNumeroFattura(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Data Emissione *</label>
                  <input type="date" required value={dataEmissione} onChange={(e) => setDataEmissione(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Scadenza</label>
                  <input type="date" value={dataScadenza} onChange={(e) => setDataScadenza(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Soggetto Terzo (Cliente / Fornitore) *</label>
                  <input type="text" required value={soggettoTerzo} onChange={(e) => setSoggettoTerzo(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">C.F. / P.IVA Terzo</label>
                  <input type="text" value={cfPivaTerzo} onChange={(e) => setCfPivaTerzo(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                </div>
              </div>

              {direzione === 'emessa_vs_terzi' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Codice Destinatario SDI</label>
                    <input type="text" maxLength={7} value={codiceDestinatarioSdi} onChange={(e) => setCodiceDestinatarioSdi(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">PEC Destinatario</label>
                    <input type="email" value={pecTerzo} onChange={(e) => setPecTerzo(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs" />
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-slate-600">Righe Documento</span>
                  <button type="button" onClick={aggiungiRiga} className="text-xs font-semibold text-blue-800 hover:underline">
                    + Aggiungi riga
                  </button>
                </div>

                {righe.map((r, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      required
                      placeholder="Descrizione voce *"
                      value={r.descrizione}
                      onChange={(e) => aggiornaRiga(idx, 'descrizione', e.target.value)}
                      className="col-span-5 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={r.quantita}
                      onChange={(e) => aggiornaRiga(idx, 'quantita', e.target.value)}
                      className="col-span-2 px-2 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                      title="Quantità"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={r.prezzoUnitario}
                      onChange={(e) => aggiornaRiga(idx, 'prezzoUnitario', e.target.value)}
                      className="col-span-2 px-2 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                      title="Prezzo unitario"
                    />
                    <input
                      type="number"
                      step="1"
                      min="0"
                      max="100"
                      value={r.aliquotaIvaPct}
                      onChange={(e) => aggiornaRiga(idx, 'aliquotaIvaPct', e.target.value)}
                      className="col-span-2 px-2 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                      title="Aliquota IVA %"
                    />
                    <button
                      type="button"
                      onClick={() => rimuoviRiga(idx)}
                      className="col-span-1 text-red-600 hover:bg-red-50 p-1 rounded flex justify-center"
                      title="Rimuovi riga"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap justify-between text-xs font-mono">
                <span>Imponibile: <strong>{formatEuro(anteprimaTotali.imponibile)}</strong></span>
                <span>IVA: <strong>{formatEuro(anteprimaTotali.ivaTotale)}</strong></span>
                <span>Totale: <strong>{formatEuro(anteprimaTotali.totaleDocumento)}</strong></span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Stato Pagamento</label>
                  <select
                    value={statoPagamento}
                    onChange={(e) => setStatoPagamento(e.target.value as FatturaTesoriere['statoPagamento'])}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="da_pagare">Da pagare / incassare</option>
                    <option value="incassata">Incassata</option>
                    <option value="pagata">Pagata</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Note</label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModaleAperta(false)} className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700">
                  Annulla
                </button>
                <button type="submit" style={{ backgroundColor: BRAND.colorePrimarioHex }} className="px-5 py-2 text-white rounded-lg font-semibold">
                  {fatturaInModifica ? 'Salva Modifiche' : 'Salva Fattura'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}