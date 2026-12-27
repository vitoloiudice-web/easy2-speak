export type StatoSocio = 'attivo' | 'scaduto' | 'sospeso' | 'cessato';
export type QualificaSocio = 'ordinario' | 'fondatore' | 'sostenitore';

export interface Socio {
  id: string;
  numeroTessera: number;
  nome: string;
  cognome: string;
  codiceFiscale: string;
  dataNascita: string;
  luogoNascita: string;
  indirizzo: string;
  telefono: string; // Formato internazionale es. 393331234567 per WhatsApp
  email: string;
  qualifica: QualificaSocio;
  dataAmmissione: string;
  scadenzaQuota: string;
  stato: StatoSocio;
  isVolontario: boolean;
  scadenzaAssicurazioneVolontario?: string; // Art. 18 CTS
  dataInizioVolontariato?: string; // D.M. 06/10/2021
  dataCessazioneVolontario?: string; // Storico cessazione senza cancellare dal registro
  numeroPolizzaVolontario?: string; // Estremi polizza Art. 18 CTS
  note?: string;
  // Sprint 22: consensi GDPR opzionali (retrocompatibili)
  consensoPrivacyData?: string; // YYYY-MM-DD data presa visione informativa
  consensoImmagini?: boolean; // pubblicazione foto/video istituzionali
  consensoComunicazioni?: boolean; // newsletter / avvisi WhatsApp o email
  anonimizzatoIl?: string; // Art. 17 GDPR conciliato con Art. 2220 c.c.
  aggiornatoIl?: string;
}

export type StorageProviderAllegato = 'firestore_base64' | 'firebase_storage';

export interface AllegatoDocumento {
  id: string;
  allegatoDocId: string;
  nomeFile: string;
  estensione: string;
  mimeType: string;
  dimensioneByte: number;
  caricatoIl: string; // ISO string
  // Sprint 23: supporto duale Firestore Base64 / Firebase Storage (>700 KB)
  storageProvider?: StorageProviderAllegato;
  storagePath?: string;
  downloadUrl?: string;
}

export type CanaleContabile = 'cassa' | 'banca';
export type TipoMovimento = 'entrata' | 'uscita' | 'giroconto';
export type AcronimoProtocollo = 'AS' | 'CD' | 'PR' | 'TE';
export type OrganoEmittenteProtocollo = 'PR' | 'TE';

export interface MovimentoPrimaNota {
  id: string;
  protocollo?: string;
  organoEmittente?: OrganoEmittenteProtocollo;
  data: string; // YYYY-MM-DD
  tipo: TipoMovimento;
  canale: CanaleContabile; // Per giroconto indica il canale di origine (uscente)
  canaleDestinazione?: CanaleContabile; // Solo per giroconto: canale di destinazione (entrante)
  importo: number;
  descrizione: string;
  categoriaRunts: string; // Mappatura su Modello D RUNTS ('GIROCONTO' se tipo === 'giroconto')
  socioId?: string; // Collegamento opzionale al socio (es. quota o erogazione)
  numeroRicevuta?: string;
  allegati?: AllegatoDocumento[];
  richiestaRimborsoId?: string;
  fatturaId?: string;
  attoPresidenteId?: string;
  accantonamentoId?: string; // Collegamento opzionale su uscita per scalare residuo riserva vincolata
  rapportoId?: string; // Collegamento opzionale a Rapporto Istituzionale / Banca / Polizza / Progetto / Fornitore
  // Collegamento opzionale a Tirocinio (indennità mensili / spese dedicate)
  tirocinioId?: string;
  // Richiesta #79: dati donatore esterno / mezzo tracciabile per ricevute fiscali Art. 83 CTS
  donatoreNome?: string;
  donatoreCfPiva?: string;
  donatoreIndirizzo?: string;
  mezzoTracciabile?: MezzoTracciabileErogazione;
  riferimentoTransazione?: string;
  // Sprint 24: classificazione per progetto / evento
  tagProgetto?: string;
  eventoId?: string;
}

export type MezzoTracciabileErogazione =
  | 'bonifico'
  | 'pos_carta'
  | 'assegno'
  | 'paypal_wallet'
  | 'altro_tracciabile';

export type TipoRicevutaFiscale =
  | 'erogazione_art83'
  | 'erogazione_contanti'
  | 'rimborso_art17'
  | 'quota_contributo'
  | 'quietanza_uscita'
  | 'erogazione_natura_art83';

export type StatoRicevutaFiscale = 'emessa' | 'annullata';

export interface RicevutaFiscale {
  id: string;
  numeroProgressivo: string; // es. A83-2026-0001, A17-2026-0001, RIC-2026-0001, NAT-2026-0001
  anno: number;
  tipo: TipoRicevutaFiscale;
  stato: StatoRicevutaFiscale;
  movimentoId?: string | null;
  erogazioneNaturaId?: string | null;
  protocolloOrigine?: string | null;
  dataOperazione: string; // YYYY-MM-DD
  emessaIl: string; // ISO datetime
  annullataIl?: string | null;
  motivoAnnullamento?: string | null;
  // Snapshot immutabile Ente
  enteDenominazione: string;
  enteCf?: string | null;
  entePiva?: string | null;
  enteIscrittaRunts: boolean;
  enteNumeroRepertorioRunts?: string | null;
  enteSedeLegale?: string | null;
  enteEmail?: string | null;
  enteTelefono?: string | null;
  enteQualificaFirmatario?: string | null;
  enteNomeFirmatario?: string | null;
  // Snapshot immutabile Soggetto
  soggettoNome: string;
  soggettoCfPiva?: string | null;
  soggettoIndirizzo?: string | null;
  soggettoQualifica?: string | null;
  // Snapshot immutabile Economico
  categoriaRunts?: string | null;
  causale: string;
  importo: number;
  tracciabile: boolean;
  modalitaPagamentoLabel: string;
  mezzoTracciabile?: MezzoTracciabileErogazione | null;
  riferimentoTransazione?: string | null;
  esenteBolloArt82?: boolean;
  datiIncompletiArt83?: boolean;
  // Dettagli specifici per erogazioni in natura
  naturaDescrizioneBene?: string | null;
  naturaCategoriaBene?: CategoriaBeneNatura | null;
  naturaQuantita?: string | null;
  naturaCriterioValutazione?: string | null;
  naturaPeriziaGiurataRichiesta?: boolean | null;
  naturaPeriziaEstremi?: string | null;
  naturaDichiarazioneDonatoreOk?: boolean | null;
  note?: string | null;
}

