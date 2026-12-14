import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export interface OpzioniConferma {
  titolo?: string;
  messaggio: string;
  testoConferma?: string;
  testoAnnulla?: string;
  distruttiva?: boolean;
}

export type TipoNotifica = 'success' | 'error' | 'info';

interface NotificaItem {
  id: number;
  messaggio: string;
  tipo: TipoNotifica;
}

interface DialogContextValue {
  conferma: (opzioni: string | OpzioniConferma) => Promise<boolean>;
  notifica: (messaggio: string, tipo?: TipoNotifica) => void;
}

const DialogContext = createContext<DialogContextValue | null>(null);

export function useDialog(): DialogContextValue {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error('useDialog deve essere usato dentro DialogProvider');
  }
  return ctx;
}

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [richiestaConferma, setRichiestaConferma] = useState<{
    opzioni: OpzioniConferma;
    resolve: (esito: boolean) => void;
  } | null>(null);

  const [notifiche, setNotifiche] = useState<NotificaItem[]>([]);

  const chiudiConferma = useCallback(
    (esito: boolean) => {
      if (richiestaConferma) {
        richiestaConferma.resolve(esito);
        setRichiestaConferma(null);
      }
    },
    [richiestaConferma]
  );

  useEffect(() => {
    if (!richiestaConferma) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        chiudiConferma(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [richiestaConferma, chiudiConferma]);

  const conferma = useCallback((input: string | OpzioniConferma): Promise<boolean> => {
    const opzioni: OpzioniConferma =
      typeof input === 'string'
        ? {
            titolo: 'Conferma operazione',
            messaggio: input,
            testoConferma: 'Conferma',
            testoAnnulla: 'Annulla',
            distruttiva: true,
          }
        : {
            titolo: input.titolo || 'Conferma operazione',
            messaggio: input.messaggio,
            testoConferma: input.testoConferma || (input.distruttiva === false ? 'Conferma' : 'Elimina'),
            testoAnnulla: input.testoAnnulla || 'Annulla',
            distruttiva: input.distruttiva !== false,
          };

    return new Promise((resolve) => {
      setRichiestaConferma({ opzioni, resolve });
    });
  }, []);

  const notifica = useCallback((messaggio: string, tipo: TipoNotifica = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setNotifiche((prev) => [...prev, { id, messaggio, tipo }]);
    window.setTimeout(() => {
      setNotifiche((prev) => prev.filter((n) => n.id !== id));
    }, 4500);
  }, []);

  const rimuoviNotifica = (id: number) => {
    setNotifiche((prev) => prev.filter((n) => n.id !== id));
  };

  return (
    <DialogContext.Provider value={{ conferma, notifica }}>
      {children}

      {/* MODALE CONFERMA IN-APP (IMMUNE A BLOCCHI IFRAME) */}
      {richiestaConferma && (
        <div
          className="fixed inset-0 bg-black/55 flex items-center justify-center p-4 z-[100]"
          onClick={() => chiudiConferma(false)}
        >
          <div
            className="bg-white rounded-xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                  richiestaConferma.opzioni.distruttiva
                    ? 'bg-red-100 text-red-700'
                    : 'bg-blue-100 text-blue-700'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-sm text-slate-900">
                  {richiestaConferma.opzioni.titolo}
                </h3>
                <p className="text-xs text-slate-600 mt-1 whitespace-pre-line leading-relaxed">
                  {richiestaConferma.opzioni.messaggio}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => chiudiConferma(false)}
                className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold"
              >
                {richiestaConferma.opzioni.testoAnnulla}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => chiudiConferma(true)}
                className={`px-4 py-2 text-white rounded-lg text-xs font-semibold transition ${
                  richiestaConferma.opzioni.distruttiva
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-900 hover:bg-blue-800'
                }`}
              >
                {richiestaConferma.opzioni.testoConferma}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICHE IN-APP */}
      {notifiche.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[110] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
          {notifiche.map((n) => (
            <div
              key={n.id}
              className={`pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-xl border shadow-lg text-xs font-medium bg-white ${
                n.tipo === 'error'
                  ? 'border-red-300 text-red-900'
                  : n.tipo === 'success'
                  ? 'border-emerald-300 text-emerald-900'
                  : 'border-slate-300 text-slate-800'
              }`}
            >
              {n.tipo === 'error' && <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />}
              {n.tipo === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />}
              {n.tipo === 'info' && <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />}
              <span className="flex-1">{n.messaggio}</span>
              <button
                type="button"
                onClick={() => rimuoviNotifica(n.id)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </DialogContext.Provider>
  );
}
