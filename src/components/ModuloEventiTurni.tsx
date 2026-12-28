import React, { useState, useMemo } from 'react';
import {
  collection, addDoc, updateDoc, deleteDoc, doc, writeBatch
} from 'firebase/firestore';
import { db } from '../firebase';
import { type Socio, type EventoAssocia, type MovimentoPrimaNota, type RichiestaRimborsoSpese, type TurnoEvento } from '../types';
import {
  Calendar, Clock, MapPin, Users, AlertTriangle, CheckCircle2,
  Plus, Trash2, UserCheck, X, Edit2
} from 'lucide-react';
import { BarraDistribuzione, PALETTE_RIPOSANTE } from './ui/GraficiAssociativi';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';
import { BottoneStampa } from './ui/BottoneStampa';
import { useDialog } from './DialogProvider';
import { calcolaEtichettaAnnoMese, escapeHtml, stampaDocumentoHtml } from '../utils/stampa';
import { oggiLocaleIso } from '../utils/date';

interface Props {
  eventi: EventoAssocia[];
  turni: TurnoEvento[];
  soci: Socio[];
  movimenti?: MovimentoPrimaNota[];
  rimborsi?: RichiestaRimborsoSpese[];
}

const calcolaOreDaFascia = (inizio: string, fine: string): number => {
  const [h1, m1] = inizio.split(':').map(Number);
  const [h2, m2] = fine.split(':').map(Number);
  if ([h1, m1, h2, m2].some((n) => Number.isNaN(n))) return 0;
  const diffMin = (h2 * 60 + m2) - (h1 * 60 + m1);
  return diffMin > 0 ? Number((diffMin / 60).toFixed(2)) : 0;
};

