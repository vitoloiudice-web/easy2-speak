import { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp, Info } from 'lucide-react';

export interface PuntoGuidaModulo {
  titolo: string;
  dettaglio: string;
}

interface Props {
  titolo: string;
  sintesi: string;
  punti: PuntoGuidaModulo[];
  avvisoNormativo?: string;
  apertoInizialmente?: boolean;
}

export function GuidaModulo({
  titolo,
  sintesi,
  punti,
  avvisoNormativo,
  apertoInizialmente = false,
}: Props) {
  const [aperto, setAperto] = useState(apertoInizialmente);

  return (
    <div className="bg-white rounded-xl border border-[#DDE3ED] overflow-hidden print:hidden">
      <button
        type="button"
        onClick={() => setAperto((v) => !v)}
        aria-expanded={aperto}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] transition cursor-pointer"
      >
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#EAF0F8] text-[#1E3A6D] flex items-center justify-center shrink-0">
            <HelpCircle className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900">{titolo}</div>
            <div className="text-xs text-[#526075] truncate">{sintesi}</div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDE3ED] bg-[#F8FAFC] text-[11px] font-semibold text-[#1E3A6D] whitespace-nowrap shrink-0">
          {aperto ? (
            <>
              <span>Chiudi guida</span>
              <ChevronUp className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              <span>Spiegazione semplice</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </span>
      </button>

      {aperto && (
        <div className="px-4 pb-4 pt-2 border-t border-[#DDE3ED] bg-[#F8FAFC] space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {punti.map((p, idx) => (
              <div
                key={`${p.titolo}_${idx}`}
                className="p-3 rounded-lg bg-white border border-[#DDE3ED] space-y-1"
              >
                <div className="text-xs font-bold text-[#1E3A6D]">{p.titolo}</div>
                <p className="text-xs text-[#526075] leading-relaxed">{p.dettaglio}</p>
              </div>
            ))}
          </div>

          {avvisoNormativo && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-[#FEF8E7] border border-[#EBD596] text-xs text-slate-800">
              <Info className="w-4 h-4 text-[#B47B00] shrink-0 mt-0.5" />
              <span>{avvisoNormativo}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
