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