import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { auth } from './firebase';
import {
  Users, Wallet, HeartHandshake, FileSpreadsheet,
  LogOut, Wifi, WifiOff, ShieldCheck, LayoutDashboard
} from 'lucide-react';

type ModuloAttivo = 'dashboard' | 'soci' | 'primanota' | 'volontari' | 'runts';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [modulo, setModulo] = useState<ModuloAttivo>('dashboard');

  // Stati form login
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [erroreLogin, setErroreLogin] = useState('');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unsub();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroreLogin('');
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch {
      setErroreLogin('Credenziali non valide o accesso non autorizzato.');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-600 font-medium">
        Avvio sistema in corso...
      </div>
    );
  }

  // SCHERMATA DI LOGIN
  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <div className="w-full max-w-sm bg-white rounded-xl shadow-md border border-slate-200 p-6">
          <div className="flex items-center gap-2 text-blue-900 mb-6">
            <ShieldCheck className="w-7 h-7" />
            <h1 className="text-xl font-bold tracking-tight">Gestionale APS</h1>
          </div>
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-blue-800"
                placeholder="direttivo@associazione.it"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-blue-800"
                placeholder="••••••••"
              />
            </div>
            {erroreLogin && (
              <p className="text-xs text-red-600 font-medium">{erroreLogin}</p>
            )}
            <button
              type="submit"
              className="w-full bg-blue-900 hover:bg-blue-800 text-white font-semibold py-2.5 rounded-lg text-sm transition"
            >
              Accedi al Gestionale
            </button>
          </form>
        </div>
      </div>
    );
  }

  // INTERFACCIA PRINCIPALE (PC + SMARTPHONE)
  const navItems: { id: ModuloAttivo; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Cruscotto', icon: <LayoutDashboard className="w-5 h-5" /> },
    { id: 'soci', label: 'Libro Soci', icon: <Users className="w-5 h-5" /> },
    { id: 'primanota', label: 'Prima Nota', icon: <Wallet className="w-5 h-5" /> },
    { id: 'volontari', label: 'Volontari', icon: <HeartHandshake className="w-5 h-5" /> },
    { id: 'runts', label: 'RUNTS & PDF', icon: <FileSpreadsheet className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col md:flex-row">
      {/* SIDEBAR DESKTOP */}
      <aside className="hidden md:flex md:w-60 md:flex-col bg-slate-900 text-slate-200 p-4 justify-between">
        <div>
          <div className="flex items-center gap-2 text-white font-bold text-lg px-2 py-3 border-b border-slate-800">
            <ShieldCheck className="w-6 h-6 text-blue-400" />
            <span>Gestionale APS</span>
          </div>
          <nav className="mt-4 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setModulo(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  modulo === item.id
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
        </div>
        <button
          onClick={() => signOut(auth)}
          className="flex items-center gap-2 px-3 py-2 text-sm text-slate-400 hover:text-white transition"
        >
          <LogOut className="w-4 h-4" /> Esci
        </button>
      </aside>

      {/* AREA CONTENUTI */}
      <div className="flex-1 flex flex-col pb-16 md:pb-0">
        {/* TOPBAR */}
        <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between sticky top-0 z-10">
          <h2 className="font-bold text-slate-800 uppercase text-sm tracking-wider">
            {navItems.find((n) => n.id === modulo)?.label}
          </h2>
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
            <button
              onClick={() => signOut(auth)}
              className="md:hidden text-slate-500 hover:text-slate-800"
              title="Esci"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* WORKSPACE DINAMICO */}
        <main className="p-4 md:p-6 max-w-6xl w-full mx-auto">
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
            <p className="text-sm text-slate-600">
              Sistema autenticato con <strong>{user.email}</strong>. Database offline-first attivo.
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Modulo selezionato: <span className="font-mono uppercase">{modulo}</span> — Pronto per l'innesto dei componenti operativi.
            </p>
          </div>
        </main>
      </div>

      {/* BARRA INFERIORE SMARTPHONE */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 flex justify-around py-2 z-20">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setModulo(item.id)}
            className={`flex flex-col items-center gap-1 text-[11px] font-medium ${
              modulo === item.id ? 'text-blue-800' : 'text-slate-500'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}