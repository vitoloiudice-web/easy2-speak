import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';

interface InfoButtonProps {
  testo: string;
  titolo?: string;
  ariaLabel?: string;
  align?: 'left' | 'right';
}

/**
 * Bottone info cliccabile riutilizzabile che apre un box esplicativo inline
 * (anti-clipping su mobile/desktop, mai solo hover).
 */
export function InfoCardToggle({
  aperto,
  onToggle,
  ariaLabel = 'Spiegazione sezione',
}: {
  aperto: boolean;
  onToggle: () => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-expanded={aperto}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`inline-flex items-center justify-center w-6 h-6 rounded-full border transition shrink-0 print:hidden cursor-pointer ${
        aperto
          ? 'bg-[#1E3A6D] text-white border-[#1E3A6D]'
          : 'bg-[#EAF0F8] text-[#1E3A6D] border-[#C8D6EA] hover:bg-[#D9E4F4]'
      }`}
    >
      <Info className="w-3.5 h-3.5" />
    </button>
  );
}

/**
 * Callout informativo inline mostrato sotto l'intestazione della card o di un blocco.
 */
export function InfoCardBox({ titolo, testo }: { titolo?: string; testo: string }) {
  return (
    <div className="px-3.5 py-2.5 rounded-lg bg-[#EAF0F8]/70 border border-[#C8D6EA] text-xs text-slate-800 leading-relaxed flex items-start gap-2 print:hidden">
      <Info className="w-4 h-4 text-[#1E3A6D] shrink-0 mt-0.5" />
      <div className="min-w-0">
        {titolo && <strong className="text-[#1E3A6D] mr-1.5">{titolo}:</strong>}
        <span>{testo}</span>
      </div>
    </div>
  );
}

/**
 * Helper compatto self-contained per aggiungere un'icona info cliccabile su card non comprimibili.
 */
export function GuidaCardInline({
  titolo,
  testo,
  ariaLabel,
  className = '',
}: InfoButtonProps & { className?: string }) {
  const [aperta, setAperta] = useState(false);
  return (
    <div className={className}>
      <InfoCardToggle
        aperto={aperta}
        onToggle={() => setAperta((v) => !v)}
        ariaLabel={ariaLabel || (titolo ? `Spiegazione: ${titolo}` : 'Spiegazione card')}
      />
      {aperta && (
        <div
          className="mt-2 w-full text-left"
          onClick={(e) => e.stopPropagation()}
        >
          <InfoCardBox titolo={titolo} testo={testo} />
        </div>
      )}
    </div>
  );
}

/**
 * Intestazione card riutilizzabile con icona info cliccabile a destra e callout
 * esplicativo inline a tutta larghezza (evita box compressi dentro flex stretti).
 */
export function HeaderCardInfo({
  children,
  infoTitolo,
  infoTesto,
  ariaLabel,
  className = '',
}: {
  children: ReactNode;
  infoTitolo?: string;
  infoTesto: string;
  ariaLabel?: string;
  className?: string;
}) {
  const [aperta, setAperta] = useState(false);
  return (
    <div className="space-y-2">
      <div className={`flex items-start justify-between gap-2 ${className}`}>
        <div className="min-w-0 flex-1">{children}</div>
        <InfoCardToggle
          aperto={aperta}
          onToggle={() => setAperta((v) => !v)}
          ariaLabel={ariaLabel || (infoTitolo ? `Spiegazione: ${infoTitolo}` : 'Spiegazione card')}
        />
      </div>
      {aperta && (
        <div onClick={(e) => e.stopPropagation()}>
          <InfoCardBox titolo={infoTitolo} testo={infoTesto} />
        </div>
      )}
    </div>
  );
}

interface CardComprimibileProps {
  titolo: ReactNode;
  icona?: ReactNode;
  badge?: ReactNode;
  infoTitolo?: string;
  infoTesto?: string;
  apertoInizialmente?: boolean;
  /** Se impostato, sincronizza lo stato con un comando globale "Espandi tutto / Comprimi tutto". */
  controlloEsterno?: { aperto: boolean; onToggle: () => void };
  /** Se true, forza la visualizzazione del contenuto in stampa browser (`print:block`). */
  stampaSempreVisibile?: boolean;
  headerClassName?: string;
  containerClassName?: string;
  bodyClassName?: string;
  azioniHeaderDestra?: ReactNode;
  children: ReactNode;
}

/**
 * Card standard comprimibile con freccetta di espansione e guida info cliccabile inline,
 * coerente con lo stile della Checklist Deposito RUNTS.
 */
export function CardComprimibileInfo({
  titolo,
  icona,
  badge,
  infoTitolo,
  infoTesto,
  apertoInizialmente = false,
  controlloEsterno,
  stampaSempreVisibile = false,
  headerClassName = 'bg-white hover:bg-slate-50',
  containerClassName = 'bg-white rounded-xl border border-[#DDE3ED] overflow-hidden',
  bodyClassName = 'px-4 pb-4 pt-3 border-t border-slate-100',
  azioniHeaderDestra,
  children,
}: CardComprimibileProps) {
  const [apertoLocale, setApertoLocale] = useState(apertoInizialmente);
  const [infoAperta, setInfoAperta] = useState(false);

  const aperto = controlloEsterno ? controlloEsterno.aperto : apertoLocale;
  const toggleAperto = () => {
    if (controlloEsterno) controlloEsterno.onToggle();
    else setApertoLocale((v) => !v);
  };

  useEffect(() => {
    if (controlloEsterno) setApertoLocale(controlloEsterno.aperto);
  }, [controlloEsterno?.aperto]);

  return (
    <div
      className={`${containerClassName} ${stampaSempreVisibile ? 'print:border-0 print:shadow-none print:overflow-visible' : 'print:hidden'}`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={aperto}
        onClick={toggleAperto}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleAperto();
          }
        }}
        className={`w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left transition cursor-pointer select-none print:hidden ${headerClassName}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {icona && <span className="shrink-0">{icona}</span>}
          <span className="text-xs font-bold uppercase text-slate-800 truncate sm:whitespace-normal">
            {titolo}
          </span>
          {infoTesto && (
            <InfoCardToggle
              aperto={infoAperta}
              onToggle={() => setInfoAperta((v) => !v)}
              ariaLabel={`Info: ${infoTitolo || (typeof titolo === 'string' ? titolo : 'sezione')}`}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {badge}
          {azioniHeaderDestra && (
            <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-2">
              {azioniHeaderDestra}
            </div>
          )}
          <span className="text-slate-600 shrink-0">
            {aperto ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </div>
      </div>

      {infoAperta && infoTesto && (
        <div className="px-4 pb-2.5 pt-1 border-t border-slate-100 bg-slate-50/50 print:hidden">
          <InfoCardBox titolo={infoTitolo} testo={infoTesto} />
        </div>
      )}

      {(aperto || stampaSempreVisibile) && (
        <div
          className={`${bodyClassName} ${!aperto && stampaSempreVisibile ? 'hidden print:block' : ''}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}
