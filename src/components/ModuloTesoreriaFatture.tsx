import React, { useState, useMemo } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import { oggiLocaleIso } from '../utils/date';
import {
  formatEuro,
  generaNumeroProtocollo,
  matchRicercaProtocollo,
  parseProtocollo,
} from '../utils/protocollo';
import {
  calcolaStatoFattura,
  getTipoDocumentoFattura,
  type StatoFatturaCalcolato,
} from '../utils/contabilita';
import { ETICHETTE_CATEGORIA_RAPPORTO } from '../utils/rapporti';
import {
  calcolaEtichettaAnnoMese,
  escapeHtml,
  formatDenominazioneEnte,
  getAnagraficaEnteStampa,
  stampaDocumentoHtml,
} from '../utils/stampa';
import {
  VOCI_RUNTS_ENTRATE,
  VOCI_RUNTS_USCITE,
  type FatturaTesoriere,
  type MovimentoPrimaNota,
  type OrganoEmittenteProtocollo,
  type RapportoIstituzionale,
  type RigaFattura,
  type TipoDocumentoFattura,
  type Tirocinio,
} from '../types';
import { useDialog } from './DialogProvider';
import {
  Receipt,
  Plus,
  Download,
  Trash2,
  CheckCircle2,
  Wallet,
  X,
  Edit2,
  Search,
  AlertTriangle,
  ArrowRightLeft,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Link2,
} from 'lucide-react';
import { BarraDistribuzione, PALETTE_RIPOSANTE } from './ui/GraficiAssociativi';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';
import { BottoneStampa } from './ui/BottoneStampa';

interface Props {
  fatture: FatturaTesoriere[];
  movimenti?: MovimentoPrimaNota[];
  rapporti?: RapportoIstituzionale[];
  tirocini?: Tirocinio[];
  protocolliEsistenti: string[];
}

type FiltroStatoScadenzario = 'tutti' | 'aperte' | 'scadute' | 'proforma' | 'saldate';

function escapeXml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function calcolaTotaliRighe(righe: RigaFattura[]) {
  let imponibile = 0;
  let ivaTotale = 0;

  for (const r of righe) {
    const q = Number(r.quantita) || 0;
    const p = Number(r.prezzoUnitario) || 0;
    const aliq = Number(r.aliquotaIvaPct) || 0;
    const rigaImp = q * p;
    const rigaIva = rigaImp * (aliq / 100);
    imponibile += rigaImp;
    ivaTotale += rigaIva;
  }

  return {
    imponibile: Number(imponibile.toFixed(2)),
    ivaTotale: Number(ivaTotale.toFixed(2)),
    totaleDocumento: Number((imponibile + ivaTotale).toFixed(2)),
  };
}

function suggerisciNumeroDocumento(
  fatture: FatturaTesoriere[],
  dir: FatturaTesoriere['direzione'],
  tipo: TipoDocumentoFattura,
  anno: string
): string {
  const prog = String(
    fatture.filter((f) => f.direzione === dir && getTipoDocumentoFattura(f) === tipo).length + 1
  ).padStart(3, '0');
  if (tipo === 'proforma') {
    return dir === 'emessa_vs_terzi' ? `PF-${anno}-${prog}` : `PFR-${anno}-${prog}`;
  }
  if (tipo === 'nota_credito') {
    return dir === 'emessa_vs_terzi' ? `NC-${anno}-${prog}` : `NCR-${anno}-${prog}`;
  }
  return dir === 'emessa_vs_terzi' ? `FE-${anno}-${prog}` : `FR-${anno}-${prog}`;
}

