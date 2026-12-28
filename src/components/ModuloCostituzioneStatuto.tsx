import React, { useState, useMemo } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import {
  ACRONIMI_PROTOCOLLO,
  ETICHETTA_CATEGORIA_STATUTARIO,
  generaNumeroProtocollo,
  matchRicercaProtocollo,
  parseProtocollo,
} from '../utils/protocollo';
import {
  ACCEPT_COSTITUZIONE_STATUTO,
  ESTENSIONI_COSTITUZIONE_STATUTO,
  validaFileGiustificativo,
  salvaGiustificativoFirestore,
  apriScaricaGiustificativo,
  eliminaGiustificativoFirestore,
  formatDimensioneFile,
} from '../utils/allegatiStorage';
import {
  type AcronimoProtocollo,
  type AllegatoDocumento,
  type CategoriaDocumentoStatutario,
  type DocumentoStatutario,
  type VoceAlboProtocollo,
} from '../types';
import { useDialog } from './DialogProvider';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';
import {
  Scale,
  Plus,
  Search,
  Edit2,
  Trash2,
  Upload,
  Paperclip,
  ExternalLink,
  BookMarked,
  ArrowUpRight,
  X,
  FileText,
  Check,
} from 'lucide-react';

interface Props {
  documenti: DocumentoStatutario[];
  vociAlbo: VoceAlboProtocollo[];
  protocolliEsistenti: string[];
  onApriProtocolloInAlbo: (protocollo: string) => void;
}

type ModalitaProtocollo = 'nessuno' | 'esistente' | 'nuovo';

const OPZIONI_CATEGORIA: { id: CategoriaDocumentoStatutario; label: string }[] = [
  { id: 'atto_costitutivo', label: ETICHETTA_CATEGORIA_STATUTARIO.atto_costitutivo },
  { id: 'statuto', label: ETICHETTA_CATEGORIA_STATUTARIO.statuto },
  { id: 'nascita_associazione', label: ETICHETTA_CATEGORIA_STATUTARIO.nascita_associazione },
  { id: 'agenzia_entrate_inviato', label: ETICHETTA_CATEGORIA_STATUTARIO.agenzia_entrate_inviato },
  { id: 'agenzia_entrate_ricevuto', label: ETICHETTA_CATEGORIA_STATUTARIO.agenzia_entrate_ricevuto },
  { id: 'altro_atto_fondativo', label: ETICHETTA_CATEGORIA_STATUTARIO.altro_atto_fondativo },
];

