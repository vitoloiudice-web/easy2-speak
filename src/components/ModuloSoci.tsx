import React, { useState, useMemo, useRef } from 'react';
import {
  collection, addDoc, updateDoc, deleteDoc, doc, writeBatch
} from 'firebase/firestore';
import { db } from '../firebase';
import { type AnagraficaEnte, type CaricaAssociativa, type MovimentoPrimaNota, type RichiestaRimborsoSpese, type Socio, type QualificaSocio, type CanaleContabile, type Tirocinio, type TurnoEvento, type VerbaleAssemblea, type VerbaleConsiglio } from '../types';
import { BRAND } from '../branding';
import { generaNumeroProtocollo } from '../utils/protocollo';
import { annoLocale, formatEuro, oggiLocaleIso } from '../utils/date';
import { calcolaEtichettaAnnoMese, escapeHtml, formatDenominazioneEnte, stampaDocumentoHtml } from '../utils/stampa';
import { useDialog } from './DialogProvider';
import {
  UserPlus, Search, MessageCircle, Download, Upload,
  Edit2, Trash2, CheckCircle2, AlertCircle, X, Zap
} from 'lucide-react';
import { BarraDistribuzione, PALETTE_RIPOSANTE } from './ui/GraficiAssociativi';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';
import { BottoneStampa } from './ui/BottoneStampa';

interface Props {
  soci: Socio[];
  protocolliEsistenti?: string[];
  anagraficaEnte?: AnagraficaEnte | null;
  movimenti?: MovimentoPrimaNota[];
  cariche?: CaricaAssociativa[];
  rimborsi?: RichiestaRimborsoSpese[];
  turni?: TurnoEvento[];
  verbAssemblee?: VerbaleAssemblea[];
  verbConsigli?: VerbaleConsiglio[];
  tirocini?: Tirocinio[];
}

