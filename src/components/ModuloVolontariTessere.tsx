import { useState, useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { type AnagraficaEnte, type Socio } from '../types';
import { BRAND } from '../branding';
import {
  HeartHandshake, ShieldAlert, ShieldCheck, Printer,
  QrCode, Search, CheckCircle2, XCircle
} from 'lucide-react';
import { escapeHtml, formatDenominazioneEnte, stampaDocumentoHtml } from '../utils/stampa';
import { oggiLocaleIso } from '../utils/date';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';

interface Props {
  soci: Socio[];
  anagraficaEnte?: AnagraficaEnte | null;
}

export default function ModuloVolontariTessere({ soci, anagraficaEnte }: Props) {
  const oggi = oggiLocaleIso();
  const denominazioneEnte = formatDenominazioneEnte(anagraficaEnte);
  const [tesseraSelezionata, setTesseraSelezionata] = useState<Socio | null>(null);
  const [codiceVerifica, setCodiceVerifica] = useState('');
  const [mostraCessati, setMostraCessati] = useState(false);

  // Tutti i volontari iscritti o cessati (storico D.M. 06/10/2021)
  const tuttiVolontariStorico = useMemo(() => {
    return [...soci]
      .filter((s) => s.isVolontario || Boolean(s.dataCessazioneVolontario))
      .sort((a, b) => a.numeroTessera - b.numeroTessera);
  }, [soci]);

  const volontariAttivi = useMemo(
    () => tuttiVolontariStorico.filter((s) => s.isVolontario && !s.dataCessazioneVolontario && s.stato !== 'cessato'),
    [tuttiVolontariStorico]
  );

  const volontariVisibili = mostraCessati ? tuttiVolontariStorico : volontariAttivi;
  const volontariCessatiCount = Math.max(0, tuttiVolontariStorico.length - volontariAttivi.length);

  const volontariScoperti = volontariAttivi.filter(
    (v) => !v.scadenzaAssicurazioneVolontario || v.scadenzaAssicurazioneVolontario < oggi
  ).length;

  // Verifica stato tessera da codice QR (formato: APS-<numero>-<CF>)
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
    const quotaValida = Boolean(match.scadenzaQuota && match.scadenzaQuota >= oggi);
    const inRegola = match.stato === 'attivo' && quotaValida;
    const polizzaArt18Ok =
      !match.isVolontario ||
      Boolean(
        match.scadenzaAssicurazioneVolontario &&
          match.scadenzaAssicurazioneVolontario >= oggi &&
          !match.dataCessazioneVolontario
      );
    return {
      trovato: true as const,
      socio: match,
      inRegola,
      quotaValida,
      polizzaArt18Ok,
    };
  }, [codiceVerifica, soci, oggi]);

  // Stampa Registro Volontari Vidimabile (D.M. 06/10/2021) — include storico cessati
  const stampaRegistroVolontari = () => {
    const righeHtml = tuttiVolontariStorico
      .map(
        (v, idx) => `
        <tr>
          <td class="pdf-text-center pdf-nowrap">${idx + 1}</td>
          <td class="pdf-nowrap">#${String(v.numeroTessera).padStart(3, '0')}</td>
          <td><strong>${escapeHtml(v.cognome)} ${escapeHtml(v.nome)}</strong>${v.dataCessazioneVolontario ? ` <span style="font-size:8px;color:#64748b;">(Cessato il ${escapeHtml(v.dataCessazioneVolontario)})</span>` : ''}</td>
          <td class="pdf-nowrap">${escapeHtml(v.codiceFiscale || '-')}</td>
          <td>${escapeHtml(v.dataNascita || '-')} (${escapeHtml(v.luogoNascita || '-')})</td>
          <td class="pdf-nowrap">${escapeHtml(v.dataInizioVolontariato || v.dataAmmissione)}</td>
          <td class="pdf-nowrap">${escapeHtml(v.scadenzaAssicurazioneVolontario || 'NON INSERITA')}${v.numeroPolizzaVolontario ? `<br/><span style="font-size:8px;">Pol. ${escapeHtml(v.numeroPolizzaVolontario)}</span>` : ''}</td>
        </tr>
      `
      )
      .join('');

    const corpoHtml = `
      <table>
        <thead>
          <tr>
            <th style="width:6%;" class="pdf-text-center">Progr.</th>
            <th style="width:8%;">Tessera</th>
            <th style="width:22%;">Cognome e Nome</th>
            <th style="width:16%;">Codice Fiscale</th>
            <th style="width:21%;">Data e Luogo Nascita</th>
            <th style="width:11%;">Inizio Attività</th>
            <th style="width:16%;">Polizza Art. 18 (Scad. / N.)</th>
          </tr>
        </thead>
        <tbody>
          ${righeHtml || '<tr><td colspan="7" class="pdf-empty">Nessun volontario iscritto.</td></tr>'}
        </tbody>
      </table>
      <div class="pdf-sign-row">
        <div class="pdf-sign-col">Pagina vidimata ai sensi di legge (D.M. 06/10/2021)</div>
        <div class="pdf-sign-col pdf-sign-right">Il Presidente / Legale Rappresentante<br/><br/>___________________________</div>
      </div>
    `;

    stampaDocumentoHtml('Registro dei Volontari non Occasionali', corpoHtml, {
      orientamento: 'landscape',
      mostraIntestazioneStandard: true,
      sottotitolo: `Tenuto ai sensi dell&apos;art. 17, comma 1, D.Lgs. 117/2017 e D.M. 06/10/2021 · Attivi: <strong>${volontariAttivi.length}</strong> · Storico totale: <strong>${tuttiVolontariStorico.length}</strong>`,
      notaFeq: 'Registro Volontari (Art. 17 c.1 CTS, D.M. 06/10/2021): se tenuto in modalità informatica richiede vidimazione/apposizione esterna di Firma Elettronica Qualificata (FEQ) e marca temporale del Legale Rappresentante. La firma grafica ha valore solo per copia interna.',
    });
  };

  return (
    <div className="space-y-6">
      <GuidaModulo
        titolo="Volontari, Tessere QR & Registro Vidimabile"
        sintesi="Verifica tessere in ingresso, genera tessere digitali CR-80 e stampa il Registro Volontari (Art. 17-18 CTS)."
        punti={[
          {
            titolo: '1. Check-in QR & Validità Quota',
            dettaglio: 'Inserisci numero tessera, Codice Fiscale o payload QR (APS-N-CF) per controllare stato socio, scadenza quota annuale e polizza Art. 18.',
          },
          {
            titolo: '2. Tessera Digitale CR-80',
            dettaglio: 'Seleziona un socio per generare anteprima tessera con codice QR univoco pronta per eventi o condivisione.',
          },
          {
            titolo: '3. Registro Volontari (D.M. 06/10/2021)',
            dettaglio: 'Elenca volontari attivi e cessati (storico obbligatorio). I volontari si abilitano dalla scheda socio nel Libro Soci.',
          },
        ]}
        avvisoNormativo="Art. 17 c.1 e Art. 18 D.Lgs. 117/2017: tutti i volontari non occasionali devono essere assicurati contro infortuni, malattie connesse e responsabilità civile verso terzi. Per il registro digitale vidimabile serve FEQ e marca temporale esterna."
      />

      {/* SEZIONE 1: VERIFICA CHECK-IN TESSERA & GENERATORE QR */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* BOX VERIFICA RAPIDA */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
          <HeaderCardInfo
            infoTitolo="Verifica Validità Tessera"
            infoTesto="Controllo rapido per eventi e assemblee: legge numero tessera, Codice Fiscale o QR (APS-numero-CF) e segnala se socio è attivo, quota in regola e polizza volontari Art. 18 coperta."
          >
            <h3 className="font-bold text-sm uppercase text-slate-800 flex items-center gap-2">
              <QrCode className="w-4 h-4 text-blue-800" /> Verifica Validità Tessera / Check-in Evento
            </h3>
          </HeaderCardInfo>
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-base">
                      {esitoVerifica.socio.cognome} {esitoVerifica.socio.nome} (#
                      {esitoVerifica.socio.numeroTessera})
                    </div>
                    <div className="text-xs mt-0.5">
                      Qualifica: <span className="uppercase font-semibold">{esitoVerifica.socio.qualifica}</span> ·
                      Stato: <span className="uppercase font-semibold">{esitoVerifica.socio.stato}</span> ·
                      Scadenza Quota: <strong>{esitoVerifica.socio.scadenzaQuota || '—'}</strong>
                    </div>
                    {esitoVerifica.socio.isVolontario && (
                      <div className="text-[11px] mt-1">
                        {esitoVerifica.polizzaArt18Ok ? (
                          <span className="text-emerald-700 font-semibold">
                            Polizza Art. 18 attiva fino al {esitoVerifica.socio.scadenzaAssicurazioneVolontario}
                            {esitoVerifica.socio.numeroPolizzaVolontario ? ` (N. ${esitoVerifica.socio.numeroPolizzaVolontario})` : ''}
                          </span>
                        ) : (
                          <span className="text-red-700 font-bold">
                            Attenzione: Polizza volontario Art. 18 mancante, scaduta o cessata
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {esitoVerifica.inRegola ? (
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                      <CheckCircle2 className="w-6 h-6" /> VALIDA
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-bold text-red-700">
                      <XCircle className="w-6 h-6" /> {esitoVerifica.socio.stato !== 'attivo' ? esitoVerifica.socio.stato.toUpperCase() : 'SCADUTA'}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* BOX GENERAZIONE TESSERA CR-80 */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
          <HeaderCardInfo
            infoTitolo="Generatore Tessera CR-80"
            infoTesto="Crea l'anteprima tessera in formato standard CR-80 con QR dinamico contenente numero tessera e Codice Fiscale. La data di validità rispecchia la scadenza quota registrata nel Libro Soci."
          >
            <h3 className="font-bold text-sm uppercase text-slate-800">
              Generatore Tessera Digitale CR-80 con QR
            </h3>
          </HeaderCardInfo>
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
                  {denominazioneEnte}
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
        <HeaderCardInfo
          infoTitolo="Registro Volontari ETS"
          infoTesto="Sincronizzato automaticamente con i soci contrassegnati come volontari nel Libro Soci. Conserva anche i volontari cessati (seleziona 'Mostra cessati') ed esporta il registro orizzontale vidimabile."
        >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <HeartHandshake className="w-5 h-5 text-purple-700" />
              Registro Volontari ETS (Art. 17-18 D.Lgs. 117/2017)
            </h3>
            <p className="text-xs text-slate-500">
              Volontari attivi: <strong>{volontariAttivi.length}</strong>
              {volontariCessatiCount > 0 ? ` · Cessati in storico: ${volontariCessatiCount}` : ''} ·{' '}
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

          <div className="flex flex-wrap items-center gap-2">
            {volontariCessatiCount > 0 && (
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mostraCessati}
                  onChange={(e) => setMostraCessati(e.target.checked)}
                />
                Mostra cessati ({volontariCessatiCount})
              </label>
            )}
            <button
              onClick={stampaRegistroVolontari}
              className="inline-flex items-center gap-2 px-4 py-2 bg-purple-800 hover:bg-purple-700 text-white rounded-lg text-sm font-semibold"
            >
              <Printer className="w-4 h-4" /> Stampa Registro Vidimabile
            </button>
          </div>
        </div>
        </HeaderCardInfo>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                <th className="py-2.5 px-4 font-bold">Tessera</th>
                <th className="py-2.5 px-4 font-bold">Volontario</th>
                <th className="py-2.5 px-4 font-bold">Codice Fiscale</th>
                <th className="py-2.5 px-4 font-bold">Inizio / Cessazione</th>
                <th className="py-2.5 px-4 font-bold">Copertura Assicurativa (Art. 18)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {volontariVisibili.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Nessun volontario attivo. Per aggiungere un volontario, modifica la sua scheda nel Libro Soci e spunta "Iscritto nel Registro Volontari".
                  </td>
                </tr>
              ) : (
                volontariVisibili.map((v) => {
                  const cessato = Boolean(v.dataCessazioneVolontario) || v.stato === 'cessato';
                  const assicurato =
                    !cessato &&
                    Boolean(v.scadenzaAssicurazioneVolontario && v.scadenzaAssicurazioneVolontario >= oggi);
                  return (
                    <tr key={v.id} className={`hover:bg-slate-50 ${cessato ? 'opacity-70 bg-slate-50/60' : ''}`}>
                      <td className="py-2.5 px-4 font-mono font-bold text-purple-900">
                        #{String(v.numeroTessera).padStart(3, '0')}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-800">
                        {v.cognome} {v.nome}
                        {cessato && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold uppercase">
                            Cessato
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                        {v.codiceFiscale || '-'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                        <div>Dal {v.dataInizioVolontariato || v.dataAmmissione}</div>
                        {v.dataCessazioneVolontario && (
                          <div className="text-slate-500">Al {v.dataCessazioneVolontario}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="space-y-1">
                          {cessato ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-300">
                              Storico chiuso
                            </span>
                          ) : assicurato ? (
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
                          {v.numeroPolizzaVolontario && (
                            <div className="text-[11px] font-mono text-slate-500">
                              Polizza n. {v.numeroPolizzaVolontario}
                            </div>
                          )}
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
    </div>
  );
}