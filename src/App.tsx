import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { collection, onSnapshot } from 'firebase/firestore';
import { auth, db } from './firebase';
import { BRAND } from './branding';
import {
  type Socio,
  type MovimentoPrimaNota,
  type EventoAssocia,
  type TurnoEvento
} from './types';
import ModuloSoci from './components/ModuloSoci';
import ModuloPrimaNota from './components/ModuloPrimaNota';
import ModuloRunts from './components/ModuloRunts';
import ModuloVolontariTessere from './components/ModuloVolontariTessere';
import ModuloEventiTurni from './components/ModuloEventiTurni';
import {
  Users, Wallet, HeartHandshake, FileSpreadsheet, CalendarRange,
  LogOut, Wifi, WifiOff, ShieldCheck, LayoutDashboard, DatabaseBackup
} from 'lucide-react';

type ModuloAttivo = 'dashboard' | 'soci' | 'primanota' | 'eventi' | 'volontari' | 'runts';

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
  const [eventi, setEventi] = useState<EventoAssocia[]>([]);
  const [turni, setTurni] = useState<TurnoEvento[]>([]);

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
      setEventi([]);
      setTurni([]);
      return;
    }

    const unsubSoci = onSnapshot(collection(db, 'soci'), (snapshot) => {
      setSoci(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Socio, 'id'>) })));
    });

    const unsubMov = onSnapshot(collection(db, 'primanota'), (snapshot) => {
      setMovimenti(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MovimentoPrimaNota, 'id'>) })));
    });

    const unsubEventi = onSnapshot(collection(db, 'eventi'), (snapshot) => {
      setEventi(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventoAssocia, 'id'>) })));
    });

    const unsubTurni = onSnapshot(collection(db, 'turni'), (snapshot) => {
      setTurni(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TurnoEvento, 'id'>) })));
    });

    return () => {
      unsubSoci();
      unsubMov();
      unsubEventi();
      unsubTurni();
    };
  }, [user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroreLogin('');
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch {
      setErroreLogin('Credenziali non valide o accesso non autorizzato.');
    }
  };

  const scaricaBackupIntegrale = () => {
    const oggi = new Date().toISOString().split('T')[0];
    const backup = {
      dataEsportazione: new Date().toISOString(),
      versione: '1.1',
      ente: BRAND.nomeEnte,
      soci,
      primanota: movimenti,
      eventi,
      turni
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_gestionale_aps_${oggi}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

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

  const navItems: { id: ModuloAttivo; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Cruscotto', icon: <LayoutDashboard className="w-5 h-5" /> },
    { id: 'soci', label: 'Libro Soci', icon: <Users className="w-5 h-5" /> },
    { id: 'primanota', label: 'Prima Nota', icon: <Wallet className="w-5 h-5" /> },
    { id: 'eventi', label: 'Eventi & Turni', icon: <CalendarRange className="w-5 h-5" /> },
    { id: 'volontari', label: 'Volontari & QR', icon: <HeartHandshake className="w-5 h-5" /> },
    { id: 'runts', label: 'RUNTS & PDF', icon: <FileSpreadsheet className="w-5 h-5" /> },
  ];

  const saldoTotale = movimenti.reduce(
    (acc, m) => acc + (m.tipo === 'entrata' ? m.importo : -m.importo),
    0
  );

  return (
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
          <nav className="mt-4 space-y-1">
            {navItems.map((item) => {
              const attivo = modulo === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setModulo(item.id)}
                  style={attivo ? { backgroundColor: BRAND.colorePrimarioHex } : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                    attivo ? 'text-white' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
        <button
          onClick={() => signOut(auth)}
          className="flex items-center gap-2 px-3 py-2 text-sm text-slate-400 hover:text-white transition"
        >
          <LogOut className="w-4 h-4" /> Esci
        </button>
      </aside>

      <div className="flex-1 flex flex-col pb-16 md:pb-0">
        <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between sticky top-0 z-10 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="md:hidden">
              <BrandLogo sizeClass="w-7 h-7" />
            </div>
            <h2 className="font-bold text-slate-800 uppercase text-sm tracking-wider">
              {navItems.find((n) => n.id === modulo)?.label}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {isOnline ? 'Online · Sincronizzato' : 'Offline · Salvataggio Locale'}
            </span>
            <button onClick={() => signOut(auth)} className="md:hidden text-slate-500">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>

        <main className="p-4 md:p-6 max-w-6xl w-full mx-auto space-y-6">
          {modulo === 'dashboard' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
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
                    {new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(saldoTotale)}
                  </div>
                  <div className="text-xs font-semibold mt-2" style={{ color: BRAND.colorePrimarioHex }}>
                    Registra movimenti →
                  </div>
                </div>
                <div onClick={() => setModulo('eventi')} className="bg-white p-5 rounded-xl border border-slate-200 cursor-pointer hover:border-slate-400 transition">
                  <div className="text-xs font-bold uppercase text-slate-500">Eventi & Turni</div>
                  <div className="text-3xl font-bold text-slate-800 mt-1">
                    {eventi.length} / {turni.length}
                  </div>
                  <div className="text-xs font-semibold mt-2" style={{ color: BRAND.colorePrimarioHex }}>
                    Gestisci turni e presenze →
                  </div>
                </div>
                <div onClick={() => setModulo('runts')} className="bg-white p-5 rounded-xl border border-slate-200 cursor-pointer hover:border-slate-400 transition">
                  <div className="text-xs font-bold uppercase text-slate-500">Rendiconto Modello D</div>
                  <div className="text-3xl font-bold mt-1" style={{ color: BRAND.colorePrimarioHex }}>
                    {movimenti.length}
                  </div>
                  <div className="text-xs font-semibold mt-2" style={{ color: BRAND.colorePrimarioHex }}>
                    Genera bilancio e ricevute →
                  </div>
                </div>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                  <h3 className="font-bold text-sm text-slate-800">Sicurezza e Portabilità Dati</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Scarica una copia integrale del database (Soci + Prima Nota + Eventi + Turni) in formato JSON.
                  </p>
                </div>
                <button
                  onClick={scaricaBackupIntegrale}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold"
                >
                  <DatabaseBackup className="w-4 h-4" /> Scarica Backup JSON
                </button>
              </div>
            </>
          )}
          {modulo === 'soci' && <ModuloSoci soci={soci} />}
          {modulo === 'primanota' && <ModuloPrimaNota movimenti={movimenti} soci={soci} />}
          {modulo === 'eventi' && <ModuloEventiTurni eventi={eventi} turni={turni} soci={soci} />}
          {modulo === 'volontari' && <ModuloVolontariTessere soci={soci} />}
          {modulo === 'runts' && <ModuloRunts movimenti={movimenti} soci={soci} />}
        </main>
      </div>

      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 flex justify-around py-2 z-20 print:hidden">
        {navItems.map((item) => {
          const attivo = modulo === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setModulo(item.id)}
              style={attivo ? { color: BRAND.colorePrimarioHex } : undefined}
              className={`flex flex-col items-center gap-1 text-[10px] font-medium ${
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
  );
}