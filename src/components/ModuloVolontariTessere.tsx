import { useState, useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { type Socio } from '../types';
import { BRAND } from '../branding';
import {
  HeartHandshake, ShieldAlert, ShieldCheck, Printer,
  QrCode, Search, CheckCircle2, XCircle
} from 'lucide-react';

interface Props {
  soci: Socio[];
}

export default function ModuloVolontariTessere({ soci }: Props) {
  const oggi = new Date().toISOString().split('T')[0];
  const [tesseraSelezionata, setTesseraSelezionata] = useState<Socio | null>(null);
  const [codiceVerifica, setCodiceVerifica] = useState('');

  // Filtra solo i volontari iscritti (Art. 17-18 CTS)
  const volontari = useMemo(() => {
    return [...soci]
      .filter((s) => s.isVolontario)
      .sort((a, b) => a.numeroTessera - b.numeroTessera);
  }, [soci]);

  const volontariScoperti = volontari.filter(
    (v) => !v.scadenzaAssicurazioneVolontario || v.scadenzaAssicurazioneVolontario < oggi
  ).length;

  // Verifica stato tessera da codice QR (formato: APS-TESSERA-<numero>-<CF>)
  const esitoVerifica = useMemo(() => {
    const q = codiceVerifica.trim().toUpperCase();
    if (!q) return null;

    const match = soci.find((s) => {
      const payloadQr = `APS-${s.numeroTessera}-${s.codiceFiscale || s.id.slice(0, 6)}`.toUpperCase();
      return (
        payloadQr === q ||
        String(s.numeroTessera) === q ||
        (s.codiceFiscale && s.codiceFiscale.toUpperCase() === q)
      );
    });

    if (!match) return { trovato: false as const };
    return {
      trovato: true as const,
      socio: match,
      inRegola: match.scadenzaQuota >= oggi
    };
  }, [codiceVerifica, soci, oggi]);

  // Stampa Registro Volontari Vidimabile (D.M. 06/10/2021)
  const stampaRegistroVolontari = () => {
    const w = window.open('', '_blank', 'width=900,height=650');
    if (!w) return;

    const righeHtml = volontari
      .map(
        (v, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>#${String(v.numeroTessera).padStart(3, '0')}</td>
          <td><strong>${v.cognome} ${v.nome}</strong></td>
          <td>${v.codiceFiscale || '-'}</td>
          <td>${v.dataNascita || '-'} (${v.luogoNascita || '-'})</td>
          <td>${v.dataAmmissione}</td>
          <td>${v.scadenzaAssicurazioneVolontario || 'NON INSERITA'}</td>
        </tr>
      `
      )
      .join('');

    w.document.write(`
      <html>
        <head>
          <title>Registro dei Volontari - Art. 17 D.Lgs. 117/2017</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 30px; color: #0f172a; font-size: 12px; }
            h2 { margin: 0 0 4px 0; color: #1e3a8a; }
            p { margin: 0 0 16px 0; color: #475569; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            th, td { border: 1px solid #94a3b8; padding: 7px 8px; text-align: left; }
            th { background: #f1f5f9; text-transform: uppercase; font-size: 11px; }
            .footer { margin-top: 30px; display: flex; justify-content: space-between; font-size: 11px; }
          </style>
        </head>
        <body>
          <h2>${BRAND.nomeEnte} — REGISTRO DEI VOLONTARI NON OCCASIONALI</h2>
          <p>${BRAND.codiceFiscaleEnte ? `C.F. ${BRAND.codiceFiscaleEnte} · ` : ''}
          <p>Tenuto ai sensi dell'art. 17, comma 1, D.Lgs. 117/2017 e D.M. 06/10/2021 · Data stampa: ${oggi}</p>
          <table>
            <thead>
              <tr>
                <th>Progr.</th>
                <th>Tessera</th>
                <th>Cognome e Nome</th>
                <th>Codice Fiscale</th>
                <th>Data e Luogo Nascita</th>
                <th>Inizio Attività</th>
                <th>Scad. Polizza Art. 18</th>
              </tr>
            </thead>
            <tbody>
              ${righeHtml || '<tr><td colspan="7">Nessun volontario iscritto.</td></tr>'}
            </tbody>
          </table>
          <div class="footer">
            <div>Pagina vidimata ai sensi di legge</div>
            <div>Il Presidente / Legale Rappresentante: ___________________________</div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    w.document.close();
  };

  return (
    <div className="space-y-6">
      {/* SEZIONE 1: VERIFICA CHECK-IN TESSERA & GENERATORE QR */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* BOX VERIFICA RAPIDA */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
          <h3 className="font-bold text-sm uppercase text-slate-800 flex items-center gap-2">
            <QrCode className="w-4 h-4 text-blue-800" /> Verifica Validità Tessera / Check-in Evento
          </h3>
          <p className="text-xs text-slate-500">
            Inserisci il numero tessera, il Codice Fiscale oppure leggi il codice QR con un lettore/fotocamera.
          </p>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Es. 1 oppure codice QR (APS-1-RSSMRA...)"
              value={codiceVerifica}
              onChange={(e) => setCodiceVerifica(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
            />
          </div>

          {esitoVerifica && (
            <div
              className={`p-3.5 rounded-lg border text-sm ${
                !esitoVerifica.trovato
                  ? 'bg-slate-100 border-slate-300 text-slate-700'
                  : esitoVerifica.inRegola
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-red-50 border-red-300 text-red-900'
              }`}
            >
              {!esitoVerifica.trovato ? (
                <div className="font-semibold">Nessuna tessera corrispondente trovata nel database.</div>
              ) : (
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-base">
                      {esitoVerifica.socio.cognome} {esitoVerifica.socio.nome} (#
                      {esitoVerifica.socio.numeroTessera})
                    </div>
                    <div className="text-xs mt-0.5">
                      Qualifica: <span className="uppercase font-semibold">{esitoVerifica.socio.qualifica}</span> ·
                      Scadenza Quota: <strong>{esitoVerifica.socio.scadenzaQuota}</strong>
                    </div>
                  </div>
                  {esitoVerifica.inRegola ? (
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                      <CheckCircle2 className="w-6 h-6" /> VALIDA
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-bold text-red-700">
                      <XCircle className="w-6 h-6" /> SCADUTA
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* BOX GENERAZIONE TESSERA CR-80 */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
          <h3 className="font-bold text-sm uppercase text-slate-800">
            Generatore Tessera Digitale CR-80 con QR
          </h3>
          <select
            value={tesseraSelezionata?.id || ''}
            onChange={(e) => {
              const s = soci.find((item) => item.id === e.target.value) || null;
              setTesseraSelezionata(s);
            }}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="">-- Seleziona un socio per generare la tessera --</option>
            {[...soci]
              .sort((a, b) => a.numeroTessera - b.numeroTessera)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  #{String(s.numeroTessera).padStart(3, '0')} - {s.cognome} {s.nome}
                </option>
              ))}
          </select>

          {tesseraSelezionata && (
            <div
              style={{
                background: `linear-gradient(135deg, ${BRAND.colorePrimarioHex} 0%, ${BRAND.coloreSecondarioHex} 100%)`
              }}
              className="text-white p-4 rounded-xl flex items-center justify-between shadow-md"
            >
              <div className="space-y-1">
                <div className="text-[10px] uppercase tracking-widest text-white/80 font-bold">
                  {BRAND.nomeEnte}
                </div>
                <div className="text-lg font-bold">
                  {tesseraSelezionata.cognome} {tesseraSelezionata.nome}
                </div>
                <div className="text-xs font-mono text-white/90">
                  Tessera #{String(tesseraSelezionata.numeroTessera).padStart(3, '0')} · {tesseraSelezionata.qualifica.toUpperCase()}
                </div>
                <div className="text-[11px] text-white/85 pt-1">
                  Validità fino al: <strong>{tesseraSelezionata.scadenzaQuota}</strong>
                </div>
              </div>
              <div className="bg-white p-2 rounded-lg flex flex-col items-center">
                <QRCodeSVG
                  value={`APS-${tesseraSelezionata.numeroTessera}-${
                    tesseraSelezionata.codiceFiscale || tesseraSelezionata.id.slice(0, 6)
                  }`}
                  size={76}
                />
                <span className="text-[9px] font-mono text-slate-800 mt-1 font-bold">
                  APS-{tesseraSelezionata.numeroTessera}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SEZIONE 2: REGISTRO VOLONTARI ETS (ART. 17-18 CTS) */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <HeartHandshake className="w-5 h-5 text-purple-700" />
              Registro Volontari ETS (Art. 17-18 D.Lgs. 117/2017)
            </h3>
            <p className="text-xs text-slate-500">
              Totale volontari iscritti: <strong>{volontari.length}</strong> ·{' '}
              {volontariScoperti > 0 ? (
                <span className="text-red-600 font-bold">
                  Attenzione: {volontariScoperti} volontari con polizza assicurativa scaduta o mancante!
                </span>
              ) : (
                <span className="text-emerald-700 font-semibold">
                  Tutte le coperture assicurative obbligatorie sono attive.
                </span>
              )}
            </p>
          </div>

          <button
            onClick={stampaRegistroVolontari}
            className="inline-flex items-center gap-2 px-4 py-2 bg-purple-800 hover:bg-purple-700 text-white rounded-lg text-sm font-semibold"
          >
            <Printer className="w-4 h-4" /> Stampa Registro Vidimabile
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                <th className="py-2.5 px-4 font-bold">Tessera</th>
                <th className="py-2.5 px-4 font-bold">Volontario</th>
                <th className="py-2.5 px-4 font-bold">Codice Fiscale</th>
                <th className="py-2.5 px-4 font-bold">Copertura Assicurativa (Art. 18)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {volontari.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-400">
                    Nessun volontario attivo. Per aggiungere un volontario, modifica la sua scheda nel Libro Soci e spunta "Iscritto nel Registro Volontari".
                  </td>
                </tr>
              ) : (
                volontari.map((v) => {
                  const assicurato =
                    v.scadenzaAssicurazioneVolontario && v.scadenzaAssicurazioneVolontario >= oggi;
                  return (
                    <tr key={v.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono font-bold text-purple-900">
                        #{String(v.numeroTessera).padStart(3, '0')}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-800">
                        {v.cognome} {v.nome}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                        {v.codiceFiscale || '-'}
                      </td>
                      <td className="py-2.5 px-4">
                        {assicurato ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <ShieldCheck className="w-3.5 h-3.5" /> Attiva fino al {v.scadenzaAssicurazioneVolontario}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                            <ShieldAlert className="w-3.5 h-3.5" />{' '}
                            {v.scadenzaAssicurazioneVolontario
                              ? `Scaduta il ${v.scadenzaAssicurazioneVolontario}`
                              : 'Data polizza mancante'}
                          </span>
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