import { useState, useMemo, useRef } from 'react';
import {
  calcolaDiffBackup,
  eseguiRipristinoBackup,
  validaBackupJson,
  type RisultatoValidazioneBackup,
} from '../utils/backup';
import { UploadCloud, X, AlertTriangle, CheckCircle2, ShieldAlert, Database } from 'lucide-react';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';

interface Props {
  aperto: boolean;
  onChiudi: () => void;
  conteggiAttuali: Record<string, number>;
  onCompletato: (messaggio: string) => void;
}

export default function ModaleRipristinaBackup({
  aperto,
  onChiudi,
  conteggiAttuali,
  onCompletato,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [nomeFile, setNomeFile] = useState('');
  const [validazione, setValidazione] = useState<RisultatoValidazioneBackup | null>(null);
  const [modalita, setModalita] = useState<'unisci' | 'sovrascrivi'>('unisci');
  const [confermaTesto, setConfermaTesto] = useState('');
  const [inCorso, setInCorso] = useState(false);
  const [progresso, setProgresso] = useState<{ fase: string; completate: number; totali: number } | null>(null);
  const [erroreLocale, setErroreLocale] = useState('');

  const righeDiff = useMemo(() => {
    if (!validazione?.valido) return [];
    return calcolaDiffBackup(conteggiAttuali, validazione);
  }, [validazione, conteggiAttuali]);

  if (!aperto) return null;

  const reset = () => {
    setNomeFile('');
    setValidazione(null);
    setModalita('unisci');
    setConfermaTesto('');
    setErroreLocale('');
    setProgresso(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const chiudiPulito = () => {
    if (inCorso) return;
    reset();
    onChiudi();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErroreLocale('');
    setNomeFile(file.name);
    setConfermaTesto('');

    try {
      const testo = await file.text();
      const parsed = JSON.parse(testo);
      const res = validaBackupJson(parsed);
      setValidazione(res);
      if (!res.valido) {
        setErroreLocale(res.errore || 'File backup non valido.');
      }
    } catch {
      setValidazione(null);
      setErroreLocale('Impossibile leggere il file selezionato come JSON valido.');
    }
  };

  const avviaRipristino = async () => {
    if (!validazione?.valido || inCorso) return;
    if (modalita === 'sovrascrivi' && confermaTesto.trim().toUpperCase() !== 'RIPRISTINA') {
      setErroreLocale('Per confermare la sovrascrittura totale digita esattamente RIPRISTINA.');
      return;
    }

    setInCorso(true);
    setErroreLocale('');
    try {
      const esito = await eseguiRipristinoBackup(validazione, modalita, (info) => {
        setProgresso(info);
      });
      const notaRicevute =
        esito.saltatiRicevute > 0
          ? ` (${esito.saltatiRicevute} ricevute fiscali già presenti e immutabili preservate)`
          : '';
      const msg =
        modalita === 'sovrascrivi'
          ? `Ripristino completato (${esito.scritti} record scritti, ${esito.eliminati} rimossi su ${esito.collezioniAggiornate} collezioni)${notaRicevute}.`
          : `Unione completata (${esito.scritti} record importati/aggiornati su ${esito.collezioniAggiornate} collezioni)${notaRicevute}.`;
      reset();
      onChiudi();
      onCompletato(msg);
    } catch (err: any) {
      setErroreLocale(err?.message || 'Errore durante il ripristino del backup.');
    } finally {
      setInCorso(false);
      setProgresso(null);
    }
  };

  const percentuale =
    progresso && progresso.totali > 0
      ? Math.min(100, Math.round((progresso.completate / progresso.totali) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 bg-black/55 flex items-center justify-center p-4 z-50"
      onClick={chiudiPulito}
    >
      <div
        className="bg-white rounded-xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-xl space-y-4 border border-[#DDE3ED]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <Database className="w-5 h-5 text-[#1E3A6D]" />
              Ripristina Backup JSON (Disaster Recovery)
            </h3>
            <p className="text-xs text-[#526075] mt-0.5">
              Compatibile con file backup v2.6–v2.10 esportati dal gestionale. Verifica anteprima e diff prima della scrittura su Firestore.
            </p>
          </div>
          <button
            type="button"
            disabled={inCorso}
            onClick={chiudiPulito}
            className="text-slate-400 hover:text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* SELEZIONE FILE */}
        <HeaderCardInfo
          infoTitolo="Come funziona il ripristino"
          infoTesto="Carica un JSON esportato (v2.6–v2.10): prima di scrivere mostra il confronto record per record. 'Unisci' aggiunge/aggiorna senza cancellare; 'Sovrascrivi' svuota le collezioni presenti nel backup con doppia conferma. Per integrità fiscale, ricevute_fiscali usa sempre merge senza eliminazione (audit trail)."
        >
          <div className="text-xs font-bold uppercase text-[#1E3A6D]">
            Selezione file e regole di sicurezza backup
          </div>
        </HeaderCardInfo>
        <div className="p-4 rounded-xl border-2 border-dashed border-[#C8D6EA] bg-[#F8FAFC] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-800">
              {nomeFile ? `File selezionato: ${nomeFile}` : 'Seleziona un file .json di backup'}
            </div>
            <div className="text-[11px] text-[#526075]">
              Nessuna scrittura viene eseguita finché non confermi esplicitamente la modalità.
            </div>
          </div>
          <label className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1E3A6D] hover:bg-[#294982] text-white rounded-lg text-xs font-semibold cursor-pointer shrink-0">
            <UploadCloud className="w-4 h-4" />
            {nomeFile ? 'Cambia File' : 'Scegli JSON'}
            <input
              ref={inputRef}
              type="file"
              accept=".json,application/json"
              disabled={inCorso}
              onChange={handleFile}
              className="hidden"
            />
          </label>
        </div>

        {erroreLocale && (
          <div className="p-3 rounded-lg bg-[#FDF0F2] border border-[#F2C6CD] text-xs text-[#A62639] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{erroreLocale}</span>
          </div>
        )}

        {validazione?.valido && (
          <>
            {/* METADATI BACKUP */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-[#526075]">Versione</div>
                <div className="font-mono font-bold text-slate-900">v{validazione.versione}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-[#526075]">Ente</div>
                <div className="font-semibold text-slate-900 truncate">{validazione.ente}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-[#526075]">Data Export</div>
                <div className="font-mono text-slate-800">
                  {validazione.dataEsportazione ? validazione.dataEsportazione.slice(0, 10) : 'n/d'}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#EDF7F2] border border-[#C6E5D6]">
                <div className="text-[11px] text-[#1B7A54] font-semibold">Record Totali</div>
                <div className="font-mono font-bold text-[#1B7A54]">{validazione.totaleRecord}</div>
              </div>
            </div>

            {validazione.warning.length > 0 && (
              <div className="p-3 rounded-lg bg-[#FEF8E7] border border-[#EBD596] text-xs text-[#8A5D00] space-y-1">
                {validazione.warning.map((w, i) => (
                  <div key={i} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {/* TABELLA DRY-RUN DIFF */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-100 border-b border-slate-200 text-xs font-bold uppercase text-slate-700">
                Anteprima Confronto (Database Attuale vs Backup)
              </div>
              <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3 font-semibold">Collezione</th>
                      <th className="py-2 px-3 font-semibold text-right">Attuale</th>
                      <th className="py-2 px-3 font-semibold text-right">Backup</th>
                      <th className="py-2 px-3 font-semibold text-right">Diff</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {righeDiff.map((r) => (
                      <tr key={r.jsonKey}>
                        <td className="py-1.5 px-3 font-medium text-slate-800">{r.etichetta}</td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-600">{r.attuale}</td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {r.nelBackup}
                        </td>
                        <td
                          className={`py-1.5 px-3 text-right font-mono tabular-nums font-bold ${
                            r.diff > 0
                              ? 'text-[#1B7A54]'
                              : r.diff < 0
                              ? 'text-[#A62639]'
                              : 'text-slate-400'
                          }`}
                        >
                          {r.diff > 0 ? `+${r.diff}` : r.diff}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* SCELTA MODALITÀ */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label
                className={`p-3 rounded-xl border cursor-pointer transition ${
                  modalita === 'unisci'
                    ? 'border-[#1E3A6D] bg-[#EAF0F8]/60'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <input
                    type="radio"
                    name="modalita_ripristino"
                    checked={modalita === 'unisci'}
                    onChange={() => setModalita('unisci')}
                    disabled={inCorso}
                  />
                  <CheckCircle2 className="w-4 h-4 text-[#1B7A54]" />
                  Unisci (Consigliata · Non distruttiva)
                </div>
                <p className="text-[#526075] mt-1 pl-6">
                  Aggiorna i record con stesso ID e aggiunge quelli mancanti senza cancellare alcun dato attuale.
                </p>
              </label>

              <label
                className={`p-3 rounded-xl border cursor-pointer transition ${
                  modalita === 'sovrascrivi'
                    ? 'border-[#A62639] bg-[#FDF0F2]/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-[#A62639]">
                  <input
                    type="radio"
                    name="modalita_ripristino"
                    checked={modalita === 'sovrascrivi'}
                    onChange={() => setModalita('sovrascrivi')}
                    disabled={inCorso}
                  />
                  <ShieldAlert className="w-4 h-4" />
                  Sovrascrivi tutto (Distruttiva)
                </div>
                <p className="text-[#526075] mt-1 pl-6">
                  Svuota le collezioni presenti nel backup e riscrive esattamente i record del file selezionato.
                </p>
              </label>
            </div>

            {modalita === 'sovrascrivi' && (
              <div className="p-3 rounded-lg border border-[#F2C6CD] bg-[#FDF0F2] text-xs space-y-2">
                <div className="font-bold text-[#A62639]">
                  Doppia conferma obbligatoria: digita <span className="font-mono">RIPRISTINA</span> per procedere
                </div>
                <input
                  type="text"
                  disabled={inCorso}
                  value={confermaTesto}
                  onChange={(e) => setConfermaTesto(e.target.value)}
                  placeholder="Digita RIPRISTINA"
                  className="w-full sm:w-64 px-3 py-1.5 border border-[#F2C6CD] rounded-lg bg-white font-mono uppercase"
                />
              </div>
            )}

            {inCorso && progresso && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold text-[#1E3A6D]">
                  <span>{progresso.fase}</span>
                  <span className="font-mono">{percentuale}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-[#1E3A6D] transition-all"
                    style={{ width: `${percentuale}%` }}
                  />
                </div>
              </div>
            )}
          </>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            disabled={inCorso}
            onClick={chiudiPulito}
            className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Annulla
          </button>
          <button
            type="button"
            disabled={
              !validazione?.valido ||
              inCorso ||
              (modalita === 'sovrascrivi' && confermaTesto.trim().toUpperCase() !== 'RIPRISTINA')
            }
            onClick={avviaRipristino}
            className={`px-5 py-2 rounded-lg text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer ${
              modalita === 'sovrascrivi'
                ? 'bg-[#A62639] hover:bg-[#8C1F2F]'
                : 'bg-[#1E3A6D] hover:bg-[#294982]'
            }`}
          >
            {inCorso
              ? 'Ripristino in corso...'
              : modalita === 'sovrascrivi'
              ? 'Esegui Sovrascrittura Totale'
              : 'Ripristina (Modalità Unisci)'}
          </button>
        </div>
      </div>
    </div>
  );
}