export type CategoriaBeneNatura =
  | 'bene_nuovo'
  | 'bene_usato'
  | 'bene_immobile'
  | 'titolo_quotato'
  | 'servizio_gratuito'
  | 'altro';

export interface ErogazioneNatura {
  id: string;
  protocollo?: string;
  data: string; // YYYY-MM-DD
  donatoreNome: string;
  donatoreCfPiva: string;
  donatoreIndirizzo?: string;
  categoriaBene: CategoriaBeneNatura;
  descrizioneBene: string;
  quantita?: string;
  valoreNormaleEur: number;
  criterioValutazione: string;
  periziaGiurataRichiesta: boolean; // Automatico se valoreNormaleEur > 30.000 €
  periziaEstremi?: string;
  dichiarazioneDonatoreOk: boolean; // D.M. 28/11/2019
  ricevutaId?: string | null;
  protocolloRicevuta?: string | null;
  note?: string;
  creatoIl: string;
  aggiornatoIl?: string;
}

export type TipologiaRiserva =
  | '5_per_mille'
  | 'progetto_finanziato'
  | 'riserva_statutaria'
  | 'fondo_emergenza'
  | 'altro';

export type StatoRiserva = 'attiva' | 'esaurita' | 'svincolata';

export interface RiservaAccantonamento {
  id: string;
  protocollo?: string;
  organoEmittente?: OrganoEmittenteProtocollo;
  titolo: string;
  tipologia: TipologiaRiserva;
  canale: CanaleContabile | 'entrambi';
  importoAccantonato: number;
  importoSvincolatoManuale?: number;
  dataCostituzione: string; // YYYY-MM-DD
  dataScadenzaVincolo?: string; // YYYY-MM-DD
  riferimentoAtto?: string;
  movimentoOrigineId?: string; // Collegamento esplicito all'incasso A.5 / entrata che ha originato la riserva
  stato: StatoRiserva;
  note?: string;
  aggiornatoIl?: string;
}

