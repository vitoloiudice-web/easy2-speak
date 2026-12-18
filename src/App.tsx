import { useState, useEffect, useMemo, useCallback } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { collection, onSnapshot } from 'firebase/firestore';
import { auth, db } from './firebase';
import { BRAND } from './branding';
import { costruisciAlboProtocollo, formatEuro } from './utils/protocollo';
import { calcolaSaldiLiquidita } from './utils/contabilita';
import {
  caricaAllegatiPerBackup,
  costruisciPayloadBackupIntegrale,
  estraiAllegatoDocIdsAttesi,
} from './utils/backup';
import {
  type Socio,
  type MovimentoPrimaNota,
  type RiservaAccantonamento,
  type EventoAssocia,
  type TurnoEvento,
  type CaricaAssociativa,
  type ConvocazioneAssemblea,
  type VerbaleAssemblea,
  type ConvocazioneConsiglio,
  type VerbaleConsiglio,
  type AttoPresidente,
  type FatturaTesoriere,
  type RichiestaRimborsoSpese,
  type VoceAlboAutonoma,
  type DocumentoStatutario,
} from './types';
import ModuloSoci from './components/ModuloSoci';
import ModuloPrimaNota from './components/ModuloPrimaNota';
import ModuloRimborsiSpese from './components/ModuloRimborsiSpese';
import ModuloRunts from './components/ModuloRunts';
import ModuloVolontariTessere from './components/ModuloVolontariTessere';
import ModuloEventiTurni from './components/ModuloEventiTurni';
import ModuloCostituzioneStatuto from './components/ModuloCostituzioneStatuto';
import ModuloCariche from './components/ModuloCariche';
import ModuloAssembleaSoci from './components/ModuloAssembleaSoci';
import ModuloConsiglioDirettivo from './components/ModuloConsiglioDirettivo';
import ModuloAttiPresidente from './components/ModuloAttiPresidente';
import ModuloTesoreriaFatture from './components/ModuloTesoreriaFatture';
import ModuloAlboProtocollo from './components/ModuloAlboProtocollo';
import { DialogProvider } from './components/DialogProvider';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  Users, Wallet, HeartHandshake, FileSpreadsheet, CalendarRange,
  Award, Landmark, FileText, Briefcase, Receipt, BookMarked,
  LogOut, Wifi, WifiOff, ShieldCheck, LayoutDashboard, DatabaseBackup,
  ReceiptText, Scale
} from 'lucide-react';

type ModuloAttivo =
  | 'dashboard'
  | 'soci'
  | 'primanota'
  | 'rimborsi'
  | 'tesoreria'
  | 'eventi'
  | 'costituzione'
  | 'cariche'
  | 'assemblea'
  | 'consiglio'
  | 'presidenza'
  | 'albo'
  | 'volontari'
  | 'runts';

