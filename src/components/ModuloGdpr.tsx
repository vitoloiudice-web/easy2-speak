import { useState, useMemo } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import {
  type Socio,
  type TipologiaVoceGdpr,
  type VoceRegistroGdpr,
} from '../types';
import { useDialog } from './DialogProvider';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';
import { escapeHtml, stampaDocumentoHtml } from '../utils/stampa';
import {
  ShieldCheck,
  PlusCircle,
  Edit2,
  Trash2,
  Printer,
  UserCheck,
  FileKey2,
  Inbox,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface Props {
  voci: VoceRegistroGdpr[];
  soci: Socio[];
}

const ETICHETTE_TIPOLOGIA: Record<TipologiaVoceGdpr, string> = {
  trattamento: 'Registro Trattamento (Art. 30)',
  nomina: 'Nomina Autorizzato (Art. 29)',
  richiesta_interessato: 'Richiesta Interessato (Art. 15-22)',
};

const BASI_GIURIDICHE_SUGGERITE = [
  'Art. 6.1.b GDPR — Esecuzione rapporto associativo',
  'Art. 6.1.c GDPR — Obbligo legale (CTS / Fiscale / RUNTS)',
  'Art. 6.1.a GDPR — Consenso esplicito (immagini / newsletter)',
  'Art. 6.1.f GDPR — Legittimo interesse organizzativo',
];

export default function ModuloGdpr({ voci, soci }: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = new Date().toISOString().split('T')[0];

  const [filtroTipologia, setFiltroTipologia] = useState<'tutte' | TipologiaVoceGdpr>('tutte');
  const [inModifica, setInModifica] = useState<VoceRegistroGdpr | null>(null);

  const [tipologia, setTipologia] = useState<TipologiaVoceGdpr>('trattamento');
  const [titolo, setTitolo] = useState('');
  const [dataRiferimento, setDataRiferimento] = useState(oggi);
  const [stato, setStato] = useState<VoceRegistroGdpr['stato']>('attivo');
  const [finalita, setFinalita] = useState('');
  const [baseGiuridica, setBaseGiuridica] = useState(BASI_GIURIDICHE_SUGGERITE[0]);
  const [categorieDati, setCategorieDati] = useState('');
  const [categorieDestinatari, setCategorieDestinatari] = useState('');
  const [tempoConservazione, setTempoConservazione] = useState('10 anni dalla cessazione');
  const [misureSicurezza, setMisureSicurezza] = useState('Accesso autenticato cloud + backup cifrato/locale');
  const [soggettoCoinvolto, setSoggettoCoinvolto] = useState('');
  const [ruoloOdiritto, setRuoloOdiritto] = useState('');
  const [scadenzaRisposta, setScadenzaRisposta] = useState('');
  const [note, setNote] = useState('');

  const resetForm = () => {
    setInModifica(null);
    setTipologia('trattamento');
    setTitolo('');
    setDataRiferimento(oggi);
    setStato('attivo');
    setFinalita('');
    setBaseGiuridica(BASI_GIURIDICHE_SUGGERITE[0]);
    setCategorieDati('');
    setCategorieDestinatari('');
    setTempoConservazione('10 anni dalla cessazione');
    setMisureSicurezza('Accesso autenticato cloud + backup cifrato/locale');
    setSoggettoCoinvolto('');
    setRuoloOdiritto('');
    setScadenzaRisposta('');
    setNote('');
  };

  const apriModifica = (v: VoceRegistroGdpr) => {
    setInModifica(v);
    setTipologia(v.tipologia);
    setTitolo(v.titolo);
    setDataRiferimento(v.dataRiferimento);
    setStato(v.stato);
    setFinalita(v.finalita || '');
    setBaseGiuridica(v.baseGiuridica || '');
    setCategorieDati(v.categorieDati || '');
    setCategorieDestinatari(v.categorieDestinatari || '');
    setTempoConservazione(v.tempoConservazione || '');
    setMisureSicurezza(v.misureSicurezza || '');
    setSoggettoCoinvolto(v.soggettoCoinvolto || '');
    setRuoloOdiritto(v.ruoloOdiritto || '');
    setScadenzaRisposta(v.scadenzaRisposta || '');
    setNote(v.note || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const salvaVoce = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titolo.trim()) {
      notifica('Inserisci un titolo valido per la voce GDPR.', 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const payload = {
      tipologia,
      titolo: titolo.trim(),
      dataRiferimento,
      stato,
      finalita: finalita.trim() || null,
      baseGiuridica: baseGiuridica.trim() || null,
      categorieDati: categorieDati.trim() || null,
      categorieDestinatari: categorieDestinatari.trim() || null,
      tempoConservazione: tempoConservazione.trim() || null,
      misureSicurezza: misureSicurezza.trim() || null,
      soggettoCoinvolto: soggettoCoinvolto.trim() || null,
      ruoloOdiritto: ruoloOdiritto.trim() || null,
      scadenzaRisposta: scadenzaRisposta || null,
      note: note.trim() || null,
      aggiornatoIl: nowIso,
    };

    try {
      if (inModifica) {
        await updateDoc(doc(db, 'gdpr_registri', inModifica.id), payload);
        notifica('Voce GDPR aggiornata.', 'success');
      } else {
        await addDoc(collection(db, 'gdpr_registri'), {
          ...payload,
          creatoIl: nowIso,
        });
        notifica('Voce aggiunta al Registro GDPR.', 'success');
      }
      resetForm();
    } catch (err: any) {
      notifica(err?.message || 'Errore salvataggio voce GDPR.', 'error');
    }
  };

  const eliminaVoce = async (v: VoceRegistroGdpr) => {
    const ok = await conferma({
      titolo: 'Elimina Voce GDPR',
      messaggio: `Confermi l'eliminazione di "${v.titolo}"?`,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'gdpr_registri', v.id));
      if (inModifica?.id === v.id) resetForm();
      notifica('Voce GDPR eliminata.', 'success');
    } catch (err: any) {
      notifica(err?.message || 'Errore eliminazione voce GDPR.', 'error');
    }
  };

  const caricaPresetBaseAps = async () => {
    const ok = await conferma({
      titolo: 'Precompila Registro Base APS',
      messaggio:
        'Aggiungere i 3 trattamenti standard consigliati (Libro Soci/Volontari, Contabilità/Rimborsi, Comunicazioni & Immagini)?',
      testoConferma: 'Aggiungi Preset',
      distruttiva: false,
    });
    if (!ok) return;

    const nowIso = new Date().toISOString();
    const presets: Array<Omit<VoceRegistroGdpr, 'id'>> = [
      {
        tipologia: 'trattamento',
        titolo: 'Gestione Libro Soci e Registro Volontari (Art. 15-18 CTS)',
        dataRiferimento: oggi,
        stato: 'attivo',
        finalita: 'Iscrizione, rinnovo quote, convocazione organi sociali e copertura assicurativa volontari.',
        baseGiuridica: 'Art. 6.1.b GDPR — Esecuzione rapporto associativo',
        categorieDati: 'Dati anagrafici, CF, contatti, qualifica, stato assicurativo.',
        categorieDestinatari: 'RUNTS, Compagnia assicurativa, Organi sociali.',
        tempoConservazione: '10 anni dalla cessazione qualifica socio.',
        misureSicurezza: 'Database autenticato + backup periodico locale.',
        creatoIl: nowIso,
      },
      {
        tipologia: 'trattamento',
        titolo: 'Contabilità, Rendiconto RUNTS e Rimborsi Spese',
        dataRiferimento: oggi,
        stato: 'attivo',
        finalita: 'Adempimenti fiscali, emissione ricevute Art. 83, rimborsi volontari Art. 17.',
        baseGiuridica: 'Art. 6.1.c GDPR — Obbligo legale (CTS / Fiscale / RUNTS)',
        categorieDati: 'Dati anagrafici, CF/P.IVA, IBAN, giustificativi di spesa.',
        categorieDestinatari: 'Commercialista, Agenzia Entrate, Istituto Bancario, RUNTS.',
        tempoConservazione: '10 anni ai sensi Art. 2220 c.c.',
        misureSicurezza: 'Accesso autenticato + archivio allegati protetto.',
        creatoIl: nowIso,
      },
      {
        tipologia: 'trattamento',
        titolo: 'Comunicazioni Istituzionali e Immagini Eventi',
        dataRiferimento: oggi,
        stato: 'attivo',
        finalita: 'Invio newsletter/avvisi attività e pubblicazione foto/video su canali associativi.',
        baseGiuridica: 'Art. 6.1.a GDPR — Consenso esplicito (immagini / newsletter)',
        categorieDati: 'Email, telefono, foto e riprese video.',
        categorieDestinatari: 'Pubblico / canali social ufficiali (solo con consenso).',
        tempoConservazione: 'Fino a revoca del consenso da parte dell’interessato.',
        misureSicurezza: 'Tracciamento consensi individuali nel Libro Soci.',
        creatoIl: nowIso,
      },
    ];

    try {
      for (const p of presets) {
        await addDoc(collection(db, 'gdpr_registri'), p);
      }
      notifica('Preset trattamenti base APS inserito nel registro.', 'success');
    } catch (err: any) {
      notifica(err?.message || 'Errore inserimento preset GDPR.', 'error');
    }
  };

  const vociFiltrate = useMemo(() => {
    return [...voci]
      .filter((v) => filtroTipologia === 'tutte' || v.tipologia === filtroTipologia)
      .sort((a, b) => b.dataRiferimento.localeCompare(a.dataRiferimento));
  }, [voci, filtroTipologia]);

  const statistiche = useMemo(() => {
    const sociAttivi = soci.filter((s) => s.stato !== 'cessato');
    const conPrivacy = sociAttivi.filter((s) => Boolean(s.consensoPrivacyData)).length;
    const conImmagini = sociAttivi.filter((s) => s.consensoImmagini === true).length;
    const richiesteAperte = voci.filter(
      (v) => v.tipologia === 'richiesta_interessato' && v.stato === 'aperto'
    ).length;
    return {
      trattamenti: voci.filter((v) => v.tipologia === 'trattamento').length,
      nomine: voci.filter((v) => v.tipologia === 'nomina').length,
      richiesteAperte,
      sociAttiviCount: sociAttivi.length,
      conPrivacy,
      conImmagini,
    };
  }, [voci, soci]);

  const stampaRegistroGdpr = () => {
    const trattamenti = voci.filter((v) => v.tipologia === 'trattamento');
    const nomine = voci.filter((v) => v.tipologia === 'nomina');
    const richieste = voci.filter((v) => v.tipologia === 'richiesta_interessato');

    const righeTrattamenti = trattamenti
      .map(
        (t) => `
        <tr>
          <td><strong>${escapeHtml(t.titolo)}</strong><br/><small>${escapeHtml(t.dataRiferimento)} · ${escapeHtml(t.stato)}</small></td>
          <td>${escapeHtml(t.finalita || '-')}</td>
          <td>${escapeHtml(t.baseGiuridica || '-')}</td>
          <td>${escapeHtml(t.categorieDati || '-')}</td>
          <td>${escapeHtml(t.tempoConservazione || '-')}</td>
          <td>${escapeHtml(t.misureSicurezza || '-')}</td>
        </tr>`
      )
      .join('');

    const righeNomine = nomine
      .map(
        (n) => `
        <tr>
          <td><strong>${escapeHtml(n.soggettoCoinvolto || n.titolo)}</strong></td>
          <td>${escapeHtml(n.ruoloOdiritto || n.titolo)}</td>
          <td class="pdf-nowrap">${escapeHtml(n.dataRiferimento)}</td>
          <td>${escapeHtml(n.stato)}</td>
        </tr>`
      )
      .join('');

    const righeRichieste = richieste
      .map(
        (r) => `
        <tr>
          <td><strong>${escapeHtml(r.titolo)}</strong></td>
          <td>${escapeHtml(r.soggettoCoinvolto || '-')}</td>
          <td>${escapeHtml(r.ruoloOdiritto || '-')}</td>
          <td class="pdf-nowrap">${escapeHtml(r.scadenzaRisposta || '-')}</td>
          <td>${escapeHtml(r.stato)}</td>
        </tr>`
      )
      .join('');

    const bodyHtml = `
      <h3 class="doc-sec" style="margin-top:0;">1. Registro delle Attività di Trattamento (${trattamenti.length})</h3>
      <table>
        <thead>
          <tr>
            <th style="width:18%;">Trattamento</th>
            <th style="width:18%;">Finalità</th>
            <th style="width:18%;">Base Giuridica</th>
            <th style="width:16%;">Categorie Dati</th>
            <th style="width:12%;">Conservazione</th>
            <th style="width:18%;">Misure Sicurezza</th>
          </tr>
        </thead>
        <tbody>${righeTrattamenti || '<tr><td colspan="6" class="pdf-empty">Nessun trattamento censito.</td></tr>'}</tbody>
      </table>

      <h3 class="doc-sec">2. Nomine Autorizzati al Trattamento (${nomine.length})</h3>
      <table>
        <thead>
          <tr>
            <th style="width:32%;">Soggetto Incaricato</th>
            <th style="width:40%;">Ruolo / Ambito</th>
            <th style="width:14%;">Data</th>
            <th style="width:14%;">Stato</th>
          </tr>
        </thead>
        <tbody>${righeNomine || '<tr><td colspan="4" class="pdf-empty">Nessuna nomina registrata.</td></tr>'}</tbody>
      </table>

      <h3 class="doc-sec">3. Registro Richieste Interessati — Art. 15–22 GDPR (${richieste.length})</h3>
      <table>
        <thead>
          <tr>
            <th style="width:28%;">Oggetto</th>
            <th style="width:22%;">Interessato</th>
            <th style="width:22%;">Diritto Esercitato</th>
            <th style="width:14%;">Scadenza</th>
            <th style="width:14%;">Stato</th>
          </tr>
        </thead>
        <tbody>${righeRichieste || '<tr><td colspan="5" class="pdf-empty">Nessuna richiesta interessati registrata.</td></tr>'}</tbody>
      </table>

      <div class="pdf-sign-row">
        <div class="pdf-sign-col">Titolare del Trattamento (<strong>${escapeHtml(BRAND.nomeEnte)}</strong>)<br/><br/>___________________________</div>
        <div class="pdf-sign-col pdf-sign-right">Data e Firma<br/><br/>___________________________</div>
      </div>
    `;

    stampaDocumentoHtml('Registro GDPR Semplificato & Trattamenti Dati', bodyHtml, {
      orientamento: 'landscape',
      mostraIntestazioneStandard: true,
      sottotitolo: `Reg. UE 2016/679 (GDPR) · Soci attivi con informativa acquisita: <strong>${statistiche.conPrivacy}/${statistiche.sociAttiviCount}</strong>`,
      notaFeq: 'Registro GDPR (Art. 30 / Art. 5 c.2 Reg. UE 2016/679): la firma grafica vale per uso interno; in caso di conservazione sostitutiva o esibizione formale apporre esternamente Firma Elettronica Qualificata (FEQ) del Titolare del Trattamento.',
    });
  };

  return (
    <div className="space-y-5">
      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs font-semibold text-[#526075]">Trattamenti Censiti</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#1E3A6D] mt-1">
            {statistiche.trattamenti}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs font-semibold text-[#526075]">Nomine Autorizzati</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {statistiche.nomine}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs font-semibold text-[#526075]">Richieste Aperte</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              statistiche.richiesteAperte > 0 ? 'text-[#A62639]' : 'text-[#1B7A54]'
            }`}
          >
            {statistiche.richiesteAperte}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs font-semibold text-[#526075]">Privacy Soci Acquisita</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#1B7A54] mt-1">
            {statistiche.conPrivacy}
            <span className="text-sm font-normal text-[#526075]">/{statistiche.sociAttiviCount}</span>
          </div>
          <div className="text-[11px] text-[#526075]">Consenso foto: {statistiche.conImmagini}</div>
        </div>
      </div>

      <GuidaModulo
        titolo="Guida rapida GDPR & Privacy per APS"
        sintesi="Registro semplificato Art. 30, nomine autorizzati e gestione richieste degli interessati (scadenza 30 gg)"
        punti={[
          {
            titolo: 'Consensi nel Libro Soci',
            dettaglio:
              'Per ogni socio puoi registrare data presa visione informativa, consenso foto/video e comunicazioni, e stampare la Domanda di Ammissione + Privacy A4.',
          },
          {
            titolo: 'Preset Rapido Trattamenti',
            dettaglio:
              'Se parti da zero, usa il pulsante "Carica Preset Base APS" per inserire subito i 3 registri standard consigliati.',
          },
          {
            titolo: 'Richieste Art. 15–22 GDPR',
            dettaglio:
              'Traccia richieste di accesso, rettifica o cancellazione impostando la data di scadenza risposta (max 30 giorni dalla ricezione).',
          },
        ]}
      />

      {/* BARRA AZIONI */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'tutte', label: `Tutte (${voci.length})` },
              { id: 'trattamento', label: 'Trattamenti Art. 30' },
              { id: 'nomina', label: 'Nomine Art. 29' },
              { id: 'richiesta_interessato', label: 'Richieste Interessati' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFiltroTipologia(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                filtroTipologia === tab.id
                  ? 'bg-[#1E3A6D] text-white'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {voci.length === 0 && (
            <button
              type="button"
              onClick={caricaPresetBaseAps}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#EDF7F2] border border-[#C6E5D6] text-[#1B7A54] hover:bg-[#DCF0E6] rounded-lg text-xs font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> Carica Preset Base APS
            </button>
          )}
          <button
            type="button"
            onClick={stampaRegistroGdpr}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Stampa Registro GDPR
          </button>
        </div>
      </div>

      {/* FORM */}
      <form
        onSubmit={salvaVoce}
        className="bg-white p-4 md:p-5 rounded-xl border border-[#DDE3ED] space-y-5 text-sm"
      >
        <HeaderCardInfo
          infoTitolo="Registro Trattamenti, Nomine & Richieste"
          infoTesto="Registra un trattamento Art. 30, una nomina autorizzato Art. 29 oppure una richiesta dell'interessato (Art. 15–22) con scadenza risposta a 30 giorni monitorata dal Cruscotto."
        >
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="font-bold text-xs uppercase text-slate-700 flex items-center gap-1.5">
            <PlusCircle className="w-4 h-4 text-[#1E3A6D]" />
            {inModifica ? `Modifica: ${inModifica.titolo}` : 'Nuova Voce Registro GDPR'}
          </h3>
        </div>
        </HeaderCardInfo>

        {/* 01. Tipologia, oggetto, data & stato */}
        <div className="space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
            01. Tipologia, oggetto, data &amp; stato *
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Tipologia *</label>
              <select
                value={tipologia}
                onChange={(e) => {
                  const t = e.target.value as TipologiaVoceGdpr;
                  setTipologia(t);
                  if (t === 'richiesta_interessato') setStato('aperto');
                  else setStato('attivo');
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
              >
                <option value="trattamento">Registro Trattamento (Art. 30)</option>
                <option value="nomina">Nomina Autorizzato (Art. 29)</option>
                <option value="richiesta_interessato">Richiesta Interessato (Art. 15-22)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">Titolo / Oggetto *</label>
              <input
                type="text"
                required
                value={titolo}
                onChange={(e) => setTitolo(e.target.value)}
                placeholder={
                  tipologia === 'trattamento'
                    ? 'es. Gestione Libro Soci e Volontari'
                    : tipologia === 'nomina'
                    ? 'es. Nomina Tesoriere al trattamento dati contabili'
                    : 'es. Richiesta cancellazione dati ex socio'
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Data *</label>
                <input
                  type="date"
                  required
                  value={dataRiferimento}
                  onChange={(e) => setDataRiferimento(e.target.value)}
                  className="w-full px-2 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Stato</label>
                <select
                  value={stato}
                  onChange={(e) => setStato(e.target.value as VoceRegistroGdpr['stato'])}
                  className="w-full px-2 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                >
                  <option value="attivo">Attivo</option>
                  <option value="aperto">Aperto</option>
                  <option value="evaso">Evaso</option>
                  <option value="archiviato">Archiviato</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* 02. Specifiche normative */}
        <div className="border-t border-slate-200 pt-4 space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
            {tipologia === 'trattamento'
              ? '02. Dettaglio trattamento (Art. 30)'
              : tipologia === 'nomina'
              ? '02. Dettaglio nomina (Art. 29)'
              : '02. Dettaglio richiesta & scadenza (Art. 15–22)'}
          </div>
          {tipologia === 'trattamento' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Finalità del trattamento</label>
                <input
                  type="text"
                  value={finalita}
                  onChange={(e) => setFinalita(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Base giuridica</label>
                <input
                  list="basi-gdpr"
                  type="text"
                  value={baseGiuridica}
                  onChange={(e) => setBaseGiuridica(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <datalist id="basi-gdpr">
                  {BASI_GIURIDICHE_SUGGERITE.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Categorie di dati trattati</label>
                <input
                  type="text"
                  value={categorieDati}
                  onChange={(e) => setCategorieDati(e.target.value)}
                  placeholder="es. Anagrafici, CF, contatti, dati bancari"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Destinatari / Responsabili esterni</label>
                <input
                  type="text"
                  value={categorieDestinatari}
                  onChange={(e) => setCategorieDestinatari(e.target.value)}
                  placeholder="es. RUNTS, Commercialista, Assicurazione"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Tempo di conservazione</label>
                <input
                  type="text"
                  value={tempoConservazione}
                  onChange={(e) => setTempoConservazione(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Misure tecniche di sicurezza</label>
                <input
                  type="text"
                  value={misureSicurezza}
                  onChange={(e) => setMisureSicurezza(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  {tipologia === 'nomina' ? 'Persona nominata' : 'Interessato richiedente'}
                </label>
                <input
                  type="text"
                  value={soggettoCoinvolto}
                  onChange={(e) => setSoggettoCoinvolto(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  {tipologia === 'nomina' ? 'Ruolo / Ambito autorizzato' : 'Diritto esercitato'}
                </label>
                <input
                  type="text"
                  value={ruoloOdiritto}
                  onChange={(e) => setRuoloOdiritto(e.target.value)}
                  placeholder={tipologia === 'nomina' ? 'es. Segretario / Gestione Soci' : 'es. Accesso Art. 15 / Cancellazione Art. 17'}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              {tipologia === 'richiesta_interessato' && (
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Scadenza risposta (30 gg)</label>
                  <input
                    type="date"
                    value={scadenzaRisposta}
                    onChange={(e) => setScadenzaRisposta(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* 03. Note */}
        <div className="border-t border-slate-200 pt-4 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
            03. Note
          </div>
          <div className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1 w-full">
              <label className="block text-xs font-bold text-slate-600 mb-1">Note</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
              />
            </div>
            <div className="flex gap-2 shrink-0">
              {inModifica && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Annulla Modifica
                </button>
              )}
              <button
                type="submit"
                className="px-5 py-2 bg-[#1E3A6D] hover:bg-[#294982] text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                {inModifica ? 'Aggiorna Voce' : 'Salva Voce GDPR'}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* ELENCO */}
      <div className="bg-white rounded-xl border border-[#DDE3ED] overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-xs font-bold uppercase text-slate-700">
          <ShieldCheck className="w-4 h-4 text-[#1E3A6D]" />
          Archivio GDPR &amp; Privacy ({vociFiltrate.length})
        </div>
        {vociFiltrate.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            Nessuna voce presente. Usa il modulo sopra o "Carica Preset Base APS".
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {vociFiltrate.map((v) => {
              const Icona =
                v.tipologia === 'trattamento'
                  ? FileKey2
                  : v.tipologia === 'nomina'
                  ? UserCheck
                  : Inbox;
              const scaduta =
                v.tipologia === 'richiesta_interessato' &&
                v.stato === 'aperto' &&
                v.scadenzaRisposta &&
                v.scadenzaRisposta < oggi;

              return (
                <div key={v.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Icona className="w-4 h-4 text-[#1E3A6D] shrink-0" />
                      <span className="font-bold text-slate-900">{v.titolo}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                        {ETICHETTE_TIPOLOGIA[v.tipologia]}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          scaduta
                            ? 'bg-[#FDF0F2] text-[#A62639]'
                            : v.stato === 'evaso' || v.stato === 'attivo'
                            ? 'bg-[#EDF7F2] text-[#1B7A54]'
                            : 'bg-[#FEF8E7] text-[#8A5D00]'
                        }`}
                      >
                        {scaduta ? 'Scaduta' : v.stato}
                      </span>
                    </div>
                    <div className="text-[#526075]">
                      Data: <span className="font-mono">{v.dataRiferimento}</span>
                      {v.baseGiuridica ? ` · ${v.baseGiuridica}` : ''}
                      {v.soggettoCoinvolto ? ` · Soggetto: ${v.soggettoCoinvolto}` : ''}
                      {v.ruoloOdiritto ? ` · ${v.ruoloOdiritto}` : ''}
                      {v.scadenzaRisposta ? (
                        <span className={scaduta ? ' text-[#A62639] font-semibold' : ''}>
                          {' '}· Scad. risposta: {v.scadenzaRisposta}
                        </span>
                      ) : null}
                    </div>
                    {v.finalita && <div className="text-slate-600">Finalità: {v.finalita}</div>}
                    {v.categorieDati && <div className="text-slate-500">Dati: {v.categorieDati}</div>}
                    {scaduta && (
                      <div className="inline-flex items-center gap-1 text-[#A62639] font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" /> Termine 30 giorni GDPR superato
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => apriModifica(v)}
                      className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                      title="Modifica"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => eliminaVoce(v)}
                      className="p-1.5 text-[#A62639] hover:bg-[#FDF0F2] rounded-lg cursor-pointer"
                      title="Elimina"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