// Voci ufficiali Rendiconto per Cassa (Modello D - D.M. 05/03/2020)
export const VOCI_RUNTS_ENTRATE = [
  {
    codice: 'A.1',
    sezione: 'A) Attività di interesse generale',
    label: 'A.1) Entrate da quote associative e apporti dei fondatori',
    spiegazione: "Sono i soldi della tessera annuale che pagano i soci per far parte dell'associazione, più eventuali soldi messi all'inizio dai fondatori.",
    esempio: 'Mario paga 20 € per fare o rinnovare la sua tessera annuale di socio.',
  },
  {
    codice: 'A.2',
    sezione: 'A) Attività di interesse generale',
    label: 'A.2) Entrate dagli associati per attività mutuali',
    spiegazione: 'Sono i soldi che danno i soci per partecipare a cose organizzate solo tra iscritti, dove ci si aiuta a vicenda senza vendere nulla fuori.',
    esempio: 'I soci mettono 5 € a testa per comprare insieme i materiali di un laboratorio riservato ai soli iscritti.',
  },
  {
    codice: 'A.3',
    sezione: 'A) Attività di interesse generale',
    label: 'A.3) Entrate per prestazioni e cessioni ad associati e fondatori',
    spiegazione: "Sono i soldi che pagano i soci (oltre alla tessera) per partecipare a un corso, un evento o ricevere un servizio dell'associazione.",
    esempio: "Un socio paga 30 € per iscriversi al corso di teatro o di lingua organizzato dall'associazione.",
  },
  {
    codice: 'A.4',
    sezione: 'A) Attività di interesse generale',
    label: 'A.4) Erogazioni liberali (Art. 83 CTS)',
    spiegazione: "Sono regali di soldi fatti liberamente da persone o aziende per sostenere l'associazione senza chiedere niente in cambio. Con pagamento tracciabile, chi dona ottiene benefici fiscali.",
    esempio: "Un cittadino o un'azienda fa un bonifico di 100 € con causale 'Donazione / Erogazione liberale'.",
  },
  {
    codice: 'A.5',
    sezione: 'A) Attività di interesse generale',
    label: 'A.5) Entrate del 5 per mille',
    spiegazione: "Sono i soldi inviati dallo Stato quando i cittadini scelgono di indicare il codice fiscale dell'associazione nella dichiarazione dei redditi.",
    esempio: "Bonifico ricevuto dal Ministero con la quota annuale del 5 per mille raccolta.",
  },
  {
    codice: 'A.6',
    sezione: 'A) Attività di interesse generale',
    label: 'A.6) Contributi da soggetti privati',
    spiegazione: 'Sono aiuti in denaro dati da fondazioni, banche, aziende o altri enti privati per finanziare un progetto specifico.',
    esempio: "Una fondazione privata ci assegna 1.000 € per acquistare materiale didattico.",
  },
  {
    codice: 'A.7',
    sezione: 'A) Attività di interesse generale',
    label: 'A.7) Entrate per prestazioni e cessioni a terzi',
    spiegazione: "Sono i soldi pagati da persone che NON sono soci (o da altri enti) per partecipare a un'attività principale o ricevere un servizio.",
    esempio: 'Persone esterne pagano 10 € di ingresso per uno spettacolo o incontro aperto a tutti.',
  },
  {
    codice: 'A.8',
    sezione: 'A) Attività di interesse generale',
    label: 'A.8) Contributi da enti pubblici',
    spiegazione: 'Sono soldi ricevuti da Comune, Regione, Scuole pubbliche o Stato tramite bandi o convenzioni.',
    esempio: 'Il Comune eroga 2.500 € per sostenere un progetto sociale realizzato sul territorio.',
  },
  {
    codice: 'A.9',
    sezione: 'A) Attività di interesse generale',
    label: 'A.9) Entrate da contratti con enti pubblici',
    spiegazione: 'Sono i soldi incassati da Comuni, Regioni o scuole in base a contratti/appalti sinallagmatici di fornitura servizi (diversi dai contributi a fondo perduto A.8).',
    esempio: 'Corrispettivo da gara/affidamento pubblico per gestione doposcuola: escluso da trasparenza L. 124/2017.',
  },
  {
    codice: 'A.10',
    sezione: 'A) Attività di interesse generale',
    label: 'A.10) Altre entrate da attività di interesse generale',
    spiegazione: "È il cassetto per altre entrate legate alle attività principali che non rientrano nelle voci da A.1 a A.9.",
    esempio: "Indennizzo assicurativo incassato per un danno durante un'attività associativa.",
  },
  {
    codice: 'B.1',
    sezione: 'B) Attività diverse (Art. 6)',
    label: 'B.1) Entrate per prestazioni e cessioni ad associati (Att. diverse)',
    spiegazione: "Sono i soldi pagati dai soci per attività secondarie non principali (previste dallo statuto), come piccoli servizi extra o gadget.",
    esempio: 'Un socio acquista una maglietta o una borraccia personalizzata durante un evento.',
  },
  {
    codice: 'B.2',
    sezione: 'B) Attività diverse (Art. 6)',
    label: 'B.2) Entrate per prestazioni e cessioni a terzi (Att. diverse)',
    spiegazione: 'Sono i soldi pagati da persone esterne (non soci) per attività secondarie o sponsorizzazioni commerciali.',
    esempio: 'Un negozio locale paga 200 € per inserire il proprio logo sulla locandina della festa.',
  },
  {
    codice: 'C.1',
    sezione: 'C) Raccolte fondi (Art. 7)',
    label: 'C.1) Entrate da raccolte fondi abituali',
    spiegazione: "Sono i soldi raccolti chiedendo offerte o cedendo piccoli oggetti in modo fisso e continuativo durante l'anno.",
    esempio: 'Offerte raccolte al banchetto mensile fisso o tramite cassetta delle offerte sempre presente in sede.',
  },
  {
    codice: 'C.2',
    sezione: 'C) Raccolte fondi (Art. 7)',
    label: 'C.2) Entrate da raccolte fondi occasionali',
    spiegazione: "Sono i soldi raccolti durante una singola festa, cena o evento speciale organizzato solo ogni tanto (pochi giorni l'anno).",
    esempio: 'Incasso della cena sociale di beneficenza di Natale o di una pesca di beneficenza annuale.',
  },
  {
    codice: 'D.1',
    sezione: 'D) Attività finanziarie e patrimoniali',
    label: 'D.1) Da rapporti bancari (interessi attivi)',
    spiegazione: 'Sono i piccoli guadagni (interessi) che la banca accredita sul conto per i soldi tenuti depositati.',
    esempio: 'Accredito di fine anno di 1,50 € dalla banca con causale interessi attivi.',
  },
  {
    codice: 'E.1',
    sezione: 'E) Supporto generale',
    label: 'E.1) Entrate da distacco del personale',
    spiegazione: 'Sono i rimborsi incassati per personale temporaneamente distaccato presso altri enti.',
    esempio: 'Rimborso ricevuto da un ente partner per personale in distacco.',
  },
  {
    codice: 'E.2',
    sezione: 'E) Supporto generale',
    label: 'E.2) Altre entrate di supporto generale',
    spiegazione: 'Sono entrate di supporto generale non legate al distacco del personale né alle attività A–D.',
    esempio: 'Rimborso forfettario ricevuto da un ente partner per spese condivise di segreteria.',
  },
  {
    codice: 'E.3',
    sezione: 'E) Supporto generale',
    label: 'E.3) Rimborsi da attività di supporto generale',
    spiegazione: 'Rimborsi o concorsi spesa specifici rientranti nella gestione interna e di supporto.',
    esempio: 'Restituzione di cauzione o rimborso spese postali/amministrative.',
  },
  {
    codice: 'E.4',
    sezione: 'E) Supporto generale',
    label: 'E.4) Altre entrate di supporto generale (residuali)',
    spiegazione: 'Voce residuale per entrate di supporto non classificabili in E.1–E.3.',
    esempio: 'Piccoli arrotondamenti attivi o sopravvenienze di gestione generale.',
  },
  {
    codice: 'E.5',
    sezione: 'E) Supporto generale',
    label: 'E.5) Altri rimborsi spese diverse e indennizzi',
    spiegazione: 'Restituzione di somme, acconti non spesi o indennizzi monetari residuali.',
    esempio: 'Storno/rimborso di una commissione addebitata per errore dal fornitore.',
  },
] as const;

