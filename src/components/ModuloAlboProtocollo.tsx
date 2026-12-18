import React, { useState, useMemo, useEffect } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import {
  ACRONIMI_PROTOCOLLO,
  generaNumeroProtocollo,
  matchRicercaProtocollo,
  parseProtocollo,
} from '../utils/protocollo';
import {
  type AcronimoProtocollo,
  type DirezioneProtocollo,
  type VerbaleConsiglio,
  type VoceAlboProtocollo,
} from '../types';
import {
  BookMarked, Search, Printer, AlertTriangle, Plus, Edit2, Trash2, X
} from 'lucide-react';
import { useDialog } from './DialogProvider';

interface Props {
  voci: VoceAlboProtocollo[];
  protocolliEsistenti: string[];
  verbConsigli?: VerbaleConsiglio[];
  protocolloFocus?: string | null;
  onConsumaFocus?: () => void;
}

const ETICHETTA_DIREZIONE: Record<DirezioneProtocollo, string> = {
  entrata: 'Entrata',
  uscita: 'Uscita',
  interno: 'Interno',
};

const CLASSE_DIREZIONE: Record<DirezioneProtocollo, string> = {
  entrata: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  uscita: 'bg-blue-50 text-blue-800 border-blue-200',
  interno: 'bg-slate-100 text-slate-700 border-slate-200',
};

