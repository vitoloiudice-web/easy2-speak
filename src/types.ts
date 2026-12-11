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

//gestione degli eventi/turni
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