export const VOCI_RUNTS_USCITE = [
  {
    codice: 'A.1',
    sezione: 'A) Attività di interesse generale',
    label: 'A.1) Materie prime, sussidiarie, di consumo e di merci',
    spiegazione: 'Sono i soldi spesi per comprare oggetti e materiali di consumo che servono concretamente a svolgere le attività principali.',
    esempio: 'Acquisto di quaderni, colori, attrezzature sportive, materiale didattico o toner per i corsi.',
  },
  {
    codice: 'A.2',
    sezione: 'A) Attività di interesse generale',
    label: 'A.2) Servizi (utenze, affitti, consulenze, assicurazioni)',
    spiegazione: 'Sono i soldi pagati a persone o aziende per servizi utili alle attività principali: luce, internet, polizza volontari o docenti esterni.',
    esempio: "Bolletta elettrica della sala attività, assicurazione obbligatoria dei volontari o fattura dell'insegnante.",
  },
  {
    codice: 'A.3',
    sezione: 'A) Attività di interesse generale',
    label: 'A.3) Godimento beni di terzi (noleggi, locazioni)',
    spiegazione: 'Sono i soldi spesi per affittare o noleggiare locali, furgoni o attrezzature che appartengono ad altri.',
    esempio: 'Affitto mensile dei locali operativi o noleggio giornaliero di un impianto audio per un evento.',
  },
  {
    codice: 'A.4',
    sezione: 'A) Attività di interesse generale',
    label: 'A.4) Personale',
    spiegazione: 'Sono gli stipendi e i contributi pagati ai lavoratori dipendenti assunti con contratto per le attività principali.',
    esempio: "Stipendio mensile e contributi previdenziali di un collaboratore assunto dall'associazione.",
  },
  {
    codice: 'A.5',
    sezione: 'A) Attività di interesse generale',
    label: 'A.5) Uscite diverse di gestione (inclusi rimborsi volontari Art. 17)',
    spiegazione: 'È la voce da usare quando si restituiscono soldi anticipati da un volontario o socio (treno, benzina, scontrini) o per piccole spese varie di attività.',
    esempio: 'Bonifico di 25 € a un volontario per rimborsare biglietto del treno e pranzo durante una trasferta.',
  },
  {
    codice: 'B.1',
    sezione: 'B) Attività diverse (Art. 6)',
    label: 'B.1) Materie prime e consumo (Att. diverse)',
    spiegazione: 'Sono i soldi spesi per comprare materiali o oggetti destinati solo alle attività secondarie (non a quelle principali).',
    esempio: 'Acquisto di magliette o bevande destinate al punto ristoro secondario.',
  },
  {
    codice: 'B.2',
    sezione: 'B) Attività diverse (Art. 6)',
    label: 'B.2) Servizi (Att. diverse)',
    spiegazione: 'Sono i soldi pagati per servizi esterni usati esclusivamente per le attività secondarie.',
    esempio: 'Spesa pagata al grafico per preparare le grafiche promozionali degli sponsor.',
  },
  {
    codice: 'B.3',
    sezione: 'B) Attività diverse (Art. 6)',
    label: 'B.3) Godimento beni di terzi e altre uscite (Att. diverse)',
    spiegazione: 'Uscite per noleggi, affitti o costi vari dedicati esclusivamente ad attività diverse/secondarie.',
    esempio: 'Noleggio di uno stand o attrezzatura usato solo per attività commerciale secondaria.',
  },
  {
    codice: 'C.1',
    sezione: 'C) Raccolte fondi (Art. 7)',
    label: 'C.1) Uscite per raccolte fondi abituali',
    spiegazione: "Sono le spese sostenute per organizzare le raccolte fondi fisse che si ripetono spesso durante l'anno.",
    esempio: 'Acquisto di volantini, salvadanai o materiali per il banchetto mensile fisso.',
  },
  {
    codice: 'C.2',
    sezione: 'C) Raccolte fondi (Art. 7)',
    label: 'C.2) Uscite per raccolte fondi occasionali',
    spiegazione: 'Sono i soldi spesi per preparare una singola festa, cena o lotteria occasionale di raccolta fondi.',
    esempio: 'Spesa del catering, affitto sala o SIAE per la cena annuale di beneficenza.',
  },
  {
    codice: 'D.1',
    sezione: 'D) Attività finanziarie e patrimoniali',
    label: 'D.1) Su rapporti bancari (commissioni, bolli bancari)',
    spiegazione: 'Sono i costi che la banca trattiene sul conto corrente o sulle carte, come commissioni dei bonifici e canone.',
    esempio: 'Addebito di 1 € per commissione bonifico o 5 € di canone mensile del conto.',
  },
  {
    codice: 'D.2',
    sezione: 'D) Attività finanziarie e patrimoniali',
    label: 'D.2) Oneri finanziari e gestione patrimoniale',
    spiegazione: 'Interessi passivi su finanziamenti o spese straordinarie legate a beni patrimoniali dell’ente.',
    esempio: 'Interessi passivi su prestito bancario o manutenzione straordinaria di immobile di proprietà.',
  },
  {
    codice: 'E.1',
    sezione: 'E) Supporto generale',
    label: 'E.1) Materie prime e consumo (Supporto generale)',
    spiegazione: 'Sono i soldi spesi per cancelleria o materiali di pulizia che servono a far funzionare la segreteria generale.',
    esempio: 'Risme di carta A4 per i verbali, penne, buste e detersivi per la sede.',
  },
  {
    codice: 'E.2',
    sezione: 'E) Supporto generale',
    label: 'E.2) Servizi (Supporto generale - banca, commercialista, software)',
    spiegazione: "Sono i soldi pagati per tenere in regola la segreteria e l'amministrazione di tutta l'associazione.",
    esempio: 'Fattura del commercialista, rinnovo casella PEC, firma digitale o software gestionale.',
  },
  {
    codice: 'E.5',
    sezione: 'E) Supporto generale',
    label: 'E.5) Altre uscite di supporto generale (imposte, tasse, bolli)',
    spiegazione: 'Sono le spese generali per tasse, marche da bollo su atti ufficiali o imposte non collegate a una singola attività.',
    esempio: 'Acquisto di marche da bollo da 16 € per registrare atti o pagamento tassa rifiuti della sede.',
  },
] as const;