export default function ModuloEventiTurni({
  eventi,
  turni,
  soci,
  movimenti = [],
  rimborsi = [],
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = oggiLocaleIso();

  const [eventoSelezionatoId, setEventoSelezionatoId] = useState<string>('');
  const [filtroStatoEvento, setFiltroStatoEvento] = useState<'tutti' | EventoAssocia['stato']>('tutti');
  const [modaleEventoAperto, setModaleEventoAperto] = useState(false);
  const [modaleTurnoAperto, setModaleTurnoAperto] = useState(false);
  const [eventoInModifica, setEventoInModifica] = useState<EventoAssocia | null>(null);
  const [turnoInModifica, setTurnoInModifica] = useState<TurnoEvento | null>(null);

  // Form evento (nuovo / modifica)
  const [titolo, setTitolo] = useState('');
  const [dataEvento, setDataEvento] = useState(oggi);
  const [oraInizioEv, setOraInizioEv] = useState('09:30');
  const [oraFineEv, setOraFineEv] = useState('12:30');
  const [luogo, setLuogo] = useState('');
  const [postiDisponibili, setPostiDisponibili] = useState(30);
  const [statoEvento, setStatoEvento] = useState<EventoAssocia['stato']>('programmato');
  const [noteEvento, setNoteEvento] = useState('');

  // Form turno sull'evento selezionato (nuovo / modifica)
  const [ruoloTurno, setRuoloTurno] = useState('Accoglienza e Presidio');
  const [oraInizioTurno, setOraInizioTurno] = useState('09:30');
  const [oraFineTurno, setOraFineTurno] = useState('12:30');
  const [volontariRichiesti, setVolontariRichiesti] = useState(2);
  const [assegnatiSelezionati, setAssegnatiSelezionati] = useState<string[]>([]);
  const [noteTurno, setNoteTurno] = useState('');

  const eventiOrdinati = useMemo(() => {
    return [...eventi]
      .filter((ev) => filtroStatoEvento === 'tutti' || ev.stato === filtroStatoEvento)
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [eventi, filtroStatoEvento]);

  const eventoAttivo = useMemo(() => {
    if (eventoSelezionatoId) {
      const trovato = eventi.find((e) => e.id === eventoSelezionatoId);
      if (trovato) return trovato;
    }
    return eventiOrdinati[0] || null;
  }, [eventoSelezionatoId, eventi, eventiOrdinati]);

  const turniEventoAttivo = useMemo(() => {
    if (!eventoAttivo) return [];
    return turni.filter((t) => t.eventoId === eventoAttivo.id);
  }, [turni, eventoAttivo]);

  const turniScopertiTotali = useMemo(() => {
    return turni.filter((t) => (t.assegnatiIds?.length || 0) < t.volontariRichiesti).length;
  }, [turni]);

  const apriNuovoEvento = () => {
    setEventoInModifica(null);
    setTitolo('');
    setDataEvento(oggi);
    setOraInizioEv('09:30');
    setOraFineEv('12:30');
    setLuogo('');
    setPostiDisponibili(30);
    setStatoEvento('programmato');
    setNoteEvento('');
    setModaleEventoAperto(true);
  };

  const apriModificaEvento = (ev: EventoAssocia) => {
    setEventoInModifica(ev);
    setTitolo(ev.titolo);
    setDataEvento(ev.data);
    setOraInizioEv(ev.oraInizio);
    setOraFineEv(ev.oraFine);
    setLuogo(ev.luogo);
    setPostiDisponibili(ev.postiDisponibili);
    setStatoEvento(ev.stato);
    setNoteEvento(ev.note || '');
    setModaleEventoAperto(true);
  };

  const salvaEvento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titolo.trim()) return;

    const payload = {
      titolo: titolo.trim(),
      data: dataEvento,
      oraInizio: oraInizioEv,
      oraFine: oraFineEv,
      luogo: luogo.trim() || 'Sede Sociale',
      postiDisponibili: Number(postiDisponibili) || 0,
      stato: statoEvento,
      note: noteEvento.trim()
    };

    try {
      if (eventoInModifica) {
        await updateDoc(doc(db, 'eventi', eventoInModifica.id), payload);
        notifica('Evento aggiornato.', 'success');
      } else {
        const docRef = await addDoc(collection(db, 'eventi'), payload);
        setEventoSelezionatoId(docRef.id);
        notifica('Evento creato.', 'success');
      }

      setEventoInModifica(null);
      setTitolo('');
      setLuogo('');
      setNoteEvento('');
      setModaleEventoAperto(false);
    } catch (err: any) {
      notifica(`Errore salvataggio evento: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const aggiornaStatoEvento = async (eventoId: string, nuovoStato: EventoAssocia['stato']) => {
    try {
      await updateDoc(doc(db, 'eventi', eventoId), { stato: nuovoStato });
    } catch (err: any) {
      notifica(`Errore aggiornamento stato: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const eliminaEvento = async (ev: EventoAssocia) => {
    const turniCollegati = turni.filter((t) => t.eventoId === ev.id);
    const movCollegati = movimenti.filter((m) => m.eventoId === ev.id);
    const rimCollegati = rimborsi.filter((r) => r.eventoId === ev.id);
    const extraScollega: string[] = [];
    if (movCollegati.length > 0) extraScollega.push(`${movCollegati.length} movimenti Prima Nota`);
    if (rimCollegati.length > 0) extraScollega.push(`${rimCollegati.length} richieste rimborso`);
    const notaExtra =
      extraScollega.length > 0
        ? ` Verrà rimosso automaticamente il collegamento da ${extraScollega.join(' e ')} lasciando intatti i record.`
        : '';

    const ok = await conferma({
      titolo: 'Elimina evento',
      messaggio:
        turniCollegati.length > 0
          ? `Eliminare l'evento "${ev.titolo}" e i ${turniCollegati.length} turni collegati?${notaExtra}`
          : `Eliminare l'evento "${ev.titolo}"?${notaExtra}`,
      testoConferma: 'Elimina',
    });
    if (!ok) return;

    try {
      const batch = writeBatch(db);
      turniCollegati.forEach((t) => batch.delete(doc(db, 'turni', t.id)));
      movCollegati.forEach((m) => batch.update(doc(db, 'primanota', m.id), { eventoId: null }));
      rimCollegati.forEach((r) => batch.update(doc(db, 'rimborsi_spese', r.id), { eventoId: null }));
      batch.delete(doc(db, 'eventi', ev.id));
      await batch.commit();
      if (eventoAttivo?.id === ev.id) setEventoSelezionatoId('');
      if (eventoInModifica?.id === ev.id) {
        setEventoInModifica(null);
        setModaleEventoAperto(false);
      }
      if (turnoInModifica && turniCollegati.some((t) => t.id === turnoInModifica.id)) {
        setTurnoInModifica(null);
        setModaleTurnoAperto(false);
      }
      notifica('Evento eliminato dal database.', 'success');
    } catch (err: any) {
      notifica(`Errore eliminazione evento: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const apriNuovoTurno = () => {
    if (!eventoAttivo) return;
    setTurnoInModifica(null);
    setRuoloTurno('Accoglienza e Presidio');
    setOraInizioTurno(eventoAttivo.oraInizio || '09:00');
    setOraFineTurno(eventoAttivo.oraFine || '12:00');
    setVolontariRichiesti(2);
    setAssegnatiSelezionati([]);
    setNoteTurno('');
    setModaleTurnoAperto(true);
  };

  const apriModificaTurno = (turno: TurnoEvento) => {
    setTurnoInModifica(turno);
    setRuoloTurno(turno.ruolo);
    setOraInizioTurno(turno.oraInizio);
    setOraFineTurno(turno.oraFine);
    setVolontariRichiesti(turno.volontariRichiesti);
    setAssegnatiSelezionati(turno.assegnatiIds || []);
    setNoteTurno(turno.note || '');
    setModaleTurnoAperto(true);
  };

  const toggleAssegnatoForm = (socioId: string) => {
    setAssegnatiSelezionati((prev) =>
      prev.includes(socioId) ? prev.filter((id) => id !== socioId) : [...prev, socioId]
    );
  };

  const salvaTurno = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventoAttivo) return;

    try {
      if (turnoInModifica) {
        const presentiAggiornati = (turnoInModifica.presentiIds || []).filter((id) =>
          assegnatiSelezionati.includes(id)
        );
        await updateDoc(doc(db, 'turni', turnoInModifica.id), {
          ruolo: ruoloTurno.trim(),
          oraInizio: oraInizioTurno,
          oraFine: oraFineTurno,
          volontariRichiesti: Math.max(1, Number(volontariRichiesti) || 1),
          assegnatiIds: assegnatiSelezionati,
          presentiIds: presentiAggiornati,
          note: noteTurno.trim()
        });
        notifica('Turno aggiornato.', 'success');
      } else {
        await addDoc(collection(db, 'turni'), {
          eventoId: eventoAttivo.id,
          ruolo: ruoloTurno.trim(),
          oraInizio: oraInizioTurno,
          oraFine: oraFineTurno,
          volontariRichiesti: Math.max(1, Number(volontariRichiesti) || 1),
          assegnatiIds: assegnatiSelezionati,
          presentiIds: [], // Check-in manuale effettivo (no presenze presunte)
          note: noteTurno.trim()
        });
        notifica('Turno aggiunto.', 'success');
      }

      setTurnoInModifica(null);
      setModaleTurnoAperto(false);
    } catch (err: any) {
      notifica(`Errore salvataggio turno: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const togglePresenzaTurno = async (turno: TurnoEvento, socioId: string) => {
    const attuali = turno.presentiIds || [];
    const aggiornati = attuali.includes(socioId)
      ? attuali.filter((id) => id !== socioId)
      : [...attuali, socioId];

    try {
      await updateDoc(doc(db, 'turni', turno.id), { presentiIds: aggiornati });
    } catch (err: any) {
      notifica(`Errore aggiornamento presenze: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const aggiungiPresenteRapido = async (turno: TurnoEvento, socioId: string) => {
    if (!socioId) return;
    const assegnati = turno.assegnatiIds || [];
    const presenti = turno.presentiIds || [];
    try {
      await updateDoc(doc(db, 'turni', turno.id), {
        assegnatiIds: assegnati.includes(socioId) ? assegnati : [...assegnati, socioId],
        presentiIds: presenti.includes(socioId) ? presenti : [...presenti, socioId]
      });
    } catch (err: any) {
      notifica(`Errore aggiunta presente: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const eliminaTurno = async (turno: TurnoEvento) => {
    const ok = await conferma({
      titolo: 'Elimina turno',
      messaggio: `Eliminare il turno "${turno.ruolo}"?`,
      testoConferma: 'Elimina',
    });
    if (!ok) return;

    try {
      await deleteDoc(doc(db, 'turni', turno.id));
      if (turnoInModifica?.id === turno.id) {
        setTurnoInModifica(null);
        setModaleTurnoAperto(false);
      }
      notifica('Turno eliminato dal database.', 'success');
    } catch (err: any) {
      notifica(`Errore eliminazione turno: ${err?.message || 'operazione non riuscita'}`, 'error');
    }
  };

  const getSocioLabel = (id: string) => {
    const s = soci.find((item) => item.id === id);
    return s ? `${s.cognome} ${s.nome} (#${s.numeroTessera})` : `ID ${id.slice(0, 6)}`;
  };

  const stampaFoglioPresenzeA4 = () => {
    if (!eventoAttivo) return;

    const sezioniTurni = turniEventoAttivo
      .map((t) => {
        const ore = calcolaOreDaFascia(t.oraInizio, t.oraFine);
        const partecipantiIds = Array.from(new Set([...(t.assegnatiIds || []), ...(t.presentiIds || [])]));
        const righePersone =
          partecipantiIds.length > 0
            ? partecipantiIds
                .map((pid) => {
                  const s = soci.find((item) => item.id === pid);
                  const presente = (t.presentiIds || []).includes(pid);
                  return `
                  <tr>
                    <td class="pdf-nowrap">${s ? `#${escapeHtml(s.numeroTessera)}` : '-'}</td>
                    <td><strong>${escapeHtml(s ? `${s.cognome} ${s.nome}` : pid)}</strong></td>
                    <td class="pdf-nowrap">${escapeHtml(s?.codiceFiscale || '-')}</td>
                    <td class="pdf-nowrap">${presente ? 'PRESENTE' : 'ASSENTE'}</td>
                    <td class="pdf-text-center pdf-nowrap">${presente ? `${ore} h` : '0 h'}</td>
                    <td style="height:24px;">&nbsp;</td>
                  </tr>
                `;
                })
                .join('')
            : `<tr><td colspan="6" class="pdf-empty">Nessun partecipante registrato per questo turno.</td></tr>`;

        return `
          <div class="turno-box" style="margin-bottom:14px;">
            <div class="turno-title" style="background:#eef2f7;padding:5px 8px;border:1px solid #94a3b8;border-bottom:none;font-size:10px;color:#012169;">
              Turno: <strong>${escapeHtml(t.ruolo)}</strong> (${escapeHtml(t.oraInizio)}–${escapeHtml(t.oraFine)} · Durata: <strong>${ore} h</strong>)
              — Copertura: <strong>${(t.assegnatiIds || []).length}/${t.volontariRichiesti}</strong>
            </div>
            <table style="margin-top:0;">
              <thead>
                <tr>
                  <th style="width:9%;">Tessera</th>
                  <th style="width:26%;">Cognome e Nome</th>
                  <th style="width:19%;">Codice Fiscale</th>
                  <th style="width:11%;">Stato</th>
                  <th style="width:8%;" class="pdf-text-center">Ore</th>
                  <th style="width:27%;">Firma Autografa</th>
                </tr>
              </thead>
              <tbody>${righePersone}</tbody>
            </table>
          </div>
        `;
      })
      .join('');

    const corpoHtml = `
      ${sezioniTurni || '<p class="pdf-empty">Nessun turno configurato per questo evento.</p>'}
      <div class="pdf-sign-row">
        <div class="pdf-sign-col">Redatto il: <strong>${escapeHtml(oggi)}</strong></div>
        <div class="pdf-sign-col pdf-sign-right">Il Responsabile / Presidente<br/><br/>___________________________</div>
      </div>
    `;

    stampaDocumentoHtml('Foglio Presenze e Turni Attività', corpoHtml, {
      orientamento: 'landscape',
      mostraIntestazioneStandard: true,
      sottotitolo: `Evento: <strong>${escapeHtml(eventoAttivo.titolo)}</strong> · Data: <strong>${escapeHtml(eventoAttivo.data)}</strong> · Orario: <strong>${escapeHtml(eventoAttivo.oraInizio)}–${escapeHtml(eventoAttivo.oraFine)}</strong> · Luogo: ${escapeHtml(eventoAttivo.luogo)}`,
    });
  };

  const stampaElencoEventi = () => {
    const ordinati = [...eventiOrdinati].sort((a, b) => {
      const cmp = (a.data || '').localeCompare(b.data || '');
      if (cmp !== 0) return cmp;
      return (a.oraInizio || '').localeCompare(b.oraInizio || '');
    });
    const annoMese = calcolaEtichettaAnnoMese(ordinati.map((e) => e.data));
    const righeHtml =
      ordinati.length > 0
        ? ordinati
            .map((ev) => {
              const turniEv = turni.filter((t) => t.eventoId === ev.id);
              const scopertiEv = turniEv.filter(
                (t) => (t.assegnatiIds?.length || 0) < t.volontariRichiesti
              ).length;
              return `
              <tr>
                <td class="pdf-nowrap">${escapeHtml(ev.data)}</td>
                <td class="pdf-nowrap">${escapeHtml(ev.oraInizio)}–${escapeHtml(ev.oraFine)}</td>
                <td><strong>${escapeHtml(ev.titolo)}</strong></td>
                <td>${escapeHtml(ev.luogo || '-')}</td>
                <td class="pdf-text-center pdf-nowrap">${turniEv.length} (${scopertiEv} scop.)</td>
                <td class="pdf-nowrap">${escapeHtml(ev.stato.replace('_', ' '))}</td>
              </tr>`;
            })
            .join('')
        : '<tr><td colspan="6" class="pdf-empty">Nessun evento trovato per il filtro selezionato.</td></tr>';

    const corpoHtml = `
      <table>
        <thead>
          <tr>
            <th style="width:12%;">Data</th>
            <th style="width:14%;">Orario</th>
            <th style="width:29%;">Titolo Evento</th>
            <th style="width:21%;">Luogo</th>
            <th style="width:12%;" class="pdf-text-center">Turni</th>
            <th style="width:12%;">Stato</th>
          </tr>
        </thead>
        <tbody>${righeHtml}</tbody>
      </table>
      <div class="pdf-footer-meta">
        <div>Totale eventi: <strong>${ordinati.length}</strong></div>
        <div>Filtro stato: ${escapeHtml(filtroStatoEvento)}</div>
      </div>
    `;

    stampaDocumentoHtml('Elenco Eventi & Turni', corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      nomeFilePdf: `Eventi_${annoMese}_${filtroStatoEvento}.pdf`,
      sottotitolo: `Periodo: <strong>${escapeHtml(annoMese)}</strong> · Stato: <strong>${escapeHtml(
        filtroStatoEvento
      )}</strong> · Ordinato per data`,
    });
  };

  const turniCopertiTotali = Math.max(0, turni.length - turniScopertiTotali);

  return (
    <div className="space-y-5">
      <GuidaModulo
        titolo="Guida Rapida Eventi, Turni & Presenze"
        sintesi="Organizza manifestazioni e registra la presenza reale dei volontari assicurati"
        punti={[
          {
            titolo: '1. Evento & Ruoli',
            dettaglio:
              'Crea prima l’evento a sinistra, poi cliccalo per aggiungere a destra i turni orari richiesti (Accoglienza, Presidio, Laboratorio).',
          },
          {
            titolo: '2. Assegnazione & Check-in',
            dettaglio:
              'Spunta i presenti reali direttamente durante o dopo l’evento: le ore svolte restano tracciate a norma Registro Volontari.',
          },
          {
            titolo: '3. Stampa Foglio Firme A4',
            dettaglio:
              'Con un clic generi il registro cartaceo pronto per la firma dei volontari in sede o sul luogo dell’evento.',
          },
        ]}
      />

      {/* KPI RIEPILOGO EVENTI E TURNI */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs font-semibold text-[#526075]">Eventi Registrati</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">{eventi.length}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs font-semibold text-[#526075]">Turni Totali Configurati</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#1E3A6D] mt-1">{turni.length}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs font-semibold text-[#526075]">Turni Scoperti (Da Coprire)</div>
          <div className={`text-2xl font-bold font-mono tabular-nums mt-1 ${turniScopertiTotali > 0 ? 'text-[#A62639]' : 'text-[#1B7A54]'}`}>
            {turniScopertiTotali}
          </div>
        </div>
      </div>

      <BarraDistribuzione
        titolo="Copertura Turni Volontari"
        sottotitolo="Confronto immediato tra turni già coperti e turni che richiedono altri volontari"
        valoreTotaleLabel={`${turni.length} turni`}
        segmenti={[
          {
            id: 'coperti',
            label: 'Turni coperti',
            value: turniCopertiTotali,
            color: PALETTE_RIPOSANTE.verde,
          },
          {
            id: 'scoperti',
            label: 'Turni scoperti',
            value: turniScopertiTotali,
            color: PALETTE_RIPOSANTE.cremisi,
          },
        ]}
      />

      {/* BARRA CONTROLLI EVENTI */}
      <div className="bg-white p-4 rounded-xl border border-slate-200">
      <HeaderCardInfo
        infoTitolo="Gestione Eventi & Turni Volontari"
        infoTesto="Filtra gli eventi per stato o creane uno nuovo. Selezionando un evento nella colonna sinistra puoi gestire turni orari, assegnazioni volontari, check-in e foglio firme A4."
      >
      <div className="flex flex-col md:flex-row gap-3 justify-between items-start md:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filtroStatoEvento}
            onChange={(e) => setFiltroStatoEvento(e.target.value as any)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="tutti">Tutti gli eventi</option>
            <option value="programmato">Programmati</option>
            <option value="in_corso">In corso</option>
            <option value="concluso">Conclusi</option>
            <option value="annullato">Annullati</option>
          </select>
        </div>

        <button
          onClick={apriNuovoEvento}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white rounded-lg text-sm font-semibold"
        >
          <Plus className="w-4 h-4" /> Nuovo Evento
        </button>
      </div>
      </HeaderCardInfo>
      <div className="mt-3 pt-3 border-t border-slate-200 flex justify-end">
        <BottoneStampa
          onClick={stampaElencoEventi}
          title="Stampa elenco eventi ordinato per data (A4 verticale)"
        />
      </div>
      </div>

      {/* GRIGLIA A DUE COLONNE: ELENCO EVENTI + DETTAGLIO TURNI E PRESENZE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* COLONNA SINISTRA: EVENTI */}
        <div className="lg:col-span-5 space-y-3">
          {eventiOrdinati.length === 0 ? (
            <div className="bg-white p-6 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
              Nessun evento presente. Crea il primo evento con il pulsante in alto.
            </div>
          ) : (
            eventiOrdinati.map((ev) => {
              const isSelected = eventoAttivo?.id === ev.id;
              const turniEv = turni.filter((t) => t.eventoId === ev.id);
              const scopertiEv = turniEv.filter(
                (t) => (t.assegnatiIds?.length || 0) < t.volontariRichiesti
              ).length;

              return (
                <div
                  key={ev.id}
                  onClick={() => setEventoSelezionatoId(ev.id)}
                  className={`p-4 rounded-xl border cursor-pointer transition ${
                    isSelected
                      ? 'bg-blue-50/60 border-blue-700 shadow-xs'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-bold text-slate-900">{ev.titolo}</h4>
                    <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {ev.stato.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="mt-2 space-y-1 text-xs text-slate-600">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span className="font-mono">{ev.data}</span>
                      <Clock className="w-3.5 h-3.5 text-slate-400 ml-2" />
                      <span className="font-mono">{ev.oraInizio} - {ev.oraFine}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      <span>{ev.luogo}</span>
                      <Users className="w-3.5 h-3.5 text-slate-400 ml-2" />
                      <span>Capienza: {ev.postiDisponibili}</span>
                    </div>
                  </div>

                  <div className="mt-3 pt-2 border-t border-slate-200/70 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-600">Turni: {turniEv.length}</span>
                    {scopertiEv > 0 ? (
                      <span className="inline-flex items-center gap-1 text-red-600 font-bold">
                        <AlertTriangle className="w-3.5 h-3.5" /> {scopertiEv} scoperti
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Turni coperti
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* COLONNA DESTRA: TURNI, CHECK-IN PRESENZE E FOGLIO A4 */}
        <div className="lg:col-span-7">
          {!eventoAttivo ? (
            <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
              Seleziona o crea un evento per gestire i turni e le presenze.
            </div>
          ) : (
            <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <h3 className="font-bold text-lg text-slate-900">{eventoAttivo.titolo}</h3>
                  <p className="text-xs text-slate-500">
                    {eventoAttivo.data} · {eventoAttivo.oraInizio}-{eventoAttivo.oraFine} · {eventoAttivo.luogo}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={eventoAttivo.stato}
                    onChange={(e) =>
                      aggiornaStatoEvento(eventoAttivo.id, e.target.value as EventoAssocia['stato'])
                    }
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
                  >
                    <option value="programmato">Programmato</option>
                    <option value="in_corso">In corso</option>
                    <option value="concluso">Concluso</option>
                    <option value="annullato">Annullato</option>
                  </select>

                  <BottoneStampa
                    onClick={stampaFoglioPresenzeA4}
                    title="Stampa Foglio Presenze e Turni A4"
                  />

                  <button
                    onClick={apriNuovoTurno}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-900 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> Aggiungi Turno
                  </button>

                  <button
                    type="button"
                    onClick={() => apriModificaEvento(eventoAttivo)}
                    className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg"
                    title="Modifica evento"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => eliminaEvento(eventoAttivo)}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                    title="Elimina evento"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {eventoAttivo.note && (
                <div className="text-xs bg-slate-50 p-3 rounded-lg border border-slate-200 text-slate-600">
                  <strong>Note evento:</strong> {eventoAttivo.note}
                </div>
              )}

              {/* LISTA TURNI DELLEVENTO */}
              <div className="space-y-4">
                {turniEventoAttivo.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-6">
                    Nessun turno assegnato a questo evento. Clicca su "Aggiungi Turno" per pianificare presidi e volontari.
                  </p>
                ) : (
                  turniEventoAttivo.map((turno) => {
                    const assegnati = turno.assegnatiIds || [];
                    const presenti = turno.presentiIds || [];
                    const scoperti = Math.max(0, turno.volontariRichiesti - assegnati.length);
                    const oreTurno = calcolaOreDaFascia(turno.oraInizio, turno.oraFine);
                    const elencoPersone = Array.from(new Set([...assegnati, ...presenti]));

                    return (
                      <div key={turno.id} className="border border-slate-200 rounded-xl p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-sm text-slate-900">{turno.ruolo}</div>
                            <div className="text-xs text-slate-500 font-mono">
                              {turno.oraInizio} - {turno.oraFine} ({oreTurno} h)
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {scoperti > 0 ? (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-200">
                                {scoperti} posti scoperti ({assegnati.length}/{turno.volontariRichiesti})
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Coperto ({assegnati.length}/{turno.volontariRichiesti})
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => apriModificaTurno(turno)}
                              className="p-1 text-blue-700 hover:bg-blue-50 rounded"
                              title="Modifica turno"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => eliminaTurno(turno)}
                              className="p-1 text-red-600 hover:bg-red-50 rounded"
                              title="Elimina turno"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {turno.note && (
                          <div className="text-xs text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-100">
                            {turno.note}
                          </div>
                        )}

                        {/* CHECK-IN PRESENZE */}
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1">
                            <UserCheck className="w-3.5 h-3.5" /> Check-in Presenze ({presenti.length} presenti)
                          </div>

                          {elencoPersone.length === 0 ? (
                            <p className="text-xs text-slate-400">Nessun socio/volontario assegnato.</p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {elencoPersone.map((pid) => {
                                const isPresente = presenti.includes(pid);
                                const sObj = soci.find((item) => item.id === pid);
                                const polizzaOk =
                                  sObj?.isVolontario &&
                                  Boolean(
                                    sObj.scadenzaAssicurazioneVolontario &&
                                      sObj.scadenzaAssicurazioneVolontario >= (eventoAttivo?.data || oggi)
                                  );
                                const avvisoPolizza = !sObj
                                  ? null
                                  : !sObj.isVolontario
                                  ? 'Non volontario'
                                  : !polizzaOk
                                  ? 'Polizza Art. 18 scaduta/mancante'
                                  : null;
                                return (
                                  <button
                                    key={pid}
                                    type="button"
                                    onClick={() => togglePresenzaTurno(turno, pid)}
                                    title={avvisoPolizza || 'Clicca per alternare presenza'}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition inline-flex items-center gap-1.5 ${
                                      isPresente
                                        ? 'bg-emerald-600 text-white border-emerald-700'
                                        : 'bg-slate-50 text-slate-700 border-slate-300'
                                    }`}
                                  >
                                    <span>
                                      {isPresente ? '✓ ' : ''}
                                      {getSocioLabel(pid)}
                                    </span>
                                    {avvisoPolizza && (
                                      <span
                                        className={`px-1 py-0.5 rounded text-[9px] font-bold uppercase ${
                                          !sObj?.isVolontario
                                            ? 'bg-amber-100 text-amber-900'
                                            : 'bg-red-100 text-red-800'
                                        }`}
                                      >
                                        {!sObj?.isVolontario ? 'NO VOL' : 'NO ART.18'}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* AGGIUNTA RAPIDA PARTECIPANTE / PRESENTE */}
                        <div className="pt-2 border-t border-slate-100">
                          <select
                            value=""
                            onChange={(e) => aggiungiPresenteRapido(turno, e.target.value)}
                            className="w-full sm:w-auto px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                          >
                            <option value="">+ Aggiungi e segna presente...</option>
                            {[...soci]
                              .sort((a, b) => a.cognome.localeCompare(b.cognome))
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.cognome} {s.nome} (#{s.numeroTessera}) {s.isVolontario ? '[Volontario]' : ''}
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODALE NUOVO / MODIFICA EVENTO */}
      {modaleEventoAperto && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {eventoInModifica ? `Modifica Evento: ${eventoInModifica.titolo}` : 'Nuovo Evento / Attività'}
              </h3>
              <button onClick={() => setModaleEventoAperto(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaEvento} className="space-y-3 text-sm">
              <HeaderCardInfo
                infoTitolo="Creazione e gestione evento associativo"
                infoTesto="Una volta creato l'evento potrai aggiungere i singoli turni volontari e collegare spese/incassi in Prima Nota o richieste rimborso. L'eliminazione rimuove in batch i turni collegati e scollega automaticamente eventuali riferimenti eventoId senza cancellare contabilità o rimborsi."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida evento e collegamenti
                </div>
              </HeaderCardInfo>
              <div className="pt-2 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  01. Identità &amp; calendario *
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Titolo Evento *</label>
                <input
                  type="text"
                  required
                  value={titolo}
                  onChange={(e) => setTitolo(e.target.value)}
                  placeholder="es. Assemblea Soci / Open Day / Presidio Sociale"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Data *</label>
                  <input
                    type="date"
                    required
                    value={dataEvento}
                    onChange={(e) => setDataEvento(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Ora Inizio</label>
                  <input
                    type="time"
                    value={oraInizioEv}
                    onChange={(e) => setOraInizioEv(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Ora Fine</label>
                  <input
                    type="time"
                    value={oraFineEv}
                    onChange={(e) => setOraFineEv(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  02. Sede &amp; capienza
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Luogo / Sede</label>
                  <input
                    type="text"
                    value={luogo}
                    onChange={(e) => setLuogo(e.target.value)}
                    placeholder="es. Sala Civica / Sede"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Capienza / Posti</label>
                  <input
                    type="number"
                    min={1}
                    value={postiDisponibili}
                    onChange={(e) => setPostiDisponibili(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  03. Stato &amp; note
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Stato Evento</label>
                  <select
                    value={statoEvento}
                    onChange={(e) => setStatoEvento(e.target.value as EventoAssocia['stato'])}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="programmato">Programmato</option>
                    <option value="in_corso">In corso</option>
                    <option value="concluso">Concluso</option>
                    <option value="annullato">Annullato</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Note</label>
                  <input
                    type="text"
                    value={noteEvento}
                    onChange={(e) => setNoteEvento(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModaleEventoAperto(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-900 hover:bg-blue-800 text-white rounded-lg font-semibold"
                >
                  {eventoInModifica ? 'Salva Modifiche' : 'Salva Evento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE NUOVO / MODIFICA TURNO */}
      {modaleTurnoAperto && eventoAttivo && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {turnoInModifica ? `Modifica Turno: ${turnoInModifica.ruolo}` : `Nuovo Turno — ${eventoAttivo.titolo}`}
              </h3>
              <button onClick={() => setModaleTurnoAperto(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaTurno} className="space-y-3 text-sm">
              <HeaderCardInfo
                infoTitolo="Assegnazione turni e presenze effettive"
                infoTesto="Indica fascia oraria, ruolo e numero volontari richiesti. I nuovi turni partono con 0 presenti: la spunta delle presenze reali avviene manualmente in sede di check-in dopo il salvataggio (nessuna presenza presunta). Controlla l'eventuale avviso di polizza Art. 18 CTS scaduta."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida turno e check-in manuale
                </div>
              </HeaderCardInfo>
              <div className="pt-2 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  01. Ruolo, fabbisogno &amp; orario *
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-600 mb-1">Ruolo / Postazione *</label>
                  <input
                    type="text"
                    required
                    value={ruoloTurno}
                    onChange={(e) => setRuoloTurno(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Persone Richieste *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={volontariRichiesti}
                    onChange={(e) => setVolontariRichiesti(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Inizio Turno</label>
                  <input
                    type="time"
                    value={oraInizioTurno}
                    onChange={(e) => setOraInizioTurno(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Fine Turno</label>
                  <input
                    type="time"
                    value={oraFineTurno}
                    onChange={(e) => setOraFineTurno(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  02. Assegnazione soci / volontari
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                  Assegna Soci / Volontari ({assegnatiSelezionati.length} selezionati)
                </label>
                <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {[...soci]
                    .sort((a, b) => a.cognome.localeCompare(b.cognome))
                    .map((s) => {
                      const dataRef = eventoAttivo?.data || oggi;
                      const polizzaOk =
                        s.isVolontario &&
                        Boolean(
                          s.scadenzaAssicurazioneVolontario &&
                            s.scadenzaAssicurazioneVolontario >= dataRef
                        );
                      return (
                        <label
                          key={s.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={assegnatiSelezionati.includes(s.id)}
                              onChange={() => toggleAssegnatoForm(s.id)}
                            />
                            <span className="font-semibold text-slate-800 truncate">
                              {s.cognome} {s.nome}
                            </span>
                            <span className="font-mono text-slate-400">#{s.numeroTessera}</span>
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            {s.isVolontario ? (
                              polizzaOk ? (
                                <span className="bg-purple-100 text-purple-800 px-1.5 py-0.5 rounded text-[10px] font-bold">
                                  VOLONTARIO · OK
                                </span>
                              ) : (
                                <span className="bg-red-100 text-red-800 px-1.5 py-0.5 rounded text-[10px] font-bold">
                                  POLIZZA ART.18!
                                </span>
                              )
                            ) : (
                              <span className="bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded text-[10px] font-semibold">
                                NON VOLONTARIO
                              </span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                </div>
              </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  03. Note operative
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Note Turno</label>
                <input
                  type="text"
                  value={noteTurno}
                  onChange={(e) => setNoteTurno(e.target.value)}
                  placeholder="Indicazioni operative per il turno..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModaleTurnoAperto(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-900 hover:bg-blue-800 text-white rounded-lg font-semibold"
                >
                  {turnoInModifica ? 'Salva Modifiche' : 'Salva Turno'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}