import React, { useState, useMemo } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import { oggiLocaleIso, round2 } from '../utils/date';
import {
  generaNumeroProtocollo,
  formatEuro,
  matchRicercaProtocollo,
  parseProtocollo,
} from '../utils/protocollo';
import {
  ACCEPT_ATTRIBUTO_INPUT,
  validaFileGiustificativo,
  salvaGiustificativoFirestore,
  apriScaricaGiustificativo,
  eliminaGiustificativoFirestore,
  formatDimensioneFile,
} from '../utils/allegatiStorage';
import {
  LIMITE_AUTOCERT_GIORNO,
  LIMITE_AUTOCERT_MESE,
  TARIFFA_KM_PRUDENZIALE_DEFAULT,
  calcolaPlafondRimborsiSocio,
} from '../utils/rimborsi';
import { calcolaEtichettaAnnoMese, escapeHtml, stampaDocumentoHtml } from '../utils/stampa';
import {
  type Socio,
  type EventoAssocia,
  type RichiestaRimborsoSpese,
  type VoceSpesaRimborso,
  type TipologiaSpesaRimborso,
  type StatoRichiestaRimborso,
  type AllegatoDocumento,
  type OrganoEmittenteProtocollo,
  type VerbaleConsiglio,
} from '../types';
import { useDialog } from './DialogProvider';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';
import { BottoneStampa } from './ui/BottoneStampa';
import {
  ReceiptText,
  Plus,
  Trash2,
  CheckCircle2,
  Paperclip,
  Upload,
  AlertTriangle,
  X,
  ExternalLink,
  FileCheck2,
  Edit2,
  Search,
  ShieldCheck,
  ShieldAlert,
  HelpCircle,
  Car,
} from 'lucide-react';

interface Props {
  rimborsi: RichiestaRimborsoSpese[];
  soci: Socio[];
  eventi: EventoAssocia[];
  protocolliEsistenti: string[];
  verbConsigli?: VerbaleConsiglio[];
}

const LABELS_TIPOLOGIA: Record<TipologiaSpesaRimborso, string> = {
  viaggio_trasporto: 'Viaggio e trasporto pubblico (treno, bus, taxi, aereo)',
  chilometrico_mezzo_proprio: 'Rimborso chilometrico mezzo proprio / pedaggi / parcheggi',
  vitto_alloggio: 'Vitto e alloggio in missione / trasferta autorizzata',
  materiale_didattico_consumo: 'Materiale didattico, laboratoriale e di consumo',
  postale_cancelleria: 'Spese postali, marche da bollo, cancelleria e stampe',
  altro_autorizzato: 'Altra spesa viva preventivamente autorizzata dal CD',
};