// gestione degli eventi/turni
export interface EventoAssocia {
  id: string;
  titolo: string;
  data: string; // YYYY-MM-DD
  oraInizio: string; // HH:MM
  oraFine: string; // HH:MM
  luogo: string;
  postiDisponibili: number;
  stato: 'programmato' | 'in_corso' | 'concluso' | 'annullato';
  note?: string;
}

export interface TurnoEvento {
  id: string;
  eventoId: string;
  ruolo: string; // es. Accoglienza, Segreteria, Laboratorio, Presidio
  oraInizio: string; // HH:MM
  oraFine: string; // HH:MM
  volontariRichiesti: number;
  assegnatiIds: string[]; // ID soci/volontari assegnati
  presentiIds: string[]; // ID presenti confermati (check-in / foglio presenze)
  note?: string;
}

export type RuoloCarica =
  | 'Presidente'
  | 'Vice-Presidente'
  | 'Segretario'
  | 'Tesoriere'
  | 'Consigliere Direttivo'
  | 'Altro';

export interface CaricaAssociativa {
  id: string;
  socioId: string;
  ruolo: RuoloCarica;
  ruoloPersonalizzato?: string;
  dataInizio: string; // YYYY-MM-DD
  dataScadenza?: string; // YYYY-MM-DD
  attiva: boolean;
  protocolloNomina?: string;
  note?: string;
}

export type ModalitaLuogoRiunione = 'sede_sociale' | 'altra_sede' | 'videoconferenza';

export interface ConvocazioneAssemblea {
  id: string;
  protocollo: string;
  tipoAssemblea: 'Ordinaria' | 'Straordinaria';
  dataConvocazione: string; // YYYY-MM-DD
  primaData: string;
  primaOra: string;
  primaLuogo: string;
  primaModalitaLuogo?: ModalitaLuogoRiunione;
  primaDettaglioLuogo?: string;
  secondaData: string;
  secondaOra: string;
  secondaLuogo: string;
  secondaModalitaLuogo?: ModalitaLuogoRiunione;
  secondaDettaglioLuogo?: string;
  ordineDelGiorno: string;
  note?: string;
}

export interface VerbaleAssemblea {
  id: string;
  protocollo: string;
  convocazioneId?: string;
  numeroVerbale: string;
  dataSeduta: string;
  oraInizio: string;
  oraFine: string;
  luogo: string;
  convocazioneRiferimento: '1ª Convocazione' | '2ª Convocazione';
  presentiIds: string[];
  delegheCount?: number; // Art. 24 c.3 CTS (max 3 deleghe <= 500 soci, max 5 > 500)
  ordineDelGiorno: string;
  svolgimento: string;
  delibereSintesi: string;
  aggiornatoIl?: string;
}

export interface ConvocazioneConsiglio {
  id: string;
  protocollo: string;
  dataInvio: string;
  dataSeduta: string;
  oraSeduta: string;
  luogo: string;
  modalitaLuogo?: ModalitaLuogoRiunione;
  dettaglioLuogo?: string;
  tipoSeduta: 'Ordinaria' | 'Straordinaria';
  ordineDelGiorno: string;
  note?: string;
}

export interface DeliberaVerbale {
  id: string;
  protocollo?: string;
  numero: string;
  oggetto: string;
  testoDelibera: string;
  esito: 'approvata' | 'respinta' | 'rinviata';
  votiFavorevoli: number;
  votiContrari: number;
  astenuti: number;
}

export interface VerbaleConsiglio {
  id: string;
  protocollo: string;
  convocazioneId?: string;
  numeroVerbale: string;
  dataSeduta: string;
  oraInizio: string;
  oraFine: string;
  luogo: string;
  tipoSeduta: 'Ordinaria' | 'Straordinaria';
  presentiIds: string[];
  assentiIds: string[];
  ordineDelGiorno: string;
  discussione: string;
  delibere: DeliberaVerbale[];
}

export type CategoriaAttoPresidente =
  | 'lettera_intenti_proposta'
  | 'affidamento_incarico'
  | 'atto_nomina'
  | 'mandato_pagamento'
  | 'convenzione_terzi'
  | 'progetto_formativo';

export type DirezioneProgettoFormativo = 'da_terzi' | 'con_terzi' | 'vs_terzi';

export interface AttoPresidente {
  id: string;
  protocollo: string;
  organoEmittente?: OrganoEmittenteProtocollo;
  categoria: CategoriaAttoPresidente;
  dataAtto: string;
  titolo: string;
  controparte: string; // Professionista, consulente, ente o soggetto terzo
  cfPivaControparte?: string;
  importoEur?: number;
  scadenzaOrTermini?: string;
  direzioneProgetto?: DirezioneProgettoFormativo;
  dettagli: string;
  stato: 'bozza' | 'emesso' | 'in_corso' | 'chiuso';
}

