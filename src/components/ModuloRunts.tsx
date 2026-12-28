import { useState, useMemo, useEffect } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  type AnagraficaEnte,
  type ErogazioneNatura,
  type FatturaTesoriere,
  type MovimentoPrimaNota,
  type PreventivoRunts,
  type RapportoIstituzionale,
  type RicevutaFiscale,
  type RiservaAccantonamento,
  type Socio,
  VOCI_RUNTS_ENTRATE,
  VOCI_RUNTS_USCITE,
} from '../types';
import { BRAND } from '../branding';
import {
  ETICHETTE_TIPOLOGIA_RISERVA,
  calcolaBilancioRunts,
  calcolaCreditiDebitiApertiAl31Dic,
  calcolaIndicatoriFiscali2026,
  calcolaRiepilogo5x1000,
  calcolaRiepilogoTagProgetto,
  calcolaSoglieLegge104,
  calcolaTestAttivitaDiverseArt6,
} from '../utils/contabilita';
import { annoLocale, formatEuro } from '../utils/date';
import { SOGLIA_TRASPARENZA_L124, calcolaTrasparenzaLegge124 } from '../utils/rapporti';
import {
  formatDenominazioneEnte,
  formatIndirizzoSedeLegale,
  stampaPaginaCorrente,
} from '../utils/stampa';
import { scaricaPdfModelloD } from '../utils/pdfModelloD';
import {
  FileCheck2,
  ArrowLeftRight,
  Vault,
  CalendarClock,
  Landmark,
  Building2,
  Scale,
  Tag,
  HeartHandshake,
  Save,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { BarraDistribuzione, PALETTE_RIPOSANTE } from './ui/GraficiAssociativi';
import { GuidaModulo } from './ui/GuidaModulo';
import { CardComprimibileInfo } from './ui/CardComprimibileInfo';
import { BottoneStampa } from './ui/BottoneStampa';
import { useDialog } from './DialogProvider';
import SezioneRicevuteRunts from './SezioneRicevuteRunts';

const CARD_RUNTS_KEYS = [
  'modelloD',
  'riconciliazione',
  'riserve',
  'creditiDebiti',
  'ibanL124',
  'art6',
  'riforma2026',
  'legge104',
  'checklist',
  'cinquePerMille',
  'progetti',
  'preventivo',
  'ricevute',
] as const;
type CardRuntsKey = (typeof CARD_RUNTS_KEYS)[number];

const STATO_INIZIALE_CARD_CHIUSE: Record<CardRuntsKey, boolean> = {
  modelloD: false,
  riconciliazione: false,
  riserve: false,
  creditiDebiti: false,
  ibanL124: false,
  art6: false,
  riforma2026: false,
  legge104: false,
  checklist: false,
  cinquePerMille: false,
  progetti: false,
  preventivo: false,
  ricevute: false,
};

interface Props {
  movimenti: MovimentoPrimaNota[];
  accantonamenti?: RiservaAccantonamento[];
  fatture?: FatturaTesoriere[];
  rapporti?: RapportoIstituzionale[];
  preventivi?: PreventivoRunts[];
  ricevuteFiscali?: RicevutaFiscale[];
  erogazioniNatura?: ErogazioneNatura[];
  soci: Socio[];
  anagraficaEnte?: AnagraficaEnte | null;
}

export default function ModuloRunts({
  movimenti,
  accantonamenti = [],
  fatture = [],
  rapporti = [],
  preventivi = [],
  ricevuteFiscali = [],
  erogazioniNatura = [],
  soci,
  anagraficaEnte = null,
}: Props) {
  const { notifica } = useDialog();
  const annoCorrente = annoLocale();
  const [annoBilancio, setAnnoBilancio] = useState(annoCorrente);
  const [nomeAssociazione, setNomeAssociazione] = useState(anagraficaEnte?.denominazione || BRAND.nomeEnte);
  const [cfAssociazione, setCfAssociazione] = useState(
    anagraficaEnte?.codiceFiscale || BRAND.codiceFiscaleEnte
  );
  const [generazionePdfInCorso, setGenerazionePdfInCorso] = useState(false);

  useEffect(() => {
    if (!anagraficaEnte) return;
    setNomeAssociazione(anagraficaEnte.denominazione || BRAND.nomeEnte);
    setCfAssociazione(anagraficaEnte.codiceFiscale || BRAND.codiceFiscaleEnte || '');
  }, [anagraficaEnte]);

  const denominazioneStampa = formatDenominazioneEnte(anagraficaEnte, nomeAssociazione);
  const sedeLegaleStampa = formatIndirizzoSedeLegale(anagraficaEnte);
  const cfStampa = (cfAssociazione || anagraficaEnte?.codiceFiscale || BRAND.codiceFiscaleEnte || '').trim();
  const pivaStampa = (anagraficaEnte?.partitaIva || '').trim();
  const repRuntsStampa = (anagraficaEnte?.numeroRepertorioRunts || '').trim();
  const emailStampa = (anagraficaEnte?.email || '').trim();
  const telStampa = (anagraficaEnte?.telefono || '').trim();
  const hasDatiSociali = Boolean(cfStampa || pivaStampa || sedeLegaleStampa || emailStampa || telStampa || (anagraficaEnte?.iscrittaRunts && repRuntsStampa));

  const anniDisponibili = useMemo(() => {
    const s = new Set<string>([annoCorrente, String(Number(annoCorrente) - 1)]);
    for (const m of movimenti) {
      if (m.data && m.data.length >= 4) s.add(m.data.slice(0, 4));
    }
    for (const a of accantonamenti) {
      if (a.dataCostituzione && a.dataCostituzione.length >= 4) s.add(a.dataCostituzione.slice(0, 4));
    }
    for (const f of fatture) {
      if (f.dataEmissione && f.dataEmissione.length >= 4) s.add(f.dataEmissione.slice(0, 4));
    }
    for (const r of ricevuteFiscali) {
      if (r.anno) s.add(String(r.anno));
      else if (r.dataOperazione && r.dataOperazione.length >= 4) s.add(r.dataOperazione.slice(0, 4));
    }
    for (const e of erogazioniNatura) {
      if (e.data && e.data.length >= 4) s.add(e.data.slice(0, 4));
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [movimenti, accantonamenti, fatture, ricevuteFiscali, erogazioniNatura, annoCorrente]);

  // Aggregazione deterministica Modello D RUNTS (esclude giroconti interni e non altera totali con accantonamenti)
  const bilancioRunts = useMemo(
    () => calcolaBilancioRunts(movimenti, accantonamenti, annoBilancio),
    [movimenti, accantonamenti, annoBilancio]
  );

  // Riconciliazione informativa crediti/debiti aperti al 31/12 (principio di cassa: zero impatto su Modello D)
  const creditiDebiti31Dic = useMemo(
    () => calcolaCreditiDebitiApertiAl31Dic(fatture, movimenti, annoBilancio),
    [fatture, movimenti, annoBilancio]
  );

  // Conti correnti bancari attivi e Trasparenza Contributi Pubblici L. 124/2017 (solo informativo, fuori totali Modello D)
  const contiCorrentiAttivi = useMemo(
    () => rapporti.filter((r) => r.categoria === 'banca' && r.stato !== 'chiuso'),
    [rapporti]
  );
  const trasparenzaL124 = useMemo(
    () => calcolaTrasparenzaLegge124(rapporti, movimenti, annoBilancio),
    [rapporti, movimenti, annoBilancio]
  );

  const [cardAperte, setCardAperte] = useState<Record<CardRuntsKey, boolean>>(
    STATO_INIZIALE_CARD_CHIUSE
  );
  const toggleCard = (k: CardRuntsKey) =>
    setCardAperte((prev) => ({ ...prev, [k]: !prev[k] }));
  const impostaTutteCard = (val: boolean) => {
    const next = {} as Record<CardRuntsKey, boolean>;
    for (const k of CARD_RUNTS_KEYS) next[k] = val;
    setCardAperte(next);
  };
  const tutteAperte = CARD_RUNTS_KEYS.every((k) => cardAperte[k]);
  const controlloCard = (k: CardRuntsKey) => ({
    aperto: cardAperte[k],
    onToggle: () => toggleCard(k),
  });
  const mostraPreventivo = cardAperte.preventivo;
  const [budgetEntrate, setBudgetEntrate] = useState<Record<string, string>>({});
  const [budgetUscite, setBudgetUscite] = useState<Record<string, string>>({});
  const [salvaBudgetInCorso, setSalvaBudgetInCorso] = useState(false);

  const preventivoAnno = useMemo(
    () => preventivi.find((p) => p.anno === annoBilancio || p.id === `prev_${annoBilancio}`),
    [preventivi, annoBilancio]
  );

  useEffect(() => {
    const eMap: Record<string, string> = {};
    const uMap: Record<string, string> = {};
    for (const v of VOCI_RUNTS_ENTRATE) {
      const val = preventivoAnno?.entratePreviste?.[v.codice];
      if (val !== undefined && val !== 0) eMap[v.codice] = String(val);
    }
    for (const v of VOCI_RUNTS_USCITE) {
      const val = preventivoAnno?.uscitePreviste?.[v.codice];
      if (val !== undefined && val !== 0) uMap[v.codice] = String(val);
    }
    setBudgetEntrate(eMap);
    setBudgetUscite(uMap);
  }, [preventivoAnno, annoBilancio]);

  const salvaPreventivo = async () => {
    setSalvaBudgetInCorso(true);
    try {
      const entratePreviste: Record<string, number> = {};
      const uscitePreviste: Record<string, number> = {};
      for (const v of VOCI_RUNTS_ENTRATE) {
        const num = parseFloat((budgetEntrate[v.codice] || '').replace(',', '.'));
        if (Number.isFinite(num) && num >= 0) entratePreviste[v.codice] = Number(num.toFixed(2));
      }
      for (const v of VOCI_RUNTS_USCITE) {
        const num = parseFloat((budgetUscite[v.codice] || '').replace(',', '.'));
        if (Number.isFinite(num) && num >= 0) uscitePreviste[v.codice] = Number(num.toFixed(2));
      }
      await setDoc(doc(db, 'preventivi_runts', `prev_${annoBilancio}`), {
        anno: annoBilancio,
        entratePreviste,
        uscitePreviste,
        aggiornatoIl: new Date().toISOString(),
      });
      notifica(`Preventivo Modello D ${annoBilancio} salvato.`, 'success');
    } catch (err: any) {
      notifica(err?.message || 'Errore salvataggio preventivo.', 'error');
    } finally {
      setSalvaBudgetInCorso(false);
    }
  };

  // Test secondarietà Art. 6 CTS (DM 107/2021)
  const testArt6 = useMemo(
    () => calcolaTestAttivitaDiverseArt6(bilancioRunts, annoBilancio),
    [bilancioRunts, annoBilancio]
  );

  // Riforma Fiscale ETS 2026 (Art. 79 / Art. 86 CTS) & Soglie L. 104/2024 (Art. 13/30/31)
  const indicatoriFiscali2026 = useMemo(
    () => calcolaIndicatoriFiscali2026(bilancioRunts, annoBilancio),
    [bilancioRunts, annoBilancio]
  );
  const soglieLegge104 = useMemo(
    () => calcolaSoglieLegge104(bilancioRunts, anagraficaEnte, annoBilancio),
    [bilancioRunts, anagraficaEnte, annoBilancio]
  );
  const esercizioChiuso = Boolean(anagraficaEnte?.eserciziChiusi?.includes(annoBilancio));

  // Riepilogo 5x1000 & progetti per tagProgetto (Sprint 24)
  const riepilogo5x1000 = useMemo(
    () => calcolaRiepilogo5x1000(movimenti, accantonamenti),
    [movimenti, accantonamenti]
  );
  const riepilogoProgetti = useMemo(
    () => calcolaRiepilogoTagProgetto(movimenti, annoBilancio),
    [movimenti, annoBilancio]
  );

  const totPrevEntrate = useMemo(
    () =>
      Object.values(budgetEntrate).reduce((acc, val) => {
        const n = parseFloat((val || '').replace(',', '.'));
        return acc + (Number.isFinite(n) ? n : 0);
      }, 0),
    [budgetEntrate]
  );
  const totPrevUscite = useMemo(
    () =>
      Object.values(budgetUscite).reduce((acc, val) => {
        const n = parseFloat((val || '').replace(',', '.'));
        return acc + (Number.isFinite(n) ? n : 0);
      }, 0),
    [budgetUscite]
  );

  const saldiFine = bilancioRunts.saldiFineEsercizio;

  return (
    <div className="space-y-6">
      <GuidaModulo
        titolo="Guida Rapida Rendiconto per Cassa (Modello D RUNTS)"
        sintesi="Spiegazione semplice delle sezioni D.M. 05/03/2020, crediti al 31/12 e L. 124/2017"
        punti={[
          {
            titolo: 'Principio di Cassa Puro',
            dettaglio:
              'Il Modello D include solo entrate e uscite pagate o incassate nell’anno scelto. Giroconti e riserve vincolate non alterano i totali.',
          },
          {
            titolo: 'Crediti e Debiti al 31/12',
            dettaglio:
              'Le fatture fiscali non ancora saldate entro il 31/12 compaiono nel riquadro azzurro informativo a calce (le Pro-Forma restano escluse).',
          },
          {
            titolo: 'Ricevute Art. 83 & L. 124/2017',
            dettaglio:
              'Puoi stampare le ricevute fiscali per erogazioni tracciabili e verificare se i contributi da Enti Pubblici superano i 10.000 €/anno.',
          },
        ]}
      />

      {/* INTESTAZIONE E SELETTORE ANNO BILANCIO */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col md:flex-row gap-3 justify-between items-start md:items-center print:hidden">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 w-full md:w-auto flex-1">
          <input
            type="text"
            value={nomeAssociazione}
            onChange={(e) => setNomeAssociazione(e.target.value)}
            placeholder="Denominazione Ente APS"
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-semibold"
          />
          <input
            type="text"
            value={cfAssociazione}
            onChange={(e) => setCfAssociazione(e.target.value.toUpperCase())}
            placeholder="Codice Fiscale Ente"
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-mono uppercase"
          />
          <select
            value={annoBilancio}
            onChange={(e) => setAnnoBilancio(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white font-bold"
          >
            {anniDisponibili.map((a) => (
              <option key={a} value={a}>
                Esercizio {a}{anagraficaEnte?.eserciziChiusi?.includes(a) ? ' (Chiuso)' : ''}
              </option>
            ))}
          </select>
        </div>

        <BottoneStampa
          size="md"
          disabled={generazionePdfInCorso}
          onClick={async () => {
            if (generazionePdfInCorso) return;
            setGenerazionePdfInCorso(true);
            try {
              const movimentiAnno = movimenti.filter((m) => (m.data || '').startsWith(annoBilancio));
              await scaricaPdfModelloD({
                annoBilancio,
                nomeAssociazione,
                cfAssociazione,
                anagraficaEnte,
                bilancioRunts,
                creditiDebiti31Dic,
                contiCorrentiAttivi,
                trasparenzaL124,
                testArt6,
                indicatoriFiscali2026,
                soglieLegge104,
                movimentiAnno,
                nomeFilePdf: `Rendiconto_${annoBilancio}.pdf`,
              });
              notifica(`PDF Rendiconto ${annoBilancio} scaricato.`, 'success');
            } catch (err) {
              console.error('[E2S PDF Modello D] Fallback stampa pagina:', err);
              stampaPaginaCorrente({ orientamento: 'portrait', nomeEnte: nomeAssociazione });
            } finally {
              setGenerazionePdfInCorso(false);
            }
          }}
          title={
            generazionePdfInCorso
              ? 'Generazione PDF in corso...'
              : `Stampa Rendiconto_${annoBilancio}.pdf (A4 verticale)`
          }
        />
      </div>

      {esercizioChiuso && (
        <div className="p-3 rounded-xl bg-slate-100 border border-slate-300 text-xs text-slate-700 flex items-center justify-between print:hidden">
          <span>
            <strong>Esercizio {annoBilancio} chiuso/approvato:</strong> i movimenti in Prima Nota di questo anno sono protetti da avviso di modifica (configurabile in Anagrafica Ente).
          </span>
        </div>
      )}

      <div className="print:hidden space-y-4">
        <BarraDistribuzione
          titolo={`Equilibrio per Cassa Esercizio ${annoBilancio}`}
          sottotitolo="Rapporto visivo tra Entrate e Uscite reali di Modello D (esclusi giroconti interni)"
          valoreTotaleLabel={`Avanzo / Disavanzo: ${formatEuro(bilancioRunts.avanzo)}`}
          segmenti={[
            {
              id: 'entrate-runts',
              label: 'Totale Entrate Modello D',
              value: bilancioRunts.totEntrate,
              color: PALETTE_RIPOSANTE.verde,
              formattedValue: formatEuro(bilancioRunts.totEntrate),
            },
            {
              id: 'uscite-runts',
              label: 'Totale Uscite Modello D',
              value: bilancioRunts.totUscite,
              color: PALETTE_RIPOSANTE.cremisi,
              formattedValue: formatEuro(bilancioRunts.totUscite),
            },
          ]}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-xs text-[#526075]">
            Tutte le card sotto sono comprimibili (clicca il titolo o la freccetta; icona <strong>i</strong> per spiegazione rapida).
          </span>
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => impostaTutteCard(!tutteAperte)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#C8D6EA] bg-white hover:bg-[#EAF0F8] text-[#1E3A6D] font-semibold cursor-pointer"
            >
              {tutteAperte ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" /> Comprimi tutto
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" /> Espandi tutto
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* LIVELLO A — RENDICONTO & SITUAZIONE CASSA */}
      <div className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
            A. Rendiconto &amp; Situazione Cassa
          </span>
          <span className="text-[11px] text-slate-500">Modello D, riconciliazione, riserve e partite aperte 31/12</span>
        </div>

      {/* PROSPETTO RENDICONTO PER CASSA MODELLO D RUNTS */}
      <CardComprimibileInfo
        titolo={`Rendiconto per Cassa (Modello D — D.M. 05/03/2020) · ${annoBilancio}`}
        icona={<FileCheck2 className="w-4 h-4 text-[#1E3A6D]" />}
        badge={
          <span
            className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${
              bilancioRunts.avanzo >= 0
                ? 'bg-[#EDF7F2] text-[#1B7A54] border-[#C6E5D6]'
                : 'bg-[#FDF0F2] text-[#A62639] border-[#F2C6CD]'
            }`}
          >
            Avanzo/Disav.: {formatEuro(bilancioRunts.avanzo)}
          </span>
        }
        infoTitolo="Modello D RUNTS (D.M. 05/03/2020)"
        infoTesto="Riepilogo ufficiale per cassa: considera solo entrate effettivamente incassate e uscite effettivamente pagate nell'esercizio. Giroconti interni, riserve vincolate ed erogazioni in natura restano esclusi dai totali."
        controlloEsterno={controlloCard('modelloD')}
        stampaSempreVisibile
        containerClassName="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
        headerClassName="bg-white hover:bg-slate-50"
        bodyClassName="p-5 border-t border-slate-200 space-y-5 print:border-0 print:p-0"
      >
        {/* TESTATA ISTITUZIONALE A 3 COLONNE DEDICATA ALLA STAMPA PDF */}
        <div className="hidden print:grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.15fr)_auto] items-center gap-3 border-b-2 border-[#012169] pb-2.5 mb-3 print-avoid-break">
          <div className="flex items-start gap-2.5 min-w-0">
            <img src={BRAND.logoUrl} alt={denominazioneStampa} className="h-10 w-auto object-contain shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-[11.5px] text-[#012169] leading-tight">
                <strong>{denominazioneStampa}</strong>
              </div>
              <div className="text-[7.5px] text-slate-600 leading-[1.32] mt-0.5 break-words">
                {(cfStampa || pivaStampa) && (
                  <div>
                    {[
                      cfStampa ? `C.F.: ${cfStampa}` : '',
                      pivaStampa ? `P.IVA: ${pivaStampa}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                {anagraficaEnte?.iscrittaRunts && repRuntsStampa && (
                  <div>RUNTS rep.: {repRuntsStampa}</div>
                )}
                {sedeLegaleStampa && <div>Sede legale: {sedeLegaleStampa}</div>}
                {(emailStampa || telStampa) && (
                  <div>
                    {[emailStampa, telStampa ? `Tel. ${telStampa}` : ''].filter(Boolean).join(' · ')}
                  </div>
                )}
                {!hasDatiSociali && (
                  <div className="italic text-slate-400">Dati sociali da completare in Anagrafica Ente</div>
                )}
              </div>
            </div>
          </div>
          <div className="text-center min-w-0 px-1">
            <div className="text-[12px] font-bold uppercase text-[#1E3A6D] leading-tight">
              <div>Rendiconto per Cassa</div>
              <div className="text-[10px] mt-0.5">(Modello D — D.M. 05/03/2020)</div>
            </div>
            <div className="text-[8.5px] text-slate-600 mt-0.5">
              Esercizio Finanziario <strong>{annoBilancio}</strong> · Riclassificazione automatica
            </div>
          </div>
          <div className="text-right shrink-0 text-[8.5px] text-slate-600 leading-snug whitespace-nowrap">
            <div>
              Fonte: <strong className="text-[#012169]">{BRAND.nomeApp}</strong>
            </div>
          </div>
        </div>

        <div className="border-b border-slate-200 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 print:hidden">
          <div>
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-blue-900" />
              Rendiconto per Cassa (Modello D — D.M. 05/03/2020)
            </h3>
            <p className="text-xs text-slate-500">
              <strong className="text-slate-800">{denominazioneStampa}</strong> {cfStampa ? `· CF ${cfStampa}` : ''} · Esercizio Finanziario {annoBilancio} · Riclassificazione automatica
            </p>
          </div>
          <div className="sm:text-right">
            <div className="text-xs text-slate-500 uppercase font-bold">Avanzo / Disavanzo Esercizio</div>
            <div className={`text-lg font-mono font-bold ${bilancioRunts.avanzo >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              {formatEuro(bilancioRunts.avanzo)}
            </div>
          </div>
        </div>

        <div className="hidden print:flex justify-between items-center px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-xs print-avoid-break">
          <span className="font-bold uppercase text-slate-700">Avanzo / Disavanzo Esercizio {annoBilancio}</span>
          <span className={`text-sm font-mono font-bold ${bilancioRunts.avanzo >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
            {formatEuro(bilancioRunts.avanzo)}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* COLONNA USCITE */}
          <div>
            <h4 className="text-xs font-bold uppercase bg-red-50 text-red-900 px-3 py-2 rounded-t-lg border border-red-200">
              Uscite di Esercizio
            </h4>
            <div className="border-x border-b border-slate-200 divide-y divide-slate-100 text-xs">
              {VOCI_RUNTS_USCITE.map((v) => {
                const importoVoce = bilancioRunts.mappaUscite[v.codice] || 0;
                return (
                  <div key={v.codice} className="flex justify-between px-3 py-2">
                    <span className={importoVoce > 0 ? 'text-slate-800 font-medium' : 'text-slate-400'}>
                      {v.label}
                    </span>
                    <span className="font-mono font-semibold whitespace-nowrap ml-2">
                      {formatEuro(importoVoce)}
                    </span>
                  </div>
                );
              })}
              <div className="flex justify-between px-3 py-2.5 bg-slate-100 font-bold text-sm text-red-900">
                <span>TOTALE USCITE</span>
                <span className="font-mono">{formatEuro(bilancioRunts.totUscite)}</span>
              </div>
            </div>
          </div>

          {/* COLONNA ENTRATE */}
          <div>
            <h4 className="text-xs font-bold uppercase bg-emerald-50 text-emerald-900 px-3 py-2 rounded-t-lg border border-emerald-200">
              Entrate di Esercizio
            </h4>
            <div className="border-x border-b border-slate-200 divide-y divide-slate-100 text-xs">
              {VOCI_RUNTS_ENTRATE.map((v) => {
                const importoVoce = bilancioRunts.mappaEntrate[v.codice] || 0;
                return (
                  <div key={v.codice} className="flex justify-between px-3 py-2">
                    <span className={importoVoce > 0 ? 'text-slate-800 font-medium' : 'text-slate-400'}>
                      {v.label}
                    </span>
                    <span className="font-mono font-semibold whitespace-nowrap ml-2">
                      {formatEuro(importoVoce)}
                    </span>
                  </div>
                );
              })}
              <div className="flex justify-between px-3 py-2.5 bg-slate-100 font-bold text-sm text-emerald-900">
                <span>TOTALE ENTRATE</span>
                <span className="font-mono">{formatEuro(bilancioRunts.totEntrate)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* A.2 SITUAZIONE CASSA, VINCOLI & PARTITE APERTE */}
        <div className="border-t border-slate-200 pt-4 space-y-3 print:border-0 print:pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
              A.2 Situazione cassa, vincoli &amp; crediti/debiti al 31/12
            </span>
            <span className="text-[11px] text-slate-500">Dettagli di riconciliazione allegati al Modello D</span>
          </div>

        {/* RICONCILIAZIONE CASSA / BANCA & GIROCONTI INTERNI (CALCE MODELLO D) */}
        <CardComprimibileInfo
          titolo={`Cassa, Banca & Giroconti Interni al 31/12/${annoBilancio}`}
          icona={<ArrowLeftRight className="w-4 h-4 text-indigo-700" />}
          badge={
            <span className="text-[11px] font-mono font-medium text-indigo-900 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
              Tot.: {formatEuro(saldiFine.totale)} · Giroconti: {bilancioRunts.girocontiAnnoNumero}
            </span>
          }
          infoTitolo="Riconciliazione Cassa / Banca"
          infoTesto="Mostra la liquidità reale di chiusura (Cassa + Banca), la quota vincolata da riserve attive e la disponibilità libera. I giroconti interni (es. prelievo da banca a cassa) sono elencati a parte e non gonfiano Entrate/Uscite."
          controlloEsterno={controlloCard('riconciliazione')}
          stampaSempreVisibile
          containerClassName="border border-slate-200 rounded-xl overflow-hidden print-avoid-break"
          headerClassName="bg-slate-50/80 hover:bg-slate-100/70"
          bodyClassName="p-4 bg-slate-50/40 border-t border-slate-200 space-y-3"
        >

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <div className="bg-white p-2.5 rounded-lg border border-slate-200">
              <div className="text-[11px] text-slate-500">Cassa 31/12/{annoBilancio}</div>
              <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">{formatEuro(saldiFine.cassa)}</div>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200">
              <div className="text-[11px] text-slate-500">Banca 31/12/{annoBilancio}</div>
              <div className="font-mono font-bold text-sm text-blue-900 mt-0.5">{formatEuro(saldiFine.banca)}</div>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200">
              <div className="text-[11px] text-slate-500">Liquidità Totale</div>
              <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">{formatEuro(saldiFine.totale)}</div>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-amber-200 bg-amber-50/40">
              <div className="text-[11px] text-amber-800 font-semibold">Liquidità Vincolata</div>
              <div className="font-mono font-bold text-sm text-amber-900 mt-0.5">{formatEuro(saldiFine.totaleVincolato)}</div>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/40 col-span-2 lg:col-span-1">
              <div className="text-[11px] text-emerald-800 font-semibold">Disponibilità Libera</div>
              <div className={`font-mono font-bold text-sm mt-0.5 ${saldiFine.disponibilitaLibera >= 0 ? 'text-emerald-800' : 'text-red-700'}`}>
                {formatEuro(saldiFine.disponibilitaLibera)}
              </div>
            </div>
          </div>
        </CardComprimibileInfo>

        {/* PROSPETTO RISERVE DI LIQUIDITÀ & ACCANTONAMENTI VINCOLATI */}
        <CardComprimibileInfo
          titolo={`Riserve di Liquidità & Accantonamenti Vincolati (${annoBilancio})`}
          icona={<Vault className="w-4 h-4 text-amber-700" />}
          badge={
            <span className="text-[11px] font-mono font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
              {saldiFine.dettaglioRiserve.length} voci · Vincolato: {formatEuro(saldiFine.totaleVincolato)}
            </span>
          }
          infoTitolo="Riserve & Vincoli"
          infoTesto="Elenca somme accantonate e vincolate (5x1000, progetti finanziati, riserve statutarie). È un prospetto informativo che riduce la disponibilità libera ma non modifica i totali Entrate/Uscite del Modello D."
          controlloEsterno={controlloCard('riserve')}
          stampaSempreVisibile
          containerClassName="border border-amber-200 rounded-xl overflow-hidden"
          headerClassName="bg-amber-50/80 hover:bg-amber-100/60"
          bodyClassName="bg-white border-t border-amber-200"
        >

          {saldiFine.dettaglioRiserve.length === 0 ? (
            <div className="p-4 text-xs text-slate-500 bg-white">
              Nessun accantonamento o riserva vincolata attiva fino al 31/12/{annoBilancio}.
            </div>
          ) : (
            <div className="overflow-x-auto bg-white">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                    <th className="py-2 px-3 font-bold">Riserva / Vincolo</th>
                    <th className="py-2 px-3 font-bold">Tipologia &amp; Canale</th>
                    <th className="py-2 px-3 font-bold text-right">Accantonato</th>
                    <th className="py-2 px-3 font-bold text-right">Utilizzato / Svincolato</th>
                    <th className="py-2 px-3 font-bold text-right">Residuo Vincolato</th>
                    <th className="py-2 px-3 font-bold text-right">Stato</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {saldiFine.dettaglioRiserve.map((d) => (
                    <tr key={d.riserva.id}>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-900">{d.riserva.titolo}</div>
                        <div className="text-[11px] text-slate-500">
                          {d.riserva.protocollo ? `${d.riserva.protocollo} · ` : ''}
                          Dal {d.riserva.dataCostituzione}
                          {d.riserva.riferimentoAtto ? ` · Rif: ${d.riserva.riferimentoAtto}` : ''}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-slate-600">
                        <div>{ETICHETTE_TIPOLOGIA_RISERVA[d.riserva.tipologia]}</div>
                        <div className="text-[11px] uppercase font-mono">{d.riserva.canale}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">
                        {formatEuro(d.riserva.importoAccantonato)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-600">
                        {formatEuro(d.spesoCollegato + d.svincolatoManuale)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-amber-900">
                        {formatEuro(d.residuoVincolato)}
                      </td>
                      <td className="py-2 px-3 text-right uppercase font-bold text-[11px]">
                        {d.statoEffettivo === 'attiva'
                          ? 'Vincolata'
                          : d.statoEffettivo === 'esaurita'
                          ? 'Esaurita'
                          : 'Svincolata'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardComprimibileInfo>

        {/* PROSPETTO INFORMATIVO CREDITI & DEBITI APERTI AL 31/12 (RICONCILIAZIONE CASSA/COMPETENZA) */}
        <CardComprimibileInfo
          titolo={`Crediti & Debiti Aperti al 31/12/${annoBilancio}`}
          icona={<CalendarClock className="w-4 h-4 text-blue-800" />}
          badge={
            <span className="text-[11px] font-mono font-semibold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
              Cred.: {formatEuro(creditiDebiti31Dic.totaleCreditiAperti)} · Deb.: {formatEuro(creditiDebiti31Dic.totaleDebitiAperti)}
            </span>
          }
          infoTitolo="Riconciliazione a cavallo d'anno"
          infoTesto="Mostra fatture emesse o ricevute non ancora saldate al 31/12 (le Pro-Forma sono escluse). Serve per conciliare cassa e competenza senza alterare i totali del Modello D."
          controlloEsterno={controlloCard('creditiDebiti')}
          stampaSempreVisibile
          containerClassName="border border-blue-200 rounded-xl overflow-hidden"
          headerClassName="bg-blue-50/80 hover:bg-blue-100/60"
          bodyClassName="p-4 bg-white border-t border-blue-200 space-y-3"
        >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/40">
                <div className="text-[11px] text-emerald-900 font-semibold">Crediti vs Terzi al 31/12/{annoBilancio}</div>
                <div className="font-mono font-bold text-sm text-emerald-900 mt-0.5">
                  {formatEuro(creditiDebiti31Dic.totaleCreditiAperti)}
                </div>
                <div className="text-[10px] text-emerald-800">
                  {creditiDebiti31Dic.creditiAperti.length} fatture emesse da incassare
                </div>
              </div>
              <div className="p-2.5 rounded-lg border border-red-200 bg-red-50/40">
                <div className="text-[11px] text-red-900 font-semibold">Debiti vs Fornitori al 31/12/{annoBilancio}</div>
                <div className="font-mono font-bold text-sm text-red-900 mt-0.5">
                  {formatEuro(creditiDebiti31Dic.totaleDebitiAperti)}
                </div>
                <div className="text-[10px] text-red-800">
                  {creditiDebiti31Dic.debitiAperti.length} fatture ricevute da pagare
                </div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
                <div className="text-[11px] text-slate-700 font-semibold">Avvisi Pro-Forma Aperti (Non fiscali)</div>
                <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">
                  {creditiDebiti31Dic.proformaAperteCount}
                </div>
                <div className="text-[10px] text-slate-500">
                  Esclusi dai crediti/debiti contabili
                </div>
              </div>
            </div>

            {creditiDebiti31Dic.creditiAperti.length === 0 && creditiDebiti31Dic.debitiAperti.length === 0 ? (
              <div className="text-xs text-slate-500">
                Nessuna fattura fiscale emessa/ricevuta entro il 31/12/{annoBilancio} risultava aperta a fine esercizio.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                      <th className="py-2 px-3 font-bold">Natura &amp; Documento</th>
                      <th className="py-2 px-3 font-bold">Controparte</th>
                      <th className="py-2 px-3 font-bold">Emissione / Scad.</th>
                      <th className="py-2 px-3 font-bold text-right">Totale</th>
                      <th className="py-2 px-3 font-bold text-right">Regolato al 31/12</th>
                      <th className="py-2 px-3 font-bold text-right">Residuo Aperto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      ...creditiDebiti31Dic.creditiAperti.map((item) => ({ ...item, natura: 'Credito (Emessa)' })),
                      ...creditiDebiti31Dic.debitiAperti.map((item) => ({ ...item, natura: 'Debito (Ricevuta)' })),
                    ].map(({ fattura: f, stato, natura }) => (
                      <tr key={f.id}>
                        <td className="py-2 px-3">
                          <span
                            className={`inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 rounded mr-1.5 ${
                              f.direzione === 'emessa_vs_terzi'
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-red-50 text-red-800 border border-red-200'
                            }`}
                          >
                            {natura}
                          </span>
                          <span className="font-mono font-semibold text-slate-800">{f.numeroFattura}</span>
                        </td>
                        <td className="py-2 px-3 text-slate-700 font-medium">{f.soggettoTerzo}</td>
                        <td className="py-2 px-3 text-slate-600 font-mono">
                          {f.dataEmissione}
                          {f.dataScadenza ? ` · sc. ${f.dataScadenza}` : ''}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">{formatEuro(f.totaleDocumento)}</td>
                        <td className="py-2 px-3 text-right font-mono text-slate-600">
                          {formatEuro(stato.totaleRegolato + stato.totaleStornato)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-blue-950">
                          {formatEuro(stato.residuoAperto)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </CardComprimibileInfo>
        </div>

        {/* LIVELLO B — COMPLIANCE FISCALE & SOGLIE NORMATIVE */}
        <div className="border-t border-slate-200 pt-4 space-y-3 print:border-0 print:pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
              B. Compliance Fiscale &amp; Soglie Normative
            </span>
            <span className="text-[11px] text-slate-500">IBAN L. 124/2017, Art. 6 CTS, Riforma 2026 e L. 104/2024</span>
          </div>

        {/* RIEPILOGO CONTI CORRENTI (IBAN) & TRASPARENZA CONTRIBUTI PUBBLICI L. 124/2017 */}
        <CardComprimibileInfo
          titolo={`Conti Correnti (IBAN) & Contributi Pubblici L. 124/2017 (${annoBilancio})`}
          icona={<Building2 className="w-4 h-4 text-indigo-800" />}
          badge={
            <span className="text-[11px] font-mono font-semibold text-indigo-900 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
              {contiCorrentiAttivi.length} IBAN · PA: {formatEuro(trasparenzaL124.totaleComplessivoPubblico)}
            </span>
          }
          infoTitolo="IBAN e Legge 124/2017"
          infoTesto="Riporta i conti bancari attivi da Rapporti & Contratti e somma i contributi ricevuti da Enti Pubblici. Se si raggiunge o supera 10.000 €/anno scatta l'obbligo di pubblicazione online (Art. 1 c. 125 L. 124/2017)."
          controlloEsterno={controlloCard('ibanL124')}
          stampaSempreVisibile={contiCorrentiAttivi.length > 0 || trasparenzaL124.totaleComplessivoPubblico > 0}
          containerClassName="border border-indigo-200 rounded-xl overflow-hidden"
          headerClassName="bg-indigo-50/80 hover:bg-indigo-100/60"
          bodyClassName="p-4 bg-white border-t border-indigo-200 space-y-3 text-xs"
        >
          {contiCorrentiAttivi.length === 0 && trasparenzaL124.totaleComplessivoPubblico === 0 ? (
            <div className="text-slate-500">
              Nessun conto bancario attivo in Rapporti &amp; Contratti e nessun contributo pubblico registrato nel {annoBilancio}.
            </div>
          ) : (
            <>
              {contiCorrentiAttivi.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase text-slate-600 flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-blue-800" />
                    Coordinate Bancarie Associative Attive
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {contiCorrentiAttivi.map((b) => (
                      <div key={b.id} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
                        <div className="font-semibold text-slate-900">
                          {b.denominazioneControparte} — {b.oggetto}
                        </div>
                        <div className="font-mono text-[11px] text-blue-900 mt-0.5">
                          {b.iban || 'IBAN non inserito'}
                          {b.bicSwift ? ` · BIC ${b.bicSwift}` : ''}
                        </div>
                        {b.filialeBanca && (
                          <div className="text-[11px] text-slate-500">Filiale: {b.filialeBanca}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                className={`p-3 rounded-lg border ${
                  trasparenzaL124.obbligoPubblicazione
                    ? 'border-amber-300 bg-amber-50/70'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">
                      Totale Sovvenzioni / Contributi / Convenzioni PA ({annoBilancio}):{' '}
                      <span className="font-mono text-indigo-900">
                        {formatEuro(trasparenzaL124.totaleComplessivoPubblico)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {trasparenzaL124.obbligoPubblicazione
                        ? `Soglia ≥ ${formatEuro(SOGLIA_TRASPARENZA_L124)} superata: pubblicazione obbligatoria su sito/portale entro il ${trasparenzaL124.scadenzaPubblicazione} (Art. 1 c. 125 L. 124/2017).`
                        : `Sotto soglia di ${formatEuro(SOGLIA_TRASPARENZA_L124)}: pubblicazione facoltativa ai fini L. 124/2017.`}
                    </div>
                  </div>
                </div>

                {(trasparenzaL124.dettaglioEnti.length > 0 ||
                  trasparenzaL124.totaleIncassiPubbliciNonCollegatiA8 > 0) && (
                  <ul className="mt-2 pt-2 border-t border-slate-200/80 space-y-1 text-[11px] text-slate-700">
                    {trasparenzaL124.dettaglioEnti.map((d, i) => (
                      <li key={`${d.ente}_${i}`} className="flex justify-between gap-2">
                        <span>
                          <strong>{d.ente}</strong> ({d.rapportoTitolo}
                          {d.cup ? ` · CUP ${d.cup}` : ''})
                        </span>
                        <span className="font-mono font-semibold">{formatEuro(d.incassatoAnno)}</span>
                      </li>
                    ))}
                    {trasparenzaL124.totaleIncassiPubbliciNonCollegatiA8 > 0 && (
                      <li className="flex justify-between gap-2 text-slate-600">
                        <span>Altri incassi voce RUNTS A.8 non associati a scheda PA</span>
                        <span className="font-mono font-semibold">
                          {formatEuro(trasparenzaL124.totaleIncassiPubbliciNonCollegatiA8)}
                        </span>
                      </li>
                    )}
                  </ul>
                )}
              </div>
            </>
          )}
        </CardComprimibileInfo>

        {/* SPRINT 19 — TEST SECONDARIETÀ ATTIVITÀ DIVERSE (ART. 6 CTS / DM 107/2021) */}
        <CardComprimibileInfo
          titolo={`Verifica Secondarietà Attività Diverse — Art. 6 CTS (${annoBilancio})`}
          icona={<Scale className="w-4 h-4 text-[#1E3A6D]" />}
          badge={
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
                testArt6.conforme
                  ? 'bg-[#EDF7F2] text-[#1B7A54] border border-[#C6E5D6]'
                  : 'bg-[#FDF0F2] text-[#A62639] border border-[#F2C6CD]'
              }`}
            >
              {testArt6.conforme ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Conforme
                </>
              ) : (
                <>
                  <AlertTriangle className="w-3.5 h-3.5" /> Soglie Superate
                </>
              )}
            </span>
          }
          infoTitolo="Test Secondarietà (D.M. 107/2021)"
          infoTesto="Le attività diverse (sezione B del Modello D) sono consentite solo se i ricavi non superano il 30% delle entrate complessive oppure il 66% dei costi complessivi dell'ente. Basta rispettare almeno uno dei due criteri."
          controlloEsterno={controlloCard('art6')}
          stampaSempreVisibile
          containerClassName={`border rounded-xl overflow-hidden ${
            !testArt6.conforme
              ? 'border-[#F2C6CD] bg-[#FDF0F2]/50'
              : 'border-[#C6E5D6] bg-[#EDF7F2]/40'
          }`}
          headerClassName={!testArt6.conforme ? 'bg-[#FDF0F2]/70 hover:bg-[#FDF0F2]' : 'bg-[#EDF7F2]/60 hover:bg-[#EDF7F2]'}
          bodyClassName="p-4 bg-white border-t border-black/5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs"
        >
            <div className="space-y-1.5">
              <div className="flex justify-between font-semibold text-slate-700">
                <span>Criterio 1 — Entrate B / Totale Entrate (soglia ≤ 30%)</span>
                <span className={`font-mono ${testArt6.rispettaSoglia30 ? 'text-[#1B7A54]' : 'text-[#A62639]'}`}>
                  {testArt6.quotaEntratePct.toFixed(2)}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full ${testArt6.rispettaSoglia30 ? 'bg-[#1B7A54]' : 'bg-[#A62639]'}`}
                  style={{ width: `${Math.min(100, (testArt6.quotaEntratePct / 30) * 100)}%` }}
                />
              </div>
              <div className="text-[11px] text-[#526075]">
                Attività diverse (B): <span className="font-mono">{formatEuro(testArt6.entrateB)}</span> su{' '}
                <span className="font-mono">{formatEuro(testArt6.totaleEntrate)}</span>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between font-semibold text-slate-700">
                <span>Criterio 2 — Entrate B / Totale Costi (soglia ≤ 66%)</span>
                <span className={`font-mono ${testArt6.rispettaSoglia66 ? 'text-[#1B7A54]' : 'text-[#A62639]'}`}>
                  {testArt6.quotaCostiPct.toFixed(2)}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full ${testArt6.rispettaSoglia66 ? 'bg-[#1B7A54]' : 'bg-[#A62639]'}`}
                  style={{ width: `${Math.min(100, (testArt6.quotaCostiPct / 66) * 100)}%` }}
                />
              </div>
              <div className="text-[11px] text-[#526075]">
                Attività diverse (B): <span className="font-mono">{formatEuro(testArt6.entrateB)}</span> su costi{' '}
                <span className="font-mono">{formatEuro(testArt6.totaleUscite)}</span>
              </div>
            </div>
        </CardComprimibileInfo>

        {/* RIFORMA FISCALE ETS 2026 (ART. 79 / 86 CTS) & SOGLIE L. 104/2024 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 print-avoid-break">
          <CardComprimibileInfo
            titolo="Riforma Fiscale ETS 2026 — Art. 79 / 86 CTS"
            badge={
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  indicatoriFiscali2026.rispettaTestEnteNonCommercialeArt79
                    ? 'bg-[#EDF7F2] text-[#1B7A54]'
                    : 'bg-[#FDF0F2] text-[#A62639]'
                }`}
              >
                {indicatoriFiscali2026.rispettaTestEnteNonCommercialeArt79
                  ? 'Prevalenza Non Comm.'
                  : 'Verifica Art. 79'}
              </span>
            }
            infoTitolo="Riforma fiscale 2026"
            infoTesto="Dal 01/01/2026 si applica il titolo X del CTS (artt. 79/85/86). Verifica il peso delle entrate potenzialmente commerciali rispetto alle non commerciali e il tetto di 85.000 € del regime forfettario APS (coeff. 3%)."
            controlloEsterno={controlloCard('riforma2026')}
            stampaSempreVisibile
            containerClassName={`border rounded-xl overflow-hidden ${
              indicatoriFiscali2026.rispettaTestEnteNonCommercialeArt79
                ? 'border-[#C8D6EA] bg-[#EAF0F8]/40'
                : 'border-[#F2C6CD] bg-[#FDF0F2]/50'
            }`}
            headerClassName="bg-transparent hover:bg-white/40"
            bodyClassName="p-3 bg-white border-t border-black/5 text-xs space-y-1.5"
          >
              <div className="flex justify-between">
                <span className="text-slate-600">Entrate potenz. commerciali (A.7, A.9, B.*, C.1):</span>
                <span className="font-mono font-bold">
                  {formatEuro(indicatoriFiscali2026.entratePotenzialmenteCommerciali)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Entrate non commerciali stimate:</span>
                <span className="font-mono font-semibold text-[#1B7A54]">
                  {formatEuro(indicatoriFiscali2026.entrateNonCommercialiStimate)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-1">
                <span className="text-slate-600">Forfettario APS Art. 86 (tetto 85.000 € · coeff. 3%):</span>
                <span
                  className={`font-mono font-semibold ${
                    indicatoriFiscali2026.superaSogliaForfettarioArt86
                      ? 'text-[#A62639]'
                      : 'text-[#1E3A6D]'
                  }`}
                >
                  {indicatoriFiscali2026.superaSogliaForfettarioArt86
                    ? 'Soglia superata'
                    : `IRES stima ${formatEuro(indicatoriFiscali2026.impostaIresStimataArt86)}`}
                </span>
              </div>
              <div className="text-[10.5px] text-slate-500">
                {indicatoriFiscali2026.avvisoArt79} IVA associativa art. 4 DPR 633/72 prorogata al 31/12/2035.
              </div>
          </CardComprimibileInfo>

          <CardComprimibileInfo
            titolo="Soglie Dimensionali L. 104/2024 (Art. 13 / 30 / 31)"
            badge={
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-white border border-slate-200 text-slate-700">
                Dip. medi: {soglieLegge104.dipendentiMedi}
              </span>
            }
            infoTitolo="Soglie L. 104/2024"
            infoTesto="Calcola il modello di bilancio applicabile e monitora il superamento di 2 parametri su 3 per 2 esercizi consecutivi (obbligo Organo di Controllo Art. 30 o Revisione Legale Art. 31)."
            controlloEsterno={controlloCard('legge104')}
            stampaSempreVisibile
            containerClassName={`border rounded-xl overflow-hidden ${
              soglieLegge104.allertaOrganoControllo || soglieLegge104.allertaRevisioneLegale
                ? 'border-[#EBD596] bg-[#FEF8E7]/60'
                : 'border-slate-200 bg-slate-50/60'
            }`}
            headerClassName="bg-transparent hover:bg-white/40"
            bodyClassName="p-3 bg-white border-t border-black/5 text-xs space-y-1.5"
          >
              <div>
                <span className="text-slate-600">Modello bilancio: </span>
                <strong className="text-[#1E3A6D]">{soglieLegge104.etichettaBilancio}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Organo controllo Art. 30 (2/3 per 2 es.):</span>
                <span
                  className={`font-mono font-bold ${
                    soglieLegge104.allertaOrganoControllo ? 'text-[#8A5D00]' : 'text-[#1B7A54]'
                  }`}
                >
                  {soglieLegge104.parametriSuperatiOrganoControllo}/3 parametri
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Revisione legale Art. 31 (2/3 per 2 es.):</span>
                <span
                  className={`font-mono font-bold ${
                    soglieLegge104.allertaRevisioneLegale ? 'text-[#A62639]' : 'text-[#1B7A54]'
                  }`}
                >
                  {soglieLegge104.parametriSuperatiRevisione}/3 parametri
                </span>
              </div>
              {soglieLegge104.note.length > 0 && (
                <div className="text-[10.5px] text-[#8A5D00] pt-0.5">
                  {soglieLegge104.note.join(' ')}
                </div>
              )}
          </CardComprimibileInfo>
        </div>
        </div>

        {/* BLOCCO FIRMA OBBLIGATORIO (SOLO STAMPA FALLBACK BROWSER MODELLO D) */}
        <div className="hidden print:block pt-4 border-t border-slate-200 print-avoid-break space-y-2 text-[10px]">
          <div className="flex justify-between items-end gap-8">
            <div className="space-y-3 text-slate-600 max-w-[54%]">
              <p>
                Il presente Rendiconto per Cassa (Modello D — D.M. 05/03/2020) è redatto in conformità alle
                scritture contabili dell&apos;ente.
              </p>
              <div>Luogo e data: __________________________</div>
            </div>
            <div className="text-right min-w-[200px]">
              <div className="font-bold text-slate-800">
                {anagraficaEnte?.qualificaFirmatario || 'Il Presidente / Legale Rappresentante'}
              </div>
              {anagraficaEnte?.applicaFirmaSuPdf && anagraficaEnte?.firmaGraficaDataUrl ? (
                <img
                  src={anagraficaEnte.firmaGraficaDataUrl}
                  alt="Firma Legale Rappresentante"
                  className="h-9 ml-auto my-1 object-contain"
                />
              ) : (
                <div className="h-8" />
              )}
              <div className="text-slate-600">__________________________________</div>
              {anagraficaEnte?.nomeCognomePresidente && (
                <div className="text-[9.5px] text-slate-600 mt-0.5">
                  {anagraficaEnte.nomeCognomePresidente}
                </div>
              )}
            </div>
          </div>
          {anagraficaEnte?.mostraDicituraFeq !== false && (
            <div className="p-2 rounded border border-slate-300 bg-slate-50 text-[8.5px] text-slate-600">
              <strong>Nota firma elettronica (CAD / eIDAS / RUNTS):</strong> per il deposito telematico sul
              portale RUNTS convertire in PDF/A e apporre esternamente Firma Elettronica Qualificata (FEQ
              PAdES/CAdES .p7m) del Legale Rappresentante.
            </div>
          )}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 print:hidden">
            <span className="text-xs text-slate-600">
              Include elenco movimenti {annoBilancio} ordinato per data e totalizzatori A.2, Riserve, Crediti/Debiti e Compliance fiscale.
            </span>
            <BottoneStampa
              disabled={generazionePdfInCorso}
              onClick={async () => {
                if (generazionePdfInCorso) return;
                setGenerazionePdfInCorso(true);
                try {
                  const movimentiAnno = movimenti.filter((m) => (m.data || '').startsWith(annoBilancio));
                  await scaricaPdfModelloD({
                    annoBilancio,
                    nomeAssociazione,
                    cfAssociazione,
                    anagraficaEnte,
                    bilancioRunts,
                    creditiDebiti31Dic,
                    contiCorrentiAttivi,
                    trasparenzaL124,
                    testArt6,
                    indicatoriFiscali2026,
                    soglieLegge104,
                    movimentiAnno,
                    nomeFilePdf: `Rendiconto_${annoBilancio}.pdf`,
                  });
                  notifica(`PDF Rendiconto ${annoBilancio} scaricato.`, 'success');
                } catch (err) {
                  console.error('[E2S PDF Modello D] Fallback stampa pagina:', err);
                  stampaPaginaCorrente({ orientamento: 'portrait', nomeEnte: nomeAssociazione });
                } finally {
                  setGenerazionePdfInCorso(false);
                }
              }}
              title={`Stampa Rendiconto_${annoBilancio}.pdf (A4 verticale)`}
            />
          </div>
        </div>
      </CardComprimibileInfo>
      </div>

      {/* LIVELLO C — MONITORAGGI, PROGETTI & PREVISIONE */}
      <div className="border-t border-slate-200 pt-5 space-y-4 print:border-0 print:pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
            C. Monitoraggi, Progetti &amp; Previsione
          </span>
          <span className="text-[11px] text-slate-500">5x1000, rendicontazione tag progetto e bilancio preventivo</span>
        </div>

      {/* SPRINT 24 — MONITORAGGIO 5x1000 */}
      <CardComprimibileInfo
        titolo="Monitoraggio 5x1000 & Scadenza Rendicontazione (12 mesi)"
        icona={<HeartHandshake className="w-4 h-4 text-[#1E3A6D]" />}
        badge={
          <span className="text-[11px] font-mono font-semibold text-slate-700">
            {riepilogo5x1000.righe.length === 0
              ? 'Nessuna quota'
              : `${riepilogo5x1000.righe.length} quote · Res.: ${formatEuro(riepilogo5x1000.totaleResiduo)}`}
          </span>
        }
        infoTitolo="Monitoraggio 5x1000"
        infoTesto="Traccia gli accrediti 5x1000 collegati alle riserve vincolate in Prima Nota e calcola la scadenza dei 12 mesi per spendere e rendicontare i fondi."
        controlloEsterno={controlloCard('cinquePerMille')}
        headerClassName="bg-[#EAF0F8]/70 hover:bg-[#EAF0F8]"
        bodyClassName="border-t border-[#DDE3ED]"
      >
        {riepilogo5x1000.righe.length === 0 ? (
          <div className="p-4 text-xs text-slate-500">
            Nessuna riserva 5x1000 registrata. Crea una riserva con tipologia &ldquo;5x1000&rdquo; in Prima Nota per attivare il monitoraggio scadenze.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                  <th className="py-2 px-3 font-bold">Voce / Quota 5x1000</th>
                  <th className="py-2 px-3 font-bold">Accredito</th>
                  <th className="py-2 px-3 font-bold">Scad. Rendiconto</th>
                  <th className="py-2 px-3 font-bold text-right">Ricevuto</th>
                  <th className="py-2 px-3 font-bold text-right">Speso</th>
                  <th className="py-2 px-3 font-bold text-right">Residuo</th>
                  <th className="py-2 px-3 font-bold text-right">Stato</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {riepilogo5x1000.righe.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 px-3 font-medium text-slate-800">{r.titolo}</td>
                    <td className="py-2 px-3 font-mono">{r.dataAccredito}</td>
                    <td className="py-2 px-3 font-mono">{r.scadenzaRendiconto}</td>
                    <td className="py-2 px-3 text-right font-mono">{formatEuro(r.importoRicevuto)}</td>
                    <td className="py-2 px-3 text-right font-mono">{formatEuro(r.importoSpeso)}</td>
                    <td className="py-2 px-3 text-right font-mono font-bold">{formatEuro(r.residuoDaSpendere)}</td>
                    <td className="py-2 px-3 text-right font-bold uppercase text-[10px]">
                      {r.statoScadenza === 'scaduto' ? (
                        <span className="text-[#A62639]">Scaduto</span>
                      ) : r.statoScadenza === 'in_scadenza' ? (
                        <span className="text-[#8A5D00]">In scadenza ({r.giorniAllaScadenza} gg)</span>
                      ) : r.statoScadenza === 'esaurito' ? (
                        <span className="text-[#1B7A54]">Rendicontato/Esaurito</span>
                      ) : (
                        <span className="text-[#1E3A6D]">In regola ({r.giorniAllaScadenza} gg)</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardComprimibileInfo>

      {/* SPRINT 24 — RIEPILOGO PER PROGETTO / TAG */}
      <CardComprimibileInfo
        titolo={`Riepilogo per Progetto / Iniziativa (${annoBilancio})`}
        icona={<Tag className="w-4 h-4 text-[#1E3A6D]" />}
        badge={
          <span className="text-[11px] font-mono font-semibold text-slate-600">
            {riepilogoProgetti.length === 0 ? 'Nessun progetto' : `${riepilogoProgetti.length} tag`}
          </span>
        }
        infoTitolo="Riepilogo per Tag Progetto"
        infoTesto="Aggrega entrate, uscite e saldo di ciascun tag progetto assegnato ai movimenti in Prima Nota nell'anno selezionato. Utile per rendicontare bandi, corsi ed eventi singoli."
        controlloEsterno={controlloCard('progetti')}
        headerClassName="bg-slate-50 hover:bg-slate-100/70"
        bodyClassName="border-t border-[#DDE3ED]"
      >
        {riepilogoProgetti.length === 0 ? (
          <div className="p-4 text-xs text-slate-500">
            Nessun movimento con Tag Progetto nell&apos;esercizio {annoBilancio}. Compila il campo &ldquo;Tag Progetto&rdquo; in Prima Nota per raggruppare i conti per iniziativa.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                  <th className="py-2 px-3 font-bold">Tag Progetto</th>
                  <th className="py-2 px-3 font-bold text-right">Movimenti</th>
                  <th className="py-2 px-3 font-bold text-right">Entrate</th>
                  <th className="py-2 px-3 font-bold text-right">Uscite</th>
                  <th className="py-2 px-3 font-bold text-right">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {riepilogoProgetti.map((p) => (
                  <tr key={p.tag}>
                    <td className="py-2 px-3 font-semibold text-[#1E3A6D]">#{p.tag}</td>
                    <td className="py-2 px-3 text-right font-mono">{p.numeroMovimenti}</td>
                    <td className="py-2 px-3 text-right font-mono text-[#1B7A54]">{formatEuro(p.entrate)}</td>
                    <td className="py-2 px-3 text-right font-mono text-[#A62639]">{formatEuro(p.uscite)}</td>
                    <td
                      className={`py-2 px-3 text-right font-mono font-bold ${
                        p.saldo >= 0 ? 'text-[#1B7A54]' : 'text-[#A62639]'
                      }`}
                    >
                      {formatEuro(p.saldo)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardComprimibileInfo>

      {/* SPRINT 24 — PREVENTIVO VS CONSUNTIVO MODELLO D */}
      <CardComprimibileInfo
        titolo={`Preventivo vs Consuntivo Modello D (${annoBilancio})`}
        icona={<FileCheck2 className="w-4 h-4 text-[#1E3A6D]" />}
        badge={
          <span className="text-[11px] font-mono text-slate-700">
            Prev. E: <strong>{formatEuro(totPrevEntrate)}</strong> · U: <strong>{formatEuro(totPrevUscite)}</strong>
          </span>
        }
        azioniHeaderDestra={
          mostraPreventivo ? (
            <button
              type="button"
              disabled={salvaBudgetInCorso}
              onClick={salvaPreventivo}
              className="inline-flex items-center gap-1 px-3 py-1 bg-[#1E3A6D] hover:bg-[#294982] text-white rounded-lg text-xs font-sans font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {salvaBudgetInCorso ? 'Salvataggio...' : 'Salva Preventivo'}
            </button>
          ) : undefined
        }
        infoTitolo="Bilancio di Previsione"
        infoTesto="Permette di inserire gli importi preventivi approvati dall'Assemblea per ciascuna voce del Modello D e confrontarli in tempo reale con i movimenti consuntivi dell'anno. I dati sono salvati in preventivi_runts."
        controlloEsterno={controlloCard('preventivo')}
        headerClassName="bg-slate-50 hover:bg-slate-100/70"
        bodyClassName="border-t border-[#DDE3ED]"
      >
        <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
            <div className="space-y-1.5">
              <div className="font-bold text-[#1B7A54] uppercase">Entrate — Preventivo vs Consuntivo</div>
              {VOCI_RUNTS_ENTRATE.map((v) => {
                const cons = bilancioRunts.mappaEntrate[v.codice] || 0;
                const prev = parseFloat((budgetEntrate[v.codice] || '').replace(',', '.')) || 0;
                const scost = cons - prev;
                return (
                  <div key={v.codice} className="grid grid-cols-12 gap-2 items-center border-b border-slate-100 py-1">
                    <span className="col-span-5 truncate" title={v.label}>
                      <strong>{v.codice}</strong> {v.label.split(') ')[1]}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={budgetEntrate[v.codice] || ''}
                      onChange={(e) => setBudgetEntrate((p) => ({ ...p, [v.codice]: e.target.value }))}
                      className="col-span-3 px-2 py-1 border border-slate-300 rounded font-mono text-right"
                    />
                    <span className="col-span-2 text-right font-mono">{cons.toFixed(0)}</span>
                    <span
                      className={`col-span-2 text-right font-mono font-semibold ${
                        scost >= 0 ? 'text-[#1B7A54]' : 'text-[#A62639]'
                      }`}
                    >
                      {prev > 0 || cons > 0 ? (scost >= 0 ? `+${scost.toFixed(0)}` : scost.toFixed(0)) : '-'}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="space-y-1.5">
              <div className="font-bold text-[#A62639] uppercase">Uscite — Preventivo vs Consuntivo</div>
              {VOCI_RUNTS_USCITE.map((v) => {
                const cons = bilancioRunts.mappaUscite[v.codice] || 0;
                const prev = parseFloat((budgetUscite[v.codice] || '').replace(',', '.')) || 0;
                const scost = cons - prev;
                return (
                  <div key={v.codice} className="grid grid-cols-12 gap-2 items-center border-b border-slate-100 py-1">
                    <span className="col-span-5 truncate" title={v.label}>
                      <strong>{v.codice}</strong> {v.label.split(') ')[1]}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={budgetUscite[v.codice] || ''}
                      onChange={(e) => setBudgetUscite((p) => ({ ...p, [v.codice]: e.target.value }))}
                      className="col-span-3 px-2 py-1 border border-slate-300 rounded font-mono text-right"
                    />
                    <span className="col-span-2 text-right font-mono">{cons.toFixed(0)}</span>
                    <span
                      className={`col-span-2 text-right font-mono font-semibold ${
                        scost <= 0 ? 'text-[#1B7A54]' : 'text-[#A62639]'
                      }`}
                    >
                      {prev > 0 || cons > 0 ? (scost >= 0 ? `+${scost.toFixed(0)}` : scost.toFixed(0)) : '-'}
                    </span>
                  </div>
                );
              })}
            </div>
        </div>
      </CardComprimibileInfo>
      </div>

      {/* LIVELLO D — RICEVUTE, IN NATURA & DEPOSITO RUNTS */}
      <div className="border-t border-slate-200 pt-5 space-y-4 print:border-0 print:pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
            D. Ricevute, In Natura &amp; Deposito RUNTS
          </span>
          <span className="text-[11px] text-slate-500">Emissione ricevute Art. 83/17, donazioni in natura e checklist finale PDF/A</span>
        </div>

      {/* GENERATORE RICEVUTE ART. 83 / ART. 17 + REGISTRO IMMUTABILE + IN NATURA */}
      <SezioneRicevuteRunts
        annoBilancio={annoBilancio}
        movimenti={movimenti}
        soci={soci}
        ricevuteFiscali={ricevuteFiscali}
        erogazioniNatura={erogazioniNatura}
        anagraficaEnte={anagraficaEnte}
        nomeAssociazione={nomeAssociazione}
        cfAssociazione={cfAssociazione}
        controlloEsterno={controlloCard('ricevute')}
      />

      {/* SPRINT 24 — CHECKLIST PDF/A RUNTS (in chiusura dopo Ricevute & In Natura) */}
      <CardComprimibileInfo
        titolo="Checklist Deposito RUNTS & Formato PDF/A (D.M. 05/03/2020)"
        icona={<FileCheck2 className="w-4 h-4 text-[#1E3A6D]" />}
        infoTitolo="Deposito annuale RUNTS"
        infoTesto="Promemoria dei controlli prima di caricare il rendiconto sul portale RUNTS entro il 30 giugno dell'anno successivo (inclusa conversione PDF/A-1b/2b)."
        controlloEsterno={controlloCard('checklist')}
        bodyClassName="px-4 pb-4 pt-2 border-t border-slate-100 text-xs text-[#526075] space-y-2"
      >
        <p className="p-2.5 rounded-lg bg-[#FEF8E7] border border-[#EBD596] text-[#8A5D00]">
          <strong>Nota tecnica importante:</strong> la stampa del browser produce un PDF standard, non automaticamente certificato ISO 19005 (PDF/A). Prima di caricare sul portale RUNTS converti il file salvato in <strong>PDF/A-1b o PDF/A-2b</strong> (es. tramite LibreOffice, PDF24 o Adobe Acrobat) e verifica che sia leggibile e senza password.
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li>Verifica corrispondenza saldi Cassa e Banca al 31/12/{annoBilancio} con estratto conto bancario.</li>
          <li>Controlla esito verifica secondarietà Art. 6 CTS (se presenti voci B).</li>
          <li>Allega eventuale relazione di raccolta fondi occasionale (voce C.2) e rendiconto 5x1000.</li>
          <li>Acquisisci verbale di approvazione Assemblea Ordinaria entro il termine statutario.</li>
          <li>Carica il Rendiconto in formato <strong>PDF/A</strong> sul portale RUNTS entro il <strong>30 giugno {Number(annoBilancio) + 1}</strong>.</li>
        </ul>
      </CardComprimibileInfo>
      </div>
    </div>
  );
}