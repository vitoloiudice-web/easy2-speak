import React, { useEffect, useState } from 'react';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { Building2, CheckCircle2, Save, Trash2, X } from 'lucide-react';
import { db } from '../firebase';
import { BRAND } from '../branding';
import { type AnagraficaEnte } from '../types';
import { formatDenominazioneEnte, formatIndirizzoSedeLegale } from '../utils/stampa';
import { useDialog } from './DialogProvider';

export const ANAGRAFICA_ENTE_DOC_ID = 'profilo_principale';

interface Props {
  aperto: boolean;
  anagrafica: AnagraficaEnte | null;
  onChiudi: () => void;
}

export default function ModaleAnagraficaEnte({ aperto, anagrafica, onChiudi }: Props) {
  const { conferma, notifica } = useDialog();

  const [denominazione, setDenominazione] = useState(BRAND.nomeEnte);
  const [iscrittaRunts, setIscrittaRunts] = useState(false);
  const [numeroRepertorioRunts, setNumeroRepertorioRunts] = useState('');
  const [codiceFiscale, setCodiceFiscale] = useState('');
  const [partitaIva, setPartitaIva] = useState('');
  const [indirizzoSedeLegale, setIndirizzoSedeLegale] = useState('');
  const [capSedeLegale, setCapSedeLegale] = useState('');
  const [comuneSedeLegale, setComuneSedeLegale] = useState('');
  const [provinciaSedeLegale, setProvinciaSedeLegale] = useState('');
  const [email, setEmail] = useState('');
  const [telefono, setTelefono] = useState('');
  const [pec, setPec] = useState('');
  const [salvataggio, setSalvataggio] = useState(false);

  useEffect(() => {
    if (!aperto) return;
    setDenominazione(anagrafica?.denominazione || BRAND.nomeEnte);
    setIscrittaRunts(Boolean(anagrafica?.iscrittaRunts));
    setNumeroRepertorioRunts(anagrafica?.numeroRepertorioRunts || '');
    setCodiceFiscale(anagrafica?.codiceFiscale || BRAND.codiceFiscaleEnte || '');
    setPartitaIva(anagrafica?.partitaIva || '');
    setIndirizzoSedeLegale(anagrafica?.indirizzoSedeLegale || '');
    setCapSedeLegale(anagrafica?.capSedeLegale || '');
    setComuneSedeLegale(anagrafica?.comuneSedeLegale || '');
    setProvinciaSedeLegale(anagrafica?.provinciaSedeLegale || '');
    setEmail(anagrafica?.email || '');
    setTelefono(anagrafica?.telefono || '');
    setPec(anagrafica?.pec || '');
  }, [aperto, anagrafica]);

  if (!aperto) return null;

  const anteprimaDenominazione = formatDenominazioneEnte({
    denominazione,
    iscrittaRunts,
  });
  const anteprimaIndirizzo = formatIndirizzoSedeLegale({
    indirizzoSedeLegale,
    capSedeLegale,
    comuneSedeLegale,
    provinciaSedeLegale,
  });

  const salva = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvataggio) return;

    const denomPulita = denominazione.trim();
    const cfPulito = codiceFiscale.trim().toUpperCase().replace(/\s+/g, '');
    const pivaPulita = partitaIva.trim().replace(/\s+/g, '');
    const capPulito = capSedeLegale.trim();
    const emailPulita = email.trim();

    if (!denomPulita) {
      notifica('Inserisci la denominazione dell’associazione.', 'error');
      return;
    }
    if (cfPulito && cfPulito.length !== 11 && cfPulito.length !== 16) {
      notifica('Codice Fiscale non valido: inserire 11 cifre (ente) oppure 16 caratteri.', 'error');
      return;
    }
    if (pivaPulita && !/^\d{11}$/.test(pivaPulita)) {
      notifica('Partita IVA non valida: deve contenere esattamente 11 cifre.', 'error');
      return;
    }
    if (capPulito && !/^\d{5}$/.test(capPulito)) {
      notifica('CAP non valido: deve contenere 5 cifre.', 'error');
      return;
    }
    if (emailPulita && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailPulita)) {
      notifica('Indirizzo email associazione non valido.', 'error');
      return;
    }

    setSalvataggio(true);
    try {
      const payload: Omit<AnagraficaEnte, 'id'> = {
        denominazione: denomPulita,
        iscrittaRunts,
        numeroRepertorioRunts: numeroRepertorioRunts.trim(),
        codiceFiscale: cfPulito,
        partitaIva: pivaPulita,
        indirizzoSedeLegale: indirizzoSedeLegale.trim(),
        capSedeLegale: capPulito,
        comuneSedeLegale: comuneSedeLegale.trim(),
        provinciaSedeLegale: provinciaSedeLegale.trim().toUpperCase().slice(0, 2),
        email: emailPulita,
        telefono: telefono.trim(),
        pec: pec.trim(),
        aggiornatoIl: new Date().toISOString(),
      };
      await setDoc(doc(db, 'anagrafica_ente', ANAGRAFICA_ENTE_DOC_ID), payload, { merge: true });
      notifica('Dati sociali salvati. Aggiornati automaticamente su tutti gli output PDF.', 'success');
      onChiudi();
    } catch (err: any) {
      notifica(err?.message || 'Errore salvataggio anagrafica ente.', 'error');
    } finally {
      setSalvataggio(false);
    }
  };

  const elimina = async () => {
    if (!anagrafica || salvataggio) return;
    const ok = await conferma({
      titolo: 'Svuota Dati Sociali',
      messaggio:
        'Vuoi rimuovere i dati sociali salvati per l’associazione? Le stampe PDF torneranno a mostrare solo il nome base Easy2Speak APS.',
      testoConferma: 'Svuota dati',
      distruttiva: true,
    });
    if (!ok) return;

    setSalvataggio(true);
    try {
      await deleteDoc(doc(db, 'anagrafica_ente', ANAGRAFICA_ENTE_DOC_ID));
      notifica('Dati sociali rimossi dall’anagrafica associativa.', 'success');
      onChiudi();
    } catch (err: any) {
      notifica(err?.message || 'Errore rimozione dati sociali.', 'error');
    } finally {
      setSalvataggio(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 print:hidden">
      <div className="bg-white rounded-2xl border border-[#DDE3ED] shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-[#DDE3ED] flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-[#EAF0F8] text-[#012169]">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">
                Anagrafica Associativa &amp; Dati Sociali (PDF)
              </h3>
              <p className="text-xs text-[#526075]">
                Propagati automaticamente nell’intestazione di tutte le stampe PDF e nell’XML FatturaPA.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onChiudi}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Chiudi modale"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={salva} className="p-5 space-y-4 text-xs sm:text-sm">
          {/* Anteprima live intestazione PDF */}
          <div className="p-3 rounded-xl border border-[#C8D6EA] bg-[#F8FAFC]">
            <div className="text-[10px] uppercase font-bold text-[#526075] mb-1.5 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#1B7A54]" />
              Anteprima blocco sinistro intestazione PDF
            </div>
            <div className="flex items-start gap-2.5 border-b-2 border-[#012169] pb-2 bg-white px-2.5 pt-2 rounded-md">
              <img src={BRAND.logoUrl} alt={anteprimaDenominazione} className="h-9 w-auto object-contain shrink-0" />
              <div className="min-w-0 text-[10px] text-slate-600 leading-tight space-y-0.5">
                <div className="text-xs font-bold text-[#012169]">{anteprimaDenominazione}</div>
                {(codiceFiscale.trim() || partitaIva.trim()) && (
                  <div>
                    {[
                      codiceFiscale.trim() ? `C.F.: ${codiceFiscale.trim().toUpperCase()}` : '',
                      partitaIva.trim() ? `P.IVA: ${partitaIva.trim()}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                {iscrittaRunts && numeroRepertorioRunts.trim() && (
                  <div>RUNTS rep.: {numeroRepertorioRunts.trim()}</div>
                )}
                {anteprimaIndirizzo && <div>Sede legale: {anteprimaIndirizzo}</div>}
                {(email.trim() || telefono.trim()) && (
                  <div>
                    {[email.trim(), telefono.trim() ? `Tel. ${telefono.trim()}` : ''].filter(Boolean).join(' · ')}
                  </div>
                )}
                {!codiceFiscale.trim() && !anteprimaIndirizzo && !email.trim() && !telefono.trim() && (
                  <div className="italic text-slate-400">Compila i campi sotto per popolare il blocco dati sociali.</div>
                )}
              </div>
            </div>
          </div>

          {/* Denominazione e RUNTS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Denominazione Associazione *</label>
              <input
                type="text"
                required
                value={denominazione}
                onChange={(e) => setDenominazione(e.target.value)}
                placeholder="Easy2Speak APS"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold text-slate-900"
              />
            </div>

            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-[#DDE3ED] bg-[#F3F5F9] cursor-pointer sm:col-span-2">
              <input
                type="checkbox"
                checked={iscrittaRunts}
                onChange={(e) => setIscrittaRunts(e.target.checked)}
                className="rounded"
              />
              <span className="text-xs font-semibold text-slate-800">
                Associazione iscritta al RUNTS — aggiungi automaticamente la denominazione <strong>ETS</strong> in intestazione PDF
              </span>
            </label>

            {iscrittaRunts && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Numero Repertorio RUNTS (opzionale)
                </label>
                <input
                  type="text"
                  value={numeroRepertorioRunts}
                  onChange={(e) => setNumeroRepertorioRunts(e.target.value)}
                  placeholder="es. 123456"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
              </div>
            )}
          </div>

          {/* Dati Fiscali */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Codice Fiscale Ente</label>
              <input
                type="text"
                value={codiceFiscale}
                onChange={(e) => setCodiceFiscale(e.target.value.toUpperCase())}
                placeholder="es. 91234560123"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Partita IVA (se presente)</label>
              <input
                type="text"
                value={partitaIva}
                onChange={(e) => setPartitaIva(e.target.value.replace(/\D/g, '').slice(0, 11))}
                placeholder="11 cifre (opzionale)"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          {/* Sede Legale */}
          <div className="space-y-2.5 pt-1 border-t border-slate-100">
            <div className="text-xs font-bold uppercase text-[#1E3A6D]">Indirizzo Sede Legale</div>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
              <div className="sm:col-span-6">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Via / Piazza e N. Civico</label>
                <input
                  type="text"
                  value={indirizzoSedeLegale}
                  onChange={(e) => setIndirizzoSedeLegale(e.target.value)}
                  placeholder="es. Via Roma 10"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">CAP</label>
                <input
                  type="text"
                  value={capSedeLegale}
                  onChange={(e) => setCapSedeLegale(e.target.value.replace(/\D/g, '').slice(0, 5))}
                  placeholder="00100"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Comune</label>
                <input
                  type="text"
                  value={comuneSedeLegale}
                  onChange={(e) => setComuneSedeLegale(e.target.value)}
                  placeholder="es. Milano"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Prov.</label>
                <input
                  type="text"
                  value={provinciaSedeLegale}
                  onChange={(e) => setProvinciaSedeLegale(e.target.value.toUpperCase().slice(0, 2))}
                  placeholder="MI"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase text-center"
                />
              </div>
            </div>
          </div>

          {/* Contatti */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Email (se presente)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="info@easy2speak.it"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Telefono (se presente)</label>
              <input
                type="text"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="+39 02 1234567"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">PEC (opzionale)</label>
              <input
                type="email"
                value={pec}
                onChange={(e) => setPec(e.target.value)}
                placeholder="easy2speak@pec.it"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Footer azioni */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DDE3ED]">
            <div>
              {anagrafica && (
                <button
                  type="button"
                  disabled={salvataggio}
                  onClick={elimina}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Svuota dati
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onChiudi}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={salvataggio}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A6D] hover:bg-[#294982] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {salvataggio ? 'Salvataggio...' : 'Salva Dati Sociali'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
