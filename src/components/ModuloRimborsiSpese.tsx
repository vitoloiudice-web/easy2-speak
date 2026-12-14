import { useState, useMemo } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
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
  type Socio,
  type EventoAssocia,
  type RichiestaRimborsoSpese,
  type VoceSpesaRimborso,
  type TipologiaSpesaRimborso,
  type StatoRichiestaRimborso,
  type AllegatoDocumento,
  type OrganoEmittenteProtocollo,
} from '../types';
import { useDialog } from './DialogProvider';
import {
  ReceiptText, Plus, Printer, Trash2, CheckCircle2, Paperclip,
  Upload, AlertTriangle, X, ExternalLink, FileCheck2, Edit2, Search
} from 'lucide-react';

interface Props {
  rimborsi: RichiestaRimborsoSpese[];
  soci: Socio[];
  eventi: EventoAssocia[];
  protocolliEsistenti: string[];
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
  liquidata: { label: 'Liquidata (A.5)', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  respinta: { label: 'Respinta', cls: 'bg-red-50 text-red-800 border-red-200' },
};

export default function ModuloRimborsiSpese({
  rimborsi,
  soci,
  eventi,
  protocolliEsistenti,
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = new Date().toISOString().split('T')[0];

  const [filtroStato, setFiltroStato] = useState<'tutti' | StatoRichiestaRimborso>('tutti');
  const [filtroAnno, setFiltroAnno] = useState<string>('tutti');
  const [filtroAcronimo, setFiltroAcronimo] = useState<'tutti' | OrganoEmittenteProtocollo>('tutti');
  const [ricerca, setRicerca] = useState('');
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

  // Modale liquidazione -> Prima Nota A.5
  const [richiestaDaLiquidare, setRichiestaDaLiquidare] = useState<RichiestaRimborsoSpese | null>(null);
  const [canaleLiquidazione, setCanaleLiquidazione] = useState<'banca' | 'cassa'>('banca');
  const [dataLiquidazione, setDataLiquidazione] = useState(oggi);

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
      setQualificaRichiedente(s.isVolontario ? 'volontario' : 'socio');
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
        dataSpesa: oggi,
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
      prev.map((v) => (v.id === id ? { ...v, [campo]: valore } : v))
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

  // Calcoli live e verifiche soglie Art. 17 comma 4 D.Lgs. 117/2017
  const riepilogoCalcoli = useMemo(() => {
    let docTot = 0;
    let autoTot = 0;
    const perGiornoAuto: Record<string, number> = {};
    const perMeseAuto: Record<string, number> = {};

    vociSpesa.forEach((v) => {
      const imp = Number(v.importo) || 0;
      if (v.modalitaGiustificazione === 'documentata') {
        docTot += imp;
      } else {
        autoTot += imp;
        if (v.dataSpesa) {
          perGiornoAuto[v.dataSpesa] = (perGiornoAuto[v.dataSpesa] || 0) + imp;
          const mese = v.dataSpesa.slice(0, 7);
          perMeseAuto[mese] = (perMeseAuto[mese] || 0) + imp;
        }
      }
    });

    const superaLimiteGiornaliero = Object.values(perGiornoAuto).some((val) => val > 10.0001);
    const superaLimiteMensile = Object.values(perMeseAuto).some((val) => val > 150.0001);

    return {
      totaleDocumentato: Number(docTot.toFixed(2)),
      totaleAutocertificato: Number(autoTot.toFixed(2)),
      totaleRimborso: Number((docTot + autoTot).toFixed(2)),
      superaLimiteGiornaliero,
      superaLimiteMensile,
    };
  }, [vociSpesa]);

  const salvaRichiesta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!socioId) {
      notifica('Seleziona il socio o volontario richiedente.', 'error');
      return;
    }
    if (!attivitaOEventoRiferimento.trim()) {
      notifica("Indica l'attività o l'evento istituzionale di riferimento.", 'error');
      return;
    }
    if (riepilogoCalcoli.totaleRimborso <= 0) {
      notifica("Inserisci almeno una voce di spesa con importo superiore a zero.", 'error');
      return;
    }
    if (riepilogoCalcoli.superaLimiteGiornaliero || riepilogoCalcoli.superaLimiteMensile) {
      notifica(
        "Attenzione (Art. 17 c. 4 D.Lgs. 117/2017): le spese autocertificate senza giustificativo non possono superare € 10,00 giornalieri né € 150,00 mensili.",
        'error'
      );
      return;
    }
    if (
      riepilogoCalcoli.totaleDocumentato > 0 &&
      allegatiEsistenti.length + fileSelezionati.length === 0
    ) {
      notifica(
        'Hai inserito spese documentate: è obbligatorio allegare almeno un giustificativo (jpg, jpeg, png, txt, doc, docx, xls, xlsx, vcf, pdf).',
        'error'
      );
      return;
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
        vociSpesa: vociSpesa.map((v) => ({
          ...v,
          descrizione: v.descrizione.trim(),
          numeroDocumento: v.numeroDocumento?.trim() || '',
          importo: Number((Number(v.importo) || 0).toFixed(2)),
        })),
        totaleDocumentato: riepilogoCalcoli.totaleDocumentato,
        totaleAutocertificato: riepilogoCalcoli.totaleAutocertificato,
        totaleRimborso: riepilogoCalcoli.totaleRimborso,
        modalitaErogazionePreferita,
        ibanAccredito: modalitaErogazionePreferita === 'bonifico' ? ibanAccredito.trim().toUpperCase() : '',
        intestatarioConto: modalitaErogazionePreferita === 'bonifico' ? intestatarioConto.trim() : '',
        allegati: allegatiFinali,
        note: note.trim(),
      };

      if (richiestaInModifica) {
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
    const patch: Record<string, any> = { stato: nuovoStato };
    if (nuovoStato === 'approvata') patch.dataApprovazione = oggi;
    await updateDoc(doc(db, 'rimborsi_spese', r.id), patch);
  };

  const apriModaleLiquidazione = (r: RichiestaRimborsoSpese) => {
    setRichiestaDaLiquidare(r);
    setCanaleLiquidazione(r.modalitaErogazionePreferita === 'cassa' ? 'cassa' : 'banca');
    setDataLiquidazione(oggi);
  };

  const confermaLiquidazioneInPrimaNota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!richiestaDaLiquidare) return;

