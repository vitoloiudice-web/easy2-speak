import { type ConvocazioneAssemblea, type ConvocazioneConsiglio } from '../types';

export function normalizzaTelefonoWhatsApp(telefono?: string): string {
  let tel = (telefono || '').replace(/[^0-9]/g, '');
  if (!tel) return '';
  if (tel.startsWith('00')) {
    tel = tel.slice(2);
  }
  if (tel.length === 10 && tel.startsWith('3')) {
    tel = '39' + tel;
  }
  return tel;
}

export function formatDataItaliana(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function buildTitoloCorpoAssemblea(
  conv: ConvocazioneAssemblea,
  sessione: '1' | '2'
): { titolo: string; corpo: string } {
  const data = formatDataItaliana(sessione === '1' ? conv.primaData : conv.secondaData);
  const ora = sessione === '1' ? conv.primaOra : conv.secondaOra;
  const luogo = sessione === '1' ? conv.primaLuogo : conv.secondaLuogo;
  const labelConv = sessione === '1' ? "1'" : "2'";

  return {
    titolo: 'Convocazione Assemblea dei Soci',
    corpo:
      `È convocata in ${labelConv} convocazione l'Assemblea dei Soci per discutere il seguente ordine del giorno: ${conv.ordineDelGiorno}. ` +
      `L'Assemblea si terrà in data ${data}${ora ? ` alle ore ${ora}` : ''} presso ${luogo}.\n` +
      `Il Socio è pregato di comunicare l'eventuale impossibilità a partecipare e delegare altro Socio partecipante ai fini della validità dell'Assemblea e del voto.`,
  };
}

export function buildTitoloCorpoConsiglio(
  conv: ConvocazioneConsiglio
): { titolo: string; corpo: string } {
  const data = formatDataItaliana(conv.dataSeduta);

  return {
    titolo: 'Convocazione Consiglio Direttivo',
    corpo:
      `È convocato il Consiglio Direttivo per discutere il seguente ordine del giorno: ${conv.ordineDelGiorno} ` +
      `che si terrà in data ${data}${conv.oraSeduta ? ` alle ore ${conv.oraSeduta}` : ''} presso ${conv.luogo}.\n` +
      `Il Consigliere è pregato di comunicare l'eventuale impossibilità a partecipare e delegare altro Consigliere partecipante ai fini della validità della convocazione e del voto.`,
  };
}

export function componiMessaggioWhatsApp(titolo: string, corpo: string): string {
  const t = titolo.trim().replace(/^\*+|\*+$/g, '');
  const c = corpo.trim();
  if (t && c) return `*${t}*\n\n${c}`;
  if (t) return `*${t}*`;
  return c;
}

export function buildWhatsAppUrl(telefonoNormalizzato: string, messaggio: string): string {
  const encoded = encodeURIComponent(messaggio);
  return telefonoNormalizzato
    ? `https://wa.me/${telefonoNormalizzato}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