export default function ModuloCostituzioneStatuto({
  documenti,
  vociAlbo,
  protocolliEsistenti,
  onApriProtocolloInAlbo,
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = new Date().toISOString().split('T')[0];

  const [ricerca, setRicerca] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState<'tutte' | CategoriaDocumentoStatutario>('tutte');
  const [filtroProtocollo, setFiltroProtocollo] = useState<'tutti' | 'protocollati' | 'non_protocollati'>('tutti');
  const [documentoSelezionatoId, setDocumentoSelezionatoId] = useState<string | null>(null);

  // Stato modale CRUD
  const [modaleAperto, setModaleAperto] = useState(false);
  const [salvataggioInCorso, setSalvataggioInCorso] = useState(false);
  const [documentoInModifica, setDocumentoInModifica] = useState<DocumentoStatutario | null>(null);

  const [titolo, setTitolo] = useState('');
  const [categoria, setCategoria] = useState<CategoriaDocumentoStatutario>('statuto');
  const [dataDocumento, setDataDocumento] = useState(oggi);
  const [enteRiferimento, setEnteRiferimento] = useState('');
  const [numeroRiferimento, setNumeroRiferimento] = useState('');
  const [note, setNote] = useState('');

  // Stato collegamento protocollo
  const [modalitaProtocollo, setModalitaProtocollo] = useState<ModalitaProtocollo>('nessuno');
  const [acronimoProtocollo, setAcronimoProtocollo] = useState<AcronimoProtocollo>('AS');
  const [protocollo, setProtocollo] = useState('');
  const [ricercaAlboSelect, setRicercaAlboSelect] = useState('');

  // Stato file allegati
  const [allegatiEsistenti, setAllegatiEsistenti] = useState<AllegatoDocumento[]>([]);
  const [allegatiDaRimuovere, setAllegatiDaRimuovere] = useState<AllegatoDocumento[]>([]);
  const [fileSelezionati, setFileSelezionati] = useState<File[]>([]);

  const mappaVociAlbo = useMemo(() => {
    const map = new Map<string, VoceAlboProtocollo>();
    for (const v of vociAlbo) {
      if (!v.protocollo) continue;
      const key = v.protocollo.trim().toUpperCase();
      if (!map.has(key)) map.set(key, v);
    }
    return map;
  }, [vociAlbo]);

  const documentiFiltrati = useMemo(() => {
    return [...documenti]
      .filter((d) => {
        if (filtroCategoria !== 'tutte' && d.categoria !== filtroCategoria) return false;
        const hasProt = Boolean(d.protocollo && d.protocollo.trim());
        if (filtroProtocollo === 'protocollati' && !hasProt) return false;
        if (filtroProtocollo === 'non_protocollati' && hasProt) return false;

        return matchRicercaProtocollo({
          protocollo: d.protocollo,
          data: d.dataDocumento,
          acronimoFallback: d.acronimoProtocollo || null,
          query: ricerca,
          altriCampi: [
            d.titolo,
            ETICHETTA_CATEGORIA_STATUTARIO[d.categoria],
            d.enteRiferimento,
            d.numeroRiferimento,
            d.note,
            ...(d.allegati || []).map((a) => a.nomeFile),
          ],
        });
      })
      .sort((a, b) => b.dataDocumento.localeCompare(a.dataDocumento));
  }, [documenti, filtroCategoria, filtroProtocollo, ricerca]);

  const documentoSelezionato = useMemo(() => {
    if (documentiFiltrati.length === 0) return null;
    if (documentoSelezionatoId) {
      const trovato = documentiFiltrati.find((d) => d.id === documentoSelezionatoId);
      if (trovato) return trovato;
    }
    return documentiFiltrati[0];
  }, [documentiFiltrati, documentoSelezionatoId]);

  const opzioniAlboFiltrate = useMemo(() => {
    const q = ricercaAlboSelect.trim().toLowerCase();
    if (!q) return vociAlbo;
    return vociAlbo.filter(
      (v) =>
        v.protocollo.toLowerCase().includes(q) ||
        v.oggetto.toLowerCase().includes(q) ||
        v.area.toLowerCase().includes(q) ||
        v.tipologia.toLowerCase().includes(q)
    );
  }, [vociAlbo, ricercaAlboSelect]);

  const conteggioAllegatiTotali = useMemo(
    () => documenti.reduce((sum, d) => sum + (d.allegati?.length || 0), 0),
    [documenti]
  );

  const conteggioProtocollati = useMemo(
    () => documenti.filter((d) => Boolean(d.protocollo && d.protocollo.trim())).length,
    [documenti]
  );

  const apriNuovoDocumento = () => {
    setDocumentoInModifica(null);
    setTitolo('');
    setCategoria('statuto');
    setDataDocumento(oggi);
    setEnteRiferimento('');
    setNumeroRiferimento('');
    setNote('');
    setModalitaProtocollo('nessuno');
    setAcronimoProtocollo('AS');
    setProtocollo('');
    setRicercaAlboSelect('');
    setAllegatiEsistenti([]);
    setAllegatiDaRimuovere([]);
    setFileSelezionati([]);
    setModaleAperto(true);
  };

  const apriModificaDocumento = (d: DocumentoStatutario) => {
    const protTrim = (d.protocollo || '').trim();
    const acrParsed = parseProtocollo(protTrim).acronimo;
    const isEsistenteAlbo =
      Boolean(protTrim) &&
      vociAlbo.some(
        (v) =>
          v.protocollo.trim().toUpperCase() === protTrim.toUpperCase() &&
          v.sourceCollection !== 'documenti_statutari'
      );

    setDocumentoInModifica(d);
    setTitolo(d.titolo);
    setCategoria(d.categoria);
    setDataDocumento(d.dataDocumento);
    setEnteRiferimento(d.enteRiferimento || '');
    setNumeroRiferimento(d.numeroRiferimento || '');
    setNote(d.note || '');
    setModalitaProtocollo(!protTrim ? 'nessuno' : isEsistenteAlbo ? 'esistente' : 'nuovo');
    setAcronimoProtocollo(d.acronimoProtocollo || acrParsed || 'AS');
    setProtocollo(protTrim);
    setRicercaAlboSelect('');
    setAllegatiEsistenti(d.allegati || []);
    setAllegatiDaRimuovere([]);
    setFileSelezionati([]);
    setModaleAperto(true);
  };

  const handleCambiaModalitaProtocollo = (nuovaMod: ModalitaProtocollo) => {
    setModalitaProtocollo(nuovaMod);
    if (nuovaMod === 'nessuno') {
      setProtocollo('');
    } else if (nuovaMod === 'nuovo') {
      if (!protocollo || vociAlbo.some((v) => v.protocollo.trim().toUpperCase() === protocollo.trim().toUpperCase() && v.sourceId !== documentoInModifica?.id)) {
        setProtocollo(generaNumeroProtocollo(dataDocumento, protocolliEsistenti, acronimoProtocollo));
      }
    } else if (nuovaMod === 'esistente') {
      if (!protocollo && vociAlbo.length > 0) {
        setProtocollo(vociAlbo[0].protocollo);
      }
    }
  };

  const handleCambioAcronimoProtocollo = (nuovoAcr: AcronimoProtocollo) => {
    setAcronimoProtocollo(nuovoAcr);
    if (modalitaProtocollo === 'nuovo' && (!documentoInModifica || !documentoInModifica.protocollo)) {
      setProtocollo(generaNumeroProtocollo(dataDocumento, protocolliEsistenti, nuovoAcr));
    }
  };

  const handleCambioDataDocumento = (nuovaData: string) => {
    setDataDocumento(nuovaData);
    if (modalitaProtocollo === 'nuovo' && (!documentoInModifica || !documentoInModifica.protocollo)) {
      setProtocollo(generaNumeroProtocollo(nuovaData, protocolliEsistenti, acronimoProtocollo));
    }
  };

  const handleSelezioneFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const validi: File[] = [];
    const errori: string[] = [];

    for (const f of files) {
      const check = validaFileGiustificativo(f, ESTENSIONI_COSTITUZIONE_STATUTO);
      if (check.valido) {
        validi.push(f);
      } else if (check.errore) {
        errori.push(check.errore);
      }
    }

    if (errori.length > 0) {
      notifica(errori.join(' '), 'error');
    }
    if (validi.length > 0) {
      setFileSelezionati((prev) => [...prev, ...validi]);
    }
  };

  const rimuoviFileDaCaricare = (idx: number) => {
    setFileSelezionati((prev) => prev.filter((_, i) => i !== idx));
  };

  const marcaAllegatoEsistenteDaRimuovere = (allegato: AllegatoDocumento) => {
    setAllegatiEsistenti((prev) => prev.filter((a) => a.id !== allegato.id));
    setAllegatiDaRimuovere((prev) => [...prev, allegato]);
  };

  const salvaDocumento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titolo.trim()) {
      notifica('Inserisci un titolo descrittivo per il documento.', 'error');
      return;
    }

    const allegatiRimasti = [...allegatiEsistenti];
    if (allegatiRimasti.length === 0 && fileSelezionati.length === 0) {
      notifica('Allega almeno un file conforme (.doc, .docx, .xls, .xlsx, .vcf, .txt, .pdf, .jpg, .jpeg, .png).', 'error');
      return;
    }

    const protFinale = modalitaProtocollo === 'nessuno' ? '' : protocollo.trim();
    if (modalitaProtocollo !== 'nessuno' && !protFinale) {
      notifica('Seleziona o genera un numero di protocollo valido oppure imposta "Non protocollato".', 'error');
      return;
    }

    setSalvataggioInCorso(true);
    try {
      const nuoviAllegati: AllegatoDocumento[] = [];
      for (const f of fileSelezionati) {
        const salvato = await salvaGiustificativoFirestore(
          f,
          'documenti_statutari',
          ESTENSIONI_COSTITUZIONE_STATUTO
        );
        nuoviAllegati.push(salvato);
      }

      for (const rem of allegatiDaRimuovere) {
        await eliminaGiustificativoFirestore(rem.allegatoDocId);
      }

      const acrFinale = protFinale
        ? parseProtocollo(protFinale).acronimo || acronimoProtocollo
        : null;

      const adesso = new Date().toISOString();
      const payload = {
        titolo: titolo.trim(),
        categoria,
        dataDocumento,
        enteRiferimento: enteRiferimento.trim() || null,
        numeroRiferimento: numeroRiferimento.trim() || null,
        protocollo: protFinale || null,
        acronimoProtocollo: acrFinale,
        note: note.trim() || null,
        allegati: [...allegatiRimasti, ...nuoviAllegati],
        aggiornatoIl: adesso,
      };

      if (documentoInModifica) {
        await updateDoc(doc(db, 'documenti_statutari', documentoInModifica.id), payload);
        setDocumentoSelezionatoId(documentoInModifica.id);
        notifica('Documento statutario aggiornato.', 'success');
      } else {
        const ref = await addDoc(collection(db, 'documenti_statutari'), {
          ...payload,
          creatoIl: adesso,
        });
        setDocumentoSelezionatoId(ref.id);
        notifica('Documento salvato in Costituzione & Statuto.', 'success');
      }

      setModaleAperto(false);
      setDocumentoInModifica(null);
      setFileSelezionati([]);
      setAllegatiDaRimuovere([]);
    } catch (err: any) {
      notifica(`Errore salvataggio documento: ${err?.message || 'operazione non riuscita'}`, 'error');
    } finally {
      setSalvataggioInCorso(false);
    }
  };

  const eliminaDocumento = async (d: DocumentoStatutario) => {
    const ok = await conferma({
      titolo: 'Elimina documento statutario',
      messaggio: `Eliminare definitivamente "${d.titolo}" e i relativi ${d.allegati?.length || 0} file allegati?`,
      testoConferma: 'Elimina definitivamente',
    });
    if (!ok) return;

    try {
      for (const all of d.allegati || []) {
        await eliminaGiustificativoFirestore(all.allegatoDocId);
      }
      await deleteDoc(doc(db, 'documenti_statutari', d.id));
      if (documentoInModifica?.id === d.id) {
        setModaleAperto(false);
        setDocumentoInModifica(null);
      }
      notifica('Documento e allegati rimossi.', 'success');
    } catch (err: any) {
      notifica(`Errore eliminazione documento: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const apriFileAllegato = async (allegato: AllegatoDocumento) => {
    try {
      await apriScaricaGiustificativo(allegato);
    } catch (err: any) {
      notifica(`Impossibile aprire "${allegato.nomeFile}": ${err?.message || 'errore lettura'}`, 'error');
    }
  };

  const renderLinkProtocollo = (docItem: DocumentoStatutario, compatto = false) => {
    const protTrim = (docItem.protocollo || '').trim();
    if (!protTrim) {
      return (
        <span className="text-xs text-slate-400">Non protocollato</span>
      );
    }
    const voceAlbo = mappaVociAlbo.get(protTrim.toUpperCase());
    return (
      <div className="flex flex-col items-start gap-0.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onApriProtocolloInAlbo(protTrim);
          }}
          className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#012169] hover:underline whitespace-nowrap"
          title={
            voceAlbo
              ? `Apri in Albo & Protocollo (${voceAlbo.area} · ${voceAlbo.oggetto})`
              : `Apri protocollo ${protTrim} in Albo & Protocollo`
          }
        >
          <BookMarked className="w-3.5 h-3.5 shrink-0" />
          <span>{protTrim}</span>
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        </button>
        {!compatto && voceAlbo && (
          <span className="text-[11px] text-slate-500">
            Albo: {voceAlbo.area} · {voceAlbo.data}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <GuidaModulo
        titolo="Guida Rapida Costituzione, Statuto & Atti Fondativi"
        sintesi="Archivio digitale permanente degli atti costitutivi, statuti registrati e comunicazioni Agenzia Entrate / RUNTS."
        punti={[
          {
            titolo: '1. Tipologie & Allegati',
            dettaglio: 'Archivia Atto Costitutivo, Statuto vigente, atti di modifica e ricevute Agenzia Entrate (inviate/ricevute) con PDF, Office o immagini.',
          },
          {
            titolo: '2. Collegamento al Protocollo',
            dettaglio: 'Puoi lasciare un documento non protocollato, collegarlo a una voce già esistente in Albo & Protocollo oppure generare un nuovo numero progressivo.',
          },
          {
            titolo: '3. Vista Master-Detail',
            dettaglio: 'Seleziona una riga a sinistra per consultare estremi, note, collegamento diretto all’Albo e scaricare ogni singolo allegato archiviato.',
          },
        ]}
        avvisoNormativo="I file non immagine (PDF, DOC, XLS, TXT, VCF) rispettano il limite Firestore di 700 KB ciascuno; JPG/JPEG/PNG vengono compressi automaticamente. Per il deposito RUNTS conserva sempre copia firmata digitalmente (FEQ) esterna."
      />

      {/* Intestazione & Controlli */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <HeaderCardInfo
          infoTitolo="Archivio & Filtri Documenti Statutari"
          infoTesto="Usa ricerca testuale e filtri per tipologia o stato protocollo per individuare atti costitutivi, statuti e comunicazioni AdE. Clicca 'Carica Documento' per aggiungere nuovi file."
        >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm uppercase text-slate-800 flex items-center gap-2">
              <Scale className="w-4 h-4" style={{ color: BRAND.colorePrimarioHex }} />
              Costituzione &amp; Statuto
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Atto Costitutivo, Statuto, atti fondativi ed entrate/uscite Agenzia Entrate · {documenti.length} atti ({conteggioAllegatiTotali} file, {conteggioProtocollati} protocollati).
            </p>
          </div>

          <button
            type="button"
            onClick={apriNuovoDocumento}
            style={{ backgroundColor: BRAND.colorePrimarioHex }}
            className="inline-flex items-center gap-1.5 px-4 py-2 hover:opacity-95 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" /> Carica Documento
          </button>
        </div>
        </HeaderCardInfo>

        <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
          Formati accettati su Firestore: <span className="font-mono font-semibold text-slate-800">.doc, .docx, .xls, .xlsx, .vcf, .txt, .pdf, .jpg, .jpeg, .png</span> (PDF/Office/TXT/VCF max 700 KB · JPG/JPEG/PNG compressi automaticamente).
        </div>

        <div className="flex flex-col lg:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cerca titolo, ente (AdE, Notaio, RUNTS), protocollo P.2026_..., nome file..."
              value={ricerca}
              onChange={(e) => setRicerca(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={filtroCategoria}
              onChange={(e) => setFiltroCategoria(e.target.value as 'tutte' | CategoriaDocumentoStatutario)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              title="Filtra per categoria atto"
            >
              <option value="tutte">Tutte le tipologie</option>
              {OPZIONI_CATEGORIA.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>

            <select
              value={filtroProtocollo}
              onChange={(e) =>
                setFiltroProtocollo(e.target.value as 'tutti' | 'protocollati' | 'non_protocollati')
              }
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              title="Filtra per stato protocollo"
            >
              <option value="tutti">Tutti (protocollati e non)</option>
              <option value="protocollati">Solo collegati a Protocollo</option>
              <option value="non_protocollati">Solo non protocollati</option>
            </select>
          </div>
        </div>
      </div>

      {/* Griglia Master-Detail: Elenco documenti selezionabili + Scheda documento attivo */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                  <th className="py-2.5 px-4 font-bold">Data</th>
                  <th className="py-2.5 px-4 font-bold">Documento &amp; Allegati</th>
                  <th className="py-2.5 px-4 font-bold">Protocollo Albo</th>
                  <th className="py-2.5 px-4 font-bold text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {documentiFiltrati.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 px-4 text-center text-slate-400">
                      <p className="text-sm">Nessun documento presente in Costituzione &amp; Statuto.</p>
                      <button
                        type="button"
                        onClick={apriNuovoDocumento}
                        style={{ backgroundColor: BRAND.colorePrimarioHex }}
                        className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 text-white rounded-lg text-xs font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5" /> Carica primo documento
                      </button>
                    </td>
                  </tr>
                ) : (
                  documentiFiltrati.map((d) => {
                    const selezionato = d.id === documentoSelezionato?.id;
                    return (
                      <tr
                        key={d.id}
                        onClick={() => setDocumentoSelezionatoId(d.id)}
                        className={`cursor-pointer transition-colors ${
                          selezionato ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums align-top">
                          {d.dataDocumento}
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="flex items-center gap-1.5 text-xs text-slate-500">
                            {selezionato && <Check className="w-3.5 h-3.5 text-[#012169] shrink-0" />}
                            <span>{ETICHETTA_CATEGORIA_STATUTARIO[d.categoria]}</span>
                            {d.enteRiferimento && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{d.enteRiferimento}</span>
                              </>
                            )}
                          </div>
                          <div className="font-semibold text-slate-900 mt-0.5">{d.titolo}</div>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {d.allegati?.length || 0} {(d.allegati?.length || 0) === 1 ? 'file allegato' : 'file allegati'}
                            {d.numeroRiferimento ? ` · Rif: ${d.numeroRiferimento}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          {renderLinkProtocollo(d, true)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap align-top">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              apriModificaDocumento(d);
                            }}
                            className="p-1.5 text-blue-700 hover:bg-blue-50 rounded mr-1"
                            title="Modifica documento e allegati"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              eliminaDocumento(d);
                            }}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                            title="Elimina documento"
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

        {/* Scheda Documento Selezionato */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <HeaderCardInfo
            infoTitolo="Scheda Dettaglio Atto"
            infoTesto="Mostra estremi di registrazione, ente di riferimento, collegamento diretto al registro Albo & Protocollo e download dei file allegati."
          >
            <div className="text-xs font-bold uppercase text-slate-500">Dettaglio Documento Selezionato</div>
          </HeaderCardInfo>
          {!documentoSelezionato ? (
            <div className="py-10 text-center text-slate-400 text-sm">
              Seleziona un documento dalla tabella per visualizzare dettagli, protocollo e file archiviati.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">
                    {ETICHETTA_CATEGORIA_STATUTARIO[documentoSelezionato.categoria]} ·{' '}
                    <span className="font-mono tabular-nums">{documentoSelezionato.dataDocumento}</span>
                  </div>
                  <h4 className="font-bold text-base text-slate-900 mt-0.5 break-words">
                    {documentoSelezionato.titolo}
                  </h4>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => apriModificaDocumento(documentoSelezionato)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold whitespace-nowrap"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Modifica
                  </button>
                  <button
                    type="button"
                    onClick={() => eliminaDocumento(documentoSelezionato)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-200 hover:bg-red-50 text-red-700 rounded-lg text-xs font-semibold whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Elimina
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-slate-500 font-semibold">Ente / Soggetto Riferimento</div>
                  <div className="text-slate-900 mt-0.5">
                    {documentoSelezionato.enteRiferimento || 'Non specificato'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-semibold">Estremi / Repertorio / Pratica</div>
                  <div className="text-slate-900 mt-0.5 font-mono">
                    {documentoSelezionato.numeroRiferimento || 'Non specificato'}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <div className="text-xs text-slate-500 font-semibold mb-1">
                  Collegamento Albo &amp; Protocollo
                </div>
                {renderLinkProtocollo(documentoSelezionato, false)}
              </div>

              {documentoSelezionato.note && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs text-slate-500 font-semibold mb-1">Note</div>
                  <p className="text-xs text-slate-700 whitespace-pre-line">{documentoSelezionato.note}</p>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="text-xs text-slate-500 font-semibold">
                  File Allegati ({documentoSelezionato.allegati?.length || 0})
                </div>
                {!documentoSelezionato.allegati?.length ? (
                  <p className="text-xs text-slate-400">Nessun file associato.</p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {documentoSelezionato.allegati.map((all) => (
                      <div
                        key={all.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-800 truncate">{all.nomeFile}</div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              .{all.estensione.toUpperCase()} · {formatDimensioneFile(all.dimensioneByte)}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => apriFileAllegato(all)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-md font-semibold whitespace-nowrap shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Apri / Scarica
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* MODALE CREAZIONE / MODIFICA DOCUMENTO */}
      {modaleAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {documentoInModifica ? 'Modifica Documento Statutario' : 'Carica Nuovo Documento Statutario'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModaleAperto(false);
                  setDocumentoInModifica(null);
                }}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaDocumento} className="space-y-5 text-sm">
              <HeaderCardInfo
                infoTitolo="Archiviazione documenti statutari e protocollo"
                infoTesto="Archivia Atto Costitutivo, Statuto, modifiche e comunicazioni Agenzia Entrate. Puoi collegare un protocollo esistente, generarne uno nuovo oppure lasciare 'Non protocollato'. Allegati ammessi: pdf, jpg, jpeg, png, doc/docx, xls/xlsx, txt, vcf (<= 700 KB Base64 o fino 10 MB su Storage)."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida tipologia atto, protocollo e allegati
                </div>
              </HeaderCardInfo>

              {/* 01. Tipologia, data & titolo */}
              <div className="space-y-3 pt-1">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  01. Tipologia, data &amp; titolo *
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Tipologia Atto *</label>
                    <select
                      value={categoria}
                      onChange={(e) => setCategoria(e.target.value as CategoriaDocumentoStatutario)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      {OPZIONI_CATEGORIA.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Data Documento *</label>
                    <input
                      type="date"
                      required
                      value={dataDocumento}
                      onChange={(e) => handleCambioDataDocumento(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Titolo / Oggetto *</label>
                  <input
                    type="text"
                    required
                    value={titolo}
                    onChange={(e) => setTitolo(e.target.value)}
                    placeholder="es. Atto Costitutivo APS / Statuto registrato Agenzia Entrate / Mod. EAS"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* 02. Estremi registrazione / notaio */}
              <div className="border-t border-slate-200 pt-4 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  02. Estremi registrazione / notaio
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Ente / Ufficio / Notaio
                    </label>
                    <input
                      type="text"
                      value={enteRiferimento}
                      onChange={(e) => setEnteRiferimento(e.target.value)}
                      placeholder="es. Agenzia Entrate DP II / Notaio Rossi"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Estremi Registrazione / Repertorio / Pratica
                    </label>
                    <input
                      type="text"
                      value={numeroRiferimento}
                      onChange={(e) => setNumeroRiferimento(e.target.value)}
                      placeholder="es. Serie 3 n. 1420 / Rep. 8451"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* 03. Collegamento Protocollo */}
              <div className="border-t border-slate-200 pt-4 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  03. Collegamento Protocollo (Albo &amp; Protocollo)
                </div>
                <div className="border border-slate-200 rounded-lg p-3.5 space-y-3 bg-slate-50/70">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCambiaModalitaProtocollo('nessuno')}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition ${
                        modalitaProtocollo === 'nessuno'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Non protocollato
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCambiaModalitaProtocollo('esistente')}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition ${
                        modalitaProtocollo === 'esistente'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Collega a protocollo Albo esistente
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCambiaModalitaProtocollo('nuovo')}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition ${
                        modalitaProtocollo === 'nuovo'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Genera nuovo protocollo RUNTS
                    </button>
                  </div>

                  {modalitaProtocollo === 'esistente' && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={ricercaAlboSelect}
                        onChange={(e) => setRicercaAlboSelect(e.target.value)}
                        placeholder="Filtra voci Albo per protocollo, area o oggetto..."
                        className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                      />
                      <select
                        value={protocollo}
                        onChange={(e) => setProtocollo(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white font-mono"
                      >
                        <option value="">-- Seleziona protocollo dall'Albo --</option>
                        {opzioniAlboFiltrate.map((v) => (
                          <option key={v.id} value={v.protocollo}>
                            {v.protocollo} · {v.data} · {v.area} · {v.oggetto.slice(0, 60)}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={protocollo}
                        onChange={(e) => setProtocollo(e.target.value)}
                        placeholder="Oppure inserisci codice protocollo manualmente (es. P.2026_AS_0001)"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white font-mono"
                      />
                    </div>
                  )}

                  {modalitaProtocollo === 'nuovo' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Organo Emittente (Acronimo)
                        </label>
                        <select
                          value={acronimoProtocollo}
                          onChange={(e) => handleCambioAcronimoProtocollo(e.target.value as AcronimoProtocollo)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white font-semibold"
                        >
                          {ACRONIMI_PROTOCOLLO.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Numero Protocollo Assegnato
                        </label>
                        <input
                          type="text"
                          value={protocollo}
                          onChange={(e) => setProtocollo(e.target.value)}
                          placeholder="P.2026_AS_0001"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 04. File allegati & note */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  04. File allegati &amp; note *
                </div>
                <div className="border border-slate-200 rounded-lg p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                        <Paperclip className="w-3.5 h-3.5" /> File Allegati al Documento *
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Ammessi: .doc, .docx, .xls, .xlsx, .vcf, .txt, .pdf, .jpg, .jpeg, .png
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" /> Seleziona File
                      <input
                        type="file"
                        multiple
                        accept={ACCEPT_COSTITUZIONE_STATUTO}
                        onChange={handleSelezioneFile}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {allegatiEsistenti.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-500 uppercase">
                        Già archiviati in Firestore
                      </div>
                      {allegatiEsistenti.map((all) => (
                        <div
                          key={all.id}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => apriFileAllegato(all)}
                            className="text-left text-slate-800 hover:underline truncate font-medium"
                          >
                            {all.nomeFile} ({formatDimensioneFile(all.dimensioneByte)})
                          </button>
                          <button
                            type="button"
                            onClick={() => marcaAllegatoEsistenteDaRimuovere(all)}
                            className="text-red-600 hover:text-red-800 p-1 shrink-0"
                            title="Rimuovi allegato"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {fileSelezionati.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-emerald-700 uppercase">
                        Pronti al caricamento
                      </div>
                      {fileSelezionati.map((f, idx) => (
                        <div
                          key={`${f.name}-${idx}`}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs"
                        >
                          <span className="truncate text-emerald-950 font-medium">
                            {f.name} ({formatDimensioneFile(f.size)})
                          </span>
                          <button
                            type="button"
                            onClick={() => rimuoviFileDaCaricare(idx)}
                            className="text-red-600 hover:text-red-800 p-1 shrink-0"
                            title="Rimuovi dalla coda"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Note</label>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Note su deposito RUNTS, PEC, scadenze o modifiche statutarie..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={salvataggioInCorso}
                  onClick={() => {
                    setModaleAperto(false);
                    setDocumentoInModifica(null);
                  }}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 disabled:opacity-50"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={salvataggioInCorso}
                  style={{ backgroundColor: BRAND.colorePrimarioHex }}
                  className="px-5 py-2 text-white rounded-lg font-semibold disabled:opacity-50"
                >
                  {salvataggioInCorso
                    ? 'Caricamento su Firestore...'
                    : documentoInModifica
                      ? 'Salva Modifiche'
                      : 'Salva Documento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
