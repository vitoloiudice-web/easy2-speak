import { useState, useMemo } from 'react';
import { BRAND } from '../branding';
import { type VoceAlboProtocollo } from '../types';
import { BookMarked, Search, Printer, AlertTriangle } from 'lucide-react';

interface Props {
  voci: VoceAlboProtocollo[];
}

export default function ModuloAlboProtocollo({ voci }: Props) {
  const [filtroArea, setFiltroArea] = useState<'tutte' | VoceAlboProtocollo['area']>('tutte');
  const [ricerca, setRicerca] = useState('');

  // Rileva eventuali numeri di protocollo duplicati per controllo deterministico
  const protocolliDuplicati = useMemo(() => {
    const conteggio: Record<string, number> = {};
    for (const v of voci) {
      if (!v.protocollo) continue;
      const chiave = v.protocollo.trim().toUpperCase();
      conteggio[chiave] = (conteggio[chiave] || 0) + 1;
    }
    return new Set(
      Object.entries(conteggio)
        .filter(([, count]) => count > 1)
        .map(([codice]) => codice)
    );
  }, [voci]);

  const vociFiltrate = useMemo(() => {
    const q = ricerca.trim().toLowerCase();
    return voci.filter((v) => {
      if (filtroArea !== 'tutte' && v.area !== filtroArea) return false;
      if (!q) return true;
      return (
        v.protocollo.toLowerCase().includes(q) ||
        v.tipologia.toLowerCase().includes(q) ||
        v.oggetto.toLowerCase().includes(q) ||
        (v.soggettoRiferimento && v.soggettoRiferimento.toLowerCase().includes(q))
      );
    });
  }, [voci, filtroArea, ricerca]);

  const stampaRegistroAlbo = () => {
    const w = window.open('', '_blank', 'width=950,height=650');
    if (!w) return;

    const righe = vociFiltrate
      .map(
        (v) => `
        <tr>
          <td><strong>${v.protocollo}</strong></td>
          <td>${v.data}</td>
          <td>${v.area}</td>
          <td>${v.tipologia}</td>
          <td>${v.oggetto}</td>
          <td>${v.soggettoRiferimento || '-'}</td>
        </tr>
      `
      )
      .join('');

    w.document.write(`
      <html>
        <head>
          <title>Albo e Protocollo Atti - ${BRAND.nomeEnte}</title>
          <style>
            @page { size: A4 landscape; margin: 15mm; }
            body { font-family: Arial, sans-serif; color: #0f172a; font-size: 11px; }
            h1 { font-size: 15px; margin: 0 0 4px 0; color: ${BRAND.colorePrimarioHex}; }
            p { margin: 0 0 12px 0; color: #475569; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #94a3b8; padding: 6px 8px; text-align: left; }
            th { background: #f1f5f9; text-transform: uppercase; font-size: 10px; }
          </style>
        </head>
        <body>
          <h1>${BRAND.nomeEnte} — ALBO E REGISTRO PROTOCOLLO ATTI</h1>
          <p>Voci elencate: ${vociFiltrate.length} · Area: ${filtroArea}</p>
          <table>
            <thead>
              <tr>
                <th>Protocollo</th>
                <th>Data</th>
                <th>Area</th>
                <th>Tipologia Atto</th>
                <th>Oggetto</th>
                <th>Riferimento</th>
              </tr>
            </thead>
            <tbody>${righe || '<tr><td colspan="6">Nessun atto protocollato.</td></tr>'}</tbody>
          </table>
          <script>window.print();</script>
        </body>
      </html>
    `);
    w.document.close();
  };

  return (
    <div className="space-y-5">
      <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm uppercase text-slate-800 flex items-center gap-2">
              <BookMarked className="w-4 h-4" style={{ color: BRAND.colorePrimarioHex }} />
              Albo e Protocollo Atti
            </h3>
            <p className="text-xs text-slate-500">
              Registro unificato degli atti protocollati ({voci.length} atti totali).
            </p>
          </div>

          <button
            type="button"
            onClick={stampaRegistroAlbo}
            style={{ backgroundColor: BRAND.colorePrimarioHex }}
            className="inline-flex items-center gap-1.5 px-4 py-2 hover:opacity-95 text-white rounded-lg text-xs font-semibold"
          >
            <Printer className="w-4 h-4" /> Stampa Registro Albo
          </button>
        </div>

        {protocolliDuplicati.size > 0 && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Rilevati protocolli duplicati: <strong>{Array.from(protocolliDuplicati).join(', ')}</strong>. Verifica i relativi atti per mantenere univoca la numerazione.
            </span>
          </div>
        )}

        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cerca protocollo, tipologia, oggetto o soggetto..."
              value={ricerca}
              onChange={(e) => setRicerca(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>

          <select
            value={filtroArea}
            onChange={(e) => setFiltroArea(e.target.value as any)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="tutte">Tutte le aree</option>
            <option value="Assemblea">Assemblea Soci</option>
            <option value="Consiglio Direttivo">Consiglio Direttivo</option>
            <option value="Presidenza">Presidenza</option>
            <option value="Cariche">Cariche</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                <th className="py-2.5 px-4 font-bold">Protocollo</th>
                <th className="py-2.5 px-4 font-bold">Data</th>
                <th className="py-2.5 px-4 font-bold">Area</th>
                <th className="py-2.5 px-4 font-bold">Atto & Oggetto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {vociFiltrate.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-400">
                    Nessun atto presente nell'Albo / Protocollo.
                  </td>
                </tr>
              ) : (
                vociFiltrate.map((v) => {
                  const isDup = protocolliDuplicati.has(v.protocollo.trim().toUpperCase());
                  return (
                    <tr key={v.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs font-bold whitespace-nowrap">
                        <span className={isDup ? 'text-amber-800 bg-amber-100 px-2 py-0.5 rounded' : 'text-slate-900'}>
                          {v.protocollo}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{v.data}</td>
                      <td className="py-3 px-4 text-xs font-semibold text-slate-700 whitespace-nowrap">{v.area}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 text-xs uppercase">{v.tipologia}</div>
                        <div className="text-sm text-slate-800 mt-0.5">{v.oggetto}</div>
                        {v.soggettoRiferimento && (
                          <div className="text-xs text-slate-500 mt-0.5">{v.soggettoRiferimento}</div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}