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
  HelpCircle, Lightbulb, Vault, AlertTriangle, Unlock, CheckCircle2, Info
} from 'lucide-react';
import { BarraDistribuzione, PALETTE_RIPOSANTE } from './ui/GraficiAssociativi';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';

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

      <GuidaModulo
        titolo="Come usare Prima Nota, Giroconti e Riserve Vincolate"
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
            className={`bg-white p-4 md:p-5 rounded-xl border space-y-4 ${
              movimentoInModifica
                ? 'border-blue-500 ring-2 ring-blue-100'
                : tipo === 'giroconto'
                ? 'border-indigo-300'
                : 'border-slate-200'
            }`}
          >
            <HeaderCardInfo
              infoTitolo="Registrazione Movimento Prima Nota"
              infoTesto="Inserisci data reale di incasso/pagamento, canale (Cassa/Banca) e voce Modello D RUNTS. Se selezioni A.4/A.2/C.1 (erogazioni liberali) si abilitano i campi donatore e tracciabilità richiesti per le ricevute fiscali Art. 83."
            >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h3 className="font-bold text-sm uppercase text-slate-700 flex items-center gap-2">
                {movimentoInModifica ? (
                  <>
                    <Edit2 className="w-4 h-4 text-blue-800" />
                    {tipo === 'giroconto' ? 'Modifica Giroconto Interno' : 'Modifica Movimento in Prima Nota'}
                  </>
                ) : tipo === 'giroconto' ? (
                  <>
                    <ArrowLeftRight className="w-4 h-4 text-indigo-700" /> Giroconto Interno Cassa ↔ Banca
                  </>
                ) : (
                  <>
                    <PlusCircle className="w-4 h-4 text-blue-800" /> Registra Movimento in Prima Nota
                  </>
                )}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {movimentoInModifica && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-2.5 py-1 border border-slate-300 hover:bg-slate-50 rounded-md text-xs font-semibold text-slate-700"
                  >
                    Annulla Modifica
                  </button>
                )}
                <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => handleCambioTipo('entrata')}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                      tipo === 'entrata' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    + ENTRATA
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCambioTipo('uscita')}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                      tipo === 'uscita' ? 'bg-red-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    - USCITA
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCambioTipo('giroconto')}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                      tipo === 'giroconto' ? 'bg-indigo-700 text-white' : 'text-slate-600'
                    }`}
                  >
                    ⇄ GIROCONTO
                  </button>
                </div>
              </div>
            </div>
            </HeaderCardInfo>

            <div className="grid grid-cols-1 md:grid-cols-6 gap-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Emanato da *</label>
                <select
                  value={organoEmittente}
                  onChange={(e) => setOrganoEmittente(e.target.value as OrganoEmittenteProtocollo)}
                  disabled={Boolean(
                    movimentoInModifica?.richiestaRimborsoId ||
                      movimentoInModifica?.fatturaId ||
                      movimentoInModifica?.attoPresidenteId
                  )}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-xs disabled:bg-slate-100"
                >
                  <option value="TE">TE — Tesoreria</option>
                  <option value="PR">PR — Presidente</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Protocollo {movimentoInModifica ? '' : '(Auto)'}
                </label>
                <input
                  type="text"
                  placeholder={protocolloAnteprimaNuovo}
                  value={protocollo}
                  onChange={(e) => setProtocollo(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                  title="Lascia vuoto per assegnazione automatica P.XXXX_TE/PR_NNNN"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Data *</label>
                <input
                  type="date"
                  required
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {tipo === 'giroconto' ? 'Da Canale (Origine) *' : 'Canale *'}
                </label>
                <select
                  value={canale}
                  onChange={(e) => handleCambioCanaleOrigine(e.target.value as CanaleContabile)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="banca">Banca / Bonifico / POS</option>
                  <option value="cassa">Cassa Contanti</option>
                </select>
              </div>

              {tipo === 'giroconto' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    A Canale (Destinazione) *
                  </label>
                  <select
                    value={canaleDestinazione}
                    onChange={(e) => setCanaleDestinazione(e.target.value as CanaleContabile)}
                    className="w-full px-3 py-2 border border-indigo-300 rounded-lg bg-indigo-50/40 font-semibold"
                  >
                    <option value="banca">Banca / Bonifico / POS</option>
                    <option value="cassa">Cassa Contanti</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">N. Ricevuta / Rif.</label>
                  <input
                    type="text"
                    placeholder="es. RIC-01/2026"
                    value={numeroRicevuta}
                    onChange={(e) => setNumeroRicevuta(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Importo (€) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={importo}
                  onChange={(e) => setImporto(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold"
                />
              </div>
            </div>

            {tipo === 'giroconto' ? (
              <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2">
                  <Info className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Giroconto Interno ({canale.toUpperCase()} → {canaleDestinazione.toUpperCase()}):</strong>{' '}
                    sposta fondi tra Cassa e Banca mantenendo invariata la liquidità totale ed è <strong>escluso automaticamente</strong> dai totali Entrate/Uscite del Modello D RUNTS.
                  </span>
                </div>
                <div className="w-full sm:w-56 shrink-0">
                  <input
                    type="text"
                    placeholder="Rif. distinte / prelievo (opz.)"
                    value={numeroRicevuta}
                    onChange={(e) => setNumeroRicevuta(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-indigo-200 rounded-lg bg-white text-xs"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Voce Rendiconto Modello D RUNTS *
                  </label>
                  <div className="flex items-stretch gap-2">
                    <select
                      value={categoriaRunts}
                      onChange={(e) => setCategoriaRunts(e.target.value)}
                      className="min-w-0 flex-1 min-h-[44px] sm:min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg bg-white"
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
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] sm:min-h-[40px] border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-900 rounded-lg text-xs font-bold transition cursor-pointer"
                    >
                      <HelpCircle className="w-4 h-4 shrink-0" />
                      <span>Spiegazione</span>
                    </button>
                  </div>
                  {guidaFiscaleCorrente && (
                    <div
                      className={`mt-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] flex flex-wrap items-center gap-x-2 gap-y-0.5 ${guidaFiscaleCorrente.classeBadge}`}
                    >
                      <span className="font-bold">{guidaFiscaleCorrente.etichettaBreve}</span>
                      <span className="opacity-90">· Doc: {guidaFiscaleCorrente.documentoSuggerito}</span>
                    </div>
                  )}
                  {tipo === 'entrata' && categoriaRunts === 'A.4' && canale === 'cassa' && (
                    <div className="mt-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-[11px] font-medium flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                      <span>
                        <strong>Attenzione Art. 83 CTS:</strong> le erogazioni liberali incassate in <strong>cassa contanti</strong> non sono tracciabili e <strong>non danno diritto a detrazione/deduzione fiscale</strong>. Usa il canale Banca/POS per emettere ricevuta Art. 83.
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Associa Socio (Opzionale)</label>
                  <select
                    value={socioId}
                    onChange={(e) => setSocioId(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg bg-white"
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
                </div>

                {(categoriaRunts === 'A.4' || (tipo === 'entrata' && canale === 'banca')) && (
                  <div className="md:col-span-3 p-3 rounded-xl border border-[#C6E5D6] bg-[#EDF7F2]/55 space-y-2.5">
                    <div className="text-xs font-bold text-[#1B7A54] flex flex-wrap items-center justify-between gap-2">
                      <span>Dati Donatore Esterno &amp; Tracciabilità Pagamento (Ricevuta Art. 83 CTS)</span>
                      <span className="text-[11px] font-normal text-[#526075]">
                        Facoltativi se già associato a un socio; consigliati per erogazioni da terzi.
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Nome / Ragione Sociale Donatore
                        </label>
                        <input
                          type="text"
                          value={donatoreNome}
                          onChange={(e) => setDonatoreNome(e.target.value)}
                          placeholder="es. Mario Rossi / Alfa S.r.l."
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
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
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono uppercase"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Indirizzo Donatore (Opzionale)
                        </label>
                        <input
                          type="text"
                          value={donatoreIndirizzo}
                          onChange={(e) => setDonatoreIndirizzo(e.target.value)}
                          placeholder="Via, CAP, Comune (PR)"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                    {canale === 'banca' && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Mezzo di Pagamento Tracciabile
                          </label>
                          <select
                            value={mezzoTracciabile}
                            onChange={(e) =>
                              setMezzoTracciabile(e.target.value as MezzoTracciabileErogazione | '')
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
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
                            Riferimento Transazione (CRO / TRN / Ricevuta POS)
                          </label>
                          <input
                            type="text"
                            value={riferimentoTransazione}
                            onChange={(e) => setRiferimentoTransazione(e.target.value)}
                            placeholder="es. CRO 123456789012 / Auth 9988"
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {tipo === 'uscita' && riserveSelezionabiliUscita.length > 0 && (
                  <div className="md:col-span-3">
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Imputa Spesa su Riserva / Accantonamento Vincolato (Opzionale — scala residuo vincolato)
                    </label>
                    <select
                      value={accantonamentoId}
                      onChange={(e) => setAccantonamentoId(e.target.value)}
                      className="w-full px-3 py-2 border border-amber-300 bg-amber-50/40 rounded-lg text-sm"
                    >
                      <option value="">-- Spesa ordinaria su liquidità libera (nessun vincolo) --</option>
                      {riserveSelezionabiliUscita.map((d) => (
                        <option key={d.riserva.id} value={d.riserva.id}>
                          {d.riserva.titolo} · Residuo vincolato: {formatEuro(d.residuoVincolato)} ({ETICHETTE_TIPOLOGIA_RISERVA[d.riserva.tipologia]})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {rapporti.length > 0 && (
                  <div className="md:col-span-3">
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Collega Rapporto / Banca / Polizza / Progetto PA / Fornitore (Opzionale)
                    </label>
                    <select
                      value={rapportoId}
                      onChange={(e) => setRapportoId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 bg-white rounded-lg text-sm"
                    >
                      <option value="">-- Nessun rapporto istituzionale o fornitore collegato --</option>
                      {rapporti
                        .filter((r) => r.stato !== 'chiuso' || r.id === rapportoId)
                        .sort((a, b) => a.denominazioneControparte.localeCompare(b.denominazioneControparte))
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
                  <div className="md:col-span-3">
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Collega Tirocinio — Indennità / Spesa dedicata (Opzionale)
                    </label>
                    <select
                      value={tirocinioId}
                      onChange={(e) => setTirocinioId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 bg-white rounded-lg text-sm"
                    >
                      <option value="">-- Nessun tirocinio collegato --</option>
                      {tirocinioId && !tirocini.some((t) => t.id === tirocinioId) && (
                        <option value={tirocinioId}>
                          [Tirocinio eliminato / ID orfano: {tirocinioId}]
                        </option>
                      )}
                      {tirocini
                        .filter((t) => t.stato !== 'concluso' && t.stato !== 'interrotto' || t.id === tirocinioId)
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

                {/* Sprint 24: Tag Progetto / Evento */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Tag Progetto / Iniziativa (Opzionale)
                  </label>
                  <input
                    type="text"
                    list="tags-progetto-esistenti"
                    placeholder="es. Corso Teatro 2026, Festa Estate"
                    value={tagProgetto}
                    onChange={(e) => setTagProgetto(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 bg-white rounded-lg text-sm"
                  />
                  <datalist id="tags-progetto-esistenti">
                    {tagsEsistenti.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </div>

                {eventi.length > 0 && (
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Collega Evento Associativo (Opzionale)
                    </label>
                    <select
                      value={eventoId}
                      onChange={(e) => setEventoId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 bg-white rounded-lg text-sm"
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
              </div>
            )}

            {/* ALLEGATI GIUSTIFICATIVI */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-slate-600" />
                    Allegati Giustificativi{' '}
                    {isRimborsoSocio ? (
                      <span className="text-red-600">* (Obbligatori per rimborso spese socio Art. 17 CTS)</span>
                    ) : (
                      <span className="text-slate-400 font-normal">(Opzionali)</span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Formati ammessi: jpg, jpeg, png (ottimizzati), pdf, txt, doc, docx, xls, xlsx, vcf. Fino a 700 KB salvati offline (Base64); oltre 700 KB fino a 10 MB su Firebase Storage.
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> Allega Giustificativo
                  <input
                    type="file"
                    multiple
                    accept={ACCEPT_ATTRIBUTO_INPUT}
                    onChange={handleAggiungiFiles}
                    className="hidden"
                  />
                </label>
              </div>

              {allegatiEsistenti.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-500">Allegati già salvati:</div>
                  {allegatiEsistenti.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between bg-white px-2.5 py-1 rounded border border-blue-200 text-xs"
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
                        className="truncate font-medium text-blue-800 hover:underline inline-flex items-center gap-1"
                      >
                        <Paperclip className="w-3 h-3 shrink-0" />
                        <span className="truncate">{a.nomeFile}</span>
                        <span className="text-slate-400 font-normal">({formatDimensioneFile(a.dimensioneByte)})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => rimuoviAllegatoEsistente(a)}
                        className="text-red-600 hover:bg-red-50 p-1 rounded"
                        title="Rimuovi allegato"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {fileSelezionati.length > 0 && (
                <div className="space-y-1">
                  {fileSelezionati.map((f, i) => (
                    <div
                      key={`${f.name}_${i}`}
                      className="flex items-center justify-between bg-white px-2.5 py-1 rounded border border-slate-200 text-xs"
                    >
                      <span className="truncate font-medium text-slate-800">
                        {f.name}{' '}
                        <span className="text-slate-400 font-normal">({formatDimensioneFile(f.size)})</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => rimuoviFileSelezionato(i)}
                        className="text-red-600 hover:bg-red-50 p-1 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col md:flex-row gap-3 items-end">
              <div className="flex-1 w-full">
                <label className="block text-xs font-bold text-slate-600 mb-1">Causale / Descrizione *</label>
                <input
                  type="text"
                  required
                  placeholder={
                    tipo === 'giroconto'
                      ? 'es. Versamento contanti su conto corrente bancario / Prelievo fondo cassa'
                      : 'es. Quota associativa 2026 / Acquisto materiale didattico / Erogazione liberale'
                  }
                  value={descrizione}
                  onChange={(e) => setDescrizione(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex gap-2 w-full md:w-auto">
                {movimentoInModifica && (
                  <button
                    type="button"
                    disabled={salvataggioInCorso}
                    onClick={resetForm}
                    className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded-lg text-sm"
                  >
                    Annulla
                  </button>
                )}
                <button
                  type="submit"
                  disabled={salvataggioInCorso}
                  className={`flex-1 md:w-auto px-6 py-2 text-white font-semibold rounded-lg text-sm transition disabled:opacity-60 ${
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
            className={`bg-white p-4 md:p-5 rounded-xl border space-y-4 ${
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
              {riservaInModifica && (
                <button
                  type="button"
                  onClick={resetFormRiserva}
                  className="px-2.5 py-1 border border-slate-300 hover:bg-slate-50 rounded-md text-xs font-semibold text-slate-700"
                >
                  Annulla Modifica
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-sm">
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

            <div className="flex flex-col md:flex-row gap-3 items-end">
              <div className="w-full md:w-72">
                <label className="block text-xs font-bold text-slate-600 mb-1">Rif. Delibera / Atto / Bando</label>
                <input
                  type="text"
                  placeholder="es. P.2026_CD_0002 / Bando 2026"
                  value={risRiferimentoAtto}
                  onChange={(e) => setRisRiferimentoAtto(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex-1 w-full">
                <label className="block text-xs font-bold text-slate-600 mb-1">Note operative</label>
                <input
                  type="text"
                  placeholder="Dettagli vincolo o modalità rendicontazione..."
                  value={risNote}
                  onChange={(e) => setRisNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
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