import { type AnagraficaEnte, type Tirocinio } from '../types';
import { formatEuro } from './date';
import {
  escapeHtml,
  formatDenominazioneEnte,
  formatIndirizzoSedeLegale,
  stampaDocumentoHtml,
} from './stampa';
import {
  ETICHETTE_FASCIA_DURATA,
  ETICHETTE_TIPO_PROMOTORE,
  ETICHETTE_TIPO_TIROCINIO,
  calcolaMesiDurata,
} from './tirocini';

function formatDataIt(iso?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!m) return '[data da indicare]';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function generaSchemaConvenzioneTirocinio(
  tirocinio: Tirocinio,
  anagrafica?: AnagraficaEnte | null
): string {
  const nomeEnte = formatDenominazioneEnte(anagrafica);
  const sedeEnte = formatIndirizzoSedeLegale(anagrafica) || '[indirizzo sede legale APS]';
  const cfEnte = (anagrafica?.codiceFiscale || '[C.F. APS]').trim();
  const pivaEnte = anagrafica?.partitaIva ? ` / P.IVA ${anagrafica.partitaIva}` : '';
  const repRunts = anagrafica?.iscrittaRunts && anagrafica.numeroRepertorioRunts
    ? ` — iscritta al RUNTS rep. n. ${anagrafica.numeroRepertorioRunts}`
    : '';
  const presidente = (anagrafica?.nomeCognomePresidente || '[Nome Cognome Presidente]').trim();
  const qualifica = (anagrafica?.qualificaFirmatario || 'Presidente e Legale Rappresentante').trim();

  const prom = tirocinio.promotore;
  const promNome = prom.denominazione.trim() || '[Denominazione Soggetto Promotore]';
  const promCf = prom.cfPiva?.trim() || '[C.F./P.IVA Soggetto Promotore]';
  const promSede = prom.sede?.trim() || '[Sede legale Soggetto Promotore]';
  const promRef = prom.referenteNome?.trim() || '[Referente / Dirigente / Rettore]';
  const promContatti = [prom.referenteEmail, prom.referenteTelefono, prom.pec ? `PEC ${prom.pec}` : '']
    .filter(Boolean)
    .join(' · ') || '[contatti Soggetto Promotore]';

  const tutorOsp = tirocinio.tutorOspitante.nomeCognome.trim() || '[Nome Tutor Ospitante]';
  const tutorOspRuolo = tirocinio.tutorOspitante.ruoloCarica.trim() || 'Presidente / Consigliere Direttivo';
  const tutorOspComp = tirocinio.tutorOspitante.competenze.trim() || '[competenze ed esperienze coerenti col progetto]';
  const dataStipula = formatDataIt(tirocinio.convenzione.dataStipula);
  const dataScadenza = formatDataIt(tirocinio.convenzione.dataScadenza);
  const numRif = tirocinio.convenzione.numeroRiferimento?.trim() || tirocinio.protocollo || '[n. rif.]';

  const inailCarico =
    tirocinio.polizza.inailCarico === 'ospitante' ? `Soggetto Ospitante (${nomeEnte})` : `Soggetto Promotore (${promNome})`;
  const rctCarico =
    tirocinio.polizza.rctCarico === 'ospitante' ? `Soggetto Ospitante (${nomeEnte})` : `Soggetto Promotore (${promNome})`;
  const inailPos = tirocinio.polizza.inailPosizione?.trim() || '[posizione INAIL da indicare]';
  const rctPol = [
    tirocinio.polizza.rctCompagnia?.trim(),
    tirocinio.polizza.rctNumeroPolizza?.trim() ? `polizza n. ${tirocinio.polizza.rctNumeroPolizza.trim()}` : '',
    tirocinio.polizza.rctScadenza ? `scad. ${formatDataIt(tirocinio.polizza.rctScadenza)}` : '',
  ]
    .filter(Boolean)
    .join(' ') || '[compagnia e numero polizza RCT da indicare]';

  if (tirocinio.tipo === 'curriculare') {
    return `CONVENZIONE QUADRO PER TIROCINIO CURRICULARE DI FORMAZIONE E ORIENTAMENTO
(Rif. ${numRif} · D.M. 25 marzo 1998, n. 142 · L. 24 giugno 1997, n. 196 · D.Lgs. 117/2017)

Data stipula: ${dataStipula}   —   Validità convenzione fino al: ${dataScadenza}

TRA

1) ${promNome} (${ETICHETTE_TIPO_PROMOTORE[prom.tipologia]}), con sede in ${promSede}, C.F./P.IVA ${promCf}, rappresentato/a da ${promRef} (${promContatti}), di seguito denominato "Soggetto Promotore";

E

2) ${nomeEnte}, con sede legale in ${sedeEnte}, C.F. ${cfEnte}${pivaEnte}${repRunts}, rappresentata da ${presidente} in qualità di ${qualifica}, di seguito denominato "Soggetto Ospitante";

PREMESSO CHE
- Al fine di agevolare le scelte professionali mediante la conoscenza diretta del mondo del lavoro e realizzare momenti di alternanza tra studio e formazione, il Soggetto Promotore promuove tirocini curriculari ai sensi della L. 196/1997 e del D.M. 142/1998;
- Il Soggetto Ospitante opera come Associazione di Promozione Sociale ai sensi dell'art. 35 del D.Lgs. 117/2017 (Codice del Terzo Settore) avvalendosi in modo prevalente dell'attività di volontariato dei propri associati.

SI CONVIENE E SI STIPULA QUANTO SEGUE

Art. 1 — Oggetto e natura del rapporto
Il Soggetto Ospitante si impegna ad accogliere presso le proprie strutture tirocinanti curriculari su proposta del Soggetto Promotore. Il tirocinio non costituisce rapporto di lavoro subordinato né sostituisce in alcun modo l'attività volontaria prevalente degli associati ex art. 35 CTS. Eventuali volontari iscritti al Registro Volontari svolgono il percorso nel rispetto della distinzione soggettiva ex art. 17 CTS.

Art. 2 — Progetto Formativo e di Orientamento (PFO)
Per ciascun tirocinante è predisposto un Progetto Formativo e di Orientamento (PFO) individuale sottoscritto da Soggetto Promotore, Soggetto Ospitante e tirocinante (o esercente responsabilità genitoriale/tutore se minorenne), contenente nominativo, durata, orario, sede, obiettivi formativi e nominativi dei tutor.

Art. 3 — Tutoraggio e qualificazione
Il Soggetto Promotore individua un tutor didattico-organizzativo. Il Soggetto Ospitante designa come tutor aziendale/ospitante ${tutorOsp} (${tutorOspRuolo}), in possesso di competenze ed esperienze coerenti con gli obiettivi formativi (${tutorOspComp}).

Art. 4 — Coperture assicurative (INAIL e RCT)
I tirocinanti sono assicurati contro gli infortuni sul lavoro presso l'INAIL (posizione ${inailPos}, onere a carico di: ${inailCarico}) e per la responsabilità civile verso terzi (RCT: ${rctPol}, onere a carico di: ${rctCarico}). In caso di incidente durante il tirocinio, il Soggetto Ospitante si impegna a segnalare tempestivamente l'evento al Soggetto Promotore per i relativi adempimenti.

Art. 5 — Salute e sicurezza (D.Lgs. 81/2008)
Ai sensi del D.Lgs. 81/2008 il tirocinante è equiparato al lavoratore ai fini della tutela della salute e della sicurezza. Il Soggetto Ospitante garantisce informazione, formazione specifica, sorveglianza sanitaria (ove prevista) e dispositivi di protezione individuale necessari alle attività del PFO.

Art. 6 — Indennità e gratuità
Per i tirocini curriculari non è prevista indennità obbligatoria ai sensi del D.M. 142/1998${tirocinio.indennitaMensileEur > 0 ? `; le parti prevedono volontariamente una borsa/rimborso forfettario di ${formatEuro(tirocinio.indennitaMensileEur)}/mese (da verificare fiscalmente col commercialista)` : ''}.

Art. 7 — Trattamento dati personali (GDPR Reg. UE 2016/679)
Le parti trattano i dati personali esclusivamente per le finalità di gestione del tirocinio, nel rispetto del Reg. UE 2016/679 e del D.Lgs. 196/2003 come novellato dal D.Lgs. 101/2018.

Art. 8 — Durata, recesso e foro competente
La presente convenzione decorre dal ${dataStipula} fino al ${dataScadenza}, con facoltà di recesso scritto motivato di ciascuna parte con preavviso di almeno 15 giorni, fatti salvi i tirocini in corso fino a naturale conclusione ove possibile.`;
  }

  // Extracurriculare — Regione Puglia L.R. 10 novembre 2023, n. 26
  const mesi = calcolaMesiDurata(tirocinio.dataInizio, tirocinio.dataFine);
  const ind = tirocinio.indennitaMensileEur || 600;
  return `CONVENZIONE PER TIROCINIO EXTRACURRICULARE — REGIONE PUGLIA
(Rif. ${numRif} · L.R. Puglia 10 novembre 2023, n. 26 · Accordo Stato-Regioni 25 maggio 2017 · D.Lgs. 117/2017)

Data stipula: ${dataStipula}   —   Validità convenzione fino al: ${dataScadenza}

TRA

1) ${promNome} (${ETICHETTE_TIPO_PROMOTORE[prom.tipologia]}), con sede in ${promSede}, C.F./P.IVA ${promCf}, rappresentato/a da ${promRef} (${promContatti}), di seguito denominato "Soggetto Promotore";

E

2) ${nomeEnte}, con sede legale in ${sedeEnte}, C.F. ${cfEnte}${pivaEnte}${repRunts}, rappresentata da ${presidente} in qualità di ${qualifica}, di seguito denominato "Soggetto Ospitante";

PREMESSO CHE
- La Regione Puglia disciplina i tirocini extracurriculari con la Legge Regionale 10 novembre 2023, n. 26 ("Nuova disciplina in materia di tirocini extracurriculari"), che abroga integralmente la L.R. 23/2013 e il R.R. 3/2014, in conformità all'Accordo Conferenza Stato-Regioni 25 maggio 2017;
- Il Soggetto Ospitante è un'Associazione di Promozione Sociale iscritta/operante ai sensi del D.Lgs. 117/2017 (CTS), vincolata al rispetto della prevalenza dell'attività volontaria (art. 35), dei limiti di impiego di risorse retribuite/assimilate (art. 36) e dell'incompatibilità tra status di volontario attivo e tirocinante indennizzato (art. 17 CTS e Nota MLPS 27/02/2020);
- Il Soggetto Ospitante dichiara di rispettare i limiti numerici di unità operativa ex L.R. Puglia 26/2023 (0–5 dipendenti: max 1 tirocinante; 6–20 dipendenti: max 2; oltre 20 dipendenti: max 10%).

SI CONVIENE E SI STIPULA QUANTO SEGUE

Art. 1 — Oggetto e natura non lavorativa
La presente convenzione regola l'attivazione di tirocinio extracurriculare (fascia: ${ETICHETTE_FASCIA_DURATA[tirocinio.fasciaDurata]}, durata stimata: ${mesi > 0 ? mesi : '[n.]'} mesi). Il tirocinio non costituisce rapporto di lavoro subordinato e non può in alcun caso essere utilizzato per sostituire personale in ferie, malattia, maternità o per sopperire a picchi stagionali di attività, né per svolgere attività incompatibili con la prevalenza del volontariato ex art. 35 CTS.

Art. 2 — Progetto Formativo Individuale (PFI) e comunicazione obbligatoria UNILAV
L'avvio è subordinato alla sottoscrizione del PFI tra Soggetto Promotore, Soggetto Ospitante e tirocinante e all'invio preventivo della comunicazione obbligatoria telematica UNILAV (${tirocinio.unilavCodice ? `codice: ${tirocinio.unilavCodice}` : 'da inviare prima dell\'inizio'}). Eventuali proroghe, variazioni, sospensioni o cessazioni anticipate dovranno essere comunicate telematicamente nei termini di legge.

Art. 3 — Tutoraggio qualificato (Soggetto Ospitante senza dipendenti / organo sociale)
Il Soggetto Promotore nomina un tutor di riferimento. Il Soggetto Ospitante, anche in assenza di personale dipendente, designa quale tutor aziendale/ospitante ${tutorOsp} (${tutorOspRuolo}), dotato di competenze ed esperienze adeguate e coerenti con il PFI (${tutorOspComp}), impegnandosi a garantire affiancamento costante ed effettivo nel rispetto del limite massimo di tirocinanti per tutor.

Art. 4 — Indennità di partecipazione (L.R. Puglia 26/2023)
Al tirocinante è corrisposta un'indennità mensile lorda di partecipazione pari a ${formatEuro(ind)} (nel rispetto dei minimi regionali vigenti: 600,00 €/mese per i primi 6 mesi; 700,00 €/mese oltre i 6 mesi se validamente esteso; riducibile in proporzione se orario settimanale inferiore al 70% del CCNL, ma mai sotto 300,00 €/mese). L'erogazione è subordinata a una frequenza effettiva pari almeno al 70% del monte ore mensile previsto dal PFI ed è esclusa nei periodi di sospensione formale.
Il trattamento fiscale/previdenziale (es. CU/IRAP e corretta classificazione in Modello D RUNTS) è gestito con il supporto del consulente del lavoro / commercialista del Soggetto Ospitante.

Art. 5 — Assicurazioni obbligatorie (INAIL e RCT)
Le coperture obbligatorie comprendono posizione INAIL n. ${inailPos} (a carico di: ${inailCarico}) e polizza RCT ${rctPol} (a carico di: ${rctCarico}).

Art. 6 — Sicurezza sul lavoro (D.Lgs. 81/2008) e normativa L. 68/1999
Il Soggetto Ospitante rispetta integralmente il D.Lgs. 81/2008 equiparando il tirocinante ai lavoratori in materia di informazione, formazione, sorveglianza sanitaria (ove dovuta) e DPI, nonché gli adempimenti L. 68/1999 e l'assenza di procedure concorsuali/licenziamenti vietati ove applicabili.

Art. 7 — Privacy (GDPR Reg. UE 2016/679)
Il trattamento dei dati personali avviene nel rispetto del Reg. UE 2016/679 esclusivamente per finalità di attivazione, gestione, monitoraggio e rendicontazione del tirocinio.

Art. 8 — Durata, monitoraggio e risoluzione
La convenzione ha validità dal ${dataStipula} al ${dataScadenza}. Ciascuna parte può risolvere la convenzione in caso di gravi inadempienze formative, assicurative o normative, previa comunicazione scritta motivata.`;
}

