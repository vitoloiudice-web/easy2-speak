import React, { useState, useMemo, useEffect } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import { oggiLocaleIso } from '../utils/date';
import { eliminaGiustificativoFirestore } from '../utils/allegatiStorage';
import {
  ACRONIMI_PROTOCOLLO,
  generaNumeroProtocollo,
  matchRicercaProtocollo,
  parseProtocollo,
  rilevaCollisioniProtocollo,
} from '../utils/protocollo';
import {
  type AcronimoProtocollo,
  type DirezioneProtocollo,
  type DocumentoStatutario,
  type MovimentoPrimaNota,
  type RichiestaRimborsoSpese,
  type VerbaleConsiglio,
  type VoceAlboProtocollo,
} from '../types';
import {
  BookMarked, Search, Printer, AlertTriangle, Plus, Edit2, Trash2, X
} from 'lucide-react';
import { useDialog } from './DialogProvider';
import { escapeHtml, stampaDocumentoHtml } from '../utils/stampa';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';

interface Props {
  voci: VoceAlboProtocollo[];
  protocolliEsistenti: string[];
  verbConsigli?: VerbaleConsiglio[];
  movimenti?: MovimentoPrimaNota[];
  rimborsi?: RichiestaRimborsoSpese[];
  documentiStatutari?: DocumentoStatutario[];
  protocolloFocus?: string | null;
  onConsumaFocus?: () => void;
}

const ETICHETTA_DIREZIONE: Record<DirezioneProtocollo, string> = {
  entrata: 'Entrata',
  uscita: 'Uscita',
  interno: 'Interno',
};

const CLASSE_DIREZIONE: Record<DirezioneProtocollo, string> = {
  entrata: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  uscita: 'bg-blue-50 text-blue-800 border-blue-200',
  interno: 'bg-slate-100 text-slate-700 border-slate-200',
};