    const socio = soci.find((s) => s.id === richiestaDaLiquidare.socioId);
    const nomeSocio = socio ? `${socio.cognome} ${socio.nome}` : 'Socio/Volontario';
    const acrOrigine =
      richiestaDaLiquidare.organoEmittente ||
      (parseProtocollo(richiestaDaLiquidare.protocollo).acronimo === 'PR' ? 'PR' : 'TE');

    // 1. Crea movimento Uscita A.5 in Prima Nota mantenendo il collegamento al protocollo d'origine
    const movRef = await addDoc(collection(db, 'primanota'), {
      protocollo: richiestaDaLiquidare.protocollo,
      organoEmittente: acrOrigine,
      data: dataLiquidazione,
      tipo: 'uscita',
      canale: canaleLiquidazione,
      importo: richiestaDaLiquidare.totaleRimborso,
      descrizione: `Rimborso spese Art. 17 CTS (${richiestaDaLiquidare.protocollo}) - ${nomeSocio} - ${richiestaDaLiquidare.attivitaOEventoRiferimento}`,
      categoriaRunts: 'A.5',
      socioId: richiestaDaLiquidare.socioId,
      numeroRicevuta: richiestaDaLiquidare.protocollo,
      allegati: richiestaDaLiquidare.allegati || [],
      richiestaRimborsoId: richiestaDaLiquidare.id,
    });

    // 2. Aggiorna stato richiesta rimborso
    await updateDoc(doc(db, 'rimborsi_spese', richiestaDaLiquidare.id), {
      stato: 'liquidata',
      dataApprovazione: richiestaDaLiquidare.dataApprovazione || dataLiquidazione,
      dataLiquidazione,
      movimentoPrimaNotaId: movRef.id,
    });

