import React, { useState, useMemo } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import { oggiLocaleIso } from '../utils/date';
import {
  generaNumeroProtocollo,
  formatEuro,
  matchRicercaProtocollo,
  parseProtocollo,
} from '../utils/protocollo';
import {
  type AttoPresidente,
  type CategoriaAttoPresidente,
  type DirezioneProgettoFormativo,
  type MovimentoPrimaNota,
  type OrganoEmittenteProtocollo
} from '../types';
import {
  Briefcase, Plus, Trash2, Search, Wallet, X, Edit2
} from 'lucide-react';
import { useDialog } from './DialogProvider';
import { calcolaEtichettaAnnoMese, escapeHtml, stampaDocumentoHtml } from '../utils/stampa';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';
import { BottoneStampa } from './ui/BottoneStampa';

interface Props {
  atti: AttoPresidente[];
  protocolliEsistenti: string[];
  movimenti?: MovimentoPrimaNota[];
}

const CATEGORIE_ATTI: { id: CategoriaAttoPresidente; label: string }[] = [
  { id: 'lettera_intenti_proposta', label: 'Lettera Intenti / Proposta Incarico' },
  { id: 'affidamento_incarico', label: 'Affidamento Incarico Professionale' },
  { id: 'atto_nomina', label: 'Atto di Nomina' },
  { id: 'mandato_pagamento', label: 'Mandato di Pagamento' },
  { id: 'convenzione_terzi', label: 'Convenzione vs Terzi' },
  { id: 'progetto_formativo', label: 'Progetto Formativo (Da / Con / Vs Terzi)' },
];

const DIREZIONI_PROGETTO: { id: DirezioneProgettoFormativo; label: string }[] = [
  { id: 'da_terzi', label: 'Da terzi (ricevuto / committenza o erogazione da terzi)' },
  { id: 'con_terzi', label: 'Con terzi (co-progettazione / partenariato)' },
  { id: 'vs_terzi', label: 'Vs terzi (erogato / proposto verso soggetti terzi)' },
];

