import { useState, useMemo } from 'react';
import {
  type MovimentoPrimaNota,
  type RiservaAccantonamento,
  type Socio,
  VOCI_RUNTS_ENTRATE,
  VOCI_RUNTS_USCITE,
} from '../types';
import { BRAND } from '../branding';
import {
  ETICHETTE_TIPOLOGIA_RISERVA,
  calcolaBilancioRunts,
} from '../utils/contabilita';
import { Printer, FileCheck2, Receipt, ArrowLeftRight, Vault } from 'lucide-react';

interface Props {
  movimenti: MovimentoPrimaNota[];
  accantonamenti?: RiservaAccantonamento[];
  soci: Socio[];
}

export default function ModuloRunts({ movimenti, accantonamenti = [], soci }: Props) {
  const annoCorrente = String(new Date().getFullYear());
  const [annoBilancio, setAnnoBilancio] = useState(annoCorrente);
  const [nomeAssociazione, setNomeAssociazione] = useState(BRAND.nomeEnte);
  const [cfAssociazione, setCfAssociazione] = useState(BRAND.codiceFiscaleEnte);

  const anniDisponibili = useMemo(() => {
    const s = new Set<string>([annoCorrente, String(Number(annoCorrente) - 1)]);
    for (const m of movimenti) {
      if (m.data && m.data.length >= 4) s.add(m.data.slice(0, 4));
    }
    for (const a of accantonamenti) {
      if (a.dataCostituzione && a.dataCostituzione.length >= 4) s.add(a.dataCostituzione.slice(0, 4));
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [movimenti, accantonamenti, annoCorrente]);

  // Aggregazione deterministica Modello D RUNTS (esclude giroconti interni e non altera totali con accantonamenti)
  const bilancioRunts = useMemo(
    () => calcolaBilancioRunts(movimenti, accantonamenti, annoBilancio),
    [movimenti, accantonamenti, annoBilancio]
  );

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
            <p><strong>Documento N.:</strong> ${m.protocollo || m.numeroRicevuta || m.id.slice(0, 6).toUpperCase()} &nbsp;|&nbsp; <strong>Data:</strong> ${m.data}</p>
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

  const movimentiRicevute = useMemo(
    () =>
      movimenti
        .filter((m) => m.data.startsWith(annoBilancio) && m.tipo !== 'giroconto')
        .sort((a, b) => b.data.localeCompare(a.data))
        .slice(0, 10),
    [movimenti, annoBilancio]
  );

  const saldiFine = bilancioRunts.saldiFineEsercizio;

  return (
    <div className="space-y-6">
      {/* INTESTAZIONE E SELETTORE ANNO BILANCIO */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col md:flex-row gap-3 justify-between items-start md:items-center print:hidden">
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
            {anniDisponibili.map((a) => (
              <option key={a} value={a}>
                Esercizio {a}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          style={{ backgroundColor: BRAND.colorePrimarioHex }}
          className="inline-flex items-center gap-2 px-4 py-2 hover:opacity-95 text-white rounded-lg text-sm font-semibold transition cursor-pointer"
        >
          <Printer className="w-4 h-4" /> Stampa / Salva PDF Modello D
        </button>
      </div>

      {/* PROSPETTO RENDICONTO PER CASSA MODELLO D RUNTS */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-5">
        <div className="border-b border-slate-200 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-blue-900" />
              Rendiconto per Cassa (Modello D — D.M. 05/03/2020)
            </h3>
            <p className="text-xs text-slate-500">
              {nomeAssociazione} {cfAssociazione ? `· CF ${cfAssociazione}` : ''} · Esercizio Finanziario {annoBilancio} · Riclassificazione automatica
            </p>
          </div>
          <div className="sm:text-right">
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

        {/* RICONCILIAZIONE CASSA / BANCA & GIROCONTI INTERNI (CALCE MODELLO D) */}
        <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase text-slate-800 flex items-center gap-1.5">
              <ArrowLeftRight className="w-4 h-4 text-indigo-700" />
              Cassa, Banca &amp; Giroconti Interni al 31/12/{annoBilancio} (Fuori totali Entrate/Uscite)
            </h4>
            <span className="text-[11px] font-medium text-indigo-900 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded">
              Giroconti nell&apos;anno: {bilancioRunts.girocontiAnnoNumero} ({formatEuro(bilancioRunts.girocontiAnnoVolume)}) · Esclusi dal Modello D
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <div className="bg-white p-2.5 rounded-lg border border-slate-200">
              <div className="text-[11px] text-slate-500">Cassa 31/12/{annoBilancio}</div>
              <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">{formatEuro(saldiFine.cassa)}</div>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200">
              <div className="text-[11px] text-slate-500">Banca 31/12/{annoBilancio}</div>
              <div className="font-mono font-bold text-sm text-blue-900 mt-0.5">{formatEuro(saldiFine.banca)}</div>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200">
              <div className="text-[11px] text-slate-500">Liquidità Totale</div>
              <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">{formatEuro(saldiFine.totale)}</div>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-amber-200 bg-amber-50/40">
              <div className="text-[11px] text-amber-800 font-semibold">Liquidità Vincolata</div>
              <div className="font-mono font-bold text-sm text-amber-900 mt-0.5">{formatEuro(saldiFine.totaleVincolato)}</div>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/40 col-span-2 lg:col-span-1">
              <div className="text-[11px] text-emerald-800 font-semibold">Disponibilità Libera</div>
              <div className={`font-mono font-bold text-sm mt-0.5 ${saldiFine.disponibilitaLibera >= 0 ? 'text-emerald-800' : 'text-red-700'}`}>
                {formatEuro(saldiFine.disponibilitaLibera)}
              </div>
            </div>
          </div>
        </div>

        {/* PROSPETTO RISERVE DI LIQUIDITÀ & ACCANTONAMENTI VINCOLATI */}
        <div className="border border-amber-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-amber-50/80 border-b border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h4 className="text-xs font-bold uppercase text-amber-950 flex items-center gap-1.5">
              <Vault className="w-4 h-4 text-amber-700" />
              Prospetto Riserve di Liquidità &amp; Accantonamenti Vincolati ({annoBilancio})
            </h4>
            <span className="text-[11px] text-amber-900">
              Dettaglio informativo vincoli (5x1000, progetti) — non altera i totali Entrate/Uscite Modello D
            </span>
          </div>

          {saldiFine.dettaglioRiserve.length === 0 ? (
            <div className="p-4 text-xs text-slate-500 bg-white">
              Nessun accantonamento o riserva vincolata attiva fino al 31/12/{annoBilancio}.
            </div>
          ) : (
            <div className="overflow-x-auto bg-white">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                    <th className="py-2 px-3 font-bold">Riserva / Vincolo</th>
                    <th className="py-2 px-3 font-bold">Tipologia &amp; Canale</th>
                    <th className="py-2 px-3 font-bold text-right">Accantonato</th>
                    <th className="py-2 px-3 font-bold text-right">Utilizzato / Svincolato</th>
                    <th className="py-2 px-3 font-bold text-right">Residuo Vincolato</th>
                    <th className="py-2 px-3 font-bold text-right">Stato</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {saldiFine.dettaglioRiserve.map((d) => (
                    <tr key={d.riserva.id}>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-900">{d.riserva.titolo}</div>
                        <div className="text-[11px] text-slate-500">
                          {d.riserva.protocollo ? `${d.riserva.protocollo} · ` : ''}
                          Dal {d.riserva.dataCostituzione}
                          {d.riserva.riferimentoAtto ? ` · Rif: ${d.riserva.riferimentoAtto}` : ''}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-slate-600">
                        <div>{ETICHETTE_TIPOLOGIA_RISERVA[d.riserva.tipologia]}</div>
                        <div className="text-[11px] uppercase font-mono">{d.riserva.canale}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">
                        {formatEuro(d.riserva.importoAccantonato)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-600">
                        {formatEuro(d.spesoCollegato + d.svincolatoManuale)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-amber-900">
                        {formatEuro(d.residuoVincolato)}
                      </td>
                      <td className="py-2 px-3 text-right uppercase font-bold text-[11px]">
                        {d.statoEffettivo === 'attiva'
                          ? 'Vincolata'
                          : d.statoEffettivo === 'esaurita'
                          ? 'Esaurita'
                          : 'Svincolata'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* GENERATORE RICEVUTE ART. 83 / ART. 17 */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3 print:hidden">
        <h3 className="font-bold text-sm uppercase text-slate-800 flex items-center gap-2">
          <Receipt className="w-4 h-4 text-blue-800" />
          Emissione Ricevute Fiscali (Art. 83 Erogazioni Liberali &amp; Rimborsi Art. 17)
        </h3>
        <div className="divide-y divide-slate-100 text-sm">
          {movimentiRicevute.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              Nessun movimento idoneo per ricevuta nell&apos;esercizio {annoBilancio} (i giroconti interni sono esclusi).
            </p>
          ) : (
            movimentiRicevute.map((m) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs text-slate-500 mr-2">{m.data}</span>
                  <span className="font-semibold text-slate-800">{m.descrizione}</span>
                  <span className="ml-2 text-xs font-mono text-slate-500">({formatEuro(m.importo)})</span>
                </div>
                <button
                  type="button"
                  onClick={() => stampaRicevuta(m)}
                  className="inline-flex items-center gap-1 px-3 py-1 bg-slate-100 hover:bg-blue-100 text-blue-900 rounded text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Stampa Ricevuta
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}