export interface RigaFattura {
  descrizione: string;
  quantita: number;
  prezzoUnitario: number;
  aliquotaIvaPct: number; // es. 0 per esente/fuori campo, 22 per ordinario
}

export type TipoDocumentoFattura = 'fattura' | 'proforma' | 'nota_credito';

export interface FatturaTesoriere {
  id: string;
  tipoDocumento?: TipoDocumentoFattura; // default 'fattura' per retrocompatibilità Firestore
  protocollo?: string;
  organoEmittente?: OrganoEmittenteProtocollo;
  direzione: 'emessa_vs_terzi' | 'ricevuta_da_terzi';
  numeroFattura: string;
  dataEmissione: string;
  dataScadenza?: string;
  dataSaldoEffettivo?: string;
  proformaOrigineId?: string;
  numeroFatturaDefinitiva?: string;
  riferimentoFatturaStornataId?: string;
  soggettoTerzo: string;
  cfPivaTerzo?: string;
  codiceDestinatarioSdi?: string;
  pecTerzo?: string;
  righe: RigaFattura[];
  imponibile: number;
  ivaTotale: number;
  totaleDocumento: number;
  statoPagamento: 'da_pagare' | 'parzialmente_saldata' | 'pagata' | 'incassata' | 'annullata';
  registrataInPrimaNota?: boolean;
  rapportoId?: string; // Collegamento opzionale a Rapporto / Contratto / Progetto PA
  tirocinioId?: string; // Collegamento opzionale a Tirocinio (polizze, servizi o note dedicate)
  note?: string;
}

export type DirezioneProtocollo = 'entrata' | 'uscita' | 'interno';

export type CollezioneSorgenteAlbo =
  | 'albo_protocollo'
  | 'conv_assemblee'
  | 'verb_assemblee'
  | 'conv_consigli'
  | 'verb_consigli'
  | 'atti_presidente'
  | 'cariche'
  | 'rimborsi_spese'
  | 'fatture'
  | 'primanota'
  | 'accantonamenti_riserve'
  | 'documenti_statutari'
  | 'rapporti_istituzionali'
  | 'tirocini';

export type CategoriaDocumentoStatutario =
  | 'atto_costitutivo'
  | 'statuto'
  | 'nascita_associazione'
  | 'agenzia_entrate_inviato'
  | 'agenzia_entrate_ricevuto'
  | 'altro_atto_fondativo';

export interface DocumentoStatutario {
  id: string;
  titolo: string;
  categoria: CategoriaDocumentoStatutario;
  dataDocumento: string; // YYYY-MM-DD
  enteRiferimento?: string;
  numeroRiferimento?: string;
  protocollo?: string;
  acronimoProtocollo?: AcronimoProtocollo;
  note?: string;
  allegati: AllegatoDocumento[];
  creatoIl: string;
  aggiornatoIl?: string;
}

export interface VoceAlboAutonoma {
  id: string;
  protocollo: string;
  acronimo?: AcronimoProtocollo;
  data: string; // YYYY-MM-DD
  direzione: DirezioneProtocollo;
  tipologia: string;
  oggetto: string;
  soggettoRiferimento?: string;
  note?: string;
}

export interface VoceAlboProtocollo {
  id: string;
  protocollo: string;
  data: string;
  area:
    | 'Assemblea'
    | 'Consiglio Direttivo'
    | 'Presidenza'
    | 'Tesoreria'
    | 'Rimborsi Spese'
    | 'Prima Nota'
    | 'Riserve & Accantonamenti'
    | 'Cariche'
    | 'Costituzione & Statuto'
    | 'Rapporti & Contratti'
    | 'Tirocini'
    | 'Protocollo Generale';
  acronimo?: AcronimoProtocollo;
  tipologia: string;
  oggetto: string;
  soggettoRiferimento?: string;
  direzione?: DirezioneProtocollo;
  note?: string;
  sourceCollection: CollezioneSorgenteAlbo;
  sourceId: string;
  deliberaId?: string;
}

export type TipologiaSpesaRimborso =
  | 'viaggio_trasporto'
  | 'chilometrico_mezzo_proprio'
  | 'vitto_alloggio'
  | 'materiale_didattico_consumo'
  | 'postale_cancelleria'
  | 'altro_autorizzato';

export interface VoceSpesaRimborso {
  id: string;
  dataSpesa: string; // YYYY-MM-DD
  tipologia: TipologiaSpesaRimborso;
  descrizione: string;
  numeroDocumento?: string; // scontrino, ricevuta, fattura, tratta km/targa
  importo: number;
  modalitaGiustificazione: 'documentata' | 'autocertificata_art17_c4';
  // Campi analitici opzionali per rimborsi chilometrici (divieto forfait Art. 17 c.3 CTS)
  kmPercorsi?: number;
  tariffaKm?: number;
  tratta?: string;
  veicoloTarga?: string;
}

export type StatoRichiestaRimborso =
  | 'bozza'
  | 'presentata'
  | 'approvata'
  | 'liquidata'
  | 'respinta';

export interface RichiestaRimborsoSpese {
  id: string;
  protocollo: string;
  organoEmittente?: OrganoEmittenteProtocollo;
  socioId: string;
  qualificaRichiedente: 'volontario' | 'socio' | 'componente_organo_sociale';
  dataRichiesta: string; // YYYY-MM-DD
  attivitaOEventoRiferimento: string;
  eventoId?: string;
  deliberaAutorizzazioneRif?: string;
  vociSpesa: VoceSpesaRimborso[];
  totaleDocumentato: number;
  totaleAutocertificato: number;
  totaleRimborso: number;
  modalitaErogazionePreferita: 'bonifico' | 'cassa';
  ibanAccredito?: string;
  intestatarioConto?: string;
  stato: StatoRichiestaRimborso;
  dataApprovazione?: string;
  dataLiquidazione?: string;
  movimentoPrimaNotaId?: string;
  allegati: AllegatoDocumento[];
  note?: string;
}

