import React, { useEffect, useRef, useState } from 'react';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { Building2, CheckCircle2, Eraser, PenTool, Save, ShieldAlert, Trash2, Upload, X } from 'lucide-react';
import { db } from '../firebase';
import { BRAND } from '../branding';
import { type AnagraficaEnte } from '../types';
import { formatDenominazioneEnte, formatIndirizzoSedeLegale } from '../utils/stampa';
import { useDialog } from './DialogProvider';
import { annoLocale } from '../utils/date';
import { HeaderCardInfo } from './ui/CardComprimibileInfo';

export const ANAGRAFICA_ENTE_DOC_ID = 'profilo_principale';

interface Props {
  aperto: boolean;
  anagrafica: AnagraficaEnte | null;
  onChiudi: () => void;
}

export default function ModaleAnagraficaEnte({ aperto, anagrafica, onChiudi }: Props) {
  const { conferma, notifica } = useDialog();

  const [denominazione, setDenominazione] = useState(BRAND.nomeEnte);
  const [iscrittaRunts, setIscrittaRunts] = useState(false);
  const [numeroRepertorioRunts, setNumeroRepertorioRunts] = useState('');
  const [codiceFiscale, setCodiceFiscale] = useState('');
  const [partitaIva, setPartitaIva] = useState('');
  const [indirizzoSedeLegale, setIndirizzoSedeLegale] = useState('');
  const [capSedeLegale, setCapSedeLegale] = useState('');
  const [comuneSedeLegale, setComuneSedeLegale] = useState('');
  const [provinciaSedeLegale, setProvinciaSedeLegale] = useState('');
  const [email, setEmail] = useState('');
  const [telefono, setTelefono] = useState('');
  const [pec, setPec] = useState('');
  const [nomeCognomePresidente, setNomeCognomePresidente] = useState('');
  const [qualificaFirmatario, setQualificaFirmatario] = useState('Il Presidente / Legale Rappresentante');
  const [firmaGraficaDataUrl, setFirmaGraficaDataUrl] = useState('');
  const [applicaFirmaSuPdf, setApplicaFirmaSuPdf] = useState(false);
  const [mostraDicituraFeq, setMostraDicituraFeq] = useState(true);
  const [eserciziChiusi, setEserciziChiusi] = useState<string[]>([]);
  const [nuovoAnnoChiuso, setNuovoAnnoChiuso] = useState('');
  const [haPersonalitaGiuridica, setHaPersonalitaGiuridica] = useState(false);
  const [dipendentiMediAnno, setDipendentiMediAnno] = useState<number>(0);
  const [regimeFiscaleXml, setRegimeFiscaleXml] = useState('RF01');
  const [canvasSporco, setCanvasSporco] = useState(false);
  const [salvataggio, setSalvataggio] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const disegnoAttivoRef = useRef(false);
  const ultimoPuntoRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!aperto) return;
    setDenominazione(anagrafica?.denominazione || BRAND.nomeEnte);
    setIscrittaRunts(Boolean(anagrafica?.iscrittaRunts));
    setNumeroRepertorioRunts(anagrafica?.numeroRepertorioRunts || '');
    setCodiceFiscale(anagrafica?.codiceFiscale || BRAND.codiceFiscaleEnte || '');
    setPartitaIva(anagrafica?.partitaIva || '');
    setIndirizzoSedeLegale(anagrafica?.indirizzoSedeLegale || '');
    setCapSedeLegale(anagrafica?.capSedeLegale || '');
    setComuneSedeLegale(anagrafica?.comuneSedeLegale || '');
    setProvinciaSedeLegale(anagrafica?.provinciaSedeLegale || '');
    setEmail(anagrafica?.email || '');
    setTelefono(anagrafica?.telefono || '');
    setPec(anagrafica?.pec || '');
    setNomeCognomePresidente(anagrafica?.nomeCognomePresidente || '');
    setQualificaFirmatario(
      anagrafica?.qualificaFirmatario || 'Il Presidente / Legale Rappresentante'
    );
    setFirmaGraficaDataUrl(anagrafica?.firmaGraficaDataUrl || '');
    setApplicaFirmaSuPdf(Boolean(anagrafica?.applicaFirmaSuPdf));
    setMostraDicituraFeq(anagrafica?.mostraDicituraFeq ?? true);
    setEserciziChiusi(Array.isArray(anagrafica?.eserciziChiusi) ? anagrafica.eserciziChiusi : []);
    setNuovoAnnoChiuso('');
    setHaPersonalitaGiuridica(Boolean(anagrafica?.haPersonalitaGiuridica));
    setDipendentiMediAnno(Math.max(0, Math.floor(Number(anagrafica?.dipendentiMediAnno) || 0)));
    setRegimeFiscaleXml(anagrafica?.regimeFiscaleXml || 'RF01');
    setCanvasSporco(false);
  }, [aperto, anagrafica]);

  const coordCanvas = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const iniziaTratto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = coordCanvas(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    disegnoAttivoRef.current = true;
    ultimoPuntoRef.current = pt;
  };

  const muoviTratto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!disegnoAttivoRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const pt = coordCanvas(e);
    const prev = ultimoPuntoRef.current;
    if (!ctx || !pt || !prev) return;
    ctx.strokeStyle = '#012169';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ultimoPuntoRef.current = pt;
    if (!canvasSporco) setCanvasSporco(true);
  };

  const terminaTratto = () => {
    disegnoAttivoRef.current = false;
    ultimoPuntoRef.current = null;
  };

  const pulisciCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setCanvasSporco(false);
  };

  const acquisisciDaCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas || !canvasSporco) {
      notifica('Traccia prima la firma nel riquadro.', 'error');
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    setFirmaGraficaDataUrl(dataUrl);
    setApplicaFirmaSuPdf(true);
    pulisciCanvas();
    notifica('Firma acquisita dal riquadro. Ricorda di cliccare "Salva Dati Sociali".', 'success');
  };

  const caricaFileFirma = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
      notifica('Seleziona un file immagine PNG, JPG o WEBP.', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      notifica('Immagine firma troppo grande (max 2 MB prima della compressione).', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 420;
        const maxH = 140;
        const scale = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        const pngUrl = off.toDataURL('image/png');
        if (pngUrl.length > 220_000) {
          notifica('Immagine firma troppo pesante dopo ridimensionamento. Usa un PNG più leggero.', 'error');
          return;
        }
        setFirmaGraficaDataUrl(pngUrl);
        setApplicaFirmaSuPdf(true);
        notifica('Firma caricata e ridimensionata. Ricorda di salvare.', 'success');
      };
      img.onerror = () => notifica('Impossibile leggere immagine firma.', 'error');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  if (!aperto) return null;

  const anteprimaDenominazione = formatDenominazioneEnte({
    denominazione,
    iscrittaRunts,
  });
  const anteprimaIndirizzo = formatIndirizzoSedeLegale({
    indirizzoSedeLegale,
    capSedeLegale,
    comuneSedeLegale,
    provinciaSedeLegale,
  });

  const salva = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvataggio) return;

    const denomPulita = denominazione.trim();
    const cfPulito = codiceFiscale.trim().toUpperCase().replace(/\s+/g, '');
    const pivaPulita = partitaIva.trim().replace(/\s+/g, '');
    const capPulito = capSedeLegale.trim();
    const emailPulita = email.trim();

    if (!denomPulita) {
      notifica('Inserisci la denominazione dell’associazione.', 'error');
      return;
    }
    if (cfPulito && cfPulito.length !== 11 && cfPulito.length !== 16) {
      notifica('Codice Fiscale non valido: inserire 11 cifre (ente) oppure 16 caratteri.', 'error');
      return;
    }
    if (pivaPulita && !/^\d{11}$/.test(pivaPulita)) {
      notifica('Partita IVA non valida: deve contenere esattamente 11 cifre.', 'error');
      return;
    }
    if (capPulito && !/^\d{5}$/.test(capPulito)) {
      notifica('CAP non valido: deve contenere 5 cifre.', 'error');
      return;
    }
    if (emailPulita && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailPulita)) {
      notifica('Indirizzo email associazione non valido.', 'error');
      return;
    }

    setSalvataggio(true);
    try {
      const firmaFinale =
        canvasSporco && canvasRef.current
          ? canvasRef.current.toDataURL('image/png')
          : firmaGraficaDataUrl;

      const payload: Omit<AnagraficaEnte, 'id'> = {
        denominazione: denomPulita,
        iscrittaRunts,
        numeroRepertorioRunts: numeroRepertorioRunts.trim(),
        codiceFiscale: cfPulito,
        partitaIva: pivaPulita,
        indirizzoSedeLegale: indirizzoSedeLegale.trim(),
        capSedeLegale: capPulito,
        comuneSedeLegale: comuneSedeLegale.trim(),
        provinciaSedeLegale: provinciaSedeLegale.trim().toUpperCase().slice(0, 2),
        email: emailPulita,
        telefono: telefono.trim(),
        pec: pec.trim(),
        nomeCognomePresidente: nomeCognomePresidente.trim(),
        qualificaFirmatario:
          qualificaFirmatario.trim() || 'Il Presidente / Legale Rappresentante',
        firmaGraficaDataUrl: firmaFinale || '',
        applicaFirmaSuPdf: Boolean(applicaFirmaSuPdf && firmaFinale),
        mostraDicituraFeq,
        eserciziChiusi: Array.from(new Set(eserciziChiusi.map((a) => a.trim()).filter((a) => /^\d{4}$/.test(a)))).sort(),
        haPersonalitaGiuridica,
        dipendentiMediAnno: Math.max(0, Math.floor(Number(dipendentiMediAnno) || 0)),
        regimeFiscaleXml: regimeFiscaleXml || 'RF01',
        aggiornatoIl: new Date().toISOString(),
      };
      await setDoc(doc(db, 'anagrafica_ente', ANAGRAFICA_ENTE_DOC_ID), payload, { merge: true });
      notifica('Dati sociali e firma salvati. Aggiornati automaticamente su tutti gli output PDF.', 'success');
      onChiudi();
    } catch (err: any) {
      notifica(err?.message || 'Errore salvataggio anagrafica ente.', 'error');
    } finally {
      setSalvataggio(false);
    }
  };

  const elimina = async () => {
    if (!anagrafica || salvataggio) return;
    const ok = await conferma({
      titolo: 'Svuota Dati Sociali',
      messaggio:
        'Vuoi rimuovere i dati sociali salvati per l’associazione? Le stampe PDF torneranno a mostrare solo il nome base Easy2Speak APS.',
      testoConferma: 'Svuota dati',
      distruttiva: true,
    });
    if (!ok) return;

    setSalvataggio(true);
    try {
      await deleteDoc(doc(db, 'anagrafica_ente', ANAGRAFICA_ENTE_DOC_ID));
      notifica('Dati sociali rimossi dall’anagrafica associativa.', 'success');
      onChiudi();
    } catch (err: any) {
      notifica(err?.message || 'Errore rimozione dati sociali.', 'error');
    } finally {
      setSalvataggio(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 print:hidden">
      <div className="bg-white rounded-2xl border border-[#DDE3ED] shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-[#DDE3ED] flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-[#EAF0F8] text-[#012169]">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">
                Anagrafica Associativa &amp; Dati Sociali (PDF)
              </h3>
              <p className="text-xs text-[#526075]">
                Propagati automaticamente nell’intestazione di tutte le stampe PDF e nell’XML FatturaPA.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onChiudi}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Chiudi modale"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={salva} className="p-5 space-y-4 text-xs sm:text-sm">
          {/* Anteprima live intestazione PDF */}
          <div className="p-3 rounded-xl border border-[#C8D6EA] bg-[#F8FAFC] space-y-1.5">
            <HeaderCardInfo
              infoTitolo="Anagrafica Ente & Propagazione PDF"
              infoTesto="I dati salvati qui aggiornano istantaneamente l'intestazione dei documenti stampabili (Modello D, libri sociali, verbali, ricevute fiscali) e i dati cedente dell'XML FatturaPA. Attiva la spunta RUNTS per aggiungere la sigla ETS."
            >
              <div className="text-[10px] uppercase font-bold text-[#526075] flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#1B7A54]" />
                Anteprima blocco sinistro intestazione PDF
              </div>
            </HeaderCardInfo>
            <div className="flex items-start gap-2.5 border-b-2 border-[#012169] pb-2 bg-white px-2.5 pt-2 rounded-md">
              <img src={BRAND.logoUrl} alt={anteprimaDenominazione} className="h-9 w-auto object-contain shrink-0" />
              <div className="min-w-0 text-[10px] text-slate-600 leading-tight space-y-0.5">
                <div className="text-xs font-bold text-[#012169]">{anteprimaDenominazione}</div>
                {(codiceFiscale.trim() || partitaIva.trim()) && (
                  <div>
                    {[
                      codiceFiscale.trim() ? `C.F.: ${codiceFiscale.trim().toUpperCase()}` : '',
                      partitaIva.trim() ? `P.IVA: ${partitaIva.trim()}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                {iscrittaRunts && numeroRepertorioRunts.trim() && (
                  <div>RUNTS rep.: {numeroRepertorioRunts.trim()}</div>
                )}
                {anteprimaIndirizzo && <div>Sede legale: {anteprimaIndirizzo}</div>}
                {(email.trim() || telefono.trim()) && (
                  <div>
                    {[email.trim(), telefono.trim() ? `Tel. ${telefono.trim()}` : ''].filter(Boolean).join(' · ')}
                  </div>
                )}
                {!codiceFiscale.trim() && !anteprimaIndirizzo && !email.trim() && !telefono.trim() && (
                  <div className="italic text-slate-400">Compila i campi sotto per popolare il blocco dati sociali.</div>
                )}
              </div>
            </div>
          </div>

          {/* 01. Denominazione, RUNTS e Dati Fiscali */}
          <div className="space-y-3 pt-2 border-t border-slate-200">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#1E3A6D]">
                01. Identità, RUNTS &amp; dati fiscali
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Dati obbligatori per intestazioni PDF, libri sociali e cedente XML FatturaPA.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Denominazione Associazione *</label>
              <input
                type="text"
                required
                value={denominazione}
                onChange={(e) => setDenominazione(e.target.value)}
                placeholder="Easy2Speak APS"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold text-slate-900"
              />
            </div>

            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-[#DDE3ED] bg-[#F3F5F9] cursor-pointer sm:col-span-2">
              <input
                type="checkbox"
                checked={iscrittaRunts}
                onChange={(e) => setIscrittaRunts(e.target.checked)}
                className="rounded"
              />
              <span className="text-xs font-semibold text-slate-800">
                Associazione iscritta al RUNTS — aggiungi automaticamente la denominazione <strong>ETS</strong> in intestazione PDF
              </span>
            </label>

            {iscrittaRunts && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Numero Repertorio RUNTS (opzionale)
                </label>
                <input
                  type="text"
                  value={numeroRepertorioRunts}
                  onChange={(e) => setNumeroRepertorioRunts(e.target.value)}
                  placeholder="es. 123456"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
              </div>
            )}
          </div>

          {/* Dati Fiscali */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Codice Fiscale Ente</label>
              <input
                type="text"
                value={codiceFiscale}
                onChange={(e) => setCodiceFiscale(e.target.value.toUpperCase())}
                placeholder="es. 91234560123"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Partita IVA (se presente)</label>
              <input
                type="text"
                value={partitaIva}
                onChange={(e) => setPartitaIva(e.target.value.replace(/\D/g, '').slice(0, 11))}
                placeholder="11 cifre (opzionale)"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>
          </div>

          {/* 02. Sede Legale & Contatti */}
          <div className="space-y-3 pt-4 border-t border-slate-200">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#1E3A6D]">
                02. Sede legale &amp; contatti
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Stampati nell&apos;intestazione documenti e nel blocco Sede dell&apos;XML FatturaPA.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
              <div className="sm:col-span-6">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Via / Piazza e N. Civico</label>
                <input
                  type="text"
                  value={indirizzoSedeLegale}
                  onChange={(e) => setIndirizzoSedeLegale(e.target.value)}
                  placeholder="es. Via Roma 10"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">CAP</label>
                <input
                  type="text"
                  value={capSedeLegale}
                  onChange={(e) => setCapSedeLegale(e.target.value.replace(/\D/g, '').slice(0, 5))}
                  placeholder="00100"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Comune</label>
                <input
                  type="text"
                  value={comuneSedeLegale}
                  onChange={(e) => setComuneSedeLegale(e.target.value)}
                  placeholder="es. Milano"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Prov.</label>
                <input
                  type="text"
                  value={provinciaSedeLegale}
                  onChange={(e) => setProvinciaSedeLegale(e.target.value.toUpperCase().slice(0, 2))}
                  placeholder="MI"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase text-center"
                />
              </div>
            </div>

          {/* Contatti */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-dashed border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Email (se presente)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="info@easy2speak.it"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Telefono (se presente)</label>
              <input
                type="text"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="+39 02 1234567"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">PEC (opzionale)</label>
              <input
                type="email"
                value={pec}
                onChange={(e) => setPec(e.target.value)}
                placeholder="easy2speak@pec.it"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          </div>

          {/* 03. Firma riutilizzabile Presidente / Legale Rappresentante */}
          <div className="space-y-3 pt-4 border-t border-slate-200">
            <HeaderCardInfo
              infoTitolo="Firma Grafica vs FEQ AgID"
              infoTesto="La firma disegnata su Canvas o caricata come immagine PNG/JPG compare solo sulle stampe interne e quietanze. Non ha valore di Firma Elettronica Qualificata (FEQ/PAdES/CAdES), necessaria esternamente per deposito RUNTS e libri digitali."
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1E3A6D]">
                <PenTool className="w-4 h-4" />
                03. Firma riutilizzabile Presidente / Legale Rappresentante
              </div>
            </HeaderCardInfo>

            <div className="p-2.5 rounded-lg bg-[#FEF8E7] border border-[#EBD596] flex items-start gap-2 text-[11px] text-[#8A5D00] leading-snug">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong>Nota legale (CAD / eIDAS / RUNTS):</strong> la firma grafica PNG/Canvas vale solo per
                documenti interni, convocazioni e quietanze. Non sostituisce la{' '}
                <strong>Firma Elettronica Qualificata (FEQ / Firma Digitale PAdES o CAdES .p7m)</strong>{' '}
                rilasciata da certificatore accreditato AgID per deposito RUNTS, vidimazione digitale e libri
                informatici.
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nome e Cognome Firmatario
                </label>
                <input
                  type="text"
                  value={nomeCognomePresidente}
                  onChange={(e) => setNomeCognomePresidente(e.target.value)}
                  placeholder="es. Mario Rossi"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Qualifica (usata su Modello D)
                </label>
                <input
                  type="text"
                  value={qualificaFirmatario}
                  onChange={(e) => setQualificaFirmatario(e.target.value)}
                  placeholder="Il Presidente / Legale Rappresentante"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Pad disegno Canvas */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>Disegna firma (mouse o touch)</span>
                  <button
                    type="button"
                    onClick={pulisciCanvas}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <Eraser className="w-3 h-3" /> Pulisci
                  </button>
                </div>
                <canvas
                  ref={canvasRef}
                  width={420}
                  height={120}
                  onPointerDown={iniziaTratto}
                  onPointerMove={muoviTratto}
                  onPointerUp={terminaTratto}
                  onPointerLeave={terminaTratto}
                  onPointerCancel={terminaTratto}
                  className="w-full h-24 rounded-lg border border-dashed border-slate-400 bg-white touch-none cursor-crosshair"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={acquisisciDaCanvas}
                    className="px-2.5 py-1.5 rounded-lg bg-[#EAF0F8] hover:bg-[#DCE7F4] text-[#012169] text-[11px] font-semibold cursor-pointer"
                  >
                    Usa questo tratto
                  </button>
                  <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer">
                    <Upload className="w-3 h-3" /> Carica PNG/JPG
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={caricaFileFirma}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Anteprima firma salvata */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>Firma salvata corrente</span>
                  {firmaGraficaDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setFirmaGraficaDataUrl('');
                        setApplicaFirmaSuPdf(false);
                      }}
                      className="text-red-600 hover:underline cursor-pointer"
                    >
                      Rimuovi
                    </button>
                  )}
                </div>
                <div className="h-24 rounded-lg border border-[#DDE3ED] bg-[#F8FAFC] flex flex-col items-center justify-center p-2">
                  {firmaGraficaDataUrl ? (
                    <img
                      src={firmaGraficaDataUrl}
                      alt="Anteprima firma"
                      className="max-h-16 max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-slate-400 italic text-center">
                      Nessuna firma salvata. I PDF mostreranno riga vuota per firma autografa / FEQ.
                    </span>
                  )}
                </div>
                {nomeCognomePresidente.trim() && (
                  <div className="text-[11px] text-slate-600 text-center font-medium">
                    {nomeCognomePresidente.trim()}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applicaFirmaSuPdf}
                  disabled={!firmaGraficaDataUrl}
                  onChange={(e) => setApplicaFirmaSuPdf(e.target.checked)}
                  className="mt-0.5 rounded disabled:opacity-50"
                />
                <span>
                  Applica firma grafica riutilizzabile negli slot <strong>Presidente / Legale Rappresentante / Titolare / Tesoriere</strong>{' '}
                  (escluse firme di Richiedente e Segretario).
                </span>
              </label>
              <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mostraDicituraFeq}
                  onChange={(e) => setMostraDicituraFeq(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span>
                  Mostra dicitura normativa <strong>Firma Elettronica Qualificata (FEQ / PAdES / CAdES esterna)</strong>{' '}
                  sui documenti CTS, RUNTS e GDPR.
                </span>
              </label>
            </div>
          </div>

          {/* 04. Parametri Fiscali 2026 & Controllo Esercizi */}
          <div className="space-y-3 pt-4 border-t border-slate-200">
            <HeaderCardInfo
              infoTitolo="Parametri Fiscali 2026 & Esercizi Chiusi"
              infoTesto="Imposta dipendenti medi, personalità giuridica e regime XML FatturaPA (RF01 Ordinario / RF19 Forfettario) usati nel pannello soglie L. 104/2024 e nelle fatture XML. Contrassegnare un anno come chiuso attiva un avviso di conferma prima di modificare movimenti in Prima Nota di quell'esercizio."
            >
              <div className="text-xs font-bold uppercase tracking-wider text-[#1E3A6D]">
                04. Parametri fiscali 2026 &amp; esercizi chiusi
              </div>
            </HeaderCardInfo>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Dipendenti medi anno
                </label>
                <input
                  type="number"
                  min={0}
                  value={dipendentiMediAnno}
                  onChange={(e) => setDipendentiMediAnno(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Regime Fiscale XML FatturaPA
                </label>
                <select
                  value={regimeFiscaleXml}
                  onChange={(e) => setRegimeFiscaleXml(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="RF01">RF01 — Ordinario</option>
                  <option value="RF19">RF19 — Forfettario (Art. 86 CTS / L. 190/2014)</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-[#DDE3ED] bg-[#F3F5F9] cursor-pointer">
              <input
                type="checkbox"
                checked={haPersonalitaGiuridica}
                onChange={(e) => setHaPersonalitaGiuridica(e.target.checked)}
                className="rounded"
              />
              <span className="text-xs font-semibold text-slate-800">
                Ente con Personalità Giuridica (Art. 22 CTS — soglia bilancio ordinario 60.000 €)
              </span>
            </label>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-600">
                Esercizi chiusi / approvati (genera avviso di conferma prima di modificare Prima Nota)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {Array.from(
                  new Set([
                    String(Number(annoLocale()) - 2),
                    String(Number(annoLocale()) - 1),
                    annoLocale(),
                    ...eserciziChiusi,
                  ])
                )
                  .sort()
                  .map((anno) => {
                    const chiuso = eserciziChiusi.includes(anno);
                    return (
                      <button
                        key={anno}
                        type="button"
                        onClick={() =>
                          setEserciziChiusi((prev) =>
                            prev.includes(anno) ? prev.filter((a) => a !== anno) : [...prev, anno]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-semibold cursor-pointer ${
                          chiuso
                            ? 'bg-amber-100 border-amber-400 text-amber-950'
                            : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {chiuso ? '🔒 ' : ''}
                        {anno}
                      </button>
                    );
                  })}
                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="AAAA"
                    value={nuovoAnnoChiuso}
                    onChange={(e) => setNuovoAnnoChiuso(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="w-16 px-2 py-1 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (/^\d{4}$/.test(nuovoAnnoChiuso) && !eserciziChiusi.includes(nuovoAnnoChiuso)) {
                        setEserciziChiusi((prev) => [...prev, nuovoAnnoChiuso].sort());
                        setNuovoAnnoChiuso('');
                      }
                    }}
                    className="px-2 py-1 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    + Aggiungi
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Footer azioni */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DDE3ED]">
            <div>
              {anagrafica && (
                <button
                  type="button"
                  disabled={salvataggio}
                  onClick={elimina}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Svuota dati
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onChiudi}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={salvataggio}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A6D] hover:bg-[#294982] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {salvataggio ? 'Salvataggio...' : 'Salva Dati Sociali'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
