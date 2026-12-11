import React, { useState, useMemo } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import { generaNumeroProtocollo } from '../utils/protocollo';
import {
  type Socio,
  type ConvocazioneConsiglio,
  type VerbaleConsiglio,
  type DeliberaVerbale
} from '../types';
import {
  FileText, Plus, Printer, Trash2, CheckSquare, Megaphone, X
} from 'lucide-react';

interface Props {
  convConsigli: ConvocazioneConsiglio[];
  verbConsigli: VerbaleConsiglio[];
  soci: Socio[];
  protocolliEsistenti: string[];
}

export default function ModuloConsiglioDirettivo({
  convConsigli,
  verbConsigli,
  soci,
  protocolliEsistenti,
}: Props) {
  const oggi = new Date().toISOString().split('T')[0];
  const anno = new Date().getFullYear();

  const [scheda, setScheda] = useState<'verbali' | 'convocazioni'>('verbali');
  const [verbaleSelezionatoId, setVerbaleSelezionatoId] = useState('');
  const [modaleVerbaleAperto, setModaleVerbaleAperto] = useState(false);
  const [modaleConvAperto, setModaleConvAperto] = useState(false);

  // Stato form Convocazione Consiglio
  const [protocolloConv, setProtocolloConv] = useState('');
  const [dataInvioConv, setDataInvioConv] = useState(oggi);
  const [dataSedutaConv, setDataSedutaConv] = useState(oggi);
  const [oraSedutaConv, setOraSedutaConv] = useState('18:00');
  const [luogoConv, setLuogoConv] = useState('Sede Sociale');
  const [tipoSedutaConv, setTipoSedutaConv] = useState<'Ordinaria' | 'Straordinaria'>('Ordinaria');
  const [odgConv, setOdgConv] = useState('');
  const [noteConv, setNoteConv] = useState('');

  // Stato form Verbale Consiglio
  const [protocolloVerb, setProtocolloVerb] = useState('');
  const [numeroVerbale, setNumeroVerbale] = useState(`Verbale CD n. 01/${anno}`);
  const [dataSeduta, setDataSeduta] = useState(oggi);
  const [oraInizio, setOraInizio] = useState('18:00');
  const [oraFine, setOraFine] = useState('19:30');
  const [luogo, setLuogo] = useState('Sede Sociale');
  const [tipoSeduta, setTipoSeduta] = useState<'Ordinaria' | 'Straordinaria'>('Ordinaria');
  const [presentiIds, setPresentiIds] = useState<string[]>([]);
  const [ordineDelGiorno, setOrdineDelGiorno] = useState('');
  const [discussione, setDiscussione] = useState('');

  // Form nuova delibera
  const [oggettoDelibera, setOggettoDelibera] = useState('');
  const [testoDelibera, setTestoDelibera] = useState('');
  const [esitoDelibera, setEsitoDelibera] = useState<DeliberaVerbale['esito']>('approvata');
  const [votiFavorevoli, setVotiFavorevoli] = useState(3);
  const [votiContrari, setVotiContrari] = useState(0);
  const [astenuti, setAstenuti] = useState(0);

  const convocazioniOrdinate = useMemo(() => {
    return [...convConsigli].sort((a, b) => b.dataSeduta.localeCompare(a.dataSeduta));
  }, [convConsigli]);

  const verbaliOrdinati = useMemo(() => {
    return [...verbConsigli].sort((a, b) => b.dataSeduta.localeCompare(a.dataSeduta));
  }, [verbConsigli]);

  const verbaleAttivo = useMemo(() => {
    if (verbaleSelezionatoId) {
      const trovato = verbConsigli.find((v) => v.id === verbaleSelezionatoId);
      if (trovato) return trovato;
    }
    return verbaliOrdinati[0] || null;
  }, [verbaleSelezionatoId, verbConsigli, verbaliOrdinati]);

  const apriNuovaConvocazione = () => {
    setProtocolloConv(generaNumeroProtocollo(dataInvioConv, protocolliEsistenti));
    setDataInvioConv(oggi);
    setDataSedutaConv(oggi);
    setOraSedutaConv('18:00');
    setLuogoConv('Sede Sociale');
    setTipoSedutaConv('Ordinaria');
    setOdgConv('');
    setNoteConv('');
    setModaleConvAperto(true);
  };

  const salvaConvocazione = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!odgConv.trim()) return;

    const prot = protocolloConv.trim() || generaNumeroProtocollo(dataInvioConv, protocolliEsistenti);
    await addDoc(collection(db, 'conv_consigli'), {
      protocollo: prot,
      dataInvio: dataInvioConv,
      dataSeduta: dataSedutaConv,
      oraSeduta: oraSedutaConv,
      luogo: luogoConv.trim() || 'Sede Sociale',
      tipoSeduta: tipoSedutaConv,
      ordineDelGiorno: odgConv.trim(),
      note: noteConv.trim() || null,
    });

    setModaleConvAperto(false);
  };

  const eliminaConvocazione = async (c: ConvocazioneConsiglio) => {
    if (!window.confirm(`Eliminare la convocazione ${c.protocollo}?`)) return;
    await deleteDoc(doc(db, 'conv_consigli', c.id));
  };

  const stampaConvocazione = (c: ConvocazioneConsiglio) => {
    const w = window.open('', '_blank', 'width=900,height=650');
    if (!w) return;

    w.document.write(`
      <html>
        <head>
          <title>Convocazione Consiglio Direttivo - ${c.protocollo}</title>
          <style>
            @page { size: A4 portrait; margin: 18mm; }
            body { font-family: Arial, sans-serif; color: #0f172a; font-size: 12px; line-height: 1.5; }
            h1 { font-size: 16px; margin: 0 0 4px 0; color: ${BRAND.colorePrimarioHex}; }
            .sub { font-size: 11px; color: #475569; border-bottom: 1px solid #cbd5e1; padding-bottom: 8px; margin-bottom: 14px; }
            .sec-title { font-weight: bold; text-transform: uppercase; font-size: 11px; color: #334155; margin-top: 12px; margin-bottom: 4px; }
            .sign { margin-top: 32px; font-size: 11px; }
          </style>
        </head>
        <body>
          <h1>${BRAND.nomeEnte} — CONVOCAZIONE CONSIGLIO DIRETTIVO (${c.tipoSeduta.toUpperCase()})</h1>
          <div class="sub">Protocollo: <strong>${c.protocollo}</strong> · Data invio: ${c.dataInvio}</div>
          <p>I Signori Consiglieri sono convocati in seduta ${c.tipoSeduta} del Consiglio Direttivo per il giorno <strong>${c.dataSeduta}</strong> alle ore <strong>${c.oraSeduta}</strong> presso <strong>${c.luogo}</strong>.</p>
          <div class="sec-title">Ordine del Giorno</div>
          <div style="white-space: pre-line;">${c.ordineDelGiorno}</div>
          ${c.note ? `<div class="sec-title">Note</div><div>${c.note}</div>` : ''}
          <div class="sign">Il Presidente: ___________________________</div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    w.document.close();
  };

  const togglePresente = (id: string) => {
    setPresentiIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const apriNuovoVerbale = (conv?: ConvocazioneConsiglio) => {
    const annoSed = (conv?.dataSeduta || dataSeduta).slice(0, 4) || String(anno);
    const progressivo = String(verbConsigli.length + 1).padStart(2, '0');
    setProtocolloVerb(generaNumeroProtocollo(conv?.dataSeduta || dataSeduta, protocolliEsistenti));
    setNumeroVerbale(`Verbale CD n. ${progressivo}/${annoSed}`);
    setDataSeduta(conv?.dataSeduta || oggi);
    setOraInizio(conv?.oraSeduta || '18:00');
    setOraFine('19:30');
    setLuogo(conv?.luogo || 'Sede Sociale');
    setTipoSeduta(conv?.tipoSeduta || 'Ordinaria');
    setPresentiIds([]);
    setOrdineDelGiorno(conv?.ordineDelGiorno || '');
    setDiscussione('');
    setModaleVerbaleAperto(true);
  };

  const salvaVerbale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ordineDelGiorno.trim()) return;

    const prot = protocolloVerb.trim() || generaNumeroProtocollo(dataSeduta, protocolliEsistenti);
    const assentiCalcolati = soci
      .filter((s) => s.isVolontario || s.qualifica === 'fondatore')
      .map((s) => s.id)
      .filter((id) => !presentiIds.includes(id));

    const docRef = await addDoc(collection(db, 'verb_consigli'), {
      protocollo: prot,
      numeroVerbale: numeroVerbale.trim(),
      dataSeduta,
      oraInizio,
      oraFine,
      luogo: luogo.trim() || 'Sede Sociale',
      tipoSeduta,
      presentiIds,
      assentiIds: assentiCalcolati,
      ordineDelGiorno: ordineDelGiorno.trim(),
      discussione: discussione.trim(),
      delibere: [],
    });

    setVerbaleSelezionatoId(docRef.id);
    setModaleVerbaleAperto(false);
  };

  const aggiungiDelibera = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verbaleAttivo || !oggettoDelibera.trim() || !testoDelibera.trim()) return;

    const annoDel = verbaleAttivo.dataSeduta.slice(0, 4) || String(anno);
    const numeroDel = `Delibera n. ${(verbaleAttivo.delibere?.length || 0) + 1}/${annoDel}`;
    const nuovaDelibera: DeliberaVerbale = {
      id: `${Date.now()}`,
      numero: numeroDel,
      oggetto: oggettoDelibera.trim(),
      testoDelibera: testoDelibera.trim(),
      esito: esitoDelibera,
      votiFavorevoli: Number(votiFavorevoli) || 0,
      votiContrari: Number(votiContrari) || 0,
      astenuti: Number(astenuti) || 0,
    };

    const aggiornate = [...(verbaleAttivo.delibere || []), nuovaDelibera];
    await updateDoc(doc(db, 'verb_consigli', verbaleAttivo.id), { delibere: aggiornate });

    setOggettoDelibera('');
    setTestoDelibera('');
    setEsitoDelibera('approvata');
  };

  const eliminaDelibera = async (deliberaId: string) => {
    if (!verbaleAttivo) return;
    if (!window.confirm('Eliminare questa delibera dal verbale?')) return;
    const aggiornate = (verbaleAttivo.delibere || []).filter((d) => d.id !== deliberaId);
    await updateDoc(doc(db, 'verb_consigli', verbaleAttivo.id), { delibere: aggiornate });
  };

  const eliminaVerbale = async (v: VerbaleConsiglio) => {
    if (!window.confirm(`Eliminare definitivamente "${v.numeroVerbale}"?`)) return;
    await deleteDoc(doc(db, 'verb_consigli', v.id));
    if (verbaleAttivo?.id === v.id) setVerbaleSelezionatoId('');
  };

  const getNomiSoci = (ids: string[]) => {
    if (!ids || ids.length === 0) return 'Nessuno indicato';
    return ids
      .map((id) => {
        const s = soci.find((item) => item.id === id);
        return s ? `${s.cognome} ${s.nome}` : id.slice(0, 6);
      })
      .join(', ');
  };

  const stampaVerbale = () => {
    if (!verbaleAttivo) return;
    const w = window.open('', '_blank', 'width=900,height=650');
    if (!w) return;

    const delibereHtml = (verbaleAttivo.delibere || [])
      .map(
        (d) => `
        <div class="delibera">
          <div class="del-title">${d.numero} — ${d.oggetto} (${d.esito.toUpperCase()})</div>
          <p>${d.testoDelibera}</p>
          <div class="votes">Voti: Favorevoli ${d.votiFavorevoli} · Contrari ${d.votiContrari} · Astenuti ${d.astenuti}</div>
        </div>
      `
      )
      .join('');

    w.document.write(`
      <html>
        <head>
          <title>${verbaleAttivo.numeroVerbale} - ${verbaleAttivo.protocollo}</title>
          <style>
            @page { size: A4 portrait; margin: 18mm; }
            body { font-family: Arial, sans-serif; color: #0f172a; font-size: 12px; line-height: 1.5; }
            h1 { font-size: 16px; margin: 0 0 4px 0; color: ${BRAND.colorePrimarioHex}; }
            .sub { color: #475569; font-size: 11px; margin-bottom: 14px; border-bottom: 1px solid #cbd5e1; padding-bottom: 8px; }
            .sec { margin-top: 12px; }
            .sec-title { font-weight: bold; text-transform: uppercase; font-size: 11px; color: #334155; margin-bottom: 4px; }
            .delibera { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; margin-top: 8px; background: #f8fafc; }
            .del-title { font-weight: bold; color: #0f172a; margin-bottom: 4px; }
            .votes { font-size: 11px; color: #475569; margin-top: 6px; }
            .sign { margin-top: 32px; display: flex; justify-content: space-between; font-size: 11px; }
          </style>
        </head>
        <body>
          <h1>${BRAND.nomeEnte} — ${verbaleAttivo.numeroVerbale}</h1>
          <div class="sub">
            Protocollo: <strong>${verbaleAttivo.protocollo}</strong> · Seduta ${verbaleAttivo.tipoSeduta} del ${verbaleAttivo.dataSeduta} (${verbaleAttivo.oraInizio} - ${verbaleAttivo.oraFine}) · Luogo: ${verbaleAttivo.luogo}
          </div>
          <div class="sec">
            <div class="sec-title">Presenti</div>
            <div>${getNomiSoci(verbaleAttivo.presentiIds || [])}</div>
          </div>
          <div class="sec">
            <div class="sec-title">Ordine del Giorno</div>
            <div style="white-space: pre-line;">${verbaleAttivo.ordineDelGiorno}</div>
          </div>
          <div class="sec">
            <div class="sec-title">Discussione</div>
            <div style="white-space: pre-line;">${verbaleAttivo.discussione || 'Nessuna nota aggiuntiva.'}</div>
          </div>
          <div class="sec">
            <div class="sec-title">Delibere Adottate</div>
            ${delibereHtml || '<div>Nessuna delibera registrata in questa seduta.</div>'}
          </div>
          <div class="sign">
            <div>Il Segretario Verbalizzante<br/><br/>___________________________</div>
            <div>Il Presidente<br/><br/>___________________________</div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    w.document.close();
  };

  return (
    <div className="space-y-6">
      {/* BARRA SUPERIORE */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setScheda('verbali')}
            style={scheda === 'verbali' ? { backgroundColor: BRAND.colorePrimarioHex } : undefined}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
              scheda === 'verbali' ? 'text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" /> Verbali & Delibere ({verbConsigli.length})
          </button>
          <button
            type="button"
            onClick={() => setScheda('convocazioni')}
            style={scheda === 'convocazioni' ? { backgroundColor: BRAND.colorePrimarioHex } : undefined}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
              scheda === 'convocazioni' ? 'text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Megaphone className="w-4 h-4" /> Convocazioni Consiglio ({convConsigli.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={apriNuovaConvocazione}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold"
          >
            <Plus className="w-4 h-4" /> Nuova Convocazione
          </button>
          <button
            type="button"
            onClick={() => apriNuovoVerbale()}
            style={{ backgroundColor: BRAND.colorePrimarioHex }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 hover:opacity-95 text-white rounded-lg text-xs font-semibold transition"
          >
            <Plus className="w-4 h-4" /> Nuovo Verbale
          </button>
        </div>
      </div>

      {/* SCHEDA CONVOCAZIONI CONSIGLIO */}
      {scheda === 'convocazioni' && (
        <div className="space-y-3">
          {convocazioniOrdinate.length === 0 ? (
            <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
              Nessuna convocazione del Consiglio Direttivo registrata.
            </div>
          ) : (
            convocazioniOrdinate.map((c) => (
              <div key={c.id} className="bg-white p-5 rounded-xl border border-slate-200 space-y-2.5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {c.protocollo}
                      </span>
                      <h4 className="font-bold text-base text-slate-900">
                        Consiglio Direttivo ({c.tipoSeduta}) — {c.dataSeduta} ore {c.oraSeduta}
                      </h4>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">Luogo: {c.luogo} · Invio: {c.dataInvio}</div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => apriNuovoVerbale(c)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold"
                    >
                      Redigi Verbale
                    </button>
                    <button
                      type="button"
                      onClick={() => stampaConvocazione(c)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold"
                    >
                      <Printer className="w-3.5 h-3.5" /> Stampa
                    </button>
                    <button
                      type="button"
                      onClick={() => eliminaConvocazione(c)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                      title="Elimina convocazione"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="text-xs text-slate-700 whitespace-pre-line">
                  <strong>Ordine del Giorno:</strong>
                  <div className="mt-1">{c.ordineDelGiorno}</div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SCHEDA VERBALI & DELIBERE */}
      {scheda === 'verbali' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-2.5">
            {verbaliOrdinati.length === 0 ? (
              <div className="bg-white p-6 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
                Nessun verbale redatto. Crea il primo verbale del Consiglio Direttivo.
              </div>
            ) : (
              verbaliOrdinati.map((v) => {
                const attivo = verbaleAttivo?.id === v.id;
                return (
                  <div
                    key={v.id}
                    onClick={() => setVerbaleSelezionatoId(v.id)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition ${
                      attivo ? 'bg-blue-50/60 border-blue-700' : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900">{v.numeroVerbale}</span>
                      <span className="text-xs font-mono text-slate-500">{v.dataSeduta}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">{v.protocollo}</div>
                    <div className="text-xs text-slate-600 mt-1 line-clamp-2">{v.ordineDelGiorno}</div>
                    <div className="text-[11px] font-semibold text-blue-800 mt-2">
                      Delibere: {v.delibere?.length || 0} · {v.tipoSeduta}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="lg:col-span-8">
            {!verbaleAttivo ? (
              <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
                Seleziona un verbale a sinistra per visualizzare o aggiungere delibere.
              </div>
            ) : (
              <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <div className="text-xs font-mono text-slate-500">{verbaleAttivo.protocollo}</div>
                    <h4 className="font-bold text-lg text-slate-900">{verbaleAttivo.numeroVerbale}</h4>
                    <p className="text-xs text-slate-500">
                      {verbaleAttivo.dataSeduta} ({verbaleAttivo.oraInizio}-{verbaleAttivo.oraFine}) · {verbaleAttivo.luogo} · Seduta {verbaleAttivo.tipoSeduta}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={stampaVerbale}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold"
                    >
                      <Printer className="w-3.5 h-3.5" /> Stampa Verbale
                    </button>
                    <button
                      onClick={() => eliminaVerbale(verbaleAttivo)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                      title="Elimina verbale"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-slate-700">
                  <div><strong>Presenti:</strong> {getNomiSoci(verbaleAttivo.presentiIds || [])}</div>
                  <div><strong>Ordine del Giorno:</strong> <div className="whitespace-pre-line mt-0.5">{verbaleAttivo.ordineDelGiorno}</div></div>
                  {verbaleAttivo.discussione && (
                    <div><strong>Discussione:</strong> <div className="whitespace-pre-line mt-0.5">{verbaleAttivo.discussione}</div></div>
                  )}
                </div>

                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <h5 className="font-bold text-xs uppercase text-slate-700 flex items-center gap-1.5">
                    <CheckSquare className="w-4 h-4 text-emerald-700" />
                    Delibere del Verbale ({verbaleAttivo.delibere?.length || 0})
                  </h5>

                  {(verbaleAttivo.delibere || []).map((d) => (
                    <div key={d.id} className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-sm text-slate-900">
                          {d.numero} — {d.oggetto}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            {d.esito}
                          </span>
                          <button
                            onClick={() => eliminaDelibera(d.id)}
                            className="text-red-600 hover:bg-red-100 p-1 rounded"
                            title="Elimina delibera"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-slate-700 whitespace-pre-line">{d.testoDelibera}</p>
                      <div className="text-[11px] font-mono text-slate-500">
                        Favorevoli: {d.votiFavorevoli} · Contrari: {d.votiContrari} · Astenuti: {d.astenuti}
                      </div>
                    </div>
                  ))}

                  <form onSubmit={aggiungiDelibera} className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3 text-sm">
                    <div className="text-xs font-bold uppercase text-slate-600">+ Aggiungi Delibera</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        required
                        placeholder="Oggetto delibera *"
                        value={oggettoDelibera}
                        onChange={(e) => setOggettoDelibera(e.target.value)}
                        className="sm:col-span-2 px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                      />
                      <select
                        value={esitoDelibera}
                        onChange={(e) => setEsitoDelibera(e.target.value as DeliberaVerbale['esito'])}
                        className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white"
                      >
                        <option value="approvata">Approvata</option>
                        <option value="respinta">Respinta</option>
                        <option value="rinviata">Rinviata</option>
                      </select>
                    </div>

                    <textarea
                      rows={2}
                      required
                      placeholder="Testo della delibera *"
                      value={testoDelibera}
                      onChange={(e) => setTestoDelibera(e.target.value)}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1">
                          Favorevoli:
                          <input type="number" min={0} value={votiFavorevoli} onChange={(e) => setVotiFavorevoli(Number(e.target.value))} className="w-14 px-2 py-1 border border-slate-300 rounded font-mono" />
                        </label>
                        <label className="flex items-center gap-1">
                          Contrari:
                          <input type="number" min={0} value={votiContrari} onChange={(e) => setVotiContrari(Number(e.target.value))} className="w-14 px-2 py-1 border border-slate-300 rounded font-mono" />
                        </label>
                        <label className="flex items-center gap-1">
                          Astenuti:
                          <input type="number" min={0} value={astenuti} onChange={(e) => setAstenuti(Number(e.target.value))} className="w-14 px-2 py-1 border border-slate-300 rounded font-mono" />
                        </label>
                      </div>

                      <button type="submit" style={{ backgroundColor: BRAND.colorePrimarioHex }} className="px-4 py-1.5 text-white font-semibold rounded-lg">
                        Salva Delibera
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALE NUOVA CONVOCAZIONE CONSIGLIO */}
      {modaleConvAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">Nuova Convocazione Consiglio Direttivo</h3>
              <button onClick={() => setModaleConvAperto(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={salvaConvocazione} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Protocollo *</label>
                  <input type="text" required value={protocolloConv} onChange={(e) => setProtocolloConv(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Tipo Seduta</label>
                  <select value={tipoSedutaConv} onChange={(e) => setTipoSedutaConv(e.target.value as any)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="Ordinaria">Ordinaria</option>
                    <option value="Straordinaria">Straordinaria</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Data Seduta *</label>
                  <input type="date" required value={dataSedutaConv} onChange={(e) => setDataSedutaConv(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Ora</label>
                  <input type="time" value={oraSedutaConv} onChange={(e) => setOraSedutaConv(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Luogo</label>
                  <input type="text" value={luogoConv} onChange={(e) => setLuogoConv(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Ordine del Giorno *</label>
                <textarea rows={3} required value={odgConv} onChange={(e) => setOdgConv(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModaleConvAperto(false)} className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700">Annulla</button>
                <button type="submit" style={{ backgroundColor: BRAND.colorePrimarioHex }} className="px-5 py-2 text-white rounded-lg font-semibold">Salva Convocazione</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE NUOVO VERBALE CONSIGLIO */}
      {modaleVerbaleAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">Nuovo Verbale del Consiglio</h3>
              <button onClick={() => setModaleVerbaleAperto(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaVerbale} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Protocollo *</label>
                  <input type="text" required value={protocolloVerb} onChange={(e) => setProtocolloVerb(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">N. Verbale *</label>
                  <input type="text" required value={numeroVerbale} onChange={(e) => setNumeroVerbale(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Tipo Seduta</label>
                  <select value={tipoSeduta} onChange={(e) => setTipoSeduta(e.target.value as 'Ordinaria' | 'Straordinaria')} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="Ordinaria">Ordinaria</option>
                    <option value="Straordinaria">Straordinaria</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Data *</label>
                  <input type="date" required value={dataSeduta} onChange={(e) => setDataSeduta(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Inizio</label>
                  <input type="time" value={oraInizio} onChange={(e) => setOraInizio(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Fine</label>
                  <input type="time" value={oraFine} onChange={(e) => setOraFine(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Luogo</label>
                <input type="text" value={luogo} onChange={(e) => setLuogo(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Presenti alla Seduta</label>
                <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {[...soci]
                    .sort((a, b) => a.cognome.localeCompare(b.cognome))
                    .map((s) => (
                      <label key={s.id} className="flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer hover:bg-slate-50">
                        <input type="checkbox" checked={presentiIds.includes(s.id)} onChange={() => togglePresente(s.id)} />
                        <span>{s.cognome} {s.nome}</span>
                      </label>
                    ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Ordine del Giorno *</label>
                <textarea rows={2} required value={ordineDelGiorno} onChange={(e) => setOrdineDelGiorno(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Sintesi Discussione</label>
                <textarea rows={2} value={discussione} onChange={(e) => setDiscussione(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModaleVerbaleAperto(false)} className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700">
                  Annulla
                </button>
                <button type="submit" style={{ backgroundColor: BRAND.colorePrimarioHex }} className="px-5 py-2 text-white rounded-lg font-semibold">
                  Crea Verbale
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}