const LABELS_STATO: Record<StatoRichiestaRimborso, { label: string; cls: string }> = {
  bozza: { label: 'Bozza', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  presentata: { label: 'Presentata', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  approvata: { label: 'Approvata', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  liquidata: { label: 'Liquidata (Prima Nota)', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  respinta: { label: 'Respinta', cls: 'bg-red-50 text-red-800 border-red-200' },
};

export default function ModuloRimborsiSpese({
  rimborsi,
  soci,
  eventi,
  protocolliEsistenti,
  verbConsigli = [],
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = oggiLocaleIso();
  const annoCorrente = oggi.slice(0, 4);

  const [filtroStato, setFiltroStato] = useState<'tutti' | StatoRichiestaRimborso>('tutti');
  const [filtroAnno, setFiltroAnno] = useState<string>('tutti');
  const [filtroAcronimo, setFiltroAcronimo] = useState<'tutti' | OrganoEmittenteProtocollo>('tutti');
  const [ricerca, setRicerca] = useState('');
  const [mostraGuidaNormativa, setMostraGuidaNormativa] = useState(false);

  const [modaleAperta, setModaleAperta] = useState(false);
  const [salvataggioInCorso, setSalvataggioInCorso] = useState(false);
  const [richiestaInModifica, setRichiestaInModifica] = useState<RichiestaRimborsoSpese | null>(null);

  // Stato form richiesta rimborso
  const [organoEmittente, setOrganoEmittente] = useState<OrganoEmittenteProtocollo>('TE');
  const [protocollo, setProtocollo] = useState('');
  const [socioId, setSocioId] = useState('');
  const [qualificaRichiedente, setQualificaRichiedente] =
    useState<RichiestaRimborsoSpese['qualificaRichiedente']>('volontario');
  const [dataRichiesta, setDataRichiesta] = useState(oggi);
  const [eventoId, setEventoId] = useState('');
  const [attivitaOEventoRiferimento, setAttivitaOEventoRiferimento] = useState('');
  const [deliberaAutorizzazioneRif, setDeliberaAutorizzazioneRif] = useState('');
  const [modalitaErogazionePreferita, setModalitaErogazionePreferita] =
    useState<'bonifico' | 'cassa'>('bonifico');
  const [ibanAccredito, setIbanAccredito] = useState('');
  const [intestatarioConto, setIntestatarioConto] = useState('');
  const [note, setNote] = useState('');

  const [vociSpesa, setVociSpesa] = useState<VoceSpesaRimborso[]>([
    {
      id: `v_${Date.now()}`,
      dataSpesa: oggi,
      tipologia: 'materiale_didattico_consumo',
      descrizione: '',
      numeroDocumento: '',
      importo: 0,
      modalitaGiustificazione: 'documentata',
    },
  ]);

  const [allegatiEsistenti, setAllegatiEsistenti] = useState<AllegatoDocumento[]>([]);
  const [allegatiDaRimuovere, setAllegatiDaRimuovere] = useState<AllegatoDocumento[]>([]);
  const [fileSelezionati, setFileSelezionati] = useState<File[]>([]);

  // Modale liquidazione -> Prima Nota
  const [richiestaDaLiquidare, setRichiestaDaLiquidare] = useState<RichiestaRimborsoSpese | null>(null);
  const [canaleLiquidazione, setCanaleLiquidazione] = useState<'banca' | 'cassa'>('banca');
  const [dataLiquidazione, setDataLiquidazione] = useState(oggi);
  const [categoriaRuntsLiquidazione, setCategoriaRuntsLiquidazione] = useState<'A.5' | 'E.2'>('A.5');
  const [liquidazioneInCorso, setLiquidazioneInCorso] = useState(false);

  // Elenco delibere CD disponibili per collegamento rapido
  const delibereDisponibili = useMemo(() => {
    const elenco: { chiave: string; label: string }[] = [];
    for (const vc of verbConsigli) {
      for (const del of vc.delibere || []) {
        if (del.esito === 'respinta') continue;
        const rif = `${del.protocollo ? `${del.protocollo} — ` : ''}${del.numero} (${vc.dataSeduta}): ${del.oggetto}`;
        elenco.push({
          chiave: `${vc.id}_${del.id}`,
          label: rif,
        });
      }
    }
    return elenco;
  }, [verbConsigli]);

  const socioSelezionato = useMemo(
    () => soci.find((s) => s.id === socioId),
    [soci, socioId]
  );

  // Calcolo live cumulativo (storico + bozza corrente) per socio/volontario
  const plafondSocio = useMemo(
    () =>
      calcolaPlafondRimborsiSocio({
        socio: socioSelezionato,
        socioId,
        richiesteEsistenti: rimborsi,
        vociBozza: vociSpesa,
        richiestaInModificaId: richiestaInModifica?.id || null,
        dataRichiesta,
      }),
    [socioSelezionato, socioId, rimborsi, vociSpesa, richiestaInModifica, dataRichiesta]
  );

  const autocertificazioneAmmessa =
    qualificaRichiedente === 'volontario' && Boolean(socioSelezionato?.isVolontario);

  // KPI riepilogativi modulo
  const kpiModulo = useMemo(() => {
    let totAnnoDoc = 0;
    let totAnnoAuto = 0;
    let daValutareOLiquidareCount = 0;
    let daLiquidareImporto = 0;

    for (const r of rimborsi) {
      if (r.stato === 'respinta') continue;
      if (r.dataRichiesta?.startsWith(annoCorrente)) {
        totAnnoDoc += Number(r.totaleDocumentato) || 0;
        totAnnoAuto += Number(r.totaleAutocertificato) || 0;
      }
      if (r.stato === 'presentata' || r.stato === 'approvata') {
        daValutareOLiquidareCount += 1;
        daLiquidareImporto += Number(r.totaleRimborso) || 0;
      }
    }

    return {
      totAnnoDoc: round2(totAnnoDoc),
      totAnnoAuto: round2(totAnnoAuto),
      totAnnoGenerale: round2(totAnnoDoc + totAnnoAuto),
      daValutareOLiquidareCount,
      daLiquidareImporto: round2(daLiquidareImporto),
    };
  }, [rimborsi, annoCorrente]);

  const apriNuovaRichiesta = () => {
    setRichiestaInModifica(null);
    setOrganoEmittente('TE');
    setProtocollo(generaNumeroProtocollo(oggi, protocolliEsistenti, 'TE'));
    setSocioId('');
    setQualificaRichiedente('volontario');
    setDataRichiesta(oggi);
    setEventoId('');
    setAttivitaOEventoRiferimento('');
    setDeliberaAutorizzazioneRif('');
    setModalitaErogazionePreferita('bonifico');
    setIbanAccredito('');
    setIntestatarioConto('');
    setNote('');
    setVociSpesa([
      {
        id: `v_${Date.now()}`,
        dataSpesa: oggi,
        tipologia: 'materiale_didattico_consumo',
        descrizione: '',
        numeroDocumento: '',
        importo: 0,
        modalitaGiustificazione: 'documentata',
      },
    ]);
    setAllegatiEsistenti([]);
    setAllegatiDaRimuovere([]);
    setFileSelezionati([]);
    setModaleAperta(true);
  };

  const handleCambioOrganoNuovo = (nuovoOrgano: OrganoEmittenteProtocollo) => {
    setOrganoEmittente(nuovoOrgano);
    if (!richiestaInModifica) {
      setProtocollo(generaNumeroProtocollo(dataRichiesta, protocolliEsistenti, nuovoOrgano));
    }
  };

  const apriModificaRichiesta = (r: RichiestaRimborsoSpese) => {
    const acrParsed = parseProtocollo(r.protocollo).acronimo;
    const org: OrganoEmittenteProtocollo =
      r.organoEmittente || (acrParsed === 'PR' ? 'PR' : 'TE');
    setRichiestaInModifica(r);
    setOrganoEmittente(org);
    setProtocollo(r.protocollo);
    setSocioId(r.socioId);
    setQualificaRichiedente(r.qualificaRichiedente);
    setDataRichiesta(r.dataRichiesta);
    setEventoId(r.eventoId || '');
    setAttivitaOEventoRiferimento(r.attivitaOEventoRiferimento);
    setDeliberaAutorizzazioneRif(r.deliberaAutorizzazioneRif || '');
    setModalitaErogazionePreferita(r.modalitaErogazionePreferita);
    setIbanAccredito(r.ibanAccredito || '');
    setIntestatarioConto(r.intestatarioConto || '');
    setNote(r.note || '');
    setVociSpesa(
      r.vociSpesa?.length
        ? r.vociSpesa.map((v) => ({ ...v }))
        : [
            {
              id: `v_${Date.now()}`,
              dataSpesa: oggi,
              tipologia: 'materiale_didattico_consumo',
              descrizione: '',
              numeroDocumento: '',
              importo: 0,
              modalitaGiustificazione: 'documentata',
            },
          ]
    );
    setAllegatiEsistenti(r.allegati || []);
    setAllegatiDaRimuovere([]);
    setFileSelezionati([]);
    setModaleAperta(true);
  };

  const handleSelezionaSocio = (id: string) => {
    setSocioId(id);
    const s = soci.find((item) => item.id === id);
    if (s) {
      setIntestatarioConto(`${s.nome} ${s.cognome}`);
      const nuovaQualifica = s.isVolontario ? 'volontario' : 'socio';
      setQualificaRichiedente(nuovaQualifica);
      if (!s.isVolontario) {
        setVociSpesa((prev) =>
          prev.map((v) =>
            v.modalitaGiustificazione === 'autocertificata_art17_c4'
              ? { ...v, modalitaGiustificazione: 'documentata' }
              : v
          )
        );
      }
    }
  };

  const handleCambioQualifica = (nuovaQualifica: RichiestaRimborsoSpese['qualificaRichiedente']) => {
    setQualificaRichiedente(nuovaQualifica);
    if (nuovaQualifica !== 'volontario') {
      setVociSpesa((prev) =>
        prev.map((v) =>
          v.modalitaGiustificazione === 'autocertificata_art17_c4'
            ? { ...v, modalitaGiustificazione: 'documentata' }
            : v
        )
      );
    }
  };

  const handleSelezionaEvento = (id: string) => {
    setEventoId(id);
    const ev = eventi.find((e) => e.id === id);
    if (ev && !attivitaOEventoRiferimento.trim()) {
      setAttivitaOEventoRiferimento(`${ev.titolo} (${ev.data} - ${ev.luogo})`);
    }
  };

  const aggiungiRigaSpesa = () => {
    setVociSpesa((prev) => [
      ...prev,
      {
        id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        dataSpesa: dataRichiesta || oggi,
        tipologia: 'materiale_didattico_consumo',
        descrizione: '',
        numeroDocumento: '',
        importo: 0,
        modalitaGiustificazione: 'documentata',
      },
    ]);
  };

  const aggiornaRigaSpesa = <K extends keyof VoceSpesaRimborso>(
    id: string,
    campo: K,
    valore: VoceSpesaRimborso[K]
  ) => {
    setVociSpesa((prev) =>
      prev.map((v) => {
        if (v.id !== id) return v;
        const aggiornata: VoceSpesaRimborso = { ...v, [campo]: valore };

        if (campo === 'tipologia' && valore === 'chilometrico_mezzo_proprio') {
          aggiornata.tariffaKm = aggiornata.tariffaKm ?? TARIFFA_KM_PRUDENZIALE_DEFAULT;
        }

        if (
          (campo === 'kmPercorsi' || campo === 'tariffaKm') &&
          aggiornata.tipologia === 'chilometrico_mezzo_proprio'
        ) {
          const km = Number(aggiornata.kmPercorsi) || 0;
          const tar = Number(aggiornata.tariffaKm ?? TARIFFA_KM_PRUDENZIALE_DEFAULT) || 0;
          if (km > 0 && tar > 0) {
            aggiornata.importo = round2(km * tar);
          }
        }
        return aggiornata;
      })
    );
  };

  const rimuoviRigaSpesa = (id: string) => {
    if (vociSpesa.length <= 1) return;
    setVociSpesa((prev) => prev.filter((v) => v.id !== id));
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

  const salvaRichiesta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvataggioInCorso) return;

    if (!socioId) {
      notifica('Seleziona il socio o volontario richiedente.', 'error');
      return;
    }
    if (!attivitaOEventoRiferimento.trim()) {
      notifica("Indica l'attività o l'evento istituzionale di riferimento.", 'error');
      return;
    }
    if (plafondSocio.bozzaTotale <= 0) {
      notifica('Inserisci almeno una voce di spesa con importo superiore a zero.', 'error');
      return;
    }

    if (plafondSocio.bozzaAutocertificato > 0) {
      if (!autocertificazioneAmmessa) {
        notifica(
          "Art. 17 c. 4 D.Lgs. 117/2017: l'autocertificazione (10 €/gg, 150 €/mese) è riservata esclusivamente ai Volontari iscritti al Registro Volontari. I soci non volontari possono chiedere solo rimborsi analitici documentati.",
          'error'
        );
        return;
      }
      if (!deliberaAutorizzazioneRif.trim()) {
        notifica(
          'Art. 17 c. 4 CTS richiede una Delibera preventiva del Consiglio Direttivo per le spese autocertificate: indica o seleziona la delibera autorizzativa.',
          'error'
        );
        return;
      }
    }

    if (plafondSocio.superaLimiteGiornalieroCumulativo) {
      const g = plafondSocio.giorniViolazione[0];
      notifica(
        `Limite cumulativo giornaliero Art. 17 c. 4 superato il ${g.chiave}: già presenti ${formatEuro(g.storico)} + bozza ${formatEuro(g.bozza)} = ${formatEuro(g.totale)} (max ${formatEuro(LIMITE_AUTOCERT_GIORNO)}/giorno).`,
        'error'
      );
      return;
    }

    if (plafondSocio.superaLimiteMensileCumulativo) {
      const m = plafondSocio.mesiViolazione[0];
      notifica(
        `Limite cumulativo mensile Art. 17 c. 4 superato per ${m.chiave}: già presenti ${formatEuro(m.storico)} + bozza ${formatEuro(m.bozza)} = ${formatEuro(m.totale)} (max ${formatEuro(LIMITE_AUTOCERT_MESE)}/mese).`,
        'error'
      );
      return;
    }

    if (
      plafondSocio.bozzaDocumentato > 0 &&
      allegatiEsistenti.length + fileSelezionati.length === 0
    ) {
      notifica(
        'Hai inserito spese documentate: è obbligatorio allegare almeno un giustificativo (jpg, jpeg, png, txt, doc, docx, xls, xlsx, vcf, pdf).',
        'error'
      );
      return;
    }

    // Validazione analitica chilometri se impostata tipologia chilometrica con km/tratta parziali
    for (const v of vociSpesa) {
      if (v.tipologia === 'chilometrico_mezzo_proprio') {
        if ((v.kmPercorsi || 0) > 0 && !v.tratta?.trim()) {
          notifica('Per i rimborsi chilometrici analitici indica anche la tratta (Da → A).', 'error');
          return;
        }
      }
    }

    setSalvataggioInCorso(true);
    try {
      const allegatiCaricati: AllegatoDocumento[] =
        fileSelezionati.length > 0
          ? await Promise.all(
              fileSelezionati.map((f) => salvaGiustificativoFirestore(f, 'rimborsi_spese'))
            )
          : [];

      const allegatiFinali = [...allegatiEsistenti, ...allegatiCaricati];
      const prot =
        protocollo.trim() ||
        generaNumeroProtocollo(dataRichiesta, protocolliEsistenti, organoEmittente);

      const basePayload = {
        protocollo: prot,
        organoEmittente,
        socioId,
        qualificaRichiedente,
        dataRichiesta,
        attivitaOEventoRiferimento: attivitaOEventoRiferimento.trim(),
        eventoId: eventoId || null,
        deliberaAutorizzazioneRif: deliberaAutorizzazioneRif.trim() || null,
        vociSpesa: vociSpesa.map((v) => {
          const isKm = v.tipologia === 'chilometrico_mezzo_proprio';
          const docLabel =
            v.numeroDocumento?.trim() ||
            (isKm && v.tratta?.trim() ? `${v.tratta.trim()} (${v.kmPercorsi || 0} km)` : '');
          return {
            id: v.id,
            dataSpesa: v.dataSpesa,
            tipologia: v.tipologia,
            descrizione: v.descrizione.trim(),
            numeroDocumento: docLabel,
            importo: round2(Number(v.importo) || 0),
            modalitaGiustificazione: v.modalitaGiustificazione,
            kmPercorsi: isKm && v.kmPercorsi ? round2(Number(v.kmPercorsi)) : null,
            tariffaKm: isKm && v.tariffaKm ? round2(Number(v.tariffaKm)) : null,
            tratta: isKm && v.tratta?.trim() ? v.tratta.trim() : null,
            veicoloTarga: isKm && v.veicoloTarga?.trim() ? v.veicoloTarga.trim().toUpperCase() : null,
          };
        }),
        totaleDocumentato: plafondSocio.bozzaDocumentato,
        totaleAutocertificato: plafondSocio.bozzaAutocertificato,
        totaleRimborso: plafondSocio.bozzaTotale,
        modalitaErogazionePreferita,
        ibanAccredito:
          modalitaErogazionePreferita === 'bonifico' ? ibanAccredito.trim().toUpperCase() : '',
        intestatarioConto:
          modalitaErogazionePreferita === 'bonifico' ? intestatarioConto.trim() : '',
        allegati: allegatiFinali,
        note: note.trim(),
      };

      if (richiestaInModifica) {
        if (richiestaInModifica.stato === 'liquidata' || richiestaInModifica.movimentoPrimaNotaId) {
          // Protegge allineamento con Prima Nota: consente solo aggiornamento note/IBAN senza alterare importi/protocollo/richiedente
          await updateDoc(doc(db, 'rimborsi_spese', richiestaInModifica.id), {
            note: note.trim(),
            deliberaAutorizzazioneRif: deliberaAutorizzazioneRif.trim() || null,
          });
          notifica(
            `Richiesta già liquidata (${richiestaInModifica.protocollo}): aggiornate solo note/delibera per preservare la coerenza con la Prima Nota.`,
            'info'
          );
          setModaleAperta(false);
          return;
        }
        await updateDoc(doc(db, 'rimborsi_spese', richiestaInModifica.id), basePayload);
        if (allegatiDaRimuovere.length > 0 && !richiestaInModifica.movimentoPrimaNotaId) {
          await Promise.allSettled(
            allegatiDaRimuovere.map((a) => eliminaGiustificativoFirestore(a.allegatoDocId))
          );
        }
        notifica(`Richiesta ${prot} aggiornata.`, 'success');
      } else {
        await addDoc(collection(db, 'rimborsi_spese'), {
          ...basePayload,
          stato: 'presentata',
        });
        notifica(`Richiesta ${prot} salvata.`, 'success');
      }

      setModaleAperta(false);
    } catch (err: any) {
      notifica(err?.message || 'Errore durante il salvataggio degli allegati o della richiesta.', 'error');
    } finally {
      setSalvataggioInCorso(false);
    }
  };

  const aggiornaStato = async (r: RichiestaRimborsoSpese, nuovoStato: StatoRichiestaRimborso) => {
    try {
      const patch: Record<string, any> = { stato: nuovoStato };
      if (nuovoStato === 'approvata') patch.dataApprovazione = oggi;
      await updateDoc(doc(db, 'rimborsi_spese', r.id), patch);
      notifica(`Richiesta ${r.protocollo} impostata su "${nuovoStato}".`, 'success');
    } catch (err: any) {
      notifica(err?.message || 'Errore aggiornamento stato richiesta.', 'error');
    }
  };

  const apriModaleLiquidazione = (r: RichiestaRimborsoSpese) => {
    setRichiestaDaLiquidare(r);
    setCanaleLiquidazione(r.modalitaErogazionePreferita === 'cassa' ? 'cassa' : 'banca');
    setDataLiquidazione(oggi);
    setCategoriaRuntsLiquidazione(
      r.qualificaRichiedente === 'componente_organo_sociale' ? 'E.2' : 'A.5'
    );
  };

  const confermaLiquidazioneInPrimaNota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!richiestaDaLiquidare || liquidazioneInCorso) return;
    if (richiestaDaLiquidare.stato === 'liquidata' || richiestaDaLiquidare.movimentoPrimaNotaId) {
      notifica('Richiesta già liquidata in Prima Nota.', 'error');
      setRichiestaDaLiquidare(null);
      return;
    }

    setLiquidazioneInCorso(true);
    try {
      const socio = soci.find((s) => s.id === richiestaDaLiquidare.socioId);
      const nomeSocio = socio ? `${socio.cognome} ${socio.nome}` : 'Socio/Volontario';
      const acrOrigine =
        richiestaDaLiquidare.organoEmittente ||
        (parseProtocollo(richiestaDaLiquidare.protocollo).acronimo === 'PR' ? 'PR' : 'TE');

      const batch = writeBatch(db);
      const movRef = doc(collection(db, 'primanota'));
      batch.set(movRef, {
        protocollo: richiestaDaLiquidare.protocollo,
        organoEmittente: acrOrigine,
        data: dataLiquidazione,
        tipo: 'uscita',
        canale: canaleLiquidazione,
        importo: round2(richiestaDaLiquidare.totaleRimborso),
        descrizione: `Rimborso spese (${richiestaDaLiquidare.qualificaRichiedente === 'volontario' ? 'Art. 17 CTS' : 'Spese documentate'}) ${richiestaDaLiquidare.protocollo} - ${nomeSocio} - ${richiestaDaLiquidare.attivitaOEventoRiferimento}`,
        categoriaRunts: categoriaRuntsLiquidazione,
        socioId: richiestaDaLiquidare.socioId,
        numeroRicevuta: richiestaDaLiquidare.protocollo,
        allegati: richiestaDaLiquidare.allegati || [],
        richiestaRimborsoId: richiestaDaLiquidare.id,
      });

      batch.update(doc(db, 'rimborsi_spese', richiestaDaLiquidare.id), {
        stato: 'liquidata',
        dataApprovazione: richiestaDaLiquidare.dataApprovazione || dataLiquidazione,
        dataLiquidazione,
        movimentoPrimaNotaId: movRef.id,
      });

      await batch.commit();

      setRichiestaDaLiquidare(null);
      notifica(
        `Rimborso ${richiestaDaLiquidare.protocollo} liquidato in Prima Nota (${categoriaRuntsLiquidazione}) al ${dataLiquidazione}.`,
        'success'
      );
    } catch (err: any) {
      notifica(err?.message || 'Errore durante la liquidazione in Prima Nota.', 'error');
    } finally {
      setLiquidazioneInCorso(false);
    }
  };

  const eliminaRichiesta = async (r: RichiestaRimborsoSpese) => {
    const avvisoMov = r.movimentoPrimaNotaId
      ? ' Attenzione: la liquidazione in Prima Nota resterà registrata per preservare i saldi Cassa/Banca.'
      : '';
    const ok = await conferma({
      titolo: 'Elimina Richiesta Rimborso',
      messaggio: `Eliminare la richiesta rimborso ${r.protocollo}?${avvisoMov}`,
    });
    if (!ok) return;
    try {
      if (r.allegati?.length && !r.movimentoPrimaNotaId) {
        await Promise.allSettled(r.allegati.map((a) => eliminaGiustificativoFirestore(a.allegatoDocId)));
      }
      await deleteDoc(doc(db, 'rimborsi_spese', r.id));
      if (richiestaInModifica?.id === r.id) {
        setRichiestaInModifica(null);
        setModaleAperta(false);
      }
      notifica(`Richiesta ${r.protocollo} eliminata.`, 'success');
    } catch (err: any) {
      notifica(err?.message || "Errore durante l'eliminazione della richiesta.", 'error');
    }
  };

  const stampaModelloRimborsoA4 = (r: RichiestaRimborsoSpese) => {
    const s = soci.find((item) => item.id === r.socioId);
    const isVol = r.qualificaRichiedente === 'volontario';

    const righeHtml = r.vociSpesa
      .map((v, idx) => {
        const dettaglioKm =
          v.tipologia === 'chilometrico_mezzo_proprio' && (v.kmPercorsi || v.tratta)
            ? `<br/><small>Tratta: ${escapeHtml(v.tratta || '-')} · ${v.kmPercorsi || 0} km × € ${(v.tariffaKm || 0).toFixed(2)}/km${v.veicoloTarga ? ` · Veicolo: ${escapeHtml(v.veicoloTarga)}` : ''}</small>`
            : '';
        return `
        <tr>
          <td class="pdf-text-center pdf-nowrap">${idx + 1}</td>
          <td class="pdf-nowrap">${escapeHtml(v.dataSpesa)}</td>
          <td>${escapeHtml(LABELS_TIPOLOGIA[v.tipologia])}</td>
          <td>${escapeHtml(v.descrizione)}${v.numeroDocumento ? `<br/><small>(Doc: ${escapeHtml(v.numeroDocumento)})</small>` : ''}${dettaglioKm}</td>
          <td>${v.modalitaGiustificazione === 'documentata' ? 'Documentata' : 'Autocertificata Art. 17 c.4'}</td>
          <td class="pdf-text-right pdf-nowrap"><strong>€ ${v.importo.toFixed(2)}</strong></td>
        </tr>`;
      })
      .join('');

    const elencoAllegatiHtml = r.allegati?.length
      ? r.allegati.map((a) => `<li>${escapeHtml(a.nomeFile)} (${escapeHtml(formatDimensioneFile(a.dimensioneByte))})</li>`).join('')
      : '<li>Nessun file digitale allegato</li>';

    const corpoHtml = `
      <div class="pdf-box">
        <div class="sec-title" style="margin-top:0;">1. Dati del Richiedente</div>
        <div>
          Il/La sottoscritto/a <strong>${escapeHtml(s ? `${s.cognome} ${s.nome}` : '')}</strong>,
          nato/a a <strong>${escapeHtml(s?.luogoNascita || '________________')}</strong> il <strong>${escapeHtml(s?.dataNascita || '____/____/______')}</strong>,
          C.F. <strong>${escapeHtml(s?.codiceFiscale || '____________________')}</strong>,
          residente in <strong>${escapeHtml(s?.indirizzo || '________________________________________')}</strong>,
          in qualità di <strong>${escapeHtml(r.qualificaRichiedente.replace(/_/g, ' ').toUpperCase())}</strong>
          ${s?.numeroTessera ? `(Tessera n. ${escapeHtml(s.numeroTessera)})` : ''}
          ${s?.isVolontario ? `· <strong>Iscritto al Registro Volontari (Polizza Art. 18 scad. ${escapeHtml(s.scadenzaAssicurazioneVolontario || 'n.d.')})</strong>` : ''}.
        </div>
      </div>

      <div class="pdf-box">
        <div class="sec-title" style="margin-top:0;">2. Attività Istituzionale e Autorizzazione</div>
        <div><strong>Attività / Evento di riferimento:</strong> ${escapeHtml(r.attivitaOEventoRiferimento)}</div>
        <div><strong>Delibera autorizzativa dell&apos;Organo Competente:</strong> ${escapeHtml(r.deliberaAutorizzazioneRif || 'Conforme ai criteri generali approvati dal Consiglio Direttivo')}</div>
      </div>

      <div class="sec-title">3. Distinta Analitica delle Spese Sostenute</div>
      <table>
        <thead>
          <tr>
            <th style="width:5%;" class="pdf-text-center">#</th>
            <th style="width:12%;">Data</th>
            <th style="width:18%;">Tipologia Spesa</th>
            <th style="width:33%;">Descrizione e Rif. Giustificativo</th>
            <th style="width:19%;">Giustificazione</th>
            <th style="width:13%;" class="pdf-text-right">Importo</th>
          </tr>
        </thead>
        <tbody>
          ${righeHtml}
        </tbody>
      </table>

      <div class="pdf-box pdf-text-right">
        <div>Totale spese documentate con giustificativo: <strong>€ ${r.totaleDocumentato.toFixed(2)}</strong></div>
        <div>Totale spese autocertificate (ex Art. 17 c. 4 CTS): <strong>€ ${r.totaleAutocertificato.toFixed(2)}</strong></div>
        <div style="font-size:12px;margin-top:4px;color:#012169;">
          <strong>TOTALE GENERALE RIMBORSO RICHIESTO: € ${r.totaleRimborso.toFixed(2)}</strong>
        </div>
      </div>

      <div class="decl" style="border:1px solid #94a3b8;border-radius:6px;padding:8px 10px;background:#fff;font-size:9.5px;margin-bottom:10px;">
        <div class="sec-title" style="margin-top:0;">4. Dichiarazione Sostitutiva di Atto di Notorietà (Artt. 46, 47 e 76 D.P.R. 28/12/2000, n. 445)</div>
        Il/La sottoscritto/a, consapevole delle sanzioni penali previste dall&apos;art. 76 del D.P.R. 445/2000 in caso di dichiarazioni mendaci o falsità in atti, <strong>DICHIARA</strong> sotto la propria personale responsabilità:
        <ul style="margin:4px 0 4px 16px;padding:0;">
          <li>che tutte le spese sopra elencate sono state effettivamente sostenute in nome e per conto dell’Associazione esclusivamente per lo svolgimento dell’attività istituzionale indicata al punto 2 (escluso ogni rimborso forfettario);</li>
          <li>che per tali spese non è stato né sarà richiesto o percepito alcun rimborso da altri enti o soggetti terzi;</li>
          ${
            isVol || r.totaleAutocertificato > 0
              ? `<li>che gli importi eventualmente autocertificati rientrano nei limiti cumulativi di € 10,00 giornalieri e € 150,00 mensili stabiliti dall’art. 17, comma 4, del D.Lgs. 117/2017 e dalle tipologie/attività deliberate preventivamente dall’Organo di Amministrazione;</li>`
              : `<li>che tutte le spese richieste sono integralmente documentate da idonei giustificativi fiscali allegati;</li>`
          }
          <li>che l’attività prestata ha carattere gratuito e non costituisce rapporto di lavoro subordinato o autonomo.</li>
        </ul>
        <div><strong>Modalità di erogazione richiesta:</strong> ${
          r.modalitaErogazionePreferita === 'bonifico'
            ? `Bonifico bancario su IBAN <strong>${escapeHtml(r.ibanAccredito || '______________________________')}</strong> (Intestatario: ${escapeHtml(r.intestatarioConto || '')})`
            : 'Quietanza per cassa'
        }</div>
      </div>

      <div style="font-size:9.5px;margin-bottom:6px;break-inside:avoid;">
        <strong>Giustificativi digitali archiviati a sistema:</strong>
        <ul style="margin:2px 0 0 16px;padding:0;">${elencoAllegatiHtml}</ul>
      </div>

      <div class="pdf-sign-row">
        <div class="pdf-sign-col pdf-text-center">
          Luogo e data: ________________________<br/><br/>
          <strong>Firma del Richiedente</strong><br/><br/>
          ____________________________________
        </div>
        <div class="pdf-sign-col pdf-text-center">
          Visto di verifica contabile e autorizzazione al pagamento<br/><br/>
          <strong>Il Presidente / Il Tesoriere</strong><br/><br/>
          ____________________________________
        </div>
      </div>
    `;

    stampaDocumentoHtml(
      `Richiesta di Rimborso Spese (${isVol ? 'Art. 17 D.Lgs. 117/2017' : 'Analitico Documentato'})`,
      corpoHtml,
      {
        orientamento: 'portrait',
        mostraIntestazioneStandard: true,
        sottotitolo: `Protocollo: <strong>${escapeHtml(r.protocollo)}</strong> · Data presentazione: <strong>${escapeHtml(r.dataRichiesta)}</strong> · Stato: <strong>${escapeHtml(r.stato.toUpperCase())}</strong>`,
        stiliExtra: 'body { font-size: 10px; line-height: 1.4; } table { font-size: 9.5px; }',
      }
    );
  };

  const anniDisponibili = useMemo(() => {
    const s = new Set<string>([oggi.slice(0, 4)]);
    for (const r of rimborsi) {
      const yr = parseProtocollo(r.protocollo).anno || r.dataRichiesta?.slice(0, 4);
      if (yr) s.add(yr);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [rimborsi, oggi]);

  const rimborsiFiltrati = useMemo(() => {
    return [...rimborsi]
      .filter((r) => {
        if (filtroStato !== 'tutti' && r.stato !== filtroStato) return false;
        const s = soci.find((item) => item.id === r.socioId);
        const acr = r.organoEmittente || parseProtocollo(r.protocollo).acronimo || 'TE';
        return matchRicercaProtocollo({
          protocollo: r.protocollo,
          data: r.dataRichiesta,
          acronimoFallback: acr,
          filtroAnno,
          filtroAcronimo,
          query: ricerca,
          altriCampi: [
            r.attivitaOEventoRiferimento,
            r.deliberaAutorizzazioneRif,
            r.note,
            s ? `${s.cognome} ${s.nome} ${s.numeroTessera}` : '',
          ],
        });
      })
      .sort((a, b) => b.dataRichiesta.localeCompare(a.dataRichiesta));
  }, [rimborsi, soci, filtroStato, filtroAnno, filtroAcronimo, ricerca]);

  const stampaElencoRimborsi = () => {
    const ordinati = [...rimborsiFiltrati].sort((a, b) => {
      const cmp = (a.dataRichiesta || '').localeCompare(b.dataRichiesta || '');
      if (cmp !== 0) return cmp;
      return (a.protocollo || '').localeCompare(b.protocollo || '');
    });
    const annoMese = calcolaEtichettaAnnoMese(
      ordinati.map((r) => r.dataRichiesta),
      filtroAnno
    );
    const totale = ordinati.reduce((acc, r) => acc + (r.totaleRimborso || 0), 0);
    const righeHtml = ordinati
      .map((r) => {
        const s = soci.find((item) => item.id === r.socioId);
        const richiedente = s ? `${s.cognome} ${s.nome}` : '—';
        return `
          <tr>
            <td class="pdf-nowrap">${escapeHtml(r.dataRichiesta)}</td>
            <td class="pdf-nowrap">${escapeHtml(r.protocollo || '—')}</td>
            <td>${escapeHtml(richiedente)}<br /><small>${escapeHtml(r.qualificaRichiedente)}</small></td>
            <td>${escapeHtml(r.attivitaOEventoRiferimento || '—')}</td>
            <td class="pdf-nowrap">${escapeHtml(r.stato.toUpperCase())}</td>
            <td class="pdf-text-right pdf-nowrap"><strong>${escapeHtml(formatEuro(r.totaleRimborso || 0))}</strong></td>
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
            <th>Richiedente</th>
            <th>Attività / Evento</th>
            <th>Stato</th>
            <th class="pdf-text-right">Importo</th>
          </tr>
        </thead>
        <tbody>
          ${righeHtml || '<tr><td colspan="6" class="pdf-empty">Nessuna richiesta rimborso presente per i filtri selezionati.</td></tr>'}
        </tbody>
        <tfoot>
          <tr>
            <th colspan="5" class="pdf-text-right">Totale richieste elenco</th>
            <th class="pdf-text-right pdf-nowrap">${escapeHtml(formatEuro(totale))}</th>
          </tr>
        </tfoot>
      </table>
    `;

    stampaDocumentoHtml('Elenco Rimborsi Spese', corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      nomeFilePdf: `RimborsiSpese_${annoMese}.pdf`,
      sottotitolo: `Periodo: <strong>${escapeHtml(annoMese)}</strong> · Richieste: <strong>${ordinati.length}</strong> · Ordinato per data crescente`,
      stiliExtra: 'table { font-size: 8.5px; } th, td { padding: 4px 6px; }',
    });
  };

  return (
    <div className="space-y-5">
      <GuidaModulo
        titolo="Guida Rapida Rimborsi Spese (Art. 17 D.Lgs. 117/2017)"
        sintesi="Gestisce richieste analitiche documentate, autocertificazioni volontari (10 €/gg · 150 €/mese), modello A4 e liquidazione in Prima Nota."
        punti={[
          {
            titolo: '1. Documentate vs Autocertificate',
            dettaglio: 'Le spese documentate richiedono scontrino/ricevuta allegata e non hanno tetto di legge. L’autocertificazione è riservata ai soli Volontari iscritti con delibera CD.',
          },
          {
            titolo: '2. Calcolo Plafond & Km',
            dettaglio: 'Il sistema controlla automaticamente il cumulativo giornaliero (10 €) e mensile (150 €) per persona e calcola i rimborsi km su tratta e tariffa.',
          },
          {
            titolo: '3. Liquidazione & Modello A4',
            dettaglio: 'Stampa la dichiarazione DPR 445/2000 pronta per firma; "Liquida in Prima Nota" genera l’uscita contabile collegata (A.5 o E.2) con batch atomico.',
          },
        ]}
        avvisoNormativo="Art. 17 c.3-4 CTS: i rimborsi forfettari sono sempre vietati negli ETS. Le richieste già liquidate restano bloccate sugli importi per preservare l'allineamento con Prima Nota."
      />

      {/* KPI E CRUSCOTTO SINTETICO NORMATIVA */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <HeaderCardInfo
            infoTitolo="Rimborsi Anno Corrente"
            infoTesto="Somma delle richieste non respinte dell'anno in corso, suddivisa tra spese documentate con giustificativo e spese autocertificate ex Art. 17 c.4."
          >
            <div className="text-xs font-bold uppercase text-slate-500">
              Rimborsi Anno {annoCorrente} (Escl. respinte)
            </div>
          </HeaderCardInfo>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {formatEuro(kpiModulo.totAnnoGenerale)}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            Documentati: <strong>{formatEuro(kpiModulo.totAnnoDoc)}</strong> · Autocert.:{' '}
            <strong>{formatEuro(kpiModulo.totAnnoAuto)}</strong>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <HeaderCardInfo
            infoTitolo="In Attesa di Liquidazione"
            infoTesto="Importo complessivo e numero di richieste nello stato Presentata o Approvata non ancora liquidate in Prima Nota."
          >
            <div className="text-xs font-bold uppercase text-slate-500">In Attesa di Liquidazione</div>
          </HeaderCardInfo>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {formatEuro(kpiModulo.daLiquidareImporto)}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {kpiModulo.daValutareOLiquidareCount} richieste presentate o approvate
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-blue-200 bg-blue-50/30 flex flex-col justify-between">
          <div>
            <div className="text-xs font-bold uppercase text-blue-950 flex items-center justify-between gap-2">
              <span>Limiti Art. 17 D.Lgs. 117/2017</span>
              <button
                type="button"
                onClick={() => setMostraGuidaNormativa((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:underline"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                {mostraGuidaNormativa ? 'Nascondi guida' : 'Vedi regole e limiti'}
              </button>
            </div>
            <div className="text-xs text-slate-700 mt-1.5 leading-snug">
              <strong>Documentate:</strong> nessun tetto di legge ·{' '}
              <strong>Autocertificate (solo Volontari):</strong> max <strong>10 €/gg</strong> e{' '}
              <strong>150 €/mese</strong> cumulativi con delibera CD. <strong>Forfettari vietati.</strong>
            </div>
          </div>
        </div>
      </div>

      {mostraGuidaNormativa && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 text-xs text-slate-800 space-y-2">
          <div className="font-bold text-blue-950 uppercase flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-blue-800" />
            Prontuario Compliance RUNTS — Volontari vs Soci vs Limiti (Una tantum / Mensili / Annuali)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-white p-3 rounded-lg border border-blue-100 space-y-1">
              <div className="font-bold text-slate-900">1. Spese Documentate (Piè di lista)</div>
              <p className="text-slate-600 leading-relaxed">
                Ammesse per <strong>Volontari, Soci e Organi Sociali</strong> a fronte di scontrino, fattura o biglietto allegato.{' '}
                <strong>Non hanno limite legale giornaliero, mensile o annuale</strong> (salvo eventuale tetto interno deciso dal Consiglio Direttivo).
              </p>
            </div>
            <div className="bg-white p-3 rounded-lg border border-blue-100 space-y-1">
              <div className="font-bold text-slate-900">2. Autocertificate (Art. 17 c. 4 CTS)</div>
              <p className="text-slate-600 leading-relaxed">
                Valide <strong>solo per Volontari iscritti</strong> al Registro e coperti da polizza Art. 18, previa <strong>Delibera CD</strong>. Limite <strong>cumulativo</strong> per persona: max{' '}
                <strong>10,00 €/giorno</strong> e <strong>150,00 €/mese</strong> (max teorico 1.800 €/anno).
              </p>
            </div>
            <div className="bg-white p-3 rounded-lg border border-blue-100 space-y-1">
              <div className="font-bold text-slate-900">3. Rimborsi Una Tantum / Chilometrici</div>
              <p className="text-slate-600 leading-relaxed">
                Negli ETS i rimborsi <strong>forfettari / una tantum fissi sono sempre vietati</strong> (il tetto 400 €/mese riguarda solo ASD sportive ex D.Lgs. 36/2021). I rimborsi km vanno sempre calcolati su <strong>Km × Tariffa ACI</strong> con tratta e targa.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* BARRA SUPERIORE */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filtroStato}
              onChange={(e) => setFiltroStato(e.target.value as any)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
            >
              <option value="tutti">Tutte le richieste ({rimborsi.length})</option>
              <option value="presentata">Presentate (da valutare)</option>
              <option value="approvata">Approvate (da liquidare)</option>
              <option value="liquidata">Liquidate in Prima Nota</option>
              <option value="respinta">Respinte</option>
            </select>
          </div>

          <button
            type="button"
            onClick={apriNuovaRichiesta}
            style={{ backgroundColor: BRAND.colorePrimarioHex }}
            className="inline-flex items-center gap-1.5 px-4 py-2 hover:opacity-95 text-white rounded-lg text-xs font-semibold"
          >
            <Plus className="w-4 h-4" /> Nuova Richiesta Rimborso (Art. 17 CTS)
          </button>
        </div>

        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cerca P.2026_TE_0001, anno, PR/TE, progressivo, socio, evento..."
              value={ricerca}
              onChange={(e) => setRicerca(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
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
            <option value="tutti">TE + PR</option>
            <option value="TE">Solo TE (Tesoreria)</option>
            <option value="PR">Solo PR (Presidente)</option>
          </select>
        </div>
      </div>

      {/* ELENCO RICHIESTE */}
      <div className="space-y-3">
        {rimborsiFiltrati.length === 0 ? (
          <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
            Nessuna richiesta di rimborso spese registrata.
          </div>
        ) : (
          rimborsiFiltrati.map((r) => {
            const socio = soci.find((s) => s.id === r.socioId);
            const st = LABELS_STATO[r.stato];
            return (
              <div key={r.id} className="bg-white p-4 md:p-5 rounded-xl border border-slate-200 space-y-3 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                        {r.protocollo}
                      </span>
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${st.cls}`}>
                        {st.label}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                          r.qualificaRichiedente === 'volontario'
                            ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {r.qualificaRichiedente === 'volontario'
                          ? 'Volontario Art. 17'
                          : r.qualificaRichiedente === 'componente_organo_sociale'
                            ? 'Organo Sociale'
                            : 'Socio (Solo documentato)'}
                      </span>
                      <span className="text-xs text-slate-500">Data: {r.dataRichiesta}</span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-1.5">
                      {socio ? `${socio.cognome} ${socio.nome} (#${socio.numeroTessera})` : 'Socio non trovato'} ·{' '}
                      <span className="font-normal text-slate-600">{r.attivitaOEventoRiferimento}</span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1 tabular-nums">
                      Documentato: <strong>{formatEuro(r.totaleDocumentato)}</strong> · Autocertificato:{' '}
                      <strong>{formatEuro(r.totaleAutocertificato)}</strong> · Totale:{' '}
                      <strong className="text-slate-900">{formatEuro(r.totaleRimborso)}</strong>
                      {r.dataLiquidazione ? ` · Liquidato il ${r.dataLiquidazione}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {r.stato === 'presentata' && (
                      <>
                        <button
                          type="button"
                          onClick={() => aggiornaStato(r, 'approvata')}
                          className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg text-xs font-semibold"
                        >
                          Approva
                        </button>
                        <button
                          type="button"
                          onClick={() => aggiornaStato(r, 'respinta')}
                          className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg text-xs font-semibold"
                        >
                          Respingi
                        </button>
                      </>
                    )}

                    {(r.stato === 'presentata' || r.stato === 'approvata') && (
                      <button
                        type="button"
                        onClick={() => apriModaleLiquidazione(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Liquida in Prima Nota
                      </button>
                    )}

                    <BottoneStampa
                      onClick={() => stampaModelloRimborsoA4(r)}
                      title="Stampa Modello Rimborso A4"
                    />

                    <button
                      type="button"
                      onClick={() => apriModificaRichiesta(r)}
                      className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg"
                      title="Modifica richiesta"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => eliminaRichiesta(r)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                      title="Elimina richiesta"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* ALLEGATI GIUSTIFICATIVI */}
                {r.allegati && r.allegati.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase text-slate-500 inline-flex items-center gap-1">
                      <Paperclip className="w-3.5 h-3.5" /> Giustificativi ({r.allegati.length}):
                    </span>
                    {r.allegati.map((a) => (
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium cursor-pointer"
                      >
                        <span>{a.nomeFile}</span>
                        <span className="text-[10px] text-slate-500">({formatDimensioneFile(a.dimensioneByte)})</span>
                        <ExternalLink className="w-3 h-3 text-slate-500" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-600">
            Richieste visualizzate: <strong>{rimborsiFiltrati.length}</strong> · Totale:{' '}
            <strong className="text-slate-900">
              {formatEuro(rimborsiFiltrati.reduce((acc, r) => acc + (r.totaleRimborso || 0), 0))}
            </strong>
          </span>
          <BottoneStampa
            onClick={stampaElencoRimborsi}
            title="Stampa elenco rimborsi spese in PDF A4 verticale"
          />
        </div>
      </div>

      {/* MODALE NUOVA / MODIFICA RICHIESTA RIMBORSO */}
      {modaleAperta && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <ReceiptText className="w-4 h-4" />{' '}
                {richiestaInModifica
                  ? `Modifica Richiesta Rimborso ${richiestaInModifica.protocollo}`
                  : 'Richiesta Rimborso Spese Sostenute (Art. 17 D.Lgs. 117/2017)'}
              </h3>
              <button onClick={() => setModaleAperta(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaRichiesta} className="space-y-5 text-sm">
              <HeaderCardInfo
                infoTitolo="Regole Art. 17 CTS, plafond e rimborso chilometrico"
                infoTesto="Per i volontari attivi sono ammesse solo spese effettivamente sostenute e documentate (o autocertificate entro 10 €/giorno e 150 €/mese cumulativi). Le autocertificazioni sono bloccate ai non volontari. Per il rimborso km con mezzo proprio inserisci km, tariffa ACI, tratta e targa; carica sempre almeno un giustificativo (<= 700 KB Base64 o fino 10 MB su Storage). Su richieste già liquidate puoi aggiornare solo note e riferimento delibera."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida compilazione Art. 17 CTS, limiti e allegati
                </div>
              </HeaderCardInfo>

              {/* 01. Richiedente, qualifica & idoneità */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    01. Richiedente, qualifica &amp; idoneità *
                  </span>
                  <span className="text-[11px] text-slate-500">Determina plafond e autocertificazione</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Richiedente (Socio / Volontario) *</label>
                    <select
                      required
                      value={socioId}
                      onChange={(e) => handleSelezionaSocio(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">-- Seleziona socio --</option>
                      {[...soci]
                        .sort((a, b) => a.cognome.localeCompare(b.cognome))
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.cognome} {s.nome} (#{s.numeroTessera}) · {s.isVolontario ? 'Volontario' : 'Solo Socio'}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Qualifica nel contesto</label>
                    <select
                      value={qualificaRichiedente}
                      onChange={(e) => handleCambioQualifica(e.target.value as any)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="volontario">Volontario (Art. 17 CTS)</option>
                      <option value="socio">Socio Ordinario / Fondatore (solo documentate)</option>
                      <option value="componente_organo_sociale">Componente Organo Sociale (solo documentate)</option>
                    </select>
                  </div>
                </div>

                {/* BOX LIVE PLAFOND CUMULATIVO & COMPLIANCE VOLONTARIO */}
                {socioSelezionato && (
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        {socioSelezionato.isVolontario ? (
                          <ShieldCheck className="w-4 h-4 text-emerald-700" />
                        ) : (
                          <ShieldAlert className="w-4 h-4 text-amber-700" />
                        )}
                        Plafond Cumulativo &amp; Idoneità: {socioSelezionato.cognome} {socioSelezionato.nome}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold border ${
                            socioSelezionato.isVolontario
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-900 border-amber-200'
                          }`}
                        >
                          {socioSelezionato.isVolontario
                            ? 'Iscritto Registro Volontari (Art. 17)'
                            : 'Socio NON iscritto al Registro Volontari'}
                        </span>
                        {socioSelezionato.isVolontario && (
                          <span
                            className={`px-2 py-0.5 rounded font-semibold border ${
                              plafondSocio.polizzaArt18.stato === 'valida'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-red-50 text-red-800 border-red-200'
                            }`}
                          >
                            {plafondSocio.polizzaArt18.stato === 'valida'
                              ? `Polizza Art. 18 OK (fino al ${plafondSocio.polizzaArt18.scadenza})`
                              : plafondSocio.polizzaArt18.stato === 'scaduta'
                                ? `Polizza Art. 18 SCADUTA (${plafondSocio.polizzaArt18.scadenza})`
                                : 'Polizza Art. 18 NON registrata'}
                          </span>
                        )}
                      </div>
                    </div>

                    {qualificaRichiedente === 'volontario' && !socioSelezionato.isVolontario && (
                      <div className="p-2 rounded bg-amber-50 border border-amber-300 text-amber-900">
                        <strong>Attenzione Registro Volontari:</strong> in anagrafica questo socio non è contrassegnato come Volontario (Art. 17 c. 1 CTS). Per usare l&apos;autocertificazione (10 €/gg – 150 €/mese) abilita prima la qualifica Volontario e la polizza Art. 18 nel modulo <em>Libro Soci</em>.
                      </div>
                    )}

                    {socioSelezionato.isVolontario && plafondSocio.polizzaArt18.stato !== 'valida' && (
                      <div className="p-2 rounded bg-red-50 border border-red-300 text-red-800">
                        <strong>Alert Copertura Assicurativa (Art. 18 CTS):</strong> la polizza volontari risulta{' '}
                        {plafondSocio.polizzaArt18.stato === 'scaduta' ? 'scaduta rispetto alla data spesa' : 'assente'}. Aggiorna la scadenza assicurazione in <em>Libro Soci</em> prima della missione.
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                        <div className="text-[11px] text-slate-500 font-semibold">
                          Autocertificato Mese {plafondSocio.meseRiferimento}
                        </div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                          {formatEuro(plafondSocio.autoMeseTotale)} / {formatEuro(LIMITE_AUTOCERT_MESE)}
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1">
                          <div
                            className={`h-full ${
                              plafondSocio.autoMeseTotale > LIMITE_AUTOCERT_MESE ? 'bg-red-600' : 'bg-blue-700'
                            }`}
                            style={{
                              width: `${Math.min(100, (plafondSocio.autoMeseTotale / LIMITE_AUTOCERT_MESE) * 100)}%`,
                            }}
                          />
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1 tabular-nums">
                          Storico: {formatEuro(plafondSocio.autoMeseStorico)} · Residuo mese:{' '}
                          <strong>{formatEuro(plafondSocio.residuoAutoMese)}</strong>
                        </div>
                      </div>

                      <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                        <div className="text-[11px] text-slate-500 font-semibold">
                          Soglia Giornaliera Autocert.
                        </div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                          Max {formatEuro(LIMITE_AUTOCERT_GIORNO)} / giorno
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1">
                          {plafondSocio.superaLimiteGiornalieroCumulativo
                            ? `Superata in data ${plafondSocio.giorniViolazione.map((g) => g.chiave).join(', ')}`
                            : 'Controllo cumulativo su tutte le richieste dello stesso giorno'}
                        </div>
                      </div>

                      <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                        <div className="text-[11px] text-slate-500 font-semibold">
                          Cumulo Anno {plafondSocio.annoRiferimento} (Richieste: {plafondSocio.numeroRichiesteStoricheValide})
                        </div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                          {formatEuro(plafondSocio.totaleAnnoGenerale)}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1 tabular-nums">
                          Doc. {formatEuro(plafondSocio.docAnnoTotale)} (no tetto legge) · Autocert. {formatEuro(plafondSocio.autoAnnoTotale)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 02. Missione, data & autorizzazioni */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    02. Missione, data &amp; autorizzazioni
                  </span>
                  <span className="text-[11px] text-slate-500">Delibera CD obbligatoria se autocertificata</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Data Richiesta *</label>
                    <input
                      type="date"
                      required
                      value={dataRichiesta}
                      onChange={(e) => setDataRichiesta(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Attività Istituzionale / Missione di Riferimento *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="es. Laboratorio linguistico 0-6 presso Sede Adelfia del 12/12/2026"
                      value={attivitaOEventoRiferimento}
                      onChange={(e) => setAttivitaOEventoRiferimento(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Collega Evento (Opzionale)</label>
                    <select
                      value={eventoId}
                      onChange={(e) => handleSelezionaEvento(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">-- Nessun evento collegato --</option>
                      {eventi.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.data} · {ev.titolo}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Rif. Delibera CD Autorizzativa{' '}
                      {plafondSocio.bozzaAutocertificato > 0 && (
                        <span className="text-red-600">* (Obblig. Art. 17 c.4)</span>
                      )}
                    </label>
                    <input
                      type="text"
                      placeholder="es. P.2026_CD_0004 — Delibera n. 4"
                      value={deliberaAutorizzazioneRif}
                      onChange={(e) => setDeliberaAutorizzazioneRif(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                    {delibereDisponibili.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value) setDeliberaAutorizzazioneRif(e.target.value);
                        }}
                        className="mt-1 w-full px-2 py-1 border border-slate-200 rounded bg-slate-50 text-[11px] text-slate-700"
                      >
                        <option value="">+ Seleziona delibera dal Consiglio Direttivo...</option>
                        {delibereDisponibili.map((d) => (
                          <option key={d.chiave} value={d.label}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>

              {/* 03. Distinta analitica spese & km ACI */}
              <div className="border-t border-slate-200 pt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    03. Distinta analitica spese &amp; km ACI *
                  </span>
                  <span className="text-[11px] text-slate-500">Controllo soglie Art. 17 c.4 in tempo reale</span>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-slate-700">
                      Distinta Analitica Spese Sostenute
                    </span>
                  <button
                    type="button"
                    onClick={aggiungiRigaSpesa}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-800 text-white rounded-md text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> Aggiungi Voce
                  </button>
                </div>

                <div className="space-y-2.5">
                  {vociSpesa.map((v, idx) => {
                    const isKm = v.tipologia === 'chilometrico_mezzo_proprio';
                    return (
                      <div key={v.id} className="p-3 rounded-lg bg-white border border-slate-200 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-500">Data Spesa #{idx + 1}</label>
                            <input
                              type="date"
                              required
                              value={v.dataSpesa}
                              onChange={(e) => aggiornaRigaSpesa(v.id, 'dataSpesa', e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-slate-500">Tipologia Spesa</label>
                            <select
                              value={v.tipologia}
                              onChange={(e) =>
                                aggiornaRigaSpesa(v.id, 'tipologia', e.target.value as TipologiaSpesaRimborso)
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white"
                            >
                              {Object.entries(LABELS_TIPOLOGIA).map(([k, lbl]) => (
                                <option key={k} value={k}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-500">Giustificazione</label>
                            <select
                              value={v.modalitaGiustificazione}
                              onChange={(e) =>
                                aggiornaRigaSpesa(
                                  v.id,
                                  'modalitaGiustificazione',
                                  e.target.value as VoceSpesaRimborso['modalitaGiustificazione']
                                )
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white font-semibold"
                            >
                              <option value="documentata">Documentata (con allegato)</option>
                              <option value="autocertificata_art17_c4" disabled={!autocertificazioneAmmessa}>
                                {autocertificazioneAmmessa
                                  ? 'Autocertificata (Art. 17 c.4)'
                                  : 'Autocertificata (solo Volontari Registro)'}
                              </option>
                            </select>
                          </div>
                        </div>

                        {isKm && (
                          <div className="p-2.5 rounded-lg bg-blue-50/60 border border-blue-200 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-bold text-blue-950 flex items-center gap-1">
                                <Car className="w-3.5 h-3.5" /> Tratta (Da → A) *
                              </label>
                              <input
                                type="text"
                                placeholder="es. Adelfia ↔ Bari A/R"
                                value={v.tratta || ''}
                                onChange={(e) => aggiornaRigaSpesa(v.id, 'tratta', e.target.value)}
                                className="w-full px-2.5 py-1 border border-blue-200 rounded bg-white text-xs mt-0.5"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-blue-950">Km Percorsi</label>
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                placeholder="es. 32"
                                value={v.kmPercorsi || ''}
                                onChange={(e) =>
                                  aggiornaRigaSpesa(v.id, 'kmPercorsi', parseFloat(e.target.value) || 0)
                                }
                                className="w-full px-2.5 py-1 border border-blue-200 rounded bg-white text-xs font-mono mt-0.5"
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <div>
                                <label className="block text-[11px] font-bold text-blue-950">€/km (ACI)</label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={v.tariffaKm ?? TARIFFA_KM_PRUDENZIALE_DEFAULT}
                                  onChange={(e) =>
                                    aggiornaRigaSpesa(v.id, 'tariffaKm', parseFloat(e.target.value) || 0)
                                  }
                                  className="w-full px-2 py-1 border border-blue-200 rounded bg-white text-xs font-mono mt-0.5"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-blue-950">Targa</label>
                                <input
                                  type="text"
                                  placeholder="AA000BB"
                                  value={v.veicoloTarga || ''}
                                  onChange={(e) => aggiornaRigaSpesa(v.id, 'veicoloTarga', e.target.value)}
                                  className="w-full px-2 py-1 border border-blue-200 rounded bg-white text-xs font-mono uppercase mt-0.5"
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                          <div className="sm:col-span-6">
                            <label className="block text-[11px] font-bold text-slate-500">Descrizione Spesa *</label>
                            <input
                              type="text"
                              required
                              placeholder="es. Cartoncini colorati e tempere atossiche"
                              value={v.descrizione}
                              onChange={(e) => aggiornaRigaSpesa(v.id, 'descrizione', e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] font-bold text-slate-500">N. Scontrino / Rif. Doc.</label>
                            <input
                              type="text"
                              placeholder="es. Scontr. 0042"
                              value={v.numeroDocumento || ''}
                              onChange={(e) => aggiornaRigaSpesa(v.id, 'numeroDocumento', e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-slate-500">Importo (€) *</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              required
                              value={v.importo || ''}
                              onChange={(e) =>
                                aggiornaRigaSpesa(v.id, 'importo', parseFloat(e.target.value) || 0)
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs font-mono font-bold"
                            />
                          </div>
                          <div className="sm:col-span-1 text-right">
                            {vociSpesa.length > 1 && (
                              <button
                                type="button"
                                onClick={() => rimuoviRigaSpesa(v.id)}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* AVVISO SOGLIE CUMULATIVE ART. 17 COMMA 4 */}
                {(plafondSocio.superaLimiteGiornalieroCumulativo ||
                  plafondSocio.superaLimiteMensileCumulativo) && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-300 text-red-800 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div>
                        <strong>Limite cumulativo superato (Art. 17, comma 4, D.Lgs. 117/2017):</strong> le spese autocertificate del volontario (sommate alle richieste precedenti) non possono superare{' '}
                        <strong>10,00 €/giorno</strong> né <strong>150,00 €/mese</strong>.
                      </div>
                      {plafondSocio.giorniViolazione.map((g) => (
                        <div key={g.chiave} className="font-mono text-[11px]">
                          • Giorno {g.chiave}: storico {formatEuro(g.storico)} + bozza {formatEuro(g.bozza)} = {formatEuro(g.totale)}
                        </div>
                      ))}
                      {plafondSocio.mesiViolazione.map((m) => (
                        <div key={m.chiave} className="font-mono text-[11px]">
                          • Mese {m.chiave}: storico {formatEuro(m.storico)} + bozza {formatEuro(m.bozza)} = {formatEuro(m.totale)}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap justify-between items-center pt-2 border-t border-slate-200 text-xs">
                  <div>
                    Documentato: <strong>{formatEuro(plafondSocio.bozzaDocumentato)}</strong> · Autocertificato:{' '}
                    <strong>{formatEuro(plafondSocio.bozzaAutocertificato)}</strong>
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    Totale Rimborso: {formatEuro(plafondSocio.bozzaTotale)}
                  </div>
                </div>
                </div>
              </div>

              {/* 04. Allegati giustificativi */}
              <div className="border-t border-slate-200 pt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    04. Allegati giustificativi {plafondSocio.bozzaDocumentato > 0 ? '*' : '(opzionali)'}
                  </span>
                  <span className="text-[11px] text-slate-500">Obbligatori se presenti spese documentate</span>
                </div>
                <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4 text-blue-800" />
                      Giustificativi di Spesa Allegati{' '}
                      {plafondSocio.bozzaDocumentato > 0 && (
                        <span className="text-red-600">* (Obbligatori per spese documentate)</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Formati ammessi: jpg, jpeg, png (compressione automatica), txt, doc, docx, xls, xlsx, vcf, pdf (max 700 KB).
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Seleziona File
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
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600">Giustificativi già allegati:</div>
                    {allegatiEsistenti.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between bg-white px-3 py-1.5 rounded border border-blue-200 text-xs"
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
                          <Paperclip className="w-3.5 h-3.5 shrink-0" />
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
                  <div className="space-y-1.5">
                    {fileSelezionati.map((f, i) => (
                      <div
                        key={`${f.name}_${i}`}
                        className="flex items-center justify-between bg-white px-3 py-1.5 rounded border border-slate-200 text-xs"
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

              </div>

              {/* 05. Modalità erogazione, protocollo & note */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    05. Modalità erogazione, protocollo &amp; note
                  </span>
                  <span className="text-[11px] text-slate-500">Coordinate pagamento e archivio Albo</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Modalità Erogazione</label>
                    <select
                      value={modalitaErogazionePreferita}
                      onChange={(e) => setModalitaErogazionePreferita(e.target.value as any)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="bonifico">Bonifico Bancario (Tracciabile)</option>
                      <option value="cassa">Quietanza per Cassa</option>
                    </select>
                  </div>
                  {modalitaErogazionePreferita === 'bonifico' && (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">IBAN Accredito</label>
                        <input
                          type="text"
                          placeholder="IT00X0000000000000000000000"
                          value={ibanAccredito}
                          onChange={(e) => setIbanAccredito(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs uppercase"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">Intestatario Conto</label>
                        <input
                          type="text"
                          value={intestatarioConto}
                          onChange={(e) => setIntestatarioConto(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="border-t border-dashed border-slate-200 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Emanato da *</label>
                    <select
                      value={organoEmittente}
                      onChange={(e) => handleCambioOrganoNuovo(e.target.value as OrganoEmittenteProtocollo)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                    >
                      <option value="TE">TE — Tesoreria</option>
                      <option value="PR">PR — Presidente</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Protocollo *</label>
                    <input
                      type="text"
                      required
                      value={protocollo}
                      onChange={(e) => setProtocollo(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Note</label>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={salvataggioInCorso}
                  onClick={() => setModaleAperta(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={salvataggioInCorso}
                  style={{ backgroundColor: BRAND.colorePrimarioHex }}
                  className="px-5 py-2 text-white rounded-lg font-semibold disabled:opacity-60"
                >
                  {salvataggioInCorso
                    ? 'Compressione e salvataggio...'
                    : richiestaInModifica
                      ? 'Salva Modifiche'
                      : 'Registra Richiesta Rimborso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE LIQUIDAZIONE IN PRIMA NOTA */}
      {richiestaDaLiquidare && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">Liquida Rimborso in Prima Nota</h3>
              <button
                type="button"
                disabled={liquidazioneInCorso}
                onClick={() => setRichiestaDaLiquidare(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={confermaLiquidazioneInPrimaNota} className="space-y-3 text-sm">
              <HeaderCardInfo
                infoTitolo="Effetti della liquidazione in Prima Nota"
                infoTesto="Operazione atomica (writeBatch): registra l'uscita in Prima Nota con lo stesso protocollo e trasferisce automaticamente tutti gli allegati, impostando la richiesta come 'liquidata'. Scegli A.5 per rimborsi volontari/attività di interesse generale o E.2 per spese di supporto generale/organi sociali."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida voce RUNTS e collegamento contabile
                </div>
              </HeaderCardInfo>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div>Protocollo: <strong>{richiestaDaLiquidare.protocollo}</strong></div>
                <div>Importo da liquidare: <strong>{formatEuro(richiestaDaLiquidare.totaleRimborso)}</strong></div>
                <div>Allegati trasferiti automaticamente: <strong>{richiestaDaLiquidare.allegati?.length || 0}</strong></div>
              </div>

              {/* 01. Classificazione RUNTS */}
              <div className="space-y-2.5 pt-1">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  01. Classificazione RUNTS *
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Voce Modello D RUNTS *</label>
                  <select
                    value={categoriaRuntsLiquidazione}
                    onChange={(e) => setCategoriaRuntsLiquidazione(e.target.value as 'A.5' | 'E.2')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                  >
                    <option value="A.5">A.5) Uscite diverse di gestione (Rimborsi volontari Art. 17 / attività)</option>
                    <option value="E.2">E.2) Supporto generale (Spese organi sociali / amministrazione)</option>
                  </select>
                </div>
              </div>

              {/* 02. Data & canale di pagamento */}
              <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  02. Data &amp; canale di pagamento *
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Data Pagamento *</label>
                  <input
                    type="date"
                    required
                    value={dataLiquidazione}
                    onChange={(e) => setDataLiquidazione(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Canale di Pagamento *</label>
                  <select
                    value={canaleLiquidazione}
                    onChange={(e) => setCanaleLiquidazione(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="banca">Banca / Bonifico</option>
                    <option value="cassa">Cassa Contanti</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={liquidazioneInCorso}
                  onClick={() => setRichiestaDaLiquidare(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={liquidazioneInCorso}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg font-semibold"
                >
                  {liquidazioneInCorso ? 'Registrazione...' : 'Conferma e Registra Uscita'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}