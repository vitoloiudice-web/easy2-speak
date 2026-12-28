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
  type Socio,
  type CaricaAssociativa,
  type ConvocazioneConsiglio,
  type VerbaleConsiglio,
  type DeliberaVerbale
} from '../types';
import {
  Calendar, FileText, Trash2, CheckSquare, Megaphone, X, Edit2,
  MessageCircle, Copy, RotateCcw, Check, Search
} from 'lucide-react';
import { useDialog } from './DialogProvider';
import { calcolaEtichettaAnnoMese, escapeHtml, stampaDocumentoHtml } from '../utils/stampa';
import { BottoneStampa } from './ui/BottoneStampa';
import {
  buildTitoloCorpoConsiglio,
  buildWhatsAppUrl,
  componiMessaggioWhatsApp,
  normalizzaTelefonoWhatsApp,
} from '../utils/whatsapp';
import { TEMPLATE_VERBALI_CONSIGLIO } from '../utils/templateVerbali';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';

interface Props {
  convConsigli: ConvocazioneConsiglio[];
  verbConsigli: VerbaleConsiglio[];
  soci: Socio[];
  cariche: CaricaAssociativa[];
  protocolliEsistenti: string[];
}

export default function ModuloConsiglioDirettivo({
  convConsigli,
  verbConsigli,
  soci,
  cariche,
  protocolliEsistenti,
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = new Date().toISOString().split('T')[0];
  const anno = new Date().getFullYear();

  const [ricerca, setRicerca] = useState('');
  const [filtroAnno, setFiltroAnno] = useState<string>('tutti');
  const [scheda, setScheda] = useState<'convocazioni' | 'verbali'>('convocazioni');
  const [verbaleSelezionatoId, setVerbaleSelezionatoId] = useState('');
  const [modaleVerbaleAperto, setModaleVerbaleAperto] = useState(false);
  const [modaleConvAperto, setModaleConvAperto] = useState(false);
  const [convInModifica, setConvInModifica] = useState<ConvocazioneConsiglio | null>(null);
  const [verbInModifica, setVerbInModifica] = useState<VerbaleConsiglio | null>(null);
  const [deliberaInModifica, setDeliberaInModifica] = useState<DeliberaVerbale | null>(null);
  const [convWhatsApp, setConvWhatsApp] = useState<ConvocazioneConsiglio | null>(null);
  const [waTitolo, setWaTitolo] = useState('');
  const [waCorpo, setWaCorpo] = useState('');
  const [waApertiIds, setWaApertiIds] = useState<string[]>([]);

  // Stato form Convocazione Consiglio
  const [protocolloConv, setProtocolloConv] = useState('');
  const [dataInvioConv, setDataInvioConv] = useState(oggi);
  const [dataSedutaConv, setDataSedutaConv] = useState(oggi);
  const [oraSedutaConv, setOraSedutaConv] = useState('18:00');
  const [luogoConv, setLuogoConv] = useState('Sede Sociale');
  const [tipoSedutaConv, setTipoSedutaConv] = useState<'Ordinaria' | 'Straordinaria'>('Ordinaria');
  const [odgConv, setOdgConv] = useState('');
  const [noteConv, setNoteConv] = useState('');

  // Stato form Verbale Consiglio
  const [protocolloVerb, setProtocolloVerb] = useState('');
  const [numeroVerbale, setNumeroVerbale] = useState(`Verbale CD n. 01/${anno}`);
  const [dataSeduta, setDataSeduta] = useState(oggi);
  const [oraInizio, setOraInizio] = useState('18:00');
  const [oraFine, setOraFine] = useState('19:30');
  const [luogo, setLuogo] = useState('Sede Sociale');
  const [tipoSeduta, setTipoSeduta] = useState<'Ordinaria' | 'Straordinaria'>('Ordinaria');
  const [presentiIds, setPresentiIds] = useState<string[]>([]);
  const [ordineDelGiorno, setOrdineDelGiorno] = useState('');
  const [discussione, setDiscussione] = useState('');

  // Form nuova delibera
  const [protocolloDelibera, setProtocolloDelibera] = useState('');
  const [oggettoDelibera, setOggettoDelibera] = useState('');
  const [testoDelibera, setTestoDelibera] = useState('');
  const [esitoDelibera, setEsitoDelibera] = useState<DeliberaVerbale['esito']>('approvata');
  const [votiFavorevoli, setVotiFavorevoli] = useState(3);
  const [votiContrari, setVotiContrari] = useState(0);
  const [astenuti, setAstenuti] = useState(0);

  const anniDisponibili = useMemo(() => {
    const s = new Set<string>([String(anno)]);
    for (const c of convConsigli) {
      const a = parseProtocollo(c.protocollo).anno || c.dataSeduta?.slice(0, 4);
      if (a) s.add(a);
    }
    for (const v of verbConsigli) {
      const a = parseProtocollo(v.protocollo).anno || v.dataSeduta?.slice(0, 4);
      if (a) s.add(a);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [convConsigli, verbConsigli, anno]);

  const convocazioniOrdinate = useMemo(() => {
    return [...convConsigli]
      .filter((c) =>
        matchRicercaProtocollo({
          protocollo: c.protocollo,
          data: c.dataInvio || c.dataSeduta,
          acronimoFallback: 'CD',
          filtroAnno,
          query: ricerca,
          altriCampi: [c.tipoSeduta, c.ordineDelGiorno, c.luogo, c.note],
        })
      )
      .sort((a, b) => b.dataSeduta.localeCompare(a.dataSeduta));
  }, [convConsigli, filtroAnno, ricerca]);

  const stampaElencoConsiglio = () => {
    if (scheda === 'convocazioni') {
      const ordinati = [...convocazioniOrdinate].sort((a, b) =>
        (a.dataSeduta || '').localeCompare(b.dataSeduta || '')
      );
      const annoMese = calcolaEtichettaAnnoMese(
        ordinati.map((c) => c.dataSeduta),
        filtroAnno
      );
      const righeHtml = ordinati
        .map(
          (c) => `
          <tr>
            <td class="pdf-nowrap">${escapeHtml(c.dataSeduta)}</td>
            <td class="pdf-nowrap">${escapeHtml(c.protocollo || '—')}</td>
            <td>${escapeHtml(c.tipoSeduta)}</td>
            <td>${escapeHtml(c.luogo)}</td>
            <td>${escapeHtml(c.ordineDelGiorno)}</td>
          </tr>
        `
        )
        .join('');
      const corpoHtml = `
        <table>
          <thead>
            <tr>
              <th>Data</th>
              <th>Protocollo</th>
              <th>Seduta</th>
              <th>Luogo</th>
              <th>Ordine del Giorno</th>
            </tr>
          </thead>
          <tbody>
            ${righeHtml || '<tr><td colspan="5" class="pdf-empty">Nessuna convocazione trovata.</td></tr>'}
          </tbody>
        </table>
      `;
      stampaDocumentoHtml('Elenco Convocazioni Consiglio Direttivo', corpoHtml, {
        orientamento: 'portrait',
        mostraIntestazioneStandard: true,
        nomeFilePdf: `ConsiglioDirettivo_${annoMese}.pdf`,
        sottotitolo: `Periodo: <strong>${escapeHtml(annoMese)}</strong> · Convocazioni: <strong>${ordinati.length}</strong>`,
        stiliExtra: 'table { font-size: 8px; } th, td { padding: 4px 5px; }',
      });
    } else {
      const ordinati = [...verbaliOrdinati].sort((a, b) =>
        (a.dataSeduta || '').localeCompare(b.dataSeduta || '')
      );
      const annoMese = calcolaEtichettaAnnoMese(
        ordinati.map((v) => v.dataSeduta),
        filtroAnno
      );
      const righeHtml = ordinati
        .map(
          (v) => `
          <tr>
            <td class="pdf-nowrap">${escapeHtml(v.dataSeduta)}</td>
            <td class="pdf-nowrap">${escapeHtml(v.protocollo || '—')}</td>
            <td class="pdf-nowrap">${escapeHtml(v.numeroVerbale)}</td>
            <td>${escapeHtml(v.tipoSeduta)} · ${escapeHtml(v.luogo)}</td>
            <td class="pdf-text-center">${v.delibere?.length || 0}</td>
            <td>${escapeHtml(v.ordineDelGiorno)}</td>
          </tr>
        `
        )
        .join('');
      const corpoHtml = `
        <table>
          <thead>
            <tr>
              <th>Data</th>
              <th>Protocollo</th>
              <th>Verbale</th>
              <th>Seduta / Luogo</th>
              <th class="pdf-text-center">Delibere</th>
              <th>Ordine del Giorno</th>
            </tr>
          </thead>
          <tbody>
            ${righeHtml || '<tr><td colspan="6" class="pdf-empty">Nessun verbale trovato.</td></tr>'}
          </tbody>
        </table>
      `;
      stampaDocumentoHtml('Elenco Verbali Consiglio Direttivo', corpoHtml, {
        orientamento: 'portrait',
        mostraIntestazioneStandard: true,
        nomeFilePdf: `ConsiglioDirettivo_${annoMese}.pdf`,
        sottotitolo: `Periodo: <strong>${escapeHtml(annoMese)}</strong> · Verbali: <strong>${ordinati.length}</strong>`,
        stiliExtra: 'table { font-size: 8px; } th, td { padding: 4px 5px; }',
      });
    }
  };

  const verbaliOrdinati = useMemo(() => {
    return [...verbConsigli]
      .filter((v) => {
        const matchVerb = matchRicercaProtocollo({
          protocollo: v.protocollo,
          data: v.dataSeduta,
          acronimoFallback: 'CD',
          filtroAnno,
          query: ricerca,
          altriCampi: [
            v.numeroVerbale,
            v.ordineDelGiorno,
            v.luogo,
            ...(v.delibere || []).flatMap((d) => [d.protocollo, d.numero, d.oggetto]),
          ],
        });
        if (matchVerb) return true;
        return (v.delibere || []).some((d) =>
          matchRicercaProtocollo({
            protocollo: d.protocollo,
            data: v.dataSeduta,
            acronimoFallback: 'CD',
            filtroAnno,
            query: ricerca,
            altriCampi: [d.numero, d.oggetto, d.testoDelibera],
          })
        );
      })
      .sort((a, b) => b.dataSeduta.localeCompare(a.dataSeduta));
  }, [verbConsigli, filtroAnno, ricerca]);

  const verbaleAttivo = useMemo(() => {
    if (verbaleSelezionatoId) {
      const trovato = verbaliOrdinati.find((v) => v.id === verbaleSelezionatoId);
      if (trovato) return trovato;
    }
    return verbaliOrdinati[0] || null;
  }, [verbaleSelezionatoId, verbaliOrdinati]);

  const destinatariConsiglioWa = useMemo(() => {
    const ruoliPerSocio = new Map<string, string[]>();
    for (const c of cariche) {
      if (!c.attiva || c.ruolo === 'Altro') continue;
      const lista = ruoliPerSocio.get(c.socioId) || [];
      if (!lista.includes(c.ruolo)) lista.push(c.ruolo);
      ruoliPerSocio.set(c.socioId, lista);
    }

    const risultato: { socio: Socio; ruoli: string[]; telNorm: string }[] = [];
    for (const [idSocio, ruoli] of ruoliPerSocio.entries()) {
      const s = soci.find((item) => item.id === idSocio);
      if (!s || s.stato === 'cessato' || s.stato === 'sospeso') continue;
      risultato.push({
        socio: s,
        ruoli,
        telNorm: normalizzaTelefonoWhatsApp(s.telefono),
      });
    }

    return risultato.sort((a, b) =>
      `${a.socio.cognome} ${a.socio.nome}`.localeCompare(`${b.socio.cognome} ${b.socio.nome}`)
    );
  }, [cariche, soci]);

  const messaggioFinaleWa = useMemo(
    () => componiMessaggioWhatsApp(waTitolo, waCorpo),
    [waTitolo, waCorpo]
  );

  const apriModaleWhatsApp = (c: ConvocazioneConsiglio) => {
    const base = buildTitoloCorpoConsiglio(c);
    setConvWhatsApp(c);
    setWaTitolo(base.titolo);
    setWaCorpo(base.corpo);
    setWaApertiIds([]);
  };

  const ripristinaTestoWa = () => {
    if (!convWhatsApp) return;
    const base = buildTitoloCorpoConsiglio(convWhatsApp);
    setWaTitolo(base.titolo);
    setWaCorpo(base.corpo);
  };

  const copiaMessaggioWa = async () => {
    try {
      await navigator.clipboard.writeText(messaggioFinaleWa);
      notifica('Messaggio convocazione copiato negli appunti.', 'success');
    } catch {
      notifica('Copia automatica non disponibile sul browser.', 'error');
    }
  };

  const apriNuovaConvocazione = () => {
    setConvInModifica(null);
    setProtocolloConv(generaNumeroProtocollo(oggi, protocolliEsistenti, 'CD'));
    setDataInvioConv(oggi);
    setDataSedutaConv(oggi);
    setOraSedutaConv('18:00');
    setLuogoConv('Sede Sociale');
    setTipoSedutaConv('Ordinaria');
    setOdgConv('');
    setNoteConv('');
    setModaleConvAperto(true);
  };

  const apriModificaConvocazione = (c: ConvocazioneConsiglio) => {
    setConvInModifica(c);
    setProtocolloConv(c.protocollo);
    setDataInvioConv(c.dataInvio);
    setDataSedutaConv(c.dataSeduta);
    setOraSedutaConv(c.oraSeduta);
    setLuogoConv(c.luogo);
    setTipoSedutaConv(c.tipoSeduta);
    setOdgConv(c.ordineDelGiorno);
    setNoteConv(c.note || '');
    setModaleConvAperto(true);
  };

  const salvaConvocazione = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!odgConv.trim()) return;

    const prot = protocolloConv.trim() || generaNumeroProtocollo(dataInvioConv, protocolliEsistenti, 'CD');
    const payload = {
      protocollo: prot,
      dataInvio: dataInvioConv,
      dataSeduta: dataSedutaConv,
      oraSeduta: oraSedutaConv,
      luogo: luogoConv.trim() || 'Sede Sociale',
      tipoSeduta: tipoSedutaConv,
      ordineDelGiorno: odgConv.trim(),
      note: noteConv.trim() || null,
    };

    try {
      if (convInModifica) {
        await updateDoc(doc(db, 'conv_consigli', convInModifica.id), payload);
        notifica('Convocazione aggiornata.', 'success');
      } else {
        await addDoc(collection(db, 'conv_consigli'), payload);
        notifica('Convocazione creata.', 'success');
      }

      setConvInModifica(null);
      setModaleConvAperto(false);
    } catch (err: any) {
      notifica(`Errore salvataggio convocazione: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const eliminaConvocazione = async (c: ConvocazioneConsiglio) => {
    const ok = await conferma({
      titolo: 'Elimina convocazione',
      messaggio: `Eliminare la convocazione ${c.protocollo}?`,
      testoConferma: 'Elimina',
    });
    if (!ok) return;

    try {
      await deleteDoc(doc(db, 'conv_consigli', c.id));
      if (convInModifica?.id === c.id) {
        setConvInModifica(null);
        setModaleConvAperto(false);
      }
      if (convWhatsApp?.id === c.id) {
        setConvWhatsApp(null);
      }
      notifica('Convocazione eliminata dal database.', 'success');
    } catch (err: any) {
      notifica(`Errore eliminazione convocazione: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const stampaConvocazione = (c: ConvocazioneConsiglio) => {
    const corpoHtml = `
      <p>I Signori Consiglieri sono convocati in seduta <strong>${escapeHtml(c.tipoSeduta)}</strong> del Consiglio Direttivo per il giorno <strong>${escapeHtml(c.dataSeduta)}</strong> alle ore <strong>${escapeHtml(c.oraSeduta)}</strong> presso <strong>${escapeHtml(c.luogo)}</strong>.</p>
      <div class="sec-title">Ordine del Giorno</div>
      <div class="pdf-pre">${escapeHtml(c.ordineDelGiorno)}</div>
      ${c.note ? `<div class="sec-title">Note</div><div class="pdf-pre">${escapeHtml(c.note)}</div>` : ''}
      <div class="pdf-sign-row">
        <div class="pdf-sign-col"></div>
        <div class="pdf-sign-col pdf-sign-right">Il Presidente<br/><br/>___________________________</div>
      </div>
    `;

    stampaDocumentoHtml(`Convocazione Consiglio Direttivo (${c.tipoSeduta})`, corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      sottotitolo: `Protocollo: <strong>${escapeHtml(c.protocollo)}</strong> · Data invio: <strong>${escapeHtml(c.dataInvio)}</strong>`,
    });
  };

  const togglePresente = (id: string) => {
    setPresentiIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const apriNuovoVerbale = (conv?: ConvocazioneConsiglio) => {
    setVerbInModifica(null);
    const dataTarget = conv?.dataSeduta || oggi;
    const annoSed = dataTarget.slice(0, 4) || String(anno);
    const progressivo = String(verbConsigli.length + 1).padStart(2, '0');
    setProtocolloVerb(generaNumeroProtocollo(dataTarget, protocolliEsistenti, 'CD'));
    setNumeroVerbale(`Verbale CD n. ${progressivo}/${annoSed}`);
    setDataSeduta(dataTarget);
    setOraInizio(conv?.oraSeduta || '18:00');
    setOraFine('19:30');
    setLuogo(conv?.luogo || 'Sede Sociale');
    setTipoSeduta(conv?.tipoSeduta || 'Ordinaria');
    setPresentiIds([]);
    setOrdineDelGiorno(conv?.ordineDelGiorno || '');
    setDiscussione('');
    setModaleVerbaleAperto(true);
  };

  const apriModificaVerbale = (v: VerbaleConsiglio) => {
    setVerbInModifica(v);
    setProtocolloVerb(v.protocollo);
    setNumeroVerbale(v.numeroVerbale);
    setDataSeduta(v.dataSeduta);
    setOraInizio(v.oraInizio);
    setOraFine(v.oraFine);
    setLuogo(v.luogo);
    setTipoSeduta(v.tipoSeduta);
    setPresentiIds(v.presentiIds || []);
    setOrdineDelGiorno(v.ordineDelGiorno);
    setDiscussione(v.discussione || '');
    setModaleVerbaleAperto(true);
  };

  const salvaVerbale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ordineDelGiorno.trim()) return;

    const prot = protocolloVerb.trim() || generaNumeroProtocollo(dataSeduta, protocolliEsistenti, 'CD');
    const assentiCalcolati = soci
      .filter((s) => s.isVolontario || s.qualifica === 'fondatore')
      .map((s) => s.id)
      .filter((id) => !presentiIds.includes(id));

    const payloadBase = {
      protocollo: prot,
      numeroVerbale: numeroVerbale.trim(),
      dataSeduta,
      oraInizio,
      oraFine,
      luogo: luogo.trim() || 'Sede Sociale',
      tipoSeduta,
      presentiIds,
      assentiIds: assentiCalcolati,
      ordineDelGiorno: ordineDelGiorno.trim(),
      discussione: discussione.trim(),
    };

    try {
      if (verbInModifica) {
        await updateDoc(doc(db, 'verb_consigli', verbInModifica.id), payloadBase);
        notifica('Verbale aggiornato.', 'success');
      } else {
        const docRef = await addDoc(collection(db, 'verb_consigli'), {
          ...payloadBase,
          delibere: [],
        });
        setVerbaleSelezionatoId(docRef.id);
        notifica('Verbale creato.', 'success');
      }

      setVerbInModifica(null);
      setModaleVerbaleAperto(false);
    } catch (err: any) {
      notifica(`Errore salvataggio verbale: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const resetFormDelibera = () => {
    setDeliberaInModifica(null);
    setProtocolloDelibera('');
    setOggettoDelibera('');
    setTestoDelibera('');
    setEsitoDelibera('approvata');
    setVotiFavorevoli(3);
    setVotiContrari(0);
    setAstenuti(0);
  };

  const apriModificaDelibera = (d: DeliberaVerbale) => {
    setDeliberaInModifica(d);
    setProtocolloDelibera(d.protocollo || '');
    setOggettoDelibera(d.oggetto);
    setTestoDelibera(d.testoDelibera);
    setEsitoDelibera(d.esito);
    setVotiFavorevoli(d.votiFavorevoli);
    setVotiContrari(d.votiContrari);
    setAstenuti(d.astenuti);
  };

  const salvaDelibera = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verbaleAttivo || !oggettoDelibera.trim() || !testoDelibera.trim()) return;

    try {
      const protDel =
        protocolloDelibera.trim() ||
        generaNumeroProtocollo(
          verbaleAttivo.dataSeduta,
          [...protocolliEsistenti, ...(verbaleAttivo.delibere || []).map((d) => d.protocollo || '')],
          'CD'
        );

      if (deliberaInModifica) {
        const aggiornate = (verbaleAttivo.delibere || []).map((d) =>
          d.id === deliberaInModifica.id
            ? {
                ...d,
                protocollo: protDel,
                oggetto: oggettoDelibera.trim(),
                testoDelibera: testoDelibera.trim(),
                esito: esitoDelibera,
                votiFavorevoli: Number(votiFavorevoli) || 0,
                votiContrari: Number(votiContrari) || 0,
                astenuti: Number(astenuti) || 0,
              }
            : d
        );
        await updateDoc(doc(db, 'verb_consigli', verbaleAttivo.id), { delibere: aggiornate });
        notifica(`Delibera ${protDel} aggiornata.`, 'success');
      } else {
        const annoDel = verbaleAttivo.dataSeduta.slice(0, 4) || String(anno);
        const numeroDel = `Delibera n. ${(verbaleAttivo.delibere?.length || 0) + 1}/${annoDel}`;
        const nuovaDelibera: DeliberaVerbale = {
          id: `${Date.now()}`,
          protocollo: protDel,
          numero: numeroDel,
          oggetto: oggettoDelibera.trim(),
          testoDelibera: testoDelibera.trim(),
          esito: esitoDelibera,
          votiFavorevoli: Number(votiFavorevoli) || 0,
          votiContrari: Number(votiContrari) || 0,
          astenuti: Number(astenuti) || 0,
        };

        const aggiornate = [...(verbaleAttivo.delibere || []), nuovaDelibera];
        await updateDoc(doc(db, 'verb_consigli', verbaleAttivo.id), { delibere: aggiornate });
        notifica(`Delibera aggiunta e protocollata (${protDel}).`, 'success');
      }

      resetFormDelibera();
    } catch (err: any) {
      notifica(`Errore salvataggio delibera: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const eliminaDelibera = async (deliberaId: string) => {
    if (!verbaleAttivo) return;
    const ok = await conferma({
      titolo: 'Elimina delibera',
      messaggio: 'Eliminare questa delibera dal verbale?',
      testoConferma: 'Elimina',
    });
    if (!ok) return;

    try {
      const aggiornate = (verbaleAttivo.delibere || []).filter((d) => d.id !== deliberaId);
      await updateDoc(doc(db, 'verb_consigli', verbaleAttivo.id), { delibere: aggiornate });
      if (deliberaInModifica?.id === deliberaId) resetFormDelibera();
      notifica('Delibera eliminata.', 'success');
    } catch (err: any) {
      notifica(`Errore eliminazione delibera: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const eliminaVerbale = async (v: VerbaleConsiglio) => {
    const ok = await conferma({
      titolo: 'Elimina verbale',
      messaggio: `Eliminare definitivamente "${v.numeroVerbale}"?`,
      testoConferma: 'Elimina',
    });
    if (!ok) return;

    try {
      await deleteDoc(doc(db, 'verb_consigli', v.id));
      if (verbaleAttivo?.id === v.id) setVerbaleSelezionatoId('');
      if (verbInModifica?.id === v.id) {
        setVerbInModifica(null);
        setModaleVerbaleAperto(false);
      }
      notifica('Verbale eliminato dal database.', 'success');
    } catch (err: any) {
      notifica(`Errore eliminazione verbale: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const getNomiSoci = (ids: string[]) => {
    if (!ids || ids.length === 0) return 'Nessuno indicato';
    return ids
      .map((id) => {
        const s = soci.find((item) => item.id === id);
        return s ? `${s.cognome} ${s.nome}` : id.slice(0, 6);
      })
      .join(', ');
  };

  const stampaVerbale = () => {
    if (!verbaleAttivo) return;

    const delibereHtml = (verbaleAttivo.delibere || [])
      .map(
        (d) => `
        <div class="pdf-box delibera">
          <div style="font-weight:bold;color:#012169;margin-bottom:3px;">
            ${d.protocollo ? `[${escapeHtml(d.protocollo)}] ` : ''}${escapeHtml(d.numero)} — ${escapeHtml(d.oggetto)} (${escapeHtml(d.esito.toUpperCase())})
          </div>
          <div class="pdf-pre">${escapeHtml(d.testoDelibera)}</div>
          <div style="font-size:9.5px;color:#475569;margin-top:5px;">
            Voti: Favorevoli <strong>${d.votiFavorevoli}</strong> · Contrari <strong>${d.votiContrari}</strong> · Astenuti <strong>${d.astenuti}</strong>
          </div>
        </div>
      `
      )
      .join('');

    const corpoHtml = `
      <div class="sec-title">Presenti</div>
      <div>${escapeHtml(getNomiSoci(verbaleAttivo.presentiIds || []))}</div>
      <div class="sec-title">Ordine del Giorno</div>
      <div class="pdf-pre">${escapeHtml(verbaleAttivo.ordineDelGiorno)}</div>
      <div class="sec-title">Discussione</div>
      <div class="pdf-pre">${escapeHtml(verbaleAttivo.discussione || 'Nessuna nota aggiuntiva.')}</div>
      <div class="sec-title">Delibere Adottate</div>
      ${delibereHtml || '<div class="pdf-empty">Nessuna delibera registrata in questa seduta.</div>'}
      <div class="pdf-sign-row">
        <div class="pdf-sign-col">Il Segretario Verbalizzante<br/><br/>___________________________</div>
        <div class="pdf-sign-col pdf-sign-right">Il Presidente<br/><br/>___________________________</div>
      </div>
    `;

    stampaDocumentoHtml(`Verbale Consiglio — ${verbaleAttivo.numeroVerbale}`, corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      sottotitolo: `Protocollo: <strong>${escapeHtml(verbaleAttivo.protocollo)}</strong> · Seduta ${escapeHtml(verbaleAttivo.tipoSeduta)} del <strong>${escapeHtml(verbaleAttivo.dataSeduta)}</strong> (${escapeHtml(verbaleAttivo.oraInizio)}–${escapeHtml(verbaleAttivo.oraFine)}) · Luogo: ${escapeHtml(verbaleAttivo.luogo)}`,
      notaFeq: 'Libro Verbali Organo di Amministrazione (Art. 15 CTS): sottoscrivere in originale autografo oppure, se conservato digitalmente a norma, con Firma Elettronica Qualificata (FEQ PAdES/CAdES) esterna di Presidente e Segretario.',
    });
  };

  return (
    <div className="space-y-6">
      <GuidaModulo
        titolo="Guida Rapida Consiglio Direttivo — Convocazioni, Verbali & Delibere"
        sintesi="Organizza le sedute dell'Organo di Amministrazione, registra le presenze e protocolla verbali e singole delibere CD."
        punti={[
          {
            titolo: '1. Convocazioni Consiglio',
            dettaglio: 'Crea avvisi ordinari o straordinari protocollati CD, stampali o inviali via WhatsApp ai membri con carica attiva.',
          },
          {
            titolo: '2. Verbali & Delibere Protocollate',
            dettaglio: 'Seleziona un verbale per aggiungere delibere numerate con voti favorevoli, contrari e astenuti. Le delibere approvate possono essere collegate ai rimborsi Art. 17.',
          },
          {
            titolo: '3. Libro Verbali CD',
            dettaglio: 'Stampa il verbale completo in A4 con tutte le delibere della seduta. Tutti gli atti CD confluiscono in Albo & Protocollo.',
          },
        ]}
        avvisoNormativo="Art. 15 D.Lgs. 117/2017: il Libro Verbali dell'Organo di Amministrazione è obbligatorio e va firmato da Presidente e Segretario (autografo su carta o FEQ esterna in digitale)."
      />

      {/* BARRA SUPERIORE */}
      <div className="bg-white p-4 rounded-xl border border-slate-200">
      <HeaderCardInfo
        infoTitolo="Convocazioni e Verbali Consiglio"
        infoTesto="Usa i selettori per passare dalle convocazioni ai verbali con relative delibere. Ogni nuovo atto riceve automaticamente il progressivo di protocollo CD."
      >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setScheda('convocazioni')}
            style={scheda === 'convocazioni' ? { backgroundColor: BRAND.colorePrimarioHex } : undefined}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
              scheda === 'convocazioni' ? 'text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Megaphone className="w-4 h-4" /> Convocazioni Consiglio ({convConsigli.length})
          </button>
          <button
            type="button"
            onClick={() => setScheda('verbali')}
            style={scheda === 'verbali' ? { backgroundColor: BRAND.colorePrimarioHex } : undefined}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
              scheda === 'verbali' ? 'text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" /> Verbali & Delibere ({verbConsigli.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={apriNuovaConvocazione}
            style={{ backgroundColor: BRAND.colorePrimarioHex }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 hover:opacity-95 text-white rounded-lg text-xs font-semibold"
          >
            <Calendar className="w-4 h-4" /> Nuova Convocazione
          </button>
          <button
            type="button"
            onClick={() => apriNuovoVerbale()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold"
          >
            <FileText className="w-4 h-4" /> Nuovo Verbale
          </button>
        </div>
      </div>
      </HeaderCardInfo>
      </div>

      {/* BARRA RICERCA E FILTRO PROTOCOLLO CONSIGLIO */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Cerca protocollo P.2026_CD_0001, anno, CD, progressivo, ODG o delibera..."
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
          {anniDisponibili.map((a) => (
            <option key={a} value={a}>
              Anno {a}
            </option>
          ))}
        </select>
      </div>

      {/* SCHEDA CONVOCAZIONI CONSIGLIO */}
      {scheda === 'convocazioni' && (
        <div className="space-y-3">
          {convocazioniOrdinate.length === 0 ? (
            <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
              Nessuna convocazione del Consiglio Direttivo registrata.
            </div>
          ) : (
            convocazioniOrdinate.map((c) => (
              <div key={c.id} className="bg-white p-5 rounded-xl border border-slate-200 space-y-2.5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {c.protocollo}
                      </span>
                      <h4 className="font-bold text-base text-slate-900">
                        Consiglio Direttivo ({c.tipoSeduta}) — {c.dataSeduta} ore {c.oraSeduta}
                      </h4>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">Luogo: {c.luogo} · Invio: {c.dataInvio}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => apriModaleWhatsApp(c)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                      title="Invia convocazione via WhatsApp"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => apriNuovoVerbale(c)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold"
                    >
                      Redigi Verbale
                    </button>
                    <BottoneStampa
                      onClick={() => stampaConvocazione(c)}
                      title="Stampa Convocazione CD"
                    />
                    <button
                      type="button"
                      onClick={() => apriModificaConvocazione(c)}
                      className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg"
                      title="Modifica convocazione"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => eliminaConvocazione(c)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                      title="Elimina convocazione"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="text-xs text-slate-700 whitespace-pre-line">
                  <strong>Ordine del Giorno:</strong>
                  <div className="mt-1">{c.ordineDelGiorno}</div>
                </div>
                {c.note && (
                  <div className="text-xs text-slate-600 bg-slate-50 p-2 rounded border border-slate-100">
                    <strong>Note:</strong> {c.note}
                  </div>
                )}
              </div>
            ))
          )}
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-600">
              Convocazioni visualizzate: <strong>{convocazioniOrdinate.length}</strong>
            </span>
            <BottoneStampa
              onClick={stampaElencoConsiglio}
              title="Stampa elenco convocazioni Consiglio Direttivo in PDF A4 verticale"
            />
          </div>
        </div>
      )}

      {/* SCHEDA VERBALI & DELIBERE */}
      {scheda === 'verbali' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-2.5">
            {verbaliOrdinati.length === 0 ? (
              <div className="bg-white p-6 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
                Nessun verbale redatto. Crea il primo verbale del Consiglio Direttivo.
              </div>
            ) : (
              verbaliOrdinati.map((v) => {
                const attivo = verbaleAttivo?.id === v.id;
                return (
                  <div
                    key={v.id}
                    onClick={() => { setVerbaleSelezionatoId(v.id); resetFormDelibera(); }}
                    className={`p-3.5 rounded-xl border cursor-pointer transition ${
                      attivo ? 'bg-blue-50/60 border-blue-700' : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900">{v.numeroVerbale}</span>
                      <span className="text-xs font-mono text-slate-500">{v.dataSeduta}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">{v.protocollo}</div>
                    <div className="text-xs text-slate-600 mt-1 line-clamp-2">{v.ordineDelGiorno}</div>
                    <div className="text-[11px] font-semibold text-blue-800 mt-2">
                      Delibere: {v.delibere?.length || 0} · {v.tipoSeduta}
                    </div>
                  </div>
                );
              })
            )}
            <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-600">
                Verbali: <strong>{verbaliOrdinati.length}</strong>
              </span>
              <BottoneStampa
                onClick={stampaElencoConsiglio}
                title="Stampa elenco verbali Consiglio Direttivo in PDF A4 verticale"
              />
            </div>
          </div>

          <div className="lg:col-span-8">
            {!verbaleAttivo ? (
              <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
                Seleziona un verbale a sinistra per visualizzare o aggiungere delibere.
              </div>
            ) : (
              <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <div className="text-xs font-mono text-slate-500">{verbaleAttivo.protocollo}</div>
                    <h4 className="font-bold text-lg text-slate-900">{verbaleAttivo.numeroVerbale}</h4>
                    <p className="text-xs text-slate-500">
                      {verbaleAttivo.dataSeduta} ({verbaleAttivo.oraInizio}-{verbaleAttivo.oraFine}) · {verbaleAttivo.luogo} · Seduta {verbaleAttivo.tipoSeduta}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <BottoneStampa
                      onClick={stampaVerbale}
                      title="Stampa Verbale CD"
                    />
                    <button
                      type="button"
                      onClick={() => apriModificaVerbale(verbaleAttivo)}
                      className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg"
                      title="Modifica verbale"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => eliminaVerbale(verbaleAttivo)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                      title="Elimina verbale"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-slate-700">
                  <div><strong>Presenti:</strong> {getNomiSoci(verbaleAttivo.presentiIds || [])}</div>
                  <div><strong>Ordine del Giorno:</strong> <div className="whitespace-pre-line mt-0.5">{verbaleAttivo.ordineDelGiorno}</div></div>
                  {verbaleAttivo.discussione && (
                    <div><strong>Discussione:</strong> <div className="whitespace-pre-line mt-0.5">{verbaleAttivo.discussione}</div></div>
                  )}
                </div>

                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <h5 className="font-bold text-xs uppercase text-slate-700 flex items-center gap-1.5">
                    <CheckSquare className="w-4 h-4 text-emerald-700" />
                    Delibere del Verbale ({verbaleAttivo.delibere?.length || 0})
                  </h5>

                  {(verbaleAttivo.delibere || []).map((d) => (
                    <div key={d.id} className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-sm text-slate-900 flex flex-wrap items-center gap-2">
                          {d.protocollo && (
                            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                              {d.protocollo}
                            </span>
                          )}
                          <span>{d.numero} — {d.oggetto}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            {d.esito}
                          </span>
                          <button
                            type="button"
                            onClick={() => apriModificaDelibera(d)}
                            className="text-blue-700 hover:bg-blue-100 p-1 rounded"
                            title="Modifica delibera"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => eliminaDelibera(d.id)}
                            className="text-red-600 hover:bg-red-100 p-1 rounded"
                            title="Elimina delibera"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-slate-700 whitespace-pre-line">{d.testoDelibera}</p>
                      <div className="text-[11px] font-mono text-slate-500">
                        Favorevoli: {d.votiFavorevoli} · Contrari: {d.votiContrari} · Astenuti: {d.astenuti}
                      </div>
                    </div>
                  ))}

                  <form onSubmit={salvaDelibera} className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-4 text-sm">
                    <div className="text-xs font-bold uppercase text-slate-600 border-b border-slate-100 pb-1.5">
                      {deliberaInModifica ? `Modifica ${deliberaInModifica.numero}` : '+ Aggiungi Delibera (protocollata CD)'}
                    </div>

                    {/* 01. Oggetto, esito, testo & protocollo */}
                    <div className="space-y-2.5">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                        01. Oggetto, esito &amp; testo *
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <input
                          type="text"
                          required
                          placeholder="Oggetto delibera *"
                          value={oggettoDelibera}
                          onChange={(e) => setOggettoDelibera(e.target.value)}
                          className="sm:col-span-2 px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                        />
                        <select
                          value={esitoDelibera}
                          onChange={(e) => setEsitoDelibera(e.target.value as DeliberaVerbale['esito'])}
                          className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white"
                        >
                          <option value="approvata">Approvata</option>
                          <option value="respinta">Respinta</option>
                          <option value="rinviata">Rinviata</option>
                        </select>
                        <input
                          type="text"
                          placeholder="Auto (P.XXXX_CD_NNNN)"
                          value={protocolloDelibera}
                          onChange={(e) => setProtocolloDelibera(e.target.value)}
                          className="px-3 py-1.5 border border-slate-300 rounded-lg font-mono text-xs"
                          title="Protocollo delibera (lascia vuoto per auto-numerazione CD)"
                        />
                      </div>

                      <textarea
                        rows={2}
                        required
                        placeholder="Testo della delibera *"
                        value={testoDelibera}
                        onChange={(e) => setTestoDelibera(e.target.value)}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>

                    {/* 02. Votazione */}
                    <div className="border-t border-slate-200 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                          02. Voti:
                        </span>
                        <label className="flex items-center gap-1">
                          Favorevoli:
                          <input type="number" min={0} value={votiFavorevoli} onChange={(e) => setVotiFavorevoli(Number(e.target.value))} className="w-14 px-2 py-1 border border-slate-300 rounded font-mono" />
                        </label>
                        <label className="flex items-center gap-1">
                          Contrari:
                          <input type="number" min={0} value={votiContrari} onChange={(e) => setVotiContrari(Number(e.target.value))} className="w-14 px-2 py-1 border border-slate-300 rounded font-mono" />
                        </label>
                        <label className="flex items-center gap-1">
                          Astenuti:
                          <input type="number" min={0} value={astenuti} onChange={(e) => setAstenuti(Number(e.target.value))} className="w-14 px-2 py-1 border border-slate-300 rounded font-mono" />
                        </label>
                      </div>

                      <div className="flex items-center gap-2">
                        {deliberaInModifica && (
                          <button
                            type="button"
                            onClick={resetFormDelibera}
                            className="px-3 py-1.5 border border-slate-300 text-slate-700 font-semibold rounded-lg"
                          >
                            Annulla Modifica
                          </button>
                        )}
                        <button type="submit" style={{ backgroundColor: BRAND.colorePrimarioHex }} className="px-4 py-1.5 text-white font-semibold rounded-lg">
                          {deliberaInModifica ? 'Salva Modifiche' : 'Salva Delibera'}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALE NUOVA / MODIFICA CONVOCAZIONE CONSIGLIO */}
      {modaleConvAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {convInModifica ? `Modifica Convocazione ${convInModifica.protocollo}` : 'Nuova Convocazione Consiglio Direttivo'}
              </h3>
              <button type="button" onClick={() => { setConvInModifica(null); setModaleConvAperto(false); }} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={salvaConvocazione} className="space-y-4 text-sm">
              <HeaderCardInfo
                infoTitolo="Convocazione Consiglio Direttivo (prefisso CD)"
                infoTesto="Compila data invio, data/ora/luogo della seduta e Ordine del Giorno. Il protocollo CD è collegato automaticamente all'Albo Protocollo. Dopo il salvataggio puoi stampare l'avviso A4, avviare il verbale precompilato o inviare la convocazione via WhatsApp ai soli membri attivi del CD."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida convocazione CD
                </div>
              </HeaderCardInfo>

              {/* 01. Tipo seduta, data invio & protocollo */}
              <div className="space-y-2.5 pt-1">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  01. Tipo seduta &amp; protocollo *
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Tipo Seduta</label>
                    <select value={tipoSedutaConv} onChange={(e) => setTipoSedutaConv(e.target.value as any)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="Ordinaria">Ordinaria</option>
                      <option value="Straordinaria">Straordinaria</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Data Invio</label>
                    <input type="date" value={dataInvioConv} onChange={(e) => setDataInvioConv(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Protocollo *</label>
                    <input type="text" required value={protocolloConv} onChange={(e) => setProtocolloConv(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                  </div>
                </div>
              </div>

              {/* 02. Data, ora & luogo seduta */}
              <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  02. Data, ora &amp; luogo seduta *
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Data Seduta *</label>
                    <input type="date" required value={dataSedutaConv} onChange={(e) => setDataSedutaConv(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Ora</label>
                    <input type="time" value={oraSedutaConv} onChange={(e) => setOraSedutaConv(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Luogo</label>
                    <input type="text" value={luogoConv} onChange={(e) => setLuogoConv(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                </div>
              </div>

              {/* 03. Ordine del Giorno & note */}
              <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  03. Ordine del Giorno &amp; note *
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Ordine del Giorno *</label>
                  <textarea rows={3} required value={odgConv} onChange={(e) => setOdgConv(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Note</label>
                  <input type="text" value={noteConv} onChange={(e) => setNoteConv(e.target.value)} placeholder="Eventuali note per i consiglieri..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => { setConvInModifica(null); setModaleConvAperto(false); }} className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700">Annulla</button>
                <button type="submit" style={{ backgroundColor: BRAND.colorePrimarioHex }} className="px-5 py-2 text-white rounded-lg font-semibold">
                  {convInModifica ? 'Salva Modifiche' : 'Salva Convocazione'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE NUOVO / MODIFICA VERBALE CONSIGLIO */}
      {modaleVerbaleAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {verbInModifica ? `Modifica ${verbInModifica.numeroVerbale}` : 'Nuovo Verbale del Consiglio'}
              </h3>
              <button type="button" onClick={() => { setVerbInModifica(null); setModaleVerbaleAperto(false); }} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaVerbale} className="space-y-4 text-sm">
              <HeaderCardInfo
                infoTitolo="Verbale Consiglio Direttivo e delibere"
                infoTesto="Usa i modelli precompilati per velocizzare la stesura di OdG e discussione. Dopo il salvataggio del verbale potrai registrare e protocollare le singole delibere CD (es. autorizzazione spese, ammissione soci, convenzioni) richiamabili anche dai Rimborsi Spese."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida redazione verbale e delibere
                </div>
              </HeaderCardInfo>

              {/* 01. Modello & dati seduta */}
              <div className="space-y-2.5 pt-1">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  01. Modello &amp; dati seduta *
                </div>
                {!verbInModifica && (
                  <div className="p-2.5 rounded-lg bg-[#EAF0F8] border border-[#C8D6EA] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#1E3A6D]">Modello precompilato:</span>
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const tpl = TEMPLATE_VERBALI_CONSIGLIO.find((t) => t.id === e.target.value);
                        if (!tpl) return;
                        setOrdineDelGiorno(tpl.ordineDelGiorno);
                        setDiscussione(tpl.discussione);
                        if (tpl.deliberaSuggerita) {
                          setOggettoDelibera(tpl.deliberaSuggerita.oggetto);
                          setTestoDelibera(tpl.deliberaSuggerita.testoDelibera);
                        }
                        notifica(`Modello "${tpl.etichetta}" applicato (liberamente modificabile).`, 'info');
                      }}
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 border border-[#C8D6EA] rounded-lg bg-white text-slate-800 font-medium"
                    >
                      <option value="">-- Seleziona un modello opzionale --</option>
                      {TEMPLATE_VERBALI_CONSIGLIO.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.etichetta}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">N. Verbale *</label>
                    <input type="text" required value={numeroVerbale} onChange={(e) => setNumeroVerbale(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Tipo Seduta</label>
                    <select value={tipoSeduta} onChange={(e) => setTipoSeduta(e.target.value as 'Ordinaria' | 'Straordinaria')} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="Ordinaria">Ordinaria</option>
                      <option value="Straordinaria">Straordinaria</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Protocollo *</label>
                    <input type="text" required value={protocolloVerb} onChange={(e) => setProtocolloVerb(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Data *</label>
                    <input type="date" required value={dataSeduta} onChange={(e) => setDataSeduta(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Inizio</label>
                    <input type="time" value={oraInizio} onChange={(e) => setOraInizio(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Fine</label>
                    <input type="time" value={oraFine} onChange={(e) => setOraFine(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Luogo</label>
                  <input type="text" value={luogo} onChange={(e) => setLuogo(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>

              {/* 02. Presenti alla seduta */}
              <div className="border-t border-slate-200 pt-3.5 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  02. Presenti alla seduta ({presentiIds.length})
                </div>
                <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {[...soci]
                    .sort((a, b) => a.cognome.localeCompare(b.cognome))
                    .map((s) => (
                      <label key={s.id} className="flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer hover:bg-slate-50">
                        <input type="checkbox" checked={presentiIds.includes(s.id)} onChange={() => togglePresente(s.id)} />
                        <span>{s.cognome} {s.nome}</span>
                      </label>
                    ))}
                </div>
              </div>

              {/* 03. Ordine del Giorno & discussione */}
              <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  03. Ordine del Giorno &amp; discussione *
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Ordine del Giorno *</label>
                  <textarea rows={2} required value={ordineDelGiorno} onChange={(e) => setOrdineDelGiorno(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Sintesi Discussione</label>
                  <textarea rows={2} value={discussione} onChange={(e) => setDiscussione(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => { setVerbInModifica(null); setModaleVerbaleAperto(false); }} className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700">
                  Annulla
                </button>
                <button type="submit" style={{ backgroundColor: BRAND.colorePrimarioHex }} className="px-5 py-2 text-white rounded-lg font-semibold">
                  {verbInModifica ? 'Salva Modifiche' : 'Crea Verbale'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* MODALE INVIO CONVOCAZIONE WHATSAPP CONSIGLIO */}
      {convWhatsApp && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          onClick={() => setConvWhatsApp(null)}
        >
          <div
            className="bg-white rounded-xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-base text-slate-900">
                  Convocazione WhatsApp Consiglio — {convWhatsApp.protocollo}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConvWhatsApp(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <HeaderCardInfo
              infoTitolo="Invio WhatsApp ai membri del Consiglio"
              infoTesto="I destinatari sono selezionati automaticamente tra le cariche attive del Consiglio Direttivo. Puoi modificare testo e titolo prima di copiare o aprire la chat WhatsApp verso ciascun consigliere."
            >
              <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                Guida invio convocazione CD via WhatsApp
              </div>
            </HeaderCardInfo>

            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
              <span>
                Destinatari selezionati automaticamente: <strong>soli membri attivi del Consiglio Direttivo</strong> ({destinatariConsiglioWa.length}).
              </span>
              <span className="font-mono text-[11px]">
                {convWhatsApp.dataSeduta} · {convWhatsApp.oraSeduta} · {convWhatsApp.luogo}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase text-slate-700">
                  Personalizza Titolo e Corpo Messaggio
                </span>
                <button
                  type="button"
                  onClick={ripristinaTestoWa}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 rounded-lg"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Ripristina predefinito
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Titolo (inviato in grassetto WhatsApp)
                </label>
                <input
                  type="text"
                  value={waTitolo}
                  onChange={(e) => setWaTitolo(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Corpo del testo
                </label>
                <textarea
                  rows={5}
                  value={waCorpo}
                  onChange={(e) => setWaCorpo(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={copiaMessaggioWa}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold"
                >
                  <Copy className="w-3.5 h-3.5" /> Copia testo
                </button>
                <a
                  href={buildWhatsAppUrl('', messaggioFinaleWa)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Apri WhatsApp (scegli chat)
                </a>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold uppercase text-slate-600">
                Membri del Consiglio Direttivo ({destinatariConsiglioWa.length})
              </div>
              {destinatariConsiglioWa.length === 0 ? (
                <div className="p-4 rounded-lg border border-amber-200 bg-amber-50 text-center text-xs text-amber-900">
                  Nessun membro attivo del Consiglio Direttivo trovato. Assegna le cariche (Presidente, Vice-Presidente, Segretario, Tesoriere, Consigliere Direttivo) nella sezione Cariche.
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {destinatariConsiglioWa.map(({ socio, ruoli, telNorm }) => {
                    const aperto = waApertiIds.includes(socio.id);
                    return (
                      <div
                        key={socio.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-slate-50"
                      >
                        <div>
                          <span className="font-bold text-slate-900">
                            {socio.cognome} {socio.nome}
                          </span>{' '}
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-900 border border-blue-200 text-[10px] font-bold">
                            {ruoli.join(', ')}
                          </span>
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            {telNorm ? `+${telNorm}` : 'Telefono mancante'}
                          </div>
                        </div>

                        {telNorm ? (
                          <a
                            href={buildWhatsAppUrl(telNorm, messaggioFinaleWa)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() =>
                              setWaApertiIds((prev) =>
                                prev.includes(socio.id) ? prev : [...prev, socio.id]
                              )
                            }
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold transition ${
                              aperto
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            }`}
                          >
                            {aperto ? (
                              <>
                                <Check className="w-3.5 h-3.5" /> Aperto
                              </>
                            ) : (
                              <>
                                <MessageCircle className="w-3.5 h-3.5" /> Invia WhatsApp
                              </>
                            )}
                          </a>
                        ) : (
                          <span className="text-[11px] text-amber-700 font-semibold">
                            Numero assente
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setConvWhatsApp(null)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}