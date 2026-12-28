import React, { useState, useMemo } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import {
  generaNumeroProtocollo,
  matchRicercaProtocollo,
  parseProtocollo,
} from '../utils/protocollo';
import {
  type AcronimoProtocollo,
  type Socio,
  type CaricaAssociativa,
  type RuoloCarica,
} from '../types';
import {
  Award, Plus, Trash2, CheckCircle2, Clock, AlertCircle, Hash, Edit2, Search
} from 'lucide-react';
import { useDialog } from './DialogProvider';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';
import { BottoneStampa } from './ui/BottoneStampa';
import { escapeHtml, stampaDocumentoHtml } from '../utils/stampa';

interface Props {
  cariche: CaricaAssociativa[];
  soci: Socio[];
  protocolliEsistenti: string[];
}

const RUOLI_STANDARD: RuoloCarica[] = [
  'Presidente',
  'Vice-Presidente',
  'Segretario',
  'Tesoriere',
  'Consigliere Direttivo',
  'Altro',
];

export default function ModuloCariche({ cariche, soci, protocolliEsistenti }: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = new Date().toISOString().split('T')[0];

  const [caricaInModifica, setCaricaInModifica] = useState<CaricaAssociativa | null>(null);
  const [socioId, setSocioId] = useState('');
  const [ruolo, setRuolo] = useState<RuoloCarica>('Presidente');
  const [ruoloPersonalizzato, setRuoloPersonalizzato] = useState('');
  const [dataInizio, setDataInizio] = useState(oggi);
  const [dataScadenza, setDataScadenza] = useState('');
  const [protocolloNomina, setProtocolloNomina] = useState('');
  const [organoProtocollo, setOrganoProtocollo] = useState<AcronimoProtocollo>('AS');
  const [note, setNote] = useState('');
  const [attiva, setAttiva] = useState(true);
  const [mostraSoloAttive, setMostraSoloAttive] = useState(true);
  const [ricerca, setRicerca] = useState('');
  const [filtroAnno, setFiltroAnno] = useState('tutti');

  const assegnaProtocolloAutomatico = () => {
    setProtocolloNomina(generaNumeroProtocollo(dataInizio, protocolliEsistenti, organoProtocollo));
  };

  const resetForm = () => {
    setCaricaInModifica(null);
    setSocioId('');
    setRuolo('Presidente');
    setRuoloPersonalizzato('');
    setDataInizio(oggi);
    setDataScadenza('');
    setProtocolloNomina('');
    setOrganoProtocollo('AS');
    setNote('');
    setAttiva(true);
  };

  const apriModificaCarica = (c: CaricaAssociativa) => {
    setCaricaInModifica(c);
    setSocioId(c.socioId);
    setRuolo(c.ruolo);
    setRuoloPersonalizzato(c.ruoloPersonalizzato || '');
    setDataInizio(c.dataInizio);
    setDataScadenza(c.dataScadenza || '');
    setProtocolloNomina(c.protocolloNomina || '');
    setOrganoProtocollo(parseProtocollo(c.protocolloNomina).acronimo || 'AS');
    setNote(c.note || '');
    setAttiva(c.attiva);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const salvaCarica = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!socioId) {
      notifica('Seleziona un socio a cui assegnare la carica.', 'error');
      return;
    }
    const ruoloFinale = ruolo === 'Altro' && ruoloPersonalizzato.trim()
      ? ruoloPersonalizzato.trim()
      : undefined;

    const payload = {
      socioId,
      ruolo,
      ruoloPersonalizzato: ruoloFinale || null,
      dataInizio,
      dataScadenza: dataScadenza || null,
      attiva,
      protocolloNomina: protocolloNomina.trim() || null,
      note: note.trim() || null,
    };

    try {
      if (caricaInModifica) {
        await updateDoc(doc(db, 'cariche', caricaInModifica.id), payload);
        resetForm();
        notifica('Carica aggiornata.', 'success');
      } else {
        await addDoc(collection(db, 'cariche'), { ...payload, attiva: true });
        setSocioId('');
        setRuoloPersonalizzato('');
        setDataScadenza('');
        setProtocolloNomina('');
        setNote('');
        notifica('Carica assegnata.', 'success');
      }
    } catch (err: any) {
      notifica(`Errore salvataggio carica: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const toggleStatoCarica = async (c: CaricaAssociativa) => {
    try {
      await updateDoc(doc(db, 'cariche', c.id), { attiva: !c.attiva });
    } catch (err: any) {
      notifica(`Errore aggiornamento stato: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const eliminaCarica = async (c: CaricaAssociativa) => {
    const ok = await conferma({
      titolo: 'Elimina carica',
      messaggio: 'Eliminare questa assegnazione di carica?',
      testoConferma: 'Elimina',
    });
    if (!ok) return;

    try {
      await deleteDoc(doc(db, 'cariche', c.id));
      if (caricaInModifica?.id === c.id) {
        resetForm();
      }
      notifica('Carica eliminata dal database.', 'success');
    } catch (err: any) {
      notifica(`Errore eliminazione carica: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const getSocio = (id: string) => soci.find((s) => s.id === id);

  const anniDisponibili = useMemo(() => {
    const s = new Set<string>([oggi.slice(0, 4)]);
    for (const c of cariche) {
      const yr = parseProtocollo(c.protocolloNomina).anno || c.dataInizio?.slice(0, 4);
      if (yr) s.add(yr);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [cariche, oggi]);

  const caricheFiltrate = useMemo(() => {
    return [...cariche]
      .filter((c) => {
        if (mostraSoloAttive && !c.attiva) return false;
        const s = soci.find((item) => item.id === c.socioId);
        return matchRicercaProtocollo({
          protocollo: c.protocolloNomina,
          data: c.dataInizio,
          acronimoFallback: parseProtocollo(c.protocolloNomina).acronimo || 'AS',
          filtroAnno,
          query: ricerca,
          altriCampi: [
            c.ruolo,
            c.ruoloPersonalizzato,
            c.note,
            s ? `${s.cognome} ${s.nome} ${s.numeroTessera}` : '',
          ],
        });
      })
      .sort((a, b) => b.dataInizio.localeCompare(a.dataInizio));
  }, [cariche, soci, mostraSoloAttive, filtroAnno, ricerca]);

  const caricheAttiveCount = cariche.filter((c) => c.attiva).length;
  const mandatiInScadenza = cariche.filter(
    (c) => c.attiva && c.dataScadenza && c.dataScadenza < oggi
  ).length;

  const stampaElencoCariche = () => {
    const ordinati = [...caricheFiltrate].sort((a, b) =>
      (a.dataInizio || '').localeCompare(b.dataInizio || '')
    );
    const annoLabel = filtroAnno === 'tutti' ? 'tutti' : filtroAnno;
    const righeHtml =
      ordinati.length > 0
        ? ordinati
            .map((c) => {
              const socio = getSocio(c.socioId);
              const nomeCarica =
                c.ruolo === 'Altro' && c.ruoloPersonalizzato ? c.ruoloPersonalizzato : c.ruolo;
              const scaduto = Boolean(c.attiva && c.dataScadenza && c.dataScadenza < oggi);
              const statoLbl = !c.attiva ? 'Cessata' : scaduto ? 'Scaduta' : 'Attiva';
              return `
              <tr>
                <td class="pdf-nowrap">${escapeHtml(c.dataInizio)}</td>
                <td><strong>${escapeHtml(nomeCarica)}</strong>${c.protocolloNomina ? `<br/><span style="font-size:8px;color:#475569;">${escapeHtml(c.protocolloNomina)}</span>` : ''}</td>
                <td>${socio ? escapeHtml(`${socio.cognome} ${socio.nome} (#${socio.numeroTessera})`) : 'Socio non trovato'}</td>
                <td class="pdf-nowrap">${escapeHtml(c.dataScadenza || 'Non indicata')}</td>
                <td class="pdf-nowrap">${statoLbl}</td>
              </tr>`;
            })
            .join('')
        : '<tr><td colspan="5" class="pdf-empty">Nessuna carica registrata per il filtro selezionato.</td></tr>';

    const corpoHtml = `
      <table>
        <thead>
          <tr>
            <th style="width:13%;">Nomina</th>
            <th style="width:27%;">Carica / Protocollo</th>
            <th style="width:32%;">Socio</th>
            <th style="width:15%;">Scadenza</th>
            <th style="width:13%;">Stato</th>
          </tr>
        </thead>
        <tbody>${righeHtml}</tbody>
      </table>
      <div class="pdf-footer-meta">
        <div>Totale incarichi: <strong>${ordinati.length}</strong></div>
        <div>Anno: ${escapeHtml(annoLabel)} · Solo attive: ${mostraSoloAttive ? 'Sì' : 'No'}</div>
      </div>
    `;

    stampaDocumentoHtml('Organigramma & Storico Cariche', corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      nomeFilePdf: `Organigramma_${annoLabel}.pdf`,
      sottotitolo: `Anno: <strong>${escapeHtml(annoLabel)}</strong> · ${
        mostraSoloAttive ? 'Solo cariche attive' : 'Tutte le cariche'
      } · Ordinato per data nomina`,
    });
  };

  return (
    <div className="space-y-6">
      <GuidaModulo
        titolo="Guida Rapida Cariche Associative & Organi Sociali"
        sintesi="Gestisce nomine, mandati, scadenze e storico del Consiglio Direttivo e delle altre cariche statutarie."
        punti={[
          {
            titolo: '1. Assegnazione & Protocollo',
            dettaglio: 'Collega un socio a un ruolo (Presidente, Vice-Presidente, Segretario, Tesoriere, Consigliere o Altro) con data nomina, scadenza e protocollo AS/CD/PR.',
          },
          {
            titolo: '2. Controllo Scadenze',
            dettaglio: 'Il contatore "Mandati Scaduti Ancora Attivi" segnala incarichi da rinnovare in Assemblea o da chiudere cliccando sullo stato Attiva/Cessata.',
          },
          {
            titolo: '3. Storico & Collegamenti',
            dettaglio: 'Le cariche attive alimentano i destinatari WhatsApp del Consiglio Direttivo e sono consultabili nell’Albo & Protocollo.',
          },
        ]}
        avvisoNormativo="Variazioni di Presidente, Legale Rappresentante e componenti dell'Organo di Amministrazione vanno comunicate al RUNTS e all'Agenzia Entrate (mod. AA5/6 o AA7/10) nei termini di legge."
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <HeaderCardInfo
            infoTitolo="Cariche Attive"
            infoTesto="Numero di incarichi attualmente segnati come attivi nell'associazione (inclusi ruoli del Consiglio Direttivo)."
          >
            <div className="text-xs font-bold uppercase text-slate-500">Cariche Attive (Consiglio)</div>
          </HeaderCardInfo>
          <div className="text-2xl font-bold text-slate-900 mt-1">{caricheAttiveCount}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <HeaderCardInfo
            infoTitolo="Storico Totale Incarichi"
            infoTesto="Conteggio complessivo delle nomine registrate, comprensivo sia degli incarichi attivi sia di quelli cessati."
          >
            <div className="text-xs font-bold uppercase text-slate-500">Storico Totale Incarichi</div>
          </HeaderCardInfo>
          <div className="text-2xl font-bold text-slate-700 mt-1">{cariche.length}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <HeaderCardInfo
            infoTitolo="Mandati Scaduti Ancora Attivi"
            infoTesto="Segnala le cariche con data di scadenza anteriore a oggi che risultano ancora attive. Richiedono rinnovo assembleare o chiusura dello stato."
          >
            <div className="text-xs font-bold uppercase text-slate-500">Mandati Scaduti Ancora Attivi</div>
          </HeaderCardInfo>
          <div className={`text-2xl font-bold mt-1 ${mandatiInScadenza > 0 ? 'text-amber-600' : 'text-emerald-700'}`}>
            {mandatiInScadenza}
          </div>
        </div>
      </div>

      <form
        onSubmit={salvaCarica}
        className={`bg-white rounded-xl border overflow-hidden ${
          caricaInModifica ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200'
        }`}
      >
        <div className="px-4 py-4 md:px-5 border-b border-slate-200">
          <HeaderCardInfo
            infoTitolo="Modulo Nomina / Modifica Carica"
            infoTesto="Compila socio, ruolo, data di inizio, scadenza mandato opzionale e numero protocollo (AS/CD/PR). Il tasto '#' assegna automaticamente il primo progressivo libero."
          >
            <div>
              <h3 className="font-bold text-sm uppercase tracking-wide text-slate-800 flex items-center gap-2">
                {caricaInModifica ? (
                  <>
                    <Edit2 className="w-4 h-4 text-blue-800" /> Modifica Carica Associativa
                  </>
                ) : (
                  <>
                    <Award className="w-4 h-4" style={{ color: BRAND.colorePrimarioHex }} />
                    Nomina / Assegna Carica Associativa
                  </>
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Compila in 3 passaggi: socio e ruolo (01), periodo del mandato (02), protocollo e note (03).
              </p>
            </div>
          </HeaderCardInfo>
        </div>

        {/* 01. ASSEGNAZIONE E RUOLO */}
        <section className="px-4 py-4 md:px-5 space-y-3 text-sm">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
            01. Socio &amp; ruolo *
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Socio *</label>
              <select
                required
                value={socioId}
                onChange={(e) => setSocioId(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Seleziona socio --</option>
                {[...soci]
                  .sort((a, b) => a.cognome.localeCompare(b.cognome))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.cognome} {s.nome} (#{s.numeroTessera})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Carica / Ruolo *</label>
              <select
                value={ruolo}
                onChange={(e) => setRuolo(e.target.value as RuoloCarica)}
                className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {RUOLI_STANDARD.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {ruolo === 'Altro' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Specifica Ruolo Personalizzato *
              </label>
              <input
                type="text"
                required
                placeholder="es. Revisore dei Conti / Probiviro / Coordinatore Progetti"
                value={ruoloPersonalizzato}
                onChange={(e) => setRuoloPersonalizzato(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white"
              />
            </div>
          )}
        </section>

        {/* 02. DATE MANDATO */}
        <section className="px-4 py-4 md:px-5 border-t border-slate-200 space-y-3 text-sm">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
            02. Durata mandato
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Data Nomina *</label>
              <input
                type="date"
                required
                value={dataInizio}
                onChange={(e) => setDataInizio(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Scadenza Mandato (opzionale)
              </label>
              <input
                type="date"
                value={dataScadenza}
                onChange={(e) => setDataScadenza(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums"
              />
            </div>
          </div>
        </section>

        {/* 03. PROTOCOLLO & NOTE */}
        <section className="px-4 py-4 md:px-5 border-t border-slate-200 space-y-3 text-sm">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
            03. Protocollo &amp; note deliberative
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Protocollo Nomina</label>
              <div className="flex gap-1.5">
                <select
                  value={organoProtocollo}
                  onChange={(e) => setOrganoProtocollo(e.target.value as AcronimoProtocollo)}
                  className="min-h-[42px] px-2 py-2 border border-slate-300 rounded-lg bg-white font-mono text-xs"
                  title="Organo protocollo nomina"
                >
                  <option value="AS">AS</option>
                  <option value="CD">CD</option>
                  <option value="PR">PR</option>
                </select>
                <input
                  type="text"
                  placeholder={`P.${oggi.slice(0, 4)}_${organoProtocollo}_0001`}
                  value={protocolloNomina}
                  onChange={(e) => setProtocolloNomina(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums text-xs"
                />
                <button
                  type="button"
                  onClick={assegnaProtocolloAutomatico}
                  className="min-h-[42px] px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
                  title="Genera prossimo protocollo"
                >
                  <Hash className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Note / Riferimento Assemblea
              </label>
              <input
                type="text"
                placeholder="es. Eletto all'unanimità in Assemblea Ordinaria"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
              />
            </div>
          </div>
        </section>

        <div className="px-4 py-3.5 md:px-5 border-t border-slate-200 bg-slate-50/75 flex flex-wrap items-center justify-end gap-2">
          {caricaInModifica && (
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[42px] px-4 py-2 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold rounded-lg text-sm cursor-pointer"
            >
              Annulla Modifica
            </button>
          )}
          <button
            type="submit"
            style={{ backgroundColor: BRAND.colorePrimarioHex }}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-5 py-2 hover:opacity-95 text-white font-semibold rounded-lg text-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" /> {caricaInModifica ? 'Salva Modifiche' : 'Assegna Carica'}
          </button>
        </div>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-3.5 border-b border-slate-200">
        <HeaderCardInfo
          infoTitolo="Organigramma & Storico Cariche"
          infoTesto="Elenco filtrabile per testo, anno e stato. Clicca sul badge Attiva/Cessata per chiudere o riaprire un mandato senza perdere lo storico."
        >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-sm">
          <span className="font-bold text-slate-700">Organigramma & Storico Cariche</span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                placeholder="Cerca P.2026_AS_0001, socio, ruolo..."
                value={ricerca}
                onChange={(e) => setRicerca(e.target.value)}
                className="pl-8 pr-2.5 py-1 border border-slate-300 rounded-lg text-xs"
              />
            </div>
            <select
              value={filtroAnno}
              onChange={(e) => setFiltroAnno(e.target.value)}
              className="px-2 py-1 border border-slate-300 rounded-lg text-xs bg-white"
            >
              <option value="tutti">Tutti gli anni</option>
              {anniDisponibili.map((a) => (
                <option key={a} value={a}>
                  Anno {a}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={mostraSoloAttive}
                onChange={(e) => setMostraSoloAttive(e.target.checked)}
              />
              Solo attive
            </label>
          </div>
        </div>
        </HeaderCardInfo>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                <th className="py-2.5 px-4 font-bold">Carica</th>
                <th className="py-2.5 px-4 font-bold">Socio</th>
                <th className="py-2.5 px-4 font-bold">Decorrenza / Scadenza</th>
                <th className="py-2.5 px-4 font-bold">Stato</th>
                <th className="py-2.5 px-4 font-bold text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {caricheFiltrate.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Nessuna carica registrata per il filtro selezionato.
                  </td>
                </tr>
              ) : (
                caricheFiltrate.map((c) => {
                  const socio = getSocio(c.socioId);
                  const nomeCarica = c.ruolo === 'Altro' && c.ruoloPersonalizzato
                    ? c.ruoloPersonalizzato
                    : c.ruolo;
                  const scaduto = Boolean(c.attiva && c.dataScadenza && c.dataScadenza < oggi);

                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{nomeCarica}</div>
                        {c.protocolloNomina && (
                          <div className="text-[11px] font-mono text-slate-500">{c.protocolloNomina}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {socio ? (
                          <span className="font-semibold text-slate-800">
                            {socio.cognome} {socio.nome}{' '}
                            <span className="font-mono text-xs text-slate-400">#{socio.numeroTessera}</span>
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Socio non trovato</span>
                        )}
                        {c.note && <div className="text-xs text-slate-500 mt-0.5">{c.note}</div>}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">
                        <div>Dal: {c.dataInizio}</div>
                        <div>Scad: {c.dataScadenza || 'Non indicata'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => toggleStatoCarica(c)}
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            !c.attiva
                              ? 'bg-slate-100 text-slate-600 border-slate-200'
                              : scaduto
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {!c.attiva ? (
                            <>
                              <Clock className="w-3.5 h-3.5" /> Cessata
                            </>
                          ) : scaduto ? (
                            <>
                              <AlertCircle className="w-3.5 h-3.5" /> Scaduta
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" /> Attiva
                            </>
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          onClick={() => apriModificaCarica(c)}
                          className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg inline-flex items-center"
                          title="Modifica carica"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => eliminaCarica(c)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg inline-flex items-center"
                          title="Elimina carica"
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
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex justify-end">
          <BottoneStampa
            onClick={stampaElencoCariche}
            title="Stampa organigramma ordinato per data (A4 verticale)"
          />
        </div>
      </div>
    </div>
  );
}