export function generaSchemaProgettoFormativo(
  tirocinio: Tirocinio,
  anagrafica?: AnagraficaEnte | null
): string {
  const nomeEnte = formatDenominazioneEnte(anagrafica);
  const tipoLabel = ETICHETTE_TIPO_TIROCINIO[tirocinio.tipo];
  const mesi = calcolaMesiDurata(tirocinio.dataInizio, tirocinio.dataFine);

  return `PROGETTO FORMATIVO ${tirocinio.tipo === 'curriculare' ? 'E DI ORIENTAMENTO (PFO)' : 'INDIVIDUALE (PFI)'}
Regime: ${tipoLabel} · Fascia: ${ETICHETTE_FASCIA_DURATA[tirocinio.fasciaDurata]}
Soggetto Ospitante: ${nomeEnte}
Soggetto Promotore: ${tirocinio.promotore.denominazione || '[da indicare]'}

DATI TIROCINANTE
Nome e Cognome: ${tirocinio.cognomeTirocinante} ${tirocinio.nomeTirocinante}
Codice Fiscale: ${tirocinio.codiceFiscaleTirocinante || '[da indicare]'}
Data di nascita: ${formatDataIt(tirocinio.dataNascita)}${tirocinio.minorenne ? ` (Minorenne — Tutore legale: ${tirocinio.tutoreLegaleMinore || '[da indicare]'})` : ''}
Contatti: ${[tirocinio.emailTirocinante, tirocinio.telefonoTirocinante].filter(Boolean).join(' · ') || '[da indicare]'}

SEDE, DURATA E ORARIO
Sede svolgimento: ${tirocinio.sedeSvolgimento || formatIndirizzoSedeLegale(anagrafica) || '[sede operativa]'}
Periodo: dal ${formatDataIt(tirocinio.dataInizio)} al ${formatDataIt(tirocinio.dataFine)} (circa ${mesi > 0 ? mesi : '[n.]'} mesi)
Orario settimanale: ${tirocinio.oreSettimanali} ore/settimana${tirocinio.monteOreTotale ? ` · Monte ore complessivo: ${tirocinio.monteOreTotale} ore` : ''}
${tirocinio.tipo === 'extracurriculare' ? `Indennità mensile lorda: ${formatEuro(tirocinio.indennitaMensileEur)} (frequenza minima 70% mensile)` : `Indennità: ${tirocinio.indennitaMensileEur > 0 ? formatEuro(tirocinio.indennitaMensileEur) : 'Non prevista (tirocinio curriculare gratuito)'}`}

TUTORAGGIO
Tutor Ospitante: ${tirocinio.tutorOspitante.nomeCognome || '[da indicare]'} (${tirocinio.tutorOspitante.ruoloCarica || 'Organo sociale'})
Competenze tutor ospitante: ${tirocinio.tutorOspitante.competenze || '[da indicare]'}
Tutor Promotore: ${tirocinio.tutorPromotoreNome || '[da indicare]'}${tirocinio.tutorPromotoreContatti ? ` (${tirocinio.tutorPromotoreContatti})` : ''}

COPERTURE E OBBLIGHI
INAIL: ${tirocinio.polizza.inailPosizione || '[da indicare]'} (${tirocinio.polizza.inailCarico === 'ospitante' ? 'carico ospitante' : 'carico promotore'})
RCT: ${[tirocinio.polizza.rctCompagnia, tirocinio.polizza.rctNumeroPolizza].filter(Boolean).join(' n. ') || '[da indicare]'} (${tirocinio.polizza.rctCarico === 'ospitante' ? 'carico ospitante' : 'carico promotore'})
${tirocinio.tipo === 'extracurriculare' ? `UNILAV: ${tirocinio.unilavInviato ? `Inviato (${tirocinio.unilavCodice || 'codice da inserire'} · ${formatDataIt(tirocinio.unilavData)})` : 'DA INVIARE PRIMA DELL\'AVVIO'}` : ''}

AREA DI ATTIVITÀ E OBIETTIVI FORMATIVI
Area: ${tirocinio.areaAttivita || '[area attività associativa]'}
Obiettivi: ${tirocinio.obiettiviFormativi || '[obiettivi di apprendimento e orientamento]'}
Attività previste: ${tirocinio.attivitaPreviste || '[attività formative affiancate dal tutor]'}`;
}

