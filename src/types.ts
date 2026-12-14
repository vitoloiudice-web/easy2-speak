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
  note?: string;
}

export interface AllegatoDocumento {
  id: string;
  allegatoDocId: string;
  nomeFile: string;
  estensione: string;
  mimeType: string;
  dimensioneByte: number;
  caricatoIl: string; // ISO string
}

export type CanaleContabile = 'cassa' | 'banca';
export type TipoMovimento = 'entrata' | 'uscita';

export interface MovimentoPrimaNota {
  id: string;
  data: string; // YYYY-MM-DD
  tipo: TipoMovimento;
  canale: CanaleContabile;
  importo: number;
  descrizione: string;
  categoriaRunts: string; // Mappatura su Modello D RUNTS
  socioId?: string; // Collegamento opzionale al socio (es. quota o erogazione)
  numeroRicevuta?: string;
  allegati?: AllegatoDocumento[];
  richiestaRimborsoId?: string;
}

// Voci ufficiali Rendiconto per Cassa (Modello D - D.M. 05/03/2020)
export const VOCI_RUNTS_ENTRATE = [
  { codice: 'A.1', sezione: 'A) Attività di interesse generale', label: 'A.1) Entrate da quote associative e apporti dei fondatori' },
  { codice: 'A.2', sezione: 'A) Attività di interesse generale', label: 'A.2) Entrate dagli associati per attività mutuali' },
  { codice: 'A.3', sezione: 'A) Attività di interesse generale', label: 'A.3) Entrate per prestazioni e cessioni ad associati e fondatori' },
  { codice: 'A.4', sezione: 'A) Attività di interesse generale', label: 'A.4) Erogazioni liberali (Art. 83 CTS)' },
  { codice: 'A.5', sezione: 'A) Attività di interesse generale', label: 'A.5) Entrate del 5 per mille' },
  { codice: 'A.6', sezione: 'A) Attività di interesse generale', label: 'A.6) Contributi da soggetti privati' },
  { codice: 'A.7', sezione: 'A) Attività di interesse generale', label: 'A.7) Entrate per prestazioni e cessioni a terzi' },
  { codice: 'A.8', sezione: 'A) Attività di interesse generale', label: 'A.8) Contributi da enti pubblici' },
  { codice: 'A.10', sezione: 'A) Attività di interesse generale', label: 'A.10) Altre entrate da attività di interesse generale' },
  { codice: 'B.1', sezione: 'B) Attività diverse (Art. 6)', label: 'B.1) Entrate per prestazioni e cessioni ad associati (Att. diverse)' },
  { codice: 'B.2', sezione: 'B) Attività diverse (Art. 6)', label: 'B.2) Entrate per prestazioni e cessioni a terzi (Att. diverse)' },
  { codice: 'C.1', sezione: 'C) Raccolte fondi (Art. 7)', label: 'C.1) Entrate da raccolte fondi abituali' },
  { codice: 'C.2', sezione: 'C) Raccolte fondi (Art. 7)', label: 'C.2) Entrate da raccolte fondi occasionali' },
  { codice: 'D.1', sezione: 'D) Attività finanziarie e patrimoniali', label: 'D.1) Da rapporti bancari (interessi attivi)' },
  { codice: 'E.1', sezione: 'E) Supporto generale', label: 'E.1) Entrate da distacco del personale / Altre entrate supporto' },
] as const;

export const VOCI_RUNTS_USCITE = [
  { codice: 'A.1', sezione: 'A) Attività di interesse generale', label: 'A.1) Materie prime, sussidiarie, di consumo e di merci' },
  { codice: 'A.2', sezione: 'A) Attività di interesse generale', label: 'A.2) Servizi (utenze, affitti, consulenze, assicurazioni)' },
  { codice: 'A.3', sezione: 'A) Attività di interesse generale', label: 'A.3) Godimento beni di terzi (noleggi, locazioni)' },
  { codice: 'A.4', sezione: 'A) Attività di interesse generale', label: 'A.4) Personale' },
  { codice: 'A.5', sezione: 'A) Attività di interesse generale', label: 'A.5) Uscite diverse di gestione (inclusi rimborsi volontari Art. 17)' },
  { codice: 'B.1', sezione: 'B) Attività diverse (Art. 6)', label: 'B.1) Materie prime e consumo (Att. diverse)' },
  { codice: 'B.2', sezione: 'B) Attività diverse (Art. 6)', label: 'B.2) Servizi (Att. diverse)' },
  { codice: 'C.1', sezione: 'C) Raccolte fondi (Art. 7)', label: 'C.1) Uscite per raccolte fondi abituali' },
  { codice: 'C.2', sezione: 'C) Raccolte fondi (Art. 7)', label: 'C.2) Uscite per raccolte fondi occasionali' },
  { codice: 'D.1', sezione: 'D) Attività finanziarie e patrimoniali', label: 'D.1) Su rapporti bancari (commissioni, bolli bancari)' },
  { codice: 'E.1', sezione: 'E) Supporto generale', label: 'E.1) Materie prime e consumo (Supporto generale)' },
  { codice: 'E.2', sezione: 'E) Supporto generale', label: 'E.2) Servizi (Supporto generale - banca, commercialista, software)' },
  { codice: 'E.5', sezione: 'E) Supporto generale', label: 'E.5) Altre uscite di supporto generale (imposte, tasse, bolli)' },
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
  ordineDelGiorno: string;
  svolgimento: string;
  delibereSintesi: string;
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

export interface FatturaTesoriere {
  id: string;
  direzione: 'emessa_vs_terzi' | 'ricevuta_da_terzi';
  numeroFattura: string;
  dataEmissione: string;
  dataScadenza?: string;
  soggettoTerzo: string;
  cfPivaTerzo?: string;
  codiceDestinatarioSdi?: string;
  pecTerzo?: string;
  righe: RigaFattura[];
  imponibile: number;
  ivaTotale: number;
  totaleDocumento: number;
  statoPagamento: 'da_pagare' | 'pagata' | 'incassata';
  registrataInPrimaNota?: boolean;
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
  | 'cariche';

export interface VoceAlboAutonoma {
  id: string;
  protocollo: string;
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
  area: 'Assemblea' | 'Consiglio Direttivo' | 'Presidenza' | 'Cariche' | 'Protocollo Generale';
  tipologia: string;
  oggetto: string;
  soggettoRiferimento?: string;
  direzione?: DirezioneProtocollo;
  note?: string;
  sourceCollection: CollezioneSorgenteAlbo;
  sourceId: string;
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