export default function ModuloSoci({
  soci,
  protocolliEsistenti = [],
  anagraficaEnte = null,
  movimenti = [],
  cariche = [],
  rimborsi = [],
  turni = [],
  verbAssemblee = [],
  verbConsigli = [],
  tirocini = [],
}: Props) {
  const { conferma, notifica } = useDialog();
  const [ricerca, setRicerca] = useState('');
  const [filtroStato, setFiltroStato] = useState<'tutti' | 'regola' | 'scaduti' | 'volontari'>('tutti');
  const [modaleAperto, setModaleAperto] = useState(false);
  const [modalitaRapida, setModalitaRapida] = useState(false);
  const [socioInModifica, setSocioInModifica] = useState<Socio | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Modale Sprint 19: Rinnova Quota + Prima Nota (A.1) + Ricevuta
  const [socioRinnovo, setSocioRinnovo] = useState<Socio | null>(null);
  const [rinnovoNuovaScadenza, setRinnovoNuovaScadenza] = useState('');
  const [rinnovoDataPagamento, setRinnovoDataPagamento] = useState('');
  const [rinnovoImporto, setRinnovoImporto] = useState('20');
  const [rinnovoCanale, setRinnovoCanale] = useState<CanaleContabile>('banca');
  const [rinnovoRegistraPrimaNota, setRinnovoRegistraPrimaNota] = useState(true);
  const [rinnovoStampaRicevuta, setRinnovoStampaRicevuta] = useState(true);
  const [rinnovoSalvataggio, setRinnovoSalvataggio] = useState(false);

  const oggi = oggiLocaleIso();
  const annoCorrente = annoLocale();
  const fineAnnoCorrente = `${annoCorrente}-12-31`;

  // Calcolo prossimo numero tessera progressivo
  const prossimoNumeroTessera = useMemo(() => {
    if (soci.length === 0) return 1;
    return Math.max(...soci.map((s) => s.numeroTessera || 0)) + 1;
  }, [soci]);

  // Stato form anagrafica
  const [form, setForm] = useState<Omit<Socio, 'id'>>({
    numeroTessera: prossimoNumeroTessera,
    nome: '',
    cognome: '',
    codiceFiscale: '',
    dataNascita: '',
    luogoNascita: '',
    indirizzo: '',
    telefono: '',
    email: '',
    qualifica: 'ordinario',
    dataAmmissione: oggi,
    scadenzaQuota: fineAnnoCorrente,
    stato: 'attivo',
    isVolontario: false,
    scadenzaAssicurazioneVolontario: '',
    note: '',
    consensoPrivacyData: '',
    consensoImmagini: false,
    consensoComunicazioni: false,
  });

  const apriNuovoSocio = (rapido = false) => {
    setSocioInModifica(null);
    setModalitaRapida(rapido);
    setForm({
      numeroTessera: prossimoNumeroTessera,
      nome: '',
      cognome: '',
      codiceFiscale: '',
      dataNascita: '',
      luogoNascita: '',
      indirizzo: '',
      telefono: '',
      email: '',
      qualifica: 'ordinario',
      dataAmmissione: oggi,
      scadenzaQuota: fineAnnoCorrente,
      stato: 'attivo',
      isVolontario: false,
      scadenzaAssicurazioneVolontario: '',
      note: '',
      consensoPrivacyData: '',
      consensoImmagini: false,
      consensoComunicazioni: false,
    });
    setModaleAperto(true);
  };

  const apriModifica = (socio: Socio) => {
    setSocioInModifica(socio);
    setModalitaRapida(false);
    const { id, ...dati } = socio;
    setForm(dati);
    setModaleAperto(true);
  };

  const salvaSocio = async (e: React.FormEvent) => {
    e.preventDefault();
    const cfNorm = form.codiceFiscale.toUpperCase().replace(/\s+/g, '');
    const tesseraNum = Number(form.numeroTessera);

    const dupTessera = soci.find(
      (s) => s.id !== socioInModifica?.id && s.numeroTessera === tesseraNum
    );
    if (dupTessera) {
      notifica(
        `Numero tessera #${tesseraNum} già assegnato a ${dupTessera.cognome} ${dupTessera.nome}.`,
        'error'
      );
      return;
    }

    if (cfNorm) {
      const dupCf = soci.find(
        (s) =>
          s.id !== socioInModifica?.id &&
          (s.codiceFiscale || '').toUpperCase().replace(/\s+/g, '') === cfNorm
      );
      if (dupCf) {
        notifica(
          `Codice fiscale "${cfNorm}" già presente per ${dupCf.cognome} ${dupCf.nome} (Tessera #${dupCf.numeroTessera}).`,
          'error'
        );
        return;
      }
    }

    const payload = {
      ...form,
      numeroTessera: tesseraNum,
      codiceFiscale: cfNorm,
      telefono: form.telefono.replace(/\s+/g, ''),
      aggiornatoIl: new Date().toISOString(),
    };

    try {
      if (socioInModifica) {
        await updateDoc(doc(db, 'soci', socioInModifica.id), payload);
        notifica('Scheda socio aggiornata.', 'success');
      } else {
        await addDoc(collection(db, 'soci'), payload);
        notifica(`Socio ${payload.cognome} ${payload.nome} inserito (#${tesseraNum}).`, 'success');
      }
      setModaleAperto(false);
    } catch (err: any) {
      notifica(err?.message || 'Errore durante il salvataggio del socio.', 'error');
    }
  };

  const contaRiferimentiSocio = (socioId: string) => {
    const movC = movimenti.filter((m) => m.socioId === socioId).length;
    const carC = cariche.filter((c) => c.socioId === socioId).length;
    const rimC = rimborsi.filter((r) => r.socioId === socioId).length;
    const turC = turni.filter(
      (t) => (t.assegnatiIds || []).includes(socioId) || (t.presentiIds || []).includes(socioId)
    ).length;
    const vaC = verbAssemblee.filter((v) => (v.presentiIds || []).includes(socioId)).length;
    const vcC = verbConsigli.filter((v) => (v.presentiIds || []).includes(socioId)).length;
    const tirC = tirocini.filter((t) => t.socioIdCollegato === socioId).length;
    return {
      movC,
      carC,
      rimC,
      turC,
      vaC,
      vcC,
      tirC,
      totale: movC + carC + rimC + turC + vaC + vcC + tirC,
    };
  };

  const eliminaSocio = async (socio: Socio) => {
    const rif = contaRiferimentiSocio(socio.id);
    if (rif.totale > 0) {
      const okCessa = await conferma({
        titolo: 'Socio collegato ad atti o movimenti storici',
        messaggio: `${socio.cognome} ${socio.nome} è collegato a ${rif.totale} record (Prima Nota: ${rif.movC}, Cariche: ${rif.carC}, Rimborsi: ${rif.rimC}, Turni: ${rif.turC}, Verbali: ${rif.vaC + rif.vcC}, Tirocini: ${rif.tirC}). Per preservare l'integrità storica (Art. 2220 c.c. / RUNTS) l'eliminazione definitiva è bloccata. Vuoi impostarlo come "Cessato" e anonimizzare recapiti personali (Art. 17 GDPR)?`,
        testoConferma: 'Cessa e Anonimizza Recapiti',
      });
      if (!okCessa) return;
      try {
        await updateDoc(doc(db, 'soci', socio.id), {
          stato: 'cessato',
          isVolontario: false,
          dataCessazioneVolontario: socio.dataCessazioneVolontario || oggi,
          indirizzo: '',
          telefono: '',
          email: '',
          dataNascita: '',
          luogoNascita: '',
          anonimizzatoIl: new Date().toISOString(),
          aggiornatoIl: new Date().toISOString(),
        });
        if (socioInModifica?.id === socio.id) {
          setSocioInModifica(null);
          setModaleAperto(false);
        }
        notifica(
          `Socio #${socio.numeroTessera} impostato come cessato con recapiti anonimizzati (storico contabile conservato).`,
          'success'
        );
      } catch (err: any) {
        notifica(err?.message || 'Errore durante la cessazione/anonimizzazione.', 'error');
      }
      return;
    }

    const ok = await conferma({
      titolo: 'Elimina Socio',
      messaggio: `Confermi l'eliminazione definitiva di ${socio.cognome} ${socio.nome} dal Libro Soci?`,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'soci', socio.id));
      if (socioInModifica?.id === socio.id) {
        setSocioInModifica(null);
        setModaleAperto(false);
      }
      notifica(`Socio ${socio.cognome} ${socio.nome} eliminato.`, 'success');
    } catch (err: any) {
      notifica(err?.message || "Errore durante l'eliminazione del socio.", 'error');
    }
  };

  // Sprint 19: Apertura modale Rinnova Quota + Prima Nota (A.1) + Ricevuta
  const apriModaleRinnovo = (socio: Socio) => {
    const annoProssimo = new Date().getFullYear() + 1;
    const nuovaScadenza = socio.scadenzaQuota < oggi
      ? fineAnnoCorrente
      : `${annoProssimo}-12-31`;
    setSocioRinnovo(socio);
    setRinnovoNuovaScadenza(nuovaScadenza);
    setRinnovoDataPagamento(oggi);
    setRinnovoImporto('20');
    setRinnovoCanale('banca');
    setRinnovoRegistraPrimaNota(true);
    setRinnovoStampaRicevuta(true);
  };

  const stampaRicevutaQuota = (params: {
    socio: Socio;
    protocollo: string;
    dataPagamento: string;
    importo: number;
    canale: CanaleContabile;
    nuovaScadenza: string;
  }) => {
    const importoFmt = formatEuro(params.importo);
    const notaFiscale = anagraficaEnte?.iscrittaRunts
      ? 'Operazione non rilevante ai fini IVA fino al 31/12/2035 (art. 4 D.P.R. 633/72) e disciplinata ai fini IRES dal Codice del Terzo Settore (artt. 79 e 85 D.Lgs. 117/2017, dal 01/01/2026).'
      : 'Operazione fuori campo IVA ai sensi art. 4 D.P.R. 633/72 (proroga 31/12/2035); verificare regime IRES (ETS RUNTS art. 79/85 CTS).';
    const bodyHtml = `
      <div class="doc-box">
        <p><strong>Protocollo / N.:</strong> ${escapeHtml(params.protocollo)} &nbsp;|&nbsp; <strong>Data:</strong> ${escapeHtml(params.dataPagamento)}</p>
        <p><strong>Socio:</strong> ${escapeHtml(params.socio.cognome)} ${escapeHtml(params.socio.nome)} (Tessera #${params.socio.numeroTessera})</p>
        <p><strong>Codice Fiscale:</strong> ${escapeHtml(params.socio.codiceFiscale || 'non indicato')}</p>
        <p><strong>Causale:</strong> Rinnovo quota associativa annuale — validità fino al ${escapeHtml(params.nuovaScadenza)}</p>
        <p><strong>Modalità:</strong> ${params.canale === 'banca' ? 'Mezzo tracciabile (Banca/Bonifico/POS)' : 'Contanti'}</p>
        <div class="doc-amount">Importo: ${escapeHtml(importoFmt)}</div>
        <div class="doc-note">${notaFiscale}</div>
        <div class="doc-sign-row">
          <div class="doc-sign-col"></div>
          <div class="doc-sign-col" style="text-align:right;">Il Tesoriere / Legale Rappresentante<br/><br/>___________________________</div>
        </div>
      </div>
    `;
    stampaDocumentoHtml('Ricevuta di Incasso Quota Associativa', bodyHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      sottotitolo: `Socio: <strong>${escapeHtml(params.socio.cognome)} ${escapeHtml(params.socio.nome)}</strong> · Tessera #${params.socio.numeroTessera}`,
    });
  };

  const confermaRinnovoQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!socioRinnovo || rinnovoSalvataggio) return;
    const importoNum = parseFloat(rinnovoImporto.replace(',', '.'));
    if (rinnovoRegistraPrimaNota && (!Number.isFinite(importoNum) || importoNum <= 0)) {
      notifica('Inserisci un importo quota valido superiore a zero.', 'error');
      return;
    }

    setRinnovoSalvataggio(true);
    try {
      const protQuota = generaNumeroProtocollo(rinnovoDataPagamento, protocolliEsistenti, 'TE');
      const batch = writeBatch(db);
      batch.update(doc(db, 'soci', socioRinnovo.id), {
        scadenzaQuota: rinnovoNuovaScadenza,
        stato: 'attivo',
        aggiornatoIl: new Date().toISOString(),
      });

      if (rinnovoRegistraPrimaNota) {
        const movRef = doc(collection(db, 'primanota'));
        batch.set(movRef, {
          protocollo: protQuota,
          organoEmittente: 'TE',
          data: rinnovoDataPagamento,
          tipo: 'entrata',
          canale: rinnovoCanale,
          canaleDestinazione: null,
          importo: Number(importoNum.toFixed(2)),
          descrizione: `Quota associativa ${rinnovoNuovaScadenza.slice(0, 4)} — ${socioRinnovo.cognome} ${socioRinnovo.nome} (Tessera #${socioRinnovo.numeroTessera})`,
          categoriaRunts: 'A.1',
          socioId: socioRinnovo.id,
          numeroRicevuta: protQuota,
          allegati: [],
        });
      }

      await batch.commit();

      const socioSnapshot = socioRinnovo;
      setSocioRinnovo(null);

      notifica(
        rinnovoRegistraPrimaNota
          ? `Quota rinnovata al ${rinnovoNuovaScadenza} e registrata in Prima Nota (${protQuota}).`
          : `Quota rinnovata fino al ${rinnovoNuovaScadenza}.`,
        'success'
      );

      if (rinnovoStampaRicevuta && Number.isFinite(importoNum) && importoNum > 0) {
        stampaRicevutaQuota({
          socio: socioSnapshot,
          protocollo: rinnovoRegistraPrimaNota ? protQuota : `RIC-${rinnovoDataPagamento}`,
          dataPagamento: rinnovoDataPagamento,
          importo: importoNum,
          canale: rinnovoCanale,
          nuovaScadenza: rinnovoNuovaScadenza,
        });
      }
    } catch (err: any) {
      notifica(err?.message || 'Errore durante il rinnovo quota.', 'error');
    } finally {
      setRinnovoSalvataggio(false);
    }
  };

  // Sprint 22: Stampa Domanda Ammissione Socio + Consenso Privacy GDPR A4
  const stampaDomandaAmmissione = (s: Socio) => {
    const bodyHtml = `
      <div class="doc-box">
        <h3 class="doc-sec" style="margin-top:0;">Dati Anagrafici del Richiedente</h3>
        <p>
          <strong>Cognome e Nome:</strong> ${escapeHtml(s.cognome)} ${escapeHtml(s.nome)}<br/>
          <strong>Codice Fiscale:</strong> ${escapeHtml(s.codiceFiscale || '________________')}<br/>
          <strong>Nato/a a:</strong> ${escapeHtml(s.luogoNascita || '________________')} <strong>il:</strong> ${escapeHtml(s.dataNascita || '____/____/______')}<br/>
          <strong>Indirizzo:</strong> ${escapeHtml(s.indirizzo || '____________________________________')}<br/>
          <strong>Telefono:</strong> ${escapeHtml(s.telefono || '________________')} &nbsp;|&nbsp; <strong>Email:</strong> ${escapeHtml(s.email || '________________')}<br/>
          <strong>Qualifica richiesta:</strong> ${escapeHtml(s.qualifica)} &nbsp;|&nbsp; <strong>Volontario Art. 17 CTS:</strong> ${s.isVolontario ? 'SÌ' : 'NO'}
        </p>
        <p>
          Il/La sottoscritto/a chiede di essere ammesso/a quale socio/a di <strong>${escapeHtml(formatDenominazioneEnte(anagraficaEnte))}</strong>,
          dichiarando di condividere le finalità istituzionali e di accettare lo Statuto sociale e gli eventuali regolamenti interni.
        </p>
        <h3 class="doc-sec">Informativa Sintetica e Consensi Privacy (Art. 13 GDPR)</h3>
        <p style="font-size:10px;color:#334155;">
          I dati personali saranno trattati esclusivamente per gestione del rapporto associativo, obblighi di legge (RUNTS, fiscali, assicurativi Art. 18 CTS) e comunicazioni istituzionali. L'interessato può esercitare in ogni momento i diritti di accesso, rettifica e cancellazione (Artt. 15–22 GDPR) rivolgendosi al Titolare del trattamento.
        </p>
        <p style="margin-top:8px;">
          <span class="doc-check">${s.consensoPrivacyData ? '✓' : '&nbsp;'}</span> Presa visione dell'informativa privacy ${s.consensoPrivacyData ? `(data: ${escapeHtml(s.consensoPrivacyData)})` : '(obbligatoria)'}<br/>
          <span class="doc-check">${s.consensoComunicazioni ? '✓' : '&nbsp;'}</span> Consenso a comunicazioni/avvisi associativi via email o WhatsApp<br/>
          <span class="doc-check">${s.consensoImmagini ? '✓' : '&nbsp;'}</span> Consenso a riprese foto/video istituzionali durante eventi dell'associazione
        </p>
        <div class="doc-sign-row">
          <div class="doc-sign-col">Luogo e data: ${escapeHtml(s.dataAmmissione || oggi)}</div>
          <div class="doc-sign-col" style="text-align:right;">Firma del Richiedente<br/><br/>___________________________</div>
        </div>
        <div class="doc-note">
          <strong>Spazio riservato al Consiglio Direttivo:</strong> Domanda esaminata ed accolta nella seduta del ____/____/______ · Delibera n. __________
        </div>
      </div>
    `;
    stampaDocumentoHtml('Domanda di Ammissione a Socio e Consenso Privacy (GDPR)', bodyHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      sottotitolo: `Ai sensi del D.Lgs. 117/2017 (CTS) e Reg. UE 2016/679 (GDPR) · Tessera #${s.numeroTessera}`,
    });
  };

  // Generatore link WhatsApp precompilato
  const apriWhatsAppSollecito = (socio: Socio) => {
    let tel = socio.telefono.replace(/[^0-9]/g, '');
    if (!tel) {
      notifica('Numero di telefono mancante per questo socio.', 'error');
      return;
    }
    if (tel.length === 10 && tel.startsWith('3')) {
      tel = '39' + tel;
    }
    const messaggio = `Ciao ${socio.nome}, ti ricordiamo che la tua quota associativa (Tessera n. ${socio.numeroTessera}) risulta in scadenza/scaduta il ${socio.scadenzaQuota}. Restiamo a disposizione per il rinnovo. Grazie!`;
    const link = document.createElement('a');
    link.href = `https://wa.me/${tel}?text=${encodeURIComponent(messaggio)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export Libro Soci CSV (separatore ; per compatibilità diretta con Excel italiano)
  const esportaCSV = () => {
    const intestazioni = [
      'N. Tessera', 'Cognome', 'Nome', 'Codice Fiscale', 'Data Nascita',
      'Luogo Nascita', 'Indirizzo', 'Telefono', 'Email', 'Qualifica',
      'Data Ammissione', 'Scadenza Quota', 'Volontario', 'Scad. Assicurazione'
    ];
    const righe = sociOrdinati.map((s) => [
      s.numeroTessera, s.cognome, s.nome, s.codiceFiscale, s.dataNascita,
      s.luogoNascita, s.indirizzo, s.telefono, s.email, s.qualifica,
      s.dataAmmissione, s.scadenzaQuota, s.isVolontario ? 'SI' : 'NO',
      s.scadenzaAssicurazioneVolontario || ''
    ].map((campo) => `"${String(campo ?? '').replace(/"/g, '""')}"`).join(';'));

    const csvContent = '\uFEFF' + [intestazioni.join(';'), ...righe].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `libro_soci_${oggi}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Import CSV con deduplica Codice Fiscale (sia verso soci esistenti che nel file stesso)
  const importaCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evento) => {
      const testo = evento.target?.result as string;
      const righe = testo.split(/\r?\n/).filter((r) => r.trim() !== '');
      if (righe.length <= 1) return;

      const cfEsistenti = new Set(
        soci
          .map((s) => (s.codiceFiscale || '').replace(/\s+/g, '').toUpperCase())
          .filter(Boolean)
      );

      let batch = writeBatch(db);
      let opsInBatch = 0;
      const MAX_OPS_BATCH = 400;
      let tesseraCorrente = prossimoNumeroTessera;
      let importati = 0;
      let duplicatiSaltati = 0;

      for (let i = 1; i < righe.length; i++) {
        const sep = righe[i].includes(';') ? ';' : ',';
        const cols = righe[i].split(sep).map((c) => c.replace(/^"|"$/g, '').trim());
        if (!cols[0] && !cols[1]) continue;

        const cfNormalizzato = (cols[2] || '').replace(/\s+/g, '').toUpperCase();
        if (cfNormalizzato && cfEsistenti.has(cfNormalizzato)) {
          duplicatiSaltati++;
          continue;
        }
        if (cfNormalizzato) {
          cfEsistenti.add(cfNormalizzato);
        }

        const nuovoRef = doc(collection(db, 'soci'));
        batch.set(nuovoRef, {
          numeroTessera: tesseraCorrente++,
          cognome: cols[0] || '',
          nome: cols[1] || '',
          codiceFiscale: cfNormalizzato,
          dataNascita: cols[3] || '',
          luogoNascita: cols[4] || '',
          indirizzo: cols[5] || '',
          telefono: cols[6] || '',
          email: cols[7] || '',
          qualifica: 'ordinario',
          dataAmmissione: oggi,
          scadenzaQuota: fineAnnoCorrente,
          stato: 'attivo',
          isVolontario: false
        });
        importati++;
        opsInBatch++;
        if (opsInBatch >= MAX_OPS_BATCH) {
          await batch.commit();
          batch = writeBatch(db);
          opsInBatch = 0;
        }
      }

      if (opsInBatch > 0) {
        await batch.commit();
      }
      const msg =
        duplicatiSaltati > 0
          ? `Importazione completata: ${importati} soci aggiunti, ${duplicatiSaltati} duplicati CF saltati.`
          : `Importazione completata: ${importati} soci aggiunti al database.`;
      notifica(msg, importati > 0 ? 'success' : 'info');
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file, 'UTF-8');
  };

  // Filtraggio e ordinamento deterministico
  const sociOrdinati = useMemo(() => {
    return [...soci]
      .sort((a, b) => a.numeroTessera - b.numeroTessera)
      .filter((s) => {
        const matchTesto =
          `${s.cognome} ${s.nome} ${s.codiceFiscale} ${s.numeroTessera}`
            .toLowerCase()
            .includes(ricerca.toLowerCase());

        if (!matchTesto) return false;
        if (filtroStato === 'regola') return s.scadenzaQuota >= oggi;
        if (filtroStato === 'scaduti') return s.scadenzaQuota < oggi;
        if (filtroStato === 'volontari') return s.isVolontario;
        return true;
      });
  }, [soci, ricerca, filtroStato, oggi]);

  const totaleInRegola = soci.filter((s) => s.scadenzaQuota >= oggi).length;
  const totaleScaduti = soci.filter((s) => s.scadenzaQuota < oggi).length;
  const totaleVolontari = soci.filter((s) => s.isVolontario).length;

  const stampaElencoSoci = () => {
    const ordinatiData = [...sociOrdinati].sort((a, b) => {
      const cmp = (a.dataAmmissione || '').localeCompare(b.dataAmmissione || '');
      if (cmp !== 0) return cmp;
      return (a.numeroTessera || 0) - (b.numeroTessera || 0);
    });
    const annoRaw = calcolaEtichettaAnnoMese(ordinatiData.map((s) => s.dataAmmissione));
    const anno = /^\d{4}/.test(annoRaw) ? annoRaw.slice(0, 4) : annoCorrente;
    const righeHtml =
      ordinatiData.length > 0
        ? ordinatiData
            .map((s) => {
              const inRegola = s.scadenzaQuota >= oggi;
              return `
              <tr>
                <td class="pdf-nowrap">#${String(s.numeroTessera).padStart(3, '0')}</td>
                <td class="pdf-nowrap">${escapeHtml(s.dataAmmissione || '-')}</td>
                <td><strong>${escapeHtml(s.cognome)} ${escapeHtml(s.nome)}</strong>${s.isVolontario ? ' [Vol.]' : ''}</td>
                <td class="pdf-nowrap">${escapeHtml(s.codiceFiscale || '-')}</td>
                <td class="pdf-nowrap">${escapeHtml(s.qualifica)}</td>
                <td class="pdf-nowrap">${escapeHtml(s.scadenzaQuota)} (${inRegola ? 'In regola' : 'Scaduta'})</td>
              </tr>`;
            })
            .join('')
        : '<tr><td colspan="6" class="pdf-empty">Nessun socio presente per il filtro selezionato.</td></tr>';

    const corpoHtml = `
      <table>
        <thead>
          <tr>
            <th style="width:9%;">Tess.</th>
            <th style="width:13%;">Ammissione</th>
            <th style="width:27%;">Cognome e Nome</th>
            <th style="width:20%;">Codice Fiscale</th>
            <th style="width:12%;">Qualifica</th>
            <th style="width:19%;">Scadenza Quota</th>
          </tr>
        </thead>
        <tbody>${righeHtml}</tbody>
      </table>
      <div class="pdf-footer-meta">
        <div>Totale soci in elenco: <strong>${ordinatiData.length}</strong></div>
        <div>Stato filtro: ${escapeHtml(filtroStato)} · In regola: ${totaleInRegola} · Scaduti: ${totaleScaduti}</div>
      </div>
    `;

    stampaDocumentoHtml('Elenco Libro Soci', corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      nomeFilePdf: `Elenco Soci_${anno}_${filtroStato}.pdf`,
      sottotitolo: `Anno riferimento: <strong>${escapeHtml(anno)}</strong> · Stato: <strong>${escapeHtml(
        filtroStato
      )}</strong> · Ordinato per data ammissione`,
    });
  };

  return (
    <div className="space-y-4">
      <GuidaModulo
        titolo="Guida Rapida Libro Soci & Volontari"
        sintesi="Regole pratiche su tessere progressive, quote annuali e qualifica Volontario Art. 17/18 CTS"
        punti={[
          {
            titolo: 'Tessera e Dati Obbligatori',
            dettaglio:
              'Il numero tessera si aggiorna in automatico. Per la validità RUNTS del Libro Soci indica sempre Codice Fiscale e data di ammissione.',
          },
          {
            titolo: 'Qualifica Volontario & Polizza',
            dettaglio:
              'Spunta "Iscritto al Registro Volontari" solo per chi svolge attività gratuita e indica la data scadenza polizza Art. 18 (obbligatoria prima dei turni e rimborsi).',
          },
          {
            titolo: 'Import / Export CSV & WhatsApp',
            dettaglio:
              'Puoi importare un elenco CSV esistente, esportare il registro in formato Excel/CSV e inviare promemoria rinnovo quota con un clic su WhatsApp.',
          },
        ]}
      />

      {/* BARRA KPI E AZIONI RAPIDE */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs text-[#526075] font-semibold">Totale Iscritti</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">{soci.length}</div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs text-[#1B7A54] font-semibold">Quote in Regola</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#1B7A54] mt-1">{totaleInRegola}</div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs text-[#A62639] font-semibold">Quote Scadute</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#A62639] mt-1">{totaleScaduti}</div>
        </div>
        <button
          onClick={() => apriNuovoSocio(true)}
          className="bg-[#1E3A6D] hover:bg-[#294982] text-white p-3.5 rounded-xl flex flex-col justify-center items-center text-center transition cursor-pointer"
        >
          <Zap className="w-5 h-5 mb-1" />
          <span className="text-xs font-bold">Inserimento Rapido</span>
          <span className="text-[11px] opacity-85">Solo dati essenziali</span>
        </button>
      </div>

      <BarraDistribuzione
        titolo="Stato Quote Sociali e Volontari"
        sottotitolo="Clicca sui segmenti in legenda per filtrare rapidamente il Libro Soci"
        valoreTotaleLabel={`${soci.length} soci`}
        segmenti={[
          {
            id: 'regola',
            label: 'Quote in regola',
            value: totaleInRegola,
            color: PALETTE_RIPOSANTE.verde,
            onClick: () => setFiltroStato('regola'),
          },
          {
            id: 'scaduti',
            label: 'Quote scadute',
            value: totaleScaduti,
            color: PALETTE_RIPOSANTE.cremisi,
            onClick: () => setFiltroStato('scaduti'),
          },
          {
            id: 'volontari',
            label: 'Iscritti Registro Volontari',
            value: totaleVolontari,
            color: PALETTE_RIPOSANTE.blu,
            onClick: () => setFiltroStato('volontari'),
          },
        ]}
      />

      {/* BARRA STRUMENTI */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <HeaderCardInfo
          infoTitolo="Libro Soci, Filtri & Import/Export CSV"
          infoTesto="Cerca per nome, cognome, CF o tessera e filtra per stato quota o qualifica Volontario. Puoi importare soci da CSV (punto e virgola), esportare l'elenco completo e aggiungere nuovi soci con numerazione tessera progressiva."
        >
          <div className="text-xs font-bold uppercase text-slate-600">Elenco &amp; Gestione Libro Soci</div>
        </HeaderCardInfo>
        <div className="flex flex-col md:flex-row gap-3 justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Cerca per cognome, nome, CF o n. tessera..."
            value={ricerca}
            onChange={(e) => setRicerca(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-blue-800"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filtroStato}
            onChange={(e) => setFiltroStato(e.target.value as any)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="tutti">Tutti ({soci.length})</option>
            <option value="regola">In regola ({totaleInRegola})</option>
            <option value="scaduti">Scaduti ({totaleScaduti})</option>
            <option value="volontari">Solo Volontari</option>
          </select>

          <button
            onClick={esportaCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 hover:bg-slate-50 rounded-lg text-sm font-medium text-slate-700"
            title="Esporta Libro Soci in CSV"
          >
            <Download className="w-4 h-4" /> CSV
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 hover:bg-slate-50 rounded-lg text-sm font-medium text-slate-700"
            title="Importa CSV (Cognome;Nome;CF;DataNascita;Luogo;Indirizzo;Tel;Email)"
          >
            <Upload className="w-4 h-4" /> Importa
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={importaCSV}
            className="hidden"
          />

          <button
            onClick={() => apriNuovoSocio(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white rounded-lg text-sm font-semibold"
          >
            <UserPlus className="w-4 h-4" /> Nuovo Socio
          </button>
        </div>
        </div>
        <div className="pt-3 border-t border-slate-200 flex justify-end">
          <BottoneStampa
            onClick={stampaElencoSoci}
            title="Stampa elenco soci ordinato per data (A4 verticale)"
          />
        </div>
      </div>

      {/* TABELLA LIBRO SOCI */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                <th className="py-3 px-4 font-bold">Tessera</th>
                <th className="py-3 px-4 font-bold">Socio</th>
                <th className="py-3 px-4 font-bold hidden md:table-cell">Codice Fiscale</th>
                <th className="py-3 px-4 font-bold">Stato Quota</th>
                <th className="py-3 px-4 font-bold text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sociOrdinati.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Nessun socio trovato. Clicca su "Nuovo Socio" per iniziare.
                  </td>
                </tr>
              ) : (
                sociOrdinati.map((s) => {
                  const inRegola = s.scadenzaQuota >= oggi;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-bold text-blue-900">
                        #{String(s.numeroTessera).padStart(3, '0')}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">
                          {s.cognome} {s.nome}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-2">
                          <span>{s.telefono || 'Nessun tel.'}</span>
                          {s.isVolontario && (
                            <span className="bg-purple-100 text-purple-800 px-1.5 py-0.5 rounded text-[10px] font-bold">
                              VOLONTARIO
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 hidden md:table-cell">
                        {s.codiceFiscale || '-'}
                      </td>
                      <td className="py-3 px-4">
                        {inRegola ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Scad. {s.scadenzaQuota}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                            <AlertCircle className="w-3.5 h-3.5" /> Scaduta ({s.scadenzaQuota})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          {!inRegola && (
                            <button
                              onClick={() => apriWhatsAppSollecito(s)}
                              className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg"
                              title="Invia sollecito su WhatsApp"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => apriModaleRinnovo(s)}
                            className="px-2 py-1 text-xs font-semibold bg-slate-100 hover:bg-blue-100 text-blue-900 rounded cursor-pointer"
                            title="Rinnova quota annuale e registra in Prima Nota (A.1)"
                          >
                            Rinnova
                          </button>
                          <BottoneStampa
                            size="xs"
                            onClick={() => stampaDomandaAmmissione(s)}
                            title="Stampa Domanda Ammissione Socio + Consenso Privacy GDPR"
                          />
                          <button
                            onClick={() => apriModifica(s)}
                            className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                            title="Modifica scheda"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => eliminaSocio(s)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                            title="Elimina socio"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODALE INSERIMENTO / MODIFICA SOCIO */}
      {modaleAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="font-bold text-lg text-slate-800">
                {socioInModifica
                  ? `Modifica Socio #${socioInModifica.numeroTessera}`
                  : modalitaRapida
                  ? 'Registrazione Rapida Socio'
                  : 'Nuova Iscrizione a Libro Soci'}
              </h3>
              <button onClick={() => setModaleAperto(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaSocio} className="space-y-4 text-sm">
              <HeaderCardInfo
                infoTitolo="Compilazione scheda socio e volontario"
                infoTesto="Numero tessera e Codice Fiscale sono verificati per evitare duplicati. Se il socio è volontario attivo, attiva la spunta relativa e compila la scadenza assicurativa (Art. 18 CTS) per l'inclusione nel Registro Volontari. Registra i consensi GDPR (privacy, immagini, comunicazioni) per la conformità alle convocazioni e all'uso foto."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida compilazione anagrafica, polizza e consensi GDPR
                </div>
              </HeaderCardInfo>
              <div className="pt-2 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  01. Identità essenziale &amp; quota *
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">N. Tessera *</label>
                  <input
                    type="number"
                    required
                    value={form.numeroTessera}
                    onChange={(e) => setForm({ ...form, numeroTessera: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Cognome *</label>
                  <input
                    type="text"
                    required
                    value={form.cognome}
                    onChange={(e) => setForm({ ...form, cognome: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Nome *</label>
                  <input
                    type="text"
                    required
                    value={form.nome}
                    onChange={(e) => setForm({ ...form, nome: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Telefono (WhatsApp)</label>
                  <input
                    type="tel"
                    placeholder="es. 3331234567"
                    value={form.telefono}
                    onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Scadenza Quota *</label>
                  <input
                    type="date"
                    required
                    value={form.scadenzaQuota}
                    onChange={(e) => setForm({ ...form, scadenzaQuota: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              </div>

              {!modalitaRapida && (
                <>
                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      02. Dati fiscali, recapiti &amp; qualifica
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Codice Fiscale</label>
                      <input
                        type="text"
                        maxLength={16}
                        value={form.codiceFiscale}
                        onChange={(e) => setForm({ ...form, codiceFiscale: e.target.value.toUpperCase() })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Data Nascita</label>
                      <input
                        type="date"
                        value={form.dataNascita}
                        onChange={(e) => setForm({ ...form, dataNascita: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Luogo Nascita</label>
                      <input
                        type="text"
                        value={form.luogoNascita}
                        onChange={(e) => setForm({ ...form, luogoNascita: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Indirizzo Residenza</label>
                      <input
                        type="text"
                        value={form.indirizzo}
                        onChange={(e) => setForm({ ...form, indirizzo: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Email</label>
                      <input
                        type="email"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Qualifica</label>
                      <select
                        value={form.qualifica}
                        onChange={(e) => setForm({ ...form, qualifica: e.target.value as QualificaSocio })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="ordinario">Socio Ordinario</option>
                        <option value="fondatore">Socio Fondatore</option>
                        <option value="sostenitore">Socio Sostenitore</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Data Ammissione</label>
                      <input
                        type="date"
                        value={form.dataAmmissione}
                        onChange={(e) => setForm({ ...form, dataAmmissione: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  </div>

                  <div className="pt-4 border-t border-slate-200 space-y-2.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      03. Registro Volontari (Art. 17–18 CTS)
                    </div>
                    <div className="p-3 bg-purple-50 border border-purple-200 rounded-lg space-y-2">
                    <label className="flex items-center gap-2 font-semibold text-purple-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isVolontario}
                        onChange={(e) => setForm({ ...form, isVolontario: e.target.checked })}
                        className="rounded"
                      />
                      Iscritto nel Registro Volontari (Art. 17-18 CTS)
                    </label>
                    {form.isVolontario && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-xs font-bold text-purple-800 mb-1">
                            Scadenza Polizza Assicurativa Obbligatoria
                          </label>
                          <input
                            type="date"
                            value={form.scadenzaAssicurazioneVolontario || ''}
                            onChange={(e) =>
                              setForm({ ...form, scadenzaAssicurazioneVolontario: e.target.value })
                            }
                            className="w-full px-3 py-1.5 border border-purple-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-purple-800 mb-1">
                            N. Polizza Art. 18 (opzionale)
                          </label>
                          <input
                            type="text"
                            value={form.numeroPolizzaVolontario || ''}
                            onChange={(e) =>
                              setForm({ ...form, numeroPolizzaVolontario: e.target.value })
                            }
                            placeholder="es. POL-2026-001"
                            className="w-full px-3 py-1.5 border border-purple-300 rounded-lg bg-white font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-purple-800 mb-1">
                            Data Inizio Attività Volontariato
                          </label>
                          <input
                            type="date"
                            value={form.dataInizioVolontariato || ''}
                            onChange={(e) =>
                              setForm({ ...form, dataInizioVolontariato: e.target.value })
                            }
                            className="w-full px-3 py-1.5 border border-purple-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-purple-800 mb-1">
                            Data Cessazione (se non più attivo)
                          </label>
                          <input
                            type="date"
                            value={form.dataCessazioneVolontario || ''}
                            onChange={(e) =>
                              setForm({ ...form, dataCessazioneVolontario: e.target.value })
                            }
                            className="w-full px-3 py-1.5 border border-purple-300 rounded-lg bg-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  </div>

                  {/* Consensi GDPR opzionali (Sprint 22) */}
                  <div className="pt-4 border-t border-slate-200 space-y-2.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      04. Consensi Privacy &amp; GDPR (opzionali)
                    </div>
                    <div className="p-3 bg-[#F3F5F9] border border-[#DDE3ED] rounded-lg space-y-2 text-xs">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 items-center">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Data presa visione informativa
                        </label>
                        <input
                          type="date"
                          value={form.consensoPrivacyData || ''}
                          onChange={(e) => setForm({ ...form, consensoPrivacyData: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer pt-4">
                        <input
                          type="checkbox"
                          checked={Boolean(form.consensoImmagini)}
                          onChange={(e) => setForm({ ...form, consensoImmagini: e.target.checked })}
                          className="rounded"
                        />
                        Consenso immagini / video
                      </label>
                      <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer pt-4">
                        <input
                          type="checkbox"
                          checked={Boolean(form.consensoComunicazioni)}
                          onChange={(e) => setForm({ ...form, consensoComunicazioni: e.target.checked })}
                          className="rounded"
                        />
                        Consenso comunicazioni
                      </label>
                    </div>
                    </div>
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModaleAperto(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-medium"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-900 hover:bg-blue-800 text-white rounded-lg font-semibold"
                >
                  Salva Scheda Socio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE SPRINT 19: RINNOVA QUOTA + PRIMA NOTA (A.1) */}
      {socioRinnovo && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          onClick={() => !rinnovoSalvataggio && setSocioRinnovo(null)}
        >
          <div
            className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl space-y-4 border border-[#DDE3ED]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                Rinnova Quota — {socioRinnovo.cognome} {socioRinnovo.nome}
              </h3>
              <button
                type="button"
                disabled={rinnovoSalvataggio}
                onClick={() => setSocioRinnovo(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={confermaRinnovoQuota} className="space-y-3 text-sm">
              <HeaderCardInfo
                infoTitolo="Rinnovo quota e registrazione contabile"
                infoTesto="Aggiorna scadenza quota e stato 'attivo' sul Libro Soci. Se lasci attiva la registrazione in Prima Nota, crea atomicamente (writeBatch) un'entrata A.1 protocollata TE (Banca o Cassa) e consente la stampa immediata della ricevuta associativa."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida rinnovo quota e movimento A.1
                </div>
              </HeaderCardInfo>
              <div className="pt-2 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  01. Nuova scadenza &amp; incasso *
                </div>
                <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Nuova Scadenza *</label>
                  <input
                    type="date"
                    required
                    value={rinnovoNuovaScadenza}
                    onChange={(e) => setRinnovoNuovaScadenza(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Data Pagamento *</label>
                  <input
                    type="date"
                    required
                    value={rinnovoDataPagamento}
                    onChange={(e) => setRinnovoDataPagamento(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Importo Quota (€) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required={rinnovoRegistraPrimaNota}
                    value={rinnovoImporto}
                    onChange={(e) => setRinnovoImporto(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Canale Incasso</label>
                  <select
                    value={rinnovoCanale}
                    onChange={(e) => setRinnovoCanale(e.target.value as CanaleContabile)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="banca">Banca / Bonifico / POS</option>
                    <option value="cassa">Cassa Contanti</option>
                  </select>
                </div>
              </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  02. Registrazione automatica &amp; ricevuta
                </div>
                <div className="space-y-2 p-3 rounded-lg bg-[#EDF7F2] border border-[#C6E5D6] text-xs">
                <label className="flex items-center gap-2 font-semibold text-[#1B7A54] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rinnovoRegistraPrimaNota}
                    onChange={(e) => setRinnovoRegistraPrimaNota(e.target.checked)}
                    className="rounded"
                  />
                  Registra entrata A.1 in Prima Nota (con protocollo auto)
                </label>
                <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rinnovoStampaRicevuta}
                    onChange={(e) => setRinnovoStampaRicevuta(e.target.checked)}
                    className="rounded"
                  />
                  Apri ricevuta quota stampabile subito dopo il salvataggio
                </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={rinnovoSalvataggio}
                  onClick={() => setSocioRinnovo(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={rinnovoSalvataggio}
                  className="px-4 py-2 bg-[#1E3A6D] hover:bg-[#294982] text-white rounded-lg text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {rinnovoSalvataggio ? 'Salvataggio...' : 'Conferma Rinnovo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}