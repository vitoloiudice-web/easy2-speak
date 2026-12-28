import React, { useState, useMemo } from 'react';
import { collection, addDoc, updateDoc, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../branding';
import {
  formatEuro,
  generaNumeroProtocollo,
  matchRicercaProtocollo,
  parseProtocollo,
} from '../utils/protocollo';
import {
  ACCEPT_ATTRIBUTO_INPUT,
  apriScaricaGiustificativo,
  eliminaGiustificativoFirestore,
  formatDimensioneFile,
  salvaGiustificativoFirestore,
  validaFileGiustificativo,
} from '../utils/allegatiStorage';
import {
  ETICHETTE_CATEGORIA_RAPPORTO,
  SOGLIA_TRASPARENZA_L124,
  SOTTO_TIPI_PER_CATEGORIA,
  VOCE_RUNTS_CONSIGLIATA_RAPPORTO,
  calcolaStatoRapporti,
  calcolaTrasparenzaLegge124,
} from '../utils/rapporti';
import { calcolaEtichettaAnnoMese, escapeHtml, stampaDocumentoHtml } from '../utils/stampa';
import {
  type AllegatoDocumento,
  type CapitoloBudgetRapporto,
  type CategoriaRapportoIstituzionale,
  type FatturaTesoriere,
  type MovimentoPrimaNota,
  type OrganoEmittenteProtocollo,
  type RapportoIstituzionale,
  type RiservaAccantonamento,
  type ScaglioneCostoRapporto,
  type StatoRapportoIstituzionale,
  type Tirocinio,
  type VerbaleConsiglio,
} from '../types';
import { useDialog } from './DialogProvider';
import {
  Building2,
  Landmark,
  Shield,
  Users2,
  Truck,
  Plus,
  Search,
  Edit2,
  Trash2,
  Paperclip,
  Upload,
  ExternalLink,
  X,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { GraficoBarreConfronto, PALETTE_RIPOSANTE } from './ui/GraficiAssociativi';
import { GuidaModulo } from './ui/GuidaModulo';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';
import { BottoneStampa } from './ui/BottoneStampa';

interface Props {
  rapporti: RapportoIstituzionale[];
  movimenti?: MovimentoPrimaNota[];
  fatture?: FatturaTesoriere[];
  accantonamenti?: RiservaAccantonamento[];
  verbConsigli?: VerbaleConsiglio[];
  tirocini?: Tirocinio[];
  protocolliEsistenti: string[];
  onApriTirocini?: () => void;
}

const ICONA_CATEGORIA: Record<CategoriaRapportoIstituzionale, React.ReactNode> = {
  banca: <Landmark className="w-4 h-4 text-blue-800" />,
  assicurazione: <Shield className="w-4 h-4 text-emerald-700" />,
  ente_pubblico: <Building2 className="w-4 h-4 text-indigo-800" />,
  altra_associazione: <Users2 className="w-4 h-4 text-amber-700" />,
  fornitore_servizio: <Truck className="w-4 h-4 text-slate-700" />,
};

const LABELS_STATO_RAPPORTO: Record<StatoRapportoIstituzionale, { label: string; cls: string }> = {
  attivo: { label: 'Attivo', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  in_scadenza: { label: 'In Scadenza', cls: 'bg-amber-50 text-amber-900 border-amber-200' },
  sospeso: { label: 'Sospeso', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  chiuso: { label: 'Chiuso / Cessato', cls: 'bg-red-50 text-red-700 border-red-200' },
};

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

export default function ModuloRapportiIstituzionali({
  rapporti,
  movimenti = [],
  fatture = [],
  accantonamenti = [],
  verbConsigli = [],
  tirocini = [],
  protocolliEsistenti,
  onApriTirocini,
}: Props) {
  const { conferma, notifica } = useDialog();
  const oggi = new Date().toISOString().split('T')[0];
  const annoCorrente = oggi.slice(0, 4);

  const [tabCategoria, setTabCategoria] = useState<'tutte' | CategoriaRapportoIstituzionale>('tutte');
  const [filtroStato, setFiltroStato] = useState<'tutti' | StatoRapportoIstituzionale>('tutti');
  const [ricerca, setRicerca] = useState('');

  const [modaleAperta, setModaleAperta] = useState(false);
  const [salvataggioInCorso, setSalvataggioInCorso] = useState(false);
  const [rapportoInModifica, setRapportoInModifica] = useState<RapportoIstituzionale | null>(null);

  // Stato form
  const [categoria, setCategoria] = useState<CategoriaRapportoIstituzionale>('banca');
  const [sottotipo, setSottotipo] = useState<string>(SOTTO_TIPI_PER_CATEGORIA.banca[0]);
  const [organoEmittente, setOrganoEmittente] = useState<OrganoEmittenteProtocollo>('PR');
  const [protocollo, setProtocollo] = useState('');
  const [stato, setStato] = useState<StatoRapportoIstituzionale>('attivo');
  const [denominazioneControparte, setDenominazioneControparte] = useState('');
  const [cfPivaControparte, setCfPivaControparte] = useState('');
  const [referenteContatto, setReferenteContatto] = useState('');
  const [oggetto, setOggetto] = useState('');
  const [dataInizio, setDataInizio] = useState(oggi);
  const [dataScadenza, setDataScadenza] = useState('');
  const [preavvisoDisdettaGiorni, setPreavvisoDisdettaGiorni] = useState('30');
  const [periodicitaFissa, setPeriodicitaFissa] =
    useState<NonNullable<RapportoIstituzionale['periodicitaFissa']>>('mensile');
  const [costoFissoEur, setCostoFissoEur] = useState('');
  const [franchigiaEur, setFranchigiaEur] = useState('');
  const [scaglioniVariabili, setScaglioniVariabili] = useState<ScaglioneCostoRapporto[]>([]);

  // Specifici Banca
  const [iban, setIban] = useState('');
  const [bicSwift, setBicSwift] = useState('');
  const [filialeBanca, setFilialeBanca] = useState('');
  const [ultimoAggiornamentoCaricheBanca, setUltimoAggiornamentoCaricheBanca] = useState('');

  // Specifici Assicurazione
  const [numeroPolizza, setNumeroPolizza] = useState('');
  const [massimaleEur, setMassimaleEur] = useState('');
  const [copertureAssicurative, setCopertureAssicurative] = useState('');

  // Specifici PA / Associazioni
  const [cupCodice, setCupCodice] = useState('');
  const [cigCodice, setCigCodice] = useState('');
  const [budgetTotaleEur, setBudgetTotaleEur] = useState('');
  const [capitoliBudget, setCapitoliBudget] = useState<CapitoloBudgetRapporto[]>([]);
  const [prossimaScadenzaRendiconto, setProssimaScadenzaRendiconto] = useState('');
  const [rilevanteLegge124, setRilevanteLegge124] = useState(true);
  const [ruoloPartner, setRuoloPartner] =
    useState<NonNullable<RapportoIstituzionale['ruoloPartner']>>('partner');

  // Collegamenti & Comunicazioni
  const [deliberaCdRif, setDeliberaCdRif] = useState('');
  const [accantonamentoId, setAccantonamentoId] = useState('');
  const [comunicazioniObbligatorie, setComunicazioniObbligatorie] = useState('');
  const [note, setNote] = useState('');

  const [allegatiEsistenti, setAllegatiEsistenti] = useState<AllegatoDocumento[]>([]);
  const [allegatiDaRimuovere, setAllegatiDaRimuovere] = useState<AllegatoDocumento[]>([]);
  const [fileSelezionati, setFileSelezionati] = useState<File[]>([]);

  const delibereDisponibili = useMemo(() => {
    const out: { chiave: string; label: string }[] = [];
    for (const vc of verbConsigli) {
      for (const d of vc.delibere || []) {
        if (d.esito === 'respinta') continue;
        out.push({
          chiave: `${vc.id}_${d.id}`,
          label: `${d.protocollo ? `${d.protocollo} — ` : ''}${d.numero} (${vc.dataSeduta}): ${d.oggetto}`,
        });
      }
    }
    return out;
  }, [verbConsigli]);

  const statiRapporti = useMemo(
    () => calcolaStatoRapporti(rapporti, movimenti, fatture, { dataOggi: oggi, tirocini }),
    [rapporti, movimenti, fatture, oggi, tirocini]
  );

  const trasparenzaL124 = useMemo(
    () => calcolaTrasparenzaLegge124(rapporti, movimenti, annoCorrente),
    [rapporti, movimenti, annoCorrente]
  );

  const kpi = useMemo(() => {
    let attiviCount = 0;
    let alertScadenzeCount = 0;
    let costoFissoAnnuoTot = 0;

    const perCategoria: Record<CategoriaRapportoIstituzionale, number> = {
      banca: 0,
      assicurazione: 0,
      ente_pubblico: 0,
      altra_associazione: 0,
      fornitore_servizio: 0,
    };

    for (const st of statiRapporti) {
      if (st.rapporto.stato !== 'chiuso') {
        attiviCount += 1;
        costoFissoAnnuoTot += st.costoAnnuoFissoStimato;
        perCategoria[st.rapporto.categoria] = round2(
          (perCategoria[st.rapporto.categoria] || 0) + st.costoAnnuoFissoStimato
        );
      }
      if (st.scaduto || st.preavvisoDisdettaAttivo || st.rendicontoInScadenza) {
        alertScadenzeCount += 1;
      }
    }

    return {
      attiviCount,
      alertScadenzeCount,
      costoFissoAnnuoTot: round2(costoFissoAnnuoTot),
      perCategoria,
    };
  }, [statiRapporti]);

  const rapportiFiltrati = useMemo(() => {
    return statiRapporti
      .filter(({ rapporto: r }) => {
        if (tabCategoria !== 'tutte' && r.categoria !== tabCategoria) return false;
        if (filtroStato !== 'tutti' && r.stato !== filtroStato) return false;
        return matchRicercaProtocollo({
          protocollo: r.protocollo || '',
          data: r.dataInizio,
          acronimoFallback: r.organoEmittente || 'PR',
          filtroAnno: 'tutti',
          filtroAcronimo: 'tutti',
          query: ricerca,
          altriCampi: [
            r.denominazioneControparte,
            r.sottotipo,
            r.oggetto,
            r.iban,
            r.numeroPolizza,
            r.cupCodice,
            r.cigCodice,
            r.cfPivaControparte,
            r.note,
          ],
        });
      })
      .sort((a, b) => b.rapporto.dataInizio.localeCompare(a.rapporto.dataInizio));
  }, [statiRapporti, tabCategoria, filtroStato, ricerca]);

  const stampaElencoContratti = () => {
    const ordinati = [...rapportiFiltrati].sort((a, b) => {
      const cmp = (a.rapporto.dataInizio || '').localeCompare(b.rapporto.dataInizio || '');
      if (cmp !== 0) return cmp;
      return (a.rapporto.denominazioneControparte || '').localeCompare(
        b.rapporto.denominazioneControparte || ''
      );
    });
    const annoMese = calcolaEtichettaAnnoMese(ordinati.map((st) => st.rapporto.dataInizio));
    const righeHtml = ordinati
      .map((st) => {
        const r = st.rapporto;
        return `
          <tr>
            <td class="pdf-nowrap">${escapeHtml(r.dataInizio || '—')}</td>
            <td class="pdf-nowrap">${escapeHtml(r.protocollo || '—')}</td>
            <td>${escapeHtml(ETICHETTE_CATEGORIA_RAPPORTO[r.categoria])}</td>
            <td><strong>${escapeHtml(r.denominazioneControparte)}</strong><br /><small>${escapeHtml(r.oggetto)}</small></td>
            <td class="pdf-nowrap">${escapeHtml(r.dataScadenza || '—')}</td>
            <td class="pdf-nowrap">${escapeHtml(r.stato.toUpperCase())}</td>
            <td class="pdf-text-right pdf-nowrap">${escapeHtml(formatEuro(st.totaleEntrate))} / ${escapeHtml(formatEuro(st.totaleUscite))}</td>
          </tr>
        `;
      })
      .join('');

    const corpoHtml = `
      <table>
        <thead>
          <tr>
            <th>Inizio</th>
            <th>Protocollo</th>
            <th>Categoria</th>
            <th>Controparte / Oggetto</th>
            <th>Scadenza</th>
            <th>Stato</th>
            <th class="pdf-text-right">Entrate / Uscite</th>
          </tr>
        </thead>
        <tbody>
          ${righeHtml || '<tr><td colspan="7" class="pdf-empty">Nessun rapporto o contratto presente per i filtri selezionati.</td></tr>'}
        </tbody>
      </table>
    `;

    stampaDocumentoHtml('Elenco Rapporti & Contratti', corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      nomeFilePdf: `Contratti_${tabCategoria}_${annoMese}_${filtroStato}.pdf`,
      sottotitolo: `Tipo: <strong>${escapeHtml(tabCategoria)}</strong> · Periodo: <strong>${escapeHtml(annoMese)}</strong> · Stato: <strong>${escapeHtml(filtroStato)}</strong> · Elementi: <strong>${ordinati.length}</strong>`,
      stiliExtra: 'table { font-size: 8px; } th, td { padding: 4px 5px; }',
    });
  };

  const resetCampiForm = (catDefault: CategoriaRapportoIstituzionale) => {
    setCategoria(catDefault);
    setSottotipo(SOTTO_TIPI_PER_CATEGORIA[catDefault][0]);
    const orgDefault: OrganoEmittenteProtocollo =
      catDefault === 'banca' || catDefault === 'fornitore_servizio' ? 'TE' : 'PR';
    setOrganoEmittente(orgDefault);
    setProtocollo(generaNumeroProtocollo(oggi, protocolliEsistenti, orgDefault));
    setStato('attivo');
    setDenominazioneControparte('');
    setCfPivaControparte('');
    setReferenteContatto('');
    setOggetto('');
    setDataInizio(oggi);
    setDataScadenza('');
    setPreavvisoDisdettaGiorni('30');
    setPeriodicitaFissa(catDefault === 'assicurazione' ? 'annuale' : catDefault === 'ente_pubblico' ? 'nessuna' : 'mensile');
    setCostoFissoEur('');
    setFranchigiaEur('');
    setScaglioniVariabili([]);
    setIban('');
    setBicSwift('');
    setFilialeBanca('');
    setUltimoAggiornamentoCaricheBanca('');
    setNumeroPolizza('');
    setMassimaleEur('');
    setCopertureAssicurative('');
    setCupCodice('');
    setCigCodice('');
    setBudgetTotaleEur('');
    setCapitoliBudget([]);
    setProssimaScadenzaRendiconto('');
    setRilevanteLegge124(catDefault === 'ente_pubblico');
    setRuoloPartner(catDefault === 'ente_pubblico' ? 'committente' : 'partner');
    setDeliberaCdRif('');
    setAccantonamentoId('');
    setComunicazioniObbligatorie('');
    setNote('');
    setAllegatiEsistenti([]);
    setAllegatiDaRimuovere([]);
    setFileSelezionati([]);
  };

  const apriNuovoRapporto = () => {
    setRapportoInModifica(null);
    resetCampiForm(tabCategoria === 'tutte' ? 'banca' : tabCategoria);
    setModaleAperta(true);
  };

  const apriModificaRapporto = (r: RapportoIstituzionale) => {
    setRapportoInModifica(r);
    setCategoria(r.categoria);
    setSottotipo(r.sottotipo);
    const parsedAcr = parseProtocollo(r.protocollo).acronimo;
    setOrganoEmittente(r.organoEmittente || (parsedAcr === 'TE' ? 'TE' : 'PR'));
    setProtocollo(r.protocollo || '');
    setStato(r.stato);
    setDenominazioneControparte(r.denominazioneControparte);
    setCfPivaControparte(r.cfPivaControparte || '');
    setReferenteContatto(r.referenteContatto || '');
    setOggetto(r.oggetto);
    setDataInizio(r.dataInizio);
    setDataScadenza(r.dataScadenza || '');
    setPreavvisoDisdettaGiorni(r.preavvisoDisdettaGiorni ? String(r.preavvisoDisdettaGiorni) : '30');
    setPeriodicitaFissa(r.periodicitaFissa || 'nessuna');
    setCostoFissoEur(r.costoFissoEur ? String(r.costoFissoEur) : '');
    setFranchigiaEur(r.franchigiaEur ? String(r.franchigiaEur) : '');
    setScaglioniVariabili((r.scaglioniVariabili || []).map((s) => ({ ...s })));
    setIban(r.iban || '');
    setBicSwift(r.bicSwift || '');
    setFilialeBanca(r.filialeBanca || '');
    setUltimoAggiornamentoCaricheBanca(r.ultimoAggiornamentoCaricheBanca || '');
    setNumeroPolizza(r.numeroPolizza || '');
    setMassimaleEur(r.massimaleEur ? String(r.massimaleEur) : '');
    setCopertureAssicurative(r.copertureAssicurative || '');
    setCupCodice(r.cupCodice || '');
    setCigCodice(r.cigCodice || '');
    setBudgetTotaleEur(r.budgetTotaleEur ? String(r.budgetTotaleEur) : '');
    setCapitoliBudget((r.capitoliBudget || []).map((c) => ({ ...c })));
    setProssimaScadenzaRendiconto(r.prossimaScadenzaRendiconto || '');
    setRilevanteLegge124(r.rilevanteLegge124 !== false);
    setRuoloPartner(r.ruoloPartner || 'partner');
    setDeliberaCdRif(r.deliberaCdRif || '');
    setAccantonamentoId(r.accantonamentoId || '');
    setComunicazioniObbligatorie(r.comunicazioniObbligatorie || '');
    setNote(r.note || '');
    setAllegatiEsistenti(r.allegati || []);
    setAllegatiDaRimuovere([]);
    setFileSelezionati([]);
    setModaleAperta(true);
  };

  const handleCambioCategoria = (nuovaCat: CategoriaRapportoIstituzionale) => {
    setCategoria(nuovaCat);
    setSottotipo(SOTTO_TIPI_PER_CATEGORIA[nuovaCat][0]);
    if (!rapportoInModifica) {
      const org: OrganoEmittenteProtocollo =
        nuovaCat === 'banca' || nuovaCat === 'fornitore_servizio' ? 'TE' : 'PR';
      setOrganoEmittente(org);
      setProtocollo(generaNumeroProtocollo(dataInizio || oggi, protocolliEsistenti, org));
      setRilevanteLegge124(nuovaCat === 'ente_pubblico');
    }
  };

  const handleCambioOrgano = (nuovoOrg: OrganoEmittenteProtocollo) => {
    setOrganoEmittente(nuovoOrg);
    if (!rapportoInModifica) {
      setProtocollo(generaNumeroProtocollo(dataInizio || oggi, protocolliEsistenti, nuovoOrg));
    }
  };

  const aggiungiScaglione = () => {
    setScaglioniVariabili((prev) => [
      ...prev,
      {
        id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        descrizione: '',
        sogliaDa: undefined,
        sogliaA: undefined,
        importoUnitario: 0,
        unitaMisura: categoria === 'altra_associazione' ? '€/tessera' : '€/unità',
      },
    ]);
  };

  const aggiungiCapitoloBudget = () => {
    setCapitoliBudget((prev) => [
      ...prev,
      {
        id: `cb_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        codice: `CAP.${prev.length + 1}`,
        descrizione: '',
        importoPrevisto: 0,
      },
    ]);
  };

  const handleAggiungiFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const validi: File[] = [];
    for (const f of files) {
      const check = validaFileGiustificativo(f);
      if (!check.valido) {
        notifica(check.errore || 'File non valido.', 'error');
      } else {
        validi.push(f);
      }
    }
    setFileSelezionati((prev) => [...prev, ...validi]);
    e.target.value = '';
  };

  const salvaRapporto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvataggioInCorso) return;

    if (!denominazioneControparte.trim() || !oggetto.trim()) {
      notifica('Inserisci denominazione controparte e oggetto del rapporto/contratto.', 'error');
      return;
    }

    if (categoria === 'banca' && iban.trim() && iban.trim().length < 15) {
      notifica("Verifica il formato dell'IBAN inserito.", 'error');
      return;
    }

    setSalvataggioInCorso(true);
    try {
      const allegatiCaricati: AllegatoDocumento[] =
        fileSelezionati.length > 0
          ? await Promise.all(
              fileSelezionati.map((f) => salvaGiustificativoFirestore(f, 'rapporti_istituzionali'))
            )
          : [];

      const allegatiFinali = [...allegatiEsistenti, ...allegatiCaricati];
      const protPulito = protocollo.trim() || null;

      const scaglioniPuliti = scaglioniVariabili
        .filter((s) => s.descrizione.trim())
        .map((s) => ({
          id: s.id,
          descrizione: s.descrizione.trim(),
          sogliaDa: Number.isFinite(Number(s.sogliaDa)) && s.sogliaDa !== undefined ? Number(s.sogliaDa) : null,
          sogliaA: Number.isFinite(Number(s.sogliaA)) && s.sogliaA !== undefined ? Number(s.sogliaA) : null,
          importoUnitario: round2(Number(s.importoUnitario) || 0),
          unitaMisura: s.unitaMisura.trim() || '€',
        }));

      const capitoliPuliti = capitoliBudget
        .filter((c) => c.descrizione.trim())
        .map((c) => ({
          id: c.id,
          codice: c.codice.trim() || 'CAP',
          descrizione: c.descrizione.trim(),
          importoPrevisto: round2(Number(c.importoPrevisto) || 0),
        }));

      const costoNum = parseFloat(costoFissoEur.replace(',', '.'));
      const franchigiaNum = parseFloat(franchigiaEur.replace(',', '.'));
      const massimaleNum = parseFloat(massimaleEur.replace(',', '.'));
      const budgetNum = parseFloat(budgetTotaleEur.replace(',', '.'));
      const preavvisoNum = parseInt(preavvisoDisdettaGiorni, 10);

      const payload: Record<string, any> = {
        categoria,
        sottotipo: sottotipo.trim() || SOTTO_TIPI_PER_CATEGORIA[categoria][0],
        denominazioneControparte: denominazioneControparte.trim(),
        cfPivaControparte: cfPivaControparte.trim().toUpperCase() || null,
        referenteContatto: referenteContatto.trim() || null,
        protocollo: protPulito,
        organoEmittente,
        oggetto: oggetto.trim(),
        stato,
        dataInizio,
        dataScadenza: dataScadenza || null,
        preavvisoDisdettaGiorni: Number.isFinite(preavvisoNum) && preavvisoNum > 0 ? preavvisoNum : null,
        periodicitaFissa,
        costoFissoEur: Number.isFinite(costoNum) && costoNum > 0 ? round2(costoNum) : null,
        franchigiaEur: Number.isFinite(franchigiaNum) && franchigiaNum >= 0 ? round2(franchigiaNum) : null,
        scaglioniVariabili: scaglioniPuliti,
        iban: categoria === 'banca' && iban.trim() ? iban.trim().toUpperCase() : null,
        bicSwift: categoria === 'banca' && bicSwift.trim() ? bicSwift.trim().toUpperCase() : null,
        filialeBanca: categoria === 'banca' && filialeBanca.trim() ? filialeBanca.trim() : null,
        ultimoAggiornamentoCaricheBanca:
          categoria === 'banca' && ultimoAggiornamentoCaricheBanca ? ultimoAggiornamentoCaricheBanca : null,
        numeroPolizza: categoria === 'assicurazione' && numeroPolizza.trim() ? numeroPolizza.trim() : null,
        massimaleEur:
          categoria === 'assicurazione' && Number.isFinite(massimaleNum) && massimaleNum > 0
            ? round2(massimaleNum)
            : null,
        copertureAssicurative:
          categoria === 'assicurazione' && copertureAssicurative.trim() ? copertureAssicurative.trim() : null,
        cupCodice:
          (categoria === 'ente_pubblico' || categoria === 'altra_associazione') && cupCodice.trim()
            ? cupCodice.trim().toUpperCase()
            : null,
        cigCodice:
          categoria === 'ente_pubblico' && cigCodice.trim() ? cigCodice.trim().toUpperCase() : null,
        budgetTotaleEur:
          (categoria === 'ente_pubblico' || categoria === 'altra_associazione') &&
          Number.isFinite(budgetNum) &&
          budgetNum > 0
            ? round2(budgetNum)
            : null,
        capitoliBudget:
          categoria === 'ente_pubblico' || categoria === 'altra_associazione' ? capitoliPuliti : [],
        prossimaScadenzaRendiconto:
          (categoria === 'ente_pubblico' || categoria === 'altra_associazione') && prossimaScadenzaRendiconto
            ? prossimaScadenzaRendiconto
            : null,
        rilevanteLegge124: categoria === 'ente_pubblico' ? Boolean(rilevanteLegge124) : false,
        ruoloPartner,
        deliberaCdRif: deliberaCdRif.trim() || null,
        accantonamentoId: accantonamentoId || null,
        comunicazioniObbligatorie: comunicazioniObbligatorie.trim() || null,
        note: note.trim() || null,
        allegati: allegatiFinali,
        aggiornatoIl: new Date().toISOString(),
      };

      if (rapportoInModifica) {
        await updateDoc(doc(db, 'rapporti_istituzionali', rapportoInModifica.id), payload);
        if (allegatiDaRimuovere.length > 0) {
          await Promise.allSettled(
            allegatiDaRimuovere.map((a) => eliminaGiustificativoFirestore(a.allegatoDocId))
          );
        }
        notifica(`Rapporto "${payload.denominazioneControparte}" aggiornato.`, 'success');
      } else {
        await addDoc(collection(db, 'rapporti_istituzionali'), {
          ...payload,
          creatoIl: new Date().toISOString(),
        });
        notifica(`Rapporto "${payload.denominazioneControparte}" registrato.`, 'success');
      }

      setModaleAperta(false);
    } catch (err: any) {
      notifica(err?.message || 'Errore durante il salvataggio del rapporto/contratto.', 'error');
    } finally {
      setSalvataggioInCorso(false);
    }
  };

  const eliminaRapporto = async (st: (typeof statiRapporti)[number]) => {
    const r = st.rapporto;
    const partiAvviso: string[] = [];
    if (st.movimentiCollegati.length > 0 || st.fattureCollegate.length > 0) {
      partiAvviso.push(
        `${st.movimentiCollegati.length} movimenti Prima Nota e ${st.fattureCollegate.length} fatture collegati (resteranno archiviati senza alterare i saldi)`
      );
    }
    if (st.tirociniCollegati.length > 0) {
      partiAvviso.push(
        `${st.tirociniCollegati.length} tirocinio/i collegato/i (il collegamento verrà rimosso automaticamente senza eliminare i tirocini)`
      );
    }
    const avvisoCollegamenti = partiAvviso.length > 0 ? ` Attenzione: esistono ${partiAvviso.join(' e ')}.` : '';

    const ok = await conferma({
      titolo: 'Elimina Rapporto / Contratto',
      messaggio: `Eliminare "${r.denominazioneControparte} — ${r.oggetto}"?${avvisoCollegamenti}`,
      testoConferma: 'Elimina',
    });
    if (!ok) return;
    try {
      if (r.allegati?.length) {
        await Promise.allSettled(
          r.allegati.map((a) => eliminaGiustificativoFirestore(a.allegatoDocId))
        );
      }
      if (st.tirociniCollegati.length > 0) {
        const batch = writeBatch(db);
        for (const t of st.tirociniCollegati) {
          batch.update(doc(db, 'tirocini', t.id), { rapportoId: null });
        }
        batch.delete(doc(db, 'rapporti_istituzionali', r.id));
        await batch.commit();
      } else {
        await deleteDoc(doc(db, 'rapporti_istituzionali', r.id));
      }
      if (rapportoInModifica?.id === r.id) {
        setRapportoInModifica(null);
        setModaleAperta(false);
      }
      notifica(
        st.tirociniCollegati.length > 0
          ? `Rapporto eliminato e scollegato da ${st.tirociniCollegati.length} tirocinio/i.`
          : 'Rapporto eliminato.',
        'success'
      );
    } catch (err: any) {
      notifica(err?.message || "Errore durante l'eliminazione del rapporto.", 'error');
    }
  };

  const stampaSchedaRapportoA4 = (st: (typeof statiRapporti)[number]) => {
    const r = st.rapporto;

    const righeMovHtml = st.movimentiCollegati
      .map(
        (m) => `
        <tr>
          <td class="pdf-nowrap">${escapeHtml(m.data)}</td>
          <td class="pdf-nowrap">${escapeHtml(m.protocollo || '-')}</td>
          <td>${escapeHtml(m.tipo.toUpperCase())} · ${escapeHtml(m.categoriaRunts)}</td>
          <td>${escapeHtml(m.descrizione)}</td>
          <td class="pdf-text-right pdf-nowrap"><strong>${escapeHtml(formatEuro(m.importo))}</strong></td>
        </tr>`
      )
      .join('');

    const righeScaglioniHtml = (r.scaglioniVariabili || [])
      .map(
        (s) => `
        <tr>
          <td>${escapeHtml(s.descrizione)}</td>
          <td class="pdf-nowrap">${escapeHtml(s.sogliaDa ?? '-')} → ${escapeHtml(s.sogliaA ?? '∞')}</td>
          <td class="pdf-text-right pdf-nowrap">${escapeHtml(formatEuro(s.importoUnitario))} (${escapeHtml(s.unitaMisura)})</td>
        </tr>`
      )
      .join('');

    const corpoHtml = `
      <div class="pdf-box">
        <div><strong>Controparte:</strong> ${escapeHtml(r.denominazioneControparte)} ${r.cfPivaControparte ? `(CF/P.IVA ${escapeHtml(r.cfPivaControparte)})` : ''}</div>
        <div><strong>Oggetto:</strong> ${escapeHtml(r.oggetto)}</div>
        <div><strong>Validità:</strong> dal ${escapeHtml(r.dataInizio)}${r.dataScadenza ? ` al ${escapeHtml(r.dataScadenza)}` : ' (a tempo indeterminato)'} · <strong>Stato:</strong> ${escapeHtml(r.stato.toUpperCase())}</div>
        ${r.iban ? `<div><strong>IBAN:</strong> ${escapeHtml(r.iban)} ${r.filialeBanca ? `· Filiale ${escapeHtml(r.filialeBanca)}` : ''}</div>` : ''}
        ${r.numeroPolizza ? `<div><strong>Polizza N.:</strong> ${escapeHtml(r.numeroPolizza)} ${r.massimaleEur ? `· Massimale ${escapeHtml(formatEuro(r.massimaleEur))}` : ''}</div>` : ''}
        ${r.cupCodice || r.cigCodice ? `<div><strong>CUP:</strong> ${escapeHtml(r.cupCodice || '-')} · <strong>CIG:</strong> ${escapeHtml(r.cigCodice || '-')}</div>` : ''}
        ${r.deliberaCdRif ? `<div><strong>Delibera CD:</strong> ${escapeHtml(r.deliberaCdRif)}</div>` : ''}
        <div><strong>Costi fissi / Franchigia:</strong> ${r.costoFissoEur ? `${escapeHtml(formatEuro(r.costoFissoEur))} (${escapeHtml(r.periodicitaFissa || '-')})` : 'Nessuno'} · Franchigia: ${r.franchigiaEur ? escapeHtml(formatEuro(r.franchigiaEur)) : 'N/D'}</div>
      </div>

      ${
        righeScaglioniHtml
          ? `<div class="sec-title">Scaglioni &amp; Parametri Variabili</div>
             <table><thead><tr><th>Voce / Fascia</th><th>Soglia</th><th class="pdf-text-right">Tariffa</th></tr></thead><tbody>${righeScaglioniHtml}</tbody></table>`
          : ''
      }

      <div class="pdf-box">
        <div class="sec-title" style="margin-top:0;">Rendicontazione Finanziaria Reale (Prima Nota RUNTS)</div>
        Entrate collegate: <strong>${escapeHtml(formatEuro(st.totaleEntrate))}</strong> · Uscite collegate: <strong>${escapeHtml(formatEuro(st.totaleUscite))}</strong> · Saldo netto: <strong>${escapeHtml(formatEuro(st.saldoNettoMovimenti))}</strong>
        ${r.budgetTotaleEur ? ` · Budget approvato: <strong>${escapeHtml(formatEuro(r.budgetTotaleEur))}</strong> (Residuo: ${escapeHtml(formatEuro(st.residuoBudget || 0))})` : ''}
      </div>

      <div class="sec-title">Movimenti Prima Nota Collegati</div>
      <table>
        <thead><tr><th style="width:12%;">Data</th><th style="width:17%;">Protocollo</th><th style="width:16%;">Tipo / RUNTS</th><th style="width:40%;">Descrizione Movimento</th><th style="width:15%;" class="pdf-text-right">Importo</th></tr></thead>
        <tbody>${righeMovHtml || '<tr><td colspan="5" class="pdf-empty">Nessun movimento di Prima Nota collegato.</td></tr>'}</tbody>
      </table>

      ${
        st.tirociniCollegati.length > 0
          ? `<div class="sec-title">Tirocini Collegati (${st.tirociniCollegati.length})</div>
             <table>
               <thead><tr><th style="width:26%;">Tirocinante</th><th style="width:18%;">Tipologia</th><th style="width:18%;">Protocollo</th><th style="width:22%;">Periodo</th><th style="width:16%;">Stato</th></tr></thead>
               <tbody>${st.tirociniCollegati
                 .map(
                   (t) => `<tr>
                     <td>${escapeHtml(`${t.cognomeTirocinante} ${t.nomeTirocinante}`.trim())}</td>
                     <td>${escapeHtml(t.tipo === 'curriculare' ? 'Curriculare' : 'Extracurriculare Puglia')}</td>
                     <td class="pdf-nowrap">${escapeHtml(t.protocollo || '-')}</td>
                     <td class="pdf-nowrap">${escapeHtml(`${t.dataInizio} → ${t.dataFine}`)}</td>
                     <td>${escapeHtml(t.stato.toUpperCase())}</td>
                   </tr>`
                 )
                 .join('')}</tbody>
             </table>`
          : ''
      }
    `;

    stampaDocumentoHtml('Scheda Rapporto / Contratto & Rendicontazione', corpoHtml, {
      orientamento: 'portrait',
      mostraIntestazioneStandard: true,
      sottotitolo: `Categoria: <strong>${escapeHtml(ETICHETTE_CATEGORIA_RAPPORTO[r.categoria])}</strong> · Sottotipo: <strong>${escapeHtml(r.sottotipo)}</strong>${r.protocollo ? ` · Protocollo: <strong>${escapeHtml(r.protocollo)}</strong>` : ''}`,
      stiliExtra: 'body { font-size: 10.5px; } table { font-size: 10px; }',
    });
  };

  return (
    <div className="space-y-5">
      <GuidaModulo
        titolo="Guida Rapida Rapporti, Banche, Polizze & Progetti PA"
        sintesi="Come archiviare IBAN, polizze Art. 18, noleggi con franchigie e rendiconti pubblici"
        punti={[
          {
            titolo: 'Banche & Assicurazioni Art. 18',
            dettaglio:
              'Salva IBAN, filiale e data aggiornamento firme AML dopo ogni cambio Consiglio. Per le polizze annota numero polizza, massimali e franchigia così da evitare scoperture sui volontari.',
          },
          {
            titolo: 'Enti Pubblici & Legge 124/2017',
            dettaglio:
              'Inserisci CUP/CIG, budget per capitoli e scadenza rendiconto. Tutti gli incassi collegati in Prima Nota aggiornano in automatico il contatore trasparenza da 10.000 €/anno.',
          },
          {
            titolo: 'Noleggi, Carburante & Scaglioni',
            dettaglio:
              'Per auto, carte carburante, stampanti o tessere associative aggiungi gli scaglioni unitari e i giorni di preavviso disdetta per ricevere avvisi prima del rinnovo tacito.',
          },
        ]}
      />

      {/* KPI GENERALI */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs font-bold uppercase text-slate-500">Rapporti &amp; Contratti Attivi</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{kpi.attiviCount}</div>
          <div className="text-xs mt-1 text-slate-500">
            {kpi.alertScadenzeCount > 0 ? (
              <span className="text-amber-700 font-semibold">
                {kpi.alertScadenzeCount} scadenze / preavvisi / rendiconti entro 30 gg
              </span>
            ) : (
              'Nessuna scadenza critica imminente'
            )}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs font-bold uppercase text-slate-500">Canoni / Premi Fissi Annui Stimati</div>
          <div className="text-2xl font-bold text-blue-950 mt-1 tabular-nums">
            {formatEuro(kpi.costoFissoAnnuoTot)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Esclude costi variabili a consumo/scaglione e progetti PA
          </div>
        </div>

        <div
          className={`p-4 rounded-xl border ${
            trasparenzaL124.obbligoPubblicazione
              ? 'bg-amber-50/70 border-amber-300'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="text-xs font-bold uppercase text-slate-600">
            Trasparenza L. 124/2017 ({annoCorrente})
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {formatEuro(trasparenzaL124.totaleComplessivoPubblico)}
          </div>
          <div className="text-xs mt-1">
            {trasparenzaL124.obbligoPubblicazione ? (
              <span className="text-amber-900 font-semibold">
                Soglia {formatEuro(SOGLIA_TRASPARENZA_L124)} superata: pubblicare entro {trasparenzaL124.scadenzaPubblicazione}
              </span>
            ) : (
              <span className="text-slate-500">
                Sotto soglia {formatEuro(SOGLIA_TRASPARENZA_L124)} per obbligo pubblicazione PA
              </span>
            )}
          </div>
        </div>
      </div>

      <GraficoBarreConfronto
        titolo="Ripartizione Canoni & Premi Fissi Annui Stimati per Area"
        sottotitolo="Impatto fisso stimato dei rapporti attivi (escluse spese a consumo, scaglioni e progetti PA)"
        righe={[
          {
            id: 'fornitore',
            label: 'Fornitori, Noleggi Auto, Carburante & Stampanti',
            valore: kpi.perCategoria.fornitore_servizio,
            formattedValue: formatEuro(kpi.perCategoria.fornitore_servizio),
            color: PALETTE_RIPOSANTE.blu,
          },
          {
            id: 'assicurazione',
            label: 'Polizze Assicurative (Art. 18 CTS, Eventi, RCA)',
            valore: kpi.perCategoria.assicurazione,
            formattedValue: formatEuro(kpi.perCategoria.assicurazione),
            color: PALETTE_RIPOSANTE.verde,
          },
          {
            id: 'banca',
            label: 'Banche & Conti Correnti (tenuta conto e bolli)',
            valore: kpi.perCategoria.banca,
            formattedValue: formatEuro(kpi.perCategoria.banca),
            color: PALETTE_RIPOSANTE.bluMedio,
          },
          {
            id: 'associazioni',
            label: 'Reti Associative, Affiliazioni & Tessere',
            valore: kpi.perCategoria.altra_associazione,
            formattedValue: formatEuro(kpi.perCategoria.altra_associazione),
            color: PALETTE_RIPOSANTE.ocra,
          },
        ]}
      />

      {/* BARRA CATEGORIE E FILTRI */}
      <div className="bg-white p-4 rounded-xl border border-[#DDE3ED] space-y-3">
        <HeaderCardInfo
          infoTitolo="Archivio Rapporti, Banche, Polizze & Enti PA"
          infoTesto="Raggruppa conti bancari (IBAN), polizze Art. 18, convenzioni/progetti PA (L. 124/2017), fornitori, noleggi e convenzioni di tirocinio con controllo automatico scadenze e disdette."
        >
          <div className="text-xs font-bold uppercase text-slate-600">
            Categorie Rapporti &amp; Contratti
          </div>
        </HeaderCardInfo>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setTabCategoria('tutte')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                tabCategoria === 'tutte'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Tutti ({rapporti.length})
            </button>
            {(Object.keys(ETICHETTE_CATEGORIA_RAPPORTO) as CategoriaRapportoIstituzionale[]).map((cat) => {
              const count = rapporti.filter((r) => r.categoria === cat).length;
              const attiva = tabCategoria === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTabCategoria(cat)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    attiva
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {!attiva && ICONA_CATEGORIA[cat]}
                  <span>{ETICHETTE_CATEGORIA_RAPPORTO[cat]}</span>
                  <span className="opacity-75">({count})</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={apriNuovoRapporto}
            style={{ backgroundColor: BRAND.colorePrimarioHex }}
            className="inline-flex items-center gap-1.5 px-4 py-2 hover:opacity-95 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" /> Nuovo Rapporto / Contratto
          </button>
        </div>

        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cerca banca, IBAN, compagnia, n. polizza, Comune, CUP/CIG, associazione, fornitore..."
              value={ricerca}
              onChange={(e) => setRicerca(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <select
            value={filtroStato}
            onChange={(e) => setFiltroStato(e.target.value as any)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="tutti">Tutti gli stati</option>
            <option value="attivo">Solo Attivi</option>
            <option value="in_scadenza">In Scadenza</option>
            <option value="sospeso">Sospesi</option>
            <option value="chiuso">Chiusi / Cessati</option>
          </select>
        </div>
      </div>

      {/* ELENCO SCHEDE */}
      <div className="space-y-3">
        {rapportiFiltrati.length === 0 ? (
          <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
            Nessun rapporto istituzionale, conto bancario, polizza o contratto registrato in questa vista.
          </div>
        ) : (
          rapportiFiltrati.map((st) => {
            const r = st.rapporto;
            const badgeStato = LABELS_STATO_RAPPORTO[r.stato];
            return (
              <div key={r.id} className="bg-white p-4 md:p-5 rounded-xl border border-slate-200 space-y-3 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                        {ICONA_CATEGORIA[r.categoria]}
                        {ETICHETTE_CATEGORIA_RAPPORTO[r.categoria]}
                      </span>
                      {r.protocollo && (
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-900 border border-blue-200">
                          {r.protocollo}
                        </span>
                      )}
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${badgeStato.cls}`}>
                        {badgeStato.label}
                      </span>
                      {(st.scaduto || st.preavvisoDisdettaAttivo) && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200">
                          <AlertTriangle className="w-3 h-3" />
                          {st.scaduto
                            ? `Scaduto (${r.dataScadenza})`
                            : `Preavviso tra ${st.giorniAllaScadenza} gg`}
                        </span>
                      )}
                      {st.rendicontoInScadenza && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                          Rendiconto entro {r.prossimaScadenzaRendiconto}
                        </span>
                      )}
                    </div>

                    <div className="text-base font-bold text-slate-900">
                      {r.denominazioneControparte}{' '}
                      <span className="text-xs font-medium text-slate-500">· {r.sottotipo}</span>
                    </div>
                    <div className="text-sm text-slate-700">{r.oggetto}</div>

                    {/* Dettagli rapidi dominio */}
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 pt-1">
                      {r.iban && (
                        <span>
                          IBAN: <strong className="font-mono text-slate-900">{r.iban}</strong>
                        </span>
                      )}
                      {r.filialeBanca && <span>Filiale: {r.filialeBanca}</span>}
                      {r.numeroPolizza && (
                        <span>
                          Polizza: <strong className="font-mono text-slate-900">{r.numeroPolizza}</strong>
                        </span>
                      )}
                      {r.massimaleEur && <span>Massimale: {formatEuro(r.massimaleEur)}</span>}
                      {r.cupCodice && (
                        <span>
                          CUP: <strong className="font-mono text-slate-900">{r.cupCodice}</strong>
                        </span>
                      )}
                      {r.cigCodice && (
                        <span>
                          CIG: <strong className="font-mono text-slate-900">{r.cigCodice}</strong>
                        </span>
                      )}
                      {r.costoFissoEur && (
                        <span>
                          Canone/Premio fisso: <strong>{formatEuro(r.costoFissoEur)}</strong> ({r.periodicitaFissa})
                        </span>
                      )}
                      {r.franchigiaEur !== undefined && r.franchigiaEur !== null && (
                        <span>Franchigia: {formatEuro(r.franchigiaEur)}</span>
                      )}
                      {r.dataScadenza && <span>Scadenza: {r.dataScadenza}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <BottoneStampa
                      onClick={() => stampaSchedaRapportoA4(st)}
                      title="Stampa Scheda & Rendiconto A4"
                    />
                    <button
                      type="button"
                      onClick={() => apriModificaRapporto(r)}
                      className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg"
                      title="Modifica rapporto"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => eliminaRapporto(st)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                      title="Elimina rapporto"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Scaglioni & Rendicontazione Prima Nota */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                    <div className="font-bold text-slate-700 flex items-center justify-between">
                      <span>Flussi Reali Collegati (Prima Nota &amp; Tesoreria)</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {st.movimentiCollegati.length} mov. · {st.fattureCollegate.length} fatt.
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3 tabular-nums">
                      <span className="text-emerald-700">
                        Entrate: <strong>{formatEuro(st.totaleEntrate)}</strong>
                      </span>
                      <span className="text-rose-700">
                        Uscite: <strong>{formatEuro(st.totaleUscite)}</strong>
                      </span>
                      {r.budgetTotaleEur && st.residuoBudget !== null && (
                        <span className="text-blue-900">
                          Budget: <strong>{formatEuro(r.budgetTotaleEur)}</strong> (Residuo:{' '}
                          <strong>{formatEuro(st.residuoBudget)}</strong> · {st.percentualeBudgetUtilizzato}%)
                        </span>
                      )}
                    </div>
                  </div>

                  {st.tirociniCollegati.length > 0 && (
                    <div className="p-2.5 rounded-lg bg-[#EAF0F8]/70 border border-[#C8D6EA] space-y-1.5">
                      <div className="font-bold text-[#1E3A6D] flex items-center justify-between gap-2">
                        <span>Tirocini Collegati ({st.tirociniCollegati.length})</span>
                        {onApriTirocini && (
                          <button
                            type="button"
                            onClick={onApriTirocini}
                            className="text-[11px] font-semibold text-[#1E3A6D] underline cursor-pointer"
                          >
                            Apri Tirocini →
                          </button>
                        )}
                      </div>
                      <ul className="space-y-1 text-[11px] text-slate-700">
                        {st.tirociniCollegati.map((t) => (
                          <li key={t.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-semibold text-slate-900">
                              {t.cognomeTirocinante} {t.nomeTirocinante}
                            </span>
                            <span>· {t.tipo === 'curriculare' ? 'Curriculare' : 'Extracurriculare'}</span>
                            <span className="font-mono text-slate-500">
                              ({t.dataInizio} → {t.dataFine})
                            </span>
                            <span className="uppercase font-semibold text-[10px] text-[#1E3A6D]">
                              [{t.stato}]
                            </span>
                            {t.protocollo && (
                              <span className="font-mono text-[10px] text-slate-500">{t.protocollo}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {((r.scaglioniVariabili && r.scaglioniVariabili.length > 0) || r.comunicazioniObbligatorie) && (
                    <div className="p-2.5 rounded-lg bg-blue-50/50 border border-blue-200 space-y-1">
                      {r.scaglioniVariabili && r.scaglioniVariabili.length > 0 && (
                        <div>
                          <span className="font-bold text-blue-950">Scaglioni / Variabili: </span>
                          {r.scaglioniVariabili
                            .map((s) => `${s.descrizione} (${formatEuro(s.importoUnitario)} ${s.unitaMisura})`)
                            .join(' · ')}
                        </div>
                      )}
                      {r.comunicazioniObbligatorie && (
                        <div className="text-slate-700">
                          <strong>Comunicazioni obblig.:</strong> {r.comunicazioniObbligatorie}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Allegati */}
                {r.allegati && r.allegati.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[11px] font-bold uppercase text-slate-500 inline-flex items-center gap-1">
                      <Paperclip className="w-3.5 h-3.5" /> Contratti / Atti ({r.allegati.length}):
                    </span>
                    {r.allegati.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={async () => {
                          try {
                            await apriScaricaGiustificativo(a);
                          } catch (err: any) {
                            notifica(err?.message || 'Errore apertura allegato.', 'error');
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium cursor-pointer"
                      >
                        <span>{a.nomeFile}</span>
                        <span className="text-[10px] text-slate-500">({formatDimensioneFile(a.dimensioneByte)})</span>
                        <ExternalLink className="w-3 h-3 text-slate-500" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-600">
            Contratti e rapporti visualizzati: <strong>{rapportiFiltrati.length}</strong>
          </span>
          <BottoneStampa
            onClick={stampaElencoContratti}
            title="Stampa elenco rapporti e contratti in PDF A4 verticale"
          />
        </div>
      </div>

      {/* MODALE CRUD RAPPORTO ISTITUZIONALE */}
      {modaleAperta && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-slate-900">
                {rapportoInModifica
                  ? `Modifica Rapporto — ${rapportoInModifica.denominazioneControparte}`
                  : 'Nuovo Rapporto Istituzionale / Contratto / Convenzione'}
              </h3>
              <button
                type="button"
                disabled={salvataggioInCorso}
                onClick={() => setModaleAperta(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaRapporto} className="space-y-4 text-sm">
              <HeaderCardInfo
                infoTitolo="Categorie, Legge 124/2017 e collegamenti Tirocini"
                infoTesto="Scegli la categoria per attivare i campi dedicati: IBAN/banche, polizze Art. 18 / RCT Tirocinanti (numero polizza, massimale, franchigia), Enti Pubblici PA (CUP, CIG, capitoli budget e flag trasparenza L. 124/2017 soglia 10.000 €/anno) o convenzioni quadro Tirocini. I contratti sono collegabili a Prima Nota, Fatture, Riserve e Tirocini; gli allegati supportano Base64 <= 700 KB o Storage fino 10 MB."
              >
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A6D]">
                  Guida compilazione rapporti, polizze, PA e allegati
                </div>
              </HeaderCardInfo>
              {/* 01. CATEGORIA, TIPOLOGIA E STATO */}
              <div className="pt-2 border-t border-slate-200 space-y-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    01. Categoria, tipologia &amp; stato *
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    La categoria abilita nel passaggio 03 i campi specifici (Banca/IBAN, Polizza Art. 18, Enti PA CUP/CIG).
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Categoria *</label>
                  <select
                    value={categoria}
                    onChange={(e) => handleCambioCategoria(e.target.value as CategoriaRapportoIstituzionale)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                  >
                    {(Object.keys(ETICHETTE_CATEGORIA_RAPPORTO) as CategoriaRapportoIstituzionale[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {ETICHETTE_CATEGORIA_RAPPORTO[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-600 mb-1">Tipologia Rapporto *</label>
                  <select
                    value={sottotipo}
                    onChange={(e) => setSottotipo(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                  >
                    {SOTTO_TIPI_PER_CATEGORIA[categoria].map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Stato</label>
                  <select
                    value={stato}
                    onChange={(e) => setStato(e.target.value as StatoRapportoIstituzionale)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                  >
                    <option value="attivo">Attivo</option>
                    <option value="in_scadenza">In Scadenza</option>
                    <option value="sospeso">Sospeso</option>
                    <option value="chiuso">Chiuso / Cessato</option>
                  </select>
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950 flex items-start gap-2">
                <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                <div>
                  <strong>Indicazione RUNTS Modello D:</strong> {VOCE_RUNTS_CONSIGLIATA_RAPPORTO[categoria].nota}
                </div>
              </div>
              </div>

              {/* 02. CONTROPARTE, OGGETTO, DATE & PROTOCOLLO */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  02. Controparte, oggetto &amp; validità *
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Controparte (Banca / Compagnia / Ente / Fornitore) *
                    </label>
                    <input
                      type="text"
                      required
                      value={denominazioneControparte}
                      onChange={(e) => setDenominazioneControparte(e.target.value)}
                      placeholder="es. Banca Etica / UnipolSai / Comune di..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">CF / P.IVA Controparte</label>
                    <input
                      type="text"
                      value={cfPivaControparte}
                      onChange={(e) => setCfPivaControparte(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Referente / Filiale / RUP</label>
                    <input
                      type="text"
                      value={referenteContatto}
                      onChange={(e) => setReferenteContatto(e.target.value)}
                      placeholder="Nome, tel, email"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Oggetto Accordo / Contratto *</label>
                  <input
                    type="text"
                    required
                    value={oggetto}
                    onChange={(e) => setOggetto(e.target.value)}
                    placeholder="es. Conto corrente ordinario APS / Polizza collettiva volontari / Nolo auto Fiat Panda"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-dashed border-slate-200">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Data Decorrenza *</label>
                    <input
                      type="date"
                      required
                      value={dataInizio}
                      onChange={(e) => setDataInizio(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Scadenza / Rinnovo</label>
                    <input
                      type="date"
                      value={dataScadenza}
                      onChange={(e) => setDataScadenza(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Emanato da</label>
                    <select
                      value={organoEmittente}
                      onChange={(e) => handleCambioOrgano(e.target.value as OrganoEmittenteProtocollo)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                    >
                      <option value="PR">PR — Presidente</option>
                      <option value="TE">TE — Tesoreria</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Protocollo Albo (opz.)</label>
                    <input
                      type="text"
                      value={protocollo}
                      onChange={(e) => setProtocollo(e.target.value)}
                      placeholder="es. P.2026_PR_0001"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* 03. SPECIFICHE DI CATEGORIA */}
              {(categoria === 'banca' ||
                categoria === 'assicurazione' ||
                categoria === 'ente_pubblico' ||
                categoria === 'altra_associazione') && (
                <div className="pt-4 border-t border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-800">
                  03. Specifiche di categoria ({ETICHETTE_CATEGORIA_RAPPORTO[categoria]})
                </div>
              )}

              {/* SEZIONE SPECIFICA BANCA */}
              {categoria === 'banca' && (
                <div className="p-3.5 rounded-xl bg-blue-50/50 border border-blue-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-blue-950 mb-1">IBAN Conto Corrente</label>
                    <input
                      type="text"
                      value={iban}
                      onChange={(e) => setIban(e.target.value)}
                      placeholder="IT00X0000000000000000000000"
                      className="w-full px-2.5 py-1.5 border border-blue-200 rounded bg-white font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-blue-950 mb-1">BIC / SWIFT</label>
                    <input
                      type="text"
                      value={bicSwift}
                      onChange={(e) => setBicSwift(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-blue-200 rounded bg-white font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-blue-950 mb-1">Filiale / Sportello</label>
                    <input
                      type="text"
                      value={filialeBanca}
                      onChange={(e) => setFilialeBanca(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-blue-200 rounded bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-blue-950 mb-1">
                      Ultimo Aggiornamento Cariche / Adeguata Verifica Banca
                    </label>
                    <input
                      type="date"
                      value={ultimoAggiornamentoCaricheBanca}
                      onChange={(e) => setUltimoAggiornamentoCaricheBanca(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-blue-200 rounded bg-white"
                    />
                  </div>
                </div>
              )}

              {/* SEZIONE SPECIFICA ASSICURAZIONE */}
              {categoria === 'assicurazione' && (
                <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-bold text-emerald-950 mb-1">Numero Polizza</label>
                    <input
                      type="text"
                      value={numeroPolizza}
                      onChange={(e) => setNumeroPolizza(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-emerald-200 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-emerald-950 mb-1">Massimale (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={massimaleEur}
                      onChange={(e) => setMassimaleEur(e.target.value)}
                      placeholder="es. 1500000"
                      className="w-full px-2.5 py-1.5 border border-emerald-200 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-emerald-950 mb-1">Garanzie Attive (Art. 18 CTS)</label>
                    <input
                      type="text"
                      value={copertureAssicurative}
                      onChange={(e) => setCopertureAssicurative(e.target.value)}
                      placeholder="Infortuni + Malattie + RCT volontari"
                      className="w-full px-2.5 py-1.5 border border-emerald-200 rounded bg-white"
                    />
                  </div>
                </div>
              )}

              {/* SEZIONE SPECIFICA ENTI PUBBLICI & ALTRE ASSOCIAZIONI */}
              {(categoria === 'ente_pubblico' || categoria === 'altra_associazione') && (
                <div className="p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-bold text-indigo-950 mb-1">Codice CUP</label>
                      <input
                        type="text"
                        value={cupCodice}
                        onChange={(e) => setCupCodice(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-indigo-200 rounded bg-white font-mono uppercase"
                      />
                    </div>
                    {categoria === 'ente_pubblico' && (
                      <div>
                        <label className="block font-bold text-indigo-950 mb-1">Codice CIG</label>
                        <input
                          type="text"
                          value={cigCodice}
                          onChange={(e) => setCigCodice(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-indigo-200 rounded bg-white font-mono uppercase"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block font-bold text-indigo-950 mb-1">Budget Approvato (€)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={budgetTotaleEur}
                        onChange={(e) => setBudgetTotaleEur(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-indigo-200 rounded bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-indigo-950 mb-1">Scadenza Rendicontazione</label>
                      <input
                        type="date"
                        value={prossimaScadenzaRendiconto}
                        onChange={(e) => setProssimaScadenzaRendiconto(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-indigo-200 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-indigo-950 mb-1">Ruolo Associazione</label>
                      <select
                        value={ruoloPartner}
                        onChange={(e) => setRuoloPartner(e.target.value as any)}
                        className="w-full px-2.5 py-1.5 border border-indigo-200 rounded bg-white"
                      >
                        <option value="capofila">Capofila</option>
                        <option value="partner">Partner</option>
                        <option value="affiliata">Affiliata a Rete</option>
                        <option value="committente">Ente Finanziatore / Committente</option>
                      </select>
                    </div>
                    {categoria === 'ente_pubblico' && (
                      <label className="sm:col-span-2 flex items-center gap-2 pt-4 font-semibold text-indigo-950">
                        <input
                          type="checkbox"
                          checked={rilevanteLegge124}
                          onChange={(e) => setRilevanteLegge124(e.target.checked)}
                          className="rounded border-indigo-300"
                        />
                        Includi nel calcolo soglia trasparenza L. 124/2017 (≥ 10.000 €/anno)
                      </label>
                    )}
                  </div>

                  {/* Capitoli di Budget */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-indigo-950">Capitoli di Budget Progetto / Accordo</span>
                      <button
                        type="button"
                        onClick={aggiungiCapitoloBudget}
                        className="px-2 py-1 bg-indigo-900 text-white rounded text-[11px] font-semibold"
                      >
                        + Aggiungi Capitolo
                      </button>
                    </div>
                    {capitoliBudget.map((cb, idx) => (
                      <div key={cb.id} className="grid grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={cb.codice}
                          onChange={(e) =>
                            setCapitoliBudget((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, codice: e.target.value } : x))
                            )
                          }
                          placeholder="CAP.1"
                          className="col-span-2 px-2 py-1 border border-indigo-200 rounded bg-white font-mono"
                        />
                        <input
                          type="text"
                          value={cb.descrizione}
                          onChange={(e) =>
                            setCapitoliBudget((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, descrizione: e.target.value } : x))
                            )
                          }
                          placeholder="Descrizione capitolo spesa"
                          className="col-span-7 px-2 py-1 border border-indigo-200 rounded bg-white"
                        />
                        <input
                          type="number"
                          step="0.01"
                          value={cb.importoPrevisto || ''}
                          onChange={(e) =>
                            setCapitoliBudget((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, importoPrevisto: parseFloat(e.target.value) || 0 } : x
                              )
                            )
                          }
                          placeholder="0.00"
                          className="col-span-2 px-2 py-1 border border-indigo-200 rounded bg-white font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setCapitoliBudget((prev) => prev.filter((_, i) => i !== idx))}
                          className="col-span-1 text-red-600 flex justify-center"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 04. PARAMETRI ECONOMICI, FRANCHIGIE E SCAGLIONI */}
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  04. Costi fissi, franchigia, preavviso &amp; scaglioni variabili
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">Periodicità Fissa</label>
                    <select
                      value={periodicitaFissa}
                      onChange={(e) => setPeriodicitaFissa(e.target.value as any)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="nessuna">Nessun fisso</option>
                      <option value="mensile">Mensile</option>
                      <option value="trimestrale">Trimestrale</option>
                      <option value="semestrale">Semestrale</option>
                      <option value="annuale">Annuale</option>
                      <option value="una_tantum">Una tantum</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">Costo / Canone Fisso (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={costoFissoEur}
                      onChange={(e) => setCostoFissoEur(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">Franchigia (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={franchigiaEur}
                      onChange={(e) => setFranchigiaEur(e.target.value)}
                      placeholder="es. 500"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">Preavviso Disdetta (gg)</label>
                    <input
                      type="number"
                      value={preavvisoDisdettaGiorni}
                      onChange={(e) => setPreavvisoDisdettaGiorni(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                </div>

                {/* Scaglioni */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700">
                      Tabella Scaglioni / Tariffe Variabili (Tessere A/B, Km extra, Copie stampante, Commissioni POS)
                    </span>
                    <button
                      type="button"
                      onClick={aggiungiScaglione}
                      className="px-2 py-1 bg-slate-800 text-white rounded text-[11px] font-semibold"
                    >
                      + Aggiungi Scaglione
                    </button>
                  </div>
                  {scaglioniVariabili.map((sc, idx) => (
                    <div key={sc.id} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={sc.descrizione}
                        onChange={(e) =>
                          setScaglioniVariabili((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, descrizione: e.target.value } : x))
                          )
                        }
                        placeholder="es. Tessera Base / Km oltre soglia / Copia Colore"
                        className="col-span-5 px-2 py-1 border border-slate-300 rounded bg-white"
                      />
                      <input
                        type="number"
                        value={sc.sogliaDa ?? ''}
                        onChange={(e) =>
                          setScaglioniVariabili((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, sogliaDa: e.target.value ? Number(e.target.value) : undefined } : x
                            )
                          )
                        }
                        placeholder="Da"
                        className="col-span-2 px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                      />
                      <input
                        type="number"
                        value={sc.sogliaA ?? ''}
                        onChange={(e) =>
                          setScaglioniVariabili((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, sogliaA: e.target.value ? Number(e.target.value) : undefined } : x
                            )
                          )
                        }
                        placeholder="A"
                        className="col-span-1 px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={sc.importoUnitario || ''}
                        onChange={(e) =>
                          setScaglioniVariabili((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, importoUnitario: parseFloat(e.target.value) || 0 } : x
                            )
                          )
                        }
                        placeholder="€"
                        className="col-span-2 px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                      />
                      <input
                        type="text"
                        value={sc.unitaMisura}
                        onChange={(e) =>
                          setScaglioniVariabili((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, unitaMisura: e.target.value } : x))
                          )
                        }
                        placeholder="€/km"
                        className="col-span-1 px-2 py-1 border border-slate-300 rounded bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setScaglioniVariabili((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 text-red-600 flex justify-center"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              </div>

              {/* 05. COLLEGAMENTI GOVERNANCE, NOTE & ALLEGATI */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  05. Collegamenti governance, adempimenti &amp; allegati (opzionali)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Delibera CD di Autorizzazione (Opz.)</label>
                  <input
                    type="text"
                    value={deliberaCdRif}
                    onChange={(e) => setDeliberaCdRif(e.target.value)}
                    placeholder="es. P.2026_CD_0003"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  {delibereDisponibili.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) setDeliberaCdRif(e.target.value);
                      }}
                      className="mt-1 w-full px-2 py-1 border border-slate-200 rounded bg-slate-50 text-[11px]"
                    >
                      <option value="">+ Collega delibera esistente...</option>
                      {delibereDisponibili.map((d) => (
                        <option key={d.chiave} value={d.label}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    Riserva / Fondo Vincolato Collegato (Opz.)
                  </label>
                  <select
                    value={accantonamentoId}
                    onChange={(e) => setAccantonamentoId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Nessuna riserva collegata --</option>
                    {accantonamenti.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.titolo} ({formatEuro(a.importoAccantonato)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Comunicazioni Obbligatorie / Adempimenti (AML, RUNTS, PA)
                  </label>
                  <textarea
                    rows={2}
                    value={comunicazioniObbligatorie}
                    onChange={(e) => setComunicazioniObbligatorie(e.target.value)}
                    placeholder="es. Invio verbale nomina Presidente alla banca entro 30 gg / Rendiconto L. 124"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Note</label>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              {/* UPLOAD CONTRATTI / POLIZZE */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-700">
                      Copie Contratti, Polizze, Lettere d&apos;Intenti &amp; Rendiconti (Opzionale)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Formati: jpg, jpeg, png, txt, doc, docx, xls, xlsx, vcf, pdf (max 700 KB)
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Allega Documento
                    <input
                      type="file"
                      multiple
                      accept={ACCEPT_ATTRIBUTO_INPUT}
                      onChange={handleAggiungiFiles}
                      className="hidden"
                    />
                  </label>
                </div>

                {allegatiEsistenti.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded border border-blue-200"
                  >
                    <button
                      type="button"
                      onClick={() => apriScaricaGiustificativo(a)}
                      className="text-blue-800 hover:underline font-medium inline-flex items-center gap-1 truncate"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span className="truncate">{a.nomeFile}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAllegatiEsistenti((prev) => prev.filter((x) => x.id !== a.id));
                        setAllegatiDaRimuovere((prev) => [...prev, a]);
                      }}
                      className="text-red-600 p-1"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}

                {fileSelezionati.map((f, idx) => (
                  <div
                    key={`${f.name}_${idx}`}
                    className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded border border-slate-200"
                  >
                    <span className="truncate">{f.name} ({formatDimensioneFile(f.size)})</span>
                    <button
                      type="button"
                      onClick={() => setFileSelezionati((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-red-600 p-1"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={salvataggioInCorso}
                  onClick={() => setModaleAperta(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={salvataggioInCorso}
                  style={{ backgroundColor: BRAND.colorePrimarioHex }}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-white rounded-lg font-semibold disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {salvataggioInCorso
                    ? 'Salvataggio...'
                    : rapportoInModifica
                      ? 'Salva Modifiche'
                      : 'Registra Rapporto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