function BrandLogo({ sizeClass = 'w-8 h-8' }: { sizeClass?: string }) {
  const [logoOk, setLogoOk] = useState(true);

  if (!logoOk) {
    return (
      <span
        className={`${sizeClass} rounded-lg flex items-center justify-center text-white shrink-0`}
        style={{ backgroundColor: BRAND.colorePrimarioHex }}
      >
        <ShieldCheck className="w-5 h-5" />
      </span>
    );
  }

  return (
    <img
      src={BRAND.logoUrl}
      alt={BRAND.nomeEnte}
      onError={() => setLogoOk(false)}
      className={`${sizeClass} object-contain rounded-lg bg-white p-0.5 shrink-0`}
    />
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [modulo, setModulo] = useState<ModuloAttivo>('dashboard');

  const [soci, setSoci] = useState<Socio[]>([]);
  const [movimenti, setMovimenti] = useState<MovimentoPrimaNota[]>([]);
  const [accantonamenti, setAccantonamenti] = useState<RiservaAccantonamento[]>([]);
  const [rimborsi, setRimborsi] = useState<RichiestaRimborsoSpese[]>([]);
  const [eventi, setEventi] = useState<EventoAssocia[]>([]);
  const [turni, setTurni] = useState<TurnoEvento[]>([]);
  const [cariche, setCariche] = useState<CaricaAssociativa[]>([]);
  const [convAssemblee, setConvAssemblee] = useState<ConvocazioneAssemblea[]>([]);
  const [verbAssemblee, setVerbAssemblee] = useState<VerbaleAssemblea[]>([]);
  const [convConsigli, setConvConsigli] = useState<ConvocazioneConsiglio[]>([]);
  const [verbConsigli, setVerbConsigli] = useState<VerbaleConsiglio[]>([]);
  const [attiPresidente, setAttiPresidente] = useState<AttoPresidente[]>([]);
  const [fatture, setFatture] = useState<FatturaTesoriere[]>([]);
  const [alboAutonomo, setAlboAutonomo] = useState<VoceAlboAutonoma[]>([]);
  const [documentiStatutari, setDocumentiStatutari] = useState<DocumentoStatutario[]>([]);
  const [protocolloFocusAlbo, setProtocolloFocusAlbo] = useState<string | null>(null);
  const [backupInCorso, setBackupInCorso] = useState(false);
  const [esitoBackup, setEsitoBackup] = useState<{ tipo: 'ok' | 'errore'; testo: string } | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [erroreLogin, setErroreLogin] = useState('');

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unsubAuth();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setSoci([]);
      setMovimenti([]);
      setAccantonamenti([]);
      setRimborsi([]);
      setEventi([]);
      setTurni([]);
      setCariche([]);
      setConvAssemblee([]);
      setVerbAssemblee([]);
      setConvConsigli([]);
      setVerbConsigli([]);
      setAttiPresidente([]);
      setFatture([]);
      setAlboAutonomo([]);
      setDocumentiStatutari([]);
      return;
    }

    const unsubs = [
      onSnapshot(collection(db, 'soci'), (snap) =>
        setSoci(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Socio, 'id'>) })))
      ),
      onSnapshot(collection(db, 'primanota'), (snap) =>
        setMovimenti(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MovimentoPrimaNota, 'id'>) })))
      ),
      onSnapshot(collection(db, 'accantonamenti_riserve'), (snap) =>
        setAccantonamenti(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RiservaAccantonamento, 'id'>) })))
      ),
      onSnapshot(collection(db, 'rimborsi_spese'), (snap) =>
        setRimborsi(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RichiestaRimborsoSpese, 'id'>) })))
      ),
      onSnapshot(collection(db, 'eventi'), (snap) =>
        setEventi(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventoAssocia, 'id'>) })))
      ),
      onSnapshot(collection(db, 'turni'), (snap) =>
        setTurni(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TurnoEvento, 'id'>) })))
      ),
      onSnapshot(collection(db, 'cariche'), (snap) =>
        setCariche(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CaricaAssociativa, 'id'>) })))
      ),
      onSnapshot(collection(db, 'conv_assemblee'), (snap) =>
        setConvAssemblee(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ConvocazioneAssemblea, 'id'>) })))
      ),
      onSnapshot(collection(db, 'verb_assemblee'), (snap) =>
        setVerbAssemblee(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VerbaleAssemblea, 'id'>) })))
      ),
      onSnapshot(collection(db, 'conv_consigli'), (snap) =>
        setConvConsigli(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ConvocazioneConsiglio, 'id'>) })))
      ),
      onSnapshot(collection(db, 'verb_consigli'), (snap) =>
        setVerbConsigli(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VerbaleConsiglio, 'id'>) })))
      ),
      onSnapshot(collection(db, 'atti_presidente'), (snap) =>
        setAttiPresidente(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttoPresidente, 'id'>) })))
      ),
      onSnapshot(collection(db, 'fatture'), (snap) =>
        setFatture(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FatturaTesoriere, 'id'>) })))
      ),
      onSnapshot(collection(db, 'albo_protocollo'), (snap) =>
        setAlboAutonomo(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VoceAlboAutonoma, 'id'>) })))
      ),
      onSnapshot(collection(db, 'documenti_statutari'), (snap) =>
        setDocumentiStatutari(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DocumentoStatutario, 'id'>) }))
        )
      ),
    ];

    return () => unsubs.forEach((u) => u());
  }, [user]);

  const vociAlbo = useMemo(
    () =>
      costruisciAlboProtocollo({
        convAssemblee,
        verbAssemblee,
        convConsigli,
        verbConsigli,
        attiPresidente,
        cariche,
        soci,
        alboAutonomo,
        rimborsi,
        fatture,
        movimenti,
        accantonamenti,
        documentiStatutari,
      }),
    [
      convAssemblee,
      verbAssemblee,
      convConsigli,
      verbConsigli,
      attiPresidente,
      cariche,
      soci,
      alboAutonomo,
      rimborsi,
      fatture,
      movimenti,
      accantonamenti,
      documentiStatutari,
    ]
  );

  const protocolliEsistenti = useMemo(
    () => [
      ...vociAlbo.map((v) => v.protocollo),
      ...rimborsi.map((r) => r.protocollo),
      ...fatture.map((f) => f.protocollo || ''),
      ...movimenti.map((m) => m.protocollo || ''),
      ...accantonamenti.map((a) => a.protocollo || ''),
      ...documentiStatutari.map((d) => d.protocollo || ''),
    ].filter(Boolean),
    [vociAlbo, rimborsi, fatture, movimenti, accantonamenti, documentiStatutari]
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroreLogin('');
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch {
      setErroreLogin('Credenziali non valide o accesso non autorizzato.');
    }
  };

  const scaricaBackupIntegrale = async () => {
    if (backupInCorso) return;
    setBackupInCorso(true);
    setEsitoBackup(null);

    try {
      const oggi = new Date().toISOString().split('T')[0];
      const allegatiIdsAttesi = estraiAllegatoDocIdsAttesi({
        primanota: movimenti,
        rimborsiSpese: rimborsi,
        documentiStatutari,
      });
      const { allegati, idMancanti } = await caricaAllegatiPerBackup(allegatiIdsAttesi);

      const backup = costruisciPayloadBackupIntegrale({
        soci,
        primanota: movimenti,
        accantonamentiRiserve: accantonamenti,
        rimborsiSpese: rimborsi,
        fatture,
        eventi,
        turni,
        documentiStatutari,
        cariche,
        convAssemblee,
        verbAssemblee,
        convConsigli,
        verbConsigli,
        attiPresidente,
        alboProtocollo: alboAutonomo,
        alboProtocolloUnificato: vociAlbo,
        allegatiDocumenti: allegati,
        allegatiNonTrovati: idMancanti,
      });

      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup_gestionale_aps_${oggi}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10_000);

      setEsitoBackup({
        tipo: idMancanti.length > 0 ? 'errore' : 'ok',
        testo:
          idMancanti.length > 0
            ? `Backup v2.5 scaricato con ${allegati.length} file allegati (${idMancanti.length} allegati offline non raggiungibili).`
            : `Backup integrale v2.5 scaricato (${allegati.length} file allegati inclusi).`,
      });
    } catch (err: any) {
      setEsitoBackup({
        tipo: 'errore',
        testo: `Errore esportazione backup: ${err?.message || 'impossibile leggere tutti gli allegati'}.`,
      });
    } finally {
      setBackupInCorso(false);
    }
  };

  const saldiDashboard = useMemo(
    () => calcolaSaldiLiquidita(movimenti, accantonamenti),
    [movimenti, accantonamenti]
  );
  const saldoTotale = saldiDashboard.totale;

  const apriProtocolloInAlbo = useCallback((prot: string) => {
    setProtocolloFocusAlbo(prot);
    setModulo('albo');
  }, []);

  const consumaFocusAlbo = useCallback(() => {
    setProtocolloFocusAlbo(null);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-600 font-medium">
        Avvio sistema in corso...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <div className="w-full max-w-sm bg-white rounded-xl shadow-md border border-slate-200 p-6">
          <div className="flex items-center gap-3 mb-6">
            <BrandLogo sizeClass="w-11 h-11" />
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">{BRAND.nomeApp}</h1>
              <p className="text-xs text-slate-500">{BRAND.nomeEnte}</p>
            </div>
          </div>
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none"
              />
            </div>
            {erroreLogin && <p className="text-xs text-red-600 font-medium">{erroreLogin}</p>}
            <button
              type="submit"
              style={{ backgroundColor: BRAND.colorePrimarioHex }}
              className="w-full hover:opacity-95 text-white font-semibold py-2.5 rounded-lg text-sm transition"
            >
              Accedi al Gestionale
            </button>
          </form>
        </div>
      </div>
    );
  }

  type NavItem = { id: ModuloAttivo; label: string; icon: React.ReactNode };
  type NavBlock = { id: string; grouped?: boolean; items: NavItem[] };

  const navBlocks: NavBlock[] = [
    {
      id: 'top',
      items: [{ id: 'dashboard', label: 'Cruscotto', icon: <LayoutDashboard className="w-4 h-4" /> }],
    },
    {
      id: 'soci-organi',
      grouped: true,
      items: [
        { id: 'soci', label: 'Libro Soci', icon: <Users className="w-4 h-4" /> },
        { id: 'volontari', label: 'Volontari & QR', icon: <HeartHandshake className="w-4 h-4" /> },
        { id: 'cariche', label: 'Cariche', icon: <Award className="w-4 h-4" /> },
      ],
    },
    {
      id: 'contabilita',
      grouped: true,
      items: [
        { id: 'primanota', label: 'Prima Nota', icon: <Wallet className="w-4 h-4" /> },
        { id: 'rimborsi', label: 'Rimborsi Spese', icon: <ReceiptText className="w-4 h-4" /> },
        { id: 'tesoreria', label: 'Tesoreria & Fatture', icon: <Receipt className="w-4 h-4" /> },
      ],
    },
    {
      id: 'atti-albo',
      grouped: true,
      items: [
        { id: 'assemblea', label: 'Assemblea Soci', icon: <Landmark className="w-4 h-4" /> },
        { id: 'consiglio', label: 'Consiglio & Verbali', icon: <FileText className="w-4 h-4" /> },
        { id: 'presidenza', label: 'Atti Presidente', icon: <Briefcase className="w-4 h-4" /> },
        { id: 'albo', label: 'Albo & Protocollo', icon: <BookMarked className="w-4 h-4" /> },
      ],
    },
    {
      id: 'operativita-rendiconto',
      items: [
        { id: 'eventi', label: 'Eventi & Turni', icon: <CalendarRange className="w-4 h-4" /> },
        { id: 'costituzione', label: 'Costituzione & Statuto', icon: <Scale className="w-4 h-4" /> },
        { id: 'runts', label: 'RUNTS & PDF', icon: <FileSpreadsheet className="w-4 h-4" /> },
      ],
    },
  ];

  const navItems: NavItem[] = navBlocks.flatMap((block) => block.items);

  return (
    <DialogProvider>
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col md:flex-row">
      <aside className="hidden md:flex md:w-64 md:flex-col bg-slate-900 text-slate-200 p-4 justify-between print:hidden">
        <div>
          <div className="flex items-center gap-3 text-white px-2 py-3 border-b border-slate-800">
            <BrandLogo sizeClass="w-9 h-9" />
            <div className="min-w-0">
              <div className="font-bold text-sm leading-tight truncate">{BRAND.nomeApp}</div>
              <div className="text-[11px] text-slate-400 truncate">{BRAND.nomeEnte}</div>
            </div>
          </div>
          <nav className="mt-3 space-y-2 max-h-[75vh] overflow-y-auto pr-1">
            {navBlocks.map((block) => {
              const buttons = block.items.map((item) => {
                const attivo = modulo === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setModulo(item.id)}
                    style={attivo ? { backgroundColor: BRAND.colorePrimarioHex } : undefined}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition ${
                      attivo ? 'text-white' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              });

              if (block.grouped) {
                return (
                  <div
                    key={block.id}
                    className="rounded-xl border border-slate-700/80 p-1.5 space-y-0.5"
                  >
                    {buttons}
                  </div>
                );
              }

              return (
                <div key={block.id} className="space-y-0.5">
                  {buttons}
                </div>
              );
            })}
          </nav>
        </div>
        <button
          onClick={() => signOut(auth)}
          className="flex items-center gap-2 px-3 py-2 text-xs text-slate-400 hover:text-white transition pt-3 border-t border-slate-800"
        >
          <LogOut className="w-4 h-4" /> Esci
        </button>
      </aside>

      <div className="flex-1 flex flex-col pb-16 md:pb-0 min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between sticky top-0 z-10 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="md:hidden">
              <BrandLogo sizeClass="w-7 h-7" />
            </div>
            <h2 className="font-bold text-slate-800 uppercase text-sm tracking-wider">
              {navItems.find((n) => n.id === modulo)?.label}
            </h2>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <PWAInstallButton />
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {isOnline ? 'Online · Sincronizzato' : 'Offline · Salvataggio Locale'}
              </span>
              <span className="sm:hidden">{isOnline ? 'Online' : 'Offline'}</span>
            </span>
            <button onClick={() => signOut(auth)} className="md:hidden text-slate-500">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>

        <main className="p-4 md:p-6 max-w-6xl w-full mx-auto space-y-6">
          {modulo === 'dashboard' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div onClick={() => setModulo('soci')} className="bg-white p-5 rounded-xl border border-slate-200 cursor-pointer hover:border-slate-400 transition">
                  <div className="text-xs font-bold uppercase text-slate-500">Soci a Libro</div>
                  <div className="text-3xl font-bold text-slate-800 mt-1">{soci.length}</div>
                  <div className="text-xs font-semibold mt-2" style={{ color: BRAND.colorePrimarioHex }}>
                    Apri anagrafica e quote →
                  </div>
                </div>
                <div onClick={() => setModulo('primanota')} className="bg-white p-5 rounded-xl border border-slate-200 cursor-pointer hover:border-slate-400 transition">
                  <div className="text-xs font-bold uppercase text-slate-500">Saldo Cassa + Banca</div>
                  <div className="text-3xl font-bold text-emerald-700 mt-1">
                    {formatEuro(saldoTotale)}
                  </div>
                  {saldiDashboard.totaleVincolato > 0 ? (
                    <div className="text-[11px] text-slate-500 mt-1">
                      Libera: <strong className="text-slate-700">{formatEuro(saldiDashboard.disponibilitaLibera)}</strong> · Vincolata: <strong className="text-amber-700">{formatEuro(saldiDashboard.totaleVincolato)}</strong>
                    </div>
                  ) : (
                    <div className="text-xs font-semibold mt-2" style={{ color: BRAND.colorePrimarioHex }}>
                      Registra movimenti e giroconti →
                    </div>
                  )}
                </div>
                <div onClick={() => setModulo('rimborsi')} className="bg-white p-5 rounded-xl border border-slate-200 cursor-pointer hover:border-slate-400 transition">
                  <div className="text-xs font-bold uppercase text-slate-500">Rimborsi Spese</div>
                  <div className="text-3xl font-bold text-slate-800 mt-1">{rimborsi.length}</div>
                  <div className="text-xs font-semibold mt-2" style={{ color: BRAND.colorePrimarioHex }}>
                    Richieste e giustificativi →
                  </div>
                </div>
                <div onClick={() => setModulo('albo')} className="bg-white p-5 rounded-xl border border-slate-200 cursor-pointer hover:border-slate-400 transition">
                  <div className="text-xs font-bold uppercase text-slate-500">Albo & Protocollo</div>
                  <div className="text-3xl font-bold mt-1" style={{ color: BRAND.colorePrimarioHex }}>
                    {vociAlbo.length}
                  </div>
                  <div className="text-xs font-semibold mt-2" style={{ color: BRAND.colorePrimarioHex }}>
                    Consulta registro atti →
                  </div>
                </div>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                  <h3 className="font-bold text-sm text-slate-800">Sicurezza e Portabilità Dati</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Scarica una copia integrale del database in formato JSON (Soci, Volontari, Prima Nota, Riserve &amp; Accantonamenti, Rimborsi Spese, Fatture, Eventi, Turni, Costituzione &amp; Statuto, Cariche, Assemblea, Consiglio, Atti Presidenza, Albo &amp; Protocollo e File Allegati).
                  </p>
                  {esitoBackup && (
                    <p
                      className={`text-xs font-medium mt-1.5 ${
                        esitoBackup.tipo === 'ok' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {esitoBackup.testo}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={backupInCorso}
                  onClick={scaricaBackupIntegrale}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <DatabaseBackup className="w-4 h-4" />
                  {backupInCorso ? 'Esportazione in corso...' : 'Scarica Backup JSON'}
                </button>
              </div>
            </>
          )}

          {modulo === 'soci' && <ModuloSoci soci={soci} />}
          {modulo === 'primanota' && (
            <ModuloPrimaNota
              movimenti={movimenti}
              accantonamenti={accantonamenti}
              soci={soci}
              protocolliEsistenti={protocolliEsistenti}
            />
          )}
          {modulo === 'rimborsi' && (
            <ModuloRimborsiSpese
              rimborsi={rimborsi}
              soci={soci}
              eventi={eventi}
              protocolliEsistenti={protocolliEsistenti}
              verbConsigli={verbConsigli}
            />
          )}
          {modulo === 'tesoreria' && (
            <ModuloTesoreriaFatture
              fatture={fatture}
              movimenti={movimenti}
              protocolliEsistenti={protocolliEsistenti}
            />
          )}
          {modulo === 'eventi' && <ModuloEventiTurni eventi={eventi} turni={turni} soci={soci} />}
          {modulo === 'costituzione' && (
            <ModuloCostituzioneStatuto
              documenti={documentiStatutari}
              vociAlbo={vociAlbo}
              protocolliEsistenti={protocolliEsistenti}
              onApriProtocolloInAlbo={apriProtocolloInAlbo}
            />
          )}
          {modulo === 'cariche' && (
            <ModuloCariche cariche={cariche} soci={soci} protocolliEsistenti={protocolliEsistenti} />
          )}
          {modulo === 'assemblea' && (
            <ModuloAssembleaSoci
              convAssemblee={convAssemblee}
              verbAssemblee={verbAssemblee}
              soci={soci}
              protocolliEsistenti={protocolliEsistenti}
            />
          )}
          {modulo === 'consiglio' && (
            <ModuloConsiglioDirettivo
              convConsigli={convConsigli}
              verbConsigli={verbConsigli}
              soci={soci}
              cariche={cariche}
              protocolliEsistenti={protocolliEsistenti}
            />
          )}
          {modulo === 'presidenza' && (
            <ModuloAttiPresidente atti={attiPresidente} protocolliEsistenti={protocolliEsistenti} />
          )}
          {modulo === 'albo' && (
            <ModuloAlboProtocollo
              voci={vociAlbo}
              protocolliEsistenti={protocolliEsistenti}
              verbConsigli={verbConsigli}
              protocolloFocus={protocolloFocusAlbo}
              onConsumaFocus={consumaFocusAlbo}
            />
          )}
          {modulo === 'volontari' && <ModuloVolontariTessere soci={soci} />}
          {modulo === 'runts' && (
            <ModuloRunts movimenti={movimenti} accantonamenti={accantonamenti} fatture={fatture} soci={soci} />
          )}
        </main>
      </div>

      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 flex overflow-x-auto py-2 px-1 z-20 print:hidden">
        {navItems.map((item) => {
          const attivo = modulo === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setModulo(item.id)}
              style={attivo ? { color: BRAND.colorePrimarioHex } : undefined}
              className={`flex flex-col items-center gap-1 text-[10px] font-medium px-2.5 shrink-0 ${
                attivo ? 'font-bold' : 'text-slate-500'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
    </DialogProvider>
  );
}