export function stampaConvenzioneTirocinioPdf(
  tirocinio: Tirocinio,
  anagrafica?: AnagraficaEnte | null
): boolean {
  const testo =
    tirocinio.convenzione.testoEditato?.trim() ||
    generaSchemaConvenzioneTirocinio(tirocinio, anagrafica);

  const titolo =
    tirocinio.tipo === 'curriculare'
      ? 'Convenzione Tirocinio Curriculare (D.M. 142/1998)'
      : 'Convenzione Tirocinio Extracurriculare (L.R. Puglia 26/2023)';

  const sottotitolo = [
    tirocinio.convenzione.numeroRiferimento || tirocinio.protocollo
      ? `Rif. <strong>${escapeHtml(tirocinio.convenzione.numeroRiferimento || tirocinio.protocollo)}</strong>`
      : '',
    `Promotore: <strong>${escapeHtml(tirocinio.promotore.denominazione || 'Da indicare')}</strong>`,
  ]
    .filter(Boolean)
    .join(' · ');

  const corpoHtml = `
    <div class="pdf-box pdf-grid-2">
      <div><strong>Tirocinante:</strong> ${escapeHtml(`${tirocinio.cognomeTirocinante} ${tirocinio.nomeTirocinante}`.trim() || '—')}</div>
      <div><strong>Codice Fiscale:</strong> ${escapeHtml(tirocinio.codiceFiscaleTirocinante || '—')}</div>
      <div><strong>Periodo:</strong> ${escapeHtml(formatDataIt(tirocinio.dataInizio))} – ${escapeHtml(formatDataIt(tirocinio.dataFine))}</div>
      <div><strong>Tutor ospitante:</strong> ${escapeHtml(tirocinio.tutorOspitante.nomeCognome || '—')} (${escapeHtml(tirocinio.tutorOspitante.ruoloCarica || '—')})</div>
    </div>
    <div class="pdf-pre" style="font-size: 9.8px; line-height: 1.48; margin-top: 8px;">${escapeHtml(testo)}</div>
    <div class="pdf-sign-row">
      <div class="pdf-sign-col">
        <strong>Per il Soggetto Promotore</strong><br/>
        ${escapeHtml(tirocinio.promotore.denominazione || '________________________')}<br/><br/>
        ___________________________
      </div>
      <div class="pdf-sign-col pdf-sign-right">
        <strong>Il Presidente / Legale Rappresentante</strong><br/>
        ${escapeHtml(formatDenominazioneEnte(anagrafica))}<br/><br/>
        ___________________________
      </div>
    </div>
    <div class="pdf-footer-meta">
      <div>Documento generato come bozza editabile — verificare con Soggetto Promotore / consulente del lavoro prima della firma definitiva.</div>
      <div>${tirocinio.convenzione.personalizzata ? 'Testo personalizzato' : 'Schema standard precompilato'}</div>
    </div>
  `;

  return stampaDocumentoHtml(titolo, corpoHtml, {
    orientamento: 'portrait',
    mostraIntestazioneStandard: true,
    sottotitolo,
    anagraficaOverride: anagrafica,
    notaFeq:
      'L\'eventuale immagine di firma riprodotta ha solo valore grafico interno e NON sostituisce la Firma Elettronica Qualificata (FEQ PAdES/CAdES) o la sottoscrizione autografa richiesta ai fini legali e degli accordi tra enti.',
  });
}