export default function ModuloTesoreriaFatture({
  fatture,
  movimenti = [],
  rapporti = [],
  tirocini = [],
  protocolliEsistenti,
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = oggiLocaleIso();

  const [filtroDirezione, setFiltroDirezione] = useState<'tutte' | FatturaTesoriere['direzione']>('tutte');
  const [filtroStato, setFiltroStato] = useState<FiltroStatoScadenzario>('tutti');
  const [filtroAnno, setFiltroAnno] = useState<string>('tutti');
  const [filtroAcronimo, setFiltroAcronimo] = useState<'tutti' | OrganoEmittenteProtocollo>('tutti');
  const [ricerca, setRicerca] = useState('');

  const [modaleAperta, setModaleAperta] = useState(false);
  const [salvataggioInCorso, setSalvataggioInCorso] = useState(false);
  const [fatturaInModifica, setFatturaInModifica] = useState<FatturaTesoriere | null>(null);

  // Form fattura (nuova / modifica)
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumentoFattura>('fattura');
  const [organoEmittente, setOrganoEmittente] = useState<OrganoEmittenteProtocollo>('TE');
  const [protocollo, setProtocollo] = useState('');
  const [direzione, setDirezione] = useState<FatturaTesoriere['direzione']>('emessa_vs_terzi');
  const [numeroFattura, setNumeroFattura] = useState('');
  const [numeroToccatoManualmente, setNumeroToccatoManualmente] = useState(false);
  const [dataEmissione, setDataEmissione] = useState(oggi);
  const [dataScadenza, setDataScadenza] = useState('');
  const [riferimentoFatturaStornataId, setRiferimentoFatturaStornataId] = useState('');
  const [soggettoTerzo, setSoggettoTerzo] = useState('');
  const [cfPivaTerzo, setCfPivaTerzo] = useState('');
  const [codiceDestinatarioSdi, setCodiceDestinatarioSdi] = useState('0000000');
  const [pecTerzo, setPecTerzo] = useState('');
  const [statoPagamento, setStatoPagamento] = useState<FatturaTesoriere['statoPagamento']>('da_pagare');
  const [rapportoId, setRapportoId] = useState('');
  const [tirocinioId, setTirocinioId] = useState('');
  const [mostraCollegamentiFattura, setMostraCollegamentiFattura] = useState(false);
  const [righe, setRighe] = useState<RigaFattura[]>([
    { descrizione: '', quantita: 1, prezzoUnitario: 0, aliquotaIvaPct: 0 },
  ]);
  const [note, setNote] = useState('');

  // Modale Registrazione Incasso / Pagamento Reale (Principio di Cassa RUNTS)
  const [fatturaMovimento, setFatturaMovimento] = useState<{
    fattura: FatturaTesoriere;
    stato: StatoFatturaCalcolato;
  } | null>(null);
  const [dataMovimento, setDataMovimento] = useState(oggi);
  const [importoMovimento, setImportoMovimento] = useState('');
  const [canaleMovimento, setCanaleMovimento] = useState<'banca' | 'cassa'>('banca');
  const [categoriaRuntsMovimento, setCategoriaRuntsMovimento] = useState('A.7');
  const [interessiMoraEur, setInteressiMoraEur] = useState('');
  const [descrizioneExtraMov, setDescrizioneExtraMov] = useState('');

  const anteprimaTotali = useMemo(() => calcolaTotaliRighe(righe), [righe]);

  const statiFatture = useMemo(() => {
    const map = new Map<string, StatoFatturaCalcolato>();
    for (const f of fatture) {
      map.set(
        f.id,
        calcolaStatoFattura(f, movimenti, fatture, { dataRiferimentoOggi: oggi })
      );
    }
    return map;
  }, [fatture, movimenti, oggi]);

  const anniDisponibili = useMemo(() => {
    const s = new Set<string>([oggi.slice(0, 4)]);
    for (const f of fatture) {
      const yr = parseProtocollo(f.protocollo).anno || f.dataEmissione?.slice(0, 4);
      if (yr) s.add(yr);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [fatture, oggi]);

  const fattureFiltrate = useMemo(() => {
    return [...fatture]
      .filter((f) => {
        if (filtroDirezione !== 'tutte' && f.direzione !== filtroDirezione) return false;
        const statoCalc = statiFatture.get(f.id);
        if (filtroStato === 'aperte') {
          if (
            !statoCalc ||
            (statoCalc.statoScadenza !== 'da_pagare' &&
              statoCalc.statoScadenza !== 'parziale' &&
              statoCalc.statoScadenza !== 'scaduta')
          ) {
            return false;
          }
        } else if (filtroStato === 'scadute') {
          if (!statoCalc || statoCalc.statoScadenza !== 'scaduta') return false;
        } else if (filtroStato === 'proforma') {
          if (!statoCalc || statoCalc.tipoDocumento !== 'proforma') return false;
        } else if (filtroStato === 'saldate') {
          if (!statoCalc || statoCalc.statoScadenza !== 'saldata') return false;
        }

        const acr = f.organoEmittente || parseProtocollo(f.protocollo).acronimo || 'TE';
        return matchRicercaProtocollo({
          protocollo: f.protocollo,
          data: f.dataEmissione,
          acronimoFallback: acr,
          filtroAnno,
          filtroAcronimo,
          query: ricerca,
          altriCampi: [f.numeroFattura, f.soggettoTerzo, f.cfPivaTerzo, f.note, f.numeroFatturaDefinitiva],
        });
      })
      .sort((a, b) => (b.dataEmissione || '').localeCompare(a.dataEmissione || ''));
  }, [fatture, statiFatture, filtroDirezione, filtroStato, filtroAnno, filtroAcronimo, ricerca]);

  const stampaElencoFatture = () => {
    const ordinati = [...fattureFiltrate].sort((a, b) => {
      const cmp = (a.dataEmissione || '').localeCompare(b.dataEmissione || '');
      if (cmp !== 0) return cmp;
      return (a.numeroFattura || '').localeCompare(b.numeroFattura || '');
    });
    const annoMese = calcolaEtichettaAnnoMese(
      ordinati.map((f) => f.dataEmissione),
      filtroAnno
    );
    const totale = ordinati.reduce((acc, f) => {
      const isNc = getTipoDocumentoFattura(f) === 'nota_credito';
      return acc + (isNc ? -Math.abs(f.totaleDocumento || 0) : f.totaleDocumento || 0);
    }, 0);
    const righeHtml = ordinati
      .map((f) => {
        const sc = statiFatture.get(f.id);
        const dirTxt = f.direzione === 'emessa_vs_terzi' ? 'Emessa' : 'Ricevuta';
        const tipoDoc = getTipoDocumentoFattura(f).toUpperCase().replace('_', ' ');
        return `
          <tr>
            <td class="pdf-nowrap">${escapeHtml(f.dataEmissione)}</td>
            <td class="pdf-nowrap">${escapeHtml(f.protocollo || '—')}</td>
            <td class="pdf-nowrap">${escapeHtml(f.numeroFattura || '—')}</td>
            <td>${escapeHtml(dirTxt)} · ${escapeHtml(tipoDoc)}</td>
            <td>${escapeHtml(f.soggettoTerzo || '—')}${f.cfPivaTerzo ? `<br /><small>${escapeHtml(f.cfPivaTerzo)}</small>` : ''}</td>
            <td class="pdf-nowrap">${escapeHtml(sc ? sc.statoScadenza.toUpperCase() : f.statoPagamento.toUpperCase())}</td>
            <td class="pdf-text-right pdf-nowrap"><strong>${escapeHtml(formatEuro(f.totaleDocumento || 0))}</strong></td>
          </tr>
        `;
      })
      .join('');

    const corpoHtml = `
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Protocollo</th>
            <th>Numero</th>
            <th>Tipo</th>
            <th>Controparte</th>
            <th>Stato</th>
            <th class="pdf-text-right">Totale</th>
          </tr>
        </thead>
        <tbody>
          ${righeHtml || '<tr><td colspan="7" class="pdf-empty">Nessun documento trovato per i filtri selezionati.</td></tr>'}
        </tbody>
        <tfoot>
          <tr>
            <th colspan="6" class="pdf-text-right">Totale netto documenti (note di credito dedotte)</th>
            <th class="pdf-text-right pdf-nowrap">${escapeHtml(formatEuro(totale))}</th>
          </tr>
        </tfoot>
      </table>
    `;

    stampaDocumentoHtml('Elenco Fatture & Documenti', corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      nomeFilePdf: `Fatture_${filtroAcronimo}_${annoMese}.pdf`,
      sottotitolo: `Protocollo: <strong>${escapeHtml(filtroAcronimo)}</strong> · Periodo: <strong>${escapeHtml(annoMese)}</strong> · Documenti: <strong>${ordinati.length}</strong>`,
      stiliExtra: 'table { font-size: 8px; } th, td { padding: 4px 5px; }',
    });
  };

  const riepilogoKpi = useMemo(() => {
    let totaleEmesso = 0;
    let totaleRicevuto = 0;
    let creditiAperti = 0;
    let debitiAperti = 0;
    let scaduteCount = 0;
    let proformaAperteCount = 0;

    for (const f of fatture) {
      const calc = statiFatture.get(f.id);
      if (!calc) continue;
      if (calc.statoScadenza === 'annullata') continue;

      if (calc.tipoDocumento === 'proforma') {
        if (calc.statoScadenza === 'proforma_aperta') proformaAperteCount += 1;
        continue;
      }

      if (calc.statoScadenza === 'scaduta') scaduteCount += 1;

      const segno = calc.tipoDocumento === 'nota_credito' ? -1 : 1;
      if (f.direzione === 'emessa_vs_terzi') {
        totaleEmesso += segno * (f.totaleDocumento || 0);
        if (calc.tipoDocumento === 'fattura') creditiAperti += calc.residuoAperto;
      } else {
        totaleRicevuto += segno * (f.totaleDocumento || 0);
        if (calc.tipoDocumento === 'fattura') debitiAperti += calc.residuoAperto;
      }
    }

    return {
      totaleEmesso: Number(totaleEmesso.toFixed(2)),
      totaleRicevuto: Number(totaleRicevuto.toFixed(2)),
      creditiAperti: Number(creditiAperti.toFixed(2)),
      debitiAperti: Number(debitiAperti.toFixed(2)),
      scaduteCount,
      proformaAperteCount,
    };
  }, [fatture, statiFatture]);

  const candidatiStorno = useMemo(
    () =>
      fatture.filter(
        (f) =>
          f.id !== fatturaInModifica?.id &&
          f.direzione === direzione &&
          getTipoDocumentoFattura(f) === 'fattura' &&
          f.statoPagamento !== 'annullata'
      ),
    [fatture, fatturaInModifica, direzione]
  );

  const apriNuovaFattura = (
    dir: FatturaTesoriere['direzione'],
    tipoIniziale: TipoDocumentoFattura = 'fattura'
  ) => {
    const anno = oggi.slice(0, 4);
    setFatturaInModifica(null);
    setTipoDocumento(tipoIniziale);
    setOrganoEmittente('TE');
    setProtocollo(generaNumeroProtocollo(oggi, protocolliEsistenti, 'TE'));
    setDirezione(dir);
    setNumeroFattura(suggerisciNumeroDocumento(fatture, dir, tipoIniziale, anno));
    setNumeroToccatoManualmente(false);
    setDataEmissione(oggi);
    setDataScadenza('');
    setRiferimentoFatturaStornataId('');
    setSoggettoTerzo('');
    setCfPivaTerzo('');
    setCodiceDestinatarioSdi('0000000');
    setPecTerzo('');
    setStatoPagamento('da_pagare');
    setRapportoId('');
    setTirocinioId('');
    setMostraCollegamentiFattura(false);
    setRighe([{ descrizione: '', quantita: 1, prezzoUnitario: 0, aliquotaIvaPct: 0 }]);
    setNote('');
    setModaleAperta(true);
  };

  const handleCambioTipoDocumento = (nuovoTipo: TipoDocumentoFattura) => {
    setTipoDocumento(nuovoTipo);
    if (!fatturaInModifica && !numeroToccatoManualmente) {
      const anno = (dataEmissione || oggi).slice(0, 4);
      setNumeroFattura(suggerisciNumeroDocumento(fatture, direzione, nuovoTipo, anno));
    }
  };

  const handleCambioOrganoNuovo = (nuovoOrgano: OrganoEmittenteProtocollo) => {
    setOrganoEmittente(nuovoOrgano);
    if (!fatturaInModifica) {
      setProtocollo(generaNumeroProtocollo(dataEmissione, protocolliEsistenti, nuovoOrgano));
    }
  };

  const apriModificaFattura = (f: FatturaTesoriere) => {
    const acrParsed = parseProtocollo(f.protocollo).acronimo;
    const org: OrganoEmittenteProtocollo =
      f.organoEmittente || (acrParsed === 'PR' ? 'PR' : 'TE');
    setFatturaInModifica(f);
    setTipoDocumento(getTipoDocumentoFattura(f));
    setOrganoEmittente(org);
    setProtocollo(f.protocollo || generaNumeroProtocollo(f.dataEmissione || oggi, protocolliEsistenti, org));
    setDirezione(f.direzione);
    setNumeroFattura(f.numeroFattura);
    setNumeroToccatoManualmente(true);
    setDataEmissione(f.dataEmissione);
    setDataScadenza(f.dataScadenza || '');
    setRiferimentoFatturaStornataId(f.riferimentoFatturaStornataId || '');
    setSoggettoTerzo(f.soggettoTerzo);
    setCfPivaTerzo(f.cfPivaTerzo || '');
    setCodiceDestinatarioSdi(f.codiceDestinatarioSdi || '0000000');
    setPecTerzo(f.pecTerzo || '');
    setStatoPagamento(f.statoPagamento);
    setRapportoId(f.rapportoId || '');
    setTirocinioId(f.tirocinioId || '');
    setMostraCollegamentiFattura(true);
    setRighe(
      f.righe?.length
        ? f.righe.map((r) => ({ ...r }))
        : [{ descrizione: '', quantita: 1, prezzoUnitario: 0, aliquotaIvaPct: 0 }]
    );
    setNote(f.note || '');
    setModaleAperta(true);
  };

  const aggiornaRiga = (idx: number, campo: keyof RigaFattura, valore: string | number) => {
    setRighe((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        if (campo === 'descrizione') return { ...r, descrizione: String(valore) };
        return { ...r, [campo]: Number(valore) };
      })
    );
  };

  const aggiungiRiga = () => {
    setRighe((prev) => [...prev, { descrizione: '', quantita: 1, prezzoUnitario: 0, aliquotaIvaPct: 0 }]);
  };

  const rimuoviRiga = (idx: number) => {
    if (righe.length <= 1) return;
    setRighe((prev) => prev.filter((_, i) => i !== idx));
  };

  const salvaFattura = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvataggioInCorso || !soggettoTerzo.trim() || !numeroFattura.trim()) return;

    const righeValide = righe.map((r) => ({
      descrizione: r.descrizione.trim() || 'Prestazione / Servizio',
      quantita: Math.max(0.01, Number(r.quantita) || 1),
      prezzoUnitario: Math.max(0, Number(r.prezzoUnitario) || 0),
      aliquotaIvaPct: Math.max(0, Number(r.aliquotaIvaPct) || 0),
    }));

    const tot = calcolaTotaliRighe(righeValide);
    const numTrim = numeroFattura.trim();
    const annoDoc = (dataEmissione || oggi).slice(0, 4);
    const dupNum = fatture.find(
      (x) =>
        x.id !== fatturaInModifica?.id &&
        x.direzione === direzione &&
        getTipoDocumentoFattura(x) === tipoDocumento &&
        (x.dataEmissione || '').slice(0, 4) === annoDoc &&
        x.numeroFattura.trim().toUpperCase() === numTrim.toUpperCase()
    );
    if (dupNum) {
      notifica(`Numero documento "${numTrim}" già presente nell'anno ${annoDoc} per questa tipologia/direzione.`, 'error');
      return;
    }

    if (dataScadenza.trim() && dataEmissione && dataScadenza.trim() < dataEmissione) {
      notifica('La data di scadenza non può essere antecedente alla data di emissione.', 'error');
      return;
    }

    const prot =
      protocollo.trim() ||
      generaNumeroProtocollo(dataEmissione, protocolliEsistenti, organoEmittente);
    const protDup =
      prot.toUpperCase() !== (fatturaInModifica?.protocollo || '').trim().toUpperCase() &&
      protocolliEsistenti.some((p) => p.trim().toUpperCase() === prot.toUpperCase());
    if (protDup) {
      const okDup = await conferma({
        titolo: 'Protocollo già esistente',
        messaggio: `Il protocollo "${prot}" risulta già assegnato in Albo. Continuare comunque?`,
        testoConferma: 'Salva comunque',
      });
      if (!okDup) return;
    }

    if (fatturaInModifica) {
      const stEsistente = statiFatture.get(fatturaInModifica.id);
      if (stEsistente && tot.totaleDocumento + 0.005 < stEsistente.totaleRegolato) {
        notifica(
          `Il totale documento (${formatEuro(tot.totaleDocumento)}) non può essere inferiore a quanto già regolato in Prima Nota (${formatEuro(stEsistente.totaleRegolato)}).`,
          'error'
        );
        return;
      }
      if (
        statoPagamento === 'annullata' &&
        fatturaInModifica.statoPagamento !== 'annullata' &&
        stEsistente &&
        stEsistente.movimentiCollegati.length > 0
      ) {
        const okAnn = await conferma({
          titolo: 'Annulla documento con movimenti collegati',
          messaggio: `Esistono ${stEsistente.movimentiCollegati.length} movimenti in Prima Nota collegati a ${fatturaInModifica.numeroFattura}. Annullare la fattura non elimina i movimenti di cassa/banca: procedere?`,
          testoConferma: 'Annulla documento',
        });
        if (!okAnn) return;
      }
    }

    const payload = {
      tipoDocumento,
      protocollo: prot,
      organoEmittente,
      direzione,
      numeroFattura: numTrim,
      dataEmissione,
      dataScadenza: dataScadenza.trim() || null,
      riferimentoFatturaStornataId:
        tipoDocumento === 'nota_credito' && riferimentoFatturaStornataId
          ? riferimentoFatturaStornataId
          : null,
      soggettoTerzo: soggettoTerzo.trim(),
      cfPivaTerzo: cfPivaTerzo.trim() || null,
      codiceDestinatarioSdi: codiceDestinatarioSdi.trim() || '0000000',
      pecTerzo: pecTerzo.trim() || null,
      righe: righeValide,
      imponibile: tot.imponibile,
      ivaTotale: tot.ivaTotale,
      totaleDocumento: tot.totaleDocumento,
      statoPagamento: tipoDocumento === 'proforma' && statoPagamento !== 'annullata' ? 'da_pagare' : statoPagamento,
      rapportoId: rapportoId || null,
      tirocinioId: tirocinioId || null,
      note: note.trim() || null,
    };

    setSalvataggioInCorso(true);
    try {
      if (fatturaInModifica) {
        await updateDoc(doc(db, 'fatture', fatturaInModifica.id), payload);
        notifica('Documento aggiornato.', 'success');
      } else {
        await addDoc(collection(db, 'fatture'), {
          ...payload,
          dataSaldoEffettivo: null,
          proformaOrigineId: null,
          numeroFatturaDefinitiva: null,
          registrataInPrimaNota: false,
        });
        notifica(
          tipoDocumento === 'proforma'
            ? 'Pro-Forma registrata (non fiscale).'
            : tipoDocumento === 'nota_credito'
              ? 'Nota di Credito registrata.'
              : 'Fattura salvata.',
          'success'
        );
      }

      setModaleAperta(false);
      setFatturaInModifica(null);
    } catch (err: any) {
      notifica(`Errore salvataggio documento: ${err?.message || 'operazione non riuscita'}`, 'error');
    } finally {
      setSalvataggioInCorso(false);
    }
  };

  const convertiProformaInFattura = async (pf: FatturaTesoriere) => {
    if (salvataggioInCorso) return;
    const anno = oggi.slice(0, 4);
    const org: OrganoEmittenteProtocollo =
      pf.organoEmittente || (parseProtocollo(pf.protocollo).acronimo === 'PR' ? 'PR' : 'TE');
    const nuovoNum = suggerisciNumeroDocumento(fatture, pf.direzione, 'fattura', anno);
    const nuovoProt = generaNumeroProtocollo(oggi, protocolliEsistenti, org);

    const ok = await conferma({
      titolo: 'Converti Pro-Forma in Fattura Definitiva',
      messaggio: `Emettere fattura definitiva ${nuovoNum} (${nuovoProt}) datata ${oggi} dalla pro-forma ${pf.numeroFattura}? (Art. 21 DPR 633/72 — invio SdI entro 12 giorni dall'incasso)`,
      testoConferma: 'Converti in Fattura',
    });
    if (!ok) return;

    setSalvataggioInCorso(true);
    try {
      const batch = writeBatch(db);
      const nuovaFatturaRef = doc(collection(db, 'fatture'));
      batch.set(nuovaFatturaRef, {
        tipoDocumento: 'fattura',
        protocollo: nuovoProt,
        organoEmittente: org,
        direzione: pf.direzione,
        numeroFattura: nuovoNum,
        dataEmissione: oggi,
        dataScadenza: pf.dataScadenza || oggi,
        dataSaldoEffettivo: null,
        proformaOrigineId: pf.id,
        numeroFatturaDefinitiva: null,
        riferimentoFatturaStornataId: null,
        soggettoTerzo: pf.soggettoTerzo,
        cfPivaTerzo: pf.cfPivaTerzo || null,
        codiceDestinatarioSdi: pf.codiceDestinatarioSdi || '0000000',
        pecTerzo: pf.pecTerzo || null,
        righe: pf.righe || [],
        imponibile: pf.imponibile || 0,
        ivaTotale: pf.ivaTotale || 0,
        totaleDocumento: pf.totaleDocumento || 0,
        statoPagamento: 'da_pagare',
        registrataInPrimaNota: false,
        rapportoId: pf.rapportoId || null,
        tirocinioId: pf.tirocinioId || null,
        note: [pf.note, `Generata da Pro-Forma ${pf.numeroFattura} del ${pf.dataEmissione}`]
          .filter(Boolean)
          .join(' · '),
      });

      batch.update(doc(db, 'fatture', pf.id), {
        statoPagamento: 'annullata',
        numeroFatturaDefinitiva: nuovoNum,
      });

      await batch.commit();
      notifica(`Fattura definitiva ${nuovoNum} creata dalla Pro-Forma.`, 'success');
    } catch (err: any) {
      notifica(`Errore conversione Pro-Forma: ${err?.message || 'operazione non riuscita'}`, 'error');
    } finally {
      setSalvataggioInCorso(false);
    }
  };

  const apriModaleRegistraMovimento = (f: FatturaTesoriere, stato: StatoFatturaCalcolato) => {
    const isEmessa = f.direzione === 'emessa_vs_terzi';
    const baseResiduo = stato.residuoAperto > 0 ? stato.residuoAperto : f.totaleDocumento || 0;
    setFatturaMovimento({ fattura: f, stato });
    setDataMovimento(oggi);
    setImportoMovimento(baseResiduo.toFixed(2));
    setCanaleMovimento('banca');
    setCategoriaRuntsMovimento(isEmessa ? 'A.7' : 'A.2');
    setInteressiMoraEur('');
    setDescrizioneExtraMov('');
  };

  const confermaMovimentoPrimaNota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fatturaMovimento || salvataggioInCorso) return;

    const { fattura, stato } = fatturaMovimento;
    const importoNum = Number(importoMovimento);
    const moraNum = interessiMoraEur.trim() ? Number(interessiMoraEur) : 0;

    if (!Number.isFinite(importoNum) || importoNum <= 0) {
      notifica("Inserisci un importo valido maggiore di 0.", 'error');
      return;
    }
    if (!Number.isFinite(moraNum) || moraNum < 0) {
      notifica('Gli interessi di mora non possono essere negativi.', 'error');
      return;
    }
    if (!dataMovimento) {
      notifica('Seleziona la data effettiva di incasso/pagamento.', 'error');
      return;
    }

    const isEmessa = fattura.direzione === 'emessa_vs_terzi';
    const org: OrganoEmittenteProtocollo =
      fattura.organoEmittente || (parseProtocollo(fattura.protocollo).acronimo === 'PR' ? 'PR' : 'TE');
    const protOrigine =
      fattura.protocollo ||
      generaNumeroProtocollo(fattura.dataEmissione || dataMovimento, protocolliEsistenti, org);

    const isNotaCredito = stato.tipoDocumento === 'nota_credito';
    const tipoMov: 'entrata' | 'uscita' = isNotaCredito
      ? isEmessa
        ? 'uscita'
        : 'entrata'
      : isEmessa
        ? 'entrata'
        : 'uscita';

    const etichettaBase = isNotaCredito
      ? 'Rimborso Nota Credito'
      : isEmessa
        ? 'Incasso fattura'
        : 'Pagamento fattura';
    const isAcconto = importoNum + 0.005 < stato.residuoAperto;
    const extraTxt = descrizioneExtraMov.trim() ? ` · ${descrizioneExtraMov.trim()}` : '';

    setSalvataggioInCorso(true);
    try {
      const batch = writeBatch(db);
      const movRef = doc(collection(db, 'primanota'));
      batch.set(movRef, {
        protocollo: protOrigine,
        organoEmittente: org,
        data: dataMovimento,
        tipo: tipoMov,
        canale: canaleMovimento,
        importo: Number(importoNum.toFixed(2)),
        categoriaRunts: categoriaRuntsMovimento,
        descrizione: `${etichettaBase}${isAcconto ? ' (Acconto)' : ''} n. ${fattura.numeroFattura} del ${fattura.dataEmissione} (${protOrigine}) — ${fattura.soggettoTerzo}${extraTxt}`,
        socioId: null,
        numeroRicevuta: fattura.numeroFattura,
        allegati: [],
        fatturaId: fattura.id,
        rapportoId: fattura.rapportoId || null,
        tirocinioId: fattura.tirocinioId || null,
      });

      if (moraNum > 0) {
        const moraRef = doc(collection(db, 'primanota'));
        batch.set(moraRef, {
          protocollo: protOrigine,
          organoEmittente: org,
          data: dataMovimento,
          tipo: tipoMov,
          canale: canaleMovimento,
          importo: Number(moraNum.toFixed(2)),
          categoriaRunts: isEmessa ? 'D.1' : 'E.5',
          descrizione: `Interessi di mora / ritardato pagamento (Art. 15 DPR 633/72) su fattura ${fattura.numeroFattura} — ${fattura.soggettoTerzo}`,
          socioId: null,
          numeroRicevuta: fattura.numeroFattura,
          allegati: [],
          fatturaId: fattura.id,
          rapportoId: fattura.rapportoId || null,
          tirocinioId: fattura.tirocinioId || null,
        });
      }

      const nuovoResiduo = Number(Math.max(0, stato.residuoAperto - importoNum).toFixed(2));
      const nuovoStato: FatturaTesoriere['statoPagamento'] =
        nuovoResiduo <= 0.005
          ? isEmessa
            ? 'incassata'
            : 'pagata'
          : 'parzialmente_saldata';

      batch.update(doc(db, 'fatture', fattura.id), {
        registrataInPrimaNota: true,
        protocollo: protOrigine,
        organoEmittente: org,
        dataSaldoEffettivo: dataMovimento,
        statoPagamento: nuovoStato,
      });

      await batch.commit();

      setFatturaMovimento(null);
      notifica(
        nuovoResiduo <= 0.005
          ? `Movimento registrato in Prima Nota (${dataMovimento}) e fattura saldata.`
          : `Acconto di ${formatEuro(importoNum)} registrato al ${dataMovimento}. Residuo aperto: ${formatEuro(nuovoResiduo)}.`,
        'success'
      );
    } catch (err: any) {
      notifica(`Errore registrazione in Prima Nota: ${err?.message || 'operazione non riuscita'}`, 'error');
    } finally {
      setSalvataggioInCorso(false);
    }
  };

  const eliminaFattura = async (f: FatturaTesoriere) => {
    const movCollegati = movimenti.filter((m) => m.fatturaId === f.id);
    const avvisoMov =
      movCollegati.length > 0
        ? ` Attenzione: esistono ${movCollegati.length} movimenti in Prima Nota collegati che resteranno in Prima Nota per preservare i saldi Cassa/Banca.`
        : '';

    const ok = await conferma({
      titolo: 'Elimina Documento',
      messaggio: `Eliminare ${f.numeroFattura} (${f.soggettoTerzo})?${avvisoMov}`,
      testoConferma: 'Elimina',
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'fatture', f.id));
      if (fatturaInModifica?.id === f.id) {
        setFatturaInModifica(null);
        setModaleAperta(false);
      }
      notifica(`Documento ${f.numeroFattura} eliminato.`, 'success');
    } catch (err: any) {
      notifica(err?.message || "Errore durante l'eliminazione del documento.", 'error');
    }
  };

  const esportaXmlFatturaElettronica = (f: FatturaTesoriere) => {
    const tipo = getTipoDocumentoFattura(f);
    if (f.direzione !== 'emessa_vs_terzi') {
      notifica('Solo le fatture emesse verso terzi possono essere esportate verso il Sistema di Interscambio (SdI).', 'error');
      return;
    }
    if (tipo === 'proforma') {
      notifica('Una fattura Pro-Forma non può essere esportata verso SdI (Art. 6 DPR 633/72). Convertila prima in Fattura definitiva.', 'error');
      return;
    }

    const xmlTipoDoc = tipo === 'nota_credito' ? 'TD04' : 'TD01';
    const fatturaStornata =
      tipo === 'nota_credito' && f.riferimentoFatturaStornataId
        ? fatture.find((x) => x.id === f.riferimentoFatturaStornataId)
        : undefined;

    const righeDoc = f.righe || [];
    const riepilogoIvaMap = new Map<number, { imponibile: number; imposta: number }>();
    const dettaglioXml = righeDoc
      .map((r, index) => {
        const q = Number(r.quantita) || 1;
        const p = Number(r.prezzoUnitario) || 0;
        const aliq = Number(r.aliquotaIvaPct) || 0;
        const totRiga = Number((q * p).toFixed(2));
        const impRiga = Number((totRiga * (aliq / 100)).toFixed(2));
        const cur = riepilogoIvaMap.get(aliq) || { imponibile: 0, imposta: 0 };
        cur.imponibile = Number((cur.imponibile + totRiga).toFixed(2));
        cur.imposta = Number((cur.imposta + impRiga).toFixed(2));
        riepilogoIvaMap.set(aliq, cur);

        const naturaXml = aliq === 0 ? '\n        <Natura>N2.2</Natura>' : '';
        return `
      <DettaglioLinee>
        <NumeroLinea>${index + 1}</NumeroLinea>
        <Descrizione>${escapeXml(r.descrizione)}</Descrizione>
        <Quantita>${q.toFixed(2)}</Quantita>
        <PrezzoUnitario>${p.toFixed(2)}</PrezzoUnitario>
        <PrezzoTotale>${totRiga.toFixed(2)}</PrezzoTotale>
        <AliquotaIVA>${aliq.toFixed(2)}</AliquotaIVA>${naturaXml}
      </DettaglioLinee>`;
      })
      .join('');

    const riepilogoXml = Array.from(riepilogoIvaMap.entries())
      .map(([aliq, vals]) => {
        const naturaRiep =
          aliq === 0
            ? '\n        <Natura>N2.2</Natura>'
            : '\n        <EsigibilitaIVA>I</EsigibilitaIVA>';
        return `
      <DatiRiepilogo>
        <AliquotaIVA>${aliq.toFixed(2)}</AliquotaIVA>${naturaRiep}
        <ImponibileImporto>${vals.imponibile.toFixed(2)}</ImponibileImporto>
        <Imposta>${vals.imposta.toFixed(2)}</Imposta>
      </DatiRiepilogo>`;
      })
      .join('');

    const xmlCollegata = fatturaStornata
      ? `
    <DatiFattureCollegate>
      <IdDocumento>${escapeXml(fatturaStornata.numeroFattura)}</IdDocumento>
      <Data>${escapeXml(fatturaStornata.dataEmissione)}</Data>
    </DatiFattureCollegate>`
      : '';

    const anagEnte = getAnagraficaEnteStampa();
    const cfEnteXml = (anagEnte?.codiceFiscale || BRAND.codiceFiscaleEnte || '00000000000').trim().toUpperCase();
    const pivaEnteXml = (anagEnte?.partitaIva || '').replace(/\s+/g, '');
    const regimeXml = anagEnte?.regimeFiscaleXml || 'RF01';
    const denomEnteXml = formatDenominazioneEnte(anagEnte);
    const progInvio = (f.numeroFattura || '00001').replace(/[^A-Za-z0-9]/g, '').slice(-10) || '00001';

    const sedeCedInd = (anagEnte?.indirizzoSedeLegale || 'Da completare in Anagrafica Ente').trim();
    const sedeCedCap = (anagEnte?.capSedeLegale || '00000').replace(/\D/g, '').padStart(5, '0').slice(0, 5);
    const sedeCedComune = (anagEnte?.comuneSedeLegale || 'N/D').trim();
    const sedeCedProv = (anagEnte?.provinciaSedeLegale || '').trim().toUpperCase().slice(0, 2);

    const idFiscaleIvaCedente = pivaEnteXml
      ? `
        <IdFiscaleIVA>
          <IdPaese>IT</IdPaese>
          <IdCodice>${escapeXml(pivaEnteXml)}</IdCodice>
        </IdFiscaleIVA>`
      : '';

    const terzoIdRaw = (f.cfPivaTerzo || '').replace(/\s+/g, '').toUpperCase();
    const terzoIsPiva = /^\d{11}$/.test(terzoIdRaw);
    const terzoIdBlock = terzoIsPiva
      ? `<IdFiscaleIVA>
          <IdPaese>IT</IdPaese>
          <IdCodice>${escapeXml(terzoIdRaw)}</IdCodice>
        </IdFiscaleIVA>`
      : `<CodiceFiscale>${escapeXml(terzoIdRaw || '00000000000')}</CodiceFiscale>`;

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<p:FatturaElettronica versione="FPR12" xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2">
  <FatturaElettronicaHeader>
    <DatiTrasmissione>
      <IdTrasmittente>
        <IdPaese>IT</IdPaese>
        <IdCodice>${escapeXml(pivaEnteXml || cfEnteXml)}</IdCodice>
      </IdTrasmittente>
      <ProgressivoInvio>${escapeXml(progInvio)}</ProgressivoInvio>
      <FormatoTrasmissione>FPR12</FormatoTrasmissione>
      <CodiceDestinatario>${escapeXml((f.codiceDestinatarioSdi || '0000000').trim().toUpperCase())}</CodiceDestinatario>
      ${f.pecTerzo ? `<PECDestinatario>${escapeXml(f.pecTerzo.trim())}</PECDestinatario>` : ''}
    </DatiTrasmissione>
    <CedentePrestatore>
      <DatiAnagrafici>${idFiscaleIvaCedente}
        <CodiceFiscale>${escapeXml(cfEnteXml)}</CodiceFiscale>
        <Anagrafica>
          <Denominazione>${escapeXml(denomEnteXml)}</Denominazione>
        </Anagrafica>
        <RegimeFiscale>${escapeXml(regimeXml)}</RegimeFiscale>
      </DatiAnagrafici>
      <Sede>
        <Indirizzo>${escapeXml(sedeCedInd)}</Indirizzo>
        <CAP>${escapeXml(sedeCedCap)}</CAP>
        <Comune>${escapeXml(sedeCedComune)}</Comune>${sedeCedProv ? `\n        <Provincia>${escapeXml(sedeCedProv)}</Provincia>` : ''}
        <Nazione>IT</Nazione>
      </Sede>
    </CedentePrestatore>
    <CessionarioCommittente>
      <DatiAnagrafici>
        ${terzoIdBlock}
        <Anagrafica>
          <Denominazione>${escapeXml(f.soggettoTerzo)}</Denominazione>
        </Anagrafica>
      </DatiAnagrafici>
      <Sede>
        <Indirizzo>Da verificare prima di invio SdI</Indirizzo>
        <CAP>00000</CAP>
        <Comune>N/D</Comune>
        <Nazione>IT</Nazione>
      </Sede>
    </CessionarioCommittente>
  </FatturaElettronicaHeader>
  <FatturaElettronicaBody>
    <DatiGenerali>
      <DatiGeneraliDocumento>
        <TipoDocumento>${xmlTipoDoc}</TipoDocumento>
        <Divisa>EUR</Divisa>
        <Data>${escapeXml(f.dataEmissione)}</Data>
        <Numero>${escapeXml(f.numeroFattura)}</Numero>
        <ImportoTotaleDocumento>${(f.totaleDocumento || 0).toFixed(2)}</ImportoTotaleDocumento>
      </DatiGeneraliDocumento>${xmlCollegata}
    </DatiGenerali>
    <DatiBeniServizi>${dettaglioXml}${riepilogoXml}
    </DatiBeniServizi>
  </FatturaElettronicaBody>
</p:FatturaElettronica>`;

    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FatturaPA_${xmlTipoDoc}_${progInvio}.xml`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5_000);
    if (!pivaEnteXml || !anagEnte?.indirizzoSedeLegale) {
      notifica('Bozza XML FPR12 esportata: completare P.IVA/Sede Ente e indirizzo cliente prima dell’invio a SdI.', 'info');
    }
  };

  const stampaFattura = (f: FatturaTesoriere) => {
    const tipo = getTipoDocumentoFattura(f);
    const titoloStampa =
      tipo === 'proforma'
        ? 'Avviso Pro-Forma / Richiesta Pagamento (Non valido ai fini fiscali — Art. 6 DPR 633/72)'
        : tipo === 'nota_credito'
          ? `Nota di Credito TD04 ${f.direzione === 'emessa_vs_terzi' ? 'Emessa' : 'Ricevuta'}`
          : f.direzione === 'emessa_vs_terzi'
            ? 'Fattura Emessa vs Terzi'
            : 'Fattura Ricevuta da Terzi';

    const righeHtml = (f.righe || [])
      .map(
        (r) => `
        <tr>
          <td>${escapeHtml(r.descrizione)}</td>
          <td class="pdf-text-right pdf-nowrap">${r.quantita}</td>
          <td class="pdf-text-right pdf-nowrap">${escapeHtml(formatEuro(r.prezzoUnitario))}</td>
          <td class="pdf-text-right pdf-nowrap">${r.aliquotaIvaPct}%</td>
          <td class="pdf-text-right pdf-nowrap"><strong>${escapeHtml(formatEuro(r.quantita * r.prezzoUnitario))}</strong></td>
        </tr>
      `
      )
      .join('');

    const corpoHtml = `
      ${
        tipo === 'proforma'
          ? `<div style="background:#fffbeb;border:1px solid #d97706;border-radius:6px;padding:8px 10px;font-size:10.5px;margin-bottom:10px;break-inside:avoid;">Documento privo di valenza fiscale e IVA (Art. 6 DPR 633/72). La fattura elettronica definitiva verrà emessa entro 12 giorni dall&apos;incasso (Art. 21 DPR 633/72).</div>`
          : ''
      }
      <table>
        <thead>
          <tr>
            <th style="width:48%;">Descrizione</th>
            <th style="width:10%;" class="pdf-text-right">Q.tà</th>
            <th style="width:15%;" class="pdf-text-right">Prezzo Un.</th>
            <th style="width:10%;" class="pdf-text-right">IVA</th>
            <th style="width:17%;" class="pdf-text-right">Imponibile Riga</th>
          </tr>
        </thead>
        <tbody>${righeHtml}</tbody>
      </table>
      <div class="pdf-box pdf-text-right totals" style="margin-top:12px;">
        <div>Imponibile: <strong>${escapeHtml(formatEuro(f.imponibile))}</strong></div>
        <div>IVA: <strong>${escapeHtml(formatEuro(f.ivaTotale))}</strong></div>
        <div style="font-size:13px;color:#012169;margin-top:4px;">Totale Documento: <strong>${escapeHtml(formatEuro(f.totaleDocumento))}</strong></div>
      </div>
    `;

    stampaDocumentoHtml(titoloStampa, corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      sottotitolo: `Numero: <strong>${escapeHtml(f.numeroFattura)}</strong> · Data: <strong>${escapeHtml(f.dataEmissione)}</strong>${f.dataScadenza ? ` · Scadenza: <strong>${escapeHtml(f.dataScadenza)}</strong>` : ''} · Controparte: <strong>${escapeHtml(f.soggettoTerzo)}</strong>${f.cfPivaTerzo ? ` · C.F./P.IVA: ${escapeHtml(f.cfPivaTerzo)}` : ''}`,
    });
  };

  const vociMovimentoDisponibili = useMemo(() => {
    if (!fatturaMovimento) return [];
    const { fattura, stato } = fatturaMovimento;
    const isEmessa = fattura.direzione === 'emessa_vs_terzi';
    const isNotaCredito = stato.tipoDocumento === 'nota_credito';
    return isNotaCredito
      ? isEmessa
        ? VOCI_RUNTS_USCITE
        : VOCI_RUNTS_ENTRATE
      : isEmessa
        ? VOCI_RUNTS_ENTRATE
        : VOCI_RUNTS_USCITE;
  }, [fatturaMovimento]);

  return (
    <div className="space-y-5">
      <GuidaModulo
        titolo="Guida Rapida Fatture, Pro-Forma, Note di Credito & Cavallo d'Anno"
        sintesi="Come gestire pagamenti in ritardo o tra dicembre e gennaio in piena compliance RUNTS"
        punti={[
          {
            titolo: 'Pro-Forma (Art. 6 DPR 633/72)',
            dettaglio:
              'Emetti una Pro-Forma prima di incassare per evitare di inviare allo SdI documenti non ancora pagati. Dopo il bonifico convertila con un clic in Fattura TD01.',
          },
          {
            titolo: 'Incassi Tardivi & Acconti',
            dettaglio:
              'Usa il bottone "Registra Incasso/Pagamento" indicando la data reale dell’operazione bancaria: ogni acconto si somma senza duplicare protocolli.',
          },
          {
            titolo: 'Passaggio tra Anno e Successivo',
            dettaglio:
              'Una fattura emessa a dicembre e pagata a gennaio entra nel Modello D RUNTS dell’anno di incasso reale e resta visibile nei Crediti/Debiti al 31/12.',
          },
        ]}
      />

      {/* KPI TESORERIA */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs font-semibold text-[#526075]">Fatturato Emesso vs Terzi</div>
          <div className="text-2xl font-bold text-[#1B7A54] mt-1 font-mono tabular-nums">
            {formatEuro(riepilogoKpi.totaleEmesso)}
          </div>
          <div className="text-xs text-[#526075] mt-1 tabular-nums">
            Crediti da incassare: <strong className="text-slate-900">{formatEuro(riepilogoKpi.creditiAperti)}</strong>
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs font-semibold text-[#526075]">Fatture Ricevute da Terzi</div>
          <div className="text-2xl font-bold text-[#A62639] mt-1 font-mono tabular-nums">
            {formatEuro(riepilogoKpi.totaleRicevuto)}
          </div>
          <div className="text-xs text-[#526075] mt-1 tabular-nums">
            Debiti da pagare: <strong className="text-slate-900">{formatEuro(riepilogoKpi.debitiAperti)}</strong>
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-[#DDE3ED]">
          <div className="text-xs font-semibold text-[#526075]">Scadenzario &amp; Pro-Forma</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {riepilogoKpi.scaduteCount} scadute · {riepilogoKpi.proformaAperteCount} pro-forma
          </div>
          <div className="text-xs text-[#526075] mt-1 tabular-nums">
            {fatture.length} documenti totali · Principio di Cassa RUNTS
          </div>
        </div>
      </div>

      <BarraDistribuzione
        titolo="Posizione Partite Aperte & Riscossioni"
        sottotitolo="Solo le fatture fiscali aperte generano crediti/debiti al 31/12; le Pro-Forma non hanno rilievo fiscale"
        valoreTotaleLabel={`Saldo netto partite: ${formatEuro(riepilogoKpi.creditiAperti - riepilogoKpi.debitiAperti)}`}
        segmenti={[
          {
            id: 'crediti-aperti',
            label: 'Crediti aperti da incassare',
            value: riepilogoKpi.creditiAperti,
            color: PALETTE_RIPOSANTE.verde,
            formattedValue: formatEuro(riepilogoKpi.creditiAperti),
            onClick: () => setFiltroStato('aperte'),
          },
          {
            id: 'debiti-aperti',
            label: 'Debiti aperti da pagare',
            value: riepilogoKpi.debitiAperti,
            color: PALETTE_RIPOSANTE.cremisi,
            formattedValue: formatEuro(riepilogoKpi.debitiAperti),
            onClick: () => setFiltroStato('aperte'),
          },
          {
            id: 'incassato-emesso',
            label: 'Emesso già incassato',
            value: Math.max(0, riepilogoKpi.totaleEmesso - riepilogoKpi.creditiAperti),
            color: PALETTE_RIPOSANTE.blu,
            formattedValue: formatEuro(
              Math.max(0, riepilogoKpi.totaleEmesso - riepilogoKpi.creditiAperti)
            ),
            onClick: () => setFiltroStato('saldate'),
          },
        ]}
      />

      {/* BARRA AZIONI E FILTRI */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <HeaderCardInfo
          infoTitolo="Scadenzario Fatture, Pro-Forma & XML"
          infoTesto="Gestisci Pro-Forma (non fiscali), Fatture emesse vs terzi e Fatture ricevute da fornitori. Filtra per direzione o stato (aperte, scadute, saldate) e registra incassi/pagamenti reali che si riflettono nel Modello D RUNTS."
        >
          <div className="text-xs font-bold uppercase text-slate-600">
            Scadenzario &amp; Emissione Documenti Fiscali
          </div>
        </HeaderCardInfo>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Receipt className="w-4 h-4 shrink-0" style={{ color: BRAND.colorePrimarioHex }} />
            <select
              value={filtroDirezione}
              onChange={(e) => setFiltroDirezione(e.target.value as any)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
            >
              <option value="tutte">Tutte le direzioni ({fatture.length})</option>
              <option value="emessa_vs_terzi">Emesse vs Terzi</option>
              <option value="ricevuta_da_terzi">Ricevute da Terzi</option>
            </select>

            <select
              value={filtroStato}
              onChange={(e) => setFiltroStato(e.target.value as FiltroStatoScadenzario)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
            >
              <option value="tutti">Tutti gli stati</option>
              <option value="aperte">Solo aperte / acconti</option>
              <option value="scadute">Solo scadute</option>
              <option value="proforma">Solo Pro-Forma</option>
              <option value="saldate">Solo saldate</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => apriNuovaFattura('emessa_vs_terzi', 'proforma')}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" /> Nuova Pro-Forma
            </button>
            <button
              type="button"
              onClick={() => apriNuovaFattura('emessa_vs_terzi', 'fattura')}
              style={{ backgroundColor: BRAND.colorePrimarioHex }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 hover:opacity-95 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" /> Emetti Fattura vs Terzi
            </button>
            <button
              type="button"
              onClick={() => apriNuovaFattura('ricevuta_da_terzi', 'fattura')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" /> Registra Fattura da Terzi
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cerca P.2026_TE_0001, anno, PR/TE, n. fattura, controparte..."
              value={ricerca}
              onChange={(e) => setRicerca(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <select
            value={filtroAnno}
            onChange={(e) => setFiltroAnno(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="tutti">Tutti gli anni</option>
            {anniDisponibili.map((y) => (
              <option key={y} value={y}>
                Anno {y}
              </option>
            ))}
          </select>
          <select
            value={filtroAcronimo}
            onChange={(e) => setFiltroAcronimo(e.target.value as any)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="tutti">TE + PR</option>
            <option value="TE">Solo TE (Tesoreria)</option>
            <option value="PR">Solo PR (Presidente)</option>
          </select>
        </div>
      </div>

      {/* TABELLA FATTURE */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                <th className="py-2.5 px-4 font-bold">Protocollo / N. / Date</th>
                <th className="py-2.5 px-4 font-bold">Tipo &amp; Soggetto Terzo</th>
                <th className="py-2.5 px-4 font-bold text-right">Totale &amp; Residuo</th>
                <th className="py-2.5 px-4 font-bold">Scadenza &amp; Cassa RUNTS</th>
                <th className="py-2.5 px-4 font-bold text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {fattureFiltrate.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Nessun documento registrato per i filtri selezionati.
                  </td>
                </tr>
              ) : (
                fattureFiltrate.map((f) => {
                  const isEmessa = f.direzione === 'emessa_vs_terzi';
                  const calc = statiFatture.get(f.id)!;
                  const isProforma = calc.tipoDocumento === 'proforma';
                  const isNotaCredito = calc.tipoDocumento === 'nota_credito';
                  const saldata = calc.statoScadenza === 'saldata';
                  const annullata = calc.statoScadenza === 'annullata';

                  return (
                    <tr key={f.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap align-top">
                        {f.protocollo && (
                          <div className="font-bold text-slate-700">{f.protocollo}</div>
                        )}
                        <div className="font-bold text-slate-900">{f.numeroFattura}</div>
                        <div className="text-slate-500 tabular-nums">Emessa: {f.dataEmissione}</div>
                        {f.dataScadenza && (
                          <div className="text-slate-500 tabular-nums">Scad.: {f.dataScadenza}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="text-xs text-slate-600 font-semibold">
                          {isProforma
                            ? isEmessa
                              ? 'Pro-Forma Emessa (Non fiscale)'
                              : 'Pro-Forma Ricevuta (Non fiscale)'
                            : isNotaCredito
                              ? isEmessa
                                ? 'Nota di Credito TD04 Emessa'
                                : 'Nota di Credito TD04 Ricevuta'
                              : isEmessa
                                ? 'Fattura Emessa vs Terzi'
                                : 'Fattura Ricevuta da Terzi'}
                        </div>
                        <div className="font-bold text-slate-900 mt-0.5">{f.soggettoTerzo}</div>
                        {f.cfPivaTerzo && (
                          <div className="text-xs font-mono text-slate-500">{f.cfPivaTerzo}</div>
                        )}
                        {f.numeroFatturaDefinitiva && (
                          <div className="text-[11px] text-emerald-700 font-medium mt-0.5">
                            Convertita in {f.numeroFatturaDefinitiva}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono whitespace-nowrap align-top tabular-nums">
                        <div className="font-bold text-slate-900">{formatEuro(f.totaleDocumento)}</div>
                        {!isProforma && !annullata && calc.residuoAperto > 0.005 && (
                          <div className="text-[11px] text-amber-800 mt-0.5">
                            Residuo: {formatEuro(calc.residuoAperto)}
                          </div>
                        )}
                        {!isProforma && calc.totaleRegolato > 0 && calc.residuoAperto > 0.005 && (
                          <div className="text-[11px] text-slate-500">
                            Regolato: {formatEuro(calc.totaleRegolato)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs space-y-1 align-top">
                        <div>
                          {annullata ? (
                            <span className="font-semibold text-slate-500">
                              {f.numeroFatturaDefinitiva ? 'Convertita in fattura' : 'Annullata'}
                            </span>
                          ) : isProforma ? (
                            <span className="font-semibold text-amber-800">
                              In attesa incasso (fuori RUNTS)
                            </span>
                          ) : saldata ? (
                            <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {isEmessa ? 'Incassata' : 'Pagata'}
                              {calc.ultimaDataMovimento ? ` (${calc.ultimaDataMovimento})` : ''}
                            </span>
                          ) : calc.statoScadenza === 'scaduta' ? (
                            <span className="text-red-700 font-semibold inline-flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Scaduta (+{calc.giorniRitardo} gg)
                            </span>
                          ) : calc.statoScadenza === 'parziale' ? (
                            <span className="text-blue-800 font-semibold inline-flex items-center gap-1">
                              <CalendarClock className="w-3.5 h-3.5" /> Acconto parziale
                            </span>
                          ) : (
                            <span className="text-slate-700 font-medium">
                              {isEmessa ? 'Da incassare' : 'Da pagare'}
                            </span>
                          )}
                        </div>

                        {calc.movimentiCollegati.length > 0 && (
                          <div className="text-[11px] text-slate-600 tabular-nums">
                            {calc.movimentiCollegati.length}{' '}
                            {calc.movimentiCollegati.length === 1 ? 'movimento' : 'movimenti'} in Prima Nota
                            {calc.competenzaMistaAnno ? ' · Cassa esercizio successivo' : ''}
                          </div>
                        )}

                        {!isProforma && !annullata && !saldata && (
                          <div>
                            <button
                              type="button"
                              onClick={() => apriModaleRegistraMovimento(f, calc)}
                              className="text-blue-800 hover:underline font-semibold inline-flex items-center gap-1"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              {calc.totaleRegolato > 0
                                ? isEmessa
                                  ? 'Registra saldo / rata'
                                  : 'Registra pagamento / rata'
                                : isEmessa
                                  ? 'Registra incasso in Prima Nota'
                                  : 'Registra pagamento in Prima Nota'}
                            </button>
                          </div>
                        )}

                        {isProforma && !annullata && (
                          <div>
                            <button
                              type="button"
                              disabled={salvataggioInCorso}
                              onClick={() => convertiProformaInFattura(f)}
                              className="text-indigo-800 hover:underline font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" /> Converti in Fattura Definitiva
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1 align-top">
                        {isEmessa && !isProforma && (
                          <button
                            type="button"
                            onClick={() => esportaXmlFatturaElettronica(f)}
                            className="p-1.5 text-slate-700 hover:bg-slate-100 rounded-lg inline-flex items-center"
                            title={
                              isNotaCredito ? 'Scarica XML Nota di Credito TD04' : 'Scarica XML FatturaPA TD01'
                            }
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}
                        <BottoneStampa
                          size="xs"
                          onClick={() => stampaFattura(f)}
                          title="Stampa documento"
                        />
                        <button
                          type="button"
                          onClick={() => apriModificaFattura(f)}
                          className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg inline-flex items-center"
                          title="Modifica documento"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => eliminaFattura(f)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg inline-flex items-center"
                          title="Elimina documento"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-600">
            Documenti visualizzati: <strong>{fattureFiltrate.length}</strong>
          </span>
          <BottoneStampa
            onClick={stampaElencoFatture}
            title={`Stampa elenco fatture (${filtroAcronimo}) in PDF A4 verticale`}
          />
        </div>
      </div>

      {/* MODALE NUOVA / MODIFICA DOCUMENTO */}
      {modaleAperta && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {fatturaInModifica
                  ? `Modifica ${fatturaInModifica.numeroFattura}`
                  : direzione === 'emessa_vs_terzi'
                    ? 'Nuovo Documento Emesso vs Terzi'
                    : 'Registra Documento Ricevuto da Terzi'}
              </h3>
              <button
                type="button"
                onClick={() => setModaleAperta(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaFattura} className="space-y-5 text-sm">
              <HeaderCardInfo
                infoTitolo="Fattura TD01, Pro-Forma e Nota di Credito TD04"
                infoTesto="La Pro-Forma non è documento fiscale e non entra in SdI finché non viene convertita in fattura definitiva (entro 12 giorni dall'incasso, Art. 21 DPR 633/72). La Nota di Credito (TD04) storna fatture emesse/ricevute. Puoi collegare facoltativamente un Rapporto/Contratto PA o un Tirocinio; il collegamento verrà propagato automaticamente ai movimenti Prima Nota."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida tipi documento, SdI e collegamenti
                </div>
              </HeaderCardInfo>

              {/* 01. Tipo documento & eventuale storno */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    01. Tipo documento &amp; eventuale storno *
                  </span>
                  <span className="text-[11px] text-slate-500">Determina campi SdI e rilevanza RUNTS</span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Tipo Documento *</label>
                  <select
                    value={tipoDocumento}
                    onChange={(e) => handleCambioTipoDocumento(e.target.value as TipoDocumentoFattura)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                  >
                    <option value="fattura">Fattura Fiscale (TD01)</option>
                    <option value="proforma">Pro-Forma / Avviso (Art. 6 DPR 633/72)</option>
                    <option value="nota_credito">Nota di Credito (TD04)</option>
                  </select>
                </div>

                {tipoDocumento === 'proforma' && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
                    Documento non fiscale (Art. 6 DPR 633/72): non esportabile verso SdI e non entra in Modello D RUNTS. All&apos;incasso usare <strong>&quot;Converti in Fattura Definitiva&quot;</strong> entro 12 giorni (Art. 21 DPR 633/72).
                  </div>
                )}

                {tipoDocumento === 'nota_credito' && candidatiStorno.length > 0 && (
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Fattura stornata (opzionale — riduce residuo aperto in scadenzario)
                    </label>
                    <select
                      value={riferimentoFatturaStornataId}
                      onChange={(e) => setRiferimentoFatturaStornataId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                    >
                      <option value="">-- Nessuna fattura collegata --</option>
                      {candidatiStorno.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.numeroFattura} · {c.dataEmissione} · {c.soggettoTerzo} ({formatEuro(c.totaleDocumento)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* 02. Estremi, controparte & recapiti SdI */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    02. Estremi, controparte &amp; recapiti SdI *
                  </span>
                  <span className="text-[11px] text-slate-500">Numerazione, date e anagrafica terzo</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Numero Documento *</label>
                    <input
                      type="text"
                      required
                      value={numeroFattura}
                      onChange={(e) => {
                        setNumeroFattura(e.target.value);
                        setNumeroToccatoManualmente(true);
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Data Emissione *</label>
                    <input
                      type="date"
                      required
                      value={dataEmissione}
                      onChange={(e) => setDataEmissione(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Scadenza</label>
                    <input
                      type="date"
                      value={dataScadenza}
                      onChange={(e) => setDataScadenza(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Soggetto Terzo (Cliente / Fornitore) *
                    </label>
                    <input
                      type="text"
                      required
                      value={soggettoTerzo}
                      onChange={(e) => setSoggettoTerzo(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">C.F. / P.IVA Terzo</label>
                    <input
                      type="text"
                      value={cfPivaTerzo}
                      onChange={(e) => setCfPivaTerzo(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                </div>

                {direzione === 'emessa_vs_terzi' && tipoDocumento !== 'proforma' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Codice Destinatario SDI
                      </label>
                      <input
                        type="text"
                        maxLength={7}
                        value={codiceDestinatarioSdi}
                        onChange={(e) => setCodiceDestinatarioSdi(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">PEC Destinatario</label>
                      <input
                        type="email"
                        value={pecTerzo}
                        onChange={(e) => setPecTerzo(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 03. Righe documento & totali */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    03. Righe documento &amp; totali *
                  </span>
                  <button
                    type="button"
                    onClick={aggiungiRiga}
                    className="text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
                  >
                    + Aggiungi riga
                  </button>
                </div>

                <div className="space-y-2">
                  {righe.map((r, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        required
                        placeholder="Descrizione voce *"
                        value={r.descrizione}
                        onChange={(e) => aggiornaRiga(idx, 'descrizione', e.target.value)}
                        className="col-span-5 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={r.quantita}
                        onChange={(e) => aggiornaRiga(idx, 'quantita', e.target.value)}
                        className="col-span-2 px-2 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                        title="Quantità"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={r.prezzoUnitario}
                        onChange={(e) => aggiornaRiga(idx, 'prezzoUnitario', e.target.value)}
                        className="col-span-2 px-2 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                        title="Prezzo unitario"
                      />
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max="100"
                        value={r.aliquotaIvaPct}
                        onChange={(e) => aggiornaRiga(idx, 'aliquotaIvaPct', e.target.value)}
                        className="col-span-2 px-2 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                        title="Aliquota IVA %"
                      />
                      <button
                        type="button"
                        onClick={() => rimuoviRiga(idx)}
                        className="col-span-1 text-red-600 hover:bg-red-50 p-1 rounded flex justify-center"
                        title="Rimuovi riga"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap justify-between text-xs font-mono tabular-nums">
                  <span>
                    Imponibile: <strong>{formatEuro(anteprimaTotali.imponibile)}</strong>
                  </span>
                  <span>
                    IVA: <strong>{formatEuro(anteprimaTotali.ivaTotale)}</strong>
                  </span>
                  <span>
                    Totale: <strong>{formatEuro(anteprimaTotali.totaleDocumento)}</strong>
                  </span>
                </div>
              </div>

              {/* 04. Collegamenti opzionali (comprimibile — pattern #85) */}
              {(rapporti.length > 0 || tirocini.length > 0 || rapportoId || tirocinioId) && (() => {
                const nCollegati = [rapportoId, tirocinioId].filter(Boolean).length;
                return (
                  <div className="border-t border-slate-200 pt-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setMostraCollegamentiFattura((prev) => !prev)}
                        aria-expanded={mostraCollegamentiFattura}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/80 transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Link2 className="w-3.5 h-3.5 text-[#1E3A6D] shrink-0" />
                          <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D] truncate">
                            04. Collegamenti opzionali (Rapporto / Tirocinio)
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                              nCollegati > 0
                                ? 'bg-[#EAF0F8] text-[#1E3A6D] border-[#C8D6EA]'
                                : 'bg-white text-slate-500 border-slate-200'
                            }`}
                          >
                            {nCollegati > 0 ? `${nCollegati} collegati` : 'Opzionale'}
                          </span>
                        </div>
                        {mostraCollegamentiFattura ? (
                          <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                      </button>

                      {mostraCollegamentiFattura && (
                        <div className="p-3.5 bg-white border-t border-slate-200 space-y-3">
                          {(rapporti.length > 0 || rapportoId) && (
                            <div>
                              <label className="block text-xs font-bold text-slate-600 mb-1">
                                Collega Rapporto Istituzionale / Polizza / Progetto PA / Fornitore (Opzionale)
                              </label>
                              <select
                                value={rapportoId}
                                onChange={(e) => setRapportoId(e.target.value)}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                              >
                                <option value="">-- Nessun rapporto/contratto collegato --</option>
                                {rapporti
                                  .filter((r) => r.stato !== 'chiuso' || r.id === rapportoId)
                                  .sort((a, b) => a.denominazioneControparte.localeCompare(b.denominazioneControparte))
                                  .map((r) => (
                                    <option key={r.id} value={r.id}>
                                      {r.denominazioneControparte} — {r.oggetto} ({ETICHETTE_CATEGORIA_RAPPORTO[r.categoria]}
                                      {r.cupCodice ? ` · CUP ${r.cupCodice}` : ''})
                                    </option>
                                  ))}
                              </select>
                            </div>
                          )}

                          {(tirocini.length > 0 || tirocinioId) && (
                            <div>
                              <label className="block text-xs font-bold text-slate-600 mb-1">
                                Collega Tirocinio — Polizza / Servizio / Nota dedicata (Opzionale)
                              </label>
                              <select
                                value={tirocinioId}
                                onChange={(e) => setTirocinioId(e.target.value)}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                              >
                                <option value="">-- Nessun tirocinio collegato --</option>
                                {tirocinioId && !tirocini.some((t) => t.id === tirocinioId) && (
                                  <option value={tirocinioId}>
                                    [Tirocinio eliminato / ID orfano: {tirocinioId}]
                                  </option>
                                )}
                                {tirocini
                                  .filter((t) => (t.stato !== 'concluso' && t.stato !== 'interrotto') || t.id === tirocinioId)
                                  .sort((a, b) => a.cognomeTirocinante.localeCompare(b.cognomeTirocinante))
                                  .map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.cognomeTirocinante} {t.nomeTirocinante} ({t.tipo === 'curriculare' ? 'Curriculare' : 'Extracurriculare Puglia'} · {t.stato}
                                      {t.protocollo ? ` · ${t.protocollo}` : ''})
                                    </option>
                                  ))}
                              </select>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* 05. Stato, protocollo & note */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                    05. Stato, protocollo &amp; note
                  </span>
                  <span className="text-[11px] text-slate-500">Classificazione operativa e Albo</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Stato Documento</label>
                    <select
                      value={statoPagamento}
                      onChange={(e) =>
                        setStatoPagamento(e.target.value as FatturaTesoriere['statoPagamento'])
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                    >
                      <option value="da_pagare">Da pagare / incassare</option>
                      <option value="parzialmente_saldata">Parzialmente saldata (Acconti)</option>
                      <option value="incassata">Incassata</option>
                      <option value="pagata">Pagata</option>
                      <option value="annullata">Annullata / Stornata</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Emanato da *</label>
                    <select
                      value={organoEmittente}
                      onChange={(e) => handleCambioOrganoNuovo(e.target.value as OrganoEmittenteProtocollo)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                    >
                      <option value="TE">TE — Tesoreria</option>
                      <option value="PR">PR — Presidente</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Protocollo Albo *</label>
                    <input
                      type="text"
                      required
                      value={protocollo}
                      onChange={(e) => setProtocollo(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Note</label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={salvataggioInCorso}
                  onClick={() => setModaleAperta(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 disabled:opacity-50"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={salvataggioInCorso}
                  style={{ backgroundColor: BRAND.colorePrimarioHex }}
                  className="px-5 py-2 text-white rounded-lg font-semibold disabled:opacity-50"
                >
                  {salvataggioInCorso
                    ? 'Salvataggio...'
                    : fatturaInModifica
                      ? 'Salva Modifiche'
                      : 'Salva Documento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE REGISTRAZIONE INCASSO / PAGAMENTO IN PRIMA NOTA */}
      {fatturaMovimento && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {fatturaMovimento.fattura.direzione === 'emessa_vs_terzi'
                  ? 'Registra Incasso in Prima Nota'
                  : 'Registra Pagamento in Prima Nota'}
              </h3>
              <button
                type="button"
                onClick={() => setFatturaMovimento(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <HeaderCardInfo
              infoTitolo="Acconti, saldo e interessi di mora"
              infoTesto="Registra atomicamente (writeBatch) il movimento in Prima Nota e aggiorna lo stato fattura: 'parzialmente_saldata' se l'importo è inferiore al residuo, oppure 'incassata'/'pagata' al saldo completo. Gli eventuali interessi di mora (Art. 15 DPR 633/72) generano una riga separata su D.1 (emessa) o E.5 (ricevuta)."
            >
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                Guida registrazione multi-tranche e mora
              </div>
            </HeaderCardInfo>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="font-bold text-slate-900">
                {fatturaMovimento.fattura.numeroFattura} — {fatturaMovimento.fattura.soggettoTerzo}
              </div>
              <div className="text-slate-600 tabular-nums">
                Emessa: <strong>{fatturaMovimento.fattura.dataEmissione}</strong> · Totale:{' '}
                <strong>{formatEuro(fatturaMovimento.fattura.totaleDocumento)}</strong> · Residuo aperto:{' '}
                <strong className="text-amber-800">{formatEuro(fatturaMovimento.stato.residuoAperto)}</strong>
              </div>
              {fatturaMovimento.stato.movimentiCollegati.length > 0 && (
                <div className="pt-1 border-t border-slate-200 text-[11px] text-slate-600">
                  Acconti/movimenti già presenti:{' '}
                  {fatturaMovimento.stato.movimentiCollegati
                    .map((m) => `${m.data} (${formatEuro(m.importo)})`)
                    .join(', ')}
                </div>
              )}
            </div>

            {dataMovimento &&
              fatturaMovimento.fattura.dataEmissione &&
              dataMovimento.slice(0, 4) !== fatturaMovimento.fattura.dataEmissione.slice(0, 4) && (
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950">
                  <strong>Competenza di cassa RUNTS (cavallo d&apos;anno):</strong> fattura datata{' '}
                  {fatturaMovimento.fattura.dataEmissione.slice(0, 4)}, movimento registrato nel{' '}
                  <strong>{dataMovimento.slice(0, 4)}</strong>. Modello D {fatturaMovimento.fattura.dataEmissione.slice(0, 4)} la manterrà nei Crediti/Debiti al 31/12 senza alterare entrate/uscite dell&apos;anno precedente.
                </div>
              )}

            <form onSubmit={confermaMovimentoPrimaNota} className="space-y-4 text-sm">
              {/* 01. Importo, data, canale & mora */}
              <div className="space-y-3 pt-1">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  01. Importo, data, canale &amp; mora *
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Data Effettiva Incasso / Pagamento *
                    </label>
                    <input
                      type="date"
                      required
                      value={dataMovimento}
                      onChange={(e) => setDataMovimento(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Canale Finanziario *
                    </label>
                    <select
                      value={canaleMovimento}
                      onChange={(e) => setCanaleMovimento(e.target.value as 'banca' | 'cassa')}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="banca">Banca / Bonifico / POS</option>
                      <option value="cassa">Cassa Contanti</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Importo Regolato (€) — max/acconto *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={importoMovimento}
                      onChange={(e) => setImportoMovimento(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Interessi Mora Art. 15 DPR 633/72 (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00 (opzionale)"
                      value={interessiMoraEur}
                      onChange={(e) => setInteressiMoraEur(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* 02. Classificazione RUNTS & note */}
              <div className="border-t border-slate-200 pt-3.5 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  02. Classificazione RUNTS &amp; note
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Voce Rendiconto Modello D RUNTS *
                  </label>
                  <select
                    value={categoriaRuntsMovimento}
                    onChange={(e) => setCategoriaRuntsMovimento(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    {vociMovimentoDisponibili.map((v) => (
                      <option key={v.codice} value={v.codice}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Note bancarie / CRO / Riferimento (opzionale)
                  </label>
                  <input
                    type="text"
                    value={descrizioneExtraMov}
                    onChange={(e) => setDescrizioneExtraMov(e.target.value)}
                    placeholder="es. Bonifico CRO 12345 / Saldo rata 1"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={salvataggioInCorso}
                  onClick={() => setFatturaMovimento(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 disabled:opacity-50"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={salvataggioInCorso}
                  style={{ backgroundColor: BRAND.colorePrimarioHex }}
                  className="px-5 py-2 text-white rounded-lg font-semibold disabled:opacity-50"
                >
                  {salvataggioInCorso ? 'Registrazione...' : 'Registra in Prima Nota'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}