export type CategoriaRapportoIstituzionale =
  | 'banca'
  | 'assicurazione'
  | 'ente_pubblico'
  | 'altra_associazione'
  | 'fornitore_servizio';

export interface ScaglioneCostoRapporto {
  id: string;
  descrizione: string; // es. "Eccedenza km (>15.000/anno)", "Tessera soci adulti", "Copie colore extra"
  sogliaDa?: number;
  sogliaA?: number;
  importoUnitario: number;
  unitaMisura: string; // es. "€/km", "€/tessera", "€/copia", "% POS", "€/mese"
}

export interface CapitoloBudgetRapporto {
  id: string;
  codice: string; // es. "CAP.1", "PERSONALE", "MATERIALI"
  descrizione: string;
  importoPrevisto: number;
}

export type StatoRapportoIstituzionale = 'attivo' | 'in_scadenza' | 'sospeso' | 'chiuso';

export interface RapportoIstituzionale {
  id: string;
  categoria: CategoriaRapportoIstituzionale;
  sottotipo: string; // es. "Conto Corrente APS", "Polizza Volontari Art. 18", "Convenzione Art. 56", "Noleggio Auto", "Carta Carburante", "Stampante", "Affiliazione / Tessere"
  denominazioneControparte: string; // Banca, Compagnia, Comune/Regione, Associazione Partner, Fornitore
  cfPivaControparte?: string;
  referenteContatto?: string; // Filiale / Agenzia / RUP / Referente + email/tel
  protocollo?: string;
  organoEmittente?: OrganoEmittenteProtocollo;
  oggetto: string;
  stato: StatoRapportoIstituzionale;
  dataInizio: string; // YYYY-MM-DD
  dataScadenza?: string; // YYYY-MM-DD
  preavvisoDisdettaGiorni?: number; // es. 30 / 60 gg prima scadenza
  periodicitaFissa?: 'nessuna' | 'mensile' | 'trimestrale' | 'semestrale' | 'annuale' | 'una_tantum';
  costoFissoEur?: number;
  franchigiaEur?: number;
  scaglioniVariabili?: ScaglioneCostoRapporto[];
  // Campi specifici Banche
  iban?: string;
  bicSwift?: string;
  filialeBanca?: string;
  ultimoAggiornamentoCaricheBanca?: string;
  // Campi specifici Assicurazioni
  numeroPolizza?: string;
  massimaleEur?: number;
  copertureAssicurative?: string; // Infortuni / Malattie / RCT Art. 18 / Eventi / RCA
  // Campi specifici Enti Pubblici & Altre Associazioni
  cupCodice?: string;
  cigCodice?: string;
  budgetTotaleEur?: number;
  capitoliBudget?: CapitoloBudgetRapporto[];
  prossimaScadenzaRendiconto?: string;
  rilevanteLegge124?: boolean; // Trasparenza contributi pubblici L. 124/2017 (>= 10.000 €/anno)
  ruoloPartner?: 'capofila' | 'partner' | 'affiliata' | 'committente' | 'fornitore';
  // Collegamenti interni gestionale
  deliberaCdRif?: string;
  accantonamentoId?: string;
  comunicazioniObbligatorie?: string;
  note?: string;
  allegati: AllegatoDocumento[];
  creatoIl: string;
  aggiornatoIl?: string;
}

// Sprint 22: Registro GDPR & Privacy semplificato (collezione Firestore: gdpr_registri)
export type TipologiaVoceGdpr = 'trattamento' | 'nomina' | 'richiesta_interessato';

export interface VoceRegistroGdpr {
  id: string;
  tipologia: TipologiaVoceGdpr;
  titolo: string; // es. "Libro Soci e Volontari", "Nomina Segretario", "Richiesta cancellazione"
  dataRiferimento: string; // YYYY-MM-DD
  stato: 'attivo' | 'aperto' | 'evaso' | 'archiviato';
  // Campi trattamento (Art. 30 GDPR)
  finalita?: string;
  baseGiuridica?: string; // es. "Art. 6.1.b contratto associativo", "Art. 6.1.c obbligo legale", "Art. 6.1.a consenso"
  categorieDati?: string;
  categorieDestinatari?: string;
  tempoConservazione?: string;
  misureSicurezza?: string;
  // Campi nomina / richiesta interessato
  soggettoCoinvolto?: string;
  ruoloOdiritto?: string; // es. "Incaricato trattamento", "Accesso Art. 15", "Cancellazione Art. 17"
  scadenzaRisposta?: string; // YYYY-MM-DD (30 gg per richieste Art. 12.3 GDPR)
  note?: string;
  creatoIl: string;
  aggiornatoIl?: string;
}

// Sprint 24: Bilancio Preventivo annuale Modello D RUNTS (collezione Firestore: preventivi_runts)
export interface PreventivoRunts {
  id: string;
  anno: string; // YYYY
  entratePreviste: Record<string, number>;
  uscitePreviste: Record<string, number>;
  note?: string;
  aggiornatoIl?: string;
}

