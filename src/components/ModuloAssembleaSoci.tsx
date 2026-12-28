import { useState, useMemo } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import {
  generaNumeroProtocollo,
  matchRicercaProtocollo,
  parseProtocollo,
} from '../utils/protocollo';
import {
  type Socio,
  type ConvocazioneAssemblea,
  type VerbaleAssemblea
} from '../types';
import {
  Users, Calendar, Trash2, FileText, Megaphone, X, Edit2,
  MessageCircle, Copy, RotateCcw, Check, Search
} from 'lucide-react';
import { useDialog } from './DialogProvider';
import { calcolaEtichettaAnnoMese, escapeHtml, stampaDocumentoHtml } from '../utils/stampa';
import { BottoneStampa } from './ui/BottoneStampa';
import {
  buildTitoloCorpoAssemblea,
  buildWhatsAppUrl,
  componiMessaggioWhatsApp,
  normalizzaTelefonoWhatsApp,
} from '../utils/whatsapp';
import { TEMPLATE_VERBALI_ASSEMBLEA } from '../utils/templateVerbali';
import { annoLocale, oggiLocaleIso } from '../utils/date';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';

interface Props {
  convAssemblee: ConvocazioneAssemblea[];
  verbAssemblee: VerbaleAssemblea[];
  soci: Socio[];
  protocolliEsistenti: string[];
}

