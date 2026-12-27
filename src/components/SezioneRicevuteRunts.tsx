import { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  type AnagraficaEnte,
  type CategoriaBeneNatura,
  type ErogazioneNatura,
  type MovimentoPrimaNota,
  type RicevutaFiscale,
  type Socio,
  type TipoRicevutaFiscale,
} from '../types';
import { formatEuro, oggiLocaleIso, round2 } from '../utils/date';
import {
  ETICHETTE_CATEGORIA_NATURA,
  ETICHETTE_TIPO_RICEVUTA,
  SOGLIA_PERIZIA_NATURA_EUR,
  classificaMovimentoRicevuta,
  costruisciSnapshotRicevutaDaErogazioneNatura,
  costruisciSnapshotRicevutaDaMovimento,
  determinaSoggettoRicevuta,
  stampaRicevutaDaSnapshot,
} from '../utils/ricevute';
import { useDialog } from './DialogProvider';
import {
  AlertTriangle,
  Ban,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Gift,
  Plus,
  Printer,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { CardComprimibileInfo, HeaderCardInfo } from './ui/CardComprimibileInfo';

interface Props {
  annoBilancio: string;
  movimenti: MovimentoPrimaNota[];
  soci: Socio[];
  ricevuteFiscali: RicevutaFiscale[];
  erogazioniNatura: ErogazioneNatura[];
  anagraficaEnte: AnagraficaEnte | null;
  nomeAssociazione: string;
  cfAssociazione: string;
  controlloEsterno?: { aperto: boolean; onToggle: () => void };
}

type SubTab = 'prima_nota' | 'registro' | 'natura';
type FiltroCategoriaMov = 'tutti' | 'a4' | 'art17' | 'quote_entrate' | 'altre_uscite';
type FiltroStatoRegistro = 'tutte' | 'emessa' | 'annullata';
type PageSizeOption = 10 | 25 | 50 | 0; // 0 = Tutti

export default function SezioneRicevuteRunts({
  annoBilancio,
  movimenti,
  soci,
  ricevuteFiscali,
  erogazioniNatura,
  anagraficaEnte,
  nomeAssociazione,
  cfAssociazione,
  controlloEsterno,
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = oggiLocaleIso();

  const [subTab, setSubTab] = useState<SubTab>('prima_nota');
  const [operazioneInCorso, setOperazioneInCorso] = useState<string | null>(null);

  // Stato filtri & paginazione Tab 1 (Prima Nota)
  const [filtroCat, setFiltroCat] = useState<FiltroCategoriaMov>('tutti');
  const [ricercaMov, setRicercaMov] = useState('');
  const [pageSizeMov, setPageSizeMov] = useState<PageSizeOption>(10);
  const [paginaMov, setPaginaMov] = useState(1);

  // Stato filtri & paginazione Tab 2 (Registro immutabile)
  const [filtroStatoReg, setFiltroStatoReg] = useState<FiltroStatoRegistro>('tutte');
  const [filtroTipoReg, setFiltroTipoReg] = useState<TipoRicevutaFiscale | 'tutti'>('tutti');
  const [ricercaReg, setRicercaReg] = useState('');
  const [pageSizeReg, setPageSizeReg] = useState<PageSizeOption>(10);
  const [paginaReg, setPaginaReg] = useState(1);

  // Modale annullamento ricevuta (mantiene audit trail, mai hard delete)
  const [ricevutaDaAnnullare, setRicevutaDaAnnullare] = useState<RicevutaFiscale | null>(null);
  const [motivoAnnullamento, setMotivoAnnullamento] = useState('');

  // Stato CRUD Tab 3 (Erogazioni in Natura)
  const [mostraFormNatura, setMostraFormNatura] = useState(false);
  const [naturaInModifica, setNaturaInModifica] = useState<ErogazioneNatura | null>(null);
  const [natData, setNatData] = useState(oggi);
  const [natProtocollo, setNatProtocollo] = useState('');
  const [natDonatoreNome, setNatDonatoreNome] = useState('');
  const [natDonatoreCf, setNatDonatoreCf] = useState('');
  const [natDonatoreIndirizzo, setNatDonatoreIndirizzo] = useState('');
  const [natCategoria, setNatCategoria] = useState<CategoriaBeneNatura>('bene_nuovo');
  const [natDescrizione, setNatDescrizione] = useState('');
  const [natQuantita, setNatQuantita] = useState('');
  const [natValore, setNatValore] = useState('');
  const [natCriterio, setNatCriterio] = useState('Valore normale / listino di mercato');
  const [natPeriziaEstremi, setNatPeriziaEstremi] = useState('');
  const [natDichiarazioneOk, setNatDichiarazioneOk] = useState(false);
  const [natNote, setNatNote] = useState('');
  const [ricercaNat, setRicercaNat] = useState('');
  const [salvaNaturaInCorso, setSalvaNaturaInCorso] = useState(false);

  // Mappe ricevute attive per movimentoId e erogazioneNaturaId
  const ricevutaAttivaPerMovId = useMemo(() => {
    const map = new Map<string, RicevutaFiscale>();
    for (const r of ricevuteFiscali) {
      if (r.stato === 'emessa' && r.movimentoId) {
        map.set(r.movimentoId, r);
      }
    }
    return map;
  }, [ricevuteFiscali]);

  const ricevutaAttivaPerNaturaId = useMemo(() => {
    const map = new Map<string, RicevutaFiscale>();
    for (const r of ricevuteFiscali) {
      if (r.stato === 'emessa' && r.erogazioneNaturaId) {
        map.set(r.erogazioneNaturaId, r);
      }
    }
    return map;
  }, [ricevuteFiscali]);

  // Reset pagina 1 al cambio anno, filtro, ricerca o pageSize
  useEffect(() => {
    setPaginaMov(1);
  }, [annoBilancio, filtroCat, ricercaMov, pageSizeMov]);

  useEffect(() => {
    setPaginaReg(1);
  }, [annoBilancio, filtroStatoReg, filtroTipoReg, ricercaReg, pageSizeReg]);

  // Lista filtrata Tab 1 (senza cap .slice(0, 10))
  const movimentiFiltrati = useMemo(() => {
    const q = ricercaMov.trim().toLowerCase();
    return movimenti
      .filter((m) => m.data.startsWith(annoBilancio) && m.tipo !== 'giroconto')
      .filter((m) => {
        const cls = classificaMovimentoRicevuta(m);
        if (filtroCat === 'a4') return cls.isErogazioneA4;
        if (filtroCat === 'art17') return cls.isRimborsoArt17;
        if (filtroCat === 'quote_entrate') return m.tipo === 'entrata' && !cls.isErogazioneA4;
        if (filtroCat === 'altre_uscite') return m.tipo === 'uscita' && !cls.isRimborsoArt17;
        return true;
      })
      .filter((m) => {
        if (!q) return true;
        const sogg = determinaSoggettoRicevuta(m, soci);
        const ric = ricevutaAttivaPerMovId.get(m.id);
        const testo = [
          m.descrizione,
          m.protocollo,
          m.numeroRicevuta,
          m.categoriaRunts,
          m.donatoreNome,
          m.donatoreCfPiva,
          m.riferimentoTransazione,
          sogg.soggettoNome,
          sogg.soggettoCfPiva,
          ric?.numeroProgressivo,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return testo.includes(q);
      })
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [movimenti, annoBilancio, filtroCat, ricercaMov, soci, ricevutaAttivaPerMovId]);

  const totaleMov = movimentiFiltrati.length;
  const totalePagineMov = pageSizeMov === 0 ? 1 : Math.max(1, Math.ceil(totaleMov / pageSizeMov));
  const paginaMovEffettiva = Math.min(paginaMov, totalePagineMov);
  const startIdxMov = pageSizeMov === 0 ? 0 : (paginaMovEffettiva - 1) * pageSizeMov;
  const endIdxMov = pageSizeMov === 0 ? totaleMov : Math.min(totaleMov, startIdxMov + pageSizeMov);
  const movimentiPagina = useMemo(
    () => (pageSizeMov === 0 ? movimentiFiltrati : movimentiFiltrati.slice(startIdxMov, endIdxMov)),
    [movimentiFiltrati, pageSizeMov, startIdxMov, endIdxMov]
  );

  // Lista filtrata Tab 2 (Registro immutabile)
  const ricevuteAnno = useMemo(
    () =>
      ricevuteFiscali
        .filter((r) => String(r.anno) === annoBilancio || (r.dataOperazione || '').startsWith(annoBilancio))
        .sort((a, b) => (b.emessaIl || '').localeCompare(a.emessaIl || '')),
    [ricevuteFiscali, annoBilancio]
  );

  const statisticheRegistro = useMemo(() => {
    let attive = 0;
    let annullate = 0;
    let totArt83 = 0;
    let totArt17 = 0;
    let totNatura = 0;
    for (const r of ricevuteAnno) {
      if (r.stato === 'annullata') {
        annullate += 1;
        continue;
      }
      attive += 1;
      if (r.tipo === 'erogazione_art83') totArt83 += r.importo;
      if (r.tipo === 'rimborso_art17') totArt17 += r.importo;
      if (r.tipo === 'erogazione_natura_art83') totNatura += r.importo;
    }
    return { attive, annullate, totArt83, totArt17, totNatura };
  }, [ricevuteAnno]);

  const ricevuteFiltrate = useMemo(() => {
    const q = ricercaReg.trim().toLowerCase();
    return ricevuteAnno
      .filter((r) => (filtroStatoReg === 'tutte' ? true : r.stato === filtroStatoReg))
      .filter((r) => (filtroTipoReg === 'tutti' ? true : r.tipo === filtroTipoReg))
      .filter((r) => {
        if (!q) return true;
        const testo = [
          r.numeroProgressivo,
          r.soggettoNome,
          r.soggettoCfPiva,
          r.causale,
          r.protocolloOrigine,
          r.motivoAnnullamento,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return testo.includes(q);
      });
  }, [ricevuteAnno, filtroStatoReg, filtroTipoReg, ricercaReg]);

  const totaleReg = ricevuteFiltrate.length;
  const totalePagineReg = pageSizeReg === 0 ? 1 : Math.max(1, Math.ceil(totaleReg / pageSizeReg));
  const paginaRegEffettiva = Math.min(paginaReg, totalePagineReg);
  const startIdxReg = pageSizeReg === 0 ? 0 : (paginaRegEffettiva - 1) * pageSizeReg;
  const endIdxReg = pageSizeReg === 0 ? totaleReg : Math.min(totaleReg, startIdxReg + pageSizeReg);
  const ricevutePagina = useMemo(
    () => (pageSizeReg === 0 ? ricevuteFiltrate : ricevuteFiltrate.slice(startIdxReg, endIdxReg)),
    [ricevuteFiltrate, pageSizeReg, startIdxReg, endIdxReg]
  );

  // Lista Tab 3 (Erogazioni in Natura)
  const erogazioniNaturaFiltrate = useMemo(() => {
    const q = ricercaNat.trim().toLowerCase();
    return erogazioniNatura
      .filter((e) => (e.data || '').startsWith(annoBilancio))
      .filter((e) => {
        if (!q) return true;
        return [e.donatoreNome, e.donatoreCfPiva, e.descrizioneBene, e.protocollo, e.protocolloRicevuta]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  }, [erogazioniNatura, annoBilancio, ricercaNat]);

  const totaleValoreNaturaAnno = useMemo(
    () => round2(erogazioniNaturaFiltrate.reduce((acc, e) => acc + (e.valoreNormaleEur || 0), 0)),
    [erogazioniNaturaFiltrate]
  );

  // Emissione immutabile da movimento Prima Nota
  const emettiRicevutaDaMovimento = async (m: MovimentoPrimaNota) => {
    if (operazioneInCorso) return;
    const esistente = ricevutaAttivaPerMovId.get(m.id);
    if (esistente) {
      stampaRicevutaDaSnapshot(esistente, anagraficaEnte);
      return;
    }

    const cls = classificaMovimentoRicevuta(m);
    const sogg = determinaSoggettoRicevuta(m, soci);
    if (cls.tipo === 'erogazione_contanti') {
      notifica(
        'Attenzione: erogazione liberale in contanti (non detraibile/deducibile Art. 83 CTS). Emessa ricevuta semplice non fiscale.',
        'info'
      );
    } else if (
      cls.tipo === 'erogazione_art83' &&
      (!sogg.soggettoNome.trim() || !(sogg.soggettoCfPiva || '').trim())
    ) {
      notifica(
        'Avviso conformità Art. 83 CTS: nome o C.F./P.IVA del donatore mancanti. Il PDF includerà un avviso rosso in intestazione.',
        'info'
      );
    }

    setOperazioneInCorso(m.id);
    try {
      const snapshot = costruisciSnapshotRicevutaDaMovimento({
        movimento: m,
        soci,
        ricevuteEsistenti: ricevuteFiscali,
        anagraficaEnte,
        nomeEnteFallback: nomeAssociazione,
        cfEnteFallback: cfAssociazione,
      });
      const ref = await addDoc(collection(db, 'ricevute_fiscali'), snapshot);
      const saved: RicevutaFiscale = { id: ref.id, ...snapshot };
      stampaRicevutaDaSnapshot(saved, anagraficaEnte);
      notifica(`Ricevuta ${saved.numeroProgressivo} emessa e salvata nel registro immutabile.`, 'success');
    } catch (err: any) {
      notifica(err?.message || 'Errore durante emissione ricevuta fiscale.', 'error');
    } finally {
      setOperazioneInCorso(null);
    }
  };

  // Annullamento audit-safe (mai delete)
  const confermaAnnullamentoRicevuta = async () => {
    if (!ricevutaDaAnnullare || operazioneInCorso) return;
    const target = ricevutaDaAnnullare;
    setOperazioneInCorso(target.id);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'ricevute_fiscali', target.id), {
        stato: 'annullata',
        annullataIl: new Date().toISOString(),
        motivoAnnullamento: motivoAnnullamento.trim() || 'Annullamento richiesto dall\'operatore',
      });
      // Se era collegata a un'erogazione in natura, libera il riferimento attivo così può essere riemessa
      if (target.erogazioneNaturaId) {
        const er = erogazioniNatura.find((x) => x.id === target.erogazioneNaturaId);
        if (er && er.ricevutaId === target.id) {
          batch.update(doc(db, 'erogazioni_natura', er.id), {
            ricevutaId: null,
            protocolloRicevuta: null,
            aggiornatoIl: new Date().toISOString(),
          });
        }
      }
      await batch.commit();
      setRicevutaDaAnnullare(null);
      setMotivoAnnullamento('');
      notifica(`Ricevuta ${target.numeroProgressivo} annullata (conservata nel registro audit).`, 'info');
    } catch (err: any) {
      notifica(err?.message || 'Errore durante annullamento ricevuta.', 'error');
    } finally {
      setOperazioneInCorso(null);
    }
  };

  // CRUD Erogazioni in Natura
  const resetFormNatura = () => {
    setNaturaInModifica(null);
    setNatData(oggi);
    setNatProtocollo('');
    setNatDonatoreNome('');
    setNatDonatoreCf('');
    setNatDonatoreIndirizzo('');
    setNatCategoria('bene_nuovo');
    setNatDescrizione('');
    setNatQuantita('');
    setNatValore('');
    setNatCriterio('Valore normale / listino di mercato');
    setNatPeriziaEstremi('');
    setNatDichiarazioneOk(false);
    setNatNote('');
    setMostraFormNatura(false);
  };

  const apriModificaNatura = (e: ErogazioneNatura) => {
    setNaturaInModifica(e);
    setNatData(e.data);
    setNatProtocollo(e.protocollo || '');
    setNatDonatoreNome(e.donatoreNome);
    setNatDonatoreCf(e.donatoreCfPiva);
    setNatDonatoreIndirizzo(e.donatoreIndirizzo || '');
    setNatCategoria(e.categoriaBene);
    setNatDescrizione(e.descrizioneBene);
    setNatQuantita(e.quantita || '');
    setNatValore(String(e.valoreNormaleEur));
    setNatCriterio(e.criterioValutazione);
    setNatPeriziaEstremi(e.periziaEstremi || '');
    setNatDichiarazioneOk(Boolean(e.dichiarazioneDonatoreOk));
    setNatNote(e.note || '');
    setMostraFormNatura(true);
  };

  const valoreNumNatura = parseFloat((natValore || '').replace(',', '.'));
  const periziaRichiestaForm =
    (Number.isFinite(valoreNumNatura) && valoreNumNatura > SOGLIA_PERIZIA_NATURA_EUR) ||
    natCategoria === 'bene_immobile';

  const salvaErogazioneNatura = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (salvaNaturaInCorso) return;

    if (!natData || !/^\d{4}-\d{2}-\d{2}$/.test(natData)) {
      notifica('Inserisci una data valida (AAAA-MM-GG).', 'error');
      return;
    }
    if (!natDonatoreNome.trim() || !natDonatoreCf.trim()) {
      notifica('Nome/Ragione Sociale e Codice Fiscale/P.IVA del donatore sono obbligatori (D.M. 28/11/2019).', 'error');
      return;
    }
    if (!natDescrizione.trim() || !natCriterio.trim()) {
      notifica('Descrizione del bene/servizio e criterio di valutazione sono obbligatori.', 'error');
      return;
    }
    if (!Number.isFinite(valoreNumNatura) || valoreNumNatura <= 0) {
      notifica('Inserisci un valore normale positivo in euro.', 'error');
      return;
    }

    setSalvaNaturaInCorso(true);
    try {
      const payload = {
        protocollo: natProtocollo.trim() || null,
        data: natData,
        donatoreNome: natDonatoreNome.trim(),
        donatoreCfPiva: natDonatoreCf.trim().toUpperCase(),
        donatoreIndirizzo: natDonatoreIndirizzo.trim() || null,
        categoriaBene: natCategoria,
        descrizioneBene: natDescrizione.trim(),
        quantita: natQuantita.trim() || null,
        valoreNormaleEur: round2(valoreNumNatura),
        criterioValutazione: natCriterio.trim(),
        periziaGiurataRichiesta: periziaRichiestaForm,
        periziaEstremi: natPeriziaEstremi.trim() || null,
        dichiarazioneDonatoreOk: Boolean(natDichiarazioneOk),
        note: natNote.trim() || null,
        aggiornatoIl: new Date().toISOString(),
      };

      if (naturaInModifica) {
        await updateDoc(doc(db, 'erogazioni_natura', naturaInModifica.id), payload);
        notifica('Erogazione in natura aggiornata.', 'success');
      } else {
        await addDoc(collection(db, 'erogazioni_natura'), {
          ...payload,
          ricevutaId: null,
          protocolloRicevuta: null,
          creatoIl: new Date().toISOString(),
        });
        notifica('Erogazione in natura registrata (esclusa dai totali di cassa Modello D).', 'success');
      }
      if (periziaRichiestaForm && !natPeriziaEstremi.trim()) {
        notifica(
          `Nota normativa: valore superiore a ${formatEuro(SOGLIA_PERIZIA_NATURA_EUR)} o bene immobile — occorre acquisire perizia giurata.`,
          'info'
        );
      }
      resetFormNatura();
    } catch (err: any) {
      notifica(err?.message || 'Errore durante il salvataggio erogazione in natura.', 'error');
    } finally {
      setSalvaNaturaInCorso(false);
    }
  };

  const eliminaErogazioneNatura = async (er: ErogazioneNatura) => {
    const haRicevuta = ricevutaAttivaPerNaturaId.has(er.id);
    const ok = await conferma({
      titolo: 'Elimina erogazione in natura',
      messaggio: haRicevuta
        ? `Eliminare la scheda "${er.descrizioneBene}"? La ricevuta immutabile già emessa resterà comunque conservata nel Registro Ricevute Emesse per audit trail.`
        : `Eliminare definitivamente la scheda "${er.descrizioneBene}" di ${er.donatoreNome}?`,
      testoConferma: 'Elimina scheda',
      distruttiva: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'erogazioni_natura', er.id));
      notifica('Scheda erogazione in natura eliminata.', 'info');
    } catch (err: any) {
      notifica(err?.message || 'Errore durante eliminazione.', 'error');
    }
  };

  const emettiRicevutaNatura = async (er: ErogazioneNatura) => {
    if (operazioneInCorso) return;
    const esistente = ricevutaAttivaPerNaturaId.get(er.id);
    if (esistente) {
      stampaRicevutaDaSnapshot(esistente, anagraficaEnte);
      return;
    }

    if (er.periziaGiurataRichiesta && !(er.periziaEstremi || '').trim()) {
      notifica(
        `Avviso D.M. 28/11/2019: perizia giurata obbligatoria (> ${formatEuro(SOGLIA_PERIZIA_NATURA_EUR)} o immobile) non indicata. Il PDF riporterà un avviso.`,
        'info'
      );
    }
    if (!er.dichiarazioneDonatoreOk) {
      notifica(
        'Avviso D.M. 28/11/2019: dichiarazione scritta del donatore non ancora spuntata come acquisita.',
        'info'
      );
    }

    setOperazioneInCorso(er.id);
    try {
      const snapshot = costruisciSnapshotRicevutaDaErogazioneNatura({
        erogazione: er,
        ricevuteEsistenti: ricevuteFiscali,
        anagraficaEnte,
        nomeEnteFallback: nomeAssociazione,
        cfEnteFallback: cfAssociazione,
      });
      const nuovoRef = doc(collection(db, 'ricevute_fiscali'));
      const batch = writeBatch(db);
      batch.set(nuovoRef, snapshot);
      batch.update(doc(db, 'erogazioni_natura', er.id), {
        ricevutaId: nuovoRef.id,
        protocolloRicevuta: snapshot.numeroProgressivo,
        aggiornatoIl: new Date().toISOString(),
      });
      await batch.commit();
      const saved: RicevutaFiscale = { id: nuovoRef.id, ...snapshot };
      stampaRicevutaDaSnapshot(saved, anagraficaEnte);
      notifica(`Ricevuta in natura ${saved.numeroProgressivo} emessa e salvata.`, 'success');
    } catch (err: any) {
      notifica(err?.message || 'Errore durante emissione ricevuta in natura.', 'error');
    } finally {
      setOperazioneInCorso(null);
    }
  };

  return (
    <CardComprimibileInfo
      titolo={`Emissione Ricevute Fiscali & Registro Immutabile (${annoBilancio})`}
      icona={<Receipt className="w-4 h-4 text-[#1E3A6D]" />}
      badge={
        <span className="text-[11px] font-mono font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
          {ricevuteAnno.length} emesse · {erogazioniNaturaFiltrate.length} in natura
        </span>
      }
      infoTitolo="Ricevute Art. 83 / Art. 17 & In Natura"
      infoTesto="Emette snapshot immutabili in ricevute_fiscali (mai eliminabili, solo annullabili) con esenzione bollo Art. 82 c. 5 (>77,47 €), paginazione reale e tab separato erogazioni_natura (D.M. 28/11/2019, escluso da cassa Modello D)."
      controlloEsterno={controlloEsterno}
      apertoInizialmente={false}
      containerClassName="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
      headerClassName="bg-white hover:bg-slate-50"
      bodyClassName="p-5 border-t border-slate-100 space-y-4"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <p className="text-xs text-[#526075]">
          Snapshot immutabile su Firestore (<span className="font-mono">ricevute_fiscali</span>), esenzione bollo Art. 82 c. 5 CTS (&gt; 77,47 €) e gestione separata erogazioni in natura (D.M. 28/11/2019).
        </p>

        {/* SUB-TABS */}
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setSubTab('prima_nota')}
            className={`px-3 py-1.5 rounded-lg font-semibold border transition cursor-pointer ${
              subTab === 'prima_nota'
                ? 'bg-[#1E3A6D] text-white border-[#1E3A6D]'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Emissione da Prima Nota ({totaleMov})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('registro')}
            className={`px-3 py-1.5 rounded-lg font-semibold border transition cursor-pointer ${
              subTab === 'registro'
                ? 'bg-[#1E3A6D] text-white border-[#1E3A6D]'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Registro Emesse ({ricevuteAnno.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('natura')}
            className={`px-3 py-1.5 rounded-lg font-semibold border transition cursor-pointer inline-flex items-center gap-1 ${
              subTab === 'natura'
                ? 'bg-[#1B7A54] text-white border-[#1B7A54]'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            In Natura ({erogazioniNaturaFiltrate.length})
          </button>
        </div>
      </div>

      {/* TAB 1: EMISSIONE DA PRIMA NOTA */}
      {subTab === 'prima_nota' && (
        <div className="space-y-3">
          <div className="flex flex-col lg:flex-row gap-2 justify-between">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ['tutti', 'Tutti'],
                  ['a4', 'Erogazioni Liberali A.4'],
                  ['art17', 'Rimborsi Art. 17'],
                  ['quote_entrate', 'Quote & Altre Entrate'],
                  ['altre_uscite', 'Altre Uscite'],
                ] as [FiltroCategoriaMov, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFiltroCat(key)}
                  className={`px-2.5 py-1 rounded-md font-semibold border cursor-pointer ${
                    filtroCat === key
                      ? 'bg-[#EAF0F8] text-[#1E3A6D] border-[#C8D6EA]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ricercaMov}
                  onChange={(e) => setRicercaMov(e.target.value)}
                  placeholder="Cerca descrizione, socio, donatore, prot..."
                  className="w-full pl-8 pr-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <select
                value={pageSizeMov}
                onChange={(e) => setPageSizeMov(Number(e.target.value) as PageSizeOption)}
                className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                aria-label="Righe per pagina"
              >
                <option value={10}>10 / pag</option>
                <option value={25}>25 / pag</option>
                <option value={50}>50 / pag</option>
                <option value={0}>Tutti</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden text-xs">
            {movimentiPagina.length === 0 ? (
              <p className="text-slate-400 p-4 text-center">
                Nessun movimento trovato con i filtri correnti per l&apos;esercizio {annoBilancio} (i giroconti interni sono esclusi).
              </p>
            ) : (
              movimentiPagina.map((m) => {
                const cls = classificaMovimentoRicevuta(m);
                const sogg = determinaSoggettoRicevuta(m, soci);
                const ricAttiva = ricevutaAttivaPerMovId.get(m.id);
                const mancanoDatiA83 =
                  cls.tipo === 'erogazione_art83' &&
                  (!sogg.soggettoNome.trim() || !(sogg.soggettoCfPiva || '').trim());

                return (
                  <div
                    key={m.id}
                    className="p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-slate-500">{m.data}</span>
                        <span className="font-semibold text-slate-900">{m.descrizione}</span>
                        <span
                          className={`font-mono font-bold ${
                            m.tipo === 'entrata' ? 'text-[#1B7A54]' : 'text-[#A62639]'
                          }`}
                        >
                          {m.tipo === 'entrata' ? '+' : '-'}
                          {formatEuro(m.importo)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className={`px-2 py-0.5 rounded border font-semibold ${cls.badgeClasse}`}>
                          {cls.etichetta}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                          {m.categoriaRunts}
                        </span>
                        <span className="text-slate-500">
                          {sogg.soggettoNome ? `${sogg.soggettoNome}${sogg.soggettoCfPiva ? ` (${sogg.soggettoCfPiva})` : ''}` : 'Soggetto non indicato'}
                        </span>
                        {m.protocollo && (
                          <span className="font-mono text-slate-400">Prot. {m.protocollo}</span>
                        )}
                        {cls.esenteBolloArt82 && (
                          <span className="text-[#1E3A6D] font-semibold">Esente bollo Art. 82</span>
                        )}
                        {mancanoDatiA83 && (
                          <span className="inline-flex items-center gap-0.5 text-[#A62639] font-semibold">
                            <AlertTriangle className="w-3 h-3" />
                            CF/nome donatore mancante
                          </span>
                        )}
                        {ricAttiva && (
                          <span className="px-2 py-0.5 rounded bg-[#EDF7F2] border border-[#C6E5D6] text-[#1B7A54] font-mono font-bold">
                            Emessa: {ricAttiva.numeroProgressivo}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {ricAttiva ? (
                        <>
                          <button
                            type="button"
                            onClick={() => stampaRicevutaDaSnapshot(ricAttiva, anagraficaEnte)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#EAF0F8] hover:bg-[#D9E4F4] text-[#1E3A6D] rounded-lg font-semibold cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" /> Ristampa
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRicevutaDaAnnullare(ricAttiva);
                              setMotivoAnnullamento('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#FDF0F2] hover:bg-[#F9DDE2] text-[#A62639] rounded-lg font-semibold cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" /> Annulla
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={operazioneInCorso === m.id}
                          onClick={() => emettiRicevutaDaMovimento(m)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#1E3A6D] hover:bg-[#294982] disabled:opacity-50 text-white rounded-lg font-semibold cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          {operazioneInCorso === m.id ? 'Emissione...' : 'Emetti & Stampa'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {totaleMov > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="font-mono">
                {startIdxMov + 1}–{endIdxMov} di {totaleMov} movimenti
              </span>
              {pageSizeMov !== 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={paginaMovEffettiva <= 1}
                    onClick={() => setPaginaMov((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-0.5 px-2.5 py-1 border border-slate-300 rounded-md disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Prec
                  </button>
                  <span className="font-mono px-1">
                    {paginaMovEffettiva} / {totalePagineMov}
                  </span>
                  <button
                    type="button"
                    disabled={paginaMovEffettiva >= totalePagineMov}
                    onClick={() => setPaginaMov((p) => Math.min(totalePagineMov, p + 1))}
                    className="inline-flex items-center gap-0.5 px-2.5 py-1 border border-slate-300 rounded-md disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                  >
                    Succ <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: REGISTRO RICEVUTE EMESSE (IMMUTABILE) */}
      {subTab === 'registro' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-[#EDF7F2] border border-[#C6E5D6]">
              <div className="text-[11px] text-[#1B7A54]">Attive</div>
              <div className="font-mono font-bold text-[#1B7A54] text-sm">{statisticheRegistro.attive}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-[#FDF0F2] border border-[#F2C6CD]">
              <div className="text-[11px] text-[#A62639]">Annullate</div>
              <div className="font-mono font-bold text-[#A62639] text-sm">{statisticheRegistro.annullate}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-600">Art. 83 Denaro</div>
              <div className="font-mono font-bold text-slate-900">{formatEuro(statisticheRegistro.totArt83)}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-600">Rimborsi Art. 17</div>
              <div className="font-mono font-bold text-slate-900">{formatEuro(statisticheRegistro.totArt17)}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-600">In Natura (extra cassa)</div>
              <div className="font-mono font-bold text-slate-900">{formatEuro(statisticheRegistro.totNatura)}</div>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row gap-2 justify-between">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ['tutte', 'Tutte'],
                  ['emessa', 'Attive'],
                  ['annullata', 'Annullate'],
                ] as [FiltroStatoRegistro, string][]
              ).map(([st, lbl]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFiltroStatoReg(st)}
                  className={`px-2.5 py-1 rounded-md font-semibold border cursor-pointer ${
                    filtroStatoReg === st
                      ? 'bg-[#EAF0F8] text-[#1E3A6D] border-[#C8D6EA]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {lbl}
                </button>
              ))}
              <select
                value={filtroTipoReg}
                onChange={(e) => setFiltroTipoReg(e.target.value as TipoRicevutaFiscale | 'tutti')}
                className="px-2 py-1 border border-slate-300 rounded-md bg-white text-xs"
              >
                <option value="tutti">Tutti i tipi</option>
                {(Object.keys(ETICHETTE_TIPO_RICEVUTA) as TipoRicevutaFiscale[]).map((t) => (
                  <option key={t} value={t}>
                    {ETICHETTE_TIPO_RICEVUTA[t]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ricercaReg}
                  onChange={(e) => setRicercaReg(e.target.value)}
                  placeholder="Cerca N. ricevuta, soggetto, CF..."
                  className="w-full pl-8 pr-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <select
                value={pageSizeReg}
                onChange={(e) => setPageSizeReg(Number(e.target.value) as PageSizeOption)}
                className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
              >
                <option value={10}>10 / pag</option>
                <option value={25}>25 / pag</option>
                <option value={50}>50 / pag</option>
                <option value={0}>Tutti</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden text-xs">
            {ricevutePagina.length === 0 ? (
              <p className="text-slate-400 p-4 text-center">
                Nessuna ricevuta emessa per l&apos;esercizio {annoBilancio}. Usa il tab &ldquo;Emissione da Prima Nota&rdquo; o &ldquo;In Natura&rdquo;.
              </p>
            ) : (
              ricevutePagina.map((r) => (
                <div
                  key={r.id}
                  className={`p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 ${
                    r.stato === 'annullata' ? 'bg-[#FDF0F2]/35' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`font-mono font-bold px-2 py-0.5 rounded border ${
                          r.stato === 'annullata'
                            ? 'bg-[#FDF0F2] text-[#A62639] border-[#F2C6CD] line-through'
                            : 'bg-[#EAF0F8] text-[#1E3A6D] border-[#C8D6EA]'
                        }`}
                      >
                        {r.numeroProgressivo}
                      </span>
                      <span className="font-semibold text-slate-900">{r.causale}</span>
                      <span className="font-mono font-bold text-slate-800">{formatEuro(r.importo)}</span>
                      {r.stato === 'annullata' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#A62639] text-white text-[10px] font-bold uppercase">
                          Annullata
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                      <span>{ETICHETTE_TIPO_RICEVUTA[r.tipo]}</span>
                      <span>· Op.: {r.dataOperazione}</span>
                      <span>· Emessa: {r.emessaIl.slice(0, 10)}</span>
                      <span>
                        · {r.soggettoNome || 'Soggetto n/d'}
                        {r.soggettoCfPiva ? ` (${r.soggettoCfPiva})` : ''}
                      </span>
                      {r.motivoAnnullamento && (
                        <span className="text-[#A62639] font-medium">
                          · Motivo: {r.motivoAnnullamento}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => stampaRicevutaDaSnapshot(r, anagraficaEnte)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-[#EAF0F8] text-[#1E3A6D] rounded-lg font-semibold cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" /> Ristampa
                    </button>
                    {r.stato === 'emessa' && (
                      <button
                        type="button"
                        onClick={() => {
                          setRicevutaDaAnnullare(r);
                          setMotivoAnnullamento('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#FDF0F2] hover:bg-[#F9DDE2] text-[#A62639] rounded-lg font-semibold cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" /> Annulla
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {totaleReg > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="font-mono">
                {startIdxReg + 1}–{endIdxReg} di {totaleReg} ricevute
              </span>
              {pageSizeReg !== 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={paginaRegEffettiva <= 1}
                    onClick={() => setPaginaReg((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-0.5 px-2.5 py-1 border border-slate-300 rounded-md disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Prec
                  </button>
                  <span className="font-mono px-1">
                    {paginaRegEffettiva} / {totalePagineReg}
                  </span>
                  <button
                    type="button"
                    disabled={paginaRegEffettiva >= totalePagineReg}
                    onClick={() => setPaginaReg((p) => Math.min(totalePagineReg, p + 1))}
                    className="inline-flex items-center gap-0.5 px-2.5 py-1 border border-slate-300 rounded-md disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                  >
                    Succ <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-slate-500">
            Integrità audit trail: le ricevute emesse non sono eliminabili né modificabili nei valori. L&apos;annullamento marca <span className="font-mono">stato=&apos;annullata&apos;</span> senza riutilizzare il numero progressivo.
          </p>
        </div>
      )}

      {/* TAB 3: EROGAZIONI IN NATURA (ART. 83 CTS / D.M. 28/11/2019) */}
      {subTab === 'natura' && (
        <div className="space-y-3">
          <div className="p-3 rounded-lg border border-[#C6E5D6] bg-[#EDF7F2]/60 text-xs text-[#1B7A54] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <strong>Erogazioni liberali in natura (Art. 83 CTS — D.M. 28/11/2019):</strong> beni e servizi valutati al valore normale.
              <strong> Escluse dai totali per cassa del Modello D RUNTS.</strong> Perizia giurata obbligatoria oltre {formatEuro(SOGLIA_PERIZIA_NATURA_EUR)} o per beni immobili.
            </div>
            <span className="font-mono font-bold whitespace-nowrap">
              Tot. {annoBilancio}: {formatEuro(totaleValoreNaturaAnno)}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ricercaNat}
                onChange={(e) => setRicercaNat(e.target.value)}
                placeholder="Cerca donatore, bene, ricevuta..."
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (mostraFormNatura) {
                  resetFormNatura();
                } else {
                  setMostraFormNatura(true);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-[#1B7A54] hover:bg-[#166646] text-white rounded-lg text-xs font-semibold cursor-pointer"
            >
              {mostraFormNatura ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {mostraFormNatura ? 'Chiudi Modulo' : 'Nuova Erogazione in Natura'}
            </button>
          </div>

          {mostraFormNatura && (
            <form
              onSubmit={salvaErogazioneNatura}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-4 text-xs"
            >
              <div className="font-bold text-slate-800 border-b border-slate-200 pb-2">
                {naturaInModifica ? 'Modifica Erogazione in Natura' : 'Registra Erogazione in Natura'}
              </div>

              {/* 01. Donatore */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  01. Donatore *
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Donatore / Ragione Sociale *</label>
                    <input
                      type="text"
                      required
                      value={natDonatoreNome}
                      onChange={(e) => setNatDonatoreNome(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">C.F. / P.IVA Donatore *</label>
                    <input
                      type="text"
                      required
                      value={natDonatoreCf}
                      onChange={(e) => setNatDonatoreCf(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono uppercase"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Indirizzo Donatore</label>
                  <input
                    type="text"
                    value={natDonatoreIndirizzo}
                    onChange={(e) => setNatDonatoreIndirizzo(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              {/* 02. Bene o servizio */}
              <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  02. Bene o servizio *
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Categoria Bene *</label>
                    <select
                      value={natCategoria}
                      onChange={(e) => setNatCategoria(e.target.value as CategoriaBeneNatura)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    >
                      {(Object.keys(ETICHETTE_CATEGORIA_NATURA) as CategoriaBeneNatura[]).map((k) => (
                        <option key={k} value={k}>
                          {ETICHETTE_CATEGORIA_NATURA[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">Quantità (opz.)</label>
                    <input
                      type="text"
                      value={natQuantita}
                      onChange={(e) => setNatQuantita(e.target.value)}
                      placeholder="es. 3 PC portatili"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Descrizione Bene / Servizio *</label>
                  <input
                    type="text"
                    required
                    value={natDescrizione}
                    onChange={(e) => setNatDescrizione(e.target.value)}
                    placeholder="Modello, stato conservazione, marca..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              {/* 03. Valore & perizia D.M. 28/11/2019 */}
              <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    03. Valore &amp; perizia D.M. 28/11/2019 *
                  </span>
                  <span className="text-[11px] text-slate-500">Perizia obbligatoria oltre {formatEuro(SOGLIA_PERIZIA_NATURA_EUR)} o immobili</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Valore Normale (€) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={natValore}
                      onChange={(e) => setNatValore(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono text-right"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">Criterio di Valutazione *</label>
                    <input
                      type="text"
                      required
                      value={natCriterio}
                      onChange={(e) => setNatCriterio(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Estremi Perizia Giurata {periziaRichiestaForm ? '(OBBLIGATORIA)' : '(opzionale)'}
                  </label>
                  <input
                    type="text"
                    value={natPeriziaEstremi}
                    onChange={(e) => setNatPeriziaEstremi(e.target.value)}
                    placeholder="Perito, tribunale/notaio, data asseverazione"
                    className={`w-full px-2.5 py-1.5 border rounded-lg bg-white ${
                      periziaRichiestaForm ? 'border-[#A62639]' : 'border-slate-300'
                    }`}
                  />
                </div>

                {periziaRichiestaForm && (
                  <div className="p-2.5 rounded-lg border border-[#F2C6CD] bg-[#FDF0F2] text-[#A62639] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Perizia giurata di stima richiesta (valore normale superiore a {formatEuro(SOGLIA_PERIZIA_NATURA_EUR)} o bene immobile, art. 4 D.M. 28/11/2019).
                    </span>
                  </div>
                )}

                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={natDichiarazioneOk}
                    onChange={(e) => setNatDichiarazioneOk(e.target.checked)}
                  />
                  Dichiarazione scritta del donatore acquisita (D.M. 28/11/2019)
                </label>
              </div>

              {/* 04. Data, protocollo & note */}
              <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  04. Data, protocollo &amp; note
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Data *</label>
                    <input
                      type="date"
                      required
                      value={natData}
                      onChange={(e) => setNatData(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Protocollo (opz.)</label>
                    <input
                      type="text"
                      value={natProtocollo}
                      onChange={(e) => setNatProtocollo(e.target.value)}
                      placeholder="es. 001/2026-TE"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Note (opzionale)</label>
                    <input
                      type="text"
                      value={natNote}
                      onChange={(e) => setNatNote(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={resetFormNatura}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white hover:bg-slate-100 cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={salvaNaturaInCorso}
                  className="px-4 py-1.5 bg-[#1B7A54] hover:bg-[#166646] disabled:opacity-50 text-white rounded-lg font-semibold cursor-pointer"
                >
                  {salvaNaturaInCorso
                    ? 'Salvataggio...'
                    : naturaInModifica
                    ? 'Salva Modifiche'
                    : 'Registra Erogazione'}
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden text-xs">
            {erogazioniNaturaFiltrate.length === 0 ? (
              <p className="text-slate-400 p-4 text-center">
                Nessuna erogazione in natura registrata per l&apos;esercizio {annoBilancio}.
              </p>
            ) : (
              erogazioniNaturaFiltrate.map((er) => {
                const ricAttiva = ricevutaAttivaPerNaturaId.get(er.id);
                return (
                  <div
                    key={er.id}
                    className="p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-slate-500">{er.data}</span>
                        <span className="font-semibold text-slate-900">{er.descrizioneBene}</span>
                        <span className="font-mono font-bold text-[#1B7A54]">
                          {formatEuro(er.valoreNormaleEur)}
                        </span>
                        {ricAttiva && (
                          <span className="px-2 py-0.5 rounded bg-[#EDF7F2] border border-[#C6E5D6] text-[#1B7A54] font-mono font-bold">
                            {ricAttiva.numeroProgressivo}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                        <span>
                          {er.donatoreNome} ({er.donatoreCfPiva})
                        </span>
                        <span>· {ETICHETTE_CATEGORIA_NATURA[er.categoriaBene]}</span>
                        {er.periziaGiurataRichiesta && (
                          <span
                            className={`font-semibold ${
                              er.periziaEstremi ? 'text-[#1B7A54]' : 'text-[#A62639]'
                            }`}
                          >
                            · Perizia {er.periziaEstremi ? 'allegata' : 'OBBLIGATORIA mancante'}
                          </span>
                        )}
                        <span className={er.dichiarazioneDonatoreOk ? 'text-[#1B7A54]' : 'text-[#8A5D00]'}>
                          · Dichiarazione: {er.dichiarazioneDonatoreOk ? 'OK' : 'da acquisire'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {ricAttiva ? (
                        <>
                          <button
                            type="button"
                            onClick={() => stampaRicevutaDaSnapshot(ricAttiva, anagraficaEnte)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#EAF0F8] hover:bg-[#D9E4F4] text-[#1E3A6D] rounded-lg font-semibold cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" /> Ristampa
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRicevutaDaAnnullare(ricAttiva);
                              setMotivoAnnullamento('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#FDF0F2] hover:bg-[#F9DDE2] text-[#A62639] rounded-lg font-semibold cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" /> Annulla
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={operazioneInCorso === er.id}
                          onClick={() => emettiRicevutaNatura(er)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#1B7A54] hover:bg-[#166646] disabled:opacity-50 text-white rounded-lg font-semibold cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          {operazioneInCorso === er.id ? 'Emissione...' : 'Emetti Ricevuta Natura'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => apriModificaNatura(er)}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                        title="Modifica erogazione"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => eliminaErogazioneNatura(er)}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-[#FDF0F2] text-[#A62639] cursor-pointer"
                        title="Elimina scheda"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* MODALE ANNULLAMENTO RICEVUTA (audit trail) */}
      {ricevutaDaAnnullare && (
        <div
          className="fixed inset-0 bg-black/55 flex items-center justify-center p-4 z-50"
          onClick={() => setRicevutaDaAnnullare(null)}
        >
          <div
            className="bg-white rounded-xl max-w-md w-full p-5 shadow-xl border border-[#DDE3ED] space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-bold text-sm text-[#A62639]">
                Annulla Ricevuta {ricevutaDaAnnullare.numeroProgressivo}
              </h4>
              <button
                type="button"
                onClick={() => setRicevutaDaAnnullare(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <HeaderCardInfo
              infoTitolo="Perché non si elimina mai una ricevuta emessa"
              infoTesto="Per audit trail e conformità fiscale (Art. 83 CTS), le ricevute in ricevute_fiscali sono immutabili e non eliminabili. L'annullamento imposta stato 'annullata' preservando data, importo e numero progressivo; se collegata a un'erogazione in natura, libera in batch il riferimento così potrai riemetterla con nuovo numero."
            >
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#A62639]">
                Guida annullamento audit-safe
              </div>
            </HeaderCardInfo>
            <p className="text-xs text-[#526075]">
              La ricevuta resterà nel registro immutabile con stato <strong>annullata</strong> per preservare la numerazione cronologica. Dopo l&apos;annullamento potrai emettere una nuova ricevuta aggiornata con un nuovo numero progressivo.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Motivo annullamento (opzionale)
              </label>
              <input
                type="text"
                value={motivoAnnullamento}
                onChange={(e) => setMotivoAnnullamento(e.target.value)}
                placeholder="es. Correzione C.F. donatore / causale errata"
                maxLength={500}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRicevutaDaAnnullare(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Chiudi
              </button>
              <button
                type="button"
                disabled={operazioneInCorso === ricevutaDaAnnullare.id}
                onClick={confermaAnnullamentoRicevuta}
                className="px-4 py-1.5 bg-[#A62639] hover:bg-[#8C1F2F] disabled:opacity-50 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Conferma Annullamento
              </button>
            </div>
          </div>
        </div>
      )}
    </CardComprimibileInfo>
  );
}
