import React, { useState, useMemo, useRef } from 'react';
import {
  collection, addDoc, updateDoc, deleteDoc, doc, writeBatch
} from 'firebase/firestore';
import { db } from '../firebase';
import { type Socio, type QualificaSocio } from '../types';
import { useDialog } from './DialogProvider';
import {
  UserPlus, Search, MessageCircle, Download, Upload,
  Edit2, Trash2, CheckCircle2, AlertCircle, X, Zap
} from 'lucide-react';
import { BarraDistribuzione, PALETTE_RIPOSANTE } from './ui/GraficiAssociativi';
import { GuidaModulo } from './ui/GuidaModulo';

interface Props {
  soci: Socio[];
}

export default function ModuloSoci({ soci }: Props) {
  const { conferma, notifica } = useDialog();
  const [ricerca, setRicerca] = useState('');
  const [filtroStato, setFiltroStato] = useState<'tutti' | 'regola' | 'scaduti' | 'volontari'>('tutti');
  const [modaleAperto, setModaleAperto] = useState(false);
  const [modalitaRapida, setModalitaRapida] = useState(false);
  const [socioInModifica, setSocioInModifica] = useState<Socio | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const oggi = new Date().toISOString().split('T')[0];
  const fineAnnoCorrente = `${new Date().getFullYear()}-12-31`;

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
    note: ''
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
      note: ''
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
    const payload = {
      ...form,
      codiceFiscale: form.codiceFiscale.toUpperCase().trim(),
      telefono: form.telefono.replace(/\s+/g, '')
    };

    if (socioInModifica) {
      await updateDoc(doc(db, 'soci', socioInModifica.id), payload);
    } else {
      await addDoc(collection(db, 'soci'), payload);
    }
    setModaleAperto(false);
  };

  const eliminaSocio = async (socio: Socio) => {
    const ok = await conferma({
      titolo: 'Elimina Socio',
      messaggio: `Confermi l'eliminazione di ${socio.cognome} ${socio.nome} dal Libro Soci?`,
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

  // Rinnovo rapido quota (+1 anno solare)
  const rinnovaQuotaAnnuale = async (socio: Socio) => {
    const annoProssimo = new Date().getFullYear() + 1;
    const nuovaScadenza = socio.scadenzaQuota < oggi
      ? fineAnnoCorrente
      : `${annoProssimo}-12-31`;

    const ok = await conferma({
      titolo: 'Rinnovo Quota Associativa',
      messaggio: `Confermi il rinnovo quota per ${socio.cognome} ${socio.nome} fino al ${nuovaScadenza}?`,
      testoConferma: 'Rinnova',
      distruttiva: false,
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'soci', socio.id), {
        scadenzaQuota: nuovaScadenza,
        stato: 'attivo'
      });
      notifica(`Quota rinnovata fino al ${nuovaScadenza}.`, 'success');
    } catch (err: any) {
      notifica(err?.message || 'Errore durante il rinnovo quota.', 'error');
    }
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
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(messaggio)}`, '_blank');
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

  // Import CSV (formato: Cognome;Nome;CodiceFiscale;Telefono;Email)
  const importaCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evento) => {
      const testo = evento.target?.result as string;
      const righe = testo.split(/\r?\n/).filter((r) => r.trim() !== '');
      if (righe.length <= 1) return;

      const batch = writeBatch(db);
      let tesseraCorrente = prossimoNumeroTessera;
      let importati = 0;

      for (let i = 1; i < righe.length; i++) {
        const sep = righe[i].includes(';') ? ';' : ',';
        const cols = righe[i].split(sep).map((c) => c.replace(/^"|"$/g, '').trim());
        if (!cols[0] && !cols[1]) continue;

        const nuovoRef = doc(collection(db, 'soci'));
        batch.set(nuovoRef, {
          numeroTessera: tesseraCorrente++,
          cognome: cols[0] || '',
          nome: cols[1] || '',
          codiceFiscale: (cols[2] || '').toUpperCase(),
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
      }

      await batch.commit();
      notifica(`Importazione completata: ${importati} soci aggiunti al database.`, 'success');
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

  return (
    <div className="space-y-4">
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

      <GuidaModulo
        titolo="Guida rapida Libro Soci & Volontari"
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

      {/* BARRA STRUMENTI */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col md:flex-row gap-3 justify-between">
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
                            onClick={() => rinnovaQuotaAnnuale(s)}
                            className="px-2 py-1 text-xs font-semibold bg-slate-100 hover:bg-blue-100 text-blue-900 rounded"
                            title="Rinnova quota annuale"
                          >
                            Rinnova
                          </button>
                          <button
                            onClick={() => apriModifica(s)}
                            className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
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

              {!modalitaRapida && (
                <>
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
                    )}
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
    </div>
  );
}