const CLASSE_ACRONIMO: Record<AcronimoProtocollo, string> = {
  AS: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  CD: 'bg-sky-50 text-sky-800 border-sky-200',
  PR: 'bg-amber-50 text-amber-800 border-amber-200',
  TE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

export default function ModuloAlboProtocollo({
  voci,
  protocolliEsistenti,
  verbConsigli = [],
  movimenti = [],
  rimborsi = [],
  documentiStatutari = [],
  protocolloFocus = null,
  onConsumaFocus,
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = oggiLocaleIso();
  const annoCorrente = oggi.slice(0, 4);

  const [filtroArea, setFiltroArea] = useState<'tutte' | VoceAlboProtocollo['area']>('tutte');
  const [filtroAcronimo, setFiltroAcronimo] = useState<'tutti' | AcronimoProtocollo>('tutti');
  const [filtroAnno, setFiltroAnno] = useState<string>('tutti');
  const [ricerca, setRicerca] = useState('');
  const [protocolloEvidenziato, setProtocolloEvidenziato] = useState<string | null>(null);

  useEffect(() => {
    if (!protocolloFocus) return;
    setFiltroArea('tutte');
    setFiltroAcronimo('tutti');
    setFiltroAnno('tutti');
    setRicerca(protocolloFocus);
    setProtocolloEvidenziato(protocolloFocus.trim().toUpperCase());
    onConsumaFocus?.();
  }, [protocolloFocus, onConsumaFocus]);

  // Stato modale CRUD
  const [modaleAperto, setModaleAperto] = useState(false);
  const [voceInModifica, setVoceInModifica] = useState<VoceAlboProtocollo | null>(null);
  const [acronimoForm, setAcronimoForm] = useState<AcronimoProtocollo>('PR');
  const [protocollo, setProtocollo] = useState('');
  const [data, setData] = useState(oggi);
  const [direzione, setDirezione] = useState<DirezioneProtocollo>('entrata');
  const [tipologia, setTipologia] = useState('Corrispondenza / Comunicazione');
  const [oggetto, setOggetto] = useState('');
  const [soggettoRiferimento, setSoggettoRiferimento] = useState('');
  const [note, setNote] = useState('');

  const anniDisponibili = useMemo(() => {
    const setAnni = new Set<string>([annoCorrente]);
    for (const v of voci) {
      const parsed = parseProtocollo(v.protocollo);
      if (parsed.anno) setAnni.add(parsed.anno);
      else if (v.data && v.data.length >= 4) setAnni.add(v.data.slice(0, 4));
    }
    return Array.from(setAnni).sort((a, b) => b.localeCompare(a));
  }, [voci, annoCorrente]);

  // Rileva eventuali numeri di protocollo duplicati (inclusi documenti statutari collegati)
  const collisioniProtocollo = useMemo(
    () => rilevaCollisioniProtocollo(voci, documentiStatutari),
    [voci, documentiStatutari]
  );
  const protocolliDuplicati = useMemo(
    () => new Set(collisioniProtocollo.map((c) => c.protocollo)),
    [collisioniProtocollo]
  );

  const vociFiltrate = useMemo(() => {
    return voci.filter((v) => {
      if (filtroArea !== 'tutte' && v.area !== filtroArea) return false;
      return matchRicercaProtocollo({
        protocollo: v.protocollo,
        data: v.data,
        acronimoFallback: v.acronimo || null,
        filtroAnno,
        filtroAcronimo,
        query: ricerca,
        altriCampi: [v.area, v.tipologia, v.oggetto, v.soggettoRiferimento, v.note],
      });
    });
  }, [voci, filtroArea, filtroAcronimo, filtroAnno, ricerca]);

  const apriNuovoProtocollo = () => {
    const acrDefault: AcronimoProtocollo = 'PR';
    setVoceInModifica(null);
    setAcronimoForm(acrDefault);
    setData(oggi);
    setProtocollo(generaNumeroProtocollo(oggi, protocolliEsistenti, acrDefault));
    setDirezione('entrata');
    setTipologia('Corrispondenza / Comunicazione');
    setOggetto('');
    setSoggettoRiferimento('');
    setNote('');
    setModaleAperto(true);
  };

  const handleCambioAcronimoNuovo = (nuovoAcr: AcronimoProtocollo) => {
    setAcronimoForm(nuovoAcr);
    if (!voceInModifica) {
      setProtocollo(generaNumeroProtocollo(data, protocolliEsistenti, nuovoAcr));
    }
  };

  const handleCambioDataNuovo = (nuovaData: string) => {
    setData(nuovaData);
    if (!voceInModifica) {
      setProtocollo(generaNumeroProtocollo(nuovaData, protocolliEsistenti, acronimoForm));
    }
  };

  const apriModificaVoce = (v: VoceAlboProtocollo) => {
    const parsed = parseProtocollo(v.protocollo);
    setVoceInModifica(v);
    setAcronimoForm(v.acronimo || parsed.acronimo || 'PR');
    setProtocollo(v.protocollo);
    setData(v.data);
    setDirezione(v.direzione || 'entrata');
    setTipologia(v.tipologia);
    setOggetto(v.oggetto);
    setSoggettoRiferimento(v.soggettoRiferimento || '');
    setNote(v.note || '');
    setModaleAperto(true);
  };

  const salvaVoce = async (e: React.FormEvent) => {
    e.preventDefault();
    const prot =
      protocollo.trim() || generaNumeroProtocollo(data, protocolliEsistenti, acronimoForm);

    const protPrecedente = (voceInModifica?.protocollo || '').trim().toUpperCase();
    if (
      prot.toUpperCase() !== protPrecedente &&
      protocolliEsistenti.some((p) => p.trim().toUpperCase() === prot.toUpperCase())
    ) {
      const okDup = await conferma({
        titolo: 'Protocollo già esistente',
        messaggio: `Il protocollo "${prot}" è già presente nell'Albo. Confermare la duplicazione?`,
        testoConferma: 'Salva comunque',
      });
      if (!okDup) return;
    }

    try {
      if (!voceInModifica) {
        if (!oggetto.trim()) return;
        await addDoc(collection(db, 'albo_protocollo'), {
          protocollo: prot,
          acronimo: parseProtocollo(prot).acronimo || acronimoForm,
          data,
          direzione,
          tipologia: tipologia.trim() || 'Comunicazione Protocollata',
          oggetto: oggetto.trim(),
          soggettoRiferimento: soggettoRiferimento.trim() || null,
          note: note.trim() || null,
        });
        notifica('Protocollo registrato.', 'success');
      } else {
        switch (voceInModifica.sourceCollection) {
          case 'albo_protocollo':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'albo_protocollo', voceInModifica.sourceId), {
              protocollo: prot,
              acronimo: parseProtocollo(prot).acronimo || acronimoForm,
              data,
              direzione,
              tipologia: tipologia.trim() || 'Comunicazione Protocollata',
              oggetto: oggetto.trim(),
              soggettoRiferimento: soggettoRiferimento.trim() || null,
              note: note.trim() || null,
            });
            break;
          case 'conv_assemblee':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'conv_assemblee', voceInModifica.sourceId), {
              protocollo: prot,
              dataConvocazione: data,
              ordineDelGiorno: oggetto.trim(),
            });
            break;
          case 'verb_assemblee':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'verb_assemblee', voceInModifica.sourceId), {
              protocollo: prot,
              dataSeduta: data,
              ordineDelGiorno: oggetto.trim(),
            });
            break;
          case 'conv_consigli':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'conv_consigli', voceInModifica.sourceId), {
              protocollo: prot,
              dataInvio: data,
              ordineDelGiorno: oggetto.trim(),
            });
            break;
          case 'verb_consigli': {
            if (!oggetto.trim()) return;
            if (voceInModifica.deliberaId) {
              const verb = verbConsigli.find((vc) => vc.id === voceInModifica.sourceId);
              if (verb) {
                const delibereAgg = (verb.delibere || []).map((d) =>
                  d.id === voceInModifica.deliberaId
                    ? { ...d, protocollo: prot, oggetto: oggetto.trim() }
                    : d
                );
                await updateDoc(doc(db, 'verb_consigli', verb.id), { delibere: delibereAgg });
              }
            } else {
              await updateDoc(doc(db, 'verb_consigli', voceInModifica.sourceId), {
                protocollo: prot,
                dataSeduta: data,
                ordineDelGiorno: oggetto.trim(),
              });
            }
            break;
          }
          case 'atti_presidente': {
            if (!oggetto.trim() || !soggettoRiferimento.trim()) return;
            const batch = writeBatch(db);
            batch.update(doc(db, 'atti_presidente', voceInModifica.sourceId), {
              protocollo: prot,
              dataAtto: data,
              titolo: oggetto.trim(),
              controparte: soggettoRiferimento.trim(),
            });
            if (prot.toUpperCase() !== protPrecedente) {
              for (const m of movimenti.filter((x) => x.attoPresidenteId === voceInModifica.sourceId)) {
                batch.update(doc(db, 'primanota', m.id), {
                  protocollo: prot,
                  ...(m.numeroRicevuta === voceInModifica.protocollo ? { numeroRicevuta: prot } : {}),
                });
              }
            }
            await batch.commit();
            break;
          }
          case 'cariche':
            await updateDoc(doc(db, 'cariche', voceInModifica.sourceId), {
              protocolloNomina: prot,
              dataInizio: data,
            });
            break;
          case 'rimborsi_spese': {
            if (!oggetto.trim()) return;
            const batch = writeBatch(db);
            batch.update(doc(db, 'rimborsi_spese', voceInModifica.sourceId), {
              protocollo: prot,
              dataRichiesta: data,
              attivitaOEventoRiferimento: oggetto.trim(),
            });
            if (prot.toUpperCase() !== protPrecedente) {
              for (const m of movimenti.filter((x) => x.richiestaRimborsoId === voceInModifica.sourceId)) {
                batch.update(doc(db, 'primanota', m.id), {
                  protocollo: prot,
                  ...(m.numeroRicevuta === voceInModifica.protocollo ? { numeroRicevuta: prot } : {}),
                });
              }
            }
            await batch.commit();
            break;
          }
          case 'fatture': {
            const batch = writeBatch(db);
            batch.update(doc(db, 'fatture', voceInModifica.sourceId), {
              protocollo: prot,
              dataEmissione: data,
            });
            if (prot.toUpperCase() !== protPrecedente) {
              for (const m of movimenti.filter((x) => x.fatturaId === voceInModifica.sourceId)) {
                batch.update(doc(db, 'primanota', m.id), { protocollo: prot });
              }
            }
            await batch.commit();
            break;
          }
          case 'primanota':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'primanota', voceInModifica.sourceId), {
              protocollo: prot,
              data,
              descrizione: oggetto.trim(),
            });
            break;
          case 'accantonamenti_riserve':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'accantonamenti_riserve', voceInModifica.sourceId), {
              protocollo: prot,
              dataCostituzione: data,
              titolo: oggetto.trim(),
            });
            break;
          case 'documenti_statutari':
            if (!oggetto.trim()) return;
            await updateDoc(doc(db, 'documenti_statutari', voceInModifica.sourceId), {
              protocollo: prot,
              acronimoProtocollo: parseProtocollo(prot).acronimo || acronimoForm,
              dataDocumento: data,
              titolo: oggetto.trim(),
            });
            break;
          case 'rapporti_istituzionali': {
            if (!oggetto.trim()) return;
            const acrParsed = parseProtocollo(prot).acronimo || acronimoForm;
            await updateDoc(doc(db, 'rapporti_istituzionali', voceInModifica.sourceId), {
              protocollo: prot,
              organoEmittente: acrParsed === 'TE' ? 'TE' : 'PR',
              dataInizio: data,
              oggetto: oggetto.trim(),
            });
            break;
          }
          case 'tirocini': {
            const acrParsed = parseProtocollo(prot).acronimo || acronimoForm;
            await updateDoc(doc(db, 'tirocini', voceInModifica.sourceId), {
              protocollo: prot,
              organoEmittente: acrParsed === 'TE' ? 'TE' : 'PR',
            });
            break;
          }
        }
        notifica('Protocollo aggiornato.', 'success');
      }

      setVoceInModifica(null);
      setModaleAperto(false);
    } catch (err: any) {
      notifica(`Errore salvataggio protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const eliminaVoce = async (v: VoceAlboProtocollo) => {
    if (v.sourceCollection === 'albo_protocollo') {
      const ok = await conferma({
        titolo: 'Elimina protocollo',
        messaggio: `Eliminare la registrazione di protocollo ${v.protocollo}?`,
        testoConferma: 'Elimina',
      });
      if (!ok) return;
      try {
        await deleteDoc(doc(db, 'albo_protocollo', v.sourceId));
        if (voceInModifica?.id === v.id) {
          setVoceInModifica(null);
          setModaleAperto(false);
        }
        notifica('Registrazione protocollo eliminata.', 'success');
      } catch (err: any) {
        notifica(`Errore eliminazione protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
      }
      return;
    }

    if (v.sourceCollection === 'cariche') {
      const ok = await conferma({
        titolo: "Rimuovi protocollo dall'Albo",
        messaggio: `Rimuovere il protocollo ${v.protocollo} dall'Albo? (La carica associativa verrà mantenuta senza numero di protocollo)`,
        testoConferma: 'Rimuovi protocollo',
      });
      if (!ok) return;
      try {
        await updateDoc(doc(db, 'cariche', v.sourceId), { protocolloNomina: null });
        if (voceInModifica?.id === v.id) {
          setVoceInModifica(null);
          setModaleAperto(false);
        }
        notifica('Protocollo rimosso dalla carica.', 'success');
      } catch (err: any) {
        notifica(`Errore rimozione protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
      }
      return;
    }

    if (v.sourceCollection === 'documenti_statutari') {
      const ok = await conferma({
        titolo: "Rimuovi protocollo dall'Albo",
        messaggio: `Rimuovere il protocollo ${v.protocollo} dal documento in Costituzione & Statuto? (Il documento e i file archiviati resteranno salvati senza numero di protocollo)`,
        testoConferma: 'Rimuovi protocollo',
      });
      if (!ok) return;
      try {
        await updateDoc(doc(db, 'documenti_statutari', v.sourceId), {
          protocollo: null,
          acronimoProtocollo: null,
        });
        if (voceInModifica?.id === v.id) {
          setVoceInModifica(null);
          setModaleAperto(false);
        }
        notifica('Protocollo rimosso dal documento statutario.', 'success');
      } catch (err: any) {
        notifica(`Errore rimozione protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
      }
      return;
    }

    if (v.sourceCollection === 'rapporti_istituzionali') {
      const ok = await conferma({
        titolo: "Rimuovi protocollo dall'Albo",
        messaggio: `Rimuovere il protocollo ${v.protocollo} dal rapporto / contratto? (La scheda banca/polizza/PA/fornitore resterà salvata senza numero di protocollo)`,
        testoConferma: 'Rimuovi protocollo',
      });
      if (!ok) return;
      try {
        await updateDoc(doc(db, 'rapporti_istituzionali', v.sourceId), {
          protocollo: null,
        });
        if (voceInModifica?.id === v.id) {
          setVoceInModifica(null);
          setModaleAperto(false);
        }
        notifica('Protocollo rimosso dal rapporto istituzionale.', 'success');
      } catch (err: any) {
        notifica(`Errore rimozione protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
      }
      return;
    }

    if (v.sourceCollection === 'tirocini') {
      const ok = await conferma({
        titolo: "Rimuovi protocollo dall'Albo",
        messaggio: `Rimuovere il protocollo ${v.protocollo} dal tirocinio? (Il fascicolo tirocinio e la convenzione resteranno salvati senza numero di protocollo)`,
        testoConferma: 'Rimuovi protocollo',
      });
      if (!ok) return;
      try {
        await updateDoc(doc(db, 'tirocini', v.sourceId), {
          protocollo: null,
        });
        if (voceInModifica?.id === v.id) {
          setVoceInModifica(null);
          setModaleAperto(false);
        }
        notifica('Protocollo rimosso dal tirocinio.', 'success');
      } catch (err: any) {
        notifica(`Errore rimozione protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
      }
      return;
    }

    if (v.sourceCollection === 'verb_consigli' && v.deliberaId) {
      const ok = await conferma({
        titolo: "Rimuovi protocollo delibera dall'Albo",
        messaggio: `Rimuovere il protocollo ${v.protocollo} dalla delibera? (La delibera resterà nel verbale senza numero di protocollo)`,
        testoConferma: 'Rimuovi protocollo',
      });
      if (!ok) return;
      try {
        const verb = verbConsigli.find((vc) => vc.id === v.sourceId);
        if (verb) {
          const delibereAgg = (verb.delibere || []).map((d) =>
            d.id === v.deliberaId ? { ...d, protocollo: null } : d
          );
          await updateDoc(doc(db, 'verb_consigli', verb.id), { delibere: delibereAgg });
        }
        if (voceInModifica?.id === v.id) {
          setVoceInModifica(null);
          setModaleAperto(false);
        }
        notifica('Protocollo rimosso dalla delibera.', 'success');
      } catch (err: any) {
        notifica(`Errore rimozione protocollo: ${err?.message || 'operazione non riuscita'}`, 'error');
      }
      return;
    }

    const movCollegati =
      v.sourceCollection === 'fatture'
        ? movimenti.filter((m) => m.fatturaId === v.sourceId)
        : v.sourceCollection === 'rimborsi_spese'
          ? movimenti.filter((m) => m.richiestaRimborsoId === v.sourceId)
          : v.sourceCollection === 'atti_presidente'
            ? movimenti.filter((m) => m.attoPresidenteId === v.sourceId)
            : [];
    const avvisoCollegati =
      movCollegati.length > 0
        ? ` Attenzione: esistono ${movCollegati.length} movimenti collegati in Prima Nota che resteranno registrati per preservare i saldi Cassa/Banca.`
        : '';

    const ok = await conferma({
      titolo: 'Elimina atto sorgente',
      messaggio: `Eliminare definitivamente l'atto sorgente ${v.protocollo} (${v.area}) anche dal relativo modulo?${avvisoCollegati}`,
      testoConferma: 'Elimina definitivamente',
    });
    if (!ok) return;
    try {
      // Pulizia sicura allegati orfani su primanota / rimborsi non liquidati
      if (v.sourceCollection === 'primanota') {
        const mov = movimenti.find((m) => m.id === v.sourceId);
        if (mov?.allegati?.length) {
          await Promise.allSettled(
            mov.allegati.map((a) => eliminaGiustificativoFirestore(a.allegatoDocId))
          );
        }
      } else if (v.sourceCollection === 'rimborsi_spese') {
        const rim = rimborsi.find((r) => r.id === v.sourceId);
        if (rim?.allegati?.length && !rim.movimentoPrimaNotaId && movCollegati.length === 0) {
          await Promise.allSettled(
            rim.allegati.map((a) => eliminaGiustificativoFirestore(a.allegatoDocId))
          );
        }
      }
      await deleteDoc(doc(db, v.sourceCollection, v.sourceId));
      if (voceInModifica?.id === v.id) {
        setVoceInModifica(null);
        setModaleAperto(false);
      }
      notifica('Atto sorgente eliminato dal database.', 'success');
    } catch (err: any) {
      notifica(`Errore eliminazione atto: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const stampaRegistroAlbo = () => {
    const righe = vociFiltrate
      .map(
        (v) => `
        <tr>
          <td class="pdf-nowrap"><strong>${escapeHtml(v.protocollo)}</strong></td>
          <td class="pdf-nowrap">${escapeHtml(v.data)}</td>
          <td>${escapeHtml(v.area)}</td>
          <td>${escapeHtml(v.tipologia)}${v.direzione ? ` (${escapeHtml(ETICHETTA_DIREZIONE[v.direzione])})` : ''}</td>
          <td>${escapeHtml(v.oggetto)}</td>
          <td>${escapeHtml(v.soggettoRiferimento || '-')}</td>
        </tr>
      `
      )
      .join('');

    const corpoHtml = `
      <table>
        <thead>
          <tr>
            <th style="width:12%;">Protocollo</th>
            <th style="width:9%;">Data</th>
            <th style="width:13%;">Area</th>
            <th style="width:16%;">Tipologia Atto</th>
            <th style="width:32%;">Oggetto</th>
            <th style="width:18%;">Riferimento</th>
          </tr>
        </thead>
        <tbody>${righe || '<tr><td colspan="6" class="pdf-empty">Nessun atto protocollato.</td></tr>'}</tbody>
      </table>
      <div class="pdf-footer-meta">
        <span>Totale atti elencati: <strong>${vociFiltrate.length}</strong></span>
        <span>${escapeHtml(BRAND.nomeApp)} · <strong>${escapeHtml(BRAND.nomeEnte)}</strong></span>
      </div>
    `;

    stampaDocumentoHtml('Albo e Registro Protocollo Atti', corpoHtml, {
      orientamento: 'landscape',
      mostraIntestazioneStandard: true,
      sottotitolo: `Voci elencate: <strong>${vociFiltrate.length}</strong> · Anno: <strong>${escapeHtml(filtroAnno)}</strong> · Organo: <strong>${escapeHtml(filtroAcronimo)}</strong> · Area: <strong>${escapeHtml(filtroArea)}</strong>`,
    });
  };

  const isModificaAutonoma = !voceInModifica || voceInModifica.sourceCollection === 'albo_protocollo';
  const mostraCampoOggetto =
    voceInModifica?.sourceCollection !== 'cariche' &&
    voceInModifica?.sourceCollection !== 'fatture' &&
    voceInModifica?.sourceCollection !== 'tirocini';

  return (
    <div className="space-y-5">
      <GuidaModulo
        titolo="Albo & Registro Unificato di Protocollo"
        sintesi="Raccoglie e numera univocamente (P.XXXX_AA_NNNN) tutti gli atti sociali, contabili e amministrativi dell'ente."
        punti={[
          {
            titolo: '1. Numerazione Unificata',
            dettaglio: 'Usa gli acronimi AS (Assemblea), CD (Consiglio), PR (Presidente) e TE (Tesoreria). Le voci degli altri moduli confluiscono qui automaticamente.',
          },
          {
            titolo: '2. Rilevazione Duplicati',
            dettaglio: 'Un avviso giallo segnala eventuali collisioni di numero protocollo tra atti diversi o documenti statutari collegati.',
          },
          {
            titolo: '3. Modifica Collegata & Stampa',
            dettaglio: 'Modificando una voce collegata aggiorni direttamente il record nel modulo di origine. Esporta il registro filtrato in A4 orizzontale.',
          },
        ]}
        avvisoNormativo="L'eliminazione di una voce autonoma cancella solo la registrazione di protocollo; per le voci collegate ad atti sorgente il sistema avvisa prima di procedere o rimuove soltanto il numero di protocollo (cariche, statuto, rapporti, tirocini, delibere)."
      />

      <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <HeaderCardInfo
          infoTitolo="Filtri & Stampa Registro Albo"
          infoTesto="Cerca per numero protocollo, anno, organo (AS/CD/PR/TE), area o oggetto. Il pulsante 'Stampa Registro Albo' stampa esattamente l'elenco filtrato."
        >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm uppercase text-slate-800 flex items-center gap-2">
              <BookMarked className="w-4 h-4" style={{ color: BRAND.colorePrimarioHex }} />
              Albo e Protocollo Atti
            </h3>
            <p className="text-xs text-slate-500">
              Registro unificato atti sociali e contabili rilevanti RUNTS · Formato P.XXXX_AA_NNNN ({vociFiltrate.length}/{voci.length} atti).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={stampaRegistroAlbo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold"
            >
              <Printer className="w-4 h-4" /> Stampa Registro Albo
            </button>
            <button
              type="button"
              onClick={apriNuovoProtocollo}
              style={{ backgroundColor: BRAND.colorePrimarioHex }}
              className="inline-flex items-center gap-1.5 px-4 py-2 hover:opacity-95 text-white rounded-lg text-xs font-semibold"
            >
              <Plus className="w-4 h-4" /> Nuova Registrazione Protocollo
            </button>
          </div>
        </div>
        </HeaderCardInfo>

        {protocolliDuplicati.size > 0 && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Rilevati protocolli duplicati: <strong>{Array.from(protocolliDuplicati).join(', ')}</strong>. Verifica i relativi atti per mantenere univoca la numerazione.
            </span>
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cerca P.2026_PR_0001, anno, AS/CD/PR/TE, progressivo, oggetto..."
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
              title="Filtra per anno protocollo"
            >
              <option value="tutti">Tutti gli anni</option>
              {anniDisponibili.map((a) => (
                <option key={a} value={a}>
                  Anno {a}
                </option>
              ))}
            </select>

            <select
              value={filtroAcronimo}
              onChange={(e) => setFiltroAcronimo(e.target.value as 'tutti' | AcronimoProtocollo)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              title="Filtra per acronimo organo"
            >
              <option value="tutti">Tutti gli organi (AS/CD/PR/TE)</option>
              {ACRONIMI_PROTOCOLLO.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>

            <select
              value={filtroArea}
              onChange={(e) => setFiltroArea(e.target.value as any)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              title="Filtra per area"
            >
              <option value="tutte">Tutte le aree</option>
              <option value="Protocollo Generale">Protocollo Generale</option>
              <option value="Assemblea">Assemblea Soci</option>
              <option value="Consiglio Direttivo">Consiglio Direttivo</option>
              <option value="Presidenza">Presidenza</option>
              <option value="Tesoreria">Tesoreria</option>
              <option value="Rimborsi Spese">Rimborsi Spese</option>
              <option value="Prima Nota">Prima Nota</option>
              <option value="Riserve & Accantonamenti">Riserve &amp; Accantonamenti</option>
              <option value="Cariche">Cariche</option>
              <option value="Costituzione & Statuto">Costituzione &amp; Statuto</option>
              <option value="Rapporti & Contratti">Rapporti &amp; Contratti</option>
              <option value="Tirocini">Tirocini</option>
            </select>
          </div>
        </div>

        {protocolloEvidenziato && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950">
            <span>
              Focus attivo sul protocollo collegato: <strong className="font-mono">{protocolloEvidenziato}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setProtocolloEvidenziato(null);
                setRicerca('');
              }}
              className="px-2.5 py-1 bg-white border border-blue-300 hover:bg-blue-100 rounded font-semibold text-blue-900 whitespace-nowrap"
            >
              Mostra tutti i protocolli
            </button>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                <th className="py-2.5 px-4 font-bold">Protocollo</th>
                <th className="py-2.5 px-4 font-bold">Data</th>
                <th className="py-2.5 px-4 font-bold">Area / Organo</th>
                <th className="py-2.5 px-4 font-bold">Atto & Oggetto</th>
                <th className="py-2.5 px-4 font-bold text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {vociFiltrate.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Nessun atto presente nell'Albo / Protocollo per i filtri selezionati.
                  </td>
                </tr>
              ) : (
                vociFiltrate.map((v) => {
                  const isDup = protocolliDuplicati.has(v.protocollo.trim().toUpperCase());
                  const isFocus =
                    Boolean(protocolloEvidenziato) &&
                    v.protocollo.trim().toUpperCase() === protocolloEvidenziato;
                  const acr = v.acronimo || parseProtocollo(v.protocollo).acronimo;
                  return (
                    <tr
                      key={v.id}
                      className={isFocus ? 'bg-blue-50/80 hover:bg-blue-50' : 'hover:bg-slate-50'}
                    >
                      <td className="py-3 px-4 font-mono text-xs font-bold whitespace-nowrap">
                        <span
                          className={
                            isDup
                              ? 'text-amber-800 bg-amber-100 px-2 py-0.5 rounded'
                              : isFocus
                                ? 'text-[#012169] underline decoration-2 underline-offset-4'
                                : 'text-slate-900'
                          }
                        >
                          {v.protocollo}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{v.data}</td>
                      <td className="py-3 px-4 text-xs font-semibold text-slate-700 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {acr && (
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${CLASSE_ACRONIMO[acr]}`}>
                              {acr}
                            </span>
                          )}
                          <span>{v.area}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 text-xs uppercase">{v.tipologia}</span>
                          {v.direzione && (
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                                CLASSE_DIREZIONE[v.direzione]
                              }`}
                            >
                              {ETICHETTA_DIREZIONE[v.direzione]}
                            </span>
                          )}
                        </div>
                        <div className="text-sm text-slate-800 mt-0.5">{v.oggetto}</div>
                        {v.soggettoRiferimento && (
                          <div className="text-xs text-slate-500 mt-0.5">{v.soggettoRiferimento}</div>
                        )}
                        {v.note && (
                          <div className="text-xs text-slate-400 mt-0.5">Note: {v.note}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => apriModificaVoce(v)}
                          className="p-1.5 text-blue-700 hover:bg-blue-50 rounded mr-1"
                          title="Modifica protocollo / atto"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => eliminaVoce(v)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                          title={
                            v.sourceCollection === 'cariche'
                              ? 'Rimuovi protocollo dalla carica'
                              : v.sourceCollection === 'documenti_statutari'
                                ? 'Rimuovi protocollo dal documento statutario'
                                : v.sourceCollection === 'rapporti_istituzionali'
                                  ? 'Rimuovi protocollo dal rapporto / contratto'
                                  : v.sourceCollection === 'tirocini'
                                    ? 'Rimuovi protocollo dal tirocinio'
                                    : v.deliberaId
                                      ? 'Rimuovi protocollo dalla delibera'
                                      : 'Elimina registrazione'
                          }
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

      {/* MODALE NUOVA REGISTRAZIONE / MODIFICA PROTOCOLLO */}
      {modaleAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {voceInModifica
                  ? `Modifica Protocollo ${voceInModifica.protocollo}`
                  : 'Nuova Registrazione Protocollo'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setVoceInModifica(null);
                  setModaleAperto(false);
                }}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {voceInModifica && voceInModifica.sourceCollection !== 'albo_protocollo' && (
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950">
                <strong>Atto collegato ({voceInModifica.area}):</strong> {voceInModifica.tipologia}. Le modifiche salvate aggiorneranno direttamente il record originale nel relativo modulo.
              </div>
            )}

            <HeaderCardInfo
              infoTitolo="Protocollo autonomo vs collegato"
              infoTesto="Le nuove registrazioni vengono salvate in albo_protocollo con prefisso organo scelto (AS, CD, PR, TE, ecc.). Se modifichi una voce derivata da un altro modulo (verbale, atto, fattura, rimborso, tirocinio, rapporto), la variazione aggiorna atomicamente il record sorgente e propaga il nuovo numero ai movimenti collegati in Prima Nota."
            >
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                Guida numerazione e propagazione protocollo
              </div>
            </HeaderCardInfo>

            <form onSubmit={salvaVoce} className="space-y-4 text-sm">
              {/* 01. Organo, numero & data */}
              <div className="space-y-3 pt-1">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  01. Organo, numero &amp; data *
                </div>
                {isModificaAutonoma && (
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Organo / Acronimo Protocollo *</label>
                    <select
                      value={acronimoForm}
                      onChange={(e) => handleCambioAcronimoNuovo(e.target.value as AcronimoProtocollo)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-xs"
                    >
                      {ACRONIMI_PROTOCOLLO.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Numero Protocollo *</label>
                    <input
                      type="text"
                      required
                      value={protocollo}
                      onChange={(e) => setProtocollo(e.target.value)}
                      placeholder="P.2026_PR_0001"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Data *</label>
                    <input
                      type="date"
                      required
                      value={data}
                      onChange={(e) => handleCambioDataNuovo(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* 02. Flusso & tipologia documento */}
              {isModificaAutonoma && (
                <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    02. Flusso &amp; tipologia documento *
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Flusso / Direzione</label>
                      <select
                        value={direzione}
                        onChange={(e) => setDirezione(e.target.value as DirezioneProtocollo)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="entrata">In Entrata (ricevuto)</option>
                        <option value="uscita">In Uscita (inviato)</option>
                        <option value="interno">Atto Interno</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Tipologia Documento *</label>
                      <input
                        type="text"
                        required
                        value={tipologia}
                        onChange={(e) => setTipologia(e.target.value)}
                        placeholder="es. PEC, Istanza, Convenzione..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* 03. Oggetto, soggetto & note */}
              {(mostraCampoOggetto || isModificaAutonoma || voceInModifica?.sourceCollection === 'atti_presidente') && (
                <div className="border-t border-slate-200 pt-3.5 space-y-3">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    {isModificaAutonoma ? '03. Oggetto, soggetto & note' : '02. Dettagli documento'}
                  </div>
                  {mostraCampoOggetto && (
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        {voceInModifica?.sourceCollection === 'atti_presidente'
                          ? 'Titolo / Oggetto Atto *'
                          : voceInModifica?.sourceCollection === 'primanota'
                            ? 'Descrizione Movimento *'
                            : voceInModifica?.sourceCollection === 'rimborsi_spese'
                              ? 'Attività / Evento Riferimento *'
                              : voceInModifica && voceInModifica.sourceCollection !== 'albo_protocollo'
                                ? 'Ordine del Giorno / Oggetto *'
                                : 'Oggetto *'}
                      </label>
                      <textarea
                        rows={3}
                        required
                        value={oggetto}
                        onChange={(e) => setOggetto(e.target.value)}
                        placeholder="Descrizione sintetica dell'atto o della comunicazione..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  )}

                  {(isModificaAutonoma || voceInModifica?.sourceCollection === 'atti_presidente') && (
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        {voceInModifica?.sourceCollection === 'atti_presidente'
                          ? 'Controparte / Soggetto *'
                          : 'Mittente / Destinatario / Riferimento'}
                      </label>
                      <input
                        type="text"
                        required={voceInModifica?.sourceCollection === 'atti_presidente'}
                        value={soggettoRiferimento}
                        onChange={(e) => setSoggettoRiferimento(e.target.value)}
                        placeholder="es. Comune / Regione / CSV / Socio"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  )}

                  {isModificaAutonoma && (
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Note</label>
                      <input
                        type="text"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Riferimento PEC, raccomandata o allegati cartacei..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setVoceInModifica(null);
                    setModaleAperto(false);
                  }}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: BRAND.colorePrimarioHex }}
                  className="px-5 py-2 text-white rounded-lg font-semibold"
                >
                  {voceInModifica ? 'Salva Modifiche' : 'Registra Protocollo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}