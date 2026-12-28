import { useState, useMemo, useEffect } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import {
  ACCEPT_ATTRIBUTO_INPUT,
  validaFileGiustificativo,
  salvaGiustificativoFirestore,
  apriScaricaGiustificativo,
  eliminaGiustificativoFirestore,
  formatDimensioneFile,
} from '../utils/allegatiStorage';
import {
  generaNumeroProtocollo,
  matchRicercaProtocollo,
  parseProtocollo,
} from '../utils/protocollo';
import {
  ETICHETTE_TIPOLOGIA_RISERVA,
  calcolaSaldiLiquidita,
  getCanaleDestinazioneGiroconto,
  getGuidaFiscaleVoceRunts,
} from '../utils/contabilita';
import { ETICHETTE_CATEGORIA_RAPPORTO } from '../utils/rapporti';
import { ETICHETTE_MEZZO_TRACCIABILE } from '../utils/ricevute';
import {
  type AnagraficaEnte,
  type EventoAssocia,
  type MezzoTracciabileErogazione,
  type MovimentoPrimaNota,
  type RapportoIstituzionale,
  type RicevutaFiscale,
  type RichiestaRimborsoSpese,
  type RiservaAccantonamento,
  type TipologiaRiserva,
  type Tirocinio,
  type Socio,
  type CanaleContabile,
  type TipoMovimento,
  type AllegatoDocumento,
  type OrganoEmittenteProtocollo,
  VOCI_RUNTS_ENTRATE,
  VOCI_RUNTS_USCITE,
} from '../types';
import { annoLocale, oggiLocaleIso } from '../utils/date';
import { useDialog } from './DialogProvider';
import {
  PlusCircle, ArrowUpRight, ArrowDownLeft, ArrowLeftRight, Landmark,
  Banknote, Download, Trash2, Filter, Paperclip, Upload, X, ExternalLink, Edit2, Search,
  HelpCircle, Lightbulb, Vault, AlertTriangle, Unlock, CheckCircle2, Info,
  ChevronDown, ChevronUp, Link2
} from 'lucide-react';
import { BarraDistribuzione, PALETTE_RIPOSANTE } from './ui/GraficiAssociativi';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';
import { BottoneStampa } from './ui/BottoneStampa';
import { escapeHtml, stampaDocumentoHtml } from '../utils/stampa';

interface Props {
  movimenti: MovimentoPrimaNota[];
  accantonamenti?: RiservaAccantonamento[];
  rapporti?: RapportoIstituzionale[];
  tirocini?: Tirocinio[];
  eventi?: EventoAssocia[];
  ricevuteFiscali?: RicevutaFiscale[];
  rimborsi?: RichiestaRimborsoSpese[];
  soci: Socio[];
  protocolliEsistenti: string[];
  anagraficaEnte?: AnagraficaEnte | null;
}