export default function ModuloAttiPresidente({
  atti,
  protocolliEsistenti,
  movimenti = [],
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = oggiLocaleIso();

  const [filtroCategoria, setFiltroCategoria] = useState<'tutte' | CategoriaAttoPresidente>('tutte');
  const [filtroAnno, setFiltroAnno] = useState<string>('tutti');
  const [filtroAcronimo, setFiltroAcronimo] = useState<'tutti' | OrganoEmittenteProtocollo>('tutti');
  const [ricerca, setRicerca] = useState('');
  const [modaleAperto, setModaleAperto] = useState(false);
  const [attoInModifica, setAttoInModifica] = useState<AttoPresidente | null>(null);

  // Form nuovo atto
  const [organoEmittente, setOrganoEmittente] = useState<OrganoEmittenteProtocollo>('PR');
  const [protocollo, setProtocollo] = useState('');
  const [categoria, setCategoria] = useState<CategoriaAttoPresidente>('lettera_intenti_proposta');
  const [dataAtto, setDataAtto] = useState(oggi);
  const [titolo, setTitolo] = useState('');
  const [controparte, setControparte] = useState('');
  const [cfPivaControparte, setCfPivaControparte] = useState('');
  const [importoEur, setImportoEur] = useState<string>('');
  const [scadenzaOrTermini, setScadenzaOrTermini] = useState('');
  const [direzioneProgetto, setDirezioneProgetto] = useState<DirezioneProgettoFormativo>('con_terzi');
  const [dettagli, setDettagli] = useState('');
  const [stato, setStato] = useState<AttoPresidente['stato']>('emesso');
  const [registraInPrimaNota, setRegistraInPrimaNota] = useState(false);

  const anniDisponibili = useMemo(() => {
    const s = new Set<string>([oggi.slice(0, 4)]);
    for (const a of atti) {
      const yr = parseProtocollo(a.protocollo).anno || a.dataAtto?.slice(0, 4);
      if (yr) s.add(yr);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [atti, oggi]);

  const attiFiltrati = useMemo(() => {
    return [...atti]
      .filter((a) => {
        if (filtroCategoria !== 'tutte' && a.categoria !== filtroCategoria) return false;
        const acr = a.organoEmittente || parseProtocollo(a.protocollo).acronimo || 'PR';
        return matchRicercaProtocollo({
          protocollo: a.protocollo,
          data: a.dataAtto,
          acronimoFallback: acr,
          filtroAnno,
          filtroAcronimo,
          query: ricerca,
          altriCampi: [a.titolo, a.controparte, a.cfPivaControparte, a.dettagli],
        });
      })
      .sort((a, b) => b.dataAtto.localeCompare(a.dataAtto));
  }, [atti, filtroCategoria, filtroAnno, filtroAcronimo, ricerca]);

  const stampaElencoAtti = () => {
    const ordinati = [...attiFiltrati].sort((a, b) => {
      const cmp = (a.dataAtto || '').localeCompare(b.dataAtto || '');
      if (cmp !== 0) return cmp;
      return (a.protocollo || '').localeCompare(b.protocollo || '');
    });
    const annoMese = calcolaEtichettaAnnoMese(
      ordinati.map((a) => a.dataAtto),
      filtroAnno
    );
    const righeHtml = ordinati
      .map((a) => {
        const catLabel = CATEGORIE_ATTI.find((c) => c.id === a.categoria)?.label || a.categoria;
        return `
          <tr>
            <td class="pdf-nowrap">${escapeHtml(a.dataAtto)}</td>
            <td class="pdf-nowrap">${escapeHtml(a.protocollo || '—')}</td>
            <td>${escapeHtml(catLabel)}</td>
            <td><strong>${escapeHtml(a.titolo)}</strong></td>
            <td>${escapeHtml(a.controparte || '—')}</td>
            <td class="pdf-nowrap">${escapeHtml(a.stato.toUpperCase())}</td>
            <td class="pdf-text-right pdf-nowrap">${a.importoEur ? escapeHtml(formatEuro(a.importoEur)) : '—'}</td>
          </tr>
        `;
      })
      .join('');

    const corpoHtml = `
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Protocollo</th>
            <th>Categoria</th>
            <th>Titolo</th>
            <th>Controparte</th>
            <th>Stato</th>
            <th class="pdf-text-right">Importo</th>
          </tr>
        </thead>
        <tbody>
          ${righeHtml || '<tr><td colspan="7" class="pdf-empty">Nessun atto del Presidente trovato per i filtri selezionati.</td></tr>'}
        </tbody>
      </table>
    `;

    stampaDocumentoHtml('Elenco Atti del Presidente', corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      nomeFilePdf: `AttiPresidente_${annoMese}.pdf`,
      sottotitolo: `Periodo: <strong>${escapeHtml(annoMese)}</strong> · Atti: <strong>${ordinati.length}</strong> · Ordinato per data crescente`,
      stiliExtra: 'table { font-size: 8px; } th, td { padding: 4px 5px; }',
    });
  };

  const apriNuovoAtto = (catPredefinita?: CategoriaAttoPresidente) => {
    setAttoInModifica(null);
    const cat = catPredefinita || (filtroCategoria !== 'tutte' ? filtroCategoria : 'lettera_intenti_proposta');
    setOrganoEmittente('PR');
    setDataAtto(oggi);
    setProtocollo(generaNumeroProtocollo(oggi, protocolliEsistenti, 'PR'));
    setCategoria(cat);
    setTitolo('');
    setControparte('');
    setCfPivaControparte('');
    setImportoEur('');
    setScadenzaOrTermini('');
    setDirezioneProgetto('con_terzi');
    setDettagli('');
    setStato('emesso');
    setRegistraInPrimaNota(false);
    setModaleAperto(true);
  };

  const handleCambioOrganoNuovo = (nuovoOrgano: OrganoEmittenteProtocollo) => {
    setOrganoEmittente(nuovoOrgano);
    if (!attoInModifica) {
      setProtocollo(generaNumeroProtocollo(dataAtto, protocolliEsistenti, nuovoOrgano));
    }
  };

  const apriModificaAtto = (a: AttoPresidente) => {
    const acrParsed = parseProtocollo(a.protocollo).acronimo;
    const org: OrganoEmittenteProtocollo =
      a.organoEmittente || (acrParsed === 'TE' ? 'TE' : 'PR');
    setAttoInModifica(a);
    setOrganoEmittente(org);
    setProtocollo(a.protocollo);
    setCategoria(a.categoria);
    setDataAtto(a.dataAtto);
    setTitolo(a.titolo);
    setControparte(a.controparte);
    setCfPivaControparte(a.cfPivaControparte || '');
    setImportoEur(a.importoEur !== undefined && a.importoEur !== null ? String(a.importoEur) : '');
    setScadenzaOrTermini(a.scadenzaOrTermini || '');
    setDirezioneProgetto(a.direzioneProgetto || 'con_terzi');
    setDettagli(a.dettagli || '');
    setStato(a.stato);
    setRegistraInPrimaNota(false);
    setModaleAperto(true);
  };

  const salvaAtto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titolo.trim() || !controparte.trim()) return;

    const prot =
      protocollo.trim() || generaNumeroProtocollo(dataAtto, protocolliEsistenti, organoEmittente);
    const importoNum = importoEur !== '' ? Number(importoEur) : undefined;
    const payload = {
      protocollo: prot,
      organoEmittente,
      categoria,
      dataAtto,
      titolo: titolo.trim(),
      controparte: controparte.trim(),
      cfPivaControparte: cfPivaControparte.trim() || null,
      importoEur: importoNum !== undefined && !Number.isNaN(importoNum) ? importoNum : null,
      scadenzaOrTermini: scadenzaOrTermini.trim() || null,
      direzioneProgetto: categoria === 'progetto_formativo' ? direzioneProgetto : null,
      dettagli: dettagli.trim(),
      stato,
    };

    try {
      if (attoInModifica) {
        await updateDoc(doc(db, 'atti_presidente', attoInModifica.id), payload);
        notifica('Atto aggiornato.', 'success');
      } else {
        if (
          categoria === 'mandato_pagamento' &&
          registraInPrimaNota &&
          importoNum !== undefined &&
          importoNum > 0
        ) {
          const batch = writeBatch(db);
          const attoRef = doc(collection(db, 'atti_presidente'));
          const movRef = doc(collection(db, 'primanota'));
          batch.set(attoRef, payload);
          batch.set(movRef, {
            protocollo: prot,
            organoEmittente,
            data: dataAtto,
            tipo: 'uscita',
            canale: 'banca',
            importo: importoNum,
            categoriaRunts: 'A.2',
            descrizione: `Mandato ${prot} — ${titolo.trim()} (${controparte.trim()})`,
            socioId: null,
            numeroRicevuta: prot,
            allegati: [],
            attoPresidenteId: attoRef.id,
          });
          await batch.commit();
        } else {
          await addDoc(collection(db, 'atti_presidente'), payload);
        }
        notifica('Atto salvato.', 'success');
      }

      setAttoInModifica(null);
      setModaleAperto(false);
    } catch (err: any) {
      notifica(`Errore salvataggio atto: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const aggiornaStato = async (attoId: string, nuovoStato: AttoPresidente['stato']) => {
    try {
      await updateDoc(doc(db, 'atti_presidente', attoId), { stato: nuovoStato });
    } catch (err: any) {
      notifica(`Errore aggiornamento stato: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const eliminaAtto = async (atto: AttoPresidente) => {
    const movCollegati = movimenti.filter((m) => m.attoPresidenteId === atto.id).length;
    const avvisoMov =
      movCollegati > 0
        ? ` Attenzione: esistono ${movCollegati} movimenti collegati in Prima Nota che resteranno registrati per preservare i saldi Cassa/Banca.`
        : '';
    const ok = await conferma({
      titolo: 'Elimina atto',
      messaggio: `Eliminare l'atto ${atto.protocollo} ("${atto.titolo}")?${avvisoMov}`,
      testoConferma: 'Elimina',
    });
    if (!ok) return;

    try {
      await deleteDoc(doc(db, 'atti_presidente', atto.id));
      if (attoInModifica?.id === atto.id) {
        setAttoInModifica(null);
        setModaleAperto(false);
      }
      notifica('Atto eliminato dal database.', 'success');
    } catch (err: any) {
      notifica(`Errore eliminazione atto: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const stampaAtto = (atto: AttoPresidente) => {
    const labelCat = CATEGORIE_ATTI.find((c) => c.id === atto.categoria)?.label || atto.categoria;
    const labelDir = atto.direzioneProgetto
      ? DIREZIONI_PROGETTO.find((d) => d.id === atto.direzioneProgetto)?.label
      : undefined;

    const corpoHtml = `
      <div class="pdf-box pdf-grid-2">
        <div><strong>Oggetto / Titolo:</strong> ${escapeHtml(atto.titolo)}</div>
        <div><strong>Controparte / Soggetto:</strong> ${escapeHtml(atto.controparte)}</div>
        ${atto.cfPivaControparte ? `<div><strong>C.F. / P.IVA:</strong> ${escapeHtml(atto.cfPivaControparte)}</div>` : ''}
        ${atto.importoEur !== undefined && atto.importoEur !== null ? `<div><strong>Importo:</strong> ${escapeHtml(formatEuro(atto.importoEur))}</div>` : ''}
        ${atto.scadenzaOrTermini ? `<div><strong>Termini / Scadenza:</strong> ${escapeHtml(atto.scadenzaOrTermini)}</div>` : ''}
        ${labelDir ? `<div><strong>Direzione Progetto:</strong> ${escapeHtml(labelDir)}</div>` : ''}
      </div>
      <div class="sec-title">Contenuto / Clausole / Disposizioni</div>
      <div class="pdf-pre">${escapeHtml(atto.dettagli || 'Nessun dettaglio aggiuntivo.')}</div>
      <div class="pdf-sign-row">
        <div class="pdf-sign-col"></div>
        <div class="pdf-sign-col pdf-sign-right">Il Presidente / Legale Rappresentante<br/><br/>___________________________</div>
      </div>
    `;

    stampaDocumentoHtml(labelCat.toUpperCase(), corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      sottotitolo: `Protocollo: <strong>${escapeHtml(atto.protocollo)}</strong> · Data: <strong>${escapeHtml(atto.dataAtto)}</strong> · Stato: <strong>${escapeHtml(atto.stato)}</strong>`,
      notaFeq: 'Per trasmissione formale a Pubblica Amministrazione o soggetti terzi è consigliata la sottoscrizione esterna con Firma Elettronica Qualificata (FEQ PAdES/CAdES .p7m) del Legale Rappresentante.',
    });
  };

  const getLabelCategoria = (cat: CategoriaAttoPresidente) =>
    CATEGORIE_ATTI.find((c) => c.id === cat)?.label || cat;

  return (
    <div className="space-y-6">
      <GuidaModulo
        titolo="Guida Rapida Atti della Presidenza & Tesoreria"
        sintesi="Emissione, protocollo e stampa di lettere d'intenti, incarichi, nomine, mandati di pagamento, convenzioni e progetti formativi."
        punti={[
          {
            titolo: '1. Protocollo PR / TE',
            dettaglio: 'Scegli l’organo emittente (PR Presidente o TE Tesoreria): il numero progressivo annuale viene generato in automatico ed esposto in Albo & Protocollo.',
          },
          {
            titolo: '2. Mandati & Prima Nota',
            dettaglio: 'In creazione di un Mandato di Pagamento puoi registrare contestualmente l’uscita bancaria in Prima Nota (con batch atomico).',
          },
          {
            titolo: '3. Progetti & Convenzioni',
            dettaglio: 'Archivia progetti formativi (da/con/vs terzi) e convenzioni, aggiornando lo stato da Bozza a Emesso, In corso o Chiuso.',
          },
        ]}
        avvisoNormativo="Per l'invio formale verso Pubbliche Amministrazioni o soggetti terzi è consigliata la sottoscrizione esterna con Firma Elettronica Qualificata (FEQ PAdES/CAdES .p7m) del Legale Rappresentante."
      />

      {/* BARRA CONTROLLI E CREAZIONE */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <HeaderCardInfo
          infoTitolo="Gestione Atti della Presidenza"
          infoTesto="Filtra per anno, organo emittente (PR/TE), tipologia atto o ricerca libera su titolo e controparte. Ogni atto può essere stampato in formato istituzionale A4."
        >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm uppercase text-slate-800 flex items-center gap-2">
              <Briefcase className="w-4 h-4" style={{ color: BRAND.colorePrimarioHex }} />
              Atti della Presidenza
            </h3>
            <p className="text-xs text-slate-500">
              Lettere d'intenti/proposte, affidamenti incarichi, atti di nomina, mandati di pagamento, convenzioni e progetti formativi (da/con/vs terzi).
            </p>
          </div>

          <button
            type="button"
            onClick={() => apriNuovoAtto()}
            style={{ backgroundColor: BRAND.colorePrimarioHex }}
            className="inline-flex items-center gap-1.5 px-4 py-2 hover:opacity-95 text-white rounded-lg text-sm font-semibold transition"
          >
            <Plus className="w-4 h-4" /> Nuovo Atto Presidenza
          </button>
        </div>
        </HeaderCardInfo>

        <div className="flex flex-col lg:flex-row gap-2.5 pt-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cerca P.2026_PR_0001, anno, PR/TE, progressivo, titolo, controparte..."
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
              <option value="tutti">PR + TE</option>
              <option value="PR">Solo PR (Presidente)</option>
              <option value="TE">Solo TE (Tesoreria)</option>
            </select>

            <select
              value={filtroCategoria}
              onChange={(e) => setFiltroCategoria(e.target.value as any)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
            >
              <option value="tutte">Tutte le tipologie ({atti.length})</option>
              {CATEGORIE_ATTI.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* ELENCO ATTI */}
      <div className="space-y-3">
        {attiFiltrati.length === 0 ? (
          <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
            Nessun atto della Presidenza trovato con i filtri attuali.
          </div>
        ) : (
          attiFiltrati.map((a) => (
            <div key={a.id} className="bg-white p-4 md:p-5 rounded-xl border border-slate-200 space-y-2.5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                      {a.protocollo}
                    </span>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-900 border border-blue-200">
                      {getLabelCategoria(a.categoria)}
                    </span>
                    {a.direzioneProgetto && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                        {a.direzioneProgetto.replace('_', ' ')}
                      </span>
                    )}
                  </div>
                  <h4 className="font-bold text-base text-slate-900 mt-1.5">{a.titolo}</h4>
                  <div className="text-xs text-slate-600 mt-0.5">
                    Data: <strong className="font-mono">{a.dataAtto}</strong> · Controparte: <strong>{a.controparte}</strong>
                    {a.cfPivaControparte && <span> ({a.cfPivaControparte})</span>}
                    {a.importoEur !== undefined && a.importoEur !== null && (
                      <span> · Importo: <strong className="font-mono">{formatEuro(a.importoEur)}</strong></span>
                    )}
                    {a.scadenzaOrTermini && (
                      <span> · Termini: <strong>{a.scadenzaOrTermini}</strong></span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={a.stato}
                    onChange={(e) => aggiornaStato(a.id, e.target.value as AttoPresidente['stato'])}
                    className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
                  >
                    <option value="bozza">Bozza</option>
                    <option value="emesso">Emesso</option>
                    <option value="in_corso">In corso</option>
                    <option value="chiuso">Chiuso</option>
                  </select>
                  <BottoneStampa
                    onClick={() => stampaAtto(a)}
                    title="Stampa Atto"
                  />
                  <button
                    type="button"
                    onClick={() => apriModificaAtto(a)}
                    className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg"
                    title="Modifica atto"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => eliminaAtto(a)}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                    title="Elimina atto"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {a.dettagli && (
                <p className="text-xs text-slate-700 whitespace-pre-line pt-1 border-t border-slate-100">
                  {a.dettagli}
                </p>
              )}
            </div>
          ))
        )}
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-600">
            Atti visualizzati: <strong>{attiFiltrati.length}</strong>
          </span>
          <BottoneStampa
            onClick={stampaElencoAtti}
            title="Stampa elenco Atti del Presidente in PDF A4 verticale"
          />
        </div>
      </div>

      {/* MODALE NUOVO / MODIFICA ATTO DEL PRESIDENTE */}
      {modaleAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {attoInModifica ? `Modifica Atto ${attoInModifica.protocollo}` : 'Nuovo Atto della Presidenza'}
              </h3>
              <button type="button" onClick={() => { setAttoInModifica(null); setModaleAperto(false); }} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaAtto} className="space-y-4 text-sm">
              <HeaderCardInfo
                infoTitolo="Atti di Presidenza e mandato di pagamento"
                infoTesto="Scegli organo emittente (PR Presidente o TE Tesoreria), categoria e stato dell'atto. Per la categoria 'Mandato di pagamento' con importo > 0 puoi attivare la registrazione automatica in Prima Nota (uscita banca A.2 creata in writeBatch con lo stesso protocollo)."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida atti, protocollo e mandato in Prima Nota
                </div>
              </HeaderCardInfo>

              {/* 01. Tipologia, oggetto, data & stato */}
              <div className="space-y-3 pt-1">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  01. Tipologia, oggetto &amp; stato *
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-600 mb-1">Tipologia Atto *</label>
                    <select
                      value={categoria}
                      onChange={(e) => setCategoria(e.target.value as CategoriaAttoPresidente)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      {CATEGORIE_ATTI.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Stato</label>
                    <select value={stato} onChange={(e) => setStato(e.target.value as any)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="bozza">Bozza</option>
                      <option value="emesso">Emesso</option>
                      <option value="in_corso">In corso</option>
                      <option value="chiuso">Chiuso</option>
                    </select>
                  </div>
                </div>

                {categoria === 'progetto_formativo' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Direzione Progetto Formativo *</label>
                    <select
                      value={direzioneProgetto}
                      onChange={(e) => setDirezioneProgetto(e.target.value as DirezioneProgettoFormativo)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      {DIREZIONI_PROGETTO.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-600 mb-1">Titolo / Oggetto *</label>
                    <input
                      type="text"
                      required
                      value={titolo}
                      onChange={(e) => setTitolo(e.target.value)}
                      placeholder="es. Lettera d'intenti consulenza pedagogica / Convenzione Comune / Mandato n. 4"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Data Atto *</label>
                    <input type="date" required value={dataAtto} onChange={(e) => setDataAtto(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                </div>
              </div>

              {/* 02. Controparte */}
              <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  02. Controparte *
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Professionista / Consulente / Soggetto Terzo *</label>
                    <input
                      type="text"
                      required
                      value={controparte}
                      onChange={(e) => setControparte(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">C.F. / P.IVA Controparte</label>
                    <input
                      type="text"
                      value={cfPivaControparte}
                      onChange={(e) => setCfPivaControparte(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* 03. Importo, termini & Prima Nota */}
              <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  03. Importo, termini &amp; Prima Nota
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Importo (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={importoEur}
                      onChange={(e) => setImportoEur(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Durata / Scadenza / Termini</label>
                    <input
                      type="text"
                      value={scadenzaOrTermini}
                      onChange={(e) => setScadenzaOrTermini(e.target.value)}
                      placeholder="es. 31/12/2026 oppure 30 gg da sottoscrizione"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                {!attoInModifica && categoria === 'mandato_pagamento' && (
                  <label className="flex items-center gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={registraInPrimaNota}
                      onChange={(e) => setRegistraInPrimaNota(e.target.checked)}
                    />
                    <Wallet className="w-4 h-4 shrink-0" />
                    Registra contestualmente l'uscita in Prima Nota (Banca) se l'importo è maggiore di zero
                  </label>
                )}
              </div>

              {/* 04. Testo, protocollo & organo */}
              <div className="border-t border-slate-200 pt-3.5 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  04. Testo, protocollo &amp; organo
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Testo / Clausole / Note</label>
                  <textarea
                    rows={4}
                    value={dettagli}
                    onChange={(e) => setDettagli(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="border-t border-dashed border-slate-200 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Emanato da *</label>
                    <select
                      value={organoEmittente}
                      onChange={(e) => handleCambioOrganoNuovo(e.target.value as OrganoEmittenteProtocollo)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                    >
                      <option value="PR">PR — Presidente</option>
                      <option value="TE">TE — Tesoreria</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Protocollo *</label>
                    <input type="text" required value={protocollo} onChange={(e) => setProtocollo(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => { setAttoInModifica(null); setModaleAperto(false); }} className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700">
                  Annulla
                </button>
                <button type="submit" style={{ backgroundColor: BRAND.colorePrimarioHex }} className="px-5 py-2 text-white rounded-lg font-semibold">
                  {attoInModifica ? 'Salva Modifiche' : 'Salva Atto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}