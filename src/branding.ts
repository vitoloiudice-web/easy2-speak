export interface BrandConfig {
  nomeApp: string;
  nomeEnte: string;
  codiceFiscaleEnte: string;
  sottotitolo: string;
  logoUrl: string;
  colorePrimarioHex: string;
  coloreSecondarioHex: string;
  coloreAccentoHex: string;
  coloreLogoBluHex: string;
  coloreLogoGialloHex: string;
}

export const BRAND: BrandConfig = {
  nomeApp: 'E2S gestionale',
  nomeEnte: 'Easy2Speak APS',
  codiceFiscaleEnte: '',
  sottotitolo: 'Soci · Prima Nota · Eventi · RUNTS',
  logoUrl: '/logo.png',
  colorePrimarioHex: '#1E3A6D',
  coloreSecondarioHex: '#C69214',
  coloreAccentoHex: '#A62639',
  coloreLogoBluHex: '#012169',
  coloreLogoGialloHex: '#FFDC00',
};