// Dati sociali e anagrafica ente (collezione Firestore: anagrafica_ente, doc: profilo_principale)
export interface AnagraficaEnte {
  id: string;
  denominazione: string;
  iscrittaRunts: boolean;
  numeroRepertorioRunts?: string;
  codiceFiscale: string;
  partitaIva?: string;
  indirizzoSedeLegale: string;
  capSedeLegale: string;
  comuneSedeLegale: string;
  provinciaSedeLegale: string;
  email?: string;
  telefono?: string;
  pec?: string;
  // Firma riutilizzabile Presidente / Legale Rappresentante (solo uso interno; non sostituisce FEQ AgID)
  nomeCognomePresidente?: string;
  qualificaFirmatario?: string;
  firmaGraficaDataUrl?: string;
  applicaFirmaSuPdf?: boolean;
  mostraDicituraFeq?: boolean;
  // Gestione esercizi chiusi/approvati e soglie L. 104/2024
  eserciziChiusi?: string[];
  haPersonalitaGiuridica?: boolean;
  dipendentiMediAnno?: number;
  regimeFiscaleXml?: string; // es. RF01 (ordinario) o RF19 (forfettario)
  aggiornatoIl?: string;
  aggiornatoDa?: string;
}

// Richiesta #71: Tirocini curriculari (D.M. 142/1998) ed extracurriculari (L.R. Puglia 26/2023)
export type TipoTirocinio = 'curriculare' | 'extracurriculare';

export type StatoTirocinio =
  | 'bozza'
  | 'in_attivazione'
  | 'attivo'
  | 'sospeso'
  | 'concluso'
  | 'interrotto';

export type FasciaDurataTirocinio =
  | 'ordinario' // min 2 mesi, max 6 mesi (proroghe incluse)
  | 'stagionale' // min 1 mese, max 6 mesi
  | 'svantaggiato' // fino a 12 mesi (L. 381/1991 o soggetti svantaggiati)
  | 'disabilita'; // fino a 24 mesi (con validazione servizi competenti)

export interface SoggettoPromotoreTirocinio {
  denominazione: string;
  tipologia: 'universita' | 'scuola_its' | 'ente_accreditato' | 'cpi_arlpal' | 'altro';
  cfPiva?: string;
  sede?: string;
  referenteNome?: string;
  referenteEmail?: string;
  referenteTelefono?: string;
  pec?: string;
}

export interface TutorOspitanteTirocinio {
  caricaId?: string;
  socioId?: string;
  nomeCognome: string;
  ruoloCarica: string; // es. Presidente, Consigliere Direttivo
  competenze: string; // Requisito obbligatorio di qualificazione coerente col PFO/PFI
  email?: string;
  telefono?: string;
}

export interface PolizzaTirocinio {
  inailPosizione?: string;
  inailCarico?: 'promotore' | 'ospitante';
  rctCompagnia?: string;
  rctNumeroPolizza?: string;
  rctScadenza?: string; // YYYY-MM-DD
  rctCarico?: 'promotore' | 'ospitante';
}

export interface ConvenzioneTirocinio {
  numeroRiferimento?: string;
  dataStipula?: string; // YYYY-MM-DD
  dataScadenza?: string; // YYYY-MM-DD
  testoEditato: string;
  personalizzata: boolean;
  ultimoAggiornamento?: string;
}

export interface Tirocinio {
  id: string;
  protocollo?: string;
  organoEmittente?: OrganoEmittenteProtocollo;
  tipo: TipoTirocinio;
  stato: StatoTirocinio;
  fasciaDurata: FasciaDurataTirocinio;
  // Anagrafica tirocinante
  nomeTirocinante: string;
  cognomeTirocinante: string;
  codiceFiscaleTirocinante: string;
  dataNascita?: string; // YYYY-MM-DD
  emailTirocinante?: string;
  telefonoTirocinante?: string;
  minorenne?: boolean;
  tutoreLegaleMinore?: string;
  socioIdCollegato?: string; // Eventuale collegamento anagrafico (bloccato se volontario attivo su tirocinio indennizzato)
  // Ente formativo / Soggetto promotore
  promotore: SoggettoPromotoreTirocinio;
  // Tutor aziendale / ospitante (Presidente o membro CD)
  tutorOspitante: TutorOspitanteTirocinio;
  tutorPromotoreNome?: string;
  tutorPromotoreContatti?: string;
  // Durata, orario e sede
  dataInizio: string; // YYYY-MM-DD
  dataFine: string; // YYYY-MM-DD
  sedeSvolgimento?: string;
  oreSettimanali: number;
  oreCcnlSettimanali?: number; // Default 40h per calcolo soglia 70% indennità ridotta Puglia
  monteOreTotale?: number;
  // Indennità (obbligatoria su extracurriculare L.R. Puglia 26/2023)
  indennitaMensileEur: number;
  rimborsoSpesePrevisto?: boolean;
  // Obblighi normativi & sicurezza
  polizza: PolizzaTirocinio;
  unilavInviato?: boolean; // Obbligatorio preventivo per extracurriculari
  unilavCodice?: string;
  unilavData?: string; // YYYY-MM-DD
  sicurezza81FormazioneOk?: boolean; // D.Lgs. 81/2008
  divietoSostituzioneConfermato?: boolean; // Non sostituisce lavoratori in ferie/malattia/picchi
  confermaCurriculareZeroVolontari?: boolean; // Policy A: presa d'atto esplicita su curriculare gratuito con 0 volontari
  rispettoLegge68?: boolean; // Ove applicabile
  // Obiettivi formativi PFO / PFI
  areaAttivita?: string;
  obiettiviFormativi?: string;
  attivitaPreviste?: string;
  // Convenzione editabile & collegamenti
  convenzione: ConvenzioneTirocinio;
  rapportoId?: string; // Collegamento opzionale a Rapporti & Contratti
  note?: string;
  creatoIl: string;
  aggiornatoIl?: string;
}