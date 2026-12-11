export interface BrandConfig {
  nomeApp: string;
  nomeEnte: string;
  codiceFiscaleEnte: string;
  sottotitolo: string;
  logoUrl: string;
  colorePrimarioHex: string;
  coloreSecondarioHex: string;
  coloreAccentoHex: string;
}

export const BRAND: BrandConfig = {
  nomeApp: 'E2S gestionale',
  nomeEnte: 'easy2speak APS',
  codiceFiscaleEnte: '',
  sottotitolo: 'Soci · Prima Nota · Eventi · RUNTS',
  logoUrl: '/logo.png',
  colorePrimarioHex: '#012169',
  coloreSecondarioHex: '#ffdc00',
  coloreAccentoHex: '#c8102e',
};