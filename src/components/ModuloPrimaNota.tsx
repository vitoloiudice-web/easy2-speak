import { useState, useMemo } from 'react';
import { collection, addDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  ACCEPT_ATTRIBUTO_INPUT,
  validaFileGiustificativo,
  salvaGiustificativoFirestore,
  apriScaricaGiustificativo,
  eliminaGiustificativoFirestore,
  formatDimensioneFile,
} from '../utils/allegatiStorage';
import {
  type MovimentoPrimaNota,
  type Socio,
  type CanaleContabile,
  type TipoMovimento,
  type AllegatoDocumento,
  VOCI_RUNTS_ENTRATE,
  VOCI_RUNTS_USCITE
} from '../types';
import {
  PlusCircle, ArrowUpRight, ArrowDownLeft, Landmark,
  Banknote, Download, Trash2, Filter, Paperclip, Upload, X, ExternalLink
} from 'lucide-react';

interface Props {
  movimenti: MovimentoPrimaNota[];
  soci: Socio[];
}

export default function ModuloPrimaNota({ movimenti, soci }: Props) {
  const oggi = new Date().toISOString().split('T')[0];
  const annoCorrente = String(new Date().getFullYear());

  const [annoFiltro, setAnnoFiltro] = useState<string>(annoCorrente);
  const [canaleFiltro, setCanaleFiltro] = useState<'tutti' | CanaleContabile>('tutti');
  const [tipoFiltro, setTipoFiltro] = useState<'tutti' | TipoMovimento>('tutti');

  // Form nuovo movimento
  const [data, setData] = useState(oggi);
  const [tipo, setTipo] = useState<TipoMovimento>('entrata');
  const [canale, setCanale] = useState<CanaleContabile>('banca');
  const [importo, setImporto] = useState('');
  const [descrizione, setDescrizione] = useState('');
  const [categoriaRunts, setCategoriaRunts] = useState<string>(VOCI_RUNTS_ENTRATE[0].codice);
  const [socioId, setSocioId] = useState<string>('');
  const [numeroRicevuta, setNumeroRicevuta] = useState<string>('');
  const [fileSelezionati, setFileSelezionati] = useState<File[]>([]);
  const [salvataggioInCorso, setSalvataggioInCorso] = useState(false);

  const isRimborsoSocio = tipo === 'uscita' && categoriaRunts === 'A.5' && Boolean(socioId);

  const handleCambioTipo = (nuovoTipo: TipoMovimento) => {
    setTipo(nuovoTipo);
    setCategoriaRunts(
      nuovoTipo === 'entrata' ? VOCI_RUNTS_ENTRATE[0].codice : VOCI_RUNTS_USCITE[1].codice
    );
  };

  const handleAggiungiFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const validi: File[] = [];
    for (const f of files) {
      const check = validaFileGiustificativo(f);
      if (!check.valido) {
        alert(check.errore);
      } else {
        validi.push(f);
      }
    }
    setFileSelezionati((prev) => [...prev, ...validi]);
    e.target.value = '';
  };

  const rimuoviFileSelezionato = (idx: number) => {
    setFileSelezionati((prev) => prev.filter((_, i) => i !== idx));
  };

  const registraMovimento = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(importo.replace(',', '.'));
    if (isNaN(val) || val <= 0) {
      alert('Inserisci un importo valido superiore a zero.');
      return;
    }

    if (isRimborsoSocio && fileSelezionati.length === 0) {
      alert(
        'Per i rimborsi spese sostenute dai soci (voce A.5) è necessario allegare il giustificativo di spesa (jpg, jpeg, png, txt, doc, docx, xls, xlsx, vcf, pdf).'
      );
      return;
    }

    setSalvataggioInCorso(true);
    try {
      const allegatiCaricati: AllegatoDocumento[] =
        fileSelezionati.length > 0
          ? await Promise.all(
              fileSelezionati.map((f) => salvaGiustificativoFirestore(f, 'primanota'))
            )
          : [];

      await addDoc(collection(db, 'primanota'), {
        data,
        tipo,
        canale,
        importo: Number(val.toFixed(2)),
        descrizione: descrizione.trim(),
        categoriaRunts,
        socioId: socioId || null,
        numeroRicevuta: numeroRicevuta.trim() || null,
        allegati: allegatiCaricati,
      });

      setImporto('');
      setDescrizione('');
      setNumeroRicevuta('');
      setSocioId('');
      setFileSelezionati([]);
    } catch (err: any) {
      alert(err?.message || 'Errore durante il salvataggio del movimento o dei giustificativi.');
    } finally {
      setSalvataggioInCorso(false);
    }
  };

  const eliminaMovimento = async (m: MovimentoPrimaNota) => {
    if (window.confirm(`Eliminare la registrazione "${m.descrizione}" di € ${m.importo.toFixed(2)}?`)) {
      if (m.allegati?.length && !m.richiestaRimborsoId) {
        await Promise.all(m.allegati.map((a) => eliminaGiustificativoFirestore(a.allegatoDocId)));
      }
      await deleteDoc(doc(db, 'primanota', m.id));
    }
  };

  // Calcolo saldi complessivi (storico totale per coerenza di cassa/banca reale)
  const saldi = useMemo(() => {
    let cassa = 0;
    let banca = 0;
    movimenti.forEach((m) => {
      const segno = m.tipo === 'entrata' ? 1 : -1;
      if (m.canale === 'cassa') cassa += segno * m.importo;
      if (m.canale === 'banca') banca += segno * m.importo;
    });
    return {
      cassa: Number(cassa.toFixed(2)),
      banca: Number(banca.toFixed(2)),
      totale: Number((cassa + banca).toFixed(2))
    };
  }, [movimenti]);

  // Lista filtrata e ordinata cronologicamente (dal più recente)
  const movimentiFiltrati = useMemo(() => {
    return [...movimenti]
      .filter((m) => {
        if (annoFiltro !== 'tutti' && !m.data.startsWith(annoFiltro)) return false;
        if (canaleFiltro !== 'tutti' && m.canale !== canaleFiltro) return false;
        if (tipoFiltro !== 'tutti' && m.tipo !== tipoFiltro) return false;
        return true;
      })
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [movimenti, annoFiltro, canaleFiltro, tipoFiltro]);

  const getLabelRunts = (tipoMov: TipoMovimento, codice: string) => {
    const elenco = tipoMov === 'entrata' ? VOCI_RUNTS_ENTRATE : VOCI_RUNTS_USCITE;
    return elenco.find((v) => v.codice === codice)?.label || codice;
  };

  const getNomeSocio = (id?: string) => {
    if (!id) return null;
    const s = soci.find((item) => item.id === id);
    return s ? `${s.cognome} ${s.nome} (#${s.numeroTessera})` : null;
  };

  const esportaPrimaNotaCSV = () => {
    const headers = ['Data', 'Tipo', 'Canale', 'Importo', 'Descrizione', 'Voce RUNTS', 'Socio', 'N. Ricevuta', 'Allegati'];
    const rows = movimentiFiltrati.map((m) => [
      m.data,
      m.tipo.toUpperCase(),
      m.canale.toUpperCase(),
      m.importo.toFixed(2).replace('.', ','),
      m.descrizione,
      getLabelRunts(m.tipo, m.categoriaRunts),
      getNomeSocio(m.socioId) || '',
      m.numeroRicevuta || '',
      (m.allegati || []).map((a) => a.nomeFile).join(' | ')
    ].map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'));

    const csv = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prima_nota_${annoFiltro}_${oggi}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatEuro = (n: number) =>
    new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n);

  return (
    <div className="space-y-5">
      {/* KPI SALDI CASSA / BANCA / TOTALE */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold uppercase text-slate-500">Saldo Cassa Contanti</div>
            <div className={`text-2xl font-bold mt-1 ${saldi.cassa >= 0 ? 'text-slate-800' : 'text-red-600'}`}>
              {formatEuro(saldi.cassa)}
            </div>
          </div>
          <div className="p-3 bg-amber-50 text-amber-600 rounded-lg">
            <Banknote className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold uppercase text-slate-500">Saldo Conto Banca</div>
            <div className={`text-2xl font-bold mt-1 ${saldi.banca >= 0 ? 'text-blue-900' : 'text-red-600'}`}>
              {formatEuro(saldi.banca)}
            </div>
          </div>
          <div className="p-3 bg-blue-50 text-blue-800 rounded-lg">
            <Landmark className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-slate-900 text-white p-4 rounded-xl flex items-center justify-between">
          <div>
            <div className="text-xs font-bold uppercase text-slate-400">Disponibilità Liquida Totale</div>
            <div className="text-2xl font-bold mt-1">{formatEuro(saldi.totale)}</div>
          </div>
        </div>
      </div>

      {/* FORM REGISTRAZIONE RAPIDA MOVIMENTO */}
      <form onSubmit={registraMovimento} className="bg-white p-4 md:p-5 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="font-bold text-sm uppercase text-slate-700 flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-blue-800" /> Registra Movimento in Prima Nota
          </h3>
          <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => handleCambioTipo('entrata')}
              className={`px-3 py-1 rounded-md text-xs font-bold transition ${
                tipo === 'entrata' ? 'bg-emerald-600 text-white' : 'text-slate-600'
              }`}
            >
              + ENTRATA
            </button>
            <button
              type="button"
              onClick={() => handleCambioTipo('uscita')}
              className={`px-3 py-1 rounded-md text-xs font-bold transition ${
                tipo === 'uscita' ? 'bg-red-600 text-white' : 'text-slate-600'
              }`}
            >
              - USCITA
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Data *</label>
            <input
              type="date"
              required
              value={data}
              onChange={(e) => setData(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Canale *</label>
            <select
              value={canale}
              onChange={(e) => setCanale(e.target.value as CanaleContabile)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="banca">Banca / Bonifico / POS</option>
              <option value="cassa">Cassa Contanti</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Importo (€) *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="0.00"
              value={importo}
              onChange={(e) => setImporto(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">N. Ricevuta / Rif.</label>
            <input
              type="text"
              placeholder="es. RIC-01/2026"
              value={numeroRicevuta}
              onChange={(e) => setNumeroRicevuta(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-600 mb-1">Voce Rendiconto Modello D RUNTS *</label>
            <select
              value={categoriaRunts}
              onChange={(e) => setCategoriaRunts(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {(tipo === 'entrata' ? VOCI_RUNTS_ENTRATE : VOCI_RUNTS_USCITE).map((v) => (
                <option key={v.codice} value={v.codice}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Associa Socio (Opzionale)</label>
            <select
              value={socioId}
              onChange={(e) => setSocioId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- Nessun socio --</option>
              {[...soci]
                .sort((a, b) => a.cognome.localeCompare(b.cognome))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.cognome} {s.nome} (#{s.numeroTessera})
                  </option>
                ))}
            </select>
          </div>
        </div>

        {/* ALLEGATI GIUSTIFICATIVI */}
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-slate-600" />
                Allegati Giustificativi{' '}
                {isRimborsoSocio ? (
                  <span className="text-red-600">* (Obbligatori per rimborso spese socio Art. 17 CTS)</span>
                ) : (
                  <span className="text-slate-400 font-normal">(Opzionali)</span>
                )}
              </div>
              <div className="text-[11px] text-slate-500">
                Formati ammessi: jpg, jpeg, png (ottimizzati in automatico), txt, doc, docx, xls, xlsx, vcf, pdf (max 700 KB).
              </div>
            </div>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Allega Giustificativo
              <input
                type="file"
                multiple
                accept={ACCEPT_ATTRIBUTO_INPUT}
                onChange={handleAggiungiFiles}
                className="hidden"
              />
            </label>
          </div>

          {fileSelezionati.length > 0 && (
            <div className="space-y-1">
              {fileSelezionati.map((f, i) => (
                <div
                  key={`${f.name}_${i}`}
                  className="flex items-center justify-between bg-white px-2.5 py-1 rounded border border-slate-200 text-xs"
                >
                  <span className="truncate font-medium text-slate-800">
                    {f.name}{' '}
                    <span className="text-slate-400 font-normal">({formatDimensioneFile(f.size)})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => rimuoviFileSelezionato(i)}
                    className="text-red-600 hover:bg-red-50 p-1 rounded"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col md:flex-row gap-3 items-end">
          <div className="flex-1 w-full">
            <label className="block text-xs font-bold text-slate-600 mb-1">Causale / Descrizione *</label>
            <input
              type="text"
              required
              placeholder="es. Quota associativa 2026 / Acquisto materiale didattico / Erogazione liberale"
              value={descrizione}
              onChange={(e) => setDescrizione(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={salvataggioInCorso}
            className="w-full md:w-auto px-6 py-2 bg-blue-900 hover:bg-blue-800 text-white font-semibold rounded-lg text-sm transition disabled:opacity-60"
          >
            {salvataggioInCorso ? 'Compressione e salvataggio...' : 'Salva Movimento'}
          </button>
        </div>
      </form>

      {/* FILTRI E EXPORT */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={annoFiltro}
            onChange={(e) => setAnnoFiltro(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
          >
            <option value={annoCorrente}>Anno {annoCorrente}</option>
            <option value={String(Number(annoCorrente) - 1)}>Anno {Number(annoCorrente) - 1}</option>
            <option value="tutti">Tutti gli anni</option>
          </select>

          <select
            value={canaleFiltro}
            onChange={(e) => setCanaleFiltro(e.target.value as any)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
          >
            <option value="tutti">Cassa + Banca</option>
            <option value="banca">Solo Banca</option>
            <option value="cassa">Solo Cassa</option>
          </select>

          <select
            value={tipoFiltro}
            onChange={(e) => setTipoFiltro(e.target.value as any)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
          >
            <option value="tutti">Entrate e Uscite</option>
            <option value="entrata">Solo Entrate</option>
            <option value="uscita">Solo Uscite</option>
          </select>
        </div>

        <button
          onClick={esportaPrimaNotaCSV}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg font-medium text-slate-700"
        >
          <Download className="w-4 h-4" /> Esporta CSV
        </button>
      </div>

      {/* REGISTRO MOVIMENTI */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase">
                <th className="py-3 px-4 font-bold">Data</th>
                <th className="py-3 px-4 font-bold">Canale</th>
                <th className="py-3 px-4 font-bold">Descrizione, Voce RUNTS & Allegati</th>
                <th className="py-3 px-4 font-bold text-right">Importo</th>
                <th className="py-3 px-4 font-bold text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {movimentiFiltrati.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Nessun movimento registrato per i filtri selezionati.
                  </td>
                </tr>
              ) : (
                movimentiFiltrati.map((m) => {
                  const nomeSocio = getNomeSocio(m.socioId);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{m.data}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold uppercase ${
                            m.canale === 'banca'
                              ? 'bg-blue-50 text-blue-800'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {m.canale}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{m.descrizione}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono font-bold text-slate-700">[{m.categoriaRunts}]</span>{' '}
                          {getLabelRunts(m.tipo, m.categoriaRunts).split(') ')[1]}
                        </div>
                        {(nomeSocio || m.numeroRicevuta) && (
                          <div className="text-[11px] text-blue-700 mt-0.5">
                            {nomeSocio && `Socio: ${nomeSocio} `}
                            {m.numeroRicevuta && `· Rif: ${m.numeroRicevuta}`}
                          </div>
                        )}
                        {m.allegati && m.allegati.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            {m.allegati.map((a) => (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => apriScaricaGiustificativo(a)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer"
                              >
                                <Paperclip className="w-3 h-3" />
                                <span>{a.nomeFile}</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold whitespace-nowrap ${
                          m.tipo === 'entrata' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {m.tipo === 'entrata' ? (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                          {m.tipo === 'entrata' ? '+' : '-'} {formatEuro(m.importo)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => eliminaMovimento(m)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                          title="Elimina movimento"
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
      </div>
    </div>
  );
}