export default function ModuloPrimaNota({
  movimenti,
  accantonamenti = [],
  rapporti = [],
  tirocini = [],
  eventi = [],
  ricevuteFiscali = [],
  rimborsi = [],
  soci,
  protocolliEsistenti,
  anagraficaEnte,
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = oggiLocaleIso();
  const annoCorrente = annoLocale();
  const eserciziChiusi = useMemo(
    () => (Array.isArray(anagraficaEnte?.eserciziChiusi) ? anagraficaEnte.eserciziChiusi : []),
    [anagraficaEnte?.eserciziChiusi]
  );

  const [vistaAttiva, setVistaAttiva] = useState<'movimenti' | 'riserve'>('movimenti');

  const [annoFiltro, setAnnoFiltro] = useState<string>(annoCorrente);
  const [canaleFiltro, setCanaleFiltro] = useState<'tutti' | CanaleContabile>('tutti');
  const [tipoFiltro, setTipoFiltro] = useState<'tutti' | TipoMovimento>('tutti');
  const [acronimoFiltro, setAcronimoFiltro] = useState<'tutti' | OrganoEmittenteProtocollo>('tutti');
  const [tagFiltro, setTagFiltro] = useState<string>('tutti');
  const [ricerca, setRicerca] = useState('');

  // Form movimento (entrata / uscita / giroconto)
  const [movimentoInModifica, setMovimentoInModifica] = useState<MovimentoPrimaNota | null>(null);
  const [organoEmittente, setOrganoEmittente] = useState<OrganoEmittenteProtocollo>('TE');
  const [protocollo, setProtocollo] = useState('');
  const [data, setData] = useState(oggi);
  const [tipo, setTipo] = useState<TipoMovimento>('entrata');
  const [canale, setCanale] = useState<CanaleContabile>('banca');
  const [canaleDestinazione, setCanaleDestinazione] = useState<CanaleContabile>('cassa');
  const [importo, setImporto] = useState('');
  const [descrizione, setDescrizione] = useState('');
  const [categoriaRunts, setCategoriaRunts] = useState<string>(VOCI_RUNTS_ENTRATE[0].codice);
  const [socioId, setSocioId] = useState<string>('');
  const [accantonamentoId, setAccantonamentoId] = useState<string>('');
  const [rapportoId, setRapportoId] = useState<string>('');
  const [tirocinioId, setTirocinioId] = useState<string>('');
  const [tagProgetto, setTagProgetto] = useState<string>('');
  const [eventoId, setEventoId] = useState<string>('');
  const [numeroRicevuta, setNumeroRicevuta] = useState<string>('');
  const [donatoreNome, setDonatoreNome] = useState<string>('');
  const [donatoreCfPiva, setDonatoreCfPiva] = useState<string>('');
  const [donatoreIndirizzo, setDonatoreIndirizzo] = useState<string>('');
  const [mezzoTracciabile, setMezzoTracciabile] = useState<MezzoTracciabileErogazione | ''>('');
  const [riferimentoTransazione, setRiferimentoTransazione] = useState<string>('');
  const [allegatiEsistenti, setAllegatiEsistenti] = useState<AllegatoDocumento[]>([]);
  const [allegatiDaRimuovere, setAllegatiDaRimuovere] = useState<AllegatoDocumento[]>([]);
  const [fileSelezionati, setFileSelezionati] = useState<File[]>([]);
  const [salvataggioInCorso, setSalvataggioInCorso] = useState(false);
  const [mostraPopupRunts, setMostraPopupRunts] = useState(false);
  const [mostraCollegamenti, setMostraCollegamenti] = useState(false);

  // Form riserve di liquidità & accantonamenti vincolati
  const [riservaInModifica, setRiservaInModifica] = useState<RiservaAccantonamento | null>(null);
  const [risOrgano, setRisOrgano] = useState<OrganoEmittenteProtocollo>('TE');
  const [risProtocollo, setRisProtocollo] = useState('');
  const [risTitolo, setRisTitolo] = useState('');
  const [risTipologia, setRisTipologia] = useState<TipologiaRiserva>('5_per_mille');
  const [risCanale, setRisCanale] = useState<CanaleContabile | 'entrambi'>('banca');
  const [risImporto, setRisImporto] = useState('');
  const [risDataCostituzione, setRisDataCostituzione] = useState(oggi);
  const [risDataScadenza, setRisDataScadenza] = useState('');
  const [risRiferimentoAtto, setRisRiferimentoAtto] = useState('');
  const [risMovimentoOrigineId, setRisMovimentoOrigineId] = useState('');
  const [risNote, setRisNote] = useState('');
  const [salvaRiservaInCorso, setSalvaRiservaInCorso] = useState(false);
  const [ricercaRiserve, setRicercaRiserve] = useState('');
  const [filtroStatoRiserve, setFiltroStatoRiserve] = useState<'tutte' | 'attiva' | 'esaurita' | 'svincolata'>('tutte');

  const movimentiEntrataA5 = useMemo(
    () =>
      movimenti
        .filter((m) => m.tipo === 'entrata' && m.categoriaRunts === 'A.5')
        .sort((a, b) => b.data.localeCompare(a.data)),
    [movimenti]
  );

  // Modale svincolo manuale parziale/totale
  const [riservaSvincoloAperta, setRiservaSvincoloAperta] = useState<{
    id: string;
    titolo: string;
    residuo: number;
    svincolatoAttuale: number;
  } | null>(null);
  const [importoSvincoloInput, setImportoSvincoloInput] = useState('');

  const isRimborsoSocio = tipo === 'uscita' && categoriaRunts === 'A.5' && Boolean(socioId);
  const allegatiTotaliCount = allegatiEsistenti.length + fileSelezionati.length;
  const mancaAllegatoObbligatorio = isRimborsoSocio && allegatiTotaliCount === 0;
  const mostraBoxTracciabilita = tipo !== 'giroconto' && canale === 'banca';
  const mostraBoxDonatore = tipo === 'entrata' && (categoriaRunts === 'A.4' || canale === 'banca');
  const collegamentiAttiviCount =
    (socioId ? 1 : 0) +
    (tipo === 'uscita' && accantonamentoId ? 1 : 0) +
    (rapportoId ? 1 : 0) +
    (tirocinioId ? 1 : 0) +
    (tagProgetto.trim() ? 1 : 0) +
    (eventoId ? 1 : 0);
  const ricevuteAttiveInModifica = useMemo(
    () =>
      movimentoInModifica
        ? ricevuteFiscali.filter(
            (r) => r.movimentoId === movimentoInModifica.id && r.stato === 'emessa'
          )
        : [],
    [movimentoInModifica, ricevuteFiscali]
  );
  const annoEsercizioChiuso = Boolean(data && eserciziChiusi.includes(data.slice(0, 4)));
  const importoNumericoAnteprima = parseFloat(importo.replace(',', '.'));
  const importoValidoAnteprima =
    !isNaN(importoNumericoAnteprima) && importoNumericoAnteprima > 0;
  const vociRuntsCorrenti = tipo === 'entrata' ? VOCI_RUNTS_ENTRATE : VOCI_RUNTS_USCITE;
  const voceRuntsSelezionata =
    vociRuntsCorrenti.find((v) => v.codice === categoriaRunts) || vociRuntsCorrenti[0];
  const guidaFiscaleCorrente = useMemo(
    () => getGuidaFiscaleVoceRunts(tipo, categoriaRunts),
    [tipo, categoriaRunts]
  );
  const tagsEsistenti = useMemo(() => {
    const s = new Set<string>();
    for (const m of movimenti) {
      const t = (m.tagProgetto || '').trim();
      if (t) s.add(t);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [movimenti]);

  useEffect(() => {
    if (movimentoInModifica || (tipo === 'uscita' && categoriaRunts === 'A.5')) {
      setMostraCollegamenti(true);
    }
  }, [movimentoInModifica, tipo, categoriaRunts]);

  useEffect(() => {
    if (!mostraPopupRunts && !riservaSvincoloAperta) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setMostraPopupRunts(false);
        setRiservaSvincoloAperta(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleEsc);
    };
  }, [mostraPopupRunts, riservaSvincoloAperta]);

  const protocolloAnteprimaNuovo = useMemo(
    () => generaNumeroProtocollo(data, protocolliEsistenti, organoEmittente),
    [data, protocolliEsistenti, organoEmittente]
  );

  const protocolloAnteprimaRiserva = useMemo(
    () => generaNumeroProtocollo(risDataCostituzione, protocolliEsistenti, risOrgano),
    [risDataCostituzione, protocolliEsistenti, risOrgano]
  );

  const saldi = useMemo(
    () => calcolaSaldiLiquidita(movimenti, accantonamenti),
    [movimenti, accantonamenti]
  );

  const riserveSelezionabiliUscita = useMemo(
    () =>
      saldi.dettaglioRiserve.filter(
        (d) => d.statoEffettivo === 'attiva' || d.riserva.id === accantonamentoId
      ),
    [saldi.dettaglioRiserve, accantonamentoId]
  );

  const resetForm = () => {
    setMovimentoInModifica(null);
    setOrganoEmittente('TE');
    setProtocollo('');
    setData(oggi);
    setTipo('entrata');
    setCanale('banca');
    setCanaleDestinazione('cassa');
    setImporto('');
    setDescrizione('');
    setCategoriaRunts(VOCI_RUNTS_ENTRATE[0].codice);
    setSocioId('');
    setAccantonamentoId('');
    setRapportoId('');
    setTirocinioId('');
    setTagProgetto('');
    setEventoId('');
    setNumeroRicevuta('');
    setDonatoreNome('');
    setDonatoreCfPiva('');
    setDonatoreIndirizzo('');
    setMezzoTracciabile('');
    setRiferimentoTransazione('');
    setAllegatiEsistenti([]);
    setAllegatiDaRimuovere([]);
    setFileSelezionati([]);
    setMostraCollegamenti(false);
  };

  const resetFormRiserva = () => {
    setRiservaInModifica(null);
    setRisOrgano('TE');
    setRisProtocollo('');
    setRisTitolo('');
    setRisTipologia('5_per_mille');
    setRisCanale('banca');
    setRisImporto('');
    setRisDataCostituzione(oggi);
    setRisDataScadenza('');
    setRisRiferimentoAtto('');
    setRisMovimentoOrigineId('');
    setRisNote('');
  };

  const apriModifica = (m: MovimentoPrimaNota) => {
    const acrParsed = parseProtocollo(m.protocollo).acronimo;
    const org: OrganoEmittenteProtocollo =
      m.organoEmittente || (acrParsed === 'PR' ? 'PR' : 'TE');
    setVistaAttiva('movimenti');
    setMovimentoInModifica(m);
    setOrganoEmittente(org);
    setProtocollo(m.protocollo || '');
    setData(m.data);
    setTipo(m.tipo);
    setCanale(m.canale);
    setCanaleDestinazione(
      m.tipo === 'giroconto'
        ? getCanaleDestinazioneGiroconto(m)
        : m.canale === 'cassa'
        ? 'banca'
        : 'cassa'
    );
    setImporto(String(m.importo));
    setDescrizione(m.descrizione);
    setCategoriaRunts(
      m.tipo === 'giroconto' ? 'GIROCONTO' : m.categoriaRunts || VOCI_RUNTS_ENTRATE[0].codice
    );
    setSocioId(m.socioId || '');
    setAccantonamentoId(m.accantonamentoId || '');
    setRapportoId(m.rapportoId || '');
    setTirocinioId(m.tirocinioId || '');
    setTagProgetto(m.tagProgetto || '');
    setEventoId(m.eventoId || '');
    setNumeroRicevuta(m.numeroRicevuta || '');
    setDonatoreNome(m.donatoreNome || '');
    setDonatoreCfPiva(m.donatoreCfPiva || '');
    setDonatoreIndirizzo(m.donatoreIndirizzo || '');
    setMezzoTracciabile(m.mezzoTracciabile || '');
    setRiferimentoTransazione(m.riferimentoTransazione || '');
    setAllegatiEsistenti(m.allegati || []);
    setAllegatiDaRimuovere([]);
    setFileSelezionati([]);
    setMostraCollegamenti(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCambioTipo = (nuovoTipo: TipoMovimento) => {
    setTipo(nuovoTipo);
    if (nuovoTipo === 'entrata') {
      setCategoriaRunts(VOCI_RUNTS_ENTRATE[0].codice);
      setAccantonamentoId('');
    } else if (nuovoTipo === 'uscita') {
      setCategoriaRunts(VOCI_RUNTS_USCITE[1].codice);
    } else {
      setCategoriaRunts('GIROCONTO');
      setSocioId('');
      setAccantonamentoId('');
      setRapportoId('');
      setDonatoreNome('');
      setDonatoreCfPiva('');
      setDonatoreIndirizzo('');
      setMezzoTracciabile('');
      setRiferimentoTransazione('');
      setCanaleDestinazione(canale === 'cassa' ? 'banca' : 'cassa');
    }
  };

  const handleCambioCanaleOrigine = (nuovoCanale: CanaleContabile) => {
    setCanale(nuovoCanale);
    if (tipo === 'giroconto') {
      setCanaleDestinazione(nuovoCanale === 'cassa' ? 'banca' : 'cassa');
    }
  };

  const apriNuovoGirocontoRapido = () => {
    resetForm();
    setVistaAttiva('movimenti');
    setTipo('giroconto');
    setCanale('cassa');
    setCanaleDestinazione('banca');
    setCategoriaRunts('GIROCONTO');
    setDescrizione('Versamento contanti da Cassa a Conto Banca');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAggiungiFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const validi: File[] = [];
    for (const f of files) {
      const check = validaFileGiustificativo(f);
      if (!check.valido) {
        notifica(check.errore || 'File non valido.', 'error');
      } else {
        validi.push(f);
      }
    }
    setFileSelezionati((prev) => [...prev, ...validi]);
    e.target.value = '';
  };

  const rimuoviFileSelezionato = (idx: number) => {
    setFileSelezionati((prev) => prev.filter((_, i) => i !== idx));
  };

  const rimuoviAllegatoEsistente = (allegato: AllegatoDocumento) => {
    setAllegatiEsistenti((prev) => prev.filter((a) => a.id !== allegato.id));
    setAllegatiDaRimuovere((prev) => [...prev, allegato]);
  };

  const registraMovimento = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(importo.replace(',', '.'));
    if (isNaN(val) || val <= 0) {
      notifica('Inserisci un importo valido superiore a zero.', 'error');
      return;
    }

    if (tipo === 'giroconto' && canale === canaleDestinazione) {
      notifica('Per il giroconto il canale di origine e quello di destinazione devono essere diversi.', 'error');
      return;
    }

    if (isRimborsoSocio && allegatiEsistenti.length + fileSelezionati.length === 0) {
      notifica(
        'Per i rimborsi spese sostenute dai soci (voce A.5) è necessario allegare il giustificativo di spesa (jpg, jpeg, png, txt, doc, docx, xls, xlsx, vcf, pdf).',
        'error'
      );
      return;
    }

    const annoMov = data.slice(0, 4);
    const annoOrigine = movimentoInModifica?.data?.slice(0, 4);
    if (eserciziChiusi.includes(annoMov) || (annoOrigine && eserciziChiusi.includes(annoOrigine))) {
      const ok = await conferma({
        titolo: `Esercizio ${eserciziChiusi.includes(annoMov) ? annoMov : annoOrigine} chiuso`,
        messaggio:
          'Questo esercizio risulta contrassegnato come chiuso/approvato in Anagrafica Ente. Continuare comunque con la registrazione o modifica in Prima Nota?',
        testoConferma: 'Procedi comunque',
      });
      if (!ok) return;
    }

    if (movimentoInModifica) {
      const ricevuteAttiveMov = ricevuteFiscali.filter(
        (r) => r.movimentoId === movimentoInModifica.id && r.stato === 'emessa'
      );
      const datiFiscaliCambiati =
        Math.abs((movimentoInModifica.importo || 0) - Number(val.toFixed(2))) > 0.005 ||
        movimentoInModifica.data !== data ||
        movimentoInModifica.tipo !== tipo ||
        movimentoInModifica.canale !== canale;
      if (ricevuteAttiveMov.length > 0 && datiFiscaliCambiati) {
        const numeri = ricevuteAttiveMov.map((r) => r.numeroProgressivo).join(', ');
        const okRic = await conferma({
          titolo: 'Ricevuta fiscale immutabile collegata',
          messaggio: `Questo movimento è collegato alla ricevuta emessa ${numeri}. Lo snapshot fiscale nel Registro Ricevute non verrà modificato automaticamente (annullala ed emettine una nuova se serve riallineare importo/data). Continuare comunque?`,
          testoConferma: 'Salva comunque',
        });
        if (!okRic) return;
      }
    }

    setSalvataggioInCorso(true);
    try {
      const allegatiCaricati: AllegatoDocumento[] =
        fileSelezionati.length > 0
          ? await Promise.all(
              fileSelezionati.map((f) => salvaGiustificativoFirestore(f, 'primanota'))
            )
          : [];

      const allegatiFinali = [...allegatiEsistenti, ...allegatiCaricati];
      const protFinale =
        protocollo.trim() || generaNumeroProtocollo(data, protocolliEsistenti, organoEmittente);
      const isGiroconto = tipo === 'giroconto';
      const payload = {
        protocollo: protFinale,
        organoEmittente,
        data,
        tipo,
        canale,
        canaleDestinazione: isGiroconto ? canaleDestinazione : null,
        importo: Number(val.toFixed(2)),
        descrizione: descrizione.trim(),
        categoriaRunts: isGiroconto ? 'GIROCONTO' : categoriaRunts,
        socioId: isGiroconto ? null : socioId || null,
        accantonamentoId: tipo === 'uscita' && accantonamentoId ? accantonamentoId : null,
        rapportoId: isGiroconto ? null : rapportoId || null,
        tirocinioId: isGiroconto ? null : tirocinioId || null,
        tagProgetto: isGiroconto ? null : tagProgetto.trim() || null,
        eventoId: isGiroconto ? null : eventoId || null,
        numeroRicevuta: numeroRicevuta.trim() || null,
        donatoreNome: !isGiroconto && tipo === 'entrata' ? donatoreNome.trim() || null : null,
        donatoreCfPiva:
          !isGiroconto && tipo === 'entrata' ? donatoreCfPiva.trim().toUpperCase() || null : null,
        donatoreIndirizzo:
          !isGiroconto && tipo === 'entrata' ? donatoreIndirizzo.trim() || null : null,
        mezzoTracciabile:
          !isGiroconto && canale === 'banca' ? mezzoTracciabile || null : null,
        riferimentoTransazione:
          !isGiroconto && canale === 'banca' ? riferimentoTransazione.trim() || null : null,
        allegati: allegatiFinali,
      };

      if (movimentoInModifica) {
        await updateDoc(doc(db, 'primanota', movimentoInModifica.id), payload);
        if (allegatiDaRimuovere.length > 0 && !movimentoInModifica.richiestaRimborsoId) {
          await Promise.allSettled(
            allegatiDaRimuovere.map((a) => eliminaGiustificativoFirestore(a.allegatoDocId))
          );
        }
        resetForm();
        notifica(
          isGiroconto ? `Giroconto ${protFinale} aggiornato.` : `Movimento ${protFinale} aggiornato.`,
          'success'
        );
      } else {
        await addDoc(collection(db, 'primanota'), payload);
        setProtocollo('');
        setImporto('');
        setDescrizione('');
        setNumeroRicevuta('');
        setSocioId('');
        setAccantonamentoId('');
        setRapportoId('');
        setTirocinioId('');
        setTagProgetto('');
        setEventoId('');
        setDonatoreNome('');
        setDonatoreCfPiva('');
        setDonatoreIndirizzo('');
        setMezzoTracciabile('');
        setRiferimentoTransazione('');
        setFileSelezionati([]);
        if (!(tipo === 'uscita' && categoriaRunts === 'A.5')) {
          setMostraCollegamenti(false);
        }
        notifica(
          isGiroconto
            ? `Giroconto interno registrato (${protFinale}). Escluso dal Modello D RUNTS.`
            : `Movimento registrato e protocollato (${protFinale}).`,
          'success'
        );
      }
    } catch (err: any) {
      notifica(err?.message || 'Errore durante il salvataggio del movimento o dei giustificativi.', 'error');
    } finally {
      setSalvataggioInCorso(false);
    }
  };

  const eliminaMovimento = async (m: MovimentoPrimaNota) => {
    const annoMov = (m.data || '').slice(0, 4);
    const chiuso = eserciziChiusi.includes(annoMov);
    const ricevuteColl = ricevuteFiscali.filter((r) => r.movimentoId === m.id);
    const rimborsiColl = rimborsi.filter((r) => r.movimentoPrimaNotaId === m.id);
    const riserveColl = accantonamenti.filter((a) => a.movimentoOrigineId === m.id);
    const noteCollegamenti: string[] = [];
    if (ricevuteColl.length > 0) {
      noteCollegamenti.push(
        `${ricevuteColl.length} ricevuta/e fiscale/i nel Registro Immutabile (${ricevuteColl.map((r) => r.numeroProgressivo).join(', ')})`
      );
    }
    if (rimborsiColl.length > 0) {
      noteCollegamenti.push(`${rimborsiColl.length} richiesta/e rimborso liquidata/e`);
    }
    if (riserveColl.length > 0) {
      noteCollegamenti.push(`${riserveColl.length} riserva/e vincolata/e collegata/e come origine`);
    }
    const avvisoCollegamenti =
      noteCollegamenti.length > 0
        ? ` ATTENZIONE: movimento collegato a ${noteCollegamenti.join(', ')}. Gli snapshot ricevute resteranno immutabili nel registro audit.`
        : '';

    const ok = await conferma({
      titolo: chiuso
        ? `Elimina Movimento (Esercizio ${annoMov} chiuso!)`
        : m.tipo === 'giroconto'
        ? 'Elimina Giroconto Interno'
        : 'Elimina Movimento',
      messaggio: chiuso
        ? `ATTENZIONE: l'esercizio ${annoMov} risulta chiuso/approvato. Eliminare comunque "${m.descrizione}" di ${formatEuro(m.importo)}?${avvisoCollegamenti}`
        : `Eliminare la registrazione "${m.descrizione}" di ${formatEuro(m.importo)}?${avvisoCollegamenti}`,
      distruttiva: true,
    });
    if (!ok) return;
    try {
      if (m.allegati?.length && !m.richiestaRimborsoId) {
        await Promise.allSettled(m.allegati.map((a) => eliminaGiustificativoFirestore(a.allegatoDocId)));
      }
      await deleteDoc(doc(db, 'primanota', m.id));
      if (movimentoInModifica?.id === m.id) {
        resetForm();
      }
      notifica('Registrazione eliminata dalla Prima Nota.', 'success');
    } catch (err: any) {
      notifica(err?.message || "Errore durante l'eliminazione del movimento.", 'error');
    }
  };

  // CRUD Riserve & Accantonamenti Vincolati
  const apriModificaRiserva = (r: RiservaAccantonamento) => {
    const acrParsed = parseProtocollo(r.protocollo).acronimo;
    setRiservaInModifica(r);
    setRisOrgano(r.organoEmittente || (acrParsed === 'PR' ? 'PR' : 'TE'));
    setRisProtocollo(r.protocollo || '');
    setRisTitolo(r.titolo);
    setRisTipologia(r.tipologia);
    setRisCanale(r.canale);
    setRisImporto(String(r.importoAccantonato));
    setRisDataCostituzione(r.dataCostituzione);
    setRisDataScadenza(r.dataScadenzaVincolo || '');
    setRisRiferimentoAtto(r.riferimentoAtto || '');
    setRisMovimentoOrigineId(r.movimentoOrigineId || '');
    setRisNote(r.note || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const salvaRiserva = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(risImporto.replace(',', '.'));
    if (!risTitolo.trim() || isNaN(val) || val <= 0) {
      notifica('Inserisci un titolo valido e un importo accantonato superiore a zero.', 'error');
      return;
    }

    setSalvaRiservaInCorso(true);
    try {
      const protFinale =
        risProtocollo.trim() ||
        generaNumeroProtocollo(risDataCostituzione, protocolliEsistenti, risOrgano);

      const payload = {
        protocollo: protFinale,
        organoEmittente: risOrgano,
        titolo: risTitolo.trim(),
        tipologia: risTipologia,
        canale: risCanale,
        importoAccantonato: Number(val.toFixed(2)),
        importoSvincolatoManuale: riservaInModifica?.importoSvincolatoManuale || 0,
        dataCostituzione: risDataCostituzione,
        dataScadenzaVincolo: risDataScadenza || null,
        riferimentoAtto: risRiferimentoAtto.trim() || null,
        movimentoOrigineId: risTipologia === '5_per_mille' && risMovimentoOrigineId ? risMovimentoOrigineId : null,
        stato: riservaInModifica?.stato === 'svincolata' ? 'svincolata' : 'attiva',
        note: risNote.trim() || null,
        aggiornatoIl: new Date().toISOString(),
      };

      if (riservaInModifica) {
        await updateDoc(doc(db, 'accantonamenti_riserve', riservaInModifica.id), payload);
        resetFormRiserva();
        notifica(`Riserva ${protFinale} aggiornata.`, 'success');
      } else {
        await addDoc(collection(db, 'accantonamenti_riserve'), payload);
        resetFormRiserva();
        notifica(`Accantonamento vincolato registrato (${protFinale}). Modello D invariato.`, 'success');
      }
    } catch (err: any) {
      notifica(err?.message || 'Errore durante il salvataggio della riserva.', 'error');
    } finally {
      setSalvaRiservaInCorso(false);
    }
  };

  const confermaSvincoloManuale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!riservaSvincoloAperta) return;
    const quota = parseFloat(importoSvincoloInput.replace(',', '.'));
    if (isNaN(quota) || quota <= 0 || quota > riservaSvincoloAperta.residuo + 0.001) {
      notifica(
        `Inserisci un importo di svincolo valido compreso tra 0,01 e ${formatEuro(riservaSvincoloAperta.residuo)}.`,
        'error'
      );
      return;
    }
    const nuovoSvincolato = Number((riservaSvincoloAperta.svincolatoAttuale + quota).toFixed(2));
    const svincoloTotale = quota >= riservaSvincoloAperta.residuo - 0.001;
    try {
      await updateDoc(doc(db, 'accantonamenti_riserve', riservaSvincoloAperta.id), {
        importoSvincolatoManuale: nuovoSvincolato,
        stato: svincoloTotale ? 'svincolata' : 'attiva',
      });
      setRiservaSvincoloAperta(null);
      setImportoSvincoloInput('');
      notifica(
        svincoloTotale
          ? 'Riserva interamente svincolata e restituita a liquidità libera.'
          : `Svincolati ${formatEuro(quota)} dalla riserva.`,
        'success'
      );
    } catch (err: any) {
      notifica(err?.message || 'Errore durante lo svincolo della riserva.', 'error');
    }
  };

  const riattivaRiserva = async (r: RiservaAccantonamento) => {
    try {
      await updateDoc(doc(db, 'accantonamenti_riserve', r.id), {
        stato: 'attiva',
        importoSvincolatoManuale: 0,
      });
      notifica('Vincolo riserva ripristinato.', 'success');
    } catch (err: any) {
      notifica(err?.message || 'Errore ripristino riserva.', 'error');
    }
  };

  const eliminaRiserva = async (r: RiservaAccantonamento) => {
    const movCollegati = movimenti.filter((m) => m.accantonamentoId === r.id);
    const rapCollegati = rapporti.filter((rap) => rap.accantonamentoId === r.id);
    const parti: string[] = [];
    if (movCollegati.length > 0) parti.push(`${movCollegati.length} spese di Prima Nota`);
    if (rapCollegati.length > 0) parti.push(`${rapCollegati.length} rapporti/contratti`);
    const ok = await conferma({
      titolo: 'Elimina Riserva / Accantonamento',
      messaggio:
        parti.length > 0
          ? `La riserva "${r.titolo}" è collegata a ${parti.join(' e ')}. Il collegamento verrà rimosso automaticamente lasciando intatti spese Modello D e rapporti. Eliminare la riserva?`
          : `Eliminare definitivamente la riserva vincolata "${r.titolo}"?`,
      distruttiva: true,
    });
    if (!ok) return;
    try {
      if (movCollegati.length > 0 || rapCollegati.length > 0) {
        const batch = writeBatch(db);
        for (const m of movCollegati) {
          batch.update(doc(db, 'primanota', m.id), { accantonamentoId: null });
        }
        for (const rap of rapCollegati) {
          batch.update(doc(db, 'rapporti_istituzionali', rap.id), { accantonamentoId: null });
        }
        batch.delete(doc(db, 'accantonamenti_riserve', r.id));
        await batch.commit();
      } else {
        await deleteDoc(doc(db, 'accantonamenti_riserve', r.id));
      }
      if (riservaInModifica?.id === r.id) resetFormRiserva();
      notifica(
        parti.length > 0
          ? `Riserva eliminata e scollegata da ${parti.join(' e ')}.`
          : 'Riserva eliminata.',
        'success'
      );
    } catch (err: any) {
      notifica(err?.message || "Errore durante l'eliminazione della riserva.", 'error');
    }
  };

  const anniDisponibili = useMemo(() => {
    const s = new Set<string>([annoCorrente, String(Number(annoCorrente) - 1)]);
    for (const m of movimenti) {
      const yr = parseProtocollo(m.protocollo).anno || m.data?.slice(0, 4);
      if (yr) s.add(yr);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [movimenti, annoCorrente]);

  const movimentiFiltrati = useMemo(() => {
    return [...movimenti]
      .filter((m) => {
        if (canaleFiltro !== 'tutti') {
          const destGiro = m.tipo === 'giroconto' ? getCanaleDestinazioneGiroconto(m) : null;
          if (m.canale !== canaleFiltro && destGiro !== canaleFiltro) return false;
        }
        if (tipoFiltro !== 'tutti' && m.tipo !== tipoFiltro) return false;
        if (tagFiltro !== 'tutti' && (m.tagProgetto || '').trim() !== tagFiltro) return false;
        const nomeSocio = getNomeSocio(m.socioId);
        const riservaTitolo = m.accantonamentoId
          ? accantonamenti.find((a) => a.id === m.accantonamentoId)?.titolo
          : undefined;
        const acr = m.organoEmittente || parseProtocollo(m.protocollo).acronimo || 'TE';
        return matchRicercaProtocollo({
          protocollo: m.protocollo,
          data: m.data,
          acronimoFallback: acr,
          filtroAnno: annoFiltro,
          filtroAcronimo: acronimoFiltro,
          query: ricerca,
          altriCampi: [
            m.descrizione,
            m.categoriaRunts,
            nomeSocio,
            riservaTitolo,
            m.numeroRicevuta,
            m.tagProgetto,
            m.tipo === 'giroconto' ? 'giroconto cassa banca' : '',
          ],
        });
      })
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [movimenti, accantonamenti, soci, annoFiltro, canaleFiltro, tipoFiltro, acronimoFiltro, tagFiltro, ricerca]);

  const riserveFiltrate = useMemo(() => {
    return [...saldi.dettaglioRiserve]
      .filter((d) => {
        if (filtroStatoRiserve !== 'tutte' && d.statoEffettivo !== filtroStatoRiserve) return false;
        return matchRicercaProtocollo({
          protocollo: d.riserva.protocollo,
          data: d.riserva.dataCostituzione,
          acronimoFallback:
            d.riserva.organoEmittente || parseProtocollo(d.riserva.protocollo).acronimo || 'TE',
          query: ricercaRiserve,
          altriCampi: [
            d.riserva.titolo,
            ETICHETTE_TIPOLOGIA_RISERVA[d.riserva.tipologia],
            d.riserva.riferimentoAtto,
            d.riserva.note,
          ],
        });
      })
      .sort((a, b) => b.riserva.dataCostituzione.localeCompare(a.riserva.dataCostituzione));
  }, [saldi.dettaglioRiserve, filtroStatoRiserve, ricercaRiserve]);

  const getLabelRunts = (tipoMov: TipoMovimento, codice: string) => {
    if (tipoMov === 'giroconto') return 'Giroconto Interno (Escluso Modello D)';
    const elenco = tipoMov === 'entrata' ? VOCI_RUNTS_ENTRATE : VOCI_RUNTS_USCITE;
    return elenco.find((v) => v.codice === codice)?.label || codice;
  };

  function getNomeSocio(id?: string) {
    if (!id) return null;
    const s = soci.find((item) => item.id === id);
    return s ? `${s.cognome} ${s.nome} (#${s.numeroTessera})` : null;
  }

  function getTitoloRiserva(id?: string) {
    if (!id) return null;
    return accantonamenti.find((a) => a.id === id)?.titolo || null;
  }

  const esportaPrimaNotaCSV = () => {
    const headers = [
      'Protocollo',
      'Organo',
      'Data',
      'Tipo',
      'Canale / Direzione',
      'Importo',
      'Descrizione',
      'Voce RUNTS / Natura',
      'Socio',
      'Riserva Collegata',
      'N. Ricevuta',
      'Tag Progetto',
      'Allegati',
    ];
    const rows = movimentiFiltrati.map((m) => {
      const canaleCsv =
        m.tipo === 'giroconto'
          ? `${m.canale.toUpperCase()} -> ${getCanaleDestinazioneGiroconto(m).toUpperCase()}`
          : m.canale.toUpperCase();
      return [
        m.protocollo || '',
        m.organoEmittente || parseProtocollo(m.protocollo).acronimo || 'TE',
        m.data,
        m.tipo.toUpperCase(),
        canaleCsv,
        m.importo.toFixed(2).replace('.', ','),
        m.descrizione,
        getLabelRunts(m.tipo, m.categoriaRunts),
        getNomeSocio(m.socioId) || '',
        getTitoloRiserva(m.accantonamentoId) || '',
        m.numeroRicevuta || '',
        m.tagProgetto || '',
        (m.allegati || []).map((a) => a.nomeFile).join(' | '),
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(';');
    });

    const csv = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prima_nota_${annoFiltro}_${oggi}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  function formatEuro(n: number) {
    return new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n);
  }

  const stampaElencoPrimaNota = () => {
    const ordinati = [...movimentiFiltrati].sort((a, b) => {
      const cmp = (a.data || '').localeCompare(b.data || '');
      if (cmp !== 0) return cmp;
      return (a.protocollo || '').localeCompare(b.protocollo || '');
    });
    const righeHtml = ordinati
      .map((m) => {
        const isGiro = m.tipo === 'giroconto';
        const canaleTxt = isGiro
          ? `${m.canale.toUpperCase()} → ${getCanaleDestinazioneGiroconto(m).toUpperCase()}`
          : m.canale.toUpperCase();
        const segno = isGiro ? '⇄' : m.tipo === 'entrata' ? '+' : '-';
        return `
          <tr>
            <td class="pdf-nowrap">${escapeHtml(m.data)}</td>
            <td class="pdf-nowrap">${escapeHtml(m.protocollo || '—')}</td>
            <td>${escapeHtml(m.tipo.toUpperCase())}</td>
            <td>${escapeHtml(canaleTxt)}</td>
            <td>${escapeHtml(m.descrizione)}${m.numeroRicevuta ? `<br /><small>Ric.: ${escapeHtml(m.numeroRicevuta)}</small>` : ''}</td>
            <td>${escapeHtml(getLabelRunts(m.tipo, m.categoriaRunts))}</td>
            <td class="pdf-text-right pdf-nowrap"><strong>${segno} ${escapeHtml(formatEuro(m.importo))}</strong></td>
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
            <th>Tipo</th>
            <th>Canale</th>
            <th>Descrizione</th>
            <th>Voce RUNTS</th>
            <th class="pdf-text-right">Importo</th>
          </tr>
        </thead>
        <tbody>
          ${righeHtml || '<tr><td colspan="7" class="pdf-empty">Nessun movimento registrato per i filtri selezionati.</td></tr>'}
        </tbody>
        <tfoot>
          <tr>
            <th colspan="6" class="pdf-text-right">Totale Entrate / Uscite / Giroconti</th>
            <th class="pdf-text-right pdf-nowrap">
              +${escapeHtml(formatEuro(flussiFiltrati.entrate))}<br />
              -${escapeHtml(formatEuro(flussiFiltrati.uscite))}${
                flussiFiltrati.giroconti > 0 ? `<br />⇄${escapeHtml(formatEuro(flussiFiltrati.giroconti))}` : ''
              }
            </th>
          </tr>
        </tfoot>
      </table>
    `;

    stampaDocumentoHtml('Elenco Prima Nota', corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      nomeFilePdf: `PrimaNota_${annoFiltro}.pdf`,
      sottotitolo: `Anno: <strong>${escapeHtml(annoFiltro)}</strong> · Movimenti: <strong>${ordinati.length}</strong> · Ordinato per data crescente`,
      stiliExtra: 'table { font-size: 8px; } th, td { padding: 4px 5px; }',
    });
  };

  const flussiFiltrati = useMemo(() => {
    let entrate = 0;
    let uscite = 0;
    let giroconti = 0;
    for (const m of movimentiFiltrati) {
      if (m.tipo === 'entrata') entrate += m.importo || 0;
      else if (m.tipo === 'uscita') uscite += m.importo || 0;
      else giroconti += m.importo || 0;
    }
    return { entrate, uscite, giroconti };
  }, [movimentiFiltrati]);

  return (
    <div className="space-y-5">
      <GuidaModulo
        titolo="Guida Rapida Prima Nota, Giroconti & Riserve Vincolate"
        sintesi="Principio di cassa RUNTS: registra sempre nella data reale di incasso o pagamento"
        punti={[
          {
            titolo: 'Entrate & Uscite RUNTS',
            dettaglio:
              'Usa il tasto "Spiegazione" accanto alla voce Modello D se hai dubbi sulla categoria giusta (es. Quote soci A.1, Donazioni A.4, Rimborsi A.5).',
          },
          {
            titolo: 'Giroconti Cassa ↔ Banca',
            dettaglio:
              'Quando prelevi contanti o versi in banca registra un Giroconto: aggiorna i due saldi senza contare due volte entrate o spese nel Modello D.',
          },
          {
            titolo: 'Riserve Vincolate (5x1000 / Progetti)',
            dettaglio:
              'Puoi accantonare fondi destinati a uno scopo specifico nella tab Riserve e scalare le relative spese quando arrivano.',
          },
        ]}
      />

      {/* KPI SALDI CASSA / BANCA / LIQUIDITÀ LIBERA & VINCOLATA */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-xl border border-[#DDE3ED] flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[#526075]">Saldo Cassa Contanti</div>
            <div className={`text-2xl font-bold font-mono tabular-nums mt-1 ${saldi.cassa >= 0 ? 'text-slate-900' : 'text-[#A62639]'}`}>
              {formatEuro(saldi.cassa)}
            </div>
            {saldi.vincolatoCassa > 0 && (
              <div className="text-[11px] text-[#8A5D00] mt-0.5">
                Vincolati cassa: <strong>{formatEuro(saldi.vincolatoCassa)}</strong>
              </div>
            )}
          </div>
          <div className="p-3 bg-[#FEF8E7] text-[#B47B00] rounded-lg shrink-0">
            <Banknote className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#DDE3ED] flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[#526075]">Saldo Conto Banca</div>
            <div className={`text-2xl font-bold font-mono tabular-nums mt-1 ${saldi.banca >= 0 ? 'text-[#1E3A6D]' : 'text-[#A62639]'}`}>
              {formatEuro(saldi.banca)}
            </div>
            {saldi.vincolatoBanca > 0 && (
              <div className="text-[11px] text-[#8A5D00] mt-0.5">
                Vincolati banca: <strong>{formatEuro(saldi.vincolatoBanca)}</strong>
              </div>
            )}
          </div>
          <div className="p-3 bg-[#EAF0F8] text-[#1E3A6D] rounded-lg shrink-0">
            <Landmark className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-[#162238] text-white p-4 rounded-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-300">Disponibilità Liquida Totale</div>
            <div className="text-2xl font-bold font-mono tabular-nums mt-1">{formatEuro(saldi.totale)}</div>
            <div className="text-[11px] text-slate-300 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
              <span>
                Libera:{' '}
                <strong className={saldi.disponibilitaLibera >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                  {formatEuro(saldi.disponibilitaLibera)}
                </strong>
              </span>
              <span>
                Vincolata:{' '}
                <strong className="text-amber-300">{formatEuro(saldi.totaleVincolato)}</strong>
              </span>
            </div>
          </div>
          <div className="p-3 bg-white/10 text-amber-300 rounded-lg shrink-0">
            <Vault className="w-6 h-6" />
          </div>
        </div>
      </div>

      <BarraDistribuzione
        titolo={`Volumi Movimenti Filtrati (${movimentiFiltrati.length} registrazioni)`}
        sottotitolo="Entrate e Uscite compongono il Modello D; i Giroconti interni spostano fondi senza alterare i totali"
        valoreTotaleLabel={`Saldo netto periodo: ${formatEuro(flussiFiltrati.entrate - flussiFiltrati.uscite)}`}
        segmenti={[
          {
            id: 'entrate',
            label: 'Entrate',
            value: flussiFiltrati.entrate,
            color: PALETTE_RIPOSANTE.verde,
            formattedValue: formatEuro(flussiFiltrati.entrate),
            onClick: () => setTipoFiltro('entrata'),
          },
          {
            id: 'uscite',
            label: 'Uscite',
            value: flussiFiltrati.uscite,
            color: PALETTE_RIPOSANTE.cremisi,
            formattedValue: formatEuro(flussiFiltrati.uscite),
            onClick: () => setTipoFiltro('uscita'),
          },
          {
            id: 'giroconti',
            label: 'Giroconti Cassa↔Banca',
            value: flussiFiltrati.giroconti,
            color: PALETTE_RIPOSANTE.blu,
            formattedValue: formatEuro(flussiFiltrati.giroconti),
            onClick: () => setTipoFiltro('giroconto'),
          },
        ]}
      />

      {saldi.tensioneCassa && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Attenzione: gli accantonamenti vincolati attivi ({formatEuro(saldi.totaleVincolato)}) superano la disponibilità liquida effettiva Cassa + Banca ({formatEuro(saldi.totale)}). Verifica le riserve o registra le entrate mancanti.
          </span>
        </div>
      )}

      {/* SELETTORE SEZIONI PRIMA NOTA (MOVIMENTI & GIROCONTI vs RISERVE & ACCANTONAMENTI) */}
      <div className="bg-white p-3 rounded-xl border border-slate-200">
      <HeaderCardInfo
        infoTitolo="Movimenti, Giroconti & Riserve Vincolate"
        infoTesto="Alterna tra il registro di cassa/banca (con giroconti interni che non duplicano il Modello D) e gli accantonamenti vincolati come 5x1000 o fondi progetto."
      >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setVistaAttiva('movimenti')}
            className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
              vistaAttiva === 'movimenti'
                ? 'bg-blue-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ArrowLeftRight className="w-4 h-4" />
            Movimenti &amp; Giroconti ({movimenti.length})
          </button>
          <button
            type="button"
            onClick={() => setVistaAttiva('riserve')}
            className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
              vistaAttiva === 'riserve'
                ? 'bg-blue-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Vault className="w-4 h-4" />
            Riserve &amp; Accantonamenti Vincolati ({accantonamenti.length})
          </button>
        </div>

        <button
          type="button"
          onClick={apriNuovoGirocontoRapido}
          className="px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-bold border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 transition cursor-pointer inline-flex items-center gap-1.5"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          Nuovo Giroconto Cassa ↔ Banca
        </button>
      </div>
      </HeaderCardInfo>
      </div>

      {vistaAttiva === 'movimenti' ? (
        <>
          {/* FORM REGISTRAZIONE / MODIFICA MOVIMENTO O GIROCONTO */}
          <form
            onSubmit={registraMovimento}
            className={`bg-white rounded-xl border overflow-hidden ${
              movimentoInModifica
                ? 'border-blue-500 ring-2 ring-blue-100'
                : tipo === 'giroconto'
                ? 'border-indigo-300'
                : 'border-slate-200'
            }`}
          >
            {/* TESTATA CARD */}
            <div className="px-4 py-4 md:px-6 md:pt-5 md:pb-4 border-b border-slate-200">
              <HeaderCardInfo
                infoTitolo="Registrazione Movimento Prima Nota"
                infoTesto="Compila dall'alto verso il basso: scegli prima il tipo (01), poi i dati essenziali e la causale (02), infine classificazione Modello D RUNTS e tracciabilità (03). I collegamenti operativi (04) sono opzionali; per i rimborsi spese ai soci (Uscita + A.5) è obbligatorio allegare un giustificativo (05)."
              >
                <div>
                  <h3 className="font-bold text-sm uppercase tracking-wide text-slate-800 flex items-center gap-2">
                    {movimentoInModifica ? (
                      <>
                        <Edit2 className="w-4 h-4 text-blue-800 shrink-0" />
                        {tipo === 'giroconto'
                          ? 'Modifica Giroconto Interno'
                          : 'Modifica Movimento in Prima Nota'}
                      </>
                    ) : tipo === 'giroconto' ? (
                      <>
                        <ArrowLeftRight className="w-4 h-4 text-indigo-700 shrink-0" />
                        Giroconto Interno Cassa ↔ Banca
                      </>
                    ) : (
                      <>
                        <PlusCircle className="w-4 h-4 text-blue-800 shrink-0" />
                        Registra Movimento in Prima Nota
                      </>
                    )}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Percorso guidato in {tipo === 'giroconto' ? 4 : 5} passaggi: campi contrassegnati con * obbligatori per salvare.
                  </p>
                </div>
              </HeaderCardInfo>

              {(movimentoInModifica || annoEsercizioChiuso) && (
                <div className="mt-3 space-y-2">
                  {movimentoInModifica && (
                    <div className="px-3 py-2 rounded-lg border border-blue-200 bg-blue-50/70 text-xs text-blue-950 flex items-start gap-2">
                      <Info className="w-4 h-4 text-blue-800 shrink-0 mt-0.5" />
                      <span>
                        Stai modificando la registrazione{' '}
                        <strong className="font-mono tabular-nums">
                          {movimentoInModifica.protocollo || movimentoInModifica.id}
                        </strong>
                        . Usa <strong>Annulla Modifica</strong> in fondo se vuoi tornare a un nuovo inserimento.
                      </span>
                    </div>
                  )}
                  {ricevuteAttiveInModifica.length > 0 && (
                    <div className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-xs text-amber-950 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        <strong>Ricevuta fiscale collegata:</strong> questo movimento ha la ricevuta immutabile{' '}
                        <strong className="font-mono">
                          {ricevuteAttiveInModifica.map((r) => r.numeroProgressivo).join(', ')}
                        </strong>
                        . Eventuali cambi di importo, data, tipo o canale non aggiornano automaticamente lo snapshot fiscale.
                      </span>
                    </div>
                  )}
                  {annoEsercizioChiuso && (
                    <div className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-xs text-amber-950 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        <strong>Esercizio {data.slice(0, 4)} chiuso:</strong> risulta già approvato in Anagrafica Ente; al salvataggio verrà chiesta una conferma esplicita.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 01. TIPO OPERAZIONE */}
            <section className="px-4 py-5 md:px-6 space-y-3">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  01. Tipo di operazione *
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Definisci prima il tipo: determina quali sezioni e regole fiscali compariranno sotto.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleCambioTipo('entrata')}
                  aria-pressed={tipo === 'entrata'}
                  className={`min-h-[44px] px-4 py-2.5 rounded-lg border text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap ${
                    tipo === 'entrata'
                      ? 'bg-[#1B7A54] border-[#1B7A54] text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <ArrowDownLeft className="w-4 h-4 shrink-0" />
                  Entrata (Incasso)
                </button>
                <button
                  type="button"
                  onClick={() => handleCambioTipo('uscita')}
                  aria-pressed={tipo === 'uscita'}
                  className={`min-h-[44px] px-4 py-2.5 rounded-lg border text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap ${
                    tipo === 'uscita'
                      ? 'bg-[#A62639] border-[#A62639] text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                  Uscita (Pagamento)
                </button>
                <button
                  type="button"
                  onClick={() => handleCambioTipo('giroconto')}
                  aria-pressed={tipo === 'giroconto'}
                  className={`min-h-[44px] px-4 py-2.5 rounded-lg border text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap ${
                    tipo === 'giroconto'
                      ? 'bg-indigo-700 border-indigo-700 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <ArrowLeftRight className="w-4 h-4 shrink-0" />
                  Giroconto interno
                </button>
              </div>
              <p className="text-[11px] text-slate-600">
                {tipo === 'entrata'
                  ? 'Entra nel Modello D RUNTS (Entrate). Su Banca o voce A.4 si attivano i campi Donatore Art. 83 e tracciabilità.'
                  : tipo === 'uscita'
                  ? 'Entra nel Modello D RUNTS (Uscite). Su Banca si attiva la tracciabilità; in Collegamenti puoi imputare una Riserva vincolata.'
                  : 'Trasferimento interno Cassa ↔ Banca: aggiorna entrambi i saldi e resta escluso dai totali Entrate/Uscite del Modello D.'}
              </p>
            </section>

            {/* 02. DATI ESSENZIALI */}
            <section className="px-4 py-5 md:px-6 border-t border-slate-200 space-y-4">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  02. Dati essenziali
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Usa sempre la data reale di incasso o pagamento (principio di cassa RUNTS).
                </p>
              </div>

              <div
                className={`grid grid-cols-1 gap-3.5 text-sm ${
                  tipo === 'giroconto'
                    ? 'sm:grid-cols-2 lg:grid-cols-4'
                    : 'sm:grid-cols-3'
                }`}
              >
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Data effettiva *
                  </label>
                  <input
                    type="date"
                    required
                    value={data}
                    onChange={(e) => setData(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Importo (€) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={importo}
                    onChange={(e) => setImporto(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums font-bold text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {tipo === 'giroconto' ? 'Da canale (Origine) *' : 'Canale *'}
                  </label>
                  <select
                    value={canale}
                    onChange={(e) => handleCambioCanaleOrigine(e.target.value as CanaleContabile)}
                    className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                  >
                    <option value="banca">Banca / Bonifico / POS</option>
                    <option value="cassa">Cassa Contanti</option>
                  </select>
                </div>

                {tipo === 'giroconto' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      A canale (Destinazione) *
                    </label>
                    <select
                      value={canaleDestinazione}
                      onChange={(e) => setCanaleDestinazione(e.target.value as CanaleContabile)}
                      className="w-full min-h-[42px] px-3 py-2 border border-indigo-300 rounded-lg bg-indigo-50/40 font-semibold text-sm text-indigo-950"
                    >
                      <option value="banca">Banca / Bonifico / POS</option>
                      <option value="cassa">Cassa Contanti</option>
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Causale / Descrizione *
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    tipo === 'giroconto'
                      ? 'es. Versamento contanti su conto corrente bancario / Prelievo fondo cassa'
                      : tipo === 'entrata'
                      ? 'es. Quota associativa 2026 / Erogazione liberale / Contributo progetto'
                      : 'es. Acquisto materiale didattico / Rimborso spese trasferta / Canone locazione'
                  }
                  value={descrizione}
                  onChange={(e) => setDescrizione(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                />
              </div>

              <div className="pt-3.5 border-t border-dashed border-slate-200">
                <p className="text-[11px] font-medium text-slate-500 mb-2.5">
                  Riferimenti amministrativi (protocollo automatico basato su data ed organo emittente)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Emanato da *
                    </label>
                    <select
                      value={organoEmittente}
                      onChange={(e) => setOrganoEmittente(e.target.value as OrganoEmittenteProtocollo)}
                      disabled={Boolean(
                        movimentoInModifica?.richiestaRimborsoId ||
                          movimentoInModifica?.fatturaId ||
                          movimentoInModifica?.attoPresidenteId
                      )}
                      className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-xs disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      <option value="TE">TE — Tesoreria</option>
                      <option value="PR">PR — Presidente</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Protocollo {movimentoInModifica ? '' : '(auto se vuoto)'}
                    </label>
                    <input
                      type="text"
                      placeholder={protocolloAnteprimaNuovo}
                      value={protocollo}
                      onChange={(e) => setProtocollo(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums text-xs"
                      title="Lascia vuoto per assegnazione automatica P.XXXX_TE/PR_NNNN"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {tipo === 'giroconto' ? 'Rif. distinta / prelievo' : 'N. Ricevuta / Rif. esterno'}
                    </label>
                    <input
                      type="text"
                      placeholder={tipo === 'giroconto' ? 'es. DIST-2026-04' : 'es. RIC-01/2026 o Fatt. 12'}
                      value={numeroRicevuta}
                      onChange={(e) => setNumeroRicevuta(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* 03. CLASSIFICAZIONE & TRACCIABILITA */}
            <section className="px-4 py-5 md:px-6 border-t border-slate-200 space-y-4">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  {tipo === 'giroconto'
                    ? '03. Impatto sul Rendiconto'
                    : '03. Classificazione Modello D & Tracciabilità'}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tipo === 'giroconto'
                    ? 'Nessuna voce Modello D richiesta: lo spostamento interno non altera i totali annuali.'
                    : 'Dipende da tipo e canale selezionati sopra. La voce determina le regole fiscali RUNTS.'}
                </p>
              </div>

              {tipo === 'giroconto' ? (
                <div className="px-3.5 py-3 rounded-lg bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>
                      Trasferimento {canale.toUpperCase()} → {canaleDestinazione.toUpperCase()}:
                    </strong>{' '}
                    la liquidità totale resta invariata ed il movimento è{' '}
                    <strong>escluso automaticamente</strong> dal Modello D RUNTS.
                  </span>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Voce Rendiconto Modello D RUNTS *
                    </label>
                    <div className="flex items-stretch gap-2">
                      <select
                        value={categoriaRunts}
                        onChange={(e) => setCategoriaRunts(e.target.value)}
                        className="min-w-0 flex-1 min-h-[44px] sm:min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                      >
                        {vociRuntsCorrenti.map((v) => (
                          <option key={v.codice} value={v.codice}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setMostraPopupRunts(true)}
                        aria-expanded={mostraPopupRunts}
                        aria-haspopup="dialog"
                        title={`Spiegazione semplice per la voce ${voceRuntsSelezionata.codice}`}
                        className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] sm:min-h-[42px] border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-900 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap"
                      >
                        <HelpCircle className="w-4 h-4 shrink-0" />
                        <span>Spiegazione</span>
                      </button>
                    </div>

                    {guidaFiscaleCorrente && (
                      <div
                        className={`mt-2 px-3 py-2 rounded-lg border text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5 ${guidaFiscaleCorrente.classeBadge}`}
                      >
                        <span className="font-bold">{guidaFiscaleCorrente.etichettaBreve}</span>
                        <span className="opacity-90">
                          · Doc: {guidaFiscaleCorrente.documentoSuggerito}
                        </span>
                      </div>
                    )}

                    {tipo === 'entrata' && categoriaRunts === 'A.4' && canale === 'cassa' && (
                      <div className="mt-2 px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-950 text-xs flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                        <span>
                          <strong>Attenzione Art. 83 CTS:</strong> le erogazioni liberali incassate in{' '}
                          <strong>cassa contanti</strong> non sono tracciabili e{' '}
                          <strong>non danno diritto a detrazione/deduzione fiscale</strong>. Usa il canale Banca/POS per emettere ricevuta Art. 83.
                        </span>
                      </div>
                    )}
                  </div>

                  {mostraBoxTracciabilita && (
                    <div className="pt-4 border-t border-slate-200 space-y-2.5">
                      <div>
                        <div className="text-xs font-bold text-slate-800">
                          Tracciabilità pagamento bancario (opzionale)
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Consigliata per bonifici, POS, assegni e ricevute fiscali Art. 83 su {tipo === 'entrata' ? 'incassi' : 'pagamenti'}.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Mezzo di pagamento tracciabile
                          </label>
                          <select
                            value={mezzoTracciabile}
                            onChange={(e) =>
                              setMezzoTracciabile(e.target.value as MezzoTracciabileErogazione | '')
                            }
                            className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="">-- Generico (Banca / Bonifico / POS) --</option>
                            {(Object.keys(ETICHETTE_MEZZO_TRACCIABILE) as MezzoTracciabileErogazione[]).map(
                              (k) => (
                                <option key={k} value={k}>
                                  {ETICHETTE_MEZZO_TRACCIABILE[k]}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Riferimento transazione (CRO / TRN / Ricevuta POS)
                          </label>
                          <input
                            type="text"
                            value={riferimentoTransazione}
                            onChange={(e) => setRiferimentoTransazione(e.target.value)}
                            placeholder="es. CRO 123456789012 / Auth 9988"
                            className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {mostraBoxDonatore && (
                    <div className="p-3.5 rounded-lg border border-[#C6E5D6] bg-[#EDF7F2]/50 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-[#1B7A54]">
                            Dati donatore esterno (Ricevuta Art. 83 CTS)
                          </div>
                          <p className="text-[11px] text-[#526075]">
                            Facoltativi se il versamento è già associato a un socio nel passaggio 04.
                          </p>
                        </div>
                        {!socioId && !mostraCollegamenti && (
                          <button
                            type="button"
                            onClick={() => setMostraCollegamenti(true)}
                            className="text-xs font-semibold text-[#1B7A54] hover:underline cursor-pointer"
                          >
                            Apri 04. Collegamenti per associare un socio
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Nome / Ragione Sociale Donatore
                          </label>
                          <input
                            type="text"
                            value={donatoreNome}
                            onChange={(e) => setDonatoreNome(e.target.value)}
                            placeholder="es. Mario Rossi / Alfa S.r.l."
                            className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Codice Fiscale / P.IVA Donatore
                          </label>
                          <input
                            type="text"
                            value={donatoreCfPiva}
                            onChange={(e) => setDonatoreCfPiva(e.target.value)}
                            placeholder="es. RSSMRA80A01H501U o P.IVA"
                            className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono uppercase tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Indirizzo Donatore (opzionale)
                          </label>
                          <input
                            type="text"
                            value={donatoreIndirizzo}
                            onChange={(e) => setDonatoreIndirizzo(e.target.value)}
                            placeholder="Via, CAP, Comune (PR)"
                            className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* 04. COLLEGAMENTI OPERATIVI (COMPRIMIBILE) */}
            {tipo !== 'giroconto' && (
              <section className="border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setMostraCollegamenti((prev) => !prev)}
                  aria-expanded={mostraCollegamenti}
                  className="w-full min-h-[52px] px-4 py-3.5 md:px-6 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800 flex flex-wrap items-center gap-2">
                      <Link2 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                      <span>04. Collegamenti operativi (opzionali)</span>
                      {collegamentiAttiviCount > 0 && (
                        <span className="text-[11px] font-semibold normal-case tracking-normal text-blue-900 tabular-nums">
                          · {collegamentiAttiviCount} {collegamentiAttiviCount === 1 ? 'collegato' : 'collegati'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {tipo === 'uscita' && categoriaRunts === 'A.5'
                        ? 'Aperto per voce A.5: associare un socio attiva la verifica rimborso spese Art. 17 CTS (allegato obbligatorio).'
                        : 'Collega socio, riserva vincolata, rapporto/fornitore, tirocinio, evento o tag progetto.'}
                    </p>
                  </div>
                  <span className="shrink-0 text-slate-500 inline-flex items-center gap-1 text-xs font-semibold">
                    <span className="hidden sm:inline">{mostraCollegamenti ? 'Chiudi' : 'Espandi'}</span>
                    {mostraCollegamenti ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {mostraCollegamenti && (
                  <div className="px-4 pb-5 pt-1 md:px-6 space-y-5">
                    {/* Persona e vincolo */}
                    <div className="space-y-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Persona e vincolo di liquidità
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-sm">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            Associa Socio
                          </label>
                          <select
                            value={socioId}
                            onChange={(e) => setSocioId(e.target.value)}
                            className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                          >
                            <option value="">-- Nessun socio --</option>
                            {[...soci]
                              .sort((a, b) => a.cognome.localeCompare(b.cognome))
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.cognome} {s.nome} (#{s.numeroTessera})
                                </option>
                              ))}
                          </select>
                          {tipo === 'uscita' && categoriaRunts === 'A.5' && (
                            <p className="mt-1 text-[11px] text-amber-800 font-medium">
                              {socioId
                                ? 'Socio selezionato: allegato giustificativo obbligatorio nel passaggio 05.'
                                : 'Se selezioni un socio con voce A.5 dovrai allegare un giustificativo nel passaggio 05.'}
                            </p>
                          )}
                        </div>

                        {tipo === 'uscita' && riserveSelezionabiliUscita.length > 0 && (
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">
                              Imputa spesa su Riserva vincolata
                            </label>
                            <select
                              value={accantonamentoId}
                              onChange={(e) => setAccantonamentoId(e.target.value)}
                              className="w-full min-h-[42px] px-3 py-2 border border-amber-300 bg-amber-50/40 rounded-lg text-sm"
                            >
                              <option value="">-- Spesa ordinaria su liquidità libera --</option>
                              {riserveSelezionabiliUscita.map((d) => (
                                <option key={d.riserva.id} value={d.riserva.id}>
                                  {d.riserva.titolo} · Residuo: {formatEuro(d.residuoVincolato)} ({ETICHETTE_TIPOLOGIA_RISERVA[d.riserva.tipologia]})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Contesto, contratti e progetti */}
                    <div className="pt-4 border-t border-dashed border-slate-200 space-y-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Contesto, contratti e progetti
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-sm">
                        {rapporti.length > 0 && (
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">
                              Rapporto / Banca / Polizza / Progetto PA / Fornitore
                            </label>
                            <select
                              value={rapportoId}
                              onChange={(e) => setRapportoId(e.target.value)}
                              className="w-full min-h-[42px] px-3 py-2 border border-slate-300 bg-white rounded-lg text-sm"
                            >
                              <option value="">-- Nessun rapporto collegato --</option>
                              {rapporti
                                .filter((r) => r.stato !== 'chiuso' || r.id === rapportoId)
                                .sort((a, b) =>
                                  a.denominazioneControparte.localeCompare(b.denominazioneControparte)
                                )
                                .map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.denominazioneControparte} — {r.oggetto} ({ETICHETTE_CATEGORIA_RAPPORTO[r.categoria]}
                                    {r.cupCodice ? ` · CUP ${r.cupCodice}` : ''})
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}

                        {(tirocini.length > 0 || tirocinioId) && (
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">
                              Tirocinio — Indennità / Spesa dedicata
                            </label>
                            <select
                              value={tirocinioId}
                              onChange={(e) => setTirocinioId(e.target.value)}
                              className="w-full min-h-[42px] px-3 py-2 border border-slate-300 bg-white rounded-lg text-sm"
                            >
                              <option value="">-- Nessun tirocinio collegato --</option>
                              {tirocinioId && !tirocini.some((t) => t.id === tirocinioId) && (
                                <option value={tirocinioId}>
                                  [Tirocinio eliminato / ID orfano: {tirocinioId}]
                                </option>
                              )}
                              {tirocini
                                .filter(
                                  (t) =>
                                    (t.stato !== 'concluso' && t.stato !== 'interrotto') ||
                                    t.id === tirocinioId
                                )
                                .sort((a, b) => a.cognomeTirocinante.localeCompare(b.cognomeTirocinante))
                                .map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.cognomeTirocinante} {t.nomeTirocinante} ({t.tipo === 'curriculare' ? 'Curriculare' : 'Extracurriculare Puglia'} · {t.stato}
                                    {t.protocollo ? ` · ${t.protocollo}` : ''})
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}

                        {eventi.length > 0 && (
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">
                              Evento associativo
                            </label>
                            <select
                              value={eventoId}
                              onChange={(e) => setEventoId(e.target.value)}
                              className="w-full min-h-[42px] px-3 py-2 border border-slate-300 bg-white rounded-lg text-sm"
                            >
                              <option value="">-- Nessun evento collegato --</option>
                              {[...eventi]
                                .sort((a, b) => b.data.localeCompare(a.data))
                                .map((ev) => (
                                  <option key={ev.id} value={ev.id}>
                                    {ev.data} — {ev.titolo}
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            Tag Progetto / Iniziativa
                          </label>
                          <input
                            type="text"
                            list="tags-progetto-esistenti"
                            placeholder="es. Corso Teatro 2026, Festa Estate"
                            value={tagProgetto}
                            onChange={(e) => setTagProgetto(e.target.value)}
                            className="w-full min-h-[42px] px-3 py-2 border border-slate-300 bg-white rounded-lg text-sm"
                          />
                          <datalist id="tags-progetto-esistenti">
                            {tagsEsistenti.map((t) => (
                              <option key={t} value={t} />
                            ))}
                          </datalist>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* 05. ALLEGATI GIUSTIFICATIVI */}
            <section
              className={`px-4 py-5 md:px-6 border-t border-slate-200 space-y-3 ${
                mancaAllegatoObbligatorio ? 'bg-red-50/40' : ''
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex flex-wrap items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    <span>
                      {tipo === 'giroconto' ? '04.' : '05.'} Allegati giustificativi
                    </span>
                    {isRimborsoSocio ? (
                      <span className="text-red-700 normal-case tracking-normal font-semibold">
                        * Obbligatorio per rimborso socio Art. 17 CTS
                      </span>
                    ) : (
                      <span className="text-slate-400 normal-case tracking-normal font-normal">
                        (opzionali)
                      </span>
                    )}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Formati ammessi: jpg, jpeg, png (ottimizzati), pdf, txt, doc, docx, xls, xlsx, vcf. Fino a 700 KB offline (Base64); oltre 700 KB fino a 10 MB su Firebase Storage.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-white hover:bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" /> Allega file
                  <input
                    type="file"
                    multiple
                    accept={ACCEPT_ATTRIBUTO_INPUT}
                    onChange={handleAggiungiFiles}
                    className="hidden"
                  />
                </label>
              </div>

              {mancaAllegatoObbligatorio && (
                <div className="px-3 py-2 rounded-lg border border-red-200 bg-white text-xs text-red-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <span>
                    Allegato mancante: seleziona almeno una ricevuta o scontrino prima di salvare questo rimborso spese socio (voce A.5).
                  </span>
                </div>
              )}

              {allegatiEsistenti.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500">Allegati già salvati:</div>
                  {allegatiEsistenti.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-lg border border-blue-200 text-xs"
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apriScaricaGiustificativo(a);
                          } catch (err: any) {
                            notifica(err?.message || 'Errore apertura allegato.', 'error');
                          }
                        }}
                        className="truncate font-medium text-blue-800 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Paperclip className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{a.nomeFile}</span>
                        <span className="text-slate-500 font-normal font-mono tabular-nums">
                          ({formatDimensioneFile(a.dimensioneByte)})
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => rimuoviAllegatoEsistente(a)}
                        className="text-red-700 hover:bg-red-50 p-1.5 rounded cursor-pointer"
                        title="Rimuovi allegato"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {fileSelezionati.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500">Nuovi file pronti al salvataggio:</div>
                  {fileSelezionati.map((f, i) => (
                    <div
                      key={`${f.name}_${i}`}
                      className="flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                    >
                      <span className="truncate font-medium text-slate-800">
                        {f.name}{' '}
                        <span className="text-slate-500 font-normal font-mono tabular-nums">
                          ({formatDimensioneFile(f.size)})
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => rimuoviFileSelezionato(i)}
                        className="text-red-700 hover:bg-red-50 p-1.5 rounded cursor-pointer"
                        title="Rimuovi file selezionato"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* FOOTER RIEPILOGO & AZIONE PRIMARIA */}
            <div className="px-4 py-4 md:px-6 border-t border-slate-200 bg-slate-50/75 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="text-xs text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-bold text-slate-900">
                  {tipo === 'entrata'
                    ? 'Entrata'
                    : tipo === 'uscita'
                    ? 'Uscita'
                    : 'Giroconto'}
                </span>
                <span className="text-slate-400">·</span>
                <span>
                  {tipo === 'giroconto'
                    ? `${canale.toUpperCase()} → ${canaleDestinazione.toUpperCase()}`
                    : canale === 'banca'
                    ? 'Banca'
                    : 'Cassa'}
                </span>
                {tipo !== 'giroconto' && (
                  <>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {voceRuntsSelezionata.codice}
                    </span>
                  </>
                )}
                <span className="text-slate-400">·</span>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {importoValidoAnteprima ? formatEuro(importoNumericoAnteprima) : '€ —'}
                </span>
                <span className="text-slate-400">·</span>
                <span className="font-mono tabular-nums text-slate-600">
                  {protocollo.trim() || protocolloAnteprimaNuovo}
                </span>
                {allegatiTotaliCount > 0 && (
                  <>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 tabular-nums">
                      {allegatiTotaliCount} {allegatiTotaliCount === 1 ? 'allegato' : 'allegati'}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {movimentoInModifica && (
                  <button
                    type="button"
                    disabled={salvataggioInCorso}
                    onClick={resetForm}
                    className="min-h-[44px] px-4 py-2 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold rounded-lg text-sm cursor-pointer disabled:opacity-60"
                  >
                    Annulla Modifica
                  </button>
                )}
                <button
                  type="submit"
                  disabled={salvataggioInCorso}
                  className={`flex-1 md:flex-none min-h-[44px] px-6 py-2 text-white font-semibold rounded-lg text-sm transition cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                    tipo === 'giroconto'
                      ? 'bg-indigo-700 hover:bg-indigo-800'
                      : 'bg-blue-900 hover:bg-blue-800'
                  }`}
                >
                  {salvataggioInCorso
                    ? 'Salvataggio...'
                    : movimentoInModifica
                    ? 'Salva Modifiche'
                    : tipo === 'giroconto'
                    ? 'Registra Giroconto'
                    : 'Salva Movimento'}
                </button>
              </div>
            </div>
          </form>

          {/* FILTRI E EXPORT */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-sm">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Cerca P.2026_TE_0001, giroconto, riserva, causale, socio..."
                  value={ricerca}
                  onChange={(e) => setRicerca(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <Filter className="w-4 h-4 text-slate-400 hidden sm:block" />
              <select
                value={annoFiltro}
                onChange={(e) => setAnnoFiltro(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                {anniDisponibili.map((y) => (
                  <option key={y} value={y}>
                    Anno {y}
                  </option>
                ))}
                <option value="tutti">Tutti gli anni</option>
              </select>

              <select
                value={acronimoFiltro}
                onChange={(e) => setAcronimoFiltro(e.target.value as any)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="tutti">PR + TE</option>
                <option value="TE">Solo TE (Tesoreria)</option>
                <option value="PR">Solo PR (Presidente)</option>
              </select>

              <select
                value={canaleFiltro}
                onChange={(e) => setCanaleFiltro(e.target.value as any)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="tutti">Cassa + Banca</option>
                <option value="banca">Solo Banca</option>
                <option value="cassa">Solo Cassa</option>
              </select>

              <select
                value={tipoFiltro}
                onChange={(e) => setTipoFiltro(e.target.value as any)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="tutti">Tutti i movimenti</option>
                <option value="entrata">Solo Entrate</option>
                <option value="uscita">Solo Uscite</option>
                <option value="giroconto">Solo Giroconti</option>
              </select>

              {tagsEsistenti.length > 0 && (
                <select
                  value={tagFiltro}
                  onChange={(e) => setTagFiltro(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="tutti">Tutti i progetti</option>
                  {tagsEsistenti.map((t) => (
                    <option key={t} value={t}>
                      Progetto: {t}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              onClick={esportaPrimaNotaCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg font-medium text-slate-700 self-start lg:self-auto"
            >
              <Download className="w-4 h-4" /> Esporta CSV
            </button>
          </div>

          {/* REGISTRO MOVIMENTI */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                    <th className="py-3 px-4 font-bold">Data</th>
                    <th className="py-3 px-4 font-bold">Canale</th>
                    <th className="py-3 px-4 font-bold">Descrizione, Voce RUNTS &amp; Allegati</th>
                    <th className="py-3 px-4 font-bold text-right">Importo</th>
                    <th className="py-3 px-4 font-bold text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {movimentiFiltrati.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        Nessun movimento registrato per i filtri selezionati.
                      </td>
                    </tr>
                  ) : (
                    movimentiFiltrati.map((m) => {
                      const nomeSocio = getNomeSocio(m.socioId);
                      const titoloRiserva = getTitoloRiserva(m.accantonamentoId);
                      const isGiroconto = m.tipo === 'giroconto';
                      const destGiro = isGiroconto ? getCanaleDestinazioneGiroconto(m) : null;

                      return (
                        <tr key={m.id} className={isGiroconto ? 'hover:bg-indigo-50/40 bg-indigo-50/15' : 'hover:bg-slate-50'}>
                          <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{m.data}</td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {isGiroconto ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold uppercase bg-indigo-50 text-indigo-800 border border-indigo-200">
                                {m.canale} → {destGiro}
                              </span>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold uppercase ${
                                  m.canale === 'banca'
                                    ? 'bg-blue-50 text-blue-800'
                                    : 'bg-amber-50 text-amber-800'
                                }`}
                              >
                                {m.canale}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-2">
                              {m.protocollo && (
                                <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                                  {m.protocollo}
                                </span>
                              )}
                              {(m.richiestaRimborsoId || m.fatturaId || m.attoPresidenteId) && (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                                  Rif. Atto Origine
                                </span>
                              )}
                              <span className="font-semibold text-slate-800">{m.descrizione}</span>
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {isGiroconto ? (
                                <span className="text-indigo-700 font-medium">
                                  Giroconto interno Cassa ↔ Banca · Escluso dal Modello D RUNTS
                                </span>
                              ) : (
                                <>
                                  <span className="font-mono font-bold text-slate-700">[{m.categoriaRunts}]</span>{' '}
                                  {getLabelRunts(m.tipo, m.categoriaRunts).split(') ')[1]}
                                </>
                              )}
                            </div>
                            {(nomeSocio || titoloRiserva || m.numeroRicevuta || m.tagProgetto) && (
                              <div className="text-[11px] text-blue-700 mt-0.5 flex flex-wrap gap-x-2">
                                {nomeSocio && <span>Socio: {nomeSocio}</span>}
                                {m.tagProgetto && (
                                  <span className="text-[#1E3A6D] bg-[#EAF0F8] px-1.5 rounded font-semibold">
                                    #{m.tagProgetto}
                                  </span>
                                )}
                                {titoloRiserva && (
                                  <span className="text-amber-800 font-semibold">
                                    Riserva vincolata: {titoloRiserva}
                                  </span>
                                )}
                                {m.numeroRicevuta && <span>Rif: {m.numeroRicevuta}</span>}
                              </div>
                            )}
                            {m.allegati && m.allegati.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                {m.allegati.map((a) => (
                                  <button
                                    key={a.id}
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await apriScaricaGiustificativo(a);
                                      } catch (err: any) {
                                        notifica(err?.message || 'Errore apertura allegato.', 'error');
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer"
                                  >
                                    <Paperclip className="w-3 h-3" />
                                    <span>{a.nomeFile}</span>
                                    {a.storageProvider === 'firebase_storage' && (
                                      <span className="text-[9px] font-bold uppercase text-[#1E3A6D] bg-[#EAF0F8] px-1 rounded">
                                        Cloud
                                      </span>
                                    )}
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-bold whitespace-nowrap ${
                              isGiroconto
                                ? 'text-indigo-700'
                                : m.tipo === 'entrata'
                                ? 'text-emerald-700'
                                : 'text-red-700'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1">
                              {isGiroconto ? (
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              ) : m.tipo === 'entrata' ? (
                                <ArrowDownLeft className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              )}
                              {isGiroconto ? '⇄' : m.tipo === 'entrata' ? '+' : '-'} {formatEuro(m.importo)}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                            <button
                              type="button"
                              onClick={() => apriModifica(m)}
                              className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg inline-flex items-center"
                              title="Modifica movimento"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => eliminaMovimento(m)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg inline-flex items-center"
                              title="Elimina movimento"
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
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-600">
                Movimenti visualizzati: <strong>{movimentiFiltrati.length}</strong> · Entrate:{' '}
                <strong className="text-emerald-700">{formatEuro(flussiFiltrati.entrate)}</strong> · Uscite:{' '}
                <strong className="text-red-700">{formatEuro(flussiFiltrati.uscite)}</strong>
              </span>
              <BottoneStampa
                onClick={stampaElencoPrimaNota}
                title={`Stampa elenco Prima Nota (${annoFiltro}) in PDF A4 verticale`}
              />
            </div>
          </div>
        </>
      ) : (
        /* SEZIONE RISERVE DI LIQUIDITÀ & ACCANTONAMENTI VINCOLATI */
        <>
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Le <strong>Riserve di Liquidità / Accantonamenti Vincolati</strong> (es. quote 5 per mille, contributi su progetti finanziati, riserve statutarie) isolano la liquidità non spendibile liberamente senza creare movimenti fittizi nel Modello D RUNTS. Quando sostieni una spesa reale collegandola alla riserva in Prima Nota, il residuo vincolato viene scalato automaticamente.
            </span>
          </div>

          <form
            onSubmit={salvaRiserva}
            className={`bg-white p-4 md:p-5 rounded-xl border space-y-5 ${
              riservaInModifica ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h3 className="font-bold text-sm uppercase text-slate-700 flex items-center gap-2">
                <Vault className="w-4 h-4 text-amber-700" />
                {riservaInModifica
                  ? 'Modifica Riserva / Accantonamento Vincolato'
                  : 'Nuovo Accantonamento / Riserva di Liquidità'}
              </h3>
            </div>

            {/* 01. Identità & importo accantonato */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                01. Identità &amp; importo accantonato *
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
                <div className="md:col-span-3">
                  <label className="block text-xs font-bold text-slate-600 mb-1">Titolo Riserva / Progetto *</label>
                  <input
                    type="text"
                    required
                    placeholder="es. Quota 5 per mille 2025 / Bando Comune Inclusione"
                    value={risTitolo}
                    onChange={(e) => setRisTitolo(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Importo Accantonato (€) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={risImporto}
                    onChange={(e) => setRisImporto(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            {/* 02. Tipologia vincolo, custodia & origine 5x1000 */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                02. Tipologia vincolo, custodia &amp; origine 5x1000 *
              </div>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-sm">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-600 mb-1">Tipologia Vincolo *</label>
                  <select
                    value={risTipologia}
                    onChange={(e) => setRisTipologia(e.target.value as TipologiaRiserva)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(ETICHETTE_TIPOLOGIA_RISERVA).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Canale Custodia *</label>
                  <select
                    value={risCanale}
                    onChange={(e) => setRisCanale(e.target.value as CanaleContabile | 'entrambi')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="banca">Conto Banca</option>
                    <option value="cassa">Cassa Contanti</option>
                    <option value="entrambi">Misto (Cassa + Banca)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Data Costituzione *</label>
                  <input
                    type="date"
                    required
                    value={risDataCostituzione}
                    onChange={(e) => setRisDataCostituzione(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Scadenza Vincolo</label>
                  <input
                    type="date"
                    value={risDataScadenza}
                    onChange={(e) => setRisDataScadenza(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {risTipologia === '5_per_mille' && movimentiEntrataA5.length > 0 && (
                <div className="text-sm">
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Collega accredito 5x1000 origine in Prima Nota (voce A.5 — evita duplicazioni nel monitoraggio)
                  </label>
                  <select
                    value={risMovimentoOrigineId}
                    onChange={(e) => setRisMovimentoOrigineId(e.target.value)}
                    className="w-full px-3 py-2 border border-amber-300 bg-amber-50/40 rounded-lg text-xs"
                  >
                    <option value="">-- Nessun movimento A.5 collegato esplicitamente --</option>
                    {movimentiEntrataA5.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.data} · {m.protocollo ? `${m.protocollo} · ` : ''}{m.descrizione} ({formatEuro(m.importo)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* 03. Protocollo, atto di riferimento & note */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                03. Protocollo, atto di riferimento &amp; note
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Organo *</label>
                  <select
                    value={risOrgano}
                    onChange={(e) => setRisOrgano(e.target.value as OrganoEmittenteProtocollo)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                  >
                    <option value="TE">TE — Tesoreria</option>
                    <option value="PR">PR — Presidente</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Protocollo {riservaInModifica ? '' : '(Auto)'}
                  </label>
                  <input
                    type="text"
                    placeholder={protocolloAnteprimaRiserva}
                    value={risProtocollo}
                    onChange={(e) => setRisProtocollo(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-600 mb-1">Rif. Delibera / Atto / Bando</label>
                  <input
                    type="text"
                    placeholder="es. P.2026_CD_0002 / Bando 2026"
                    value={risRiferimentoAtto}
                    onChange={(e) => setRisRiferimentoAtto(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Note operative</label>
                <input
                  type="text"
                  placeholder="Dettagli vincolo o modalità rendicontazione..."
                  value={risNote}
                  onChange={(e) => setRisNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
              {riservaInModifica && (
                <button
                  type="button"
                  onClick={resetFormRiserva}
                  className="px-4 py-2 border border-slate-300 hover:bg-slate-50 rounded-lg text-sm font-semibold text-slate-700"
                >
                  Annulla Modifica
                </button>
              )}
              <button
                type="submit"
                disabled={salvaRiservaInCorso}
                className="w-full md:w-auto px-5 py-2 bg-blue-900 hover:bg-blue-800 text-white font-semibold rounded-lg text-sm transition disabled:opacity-60"
              >
                {salvaRiservaInCorso
                  ? 'Salvataggio...'
                  : riservaInModifica
                  ? 'Salva Modifiche'
                  : 'Accantona Riserva'}
              </button>
            </div>
          </form>

          {/* FILTRI E LISTA RISERVE */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-sm">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Cerca riserva per titolo, P.2026_TE_..., delibera, tipologia..."
                  value={ricercaRiserve}
                  onChange={(e) => setRicercaRiserve(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <select
                value={filtroStatoRiserve}
                onChange={(e) => setFiltroStatoRiserve(e.target.value as any)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-sm"
              >
                <option value="tutte">Tutte le riserve</option>
                <option value="attiva">Solo Attive</option>
                <option value="esaurita">Esaurite (spese)</option>
                <option value="svincolata">Svincolate manualmente</option>
              </select>
            </div>

            <div className="divide-y divide-slate-200">
              {riserveFiltrate.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  Nessuna riserva o accantonamento vincolato registrato per i filtri selezionati.
                </div>
              ) : (
                riserveFiltrate.map((d) => {
                  const r = d.riserva;
                  const pctUtilizzo =
                    r.importoAccantonato > 0
                      ? Math.min(100, Math.round(((r.importoAccantonato - d.residuoVincolato) / r.importoAccantonato) * 100))
                      : 100;

                  return (
                    <div key={r.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {r.protocollo && (
                            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                              {r.protocollo}
                            </span>
                          )}
                          <span className="font-bold text-slate-900 text-sm">{r.titolo}</span>
                          <span
                            className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded border ${
                              d.statoEffettivo === 'attiva'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : d.statoEffettivo === 'esaurita'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {d.statoEffettivo === 'attiva'
                              ? 'Vincolata'
                              : d.statoEffettivo === 'esaurita'
                              ? 'Utilizzata al 100%'
                              : 'Svincolata'}
                          </span>
                        </div>

                        <div className="text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>{ETICHETTE_TIPOLOGIA_RISERVA[r.tipologia]}</span>
                          <span>· Custodia: <strong className="uppercase">{r.canale}</strong></span>
                          <span>· Costituzione: <span className="font-mono">{r.dataCostituzione}</span></span>
                          {r.dataScadenzaVincolo && (
                            <span>· Scadenza: <span className="font-mono">{r.dataScadenzaVincolo}</span></span>
                          )}
                          {r.riferimentoAtto && <span>· Rif: {r.riferimentoAtto}</span>}
                        </div>

                        {r.note && <div className="text-xs text-slate-600">{r.note}</div>}

                        <div className="w-full max-w-md pt-1">
                          <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                d.statoEffettivo === 'esaurita' ? 'bg-emerald-600' : 'bg-amber-500'
                              }`}
                              style={{ width: `${pctUtilizzo}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between md:justify-end gap-4 shrink-0">
                        <div className="text-left md:text-right text-xs space-y-0.5">
                          <div className="text-slate-500">
                            Accantonato: <span className="font-mono font-semibold text-slate-800">{formatEuro(r.importoAccantonato)}</span>
                          </div>
                          {d.spesoCollegato > 0 && (
                            <div className="text-slate-500">
                              Rendicontato Prima Nota: <span className="font-mono text-red-700">- {formatEuro(d.spesoCollegato)}</span>
                            </div>
                          )}
                          {d.svincolatoManuale > 0 && (
                            <div className="text-slate-500">
                              Svincolo manuale: <span className="font-mono text-slate-700">- {formatEuro(d.svincolatoManuale)}</span>
                            </div>
                          )}
                          <div className="text-sm font-bold text-amber-800">
                            Residuo vincolato: <span className="font-mono">{formatEuro(d.residuoVincolato)}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {d.statoEffettivo === 'attiva' && d.residuoVincolato > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setRiservaSvincoloAperta({
                                  id: r.id,
                                  titolo: r.titolo,
                                  residuo: d.residuoVincolato,
                                  svincolatoAttuale: r.importoSvincolatoManuale || 0,
                                });
                                setImportoSvincoloInput(String(d.residuoVincolato));
                              }}
                              className="px-2.5 py-1.5 bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Svincola quota o libera riserva"
                            >
                              <Unlock className="w-3.5 h-3.5" /> Svincola
                            </button>
                          )}
                          {r.stato === 'svincolata' && (
                            <button
                              type="button"
                              onClick={() => riattivaRiserva(r)}
                              className="px-2.5 py-1.5 bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-800 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Ripristina vincolo"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Riattiva
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => apriModificaRiserva(r)}
                            className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg inline-flex items-center"
                            title="Modifica riserva"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => eliminaRiserva(r)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg inline-flex items-center"
                            title="Elimina riserva"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}

      {/* POPUP ESPLICATIVO VOCE MODELLO D RUNTS */}
      {mostraPopupRunts && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-3 sm:p-4 cursor-pointer"
          onClick={() => setMostraPopupRunts(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="runts-help-title"
        >
          <div
            className="bg-white w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 shadow-xl p-4 sm:p-5 space-y-3.5 sm:space-y-4 cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
                  <span className={tipo === 'entrata' ? 'text-emerald-700' : 'text-red-700'}>
                    {tipo === 'entrata' ? 'Entrata' : 'Uscita'}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-slate-500">{voceRuntsSelezionata.sezione}</span>
                </div>
                <h4 id="runts-help-title" className="text-base font-bold text-slate-900 leading-snug">
                  {voceRuntsSelezionata.label}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setMostraPopupRunts(false)}
                aria-label="Chiudi spiegazione"
                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1">
                <div className="text-xs font-bold uppercase tracking-wide text-blue-900 flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                  Cosa significa in parole semplici
                </div>
                <p className="text-sm leading-relaxed text-slate-800">
                  {voceRuntsSelezionata.spiegazione}
                </p>
              </div>

              <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3.5 space-y-1">
                <div className="text-xs font-bold uppercase tracking-wide text-amber-900 flex items-center gap-1.5">
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                  Esempio pratico
                </div>
                <p className="text-sm leading-relaxed text-amber-950">
                  {voceRuntsSelezionata.esempio}
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              <span className="text-xs text-slate-500">
                Seleziona un&apos;altra voce nel modulo per leggerne il significato.
              </span>
              <button
                type="button"
                onClick={() => setMostraPopupRunts(false)}
                className="w-full sm:w-auto px-4 py-2 min-h-[44px] sm:min-h-[40px] bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold rounded-lg transition cursor-pointer shrink-0"
              >
                Ho capito
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE SVINCOLO RISERVA */}
      {riservaSvincoloAperta && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-3 sm:p-4 cursor-pointer"
          onClick={() => setRiservaSvincoloAperta(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={confermaSvincoloManuale}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4 cursor-default"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
              <div>
                <div className="text-xs font-bold uppercase text-amber-800">Svincolo Riserva</div>
                <h4 className="font-bold text-sm text-slate-900">{riservaSvincoloAperta.titolo}</h4>
              </div>
              <button
                type="button"
                onClick={() => setRiservaSvincoloAperta(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <HeaderCardInfo
              infoTitolo="Come funziona lo svincolo riserva"
              infoTesto="Restituisce parte o tutto il residuo accantonato alla liquidità libera senza generare entrate/uscite sul Rendiconto per Cassa (Modello D RUNTS). Quando l'importo svincolato raggiunge il residuo, la riserva passa automaticamente allo stato 'svincolata'."
            >
              <div className="text-[11px] font-bold uppercase tracking-wide text-amber-800">
                Guida svincolo liquidità vincolata
              </div>
            </HeaderCardInfo>

            <p className="text-xs text-slate-600 leading-relaxed">
              Residuo vincolato disponibile: <strong>{formatEuro(riservaSvincoloAperta.residuo)}</strong>. Lo svincolo libera la liquidità senza creare uscite nel Modello D RUNTS.
            </p>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Importo da svincolare (€) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={riservaSvincoloAperta.residuo}
                required
                value={importoSvincoloInput}
                onChange={(e) => setImportoSvincoloInput(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRiservaSvincoloAperta(null)}
                className="px-4 py-2 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700"
              >
                Annulla
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white rounded-lg text-xs font-bold"
              >
                Conferma Svincolo
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}