    setRichiestaDaLiquidare(null);
  };

  const eliminaRichiesta = async (r: RichiestaRimborsoSpese) => {
    const ok = await conferma({
      titolo: 'Elimina Richiesta Rimborso',
      messaggio: `Eliminare la richiesta rimborso ${r.protocollo}?`,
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
    const w = window.open('', '_blank', 'width=920,height=720');
    if (!w) return;

    const s = soci.find((item) => item.id === r.socioId);
    const righeHtml = r.vociSpesa
      .map(
        (v, idx) => `
        <tr>
          <td style="border:1px solid #cbd5e1;padding:5px;text-align:center;">${idx + 1}</td>
          <td style="border:1px solid #cbd5e1;padding:5px;white-space:nowrap;">${v.dataSpesa}</td>
          <td style="border:1px solid #cbd5e1;padding:5px;">${LABELS_TIPOLOGIA[v.tipologia]}</td>
          <td style="border:1px solid #cbd5e1;padding:5px;">${v.descrizione}${v.numeroDocumento ? ` <br/><small>(Doc: ${v.numeroDocumento})</small>` : ''}</td>
          <td style="border:1px solid #cbd5e1;padding:5px;">${v.modalitaGiustificazione === 'documentata' ? 'Documentata' : 'Autocertificata Art. 17 c.4'}</td>
          <td style="border:1px solid #cbd5e1;padding:5px;text-align:right;font-weight:bold;">€ ${v.importo.toFixed(2)}</td>
        </tr>`
      )
      .join('');

    const elencoAllegatiHtml = r.allegati?.length
      ? r.allegati.map((a) => `<li>${a.nomeFile} (${formatDimensioneFile(a.dimensioneByte)})</li>`).join('')
      : '<li>Nessun file digitale allegato</li>';

    w.document.write(`
      <html>
        <head>
          <title>Richiesta Rimborso Spese ${r.protocollo}</title>
          <style>
            @page { size: A4 portrait; margin: 15mm; }
            body { font-family: Arial, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.45; }
            h1 { font-size: 15px; margin: 0 0 3px 0; color: ${BRAND.colorePrimarioHex}; text-transform: uppercase; }
            .sub { font-size: 10px; color: #475569; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 6px; margin-bottom: 10px; }
            .box { border: 1px solid #cbd5e1; border-radius: 5px; padding: 8px 10px; margin-bottom: 10px; background: #f8fafc; }
            .sec { font-size: 10px; font-weight: bold; text-transform: uppercase; color: #334155; margin-bottom: 4px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 10.5px; }
            th { background: #e2e8f0; border: 1px solid #cbd5e1; padding: 5px; text-align: left; }
            .decl { border: 1px solid #94a3b8; padding: 8px 10px; background: #fff; font-size: 10px; margin-bottom: 12px; }
            .signs { display: flex; justify-content: space-between; margin-top: 22px; font-size: 10.5px; }
            .sign-box { width: 45%; text-align: center; }
          </style>
        </head>
        <body>
          <h1>${BRAND.nomeEnte}</h1>
          <div class="sub">
            <strong>RICHIESTA DI RIMBORSO SPESE EFFETTIVAMENTE SOSTENUTE (ART. 17 D.LGS. 117/2017)</strong><br/>
            Protocollo: <strong>${r.protocollo}</strong> · Data presentazione: <strong>${r.dataRichiesta}</strong> · Stato: <strong>${r.stato.toUpperCase()}</strong>
          </div>

          <div class="box">
            <div class="sec">1. Dati del Richiedente</div>
            <div>
              Il/La sottoscritto/a <strong>${s ? `${s.cognome} ${s.nome}` : ''}</strong>,
              nato/a a <strong>${s?.luogoNascita || '________________'}</strong> il <strong>${s?.dataNascita || '____/____/______'}</strong>,
              C.F. <strong>${s?.codiceFiscale || '____________________'}</strong>,
              residente in <strong>${s?.indirizzo || '________________________________________'}</strong>,
              in qualità di <strong>${r.qualificaRichiedente.replace(/_/g, ' ').toUpperCase()}</strong>
              ${s?.numeroTessera ? `(Tessera n. ${s.numeroTessera})` : ''}.
            </div>
          </div>

          <div class="box">
            <div class="sec">2. Attività Istituzionale e Autorizzazione</div>
            <div><strong>Attività / Evento di riferimento:</strong> ${r.attivitaOEventoRiferimento}</div>
            <div><strong>Delibera autorizzativa del Consiglio Direttivo:</strong> ${r.deliberaAutorizzazioneRif || 'Conforme ai criteri generali approvati dall’Organo di Amministrazione'}</div>
          </div>

          <div class="sec">3. Distinta Analitica delle Spese Sostenute</div>
          <table>
            <thead>
              <tr>
                <th style="width:28px;text-align:center;">#</th>
                <th style="width:74px;">Data</th>
                <th>Tipologia Spesa</th>
                <th>Descrizione e Rif. Giustificativo</th>
                <th style="width:125px;">Giustificazione</th>
                <th style="width:75px;text-align:right;">Importo</th>
              </tr>
            </thead>
            <tbody>
              ${righeHtml}
            </tbody>
          </table>

          <div class="box" style="text-align:right;">
            <div>Totale spese documentate con giustificativo: <strong>€ ${r.totaleDocumentato.toFixed(2)}</strong></div>
            <div>Totale spese autocertificate (ex Art. 17 c. 4 CTS): <strong>€ ${r.totaleAutocertificato.toFixed(2)}</strong></div>
            <div style="font-size:12px;margin-top:4px;color:${BRAND.colorePrimarioHex};">
              <strong>TOTALE GENERALE RIMBORSO RICHIESTO: € ${r.totaleRimborso.toFixed(2)}</strong>
            </div>
          </div>

          <div class="decl">
            <div class="sec">4. Dichiarazione Sostitutiva di Atto di Notorietà (Artt. 46, 47 e 76 D.P.R. 28/12/2000, n. 445)</div>
            Il/La sottoscritto/a, consapevole delle sanzioni penali previste dall'art. 76 del D.P.R. 445/2000 in caso di dichiarazioni mendaci o falsità in atti, <strong>DICHIARA</strong> sotto la propria personale responsabilità:
            <ul style="margin:4px 0 4px 16px;padding:0;">
              <li>che tutte le spese sopra elencate sono state effettivamente sostenute in nome e/o per conto dell’Associazione esclusivamente per lo svolgimento dell’attività istituzionale indicata al punto 2;</li>
              <li>che per tali spese non è stato né sarà richiesto o percepito alcun rimborso da altri enti o soggetti terzi;</li>
              <li>che gli eventuali importi autocertificati rientrano nei limiti massimi di € 10,00 giornalieri e € 150,00 mensili stabiliti dall’art. 17, comma 4, del D.Lgs. 117/2017 e dalle condizioni deliberate dall’Organo di Amministrazione;</li>
              <li>che l’attività prestata ha carattere gratuito e non costituisce rapporto di lavoro subordinato o autonomo.</li>
            </ul>
            <div><strong>Modalità di erogazione richiesta:</strong> ${
              r.modalitaErogazionePreferita === 'bonifico'
                ? `Bonifico bancario su IBAN <strong>${r.ibanAccredito || '______________________________'}</strong> (Intestatario: ${r.intestatarioConto || ''})`
                : 'Quietanza per cassa'
            }</div>
          </div>

          <div style="font-size:10px;margin-bottom:8px;">
            <strong>Giustificativi digitali archiviati a sistema:</strong>
            <ul style="margin:2px 0 0 16px;padding:0;">${elencoAllegatiHtml}</ul>
          </div>

          <div class="signs">
            <div class="sign-box">
              Luogo e data: ________________________<br/><br/>
              <strong>Firma del Richiedente</strong><br/><br/>
              ____________________________________
            </div>
            <div class="sign-box">
              Visto di verifica contabile e autorizzazione al pagamento<br/><br/>
              <strong>Il Presidente / Il Tesoriere</strong><br/><br/>
              ____________________________________
            </div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    w.document.close();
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

  return (
    <div className="space-y-5">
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
                      <span className="text-xs text-slate-500">Data: {r.dataRichiesta}</span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-1.5">
                      {socio ? `${socio.cognome} ${socio.nome} (#${socio.numeroTessera})` : 'Socio non trovato'} ·{' '}
                      <span className="font-normal text-slate-600">{r.attivitaOEventoRiferimento}</span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      Documentato: <strong>{formatEuro(r.totaleDocumentato)}</strong> · Autocertificato:{' '}
                      <strong>{formatEuro(r.totaleAutocertificato)}</strong> · Totale:{' '}
                      <strong className="text-slate-900">{formatEuro(r.totaleRimborso)}</strong>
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
                        <CheckCircle2 className="w-3.5 h-3.5" /> Liquida in Prima Nota (A.5)
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => stampaModelloRimborsoA4(r)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold"
                    >
                      <Printer className="w-3.5 h-3.5" /> Stampa Modello A4
                    </button>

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

            <form onSubmit={salvaRichiesta} className="space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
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
                          {s.cognome} {s.nome} (#{s.numeroTessera})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Qualifica nel contesto</label>
                  <select
                    value={qualificaRichiedente}
                    onChange={(e) => setQualificaRichiedente(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="volontario">Volontario (Art. 17 CTS)</option>
                    <option value="socio">Socio Ordinario / Fondatore</option>
                    <option value="componente_organo_sociale">Componente Organo Sociale</option>
                  </select>
                </div>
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
                  <label className="block text-xs font-bold text-slate-600 mb-1">Rif. Delibera CD Autorizzativa</label>
                  <input
                    type="text"
                    placeholder="es. Delibera CD n. 4 del 15/10/2026"
                    value={deliberaAutorizzazioneRif}
                    onChange={(e) => setDeliberaAutorizzazioneRif(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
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

              {/* VOCI DI SPESA */}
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
                  {vociSpesa.map((v, idx) => (
                    <div key={v.id} className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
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
                            <option value="autocertificata_art17_c4">Autocertificata (Art. 17 c.4)</option>
                          </select>
                        </div>
                      </div>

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
                  ))}
                </div>

                {/* AVVISO SOGLIE ART. 17 COMMA 4 */}
                {(riepilogoCalcoli.superaLimiteGiornaliero || riepilogoCalcoli.superaLimiteMensile) && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-300 text-red-800 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <strong>Limite normativo superato (Art. 17, comma 4, D.Lgs. 117/2017):</strong> le spese
                      autocertificate senza pezza d'appoggio non possono superare <strong>10,00 €/giorno</strong> né{' '}
                      <strong>150,00 €/mese</strong>. Riduci l'importo autocertificato o allega il giustificativo
                      fiscale.
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap justify-between items-center pt-2 border-t border-slate-200 text-xs">
                  <div>
                    Documentato: <strong>{formatEuro(riepilogoCalcoli.totaleDocumentato)}</strong> · Autocertificato:{' '}
                    <strong>{formatEuro(riepilogoCalcoli.totaleAutocertificato)}</strong>
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    Totale Rimborso: {formatEuro(riepilogoCalcoli.totaleRimborso)}
                  </div>
                </div>
              </div>

              {/* UPLOAD ALLEGATI GIUSTIFICATIVI */}
              <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4 text-blue-800" />
                      Giustificativi di Spesa Allegati{' '}
                      {riepilogoCalcoli.totaleDocumentato > 0 && (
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

              {/* MODALITÀ PAGAMENTO */}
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

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Note</label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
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

      {/* MODALE LIQUIDAZIONE IN PRIMA NOTA A.5 */}
      {richiestaDaLiquidare && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">Liquida Rimborso in Prima Nota (A.5)</h3>
              <button onClick={() => setRichiestaDaLiquidare(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={confermaLiquidazioneInPrimaNota} className="space-y-3 text-sm">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div>Protocollo: <strong>{richiestaDaLiquidare.protocollo}</strong></div>
                <div>Importo da liquidare: <strong>{formatEuro(richiestaDaLiquidare.totaleRimborso)}</strong></div>
                <div>Voce RUNTS: <strong>A.5) Uscite diverse di gestione (rimborsi Art. 17)</strong></div>
                <div>Allegati trasferiti automaticamente: <strong>{richiestaDaLiquidare.allegati?.length || 0}</strong></div>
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

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRichiestaDaLiquidare(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold"
                >
                  Conferma e Registra Uscita
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}