export default function ModuloAssembleaSoci({
  convAssemblee,
  verbAssemblee,
  soci,
  protocolliEsistenti,
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = oggiLocaleIso();

  const [ricerca, setRicerca] = useState('');
  const [filtroAnno, setFiltroAnno] = useState<string>('tutti');
  const [scheda, setScheda] = useState<'convocazioni' | 'verbali'>('convocazioni');
  const [modaleConvAperto, setModaleConvAperto] = useState(false);
  const [modaleVerbAperto, setModaleVerbAperto] = useState(false);
  const [verbaleSelezionatoId, setVerbaleSelezionatoId] = useState('');
  const [convInModifica, setConvInModifica] = useState<ConvocazioneAssemblea | null>(null);
  const [verbInModifica, setVerbInModifica] = useState<VerbaleAssemblea | null>(null);
  const [convWhatsApp, setConvWhatsApp] = useState<ConvocazioneAssemblea | null>(null);
  const [waSessione, setWaSessione] = useState<'1' | '2'>('1');
  const [waTarget, setWaTarget] = useState<'ordinari' | 'fondatori' | 'entrambi'>('entrambi');
  const [waTitolo, setWaTitolo] = useState('');
  const [waCorpo, setWaCorpo] = useState('');
  const [waTestoPersonalizzato, setWaTestoPersonalizzato] = useState(false);
  const [waApertiIds, setWaApertiIds] = useState<string[]>([]);

  // Stato form Convocazione Assemblea (1ª e 2ª)
  const [protocolloConv, setProtocolloConv] = useState('');
  const [tipoAssemblea, setTipoAssemblea] = useState<'Ordinaria' | 'Straordinaria'>('Ordinaria');
  const [dataConvocazione, setDataConvocazione] = useState(oggi);
  const [primaData, setPrimaData] = useState(oggi);
  const [primaOra, setPrimaOra] = useState('08:00');
  const [primaLuogo, setPrimaLuogo] = useState('Sede Sociale');
  const [secondaData, setSecondaData] = useState(oggi);
  const [secondaOra, setSecondaOra] = useState('18:00');
  const [secondaLuogo, setSecondaLuogo] = useState('Sede Sociale');
  const [odgConv, setOdgConv] = useState('');
  const [noteConv, setNoteConv] = useState('');

  // Stato form Verbale Assemblea
  const [protocolloVerb, setProtocolloVerb] = useState('');
  const [convocazioneRifId, setConvocazioneRifId] = useState('');
  const [numeroVerbale, setNumeroVerbale] = useState('');
  const [dataSeduta, setDataSeduta] = useState(oggi);
  const [oraInizio, setOraInizio] = useState('18:00');
  const [oraFine, setOraFine] = useState('19:30');
  const [luogoSeduta, setLuogoSeduta] = useState('Sede Sociale');
  const [convRiferimento, setConvRiferimento] = useState<'1ª Convocazione' | '2ª Convocazione'>('2ª Convocazione');
  const [presentiIds, setPresentiIds] = useState<string[]>([]);
  const [delegheCount, setDelegheCount] = useState<number>(0);
  const [odgVerb, setOdgVerb] = useState('');
  const [svolgimento, setSvolgimento] = useState('');
  const [delibereSintesi, setDelibereSintesi] = useState('');

  const sociAventiDirittoCount = useMemo(
    () => soci.filter((s) => s.stato === 'attivo' && (s.qualifica === 'ordinario' || s.qualifica === 'fondatore')).length,
    [soci]
  );
  const maxDeleghePerSocio = sociAventiDirittoCount > 500 ? 5 : 3;
  const maxDelegheTeoriche = presentiIds.length * maxDeleghePerSocio;
  const totaleVotiRappresentati = presentiIds.length + Math.max(0, Number(delegheCount) || 0);
  const quorumPrimaConv = sociAventiDirittoCount > 0 ? Math.floor(sociAventiDirittoCount / 2) + 1 : 0;
  const quorumRaggiunto =
    convRiferimento === '2ª Convocazione' ||
    (quorumPrimaConv > 0 && totaleVotiRappresentati >= quorumPrimaConv);
  const presentiNonAttivi = useMemo(
    () =>
      presentiIds
        .map((id) => soci.find((s) => s.id === id))
        .filter((s): s is Socio => Boolean(s && s.stato !== 'attivo')),
    [presentiIds, soci]
  );

  const anniDisponibili = useMemo(() => {
    const s = new Set<string>([oggi.slice(0, 4)]);
    for (const c of convAssemblee) {
      const a = parseProtocollo(c.protocollo).anno || c.dataConvocazione?.slice(0, 4);
      if (a) s.add(a);
    }
    for (const v of verbAssemblee) {
      const a = parseProtocollo(v.protocollo).anno || v.dataSeduta?.slice(0, 4);
      if (a) s.add(a);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [convAssemblee, verbAssemblee, oggi]);

  const convocazioniOrdinate = useMemo(() => {
    return [...convAssemblee]
      .filter((c) =>
        matchRicercaProtocollo({
          protocollo: c.protocollo,
          data: c.dataConvocazione,
          acronimoFallback: 'AS',
          filtroAnno,
          query: ricerca,
          altriCampi: [c.tipoAssemblea, c.ordineDelGiorno, c.primaLuogo, c.secondaLuogo, c.note],
        })
      )
      .sort((a, b) => b.secondaData.localeCompare(a.secondaData));
  }, [convAssemblee, filtroAnno, ricerca]);

  const verbaliOrdinati = useMemo(() => {
    return [...verbAssemblee]
      .filter((v) =>
        matchRicercaProtocollo({
          protocollo: v.protocollo,
          data: v.dataSeduta,
          acronimoFallback: 'AS',
          filtroAnno,
          query: ricerca,
          altriCampi: [v.numeroVerbale, v.ordineDelGiorno, v.delibereSintesi, v.luogo],
        })
      )
      .sort((a, b) => b.dataSeduta.localeCompare(a.dataSeduta));
  }, [verbAssemblee, filtroAnno, ricerca]);

  const stampaElencoAssemblee = () => {
    if (scheda === 'convocazioni') {
      const ordinati = [...convocazioniOrdinate].sort((a, b) =>
        (a.secondaData || a.primaData || '').localeCompare(b.secondaData || b.primaData || '')
      );
      const annoMese = calcolaEtichettaAnnoMese(
        ordinati.map((c) => c.secondaData || c.primaData),
        filtroAnno
      );
      const righeHtml = ordinati
        .map(
          (c) => `
          <tr>
            <td class="pdf-nowrap">${escapeHtml(c.protocollo || '—')}</td>
            <td>${escapeHtml(c.tipoAssemblea)}</td>
            <td class="pdf-nowrap">${escapeHtml(c.primaData)} ${escapeHtml(c.primaOra)}</td>
            <td class="pdf-nowrap">${escapeHtml(c.secondaData)} ${escapeHtml(c.secondaOra)}</td>
            <td>${escapeHtml(c.secondaLuogo || c.primaLuogo)}</td>
            <td>${escapeHtml(c.ordineDelGiorno)}</td>
          </tr>
        `
        )
        .join('');
      const corpoHtml = `
        <table>
          <thead>
            <tr>
              <th>Protocollo</th>
              <th>Tipo</th>
              <th>1ª Conv.</th>
              <th>2ª Conv.</th>
              <th>Luogo</th>
              <th>Ordine del Giorno</th>
            </tr>
          </thead>
          <tbody>
            ${righeHtml || '<tr><td colspan="6" class="pdf-empty">Nessuna convocazione trovata.</td></tr>'}
          </tbody>
        </table>
      `;
      stampaDocumentoHtml('Elenco Convocazioni Assemblea Soci', corpoHtml, {
        orientamento: 'portrait',
        mostraIntestazioneStandard: true,
        nomeFilePdf: `AssembleeSoci_${annoMese}.pdf`,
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
            <td>${escapeHtml(v.luogo)}</td>
            <td class="pdf-text-center">${(v.presentiIds || []).length}${(v.delegheCount || 0) > 0 ? ` (+${v.delegheCount} del.)` : ''}</td>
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
              <th>Luogo</th>
              <th class="pdf-text-center">Presenti</th>
              <th>Ordine del Giorno</th>
            </tr>
          </thead>
          <tbody>
            ${righeHtml || '<tr><td colspan="6" class="pdf-empty">Nessun verbale trovato.</td></tr>'}
          </tbody>
        </table>
      `;
      stampaDocumentoHtml('Elenco Verbali Assemblea Soci', corpoHtml, {
        orientamento: 'portrait',
        mostraIntestazioneStandard: true,
        nomeFilePdf: `AssembleeSoci_${annoMese}.pdf`,
        sottotitolo: `Periodo: <strong>${escapeHtml(annoMese)}</strong> · Verbali: <strong>${ordinati.length}</strong>`,
        stiliExtra: 'table { font-size: 8px; } th, td { padding: 4px 5px; }',
      });
    }
  };

  const verbaleAttivo = useMemo(() => {
    if (verbaleSelezionatoId) {
      const trovato = verbaliOrdinati.find((v) => v.id === verbaleSelezionatoId);
      if (trovato) return trovato;
    }
    return verbaliOrdinati[0] || null;
  }, [verbaleSelezionatoId, verbaliOrdinati]);

  const destinatariWhatsApp = useMemo(() => {
    return [...soci]
      .filter((s) => {
        if (s.stato === 'cessato' || s.stato === 'sospeso') return false;
        if (waTarget === 'ordinari') return s.qualifica === 'ordinario';
        if (waTarget === 'fondatori') return s.qualifica === 'fondatore';
        return s.qualifica === 'ordinario' || s.qualifica === 'fondatore';
      })
      .sort((a, b) => `${a.cognome} ${a.nome}`.localeCompare(`${b.cognome} ${b.nome}`))
      .map((s) => ({
        socio: s,
        telNorm: normalizzaTelefonoWhatsApp(s.telefono),
      }));
  }, [soci, waTarget]);

  const messaggioFinaleWa = useMemo(
    () => componiMessaggioWhatsApp(waTitolo, waCorpo),
    [waTitolo, waCorpo]
  );

  const apriModaleWhatsApp = (c: ConvocazioneAssemblea) => {
    const base = buildTitoloCorpoAssemblea(c, '1');
    setConvWhatsApp(c);
    setWaSessione('1');
    setWaTarget('entrambi');
    setWaTitolo(base.titolo);
    setWaCorpo(base.corpo);
    setWaTestoPersonalizzato(false);
    setWaApertiIds([]);
  };

  const cambiaSessioneWa = (sessione: '1' | '2') => {
    setWaSessione(sessione);
    if (convWhatsApp && !waTestoPersonalizzato) {
      const base = buildTitoloCorpoAssemblea(convWhatsApp, sessione);
      setWaTitolo(base.titolo);
      setWaCorpo(base.corpo);
    }
  };

  const ripristinaTestoWa = () => {
    if (!convWhatsApp) return;
    const base = buildTitoloCorpoAssemblea(convWhatsApp, waSessione);
    setWaTitolo(base.titolo);
    setWaCorpo(base.corpo);
    setWaTestoPersonalizzato(false);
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
    setProtocolloConv(generaNumeroProtocollo(oggi, protocolliEsistenti, 'AS'));
    setTipoAssemblea('Ordinaria');
    setDataConvocazione(oggi);
    setPrimaData(oggi);
    setPrimaOra('08:00');
    setPrimaLuogo('Sede Sociale');
    setSecondaData(oggi);
    setSecondaOra('18:00');
    setSecondaLuogo('Sede Sociale');
    setOdgConv('');
    setNoteConv('');
    setModaleConvAperto(true);
  };

  const apriModificaConvocazione = (c: ConvocazioneAssemblea) => {
    setConvInModifica(c);
    setProtocolloConv(c.protocollo);
    setTipoAssemblea(c.tipoAssemblea);
    setDataConvocazione(c.dataConvocazione);
    setPrimaData(c.primaData);
    setPrimaOra(c.primaOra);
    setPrimaLuogo(c.primaLuogo);
    setSecondaData(c.secondaData);
    setSecondaOra(c.secondaOra);
    setSecondaLuogo(c.secondaLuogo);
    setOdgConv(c.ordineDelGiorno);
    setNoteConv(c.note || '');
    setModaleConvAperto(true);
  };

  const salvaConvocazione = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!odgConv.trim()) return;

    const prot = protocolloConv.trim() || generaNumeroProtocollo(dataConvocazione, protocolliEsistenti, 'AS');
    const payload = {
      protocollo: prot,
      tipoAssemblea,
      dataConvocazione,
      primaData,
      primaOra,
      primaLuogo: primaLuogo.trim() || 'Sede Sociale',
      secondaData,
      secondaOra,
      secondaLuogo: secondaLuogo.trim() || 'Sede Sociale',
      ordineDelGiorno: odgConv.trim(),
      note: noteConv.trim() || null,
    };

    try {
      if (convInModifica) {
        await updateDoc(doc(db, 'conv_assemblee', convInModifica.id), payload);
        notifica('Convocazione aggiornata.', 'success');
      } else {
        await addDoc(collection(db, 'conv_assemblee'), payload);
        notifica('Convocazione creata.', 'success');
      }

      setConvInModifica(null);
      setModaleConvAperto(false);
    } catch (err: any) {
      notifica(`Errore salvataggio convocazione: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const eliminaConvocazione = async (c: ConvocazioneAssemblea) => {
    const verbaliCollegati = verbAssemblee.filter((v) => v.convocazioneId === c.id);
    const ok = await conferma({
      titolo: 'Elimina convocazione',
      messaggio:
        verbaliCollegati.length > 0
          ? `Eliminare la convocazione ${c.protocollo}? Verrà rimosso automaticamente il riferimento da ${verbaliCollegati.length} verbale/i collegato/i (i verbali resteranno conservati).`
          : `Eliminare la convocazione ${c.protocollo}?`,
      testoConferma: 'Elimina',
    });
    if (!ok) return;

    try {
      if (verbaliCollegati.length > 0) {
        const batch = writeBatch(db);
        verbaliCollegati.forEach((v) =>
          batch.update(doc(db, 'verb_assemblee', v.id), { convocazioneId: null })
        );
        batch.delete(doc(db, 'conv_assemblee', c.id));
        await batch.commit();
      } else {
        await deleteDoc(doc(db, 'conv_assemblee', c.id));
      }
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

  const stampaConvocazione = (c: ConvocazioneAssemblea) => {
    const corpoHtml = `
      <p>I Signori Soci sono convocati in Assemblea <strong>${escapeHtml(c.tipoAssemblea)}</strong> secondo il seguente calendario:</p>
      <div class="pdf-box">
        <div><strong>1ª Convocazione:</strong> giorno <strong>${escapeHtml(c.primaData)}</strong> alle ore <strong>${escapeHtml(c.primaOra)}</strong> presso <strong>${escapeHtml(c.primaLuogo)}</strong>.</div>
        <div style="margin-top:4px;"><strong>2ª Convocazione:</strong> giorno <strong>${escapeHtml(c.secondaData)}</strong> alle ore <strong>${escapeHtml(c.secondaOra)}</strong> presso <strong>${escapeHtml(c.secondaLuogo)}</strong>.</div>
      </div>
      <div class="sec-title">Ordine del Giorno</div>
      <div class="pdf-pre">${escapeHtml(c.ordineDelGiorno)}</div>
      ${c.note ? `<div class="sec-title">Note</div><div class="pdf-pre">${escapeHtml(c.note)}</div>` : ''}
      <div class="pdf-sign-row">
        <div class="pdf-sign-col"></div>
        <div class="pdf-sign-col pdf-sign-right">Il Presidente / Legale Rappresentante<br/><br/>___________________________</div>
      </div>
    `;

    stampaDocumentoHtml(`Avviso di Convocazione Assemblea ${c.tipoAssemblea}`, corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      sottotitolo: `Protocollo: <strong>${escapeHtml(c.protocollo)}</strong> · Data avviso: <strong>${escapeHtml(c.dataConvocazione)}</strong>`,
    });
  };

  const apriNuovoVerbale = (conv?: ConvocazioneAssemblea) => {
    setVerbInModifica(null);
    const dataTarget = conv?.secondaData || oggi;
    const anno = dataTarget.slice(0, 4) || annoLocale();
    const prog = String(verbAssemblee.length + 1).padStart(2, '0');
    setProtocolloVerb(generaNumeroProtocollo(dataTarget, protocolliEsistenti, 'AS'));
    setConvocazioneRifId(conv?.id || '');
    setNumeroVerbale(`Verbale Assemblea n. ${prog}/${anno}`);
    setDataSeduta(dataTarget);
    setOraInizio(conv?.secondaOra || '18:00');
    setOraFine('19:30');
    setLuogoSeduta(conv?.secondaLuogo || 'Sede Sociale');
    setConvRiferimento('2ª Convocazione');
    setPresentiIds([]);
    setDelegheCount(0);
    setOdgVerb(conv?.ordineDelGiorno || '');
    setSvolgimento('');
    setDelibereSintesi('');
    setModaleVerbAperto(true);
  };

  const apriModificaVerbale = (v: VerbaleAssemblea) => {
    setVerbInModifica(v);
    setProtocolloVerb(v.protocollo);
    setConvocazioneRifId(v.convocazioneId || '');
    setNumeroVerbale(v.numeroVerbale);
    setDataSeduta(v.dataSeduta);
    setOraInizio(v.oraInizio);
    setOraFine(v.oraFine);
    setLuogoSeduta(v.luogo);
    setConvRiferimento(v.convocazioneRiferimento);
    setPresentiIds(v.presentiIds || []);
    setDelegheCount(Math.max(0, Number(v.delegheCount) || 0));
    setOdgVerb(v.ordineDelGiorno);
    setSvolgimento(v.svolgimento || '');
    setDelibereSintesi(v.delibereSintesi || '');
    setModaleVerbAperto(true);
  };

  const togglePresente = (id: string) => {
    setPresentiIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const salvaVerbale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!odgVerb.trim()) return;
    const deleghePulite = Math.max(0, Math.floor(Number(delegheCount) || 0));
    if (deleghePulite > maxDelegheTeoriche) {
      notifica(
        `Limite deleghe Art. 24 c.3 CTS superato: con ${presentiIds.length} presenti il massimo teorico è ${maxDelegheTeoriche} (${maxDeleghePerSocio} deleghe per socio).`,
        'error'
      );
      return;
    }

    const prot = protocolloVerb.trim() || generaNumeroProtocollo(dataSeduta, protocolliEsistenti, 'AS');
    const payload = {
      protocollo: prot,
      convocazioneId: convocazioneRifId || null,
      numeroVerbale: numeroVerbale.trim(),
      dataSeduta,
      oraInizio,
      oraFine,
      luogo: luogoSeduta.trim() || 'Sede Sociale',
      convocazioneRiferimento: convRiferimento,
      presentiIds,
      delegheCount: deleghePulite,
      ordineDelGiorno: odgVerb.trim(),
      svolgimento: svolgimento.trim(),
      delibereSintesi: delibereSintesi.trim(),
      aggiornatoIl: new Date().toISOString(),
    };

    try {
      if (verbInModifica) {
        await updateDoc(doc(db, 'verb_assemblee', verbInModifica.id), payload);
        notifica('Verbale aggiornato.', 'success');
      } else {
        const docRef = await addDoc(collection(db, 'verb_assemblee'), payload);
        setVerbaleSelezionatoId(docRef.id);
        notifica('Verbale creato.', 'success');
      }

      setVerbInModifica(null);
      setModaleVerbAperto(false);
    } catch (err: any) {
      notifica(`Errore salvataggio verbale: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const eliminaVerbale = async (v: VerbaleAssemblea) => {
    const ok = await conferma({
      titolo: 'Elimina verbale',
      messaggio: `Eliminare "${v.numeroVerbale}"?`,
      testoConferma: 'Elimina',
    });
    if (!ok) return;

    try {
      await deleteDoc(doc(db, 'verb_assemblee', v.id));
      if (verbaleAttivo?.id === v.id) setVerbaleSelezionatoId('');
      if (verbInModifica?.id === v.id) {
        setVerbInModifica(null);
        setModaleVerbAperto(false);
      }
      notifica('Verbale eliminato dal database.', 'success');
    } catch (err: any) {
      notifica(`Errore eliminazione verbale: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const getNomiPresenti = (ids: string[]) => {
    if (!ids || ids.length === 0) return 'Nessun socio indicato';
    return ids
      .map((id) => {
        const s = soci.find((item) => item.id === id);
        return s ? `${s.cognome} ${s.nome} (#${s.numeroTessera})` : id.slice(0, 6);
      })
      .join(', ');
  };

  const stampaVerbale = (v: VerbaleAssemblea) => {
    const delegheVal = Math.max(0, Number(v.delegheCount) || 0);
    const corpoHtml = `
      <div class="sec-title">Soci Presenti (${(v.presentiIds || []).length})${delegheVal > 0 ? ` · Deleghe Art. 24 c.3 CTS: ${delegheVal} (Tot. rappresentati: ${(v.presentiIds || []).length + delegheVal})` : ''}</div>
      <div>${escapeHtml(getNomiPresenti(v.presentiIds || []))}</div>
      <div class="sec-title">Ordine del Giorno</div>
      <div class="pdf-pre">${escapeHtml(v.ordineDelGiorno)}</div>
      <div class="sec-title">Svolgimento della Seduta</div>
      <div class="pdf-pre">${escapeHtml(v.svolgimento || 'Seduta regolarmente aperta e discussi i punti all’ordine del giorno.')}</div>
      <div class="sec-title">Delibere Assembleari</div>
      <div class="pdf-pre">${escapeHtml(v.delibereSintesi || 'Nessuna delibera annotata.')}</div>
      <div class="pdf-sign-row">
        <div class="pdf-sign-col">Il Segretario Verbalizzante<br/><br/>___________________________</div>
        <div class="pdf-sign-col pdf-sign-right">Il Presidente dell&apos;Assemblea<br/><br/>___________________________</div>
      </div>
    `;

    stampaDocumentoHtml(`Verbale Assemblea — ${v.numeroVerbale}`, corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      sottotitolo: `Protocollo: <strong>${escapeHtml(v.protocollo)}</strong> · Data: <strong>${escapeHtml(v.dataSeduta)}</strong> (${escapeHtml(v.oraInizio)}–${escapeHtml(v.oraFine)}) · ${escapeHtml(v.convocazioneRiferimento)} · Luogo: ${escapeHtml(v.luogo)}`,
      notaFeq: 'Libro Verbali Assemblea (Art. 15 CTS): sottoscrivere in originale autografo oppure, se conservato digitalmente a norma, con Firma Elettronica Qualificata (FEQ PAdES/CAdES) esterna di Presidente e Segretario.',
    });
  };

  return (
    <div className="space-y-6">
      <GuidaModulo
        titolo="Guida Rapida Assemblea dei Soci — Convocazioni & Verbali"
        sintesi="Gestisce avvisi di 1ª e 2ª convocazione, invio rapido WhatsApp e verbali con calcolo quorum e deleghe Art. 24 CTS."
        punti={[
          {
            titolo: '1. Convocazioni (1ª e 2ª)',
            dettaglio: 'Crea avvisi ordinari o straordinari protocollati AS, stampali in PDF oppure invia il messaggio precompilato via WhatsApp ai soci aventi diritto.',
          },
          {
            titolo: '2. Verbali & Deleghe',
            dettaglio: 'Redigi il verbale direttamente dalla convocazione usando i modelli opzionali. Il sistema verifica il limite deleghe Art. 24 c.3 CTS (max 3 o 5 per socio) e il quorum in 1ª convocazione.',
          },
          {
            titolo: '3. Libro Verbali & Albo',
            dettaglio: 'Ogni convocazione e verbale con protocollo AS compare automaticamente nell’Albo & Protocollo ed è stampabile in formato A4.',
          },
        ]}
        avvisoNormativo="Art. 15 e Art. 24 D.Lgs. 117/2017: il Libro Verbali Assemblea va conservato con firma autografa originale di Presidente e Segretario oppure, se digitale, con Firma Elettronica Qualificata (FEQ) esterna."
      />

      {/* BARRA SUPERIORE CON SELETTORE CONVOCAZIONI / VERBALI */}
      <div className="bg-white p-4 rounded-xl border border-slate-200">
      <HeaderCardInfo
        infoTitolo="Convocazioni e Verbali Assemblea"
        infoTesto="Alterna tra l'elenco delle convocazioni (1ª e 2ª) e il registro dei verbali assembleari. I pulsanti a destra creano nuovi atti con numerazione automatica AS."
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
            <Megaphone className="w-4 h-4" /> Convocazioni (1ª e 2ª) ({convAssemblee.length})
          </button>

          <button
            type="button"
            onClick={() => setScheda('verbali')}
            style={scheda === 'verbali' ? { backgroundColor: BRAND.colorePrimarioHex } : undefined}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
              scheda === 'verbali' ? 'text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" /> Verbali Assemblea ({verbAssemblee.length})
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

      {/* BARRA RICERCA E FILTRO PROTOCOLLO ASSEMBLEA */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Cerca protocollo P.2026_AS_0001, anno, AS, progressivo, ODG o delibere..."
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

      {/* SCHEDA 1: CONVOCAZIONI 1ª E 2ª */}
      {scheda === 'convocazioni' && (
        <div className="space-y-3">
          {convocazioniOrdinate.length === 0 ? (
            <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
              Nessuna convocazione di Assemblea registrata. Clicca su "Nuova Convocazione" per indicare 1ª e 2ª convocazione.
            </div>
          ) : (
            convocazioniOrdinate.map((c) => (
              <div key={c.id} className="bg-white p-5 rounded-xl border border-slate-200 space-y-3 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {c.protocollo}
                      </span>
                      <h4 className="font-bold text-base text-slate-900">
                        Assemblea {c.tipoAssemblea} dei Soci
                      </h4>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">Data avviso: {c.dataConvocazione}</div>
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
                      title="Stampa Avviso di Convocazione"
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

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="font-bold uppercase text-slate-700 mb-1">1ª Convocazione</div>
                    <div>Data: <strong className="font-mono">{c.primaData}</strong> · Ore: <strong className="font-mono">{c.primaOra}</strong></div>
                    <div>Luogo: <strong>{c.primaLuogo}</strong></div>
                  </div>
                  <div className="p-3 rounded-lg bg-blue-50/50 border border-blue-200">
                    <div className="font-bold uppercase text-blue-900 mb-1">2ª Convocazione</div>
                    <div>Data: <strong className="font-mono">{c.secondaData}</strong> · Ore: <strong className="font-mono">{c.secondaOra}</strong></div>
                    <div>Luogo: <strong>{c.secondaLuogo}</strong></div>
                  </div>
                </div>

                <div className="text-xs text-slate-700">
                  <span className="font-bold uppercase text-slate-500">Ordine del Giorno:</span>
                  <p className="mt-1 whitespace-pre-line">{c.ordineDelGiorno}</p>
                </div>

                {c.note && (
                  <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    <span className="font-bold uppercase text-slate-500">Note:</span> {c.note}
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
              onClick={stampaElencoAssemblee}
              title="Stampa elenco convocazioni Assemblea Soci in PDF A4 verticale"
            />
          </div>
        </div>
      )}

      {/* SCHEDA 2: VERBALI ASSEMBLEA */}
      {scheda === 'verbali' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-2.5">
            {verbaliOrdinati.length === 0 ? (
              <div className="bg-white p-6 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
                Nessun verbale di Assemblea registrato.
              </div>
            ) : (
              verbaliOrdinati.map((v) => {
                const attivo = verbaleAttivo?.id === v.id;
                return (
                  <div
                    key={v.id}
                    onClick={() => setVerbaleSelezionatoId(v.id)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition ${
                      attivo ? 'bg-blue-50/60 border-blue-700' : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900">{v.numeroVerbale}</span>
                      <span className="text-xs font-mono text-slate-500">{v.dataSeduta}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">{v.protocollo} · {v.convocazioneRiferimento}</div>
                    <div className="text-xs text-slate-600 mt-1 line-clamp-2">{v.ordineDelGiorno}</div>
                  </div>
                );
              })
            )}
            <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-600">
                Verbali: <strong>{verbaliOrdinati.length}</strong>
              </span>
              <BottoneStampa
                onClick={stampaElencoAssemblee}
                title="Stampa elenco verbali Assemblea Soci in PDF A4 verticale"
              />
            </div>
          </div>

          <div className="lg:col-span-8">
            {!verbaleAttivo ? (
              <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
                Seleziona o crea un verbale assembleare.
              </div>
            ) : (
              <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <div className="text-xs font-mono text-slate-500">{verbaleAttivo.protocollo} · {verbaleAttivo.convocazioneRiferimento}</div>
                    <h4 className="font-bold text-lg text-slate-900">{verbaleAttivo.numeroVerbale}</h4>
                    <p className="text-xs text-slate-500">
                      {verbaleAttivo.dataSeduta} ({verbaleAttivo.oraInizio}-{verbaleAttivo.oraFine}) · {verbaleAttivo.luogo}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <BottoneStampa
                      onClick={() => stampaVerbale(verbaleAttivo)}
                      title="Stampa Verbale Assemblea"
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

                <div className="space-y-3 text-xs text-slate-700">
                  <div>
                    <span className="font-bold uppercase text-slate-500">
                      Presenti ({(verbaleAttivo.presentiIds || []).length})
                      {(verbaleAttivo.delegheCount || 0) > 0
                        ? ` + ${verbaleAttivo.delegheCount} deleghe = ${(verbaleAttivo.presentiIds || []).length + (verbaleAttivo.delegheCount || 0)} voti`
                        : ''}
                      :
                    </span>
                    <div className="mt-1">{getNomiPresenti(verbaleAttivo.presentiIds || [])}</div>
                  </div>
                  <div>
                    <span className="font-bold uppercase text-slate-500">Ordine del Giorno:</span>
                    <p className="mt-1 whitespace-pre-line">{verbaleAttivo.ordineDelGiorno}</p>
                  </div>
                  {verbaleAttivo.svolgimento && (
                    <div>
                      <span className="font-bold uppercase text-slate-500">Svolgimento:</span>
                      <p className="mt-1 whitespace-pre-line">{verbaleAttivo.svolgimento}</p>
                    </div>
                  )}
                  {verbaleAttivo.delibereSintesi && (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="font-bold uppercase text-slate-600">Delibere Assembleari:</span>
                      <p className="mt-1 whitespace-pre-line">{verbaleAttivo.delibereSintesi}</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALE CONVOCAZIONE ASSEMBLEA (1ª E 2ª) */}
      {modaleConvAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {convInModifica ? `Modifica Convocazione ${convInModifica.protocollo}` : 'Convocazione Assemblea Soci (1ª e 2ª)'}
              </h3>
              <button type="button" onClick={() => { setConvInModifica(null); setModaleConvAperto(false); }} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaConvocazione} className="space-y-5 text-sm">
              <HeaderCardInfo
                infoTitolo="1ª e 2ª convocazione e protocollo AS"
                infoTesto="Indica data, ora e luogo di prima e seconda convocazione e l'Ordine del Giorno completo. Il protocollo usa prefisso AS e viene indicizzato automaticamente nell'Albo Protocollo. Dopo il salvataggio potrai stampare l'avviso A4 o inviarlo via WhatsApp ai soci."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida convocazione assemblea e quorum
                </div>
              </HeaderCardInfo>

              {/* 01. Tipo assemblea, data avviso & protocollo */}
              <div className="space-y-3 pt-1">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  01. Tipo assemblea &amp; protocollo *
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Tipo Assemblea</label>
                    <select
                      value={tipoAssemblea}
                      onChange={(e) => setTipoAssemblea(e.target.value as 'Ordinaria' | 'Straordinaria')}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Ordinaria">Ordinaria</option>
                      <option value="Straordinaria">Straordinaria</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Data Avviso</label>
                    <input
                      type="date"
                      value={dataConvocazione}
                      onChange={(e) => setDataConvocazione(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Protocollo *</label>
                    <input
                      type="text"
                      required
                      value={protocolloConv}
                      onChange={(e) => setProtocolloConv(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* 02. Calendario 1ª e 2ª convocazione */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  02. Calendario 1ª e 2ª convocazione *
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="text-xs font-bold uppercase text-slate-700">1ª Convocazione</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input type="date" required value={primaData} onChange={(e) => setPrimaData(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white" />
                    <input type="time" required value={primaOra} onChange={(e) => setPrimaOra(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white" />
                    <input type="text" required placeholder="Luogo 1ª conv." value={primaLuogo} onChange={(e) => setPrimaLuogo(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white" />
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-blue-50/50 border border-blue-200 space-y-2.5">
                  <div className="text-xs font-bold uppercase text-blue-900">2ª Convocazione</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input type="date" required value={secondaData} onChange={(e) => setSecondaData(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white" />
                    <input type="time" required value={secondaOra} onChange={(e) => setSecondaOra(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white" />
                    <input type="text" required placeholder="Luogo 2ª conv." value={secondaLuogo} onChange={(e) => setSecondaLuogo(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white" />
                  </div>
                </div>
              </div>

              {/* 03. Ordine del Giorno & note */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  03. Ordine del Giorno &amp; note *
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Ordine del Giorno *</label>
                  <textarea
                    rows={3}
                    required
                    value={odgConv}
                    onChange={(e) => setOdgConv(e.target.value)}
                    placeholder="1. Approvazione rendiconto...&#10;2. Rinnovo cariche..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Note Aggiuntive</label>
                  <input
                    type="text"
                    value={noteConv}
                    onChange={(e) => setNoteConv(e.target.value)}
                    placeholder="Indicazioni logistiche, deleghe o link..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => { setConvInModifica(null); setModaleConvAperto(false); }} className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700">
                  Annulla
                </button>
                <button type="submit" style={{ backgroundColor: BRAND.colorePrimarioHex }} className="px-5 py-2 text-white rounded-lg font-semibold">
                  {convInModifica ? 'Salva Modifiche' : 'Salva Convocazione'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE NUOVO / MODIFICA VERBALE ASSEMBLEA */}
      {modaleVerbAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {verbInModifica ? `Modifica ${verbInModifica.numeroVerbale}` : 'Nuovo Verbale di Assemblea Soci'}
              </h3>
              <button type="button" onClick={() => { setVerbInModifica(null); setModaleVerbAperto(false); }} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaVerbale} className="space-y-5 text-sm">
              <HeaderCardInfo
                infoTitolo="Verbale, deleghe Art. 24 c.3 CTS e modelli"
                infoTesto="Puoi precompilare OdG, svolgimento e sintesi delibere con i modelli opzionali. Spunta i soci effettivamente presenti: il limite massimo deleghe viene verificato automaticamente (3 deleghe per socio fino a 500 soci, 5 oltre 500 — Art. 24 c.3 CTS). Eventuali soci non attivi segnalati vanno verificati prima dell'approvazione."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida redazione verbale e deleghe CTS
                </div>
              </HeaderCardInfo>

              {/* 01. Modello opzionale & dati seduta */}
              <div className="space-y-3 pt-1">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  01. Modello opzionale &amp; dati seduta *
                </div>
                {!verbInModifica && (
                  <div className="p-2.5 rounded-lg bg-[#EAF0F8] border border-[#C8D6EA] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#1E3A6D]">Modello precompilato:</span>
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const tpl = TEMPLATE_VERBALI_ASSEMBLEA.find((t) => t.id === e.target.value);
                        if (!tpl) return;
                        setOdgVerb(tpl.ordineDelGiorno);
                        setSvolgimento(tpl.svolgimento);
                        setDelibereSintesi(tpl.delibereSintesi);
                        notifica(`Modello "${tpl.etichetta}" applicato (liberamente modificabile).`, 'info');
                      }}
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 border border-[#C8D6EA] rounded-lg bg-white text-slate-800 font-medium"
                    >
                      <option value="">-- Seleziona un modello opzionale --</option>
                      {TEMPLATE_VERBALI_ASSEMBLEA.map((t) => (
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
                    <input type="text" required value={numeroVerbale} onChange={(e) => setNumeroVerbale(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Convocazione</label>
                    <select value={convRiferimento} onChange={(e) => setConvRiferimento(e.target.value as any)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="1ª Convocazione">1ª Convocazione</option>
                      <option value="2ª Convocazione">2ª Convocazione</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Protocollo *</label>
                    <input type="text" required value={protocolloVerb} onChange={(e) => setProtocolloVerb(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Data *</label>
                    <input type="date" required value={dataSeduta} onChange={(e) => setDataSeduta(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Ora Inizio</label>
                    <input type="time" value={oraInizio} onChange={(e) => setOraInizio(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Ora Fine</label>
                    <input type="time" value={oraFine} onChange={(e) => setOraFine(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Luogo</label>
                    <input type="text" value={luogoSeduta} onChange={(e) => setLuogoSeduta(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                </div>
              </div>

              {/* 02. Presenti, deleghe & verifica quorum CTS */}
              <div className="border-t border-slate-200 pt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    02. Presenti, deleghe &amp; quorum CTS
                  </span>
                  <span className="text-[11px] text-slate-500">Verifica automatica Art. 24 c.3 CTS</span>
                </div>
                <label className="block text-xs font-bold text-slate-600 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> Soci Presenti ({presentiIds.length})
                </label>
                <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {[...soci]
                    .sort((a, b) => a.cognome.localeCompare(b.cognome))
                    .map((s) => (
                      <label key={s.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs cursor-pointer hover:bg-slate-50">
                        <span className="flex items-center gap-2">
                          <input type="checkbox" checked={presentiIds.includes(s.id)} onChange={() => togglePresente(s.id)} />
                          <span>{s.cognome} {s.nome} (#{s.numeroTessera})</span>
                        </span>
                        {s.stato !== 'attivo' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold uppercase">
                            {s.stato}
                          </span>
                        )}
                      </label>
                    ))}
                </div>
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">
                      Deleghe (Art. 24 c.3 CTS — max {maxDeleghePerSocio}/socio)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, maxDelegheTeoriche)}
                      value={delegheCount}
                      onChange={(e) => setDelegheCount(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div className={`p-2 rounded-lg border flex flex-col justify-center ${quorumRaggiunto ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                    <div className="font-bold">
                      {convRiferimento === '2ª Convocazione'
                        ? 'Quorum 2ª conv.: valida qualsiasi numero'
                        : quorumRaggiunto
                        ? `Quorum 1ª conv. raggiunto (${totaleVotiRappresentati}/${quorumPrimaConv})`
                        : `Quorum 1ª conv. non raggiunto (${totaleVotiRappresentati}/${quorumPrimaConv})`}
                    </div>
                    <div className="text-[11px] opacity-85">
                      Aventi diritto attivi: {sociAventiDirittoCount} · Max deleghe: {maxDelegheTeoriche}
                    </div>
                  </div>
                </div>
                {presentiNonAttivi.length > 0 && (
                  <div className="mt-2 p-2 rounded-lg bg-amber-50 border border-amber-300 text-[11px] text-amber-900">
                    Attenzione: {presentiNonAttivi.length} soci selezionati non risultano &quot;attivi&quot; ({presentiNonAttivi.map((s) => `${s.cognome} [${s.stato}]`).join(', ')}).
                  </div>
                )}
              </div>

              {/* 03. Ordine del Giorno, svolgimento & delibere */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  03. Ordine del Giorno, svolgimento &amp; delibere *
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Ordine del Giorno *</label>
                  <textarea rows={2} required value={odgVerb} onChange={(e) => setOdgVerb(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Svolgimento Seduta</label>
                  <textarea rows={3} value={svolgimento} onChange={(e) => setSvolgimento(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Sintesi Delibere Assembleari</label>
                  <textarea rows={2} value={delibereSintesi} onChange={(e) => setDelibereSintesi(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => { setVerbInModifica(null); setModaleVerbAperto(false); }} className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700">
                  Annulla
                </button>
                <button type="submit" style={{ backgroundColor: BRAND.colorePrimarioHex }} className="px-5 py-2 text-white rounded-lg font-semibold">
                  {verbInModifica ? 'Salva Modifiche' : 'Salva Verbale'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* MODALE INVIO CONVOCAZIONE WHATSAPP */}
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
                  Convocazione WhatsApp — {convWhatsApp.protocollo}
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
              infoTitolo="Invio WhatsApp selettivo e consenso comunicazioni"
              infoTesto="Scegli 1ª o 2ª convocazione e il gruppo destinatari (ordinari, fondatori, tutti); titolo e corpo restano editabili. Controlla sempre il badge consenso comunicazioni GDPR prima di aprire il link WhatsApp verso ciascun socio."
            >
              <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                Guida invio convocazione WhatsApp e GDPR
              </div>
            </HeaderCardInfo>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <span className="block font-bold uppercase text-slate-600">Convocazione da inviare</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => cambiaSessioneWa('1')}
                    style={waSessione === '1' ? { backgroundColor: BRAND.colorePrimarioHex } : undefined}
                    className={`px-3 py-2 rounded-lg font-semibold border text-left transition ${
                      waSessione === '1'
                        ? 'text-white border-transparent'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div>1ª Convocazione</div>
                    <div className="text-[11px] opacity-85 font-mono">
                      {convWhatsApp.primaData} · {convWhatsApp.primaOra}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => cambiaSessioneWa('2')}
                    style={waSessione === '2' ? { backgroundColor: BRAND.colorePrimarioHex } : undefined}
                    className={`px-3 py-2 rounded-lg font-semibold border text-left transition ${
                      waSessione === '2'
                        ? 'text-white border-transparent'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div>2ª Convocazione</div>
                    <div className="text-[11px] opacity-85 font-mono">
                      {convWhatsApp.secondaData} · {convWhatsApp.secondaOra}
                    </div>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block font-bold uppercase text-slate-600">Destinatari selettivi</span>
                <div className="grid grid-cols-1 gap-1.5">
                  <select
                    value={waTarget}
                    onChange={(e) => setWaTarget(e.target.value as 'ordinari' | 'fondatori' | 'entrambi')}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg bg-white font-semibold text-slate-800"
                  >
                    <option value="ordinari">Solo Soci Ordinari</option>
                    <option value="fondatori">Solo Soci Fondatori</option>
                    <option value="entrambi">Soci Ordinari e Soci Fondatori</option>
                  </select>
                  <div className="text-[11px] text-slate-500">
                    Trovati {destinatariWhatsApp.length} soci attivi (con telefono:{' '}
                    <strong>{destinatariWhatsApp.filter((d) => Boolean(d.telNorm)).length}</strong>)
                  </div>
                </div>
              </div>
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
                  onChange={(e) => {
                    setWaTitolo(e.target.value);
                    setWaTestoPersonalizzato(true);
                  }}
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
                  onChange={(e) => {
                    setWaCorpo(e.target.value);
                    setWaTestoPersonalizzato(true);
                  }}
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
                Invio individuale destinatari ({destinatariWhatsApp.length})
              </div>
              {destinatariWhatsApp.length === 0 ? (
                <div className="p-4 rounded-lg border border-slate-200 text-center text-xs text-slate-400">
                  Nessun socio attivo presente per la qualifica selezionata.
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {destinatariWhatsApp.map(({ socio, telNorm }) => {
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
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] uppercase font-bold">
                            {socio.qualifica}
                          </span>
                          {socio.consensoComunicazioni === false && (
                            <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                              No consenso comm.
                            </span>
                          )}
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