export function stampaProgettoFormativoPdf(
  tirocinio: Tirocinio,
  anagrafica?: AnagraficaEnte | null
): boolean {
  const testo = generaSchemaProgettoFormativo(tirocinio, anagrafica);
  const titolo =
    tirocinio.tipo === 'curriculare'
      ? 'Progetto Formativo e di Orientamento (PFO Curriculare)'
      : 'Progetto Formativo Individuale (PFI Extracurriculare Puglia)';

  const sottotitolo = `Tirocinante: <strong>${escapeHtml(
    `${tirocinio.cognomeTirocinante} ${tirocinio.nomeTirocinante}`.trim() || '—'
  )}</strong>${tirocinio.protocollo ? ` · Prot. <strong>${escapeHtml(tirocinio.protocollo)}</strong>` : ''}`;

  const corpoHtml = `
    <div class="pdf-pre" style="font-size: 9.8px; line-height: 1.5;">${escapeHtml(testo)}</div>
    <div class="pdf-sign-row">
      <div class="pdf-sign-col">
        <strong>Soggetto Promotore</strong><br/><br/>
        ___________________________
      </div>
      <div class="pdf-sign-col pdf-text-center">
        <strong>${tirocinio.minorenne ? 'Tirocinante / Tutore Legale' : 'Il/La Tirocinante'}</strong><br/><br/>
        ___________________________
      </div>
      <div class="pdf-sign-col pdf-sign-right">
        <strong>Il Presidente / Legale Rappresentante</strong><br/><br/>
        ___________________________
      </div>
    </div>
    <div class="pdf-footer-meta">
      <div>${tirocinio.tipo === 'extracurriculare' ? 'Rif. L.R. Puglia 10/11/2023, n. 26 · Accordo Stato-Regioni 25/05/2017 · UNILAV preventivo obbligatorio.' : 'Rif. D.M. 25/03/1998, n. 142 · L. 196/1997 · D.Lgs. 117/2017.'}</div>
      <div>Allegato alla Convenzione</div>
    </div>
  `;

  return stampaDocumentoHtml(titolo, corpoHtml, {
    orientamento: 'portrait',
    mostraIntestazioneStandard: true,
    sottotitolo,
    anagraficaOverride: anagrafica,
    notaFeq:
      'L\'eventuale immagine di firma riprodotta ha valore esclusivamente grafico e non sostituisce la Firma Elettronica Qualificata (FEQ PAdES/CAdES) né la sottoscrizione autografa delle parti.',
  });
}
