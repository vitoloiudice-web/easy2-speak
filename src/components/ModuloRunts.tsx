import { useState, useMemo } from 'react';
import {
  type FatturaTesoriere,
  type MovimentoPrimaNota,
  type RapportoIstituzionale,
  type RiservaAccantonamento,
  type Socio,
  VOCI_RUNTS_ENTRATE,
  VOCI_RUNTS_USCITE,
} from '../types';
import { BRAND } from '../branding';
import {
  ETICHETTE_TIPOLOGIA_RISERVA,
  calcolaBilancioRunts,
  calcolaCreditiDebitiApertiAl31Dic,
} from '../utils/contabilita';
import { SOGLIA_TRASPARENZA_L124, calcolaTrasparenzaLegge124 } from '../utils/rapporti';
import {
  Printer,
  FileCheck2,
  Receipt,
  ArrowLeftRight,
  Vault,
  CalendarClock,
  Landmark,
  Building2,
} from 'lucide-react';
import { BarraDistribuzione, PALETTE_RIPOSANTE } from './ui/GraficiAssociativi';
import { GuidaModulo } from './ui/GuidaModulo';

interface Props {
  movimenti: MovimentoPrimaNota[];
  accantonamenti?: RiservaAccantonamento[];
  fatture?: FatturaTesoriere[];
  rapporti?: RapportoIstituzionale[];
  soci: Socio[];
}

