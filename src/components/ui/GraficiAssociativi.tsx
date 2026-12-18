import { useState } from 'react';

export const PALETTE_RIPOSANTE = {
  blu: '#1E3A6D',
  bluMedio: '#3B5E99',
  bluChiaro: '#6B8EC2',
  verde: '#1B7A54',
  ocra: '#C69214',
  cremisi: '#A62639',
  ardesia: '#64748B',
} as const;

export interface SegmentoGrafico {
  id: string;
  label: string;
  value: number;
  color: string;
  formattedValue?: string;
  hint?: string;
  onClick?: () => void;
}

interface GraficoCiambellaProps {
  titolo: string;
  sottotitolo?: string;
  segmenti: SegmentoGrafico[];
  etichettaCentro?: string;
  valoreCentro?: string;
  messaggioVuoto?: string;
  azioneVuoto?: { label: string; onClick: () => void };
}

export function GraficoCiambella({
  titolo,
  sottotitolo,
  segmenti,
  etichettaCentro = 'Totale',
  valoreCentro,
  messaggioVuoto = 'Nessun dato ancora registrato in questa sezione.',
  azioneVuoto,
}: GraficoCiambellaProps) {
  const [attivoId, setAttivoId] = useState<string | null>(null);

  const segmentiValidi = segmenti.filter((s) => Number.isFinite(s.value) && s.value > 0);
  const totale = segmentiValidi.reduce((acc, s) => acc + s.value, 0);
  const segmentoAttivo = segmentiValidi.find((s) => s.id === attivoId) || null;

  const raggio = 44;
  const circonferenza = 2 * Math.PI * raggio;
  let offsetAccumulato = 0;

  return (
    <div className="bg-white rounded-xl border border-[#DDE3ED] p-4 sm:p-5 flex flex-col justify-between gap-4">
      <div>
        <h3 className="text-sm font-bold text-slate-900">{titolo}</h3>
        {sottotitolo && <p className="text-xs text-[#526075] mt-0.5">{sottotitolo}</p>}
      </div>

      {totale <= 0 ? (
        <div className="py-5 px-3 rounded-lg bg-[#F8FAFC] border border-[#DDE3ED] text-center space-y-2">
          <p className="text-xs text-[#526075]">{messaggioVuoto}</p>
          {azioneVuoto && (
            <button
              type="button"
              onClick={azioneVuoto.onClick}
              className="text-xs font-semibold text-[#1E3A6D] hover:underline cursor-pointer"
            >
              {azioneVuoto.label} →
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5">
          <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" role="img" aria-label={titolo}>
              <circle
                cx="60"
                cy="60"
                r={raggio}
                fill="none"
                stroke="#EEF2F7"
                strokeWidth="14"
              />
              {segmentiValidi.map((seg) => {
                const frazione = seg.value / totale;
                const lunghezzaArco = frazione * circonferenza;
                const offsetCorrente = offsetAccumulato;
                offsetAccumulato += lunghezzaArco;
                const isEvidenziato = !attivoId || attivoId === seg.id;

                return (
                  <circle
                    key={seg.id}
                    cx="60"
                    cy="60"
                    r={raggio}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={attivoId === seg.id ? 16 : 14}
                    strokeDasharray={`${lunghezzaArco} ${circonferenza - lunghezzaArco}`}
                    strokeDashoffset={-offsetCorrente}
                    opacity={isEvidenziato ? 1 : 0.35}
                    className="cursor-pointer transition-opacity duration-150"
                    onMouseEnter={() => setAttivoId(seg.id)}
                    onMouseLeave={() => setAttivoId(null)}
                    onClick={() => {
                      setAttivoId((prev) => (prev === seg.id ? null : seg.id));
                      seg.onClick?.();
                    }}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
              <span className="text-[10px] font-semibold text-[#526075] truncate max-w-[76px]">
                {segmentoAttivo ? segmentoAttivo.label : etichettaCentro}
              </span>
              <span className="text-xs font-bold font-mono tabular-nums text-slate-900 truncate max-w-[82px] mt-0.5">
                {segmentoAttivo
                  ? segmentoAttivo.formattedValue ?? String(segmentoAttivo.value)
                  : valoreCentro ?? String(totale)}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-1.5">
            {segmenti.map((seg) => {
              const pct = totale > 0 ? Math.round((seg.value / totale) * 100) : 0;
              const isAttivo = attivoId === seg.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onMouseEnter={() => setAttivoId(seg.id)}
                  onMouseLeave={() => setAttivoId(null)}
                  onClick={() => {
                    setAttivoId((prev) => (prev === seg.id ? null : seg.id));
                    seg.onClick?.();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs transition cursor-pointer ${
                    isAttivo ? 'bg-[#EEF2F8]' : 'hover:bg-[#F8FAFC]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: seg.color }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-slate-700 truncate">{seg.label}</span>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap shrink-0">
                    {seg.formattedValue ?? seg.value}{' '}
                    <span className="text-[11px] font-normal text-[#526075]">({pct}%)</span>
                  </span>
                </button>
              );
            })}
            {segmentoAttivo?.hint && (
              <div className="text-[11px] text-[#526075] pt-1 px-2.5">{segmentoAttivo.hint}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface BarraDistribuzioneProps {
  titolo: string;
  sottotitolo?: string;
  segmenti: SegmentoGrafico[];
  valoreTotaleLabel?: string;
}

export function BarraDistribuzione({
  titolo,
  sottotitolo,
  segmenti,
  valoreTotaleLabel,
}: BarraDistribuzioneProps) {
  const [attivoId, setAttivoId] = useState<string | null>(null);
  const totale = segmenti.reduce((acc, s) => acc + (s.value > 0 ? s.value : 0), 0);

  return (
    <div className="bg-white rounded-xl border border-[#DDE3ED] p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{titolo}</h3>
          {sottotitolo && <p className="text-xs text-[#526075] mt-0.5">{sottotitolo}</p>}
        </div>
        {valoreTotaleLabel && (
          <span className="text-xs font-mono tabular-nums font-bold text-[#1E3A6D]">
            {valoreTotaleLabel}
          </span>
        )}
      </div>

      <div className="w-full h-3 bg-[#EEF2F7] rounded-full overflow-hidden flex">
        {totale > 0 ? (
          segmenti
            .filter((s) => s.value > 0)
            .map((seg) => {
              const pct = (seg.value / totale) * 100;
              const isOff = attivoId !== null && attivoId !== seg.id;
              return (
                <div
                  key={seg.id}
                  style={{ width: `${pct}%`, backgroundColor: seg.color }}
                  className={`h-full transition-opacity duration-150 ${
                    isOff ? 'opacity-35' : 'opacity-100'
                  }`}
                  title={`${seg.label}: ${seg.formattedValue ?? seg.value} (${Math.round(pct)}%)`}
                  onMouseEnter={() => setAttivoId(seg.id)}
                  onMouseLeave={() => setAttivoId(null)}
                />
              );
            })
        ) : (
          <div className="h-full w-full bg-[#EEF2F7]" />
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
        {segmenti.map((seg) => {
          const pct = totale > 0 ? Math.round((seg.value / totale) * 100) : 0;
          return (
            <button
              key={seg.id}
              type="button"
              onMouseEnter={() => setAttivoId(seg.id)}
              onMouseLeave={() => setAttivoId(null)}
              onClick={seg.onClick}
              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left transition ${
                attivoId === seg.id
                  ? 'border-[#1E3A6D]/40 bg-[#EAF0F8]/60'
                  : 'border-[#DDE3ED] bg-[#F8FAFC]'
              } ${seg.onClick ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: seg.color }}
                  aria-hidden="true"
                />
                <span className="text-slate-700 font-medium truncate">{seg.label}</span>
              </span>
              <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                {seg.formattedValue ?? seg.value}
                <span className="text-[11px] font-normal text-[#526075] ml-1">({pct}%)</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface RigaBarraConfronto {
  id: string;
  label: string;
  valore: number;
  formattedValue: string;
  color: string;
  nota?: string;
}

export function GraficoBarreConfronto({
  titolo,
  sottotitolo,
  righe,
}: {
  titolo: string;
  sottotitolo?: string;
  righe: RigaBarraConfronto[];
}) {
  const maxVal = Math.max(...righe.map((r) => Math.max(0, r.valore)), 1);

  return (
    <div className="bg-white rounded-xl border border-[#DDE3ED] p-4 sm:p-5 space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">{titolo}</h3>
        {sottotitolo && <p className="text-xs text-[#526075] mt-0.5">{sottotitolo}</p>}
      </div>

      <div className="space-y-2.5">
        {righe.map((r) => {
          const pct = Math.max(r.valore > 0 ? 4 : 0, Math.min(100, Math.round((r.valore / maxVal) * 100)));
          return (
            <div key={r.id} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-slate-700">{r.label}</span>
                <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                  {r.formattedValue}
                </span>
              </div>
              <div className="w-full h-2.5 bg-[#EEF2F7] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${pct}%`, backgroundColor: r.color }}
                />
              </div>
              {r.nota && <p className="text-[11px] text-[#526075]">{r.nota}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
