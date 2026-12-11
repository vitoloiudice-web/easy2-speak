import { useState, useMemo } from 'react';
import {
  type MovimentoPrimaNota,
  type Socio,
  VOCI_RUNTS_ENTRATE,
  VOCI_RUNTS_USCITE
} from '../types';
import { BRAND } from '../branding';
import { Printer, FileCheck2, Receipt } from 'lucide-react';

interface Props {
  movimenti: MovimentoPrimaNota[];
  soci: Socio[];
}

export default function ModuloRunts({ movimenti, soci }: Props) {
  const annoCorrente = String(new Date().getFullYear());
  const [annoBilancio, setAnnoBilancio] = useState(annoCorrente);
  const [nomeAssociazione, setNomeAssociazione] = useState(BRAND.nomeEnte);
  const [cfAssociazione, setCfAssociazione] = useState(BRAND.codiceFiscaleEnte);

  // Aggregazione deterministica Modello D RUNTS
  const bilancioRunts = useMemo(() => {
    const movAnno = movimenti.filter((m) => m.data.startsWith(annoBilancio));

    const mappaEntrate: Record<string, number> = {};
    const mappaUscite: Record<string, number> = {};
    let totEntrate = 0;
    let totUscite = 0;

    movAnno.forEach((m) => {
      if (m.tipo === 'entrata') {
        mappaEntrate[m.categoriaRunts] = (mappaEntrate[m.categoriaRunts] || 0) + m.importo;
        totEntrate += m.importo;
      } else {
        mappaUscite[m.categoriaRunts] = (mappaUscite[m.categoriaRunts] || 0) + m.importo;
        totUscite += m.importo;
      }
    });

    return {
      mappaEntrate,
      mappaUscite,
      totEntrate: Number(totEntrate.toFixed(2)),
      totUscite: Number(totUscite.toFixed(2)),
      avanzo: Number((totEntrate - totUscite).toFixed(2))
    };
  }, [movimenti, annoBilancio]);

  const formatEuro = (n: number) =>
    new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n || 0);

  // Stampa ricevuta fiscale singola (Art. 83 Erogazioni Liberali o Art. 17 Rimborso)
  const stampaRicevuta = (m: MovimentoPrimaNota) => {
    const socio = soci.find((s) => s.id === m.socioId);
    const isErogazione = m.categoriaRunts === 'A.4';
    const titoloDoc = isErogazione
      ? 'RICEVUTA DI EROGAZIONE LIBERALE IN DENARO (Art. 83 D.Lgs. 117/2017)'
      : m.tipo === 'uscita'
      ? 'DISTINTA DI RIMBORSO SPESE DOCUMENTATE (Art. 17 D.Lgs. 117/2017)'
      : 'RICEVUTA DI INCASSO QUOTA / CONTRIBUTO ASSOCIATIVO';

    const w = window.open('', '_blank', 'width=800,height=600');
    if (!w) return;

    w.document.write(`
      <html>
        <head>
          <title>${titoloDoc}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 40px; color: #1e293b; line-height: 1.6; }
            .box { border: 2px solid #1e3a8a; padding: 28px; border-radius: 8px; }
            .header { border-bottom: 1px solid #cbd5e1; padding-bottom: 12px; margin-bottom: 20px; }
            .title { font-size: 16px; font-weight: bold; color: #1e3a8a; margin-top: 8px; }
            .amount { font-size: 20px; font-weight: bold; background: #f1f5f9; padding: 10px 15px; display: inline-block; margin: 15px 0; border-radius: 6px; }
            .note { font-size: 11px; color: #475569; margin-top: 25px; border-top: 1px dashed #cbd5e1; padding-top: 12px; }
            .sign { margin-top: 40px; text-align: right; font-weight: bold; }
          </style>
        </head>
        <body>
          <div class="box">
            <div class="header">
              <strong>${nomeAssociazione}</strong><br/>
              ${cfAssociazione ? `Codice Fiscale: ${cfAssociazione}<br/>` : ''}
              <div class="title">${titoloDoc}</div>
            </div>
            <p><strong>Documento N.:</strong> ${m.numeroRicevuta || m.id.slice(0, 6).toUpperCase()} &nbsp;|&nbsp; <strong>Data:</strong> ${m.data}</p>
            <p><strong>Soggetto:</strong> ${socio ? `${socio.cognome} ${socio.nome} (C.F. ${socio.codiceFiscale || 'non indicato'})` : 'Vedi causale'}</p>
            <p><strong>Causale:</strong> ${m.descrizione}</p>
            <p><strong>Modalità tracciabile:</strong> ${m.canale === 'banca' ? 'Mezzo tracciabile (Banca/Bonifico/POS)' : 'Contanti'}</p>
            <div class="amount">Importo: ${formatEuro(m.importo)}</div>
            ${
              isErogazione
                ? `<div class="note">Ai fini della detrazione/deduzione fiscale prevista dall'art. 83 del D.Lgs. 117/2017 (Codice del Terzo Settore), si attesta che l'erogazione liberale è stata effettuata esclusivamente tramite sistema di pagamento tracciabile.</div>`
                : `<div class="note">Operazione fuori campo IVA ai sensi dell'art. 4 D.P.R. 633/72 e art. 148 TUIR.</div>`
            }
            <div class="sign">Il Presidente / Legale Rappresentante<br/><br/>___________________________</div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    w.document.close();
  };

  return (
    <div className="space-y-6">
      {/* INTESTAZIONE E SELETTORE ANNO BILANCIO */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col md:flex-row gap-3 justify-between items-start md:items-center">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 w-full md:w-auto flex-1">
          <input
            type="text"
            value={nomeAssociazione}
            onChange={(e) => setNomeAssociazione(e.target.value)}
            placeholder="Denominazione Ente APS"
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-semibold"
          />
          <input
            type="text"
            value={cfAssociazione}
            onChange={(e) => setCfAssociazione(e.target.value.toUpperCase())}
            placeholder="Codice Fiscale Ente"
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-mono uppercase"
          />
          <select
            value={annoBilancio}
            onChange={(e) => setAnnoBilancio(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white font-bold"
          >
            <option value={annoCorrente}>Esercizio {annoCorrente}</option>
            <option value={String(Number(annoCorrente) - 1)}>Esercizio {Number(annoCorrente) - 1}</option>
          </select>
        </div>

        <button
          onClick={() => window.print()}
          style={{ backgroundColor: BRAND.colorePrimarioHex }}
          className="inline-flex items-center gap-2 px-4 py-2 hover:opacity-95 text-white rounded-lg text-sm font-semibold transition"
        >
          <Printer className="w-4 h-4" /> Stampa / Salva PDF Modello D
        </button>
      </div>

      {/* PROSPETTO RENDICONTO PER CASSA MODELLO D RUNTS */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-5">
        <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-blue-900" />
              Rendiconto per Cassa (Modello D — D.M. 05/03/2020)
            </h3>
            <p className="text-xs text-slate-500">Esercizio Finanziario {annoBilancio} · Riclassificazione automatica</p>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-500 uppercase font-bold">Avanzo / Disavanzo Esercizio</div>
            <div className={`text-lg font-mono font-bold ${bilancioRunts.avanzo >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              {formatEuro(bilancioRunts.avanzo)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* COLONNA USCITE */}
          <div>
            <h4 className="text-xs font-bold uppercase bg-red-50 text-red-900 px-3 py-2 rounded-t-lg border border-red-200">
              Uscite di Esercizio
            </h4>
            <div className="border-x border-b border-slate-200 divide-y divide-slate-100 text-xs">
              {VOCI_RUNTS_USCITE.map((v) => {
                const importoVoce = bilancioRunts.mappaUscite[v.codice] || 0;
                return (
                  <div key={v.codice} className="flex justify-between px-3 py-2">
                    <span className={importoVoce > 0 ? 'text-slate-800 font-medium' : 'text-slate-400'}>
                      {v.label}
                    </span>
                    <span className="font-mono font-semibold whitespace-nowrap ml-2">
                      {formatEuro(importoVoce)}
                    </span>
                  </div>
                );
              })}
              <div className="flex justify-between px-3 py-2.5 bg-slate-100 font-bold text-sm text-red-900">
                <span>TOTALE USCITE</span>
                <span className="font-mono">{formatEuro(bilancioRunts.totUscite)}</span>
              </div>
            </div>
          </div>

          {/* COLONNA ENTRATE */}
          <div>
            <h4 className="text-xs font-bold uppercase bg-emerald-50 text-emerald-900 px-3 py-2 rounded-t-lg border border-emerald-200">
              Entrate di Esercizio
            </h4>
            <div className="border-x border-b border-slate-200 divide-y divide-slate-100 text-xs">
              {VOCI_RUNTS_ENTRATE.map((v) => {
                const importoVoce = bilancioRunts.mappaEntrate[v.codice] || 0;
                return (
                  <div key={v.codice} className="flex justify-between px-3 py-2">
                    <span className={importoVoce > 0 ? 'text-slate-800 font-medium' : 'text-slate-400'}>
                      {v.label}
                    </span>
                    <span className="font-mono font-semibold whitespace-nowrap ml-2">
                      {formatEuro(importoVoce)}
                    </span>
                  </div>
                );
              })}
              <div className="flex justify-between px-3 py-2.5 bg-slate-100 font-bold text-sm text-emerald-900">
                <span>TOTALE ENTRATE</span>
                <span className="font-mono">{formatEuro(bilancioRunts.totEntrate)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* GENERATORE RICEVUTE ART. 83 / ART. 17 */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
        <h3 className="font-bold text-sm uppercase text-slate-800 flex items-center gap-2">
          <Receipt className="w-4 h-4 text-blue-800" />
          Emissione Ricevute Fiscali (Art. 83 Erogazioni Liberali & Rimborsi Art. 17)
        </h3>
        <div className="divide-y divide-slate-100 text-sm">
          {movimenti
            .filter((m) => m.data.startsWith(annoBilancio))
            .slice(0, 10)
            .map((m) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs text-slate-500 mr-2">{m.data}</span>
                  <span className="font-semibold text-slate-800">{m.descrizione}</span>
                  <span className="ml-2 text-xs font-mono text-slate-500">({formatEuro(m.importo)})</span>
                </div>
                <button
                  onClick={() => stampaRicevuta(m)}
                  className="inline-flex items-center gap-1 px-3 py-1 bg-slate-100 hover:bg-blue-100 text-blue-900 rounded text-xs font-semibold whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" /> Stampa Ricevuta
                </button>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}