const CLASSE_ACRONIMO: Record<AcronimoProtocollo, string> = {
  AS: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  CD: 'bg-sky-50 text-sky-800 border-sky-200',
  PR: 'bg-amber-50 text-amber-800 border-amber-200',
  TE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

export default function ModuloAlboProtocollo({
  voci,
  protocolliEsistenti,
  verbConsigli = [],
  protocolloFocus = null,
  onConsumaFocus,
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = new Date().toISOString().split('T')[0];
  const annoCorrente = oggi.slice(0, 4);

  const [filtroArea, setFiltroArea] = useState<'tutte' | VoceAlboProtocollo['area']>('tutte');
  const [filtroAcronimo, setFiltroAcronimo] = useState<'tutti' | AcronimoProtocollo>('tutti');
  const [filtroAnno, setFiltroAnno] = useState<string>('tutti');
  const [ricerca, setRicerca] = useState('');
  const [protocolloEvidenziato, setProtocolloEvidenziato] = useState<string | null>(null);

  useEffect(() => {
    if (!protocolloFocus) return;
    setFiltroArea('tutte');
    setFiltroAcronimo('tutti');
    setFiltroAnno('tutti');
    setRicerca(protocolloFocus);
    setProtocolloEvidenziato(protocolloFocus.trim().toUpperCase());
    onConsumaFocus?.();
  }, [protocolloFocus, onConsumaFocus]);

  // Stato modale CRUD
  const [modaleAperto, setModaleAperto] = useState(false);
  const [voceInModifica, setVoceInModifica] = useState<VoceAlboProtocollo | null>(null);
  const [acronimoForm, setAcronimoForm] = useState<AcronimoProtocollo>('PR');
  const [protocollo, setProtocollo] = useState('');
  const [data, setData] = useState(oggi);
  const [direzione, setDirezione] = useState<DirezioneProtocollo>('entrata');
  const [tipologia, setTipologia] = useState('Corrispondenza / Comunicazione');
  const [oggetto, setOggetto] = useState('');
  const [soggettoRiferimento, setSoggettoRiferimento] = useState('');
  const [note, setNote] = useState('');

  const anniDisponibili = useMemo(() => {
    const setAnni = new Set<string>([annoCorrente]);
    for (const v of voci) {
      const parsed = parseProtocollo(v.protocollo);
      if (parsed.anno) setAnni.add(parsed.anno);
      else if (v.data && v.data.length >= 4) setAnni.add(v.data.slice(0, 4));
    }
    return Array.from(setAnni).sort((a, b) => b.localeCompare(a));
  }, [voci, annoCorrente]);

  // Rileva eventuali numeri di protocollo duplicati per controllo deterministico
  const protocolliDuplicati = useMemo(() => {
    const conteggio: Record<string, number> = {};
    for (const v of voci) {
      if (!v.protocollo) continue;
      const chiave = v.protocollo.trim().toUpperCase();
      conteggio[chiave] = (conteggio[chiave] || 0) + 1;
    }
    return new Set(
      Object.entries(conteggio)
        .filter(([, count]) => count > 1)
        .map(([codice]) => codice)
    );
  }, [voci]);

  const vociFiltrate = useMemo(() => {
    return voci.filter((v) => {
      if (filtroArea !== 'tutte' && v.area !== filtroArea) return false;
      return matchRicercaProtocollo({
        protocollo: v.protocollo,
        data: v.data,
        acronimoFallback: v.acronimo || null,
        filtroAnno,
        filtroAcronimo,
        query: ricerca,
        altriCampi: [v.area, v.tipologia, v.oggetto, v.soggettoRiferimento, v.note],
      });
    });
  }, [voci, filtroArea, filtroAcronimo, filtroAnno, ricerca]);

  const apriNuovoProtocollo = () => {
    const acrDefault: AcronimoProtocollo = 'PR';
    setVoceInModifica(null);
    setAcronimoForm(acrDefault);
    setData(oggi);
    setProtocollo(generaNumeroProtocollo(oggi, protocolliEsistenti, acrDefault));
    setDirezione('entrata');
    setTipologia('Corrispondenza / Comunicazione');
    setOggetto('');
    setSoggettoRiferimento('');
    setNote('');
    setModaleAperto(true);
  };

  const handleCambioAcronimoNuovo = (nuovoAcr: AcronimoProtocollo) => {
    setAcronimoForm(nuovoAcr);
    if (!voceInModifica) {
      setProtocollo(generaNumeroProtocollo(data, protocolliEsistenti, nuovoAcr));
    }
  };

  const handleCambioDataNuovo = (nuovaData: string) => {
    setData(nuovaData);
    if (!voceInModifica) {
      setProtocollo(generaNumeroProtocollo(nuovaData, protocolliEsistenti, acronimoForm));
    }
  };

  const apriModificaVoce = (v: VoceAlboProtocollo) => {
    const parsed = parseProtocollo(v.protocollo);
    setVoceInModifica(v);
    setAcronimoForm(v.acronimo || parsed.acronimo || 'PR');
    setProtocollo(v.protocollo);
    setData(v.data);
    setDirezione(v.direzione || 'entrata');
    setTipologia(v.tipologia);
    setOggetto(v.oggetto);
    setSoggettoRiferimento(v.soggettoRiferimento || '');
    setNote(v.note || '');
    setModaleAperto(true);
  };

  const salvaVoce = async (e: React.FormEvent) => {
    e.preventDefault();
    const prot =
      protocollo.trim() || generaNumeroProtocollo(data, protocolliEsistenti, acronimoForm);

    try {
      if (!voceInModifica) {
        if (!oggetto.trim()) return;
        await addDoc(collection(db, 'albo_protocollo'), {
          protocollo: prot,
          acronimo: parseProtocollo(prot).acronimo || acronimoForm,
          data,
          direzione,
          tipologia: tipologia.trim() || 'Comunicazione Protocollata',
          oggetto: oggetto.trim(),
          soggettoRiferimento: soggettoRiferimento.trim() || null,
          note: note.trim() || null,
        });
        notifica('Protocollo registrato.', 'success');
      } else {
        switch (voceInModifica.sourceCollection) {
          case 'albo_protocollo':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'albo_protocollo', voceInModifica.sourceId), {
              protocollo: prot,
              acronimo: parseProtocollo(prot).acronimo || acronimoForm,
              data,
              direzione,
              tipologia: tipologia.trim() || 'Comunicazione Protocollata',
              oggetto: oggetto.trim(),
              soggettoRiferimento: soggettoRiferimento.trim() || null,
              note: note.trim() || null,
            });
            break;
          case 'conv_assemblee':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'conv_assemblee', voceInModifica.sourceId), {
              protocollo: prot,
              dataConvocazione: data,
              ordineDelGiorno: oggetto.trim(),
            });
            break;
          case 'verb_assemblee':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'verb_assemblee', voceInModifica.sourceId), {
              protocollo: prot,
              dataSeduta: data,
              ordineDelGiorno: oggetto.trim(),
            });
            break;
          case 'conv_consigli':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'conv_consigli', voceInModifica.sourceId), {
              protocollo: prot,
              dataInvio: data,
              ordineDelGiorno: oggetto.trim(),
            });
            break;
          case 'verb_consigli': {
            if (!oggetto.trim()) return;
            if (voceInModifica.deliberaId) {
              const verb = verbConsigli.find((vc) => vc.id === voceInModifica.sourceId);
              if (verb) {
                const delibereAgg = (verb.delibere || []).map((d) =>
                  d.id === voceInModifica.deliberaId
                    ? { ...d, protocollo: prot, oggetto: oggetto.trim() }
                    : d
                );
                await updateDoc(doc(db, 'verb_consigli', verb.id), { delibere: delibereAgg });
              }
            } else {
              await updateDoc(doc(db, 'verb_consigli', voceInModifica.sourceId), {
                protocollo: prot,
                dataSeduta: data,
                ordineDelGiorno: oggetto.trim(),
              });
            }
            break;
          }
          case 'atti_presidente':
            if (!oggetto.trim() || !soggettoRiferimento.trim()) return;
            await updateDoc(doc(db, 'atti_presidente', voceInModifica.sourceId), {
              protocollo: prot,
              dataAtto: data,
              titolo: oggetto.trim(),
              controparte: soggettoRiferimento.trim(),
            });
            break;
          case 'cariche':
            await updateDoc(doc(db, 'cariche', voceInModifica.sourceId), {
              protocolloNomina: prot,
              dataInizio: data,
            });
            break;
          case 'rimborsi_spese':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'rimborsi_spese', voceInModifica.sourceId), {
              protocollo: prot,
              dataRichiesta: data,
              attivitaOEventoRiferimento: oggetto.trim(),
            });
            break;
          case 'fatture':
            await updateDoc(doc(db, 'fatture', voceInModifica.sourceId), {
              protocollo: prot,
              dataEmissione: data,
            });
            break;
          case 'primanota':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'primanota', voceInModifica.sourceId), {
              protocollo: prot,
              data,
              descrizione: oggetto.trim(),
            });
            break;
          case 'accantonamenti_riserve':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'accantonamenti_riserve', voceInModifica.sourceId), {
              protocollo: prot,
              dataCostituzione: data,
              titolo: oggetto.trim(),
            });
            break;
          case 'documenti_statutari':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'documenti_statutari', voceInModifica.sourceId), {
              protocollo: prot,
              acronimoProtocollo: parseProtocollo(prot).acronimo || acronimoForm,
              dataDocumento: data,
              titolo: oggetto.trim(),
            });
            break;
          case 'rapporti_istituzionali': {
            if (!oggetto.trim()) return;
            const acrParsed = parseProtocollo(prot).acronimo || acronimoForm;
            await updateDoc(doc(db, 'rapporti_istituzionali', voceInModifica.sourceId), {
              protocollo: prot,
              organoEmittente: acrParsed === 'TE' ? 'TE' : 'PR',
              dataInizio: data,
              oggetto: oggetto.trim(),
            });
            break;
          }
        }
        notifica('Protocollo aggiornato.', 'success');
      }

      setVoceInModifica(null);
      setModaleAperto(false);
    } catch (err: any) {
      notifica(`Errore salvataggio protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const eliminaVoce = async (v: VoceAlboProtocollo) => {
    if (v.sourceCollection === 'albo_protocollo') {
      const ok = await conferma({
        titolo: 'Elimina protocollo',
        messaggio: `Eliminare la registrazione di protocollo ${v.protocollo}?`,
        testoConferma: 'Elimina',
      });
      if (!ok) return;
      try {
        await deleteDoc(doc(db, 'albo_protocollo', v.sourceId));
        if (voceInModifica?.id === v.id) {
          setVoceInModifica(null);
          setModaleAperto(false);
        }
        notifica('Registrazione protocollo eliminata.', 'success');
      } catch (err: any) {
        notifica(`Errore eliminazione protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
      }
      return;
    }

    if (v.sourceCollection === 'cariche') {
      const ok = await conferma({
        titolo: "Rimuovi protocollo dall'Albo",
        messaggio: `Rimuovere il protocollo ${v.protocollo} dall'Albo? (La carica associativa verrà mantenuta senza numero di protocollo)`,
        testoConferma: 'Rimuovi protocollo',
      });
      if (!ok) return;
      try {
        await updateDoc(doc(db, 'cariche', v.sourceId), { protocolloNomina: null });
        if (voceInModifica?.id === v.id) {
          setVoceInModifica(null);
          setModaleAperto(false);
        }
        notifica('Protocollo rimosso dalla carica.', 'success');
      } catch (err: any) {
        notifica(`Errore rimozione protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
      }
      return;
    }

    if (v.sourceCollection === 'documenti_statutari') {
      const ok = await conferma({
        titolo: "Rimuovi protocollo dall'Albo",
        messaggio: `Rimuovere il protocollo ${v.protocollo} dal documento in Costituzione & Statuto? (Il documento e i file archiviati resteranno salvati senza numero di protocollo)`,
        testoConferma: 'Rimuovi protocollo',
      });
      if (!ok) return;
      try {
        await updateDoc(doc(db, 'documenti_statutari', v.sourceId), {
          protocollo: null,
          acronimoProtocollo: null,
        });
        if (voceInModifica?.id === v.id) {
          setVoceInModifica(null);
          setModaleAperto(false);
        }
        notifica('Protocollo rimosso dal documento statutario.', 'success');
      } catch (err: any) {
        notifica(`Errore rimozione protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
      }
      return;
    }

    if (v.sourceCollection === 'rapporti_istituzionali') {
      const ok = await conferma({
        titolo: "Rimuovi protocollo dall'Albo",
        messaggio: `Rimuovere il protocollo ${v.protocollo} dal rapporto / contratto? (La scheda banca/polizza/PA/fornitore resterà salvata senza numero di protocollo)`,
        testoConferma: 'Rimuovi protocollo',
      });
      if (!ok) return;
      try {
        await updateDoc(doc(db, 'rapporti_istituzionali', v.sourceId), {
          protocollo: null,
        });
        if (voceInModifica?.id === v.id) {
          setVoceInModifica(null);
          setModaleAperto(false);
        }
        notifica('Protocollo rimosso dal rapporto istituzionale.', 'success');
      } catch (err: any) {
        notifica(`Errore rimozione protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
      }
      return;
    }

    if (v.sourceCollection === 'verb_consigli' && v.deliberaId) {
      const ok = await conferma({
        titolo: "Rimuovi protocollo delibera dall'Albo",
        messaggio: `Rimuovere il protocollo ${v.protocollo} dalla delibera? (La delibera resterà nel verbale senza numero di protocollo)`,
        testoConferma: 'Rimuovi protocollo',
      });
      if (!ok) return;
      try {
        const verb = verbConsigli.find((vc) => vc.id === v.sourceId);
        if (verb) {
          const delibereAgg = (verb.delibere || []).map((d) =>
            d.id === v.deliberaId ? { ...d, protocollo: null } : d
          );
          await updateDoc(doc(db, 'verb_consigli', verb.id), { delibere: delibereAgg });
        }
        if (voceInModifica?.id === v.id) {
          setVoceInModifica(null);
          setModaleAperto(false);
        }
        notifica('Protocollo rimosso dalla delibera.', 'success');
      } catch (err: any) {
        notifica(`Errore rimozione protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
      }
      return;
    }

    const ok = await conferma({
      titolo: 'Elimina atto sorgente',
      messaggio: `Eliminare definitivamente l'atto sorgente ${v.protocollo} (${v.area}) anche dal relativo modulo?`,
      testoConferma: 'Elimina definitivamente',
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, v.sourceCollection, v.sourceId));
      if (voceInModifica?.id === v.id) {
        setVoceInModifica(null);
        setModaleAperto(false);
      }
      notifica('Atto sorgente eliminato dal database.', 'success');
    } catch (err: any) {
      notifica(`Errore eliminazione atto: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const stampaRegistroAlbo = () => {
    const w = window.open('', '_blank', 'width=950,height=650');
    if (!w) return;

    const righe = vociFiltrate
      .map(
        (v) => `
        <tr>
          <td><strong>${v.protocollo}</strong></td>
          <td>${v.data}</td>
          <td>${v.area}</td>
          <td>${v.tipologia}${v.direzione ? ` (${ETICHETTA_DIREZIONE[v.direzione]})` : ''}</td>
          <td>${v.oggetto}</td>
          <td>${v.soggettoRiferimento || '-'}</td>
        </tr>
      `
      )
      .join('');

    w.document.write(`
      <html>
        <head>
          <title>Albo e Protocollo Atti - ${BRAND.nomeEnte}</title>
          <style>
            @page { size: A4 landscape; margin: 15mm; }
            body { font-family: Arial, sans-serif; color: #0f172a; font-size: 11px; }
            h1 { font-size: 15px; margin: 0 0 4px 0; color: ${BRAND.colorePrimarioHex}; }
            p { margin: 0 0 12px 0; color: #475569; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #94a3b8; padding: 6px 8px; text-align: left; }
            th { background: #f1f5f9; text-transform: uppercase; font-size: 10px; }
          </style>
        </head>
        <body>
          <h1>${BRAND.nomeEnte} — ALBO E REGISTRO PROTOCOLLO ATTI</h1>
          <p>Voci elencate: ${vociFiltrate.length} · Anno: ${filtroAnno} · Organo: ${filtroAcronimo} · Area: ${filtroArea}</p>
          <table>
            <thead>
              <tr>
                <th>Protocollo</th>
                <th>Data</th>
                <th>Area</th>
                <th>Tipologia Atto</th>
                <th>Oggetto</th>
                <th>Riferimento</th>
              </tr>
            </thead>
            <tbody>${righe || '<tr><td colspan="6">Nessun atto protocollato.</td></tr>'}</tbody>
          </table>
          <script>window.print();</script>
        </body>
      </html>
    `);
    w.document.close();
  };

  const isModificaAutonoma = !voceInModifica || voceInModifica.sourceCollection === 'albo_protocollo';
  const mostraCampoOggetto =
    voceInModifica?.sourceCollection !== 'cariche' && voceInModifica?.sourceCollection !== 'fatture';

  return (
    <div className="space-y-5">
      <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm uppercase text-slate-800 flex items-center gap-2">
              <BookMarked className="w-4 h-4" style={{ color: BRAND.colorePrimarioHex }} />
              Albo e Protocollo Atti
            </h3>
            <p className="text-xs text-slate-500">
              Registro unificato atti sociali e contabili rilevanti RUNTS · Formato P.XXXX_AA_NNNN ({vociFiltrate.length}/{voci.length} atti).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={stampaRegistroAlbo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold"
            >
              <Printer className="w-4 h-4" /> Stampa Registro Albo
            </button>
            <button
              type="button"
              onClick={apriNuovoProtocollo}
              style={{ backgroundColor: BRAND.colorePrimarioHex }}
              className="inline-flex items-center gap-1.5 px-4 py-2 hover:opacity-95 text-white rounded-lg text-xs font-semibold"
            >
              <Plus className="w-4 h-4" /> Nuova Registrazione Protocollo
            </button>
          </div>
        </div>

        {protocolliDuplicati.size > 0 && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Rilevati protocolli duplicati: <strong>{Array.from(protocolliDuplicati).join(', ')}</strong>. Verifica i relativi atti per mantenere univoca la numerazione.
            </span>
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cerca P.2026_PR_0001, anno, AS/CD/PR/TE, progressivo, oggetto..."
              value={ricerca}
              onChange={(e) => setRicerca(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={filtroAnno}
              onChange={(e) => setFiltroAnno(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              title="Filtra per anno protocollo"
            >
              <option value="tutti">Tutti gli anni</option>
              {anniDisponibili.map((a) => (
                <option key={a} value={a}>
                  Anno {a}
                </option>
              ))}
            </select>

            <select
              value={filtroAcronimo}
              onChange={(e) => setFiltroAcronimo(e.target.value as 'tutti' | AcronimoProtocollo)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              title="Filtra per acronimo organo"
            >
              <option value="tutti">Tutti gli organi (AS/CD/PR/TE)</option>
              {ACRONIMI_PROTOCOLLO.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>

            <select
              value={filtroArea}
              onChange={(e) => setFiltroArea(e.target.value as any)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              title="Filtra per area"
            >
              <option value="tutte">Tutte le aree</option>
              <option value="Protocollo Generale">Protocollo Generale</option>
              <option value="Assemblea">Assemblea Soci</option>
              <option value="Consiglio Direttivo">Consiglio Direttivo</option>
              <option value="Presidenza">Presidenza</option>
              <option value="Tesoreria">Tesoreria</option>
              <option value="Rimborsi Spese">Rimborsi Spese</option>
              <option value="Prima Nota">Prima Nota</option>
              <option value="Riserve & Accantonamenti">Riserve &amp; Accantonamenti</option>
              <option value="Cariche">Cariche</option>
              <option value="Costituzione & Statuto">Costituzione &amp; Statuto</option>
              <option value="Rapporti & Contratti">Rapporti &amp; Contratti</option>
            </select>
          </div>
        </div>

        {protocolloEvidenziato && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950">
            <span>
              Focus attivo sul protocollo collegato: <strong className="font-mono">{protocolloEvidenziato}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setProtocolloEvidenziato(null);
                setRicerca('');
              }}
              className="px-2.5 py-1 bg-white border border-blue-300 hover:bg-blue-100 rounded font-semibold text-blue-900 whitespace-nowrap"
            >
              Mostra tutti i protocolli
            </button>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                <th className="py-2.5 px-4 font-bold">Protocollo</th>
                <th className="py-2.5 px-4 font-bold">Data</th>
                <th className="py-2.5 px-4 font-bold">Area / Organo</th>
                <th className="py-2.5 px-4 font-bold">Atto & Oggetto</th>
                <th className="py-2.5 px-4 font-bold text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {vociFiltrate.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Nessun atto presente nell'Albo / Protocollo per i filtri selezionati.
                  </td>
                </tr>
              ) : (
                vociFiltrate.map((v) => {
                  const isDup = protocolliDuplicati.has(v.protocollo.trim().toUpperCase());
                  const isFocus =
                    Boolean(protocolloEvidenziato) &&
                    v.protocollo.trim().toUpperCase() === protocolloEvidenziato;
                  const acr = v.acronimo || parseProtocollo(v.protocollo).acronimo;
                  return (
                    <tr
                      key={v.id}
                      className={isFocus ? 'bg-blue-50/80 hover:bg-blue-50' : 'hover:bg-slate-50'}
                    >
                      <td className="py-3 px-4 font-mono text-xs font-bold whitespace-nowrap">
                        <span
                          className={
                            isDup
                              ? 'text-amber-800 bg-amber-100 px-2 py-0.5 rounded'
                              : isFocus
                                ? 'text-[#012169] underline decoration-2 underline-offset-4'
                                : 'text-slate-900'
                          }
                        >
                          {v.protocollo}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{v.data}</td>
                      <td className="py-3 px-4 text-xs font-semibold text-slate-700 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {acr && (
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${CLASSE_ACRONIMO[acr]}`}>
                              {acr}
                            </span>
                          )}
                          <span>{v.area}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 text-xs uppercase">{v.tipologia}</span>
                          {v.direzione && (
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                                CLASSE_DIREZIONE[v.direzione]
                              }`}
                            >
                              {ETICHETTA_DIREZIONE[v.direzione]}
                            </span>
                          )}
                        </div>
                        <div className="text-sm text-slate-800 mt-0.5">{v.oggetto}</div>
                        {v.soggettoRiferimento && (
                          <div className="text-xs text-slate-500 mt-0.5">{v.soggettoRiferimento}</div>
                        )}
                        {v.note && (
                          <div className="text-xs text-slate-400 mt-0.5">Note: {v.note}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => apriModificaVoce(v)}
                          className="p-1.5 text-blue-700 hover:bg-blue-50 rounded mr-1"
                          title="Modifica protocollo / atto"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => eliminaVoce(v)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                          title={
                            v.sourceCollection === 'cariche'
                              ? 'Rimuovi protocollo dalla carica'
                              : v.sourceCollection === 'documenti_statutari'
                                ? 'Rimuovi protocollo dal documento statutario'
                                : v.deliberaId
                                  ? 'Rimuovi protocollo dalla delibera'
                                  : 'Elimina registrazione'
                          }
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

      {/* MODALE NUOVA REGISTRAZIONE / MODIFICA PROTOCOLLO */}
      {modaleAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {voceInModifica
                  ? `Modifica Protocollo ${voceInModifica.protocollo}`
                  : 'Nuova Registrazione Protocollo'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setVoceInModifica(null);
                  setModaleAperto(false);
                }}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {voceInModifica && voceInModifica.sourceCollection !== 'albo_protocollo' && (
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950">
                <strong>Atto collegato ({voceInModifica.area}):</strong> {voceInModifica.tipologia}. Le modifiche salvate aggiorneranno direttamente il record originale nel relativo modulo.
              </div>
            )}

            <form onSubmit={salvaVoce} className="space-y-3 text-sm">
              {isModificaAutonoma && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Organo / Acronimo Protocollo *</label>
                  <select
                    value={acronimoForm}
                    onChange={(e) => handleCambioAcronimoNuovo(e.target.value as AcronimoProtocollo)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-xs"
                  >
                    {ACRONIMI_PROTOCOLLO.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Numero Protocollo *</label>
                  <input
                    type="text"
                    required
                    value={protocollo}
                    onChange={(e) => setProtocollo(e.target.value)}
                    placeholder="P.2026_PR_0001"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Data *</label>
                  <input
                    type="date"
                    required
                    value={data}
                    onChange={(e) => handleCambioDataNuovo(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {isModificaAutonoma && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Flusso / Direzione</label>
                    <select
                      value={direzione}
                      onChange={(e) => setDirezione(e.target.value as DirezioneProtocollo)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="entrata">In Entrata (ricevuto)</option>
                      <option value="uscita">In Uscita (inviato)</option>
                      <option value="interno">Atto Interno</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Tipologia Documento *</label>
                    <input
                      type="text"
                      required
                      value={tipologia}
                      onChange={(e) => setTipologia(e.target.value)}
                      placeholder="es. PEC, Istanza, Convenzione..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {mostraCampoOggetto && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {voceInModifica?.sourceCollection === 'atti_presidente'
                      ? 'Titolo / Oggetto Atto *'
                      : voceInModifica?.sourceCollection === 'primanota'
                        ? 'Descrizione Movimento *'
                        : voceInModifica?.sourceCollection === 'rimborsi_spese'
                          ? 'Attività / Evento Riferimento *'
                          : voceInModifica && voceInModifica.sourceCollection !== 'albo_protocollo'
                            ? 'Ordine del Giorno / Oggetto *'
                            : 'Oggetto *'}
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={oggetto}
                    onChange={(e) => setOggetto(e.target.value)}
                    placeholder="Descrizione sintetica dell'atto o della comunicazione..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {(isModificaAutonoma || voceInModifica?.sourceCollection === 'atti_presidente') && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {voceInModifica?.sourceCollection === 'atti_presidente'
                      ? 'Controparte / Soggetto *'
                      : 'Mittente / Destinatario / Riferimento'}
                  </label>
                  <input
                    type="text"
                    required={voceInModifica?.sourceCollection === 'atti_presidente'}
                    value={soggettoRiferimento}
                    onChange={(e) => setSoggettoRiferimento(e.target.value)}
                    placeholder="es. Comune / Regione / CSV / Socio"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {isModificaAutonoma && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Note</label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Riferimento PEC, raccomandata o allegati cartacei..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setVoceInModifica(null);
                    setModaleAperto(false);
                  }}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: BRAND.colorePrimarioHex }}
                  className="px-5 py-2 text-white rounded-lg font-semibold"
                >
                  {voceInModifica ? 'Salva Modifiche' : 'Registra Protocollo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}