export default function ModuloRunts({
  movimenti,
  accantonamenti = [],
  fatture = [],
  rapporti = [],
  soci,
}: Props) {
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
    for (const f of fatture) {
      if (f.dataEmissione && f.dataEmissione.length >= 4) s.add(f.dataEmissione.slice(0, 4));
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [movimenti, accantonamenti, fatture, annoCorrente]);

  // Aggregazione deterministica Modello D RUNTS (esclude giroconti interni e non altera totali con accantonamenti)
  const bilancioRunts = useMemo(
    () => calcolaBilancioRunts(movimenti, accantonamenti, annoBilancio),
    [movimenti, accantonamenti, annoBilancio]
  );

  // Riconciliazione informativa crediti/debiti aperti al 31/12 (principio di cassa: zero impatto su Modello D)
  const creditiDebiti31Dic = useMemo(
    () => calcolaCreditiDebitiApertiAl31Dic(fatture, movimenti, annoBilancio),
    [fatture, movimenti, annoBilancio]
  );

  // Conti correnti bancari attivi e Trasparenza Contributi Pubblici L. 124/2017 (solo informativo, fuori totali Modello D)
  const contiCorrentiAttivi = useMemo(
    () => rapporti.filter((r) => r.categoria === 'banca' && r.stato !== 'chiuso'),
    [rapporti]
  );
  const trasparenzaL124 = useMemo(
    () => calcolaTrasparenzaLegge124(rapporti, movimenti, annoBilancio),
    [rapporti, movimenti, annoBilancio]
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

      <div className="print:hidden space-y-4">
        <BarraDistribuzione
          titolo={`Equilibrio per Cassa Esercizio ${annoBilancio}`}
          sottotitolo="Rapporto visivo tra Entrate e Uscite reali di Modello D (esclusi giroconti interni)"
          valoreTotaleLabel={`Avanzo / Disavanzo: ${formatEuro(bilancioRunts.avanzo)}`}
          segmenti={[
            {
              id: 'entrate-runts',
              label: 'Totale Entrate Modello D',
              value: bilancioRunts.totEntrate,
              color: PALETTE_RIPOSANTE.verde,
              formattedValue: formatEuro(bilancioRunts.totEntrate),
            },
            {
              id: 'uscite-runts',
              label: 'Totale Uscite Modello D',
              value: bilancioRunts.totUscite,
              color: PALETTE_RIPOSANTE.cremisi,
              formattedValue: formatEuro(bilancioRunts.totUscite),
            },
          ]}
        />

        <GuidaModulo
          titolo="Come leggere il Rendiconto per Cassa (Modello D RUNTS)"
          sintesi="Spiegazione semplice delle sezioni D.M. 05/03/2020, crediti al 31/12 e L. 124/2017"
          punti={[
            {
              titolo: 'Principio di Cassa Puro',
              dettaglio:
                'Il Modello D include solo entrate e uscite pagate o incassate nell’anno scelto. Giroconti e riserve vincolate non alterano i totali.',
            },
            {
              titolo: 'Crediti e Debiti al 31/12',
              dettaglio:
                'Le fatture fiscali non ancora saldate entro il 31/12 compaiono nel riquadro azzurro informativo a calce (le Pro-Forma restano escluse).',
            },
            {
              titolo: 'Ricevute Art. 83 & L. 124/2017',
              dettaglio:
                'Puoi stampare le ricevute fiscali per erogazioni tracciabili e verificare se i contributi da Enti Pubblici superano i 10.000 €/anno.',
            },
          ]}
        />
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

        {/* PROSPETTO INFORMATIVO CREDITI & DEBITI APERTI AL 31/12 (RICONCILIAZIONE CASSA/COMPETENZA) */}
        <div className="border border-blue-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-blue-50/80 border-b border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h4 className="text-xs font-bold uppercase text-blue-950 flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-blue-800" />
              Prospetto Informativo Crediti &amp; Debiti Aperti al 31/12/{annoBilancio}
            </h4>
            <span className="text-[11px] text-blue-900">
              Riconciliazione a cavallo d&apos;anno (D.M. 05/03/2020) — fuori totali per cassa Modello D
            </span>
          </div>

          <div className="p-4 bg-white space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/40">
                <div className="text-[11px] text-emerald-900 font-semibold">Crediti vs Terzi al 31/12/{annoBilancio}</div>
                <div className="font-mono font-bold text-sm text-emerald-900 mt-0.5">
                  {formatEuro(creditiDebiti31Dic.totaleCreditiAperti)}
                </div>
                <div className="text-[10px] text-emerald-800">
                  {creditiDebiti31Dic.creditiAperti.length} fatture emesse da incassare
                </div>
              </div>
              <div className="p-2.5 rounded-lg border border-red-200 bg-red-50/40">
                <div className="text-[11px] text-red-900 font-semibold">Debiti vs Fornitori al 31/12/{annoBilancio}</div>
                <div className="font-mono font-bold text-sm text-red-900 mt-0.5">
                  {formatEuro(creditiDebiti31Dic.totaleDebitiAperti)}
                </div>
                <div className="text-[10px] text-red-800">
                  {creditiDebiti31Dic.debitiAperti.length} fatture ricevute da pagare
                </div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
                <div className="text-[11px] text-slate-700 font-semibold">Avvisi Pro-Forma Aperti (Non fiscali)</div>
                <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">
                  {creditiDebiti31Dic.proformaAperteCount}
                </div>
                <div className="text-[10px] text-slate-500">
                  Esclusi dai crediti/debiti contabili
                </div>
              </div>
            </div>

            {creditiDebiti31Dic.creditiAperti.length === 0 && creditiDebiti31Dic.debitiAperti.length === 0 ? (
              <div className="text-xs text-slate-500">
                Nessuna fattura fiscale emessa/ricevuta entro il 31/12/{annoBilancio} risultava aperta a fine esercizio.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                      <th className="py-2 px-3 font-bold">Natura &amp; Documento</th>
                      <th className="py-2 px-3 font-bold">Controparte</th>
                      <th className="py-2 px-3 font-bold">Emissione / Scad.</th>
                      <th className="py-2 px-3 font-bold text-right">Totale</th>
                      <th className="py-2 px-3 font-bold text-right">Regolato al 31/12</th>
                      <th className="py-2 px-3 font-bold text-right">Residuo Aperto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      ...creditiDebiti31Dic.creditiAperti.map((item) => ({ ...item, natura: 'Credito (Emessa)' })),
                      ...creditiDebiti31Dic.debitiAperti.map((item) => ({ ...item, natura: 'Debito (Ricevuta)' })),
                    ].map(({ fattura: f, stato, natura }) => (
                      <tr key={f.id}>
                        <td className="py-2 px-3">
                          <span
                            className={`inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 rounded mr-1.5 ${
                              f.direzione === 'emessa_vs_terzi'
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-red-50 text-red-800 border border-red-200'
                            }`}
                          >
                            {natura}
                          </span>
                          <span className="font-mono font-semibold text-slate-800">{f.numeroFattura}</span>
                        </td>
                        <td className="py-2 px-3 text-slate-700 font-medium">{f.soggettoTerzo}</td>
                        <td className="py-2 px-3 text-slate-600 font-mono">
                          {f.dataEmissione}
                          {f.dataScadenza ? ` · sc. ${f.dataScadenza}` : ''}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">{formatEuro(f.totaleDocumento)}</td>
                        <td className="py-2 px-3 text-right font-mono text-slate-600">
                          {formatEuro(stato.totaleRegolato + stato.totaleStornato)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-blue-950">
                          {formatEuro(stato.residuoAperto)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* RIEPILOGO CONTI CORRENTI (IBAN) & TRASPARENZA CONTRIBUTI PUBBLICI L. 124/2017 */}
        {(contiCorrentiAttivi.length > 0 || trasparenzaL124.totaleComplessivoPubblico > 0) && (
          <div className="border border-indigo-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-indigo-50/80 border-b border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <h4 className="text-xs font-bold uppercase text-indigo-950 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-indigo-800" />
                Conti Correnti (IBAN) &amp; Trasparenza Contributi Pubblici L. 124/2017 ({annoBilancio})
              </h4>
              <span className="text-[11px] text-indigo-900">
                Allegato informativo — fuori totali per cassa Modello D
              </span>
            </div>

            <div className="p-4 bg-white space-y-3 text-xs">
              {contiCorrentiAttivi.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase text-slate-600 flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-blue-800" />
                    Coordinate Bancarie Associative Attive
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {contiCorrentiAttivi.map((b) => (
                      <div key={b.id} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
                        <div className="font-semibold text-slate-900">
                          {b.denominazioneControparte} — {b.oggetto}
                        </div>
                        <div className="font-mono text-[11px] text-blue-900 mt-0.5">
                          {b.iban || 'IBAN non inserito'}
                          {b.bicSwift ? ` · BIC ${b.bicSwift}` : ''}
                        </div>
                        {b.filialeBanca && (
                          <div className="text-[11px] text-slate-500">Filiale: {b.filialeBanca}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                className={`p-3 rounded-lg border ${
                  trasparenzaL124.obbligoPubblicazione
                    ? 'border-amber-300 bg-amber-50/70'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">
                      Totale Sovvenzioni / Contributi / Convenzioni PA ({annoBilancio}):{' '}
                      <span className="font-mono text-indigo-900">
                        {formatEuro(trasparenzaL124.totaleComplessivoPubblico)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {trasparenzaL124.obbligoPubblicazione
                        ? `Soglia ≥ ${formatEuro(SOGLIA_TRASPARENZA_L124)} superata: pubblicazione obbligatoria su sito/portale entro il ${trasparenzaL124.scadenzaPubblicazione} (Art. 1 c. 125 L. 124/2017).`
                        : `Sotto soglia di ${formatEuro(SOGLIA_TRASPARENZA_L124)}: pubblicazione facoltativa ai fini L. 124/2017.`}
                    </div>
                  </div>
                </div>

                {(trasparenzaL124.dettaglioEnti.length > 0 ||
                  trasparenzaL124.totaleIncassiPubbliciNonCollegatiA8 > 0) && (
                  <ul className="mt-2 pt-2 border-t border-slate-200/80 space-y-1 text-[11px] text-slate-700">
                    {trasparenzaL124.dettaglioEnti.map((d, i) => (
                      <li key={`${d.ente}_${i}`} className="flex justify-between gap-2">
                        <span>
                          <strong>{d.ente}</strong> ({d.rapportoTitolo}
                          {d.cup ? ` · CUP ${d.cup}` : ''})
                        </span>
                        <span className="font-mono font-semibold">{formatEuro(d.incassatoAnno)}</span>
                      </li>
                    ))}
                    {trasparenzaL124.totaleIncassiPubbliciNonCollegatiA8 > 0 && (
                      <li className="flex justify-between gap-2 text-slate-600">
                        <span>Altri incassi voce RUNTS A.8 non associati a scheda PA</span>
                        <span className="font-mono font-semibold">
                          {formatEuro(trasparenzaL124.totaleIncassiPubbliciNonCollegatiA8)}
                        </span>
                      </li>
                    )}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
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