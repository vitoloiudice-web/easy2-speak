import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from './firebase';
import { BRAND } from './branding';
import { costruisciAlboProtocollo, formatEuro } from './utils/protocollo';
import {
  calcolaBilancioRunts,
  calcolaRiepilogo5x1000,
  calcolaSaldiLiquidita,
  calcolaSoglieLegge104,
  calcolaStatoFattura,
  calcolaTestAttivitaDiverseArt6,
} from './utils/contabilita';
import { diffGiorniIso, oggiLocaleIso } from './utils/date';
import {
  SOGLIA_TRASPARENZA_L124,
  calcolaStatoRapporti,
  calcolaTrasparenzaLegge124,
} from './utils/rapporti';
import {
  caricaAllegatiPerBackup,
  costruisciPayloadBackupIntegrale,
  estraiAllegatoDocIdsAttesi,
} from './utils/backup';
import { calcolaStatoGlobaleTirocini } from './utils/tirocini';
import {
  GraficoCiambella,
  GraficoBarreConfronto,
  PALETTE_RIPOSANTE,
} from './components/ui/GraficiAssociativi';
import { GuidaModulo } from './components/ui/GuidaModulo';
import { HeaderCardInfo } from './components/ui/CardComprimibileInfo';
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
  type RapportoIstituzionale,
  type VoceRegistroGdpr,
  type PreventivoRunts,
  type AnagraficaEnte,
  type ErogazioneNatura,
  type RicevutaFiscale,
  type Tirocinio,
} from './types';
import ModuloSoci from './components/ModuloSoci';
import ModuloPrimaNota from './components/ModuloPrimaNota';
import ModuloRimborsiSpese from './components/ModuloRimborsiSpese';
import ModuloRunts from './components/ModuloRunts';
import ModuloVolontariTessere from './components/ModuloVolontariTessere';
import ModuloEventiTurni from './components/ModuloEventiTurni';
import ModuloAgenda from './components/ModuloAgenda';
import ModuloCostituzioneStatuto from './components/ModuloCostituzioneStatuto';
import ModuloCariche from './components/ModuloCariche';
import ModuloAssembleaSoci from './components/ModuloAssembleaSoci';
import ModuloConsiglioDirettivo from './components/ModuloConsiglioDirettivo';
import ModuloAttiPresidente from './components/ModuloAttiPresidente';
import ModuloTesoreriaFatture from './components/ModuloTesoreriaFatture';
import ModuloRapportiIstituzionali from './components/ModuloRapportiIstituzionali';
import ModuloAlboProtocollo from './components/ModuloAlboProtocollo';
import ModuloGdpr from './components/ModuloGdpr';
import ModuloTirocini from './components/ModuloTirocini';
import ModaleRipristinaBackup from './components/ModaleRipristinaBackup';
import ModaleAnagraficaEnte, { ANAGRAFICA_ENTE_DOC_ID } from './components/ModaleAnagraficaEnte';
import {
  formatDenominazioneEnte,
  formatIndirizzoSedeLegale,
  setAnagraficaEnteStampa,
} from './utils/stampa';
import { clearGoogleCalendarSession } from './utils/googleCalendar';
import { DialogProvider } from './components/DialogProvider';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  Users, Wallet, HeartHandshake, FileSpreadsheet, CalendarDays, CalendarRange,
  Award, Landmark, FileText, Briefcase, Receipt, BookMarked,
  LogOut, Wifi, WifiOff, ShieldCheck, LayoutDashboard, DatabaseBackup,
  ReceiptText, Scale, Building2, UploadCloud, Pencil, GraduationCap
} from 'lucide-react';

type ModuloAttivo =
  | 'dashboard'
  | 'agenda'
  | 'soci'
  | 'primanota'
  | 'rimborsi'
  | 'tesoreria'
  | 'rapporti'
  | 'eventi'
  | 'costituzione'
  | 'cariche'
  | 'assemblea'
  | 'consiglio'
  | 'presidenza'
  | 'albo'
  | 'volontari'
  | 'tirocini'
  | 'gdpr'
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
  const [rapporti, setRapporti] = useState<RapportoIstituzionale[]>([]);
  const [gdprRegistri, setGdprRegistri] = useState<VoceRegistroGdpr[]>([]);
  const [preventiviRunts, setPreventiviRunts] = useState<PreventivoRunts[]>([]);
  const [anagraficaEnte, setAnagraficaEnte] = useState<AnagraficaEnte | null>(null);
  const [tirocini, setTirocini] = useState<Tirocinio[]>([]);
  const [ricevuteFiscali, setRicevuteFiscali] = useState<RicevutaFiscale[]>([]);
  const [erogazioniNatura, setErogazioniNatura] = useState<ErogazioneNatura[]>([]);
  const [snapshotErrori, setSnapshotErrori] = useState<Record<string, string>>({});
  const [modaleAnagraficaAperto, setModaleAnagraficaAperto] = useState(false);
  const [modaleRipristinaAperto, setModaleRipristinaAperto] = useState(false);
  const [protocolloFocusAlbo, setProtocolloFocusAlbo] = useState<string | null>(null);
  const [backupInCorso, setBackupInCorso] = useState(false);
  const [esitoBackup, setEsitoBackup] = useState<{
    tipo: 'ok' | 'errore';
    testo: string;
    downloadUrl?: string;
    nomeFile?: string;
  } | null>(null);
  const backupBlobUrlRef = useRef<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [erroreLogin, setErroreLogin] = useState('');

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      if (!currentUser) {
        clearGoogleCalendarSession();
      }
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
      if (backupBlobUrlRef.current) {
        URL.revokeObjectURL(backupBlobUrlRef.current);
        backupBlobUrlRef.current = null;
      }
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
      setRapporti([]);
      setGdprRegistri([]);
      setPreventiviRunts([]);
      setAnagraficaEnte(null);
      setTirocini([]);
      setRicevuteFiscali([]);
      setErogazioniNatura([]);
      setAnagraficaEnteStampa(null);
      setSnapshotErrori({});
      return;
    }

    const clearSnapErr = (nomeCollezione: string) => {
      setSnapshotErrori((prev) => {
        if (!(nomeCollezione in prev)) return prev;
        const next = { ...prev };
        delete next[nomeCollezione];
        return next;
      });
    };

    const onSnapErr = (nomeCollezione: string) => (err: Error) => {
      setSnapshotErrori((prev) => ({
        ...prev,
        [nomeCollezione]: err?.message || 'Permesso negato o errore di sincronizzazione',
      }));
    };

    const unsubs = [
      onSnapshot(
        collection(db, 'soci'),
        (snap) => {
          clearSnapErr('soci');
          setSoci(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Socio, 'id'>) })));
        },
        onSnapErr('soci')
      ),
      onSnapshot(
        collection(db, 'primanota'),
        (snap) => {
          clearSnapErr('primanota');
          setMovimenti(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MovimentoPrimaNota, 'id'>) })));
        },
        onSnapErr('primanota')
      ),
      onSnapshot(
        collection(db, 'accantonamenti_riserve'),
        (snap) => {
          clearSnapErr('accantonamenti_riserve');
          setAccantonamenti(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RiservaAccantonamento, 'id'>) })));
        },
        onSnapErr('accantonamenti_riserve')
      ),
      onSnapshot(
        collection(db, 'rimborsi_spese'),
        (snap) => {
          clearSnapErr('rimborsi_spese');
          setRimborsi(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RichiestaRimborsoSpese, 'id'>) })));
        },
        onSnapErr('rimborsi_spese')
      ),
      onSnapshot(
        collection(db, 'eventi'),
        (snap) => {
          clearSnapErr('eventi');
          setEventi(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventoAssocia, 'id'>) })));
        },
        onSnapErr('eventi')
      ),
      onSnapshot(
        collection(db, 'turni'),
        (snap) => {
          clearSnapErr('turni');
          setTurni(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TurnoEvento, 'id'>) })));
        },
        onSnapErr('turni')
      ),
      onSnapshot(
        collection(db, 'cariche'),
        (snap) => {
          clearSnapErr('cariche');
          setCariche(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CaricaAssociativa, 'id'>) })));
        },
        onSnapErr('cariche')
      ),
      onSnapshot(
        collection(db, 'conv_assemblee'),
        (snap) => {
          clearSnapErr('conv_assemblee');
          setConvAssemblee(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ConvocazioneAssemblea, 'id'>) })));
        },
        onSnapErr('conv_assemblee')
      ),
      onSnapshot(
        collection(db, 'verb_assemblee'),
        (snap) => {
          clearSnapErr('verb_assemblee');
          setVerbAssemblee(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VerbaleAssemblea, 'id'>) })));
        },
        onSnapErr('verb_assemblee')
      ),
      onSnapshot(
        collection(db, 'conv_consigli'),
        (snap) => {
          clearSnapErr('conv_consigli');
          setConvConsigli(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ConvocazioneConsiglio, 'id'>) })));
        },
        onSnapErr('conv_consigli')
      ),
      onSnapshot(
        collection(db, 'verb_consigli'),
        (snap) => {
          clearSnapErr('verb_consigli');
          setVerbConsigli(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VerbaleConsiglio, 'id'>) })));
        },
        onSnapErr('verb_consigli')
      ),
      onSnapshot(
        collection(db, 'atti_presidente'),
        (snap) => {
          clearSnapErr('atti_presidente');
          setAttiPresidente(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttoPresidente, 'id'>) })));
        },
        onSnapErr('atti_presidente')
      ),
      onSnapshot(
        collection(db, 'fatture'),
        (snap) => {
          clearSnapErr('fatture');
          setFatture(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FatturaTesoriere, 'id'>) })));
        },
        onSnapErr('fatture')
      ),
      onSnapshot(
        collection(db, 'albo_protocollo'),
        (snap) => {
          clearSnapErr('albo_protocollo');
          setAlboAutonomo(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VoceAlboAutonoma, 'id'>) })));
        },
        onSnapErr('albo_protocollo')
      ),
      onSnapshot(
        collection(db, 'documenti_statutari'),
        (snap) => {
          clearSnapErr('documenti_statutari');
          setDocumentiStatutari(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DocumentoStatutario, 'id'>) }))
          );
        },
        onSnapErr('documenti_statutari')
      ),
      onSnapshot(
        collection(db, 'rapporti_istituzionali'),
        (snap) => {
          clearSnapErr('rapporti_istituzionali');
          setRapporti(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RapportoIstituzionale, 'id'>) }))
          );
        },
        onSnapErr('rapporti_istituzionali')
      ),
      onSnapshot(
        collection(db, 'gdpr_registri'),
        (snap) => {
          clearSnapErr('gdpr_registri');
          setGdprRegistri(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VoceRegistroGdpr, 'id'>) }))
          );
        },
        onSnapErr('gdpr_registri')
      ),
      onSnapshot(
        collection(db, 'preventivi_runts'),
        (snap) => {
          clearSnapErr('preventivi_runts');
          setPreventiviRunts(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PreventivoRunts, 'id'>) }))
          );
        },
        onSnapErr('preventivi_runts')
      ),
      onSnapshot(
        doc(db, 'anagrafica_ente', ANAGRAFICA_ENTE_DOC_ID),
        (snap) => {
          clearSnapErr('anagrafica_ente');
          const data = snap.exists()
            ? ({ id: snap.id, ...(snap.data() as Omit<AnagraficaEnte, 'id'>) } as AnagraficaEnte)
            : null;
          setAnagraficaEnte(data);
          setAnagraficaEnteStampa(data);
        },
        onSnapErr('anagrafica_ente')
      ),
      onSnapshot(
        collection(db, 'tirocini'),
        (snap) => {
          clearSnapErr('tirocini');
          setTirocini(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Tirocinio, 'id'>) })));
        },
        onSnapErr('tirocini')
      ),
      onSnapshot(
        collection(db, 'ricevute_fiscali'),
        (snap) => {
          clearSnapErr('ricevute_fiscali');
          setRicevuteFiscali(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RicevutaFiscale, 'id'>) }))
          );
        },
        onSnapErr('ricevute_fiscali')
      ),
      onSnapshot(
        collection(db, 'erogazioni_natura'),
        (snap) => {
          clearSnapErr('erogazioni_natura');
          setErogazioniNatura(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ErogazioneNatura, 'id'>) }))
          );
        },
        onSnapErr('erogazioni_natura')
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
        rapporti,
        tirocini,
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
      rapporti,
      tirocini,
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
      ...rapporti.map((r) => r.protocollo || ''),
      ...tirocini.map((t) => t.protocollo || ''),
    ].filter(Boolean),
    [vociAlbo, rimborsi, fatture, movimenti, accantonamenti, documentiStatutari, rapporti, tirocini]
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

  const riepilogoBackupLive = useMemo(() => {
    const allegatiAttesiCount = estraiAllegatoDocIdsAttesi({
      primanota: movimenti,
      rimborsiSpese: rimborsi,
      documentiStatutari,
      rapportiIstituzionali: rapporti,
    }).length;
    const totaleRecord =
      soci.length +
      movimenti.length +
      accantonamenti.length +
      rimborsi.length +
      fatture.length +
      rapporti.length +
      eventi.length +
      turni.length +
      documentiStatutari.length +
      cariche.length +
      convAssemblee.length +
      verbAssemblee.length +
      convConsigli.length +
      verbConsigli.length +
      attiPresidente.length +
      alboAutonomo.length +
      gdprRegistri.length +
      preventiviRunts.length +
      tirocini.length +
      ricevuteFiscali.length +
      erogazioniNatura.length +
      (anagraficaEnte ? 1 : 0);
    return { totaleRecord, allegatiAttesiCount };
  }, [
    soci.length,
    movimenti,
    accantonamenti.length,
    rimborsi,
    fatture.length,
    rapporti,
    eventi.length,
    turni.length,
    documentiStatutari,
    cariche.length,
    convAssemblee.length,
    verbAssemblee.length,
    convConsigli.length,
    verbConsigli.length,
    attiPresidente.length,
    alboAutonomo.length,
    gdprRegistri.length,
    preventiviRunts.length,
    tirocini.length,
    ricevuteFiscali.length,
    erogazioniNatura.length,
    anagraficaEnte,
  ]);

  const scaricaBackupIntegrale = async () => {
    if (backupInCorso) return;
    setBackupInCorso(true);
    if (backupBlobUrlRef.current) {
      URL.revokeObjectURL(backupBlobUrlRef.current);
      backupBlobUrlRef.current = null;
    }
    setEsitoBackup(null);

    try {
      const oggi = oggiLocaleIso();
      const nomeFile = `backup_gestionale_aps_${oggi}.json`;
      const allegatiIdsAttesi = estraiAllegatoDocIdsAttesi({
        primanota: movimenti,
        rimborsiSpese: rimborsi,
        documentiStatutari,
        rapportiIstituzionali: rapporti,
      });
      const { allegati, idMancanti } = await caricaAllegatiPerBackup(allegatiIdsAttesi);

      const backup = costruisciPayloadBackupIntegrale({
        soci,
        primanota: movimenti,
        accantonamentiRiserve: accantonamenti,
        rimborsiSpese: rimborsi,
        fatture,
        rapportiIstituzionali: rapporti,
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
        gdprRegistri,
        preventiviRunts,
        anagraficaEnte: anagraficaEnte ? [anagraficaEnte] : [],
        tirocini,
        ricevuteFiscali,
        erogazioniNatura,
        allegatiDocumenti: allegati,
        allegatiNonTrovati: idMancanti,
      });

      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      backupBlobUrlRef.current = url;
      const a = document.createElement('a');
      a.href = url;
      a.download = nomeFile;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      setEsitoBackup({
        tipo: idMancanti.length > 0 ? 'errore' : 'ok',
        downloadUrl: url,
        nomeFile,
        testo:
          idMancanti.length > 0
            ? `Backup v2.10 pronto con ${riepilogoBackupLive.totaleRecord} record e ${allegati.length} file allegati (${idMancanti.length} offline non raggiungibili).`
            : `Backup integrale v2.10 pronto (${riepilogoBackupLive.totaleRecord} record · ${allegati.length} file allegati inclusi).`,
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

  const dashboardAnalytics = useMemo(() => {
    const oggiIso = oggiLocaleIso();
    const annoCorrente = oggiIso.slice(0, 4);

    const bilancioAnno = calcolaBilancioRunts(movimenti, accantonamenti, annoCorrente);

    const sociAttivi = soci.filter((s) => s.stato !== 'cessato');
    const sociScaduti = sociAttivi.filter((s) => s.scadenzaQuota && s.scadenzaQuota < oggiIso).length;
    const sociInRegola = Math.max(0, sociAttivi.length - sociScaduti);
    const volontariAttivi = sociAttivi.filter((s) => s.isVolontario);
    const volontariConPolizza = volontariAttivi.filter(
      (s) => s.scadenzaAssicurazioneVolontario && s.scadenzaAssicurazioneVolontario >= oggiIso
    ).length;
    const volontariSenzaPolizza = Math.max(0, volontariAttivi.length - volontariConPolizza);

    const rimborsiInAttesa = rimborsi.filter(
      (r) => r.stato === 'presentata' || r.stato === 'approvata'
    );
    const totaleRimborsiInAttesa = rimborsiInAttesa.reduce(
      (acc, r) => acc + (r.totaleRimborso || 0),
      0
    );

    let creditiAperti = 0;
    let debitiAperti = 0;
    let fattureScadute = 0;
    for (const f of fatture) {
      const st = calcolaStatoFattura(f, movimenti, fatture, { dataRiferimentoOggi: oggiIso });
      if (st.tipoDocumento !== 'fattura' || st.statoScadenza === 'annullata') continue;
      if (st.statoScadenza === 'scaduta') fattureScadute += 1;
      if (f.direzione === 'emessa_vs_terzi') {
        creditiAperti += st.residuoAperto;
      } else {
        debitiAperti += st.residuoAperto;
      }
    }

    const statiRapporti = calcolaStatoRapporti(rapporti, movimenti, fatture, {
      dataOggi: oggiIso,
      tirocini,
    });
    const rapportiInAllerta = statiRapporti.filter(
      (s) => s.scaduto || s.preavvisoDisdettaAttivo || s.rendicontoInScadenza
    ).length;
    const trasparenzaPA = calcolaTrasparenzaLegge124(rapporti, movimenti, annoCorrente);
    const testArt6 = calcolaTestAttivitaDiverseArt6(bilancioAnno, annoCorrente);
    const riepilogo5x1000 = calcolaRiepilogo5x1000(movimenti, accantonamenti, oggiIso);
    const soglieLegge104 = calcolaSoglieLegge104(bilancioAnno, anagraficaEnte, annoCorrente);
    const statoTirocini = calcolaStatoGlobaleTirocini(tirocini, soci, anagraficaEnte, oggiIso);
    const gdprInScadenza = gdprRegistri.filter((g) => {
      if (g.tipologia !== 'richiesta_interessato' || g.stato !== 'aperto') return false;
      const ggPassati = g.dataRiferimento ? diffGiorniIso(g.dataRiferimento, oggiIso) : 0;
      const ggAllaScad = g.scadenzaRisposta ? diffGiorniIso(oggiIso, g.scadenzaRisposta) : 30 - ggPassati;
      return ggPassati >= 20 || ggAllaScad <= 10;
    }).length;
    const gdprScadute = gdprRegistri.filter((g) => {
      if (g.tipologia !== 'richiesta_interessato' || g.stato !== 'aperto') return false;
      const ggAllaScad = g.scadenzaRisposta
        ? diffGiorniIso(oggiIso, g.scadenzaRisposta)
        : 30 - (g.dataRiferimento ? diffGiorniIso(g.dataRiferimento, oggiIso) : 0);
      return ggAllaScad < 0;
    }).length;

    return {
      annoCorrente,
      bilancioAnno,
      sociAttiviCount: sociAttivi.length,
      sociInRegola,
      sociScaduti,
      volontariCount: volontariAttivi.length,
      volontariConPolizza,
      volontariSenzaPolizza,
      rimborsiInAttesaCount: rimborsiInAttesa.length,
      totaleRimborsiInAttesa: Number(totaleRimborsiInAttesa.toFixed(2)),
      creditiAperti: Number(creditiAperti.toFixed(2)),
      debitiAperti: Number(debitiAperti.toFixed(2)),
      fattureScadute,
      rapportiAttiviCount: rapporti.filter((r) => r.stato !== 'chiuso').length,
      rapportiInAllerta,
      trasparenzaPA,
      testArt6,
      soglieLegge104,
      statoTirocini,
      gdprInScadenza,
      gdprScadute,
      avvisi5x1000: riepilogo5x1000.avvisiScadenza,
    };
  }, [soci, movimenti, accantonamenti, rimborsi, fatture, rapporti, gdprRegistri, anagraficaEnte, tirocini]);

  const apriProtocolloInAlbo = useCallback((prot: string) => {
    setProtocolloFocusAlbo(prot);
    setModulo('albo');
  }, []);

  const consumaFocusAlbo = useCallback(() => {
    setProtocolloFocusAlbo(null);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F5F9] text-[#526075] font-medium">
        Avvio sistema in corso...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F5F9] p-4">
        <div className="w-full max-w-sm bg-white rounded-xl border border-[#DDE3ED] p-6">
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
  type NavBlock = {
    id: string;
    grouped?: boolean;
    mobileBgClass: string;
    items: NavItem[];
  };

  const navBlocks: NavBlock[] = [
    {
      id: 'top',
      mobileBgClass: 'bg-slate-100/95 border-slate-200',
      items: [{ id: 'dashboard', label: 'Cruscotto', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> }],
    },
    {
      id: 'agenda-eventi',
      grouped: true,
      mobileBgClass: 'bg-[#E6F4F7] border-[#B8DDE6]',
      items: [
        { id: 'agenda', label: 'Agenda', icon: <CalendarDays className="w-4 h-4 shrink-0" /> },
        { id: 'eventi', label: 'Eventi & Turni', icon: <CalendarRange className="w-4 h-4 shrink-0" /> },
      ],
    },
    {
      id: 'soci-organi',
      grouped: true,
      mobileBgClass: 'bg-[#EAF0F8] border-[#C8D6EA]',
      items: [
        { id: 'soci', label: 'Libro Soci', icon: <Users className="w-4 h-4 shrink-0" /> },
        { id: 'cariche', label: 'Cariche', icon: <Award className="w-4 h-4 shrink-0" /> },
        { id: 'volontari', label: 'Volontari & QR', icon: <HeartHandshake className="w-4 h-4 shrink-0" /> },
        { id: 'tirocini', label: 'Tirocini', icon: <GraduationCap className="w-4 h-4 shrink-0" /> },
      ],
    },
    {
      id: 'contabilita',
      grouped: true,
      mobileBgClass: 'bg-[#EDF7F2] border-[#C6E5D6]',
      items: [
        { id: 'primanota', label: 'Prima Nota', icon: <Wallet className="w-4 h-4 shrink-0" /> },
        { id: 'rimborsi', label: 'Rimborsi Spese', icon: <ReceiptText className="w-4 h-4 shrink-0" /> },
        { id: 'tesoreria', label: 'Tesoreria & Fatture', icon: <Receipt className="w-4 h-4 shrink-0" /> },
        { id: 'rapporti', label: 'Rapporti & Contratti', icon: <Building2 className="w-4 h-4 shrink-0" /> },
      ],
    },
    {
      id: 'atti-albo',
      grouped: true,
      mobileBgClass: 'bg-[#FEF8E7] border-[#EBD596]',
      items: [
        { id: 'assemblea', label: 'Assemblea Soci', icon: <Landmark className="w-4 h-4 shrink-0" /> },
        { id: 'consiglio', label: 'Consiglio & Verbali', icon: <FileText className="w-4 h-4 shrink-0" /> },
        { id: 'presidenza', label: 'Atti Presidente', icon: <Briefcase className="w-4 h-4 shrink-0" /> },
        { id: 'albo', label: 'Albo & Protocollo', icon: <BookMarked className="w-4 h-4 shrink-0" /> },
      ],
    },
    {
      id: 'normativa-privacy',
      grouped: true,
      mobileBgClass: 'bg-[#F3EEF9] border-[#D8C8EA]',
      items: [
        { id: 'costituzione', label: 'Costituzione & Statuto', icon: <Scale className="w-4 h-4 shrink-0" /> },
        { id: 'gdpr', label: 'GDPR & Privacy', icon: <ShieldCheck className="w-4 h-4 shrink-0" /> },
        { id: 'runts', label: 'RUNTS & PDF', icon: <FileSpreadsheet className="w-4 h-4 shrink-0" /> },
      ],
    },
  ];

  const navItems: NavItem[] = navBlocks.flatMap((block) => block.items);
  const attivoItem = navItems.find((n) => n.id === modulo);

  return (
    <DialogProvider>
    <div className="min-h-screen bg-[#F3F5F9] text-slate-800 flex flex-col md:flex-row">
      <aside className="hidden md:flex md:w-64 md:flex-col bg-[#162238] text-slate-200 p-4 justify-between print:hidden shrink-0 border-r border-[#0F192B]">
        <div>
          <button
            type="button"
            onClick={() => setModaleAnagraficaAperto(true)}
            title="Modifica Anagrafica Associativa & Dati Sociali (PDF)"
            className="w-full flex items-center gap-3 text-white px-2 py-3 border-b border-white/10 hover:bg-white/5 rounded-t-lg transition text-left cursor-pointer group"
          >
            <BrandLogo sizeClass="w-9 h-9" />
            <div className="min-w-0 flex-1">
              <div className="font-bold text-sm leading-tight truncate">{BRAND.nomeApp}</div>
              <div className="text-[11px] text-slate-300/80 truncate">
                {formatDenominazioneEnte(anagraficaEnte)}
              </div>
            </div>
            <Pencil className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#FFDC00] shrink-0 transition" />
          </button>
          <nav className="mt-3 space-y-2 max-h-[75vh] overflow-y-auto pr-1">
            {navBlocks.map((block) => {
              const buttons = block.items.map((item) => {
                const attivo = modulo === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setModulo(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition cursor-pointer whitespace-nowrap ${
                      attivo
                        ? 'bg-[#FFDC00] text-[#012169] font-bold shadow-xs'
                        : 'text-slate-300 font-semibold hover:bg-[#213252] hover:text-white'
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
                    className="rounded-xl border border-white/10 bg-white/[0.02] p-1.5 space-y-0.5"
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
          className="flex items-center gap-2 px-3 py-2 text-xs text-slate-300/80 hover:text-white transition pt-3 border-t border-white/10 cursor-pointer"
        >
          <LogOut className="w-4 h-4" /> Esci
        </button>
      </aside>

      <div className="flex-1 flex flex-col pb-24 md:pb-0 min-w-0">
        <header className="bg-white/95 backdrop-blur-xs border-b border-[#DDE3ED] px-4 md:px-6 py-3 flex items-center justify-between sticky top-0 z-10 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="md:hidden">
              <BrandLogo sizeClass="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-slate-900 text-sm sm:text-base tracking-tight truncate">
                {attivoItem?.label}
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton />
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                isOnline
                  ? 'bg-[#EDF7F2] text-[#1B7A54] border-[#C6E5D6]'
                  : 'bg-[#FEF8E7] text-[#B47B00] border-[#EBD596]'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {isOnline ? 'Online · Sincronizzato' : 'Offline · Salvataggio Locale'}
              </span>
              <span className="sm:hidden">{isOnline ? 'Online' : 'Offline'}</span>
            </span>
            <button onClick={() => signOut(auth)} className="md:hidden text-slate-500 p-1">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>

        <main className="p-4 md:p-6 max-w-6xl w-full mx-auto space-y-5">
          {Object.keys(snapshotErrori).length > 0 && (
            <div className="bg-red-50 border border-red-300 rounded-xl p-3.5 flex flex-wrap items-start justify-between gap-2 text-xs text-red-900">
              <div className="space-y-0.5">
                <div className="font-bold">Errore sincronizzazione Firestore</div>
                <div>
                  Impossibile leggere alcune collezioni ({Object.keys(snapshotErrori).join(', ')}). Verifica le regole di sicurezza o la connessione.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSnapshotErrori({})}
                className="px-2.5 py-1 rounded-lg bg-white border border-red-200 font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          )}
          {modulo === 'dashboard' && (
            <>
              <div className="space-y-4">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    01. Stato immediato &amp; alert prioritari
                  </h2>
                  <p className="text-xs text-[#526075] mt-0.5">
                    Indicatori live e promemoria operativi cliccabili per aprire direttamente la sezione interessata.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setModulo('soci')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setModulo('soci');
                    }
                  }}
                  className="bg-white p-4 sm:p-5 rounded-xl border border-[#DDE3ED] hover:border-[#1E3A6D]/40 text-left transition cursor-pointer"
                >
                  <HeaderCardInfo
                    infoTitolo="Soci a Libro"
                    infoTesto="Totale soci registrati nel Libro Soci e numero di volontari attivi coperti o da verificare per la polizza Art. 18 CTS. Clicca la card per aprire il Libro Soci."
                  >
                    <div className="text-xs font-semibold text-[#526075]">Soci a Libro</div>
                  </HeaderCardInfo>
                  <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {soci.length}
                  </div>
                  <div className="text-xs text-[#526075] mt-1.5 flex items-center justify-between gap-2">
                    <span>Volontari attivi: {dashboardAnalytics.volontariCount}</span>
                    <span className="font-semibold text-[#1E3A6D]">Apri →</span>
                  </div>
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setModulo('primanota')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setModulo('primanota');
                    }
                  }}
                  className="bg-white p-4 sm:p-5 rounded-xl border border-[#DDE3ED] hover:border-[#1E3A6D]/40 text-left transition cursor-pointer"
                >
                  <HeaderCardInfo
                    infoTitolo="Saldo Cassa + Banca"
                    infoTesto="Liquidità reale calcolata dai movimenti di Prima Nota (cassa contanti + conto corrente). Se presenti accantonamenti attivi, separa disponibilità libera e fondi vincolati."
                  >
                    <div className="text-xs font-semibold text-[#526075]">Saldo Cassa + Banca</div>
                  </HeaderCardInfo>
                  <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#1B7A54] mt-1">
                    {formatEuro(saldoTotale)}
                  </div>
                  <div className="text-xs text-[#526075] mt-1.5 flex items-center justify-between gap-2">
                    {saldiDashboard.totaleVincolato > 0 ? (
                      <span className="truncate">
                        Libera {formatEuro(saldiDashboard.disponibilitaLibera)} · Vinc. {formatEuro(saldiDashboard.totaleVincolato)}
                      </span>
                    ) : (
                      <span>Cassa + Banca reali</span>
                    )}
                    <span className="font-semibold text-[#1E3A6D] shrink-0">Apri →</span>
                  </div>
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setModulo('rimborsi')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setModulo('rimborsi');
                    }
                  }}
                  className="bg-white p-4 sm:p-5 rounded-xl border border-[#DDE3ED] hover:border-[#1E3A6D]/40 text-left transition cursor-pointer"
                >
                  <HeaderCardInfo
                    infoTitolo="Rimborsi & Fatture Aperte"
                    infoTesto="Conteggio e importo totale delle richieste di rimborso spese presentate o approvate ma non ancora liquidate in Prima Nota."
                  >
                    <div className="text-xs font-semibold text-[#526075]">Rimborsi &amp; Fatture Aperte</div>
                  </HeaderCardInfo>
                  <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {dashboardAnalytics.rimborsiInAttesaCount}
                    <span className="text-sm font-normal text-[#526075] ml-1.5">
                      da liquidare
                    </span>
                  </div>
                  <div className="text-xs text-[#526075] mt-1.5 flex items-center justify-between gap-2">
                    <span>
                      Tot. rimborsi: {formatEuro(dashboardAnalytics.totaleRimborsiInAttesa)}
                    </span>
                    <span className="font-semibold text-[#1E3A6D]">Apri →</span>
                  </div>
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setModulo('albo')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setModulo('albo');
                    }
                  }}
                  className="bg-white p-4 sm:p-5 rounded-xl border border-[#DDE3ED] hover:border-[#1E3A6D]/40 text-left transition cursor-pointer"
                >
                  <HeaderCardInfo
                    infoTitolo="Albo & Contratti Attivi"
                    infoTesto="Numero totale di atti protocollati nell'Albo unificato e contratti/rapporti istituzionali attualmente aperti con relativi avvisi di scadenza."
                  >
                    <div className="text-xs font-semibold text-[#526075]">Albo &amp; Contratti Attivi</div>
                  </HeaderCardInfo>
                  <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#1E3A6D] mt-1">
                    {vociAlbo.length}
                  </div>
                  <div className="text-xs text-[#526075] mt-1.5 flex items-center justify-between gap-2">
                    <span>
                      Contratti attivi: {dashboardAnalytics.rapportiAttiviCount}
                      {dashboardAnalytics.rapportiInAllerta > 0
                        ? ` (${dashboardAnalytics.rapportiInAllerta} avvisi)`
                        : ''}
                    </span>
                    <span className="font-semibold text-[#1E3A6D]">Apri →</span>
                  </div>
                </div>
              </div>

              {(dashboardAnalytics.fattureScadute > 0 ||
                dashboardAnalytics.rapportiInAllerta > 0 ||
                dashboardAnalytics.volontariSenzaPolizza > 0 ||
                dashboardAnalytics.trasparenzaPA.obbligoPubblicazione ||
                (dashboardAnalytics.testArt6.hasAttivitaDiverse && !dashboardAnalytics.testArt6.conforme) ||
                dashboardAnalytics.soglieLegge104.note.length > 0 ||
                dashboardAnalytics.gdprInScadenza > 0 ||
                dashboardAnalytics.avvisi5x1000 > 0 ||
                dashboardAnalytics.statoTirocini.zeroVolontariConTirocini ||
                dashboardAnalytics.statoTirocini.unilavMancanti > 0 ||
                dashboardAnalytics.statoTirocini.alertaQuotaSuperata ||
                dashboardAnalytics.statoTirocini.inScadenza30gg > 0) && (
                <div className="bg-[#FEF8E7] border border-[#EBD596] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-800">
                  <div className="space-y-1">
                    <div className="font-bold text-[#8A5D00]">
                      Promemoria Operativi e Scadenze Associative
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#526075]">
                      {dashboardAnalytics.volontariSenzaPolizza > 0 && (
                        <span>
                          Polizza Art. 18 da verificare per {dashboardAnalytics.volontariSenzaPolizza} volontari
                        </span>
                      )}
                      {dashboardAnalytics.fattureScadute > 0 && (
                        <span>
                          Fatture scadute aperte: {dashboardAnalytics.fattureScadute}
                        </span>
                      )}
                      {dashboardAnalytics.rapportiInAllerta > 0 && (
                        <span>
                          Contratti/rendiconti con avviso scadenza: {dashboardAnalytics.rapportiInAllerta}
                        </span>
                      )}
                      {dashboardAnalytics.trasparenzaPA.obbligoPubblicazione && (
                        <span>
                          Contributi PA {dashboardAnalytics.annoCorrente} ≥ 10.000 € (obbligo L. 124 entro{' '}
                          {dashboardAnalytics.trasparenzaPA.scadenzaPubblicazione})
                        </span>
                      )}
                      {dashboardAnalytics.testArt6.hasAttivitaDiverse && !dashboardAnalytics.testArt6.conforme && (
                        <span className="text-[#A62639] font-semibold">
                          Art. 6 CTS: attività diverse fuori soglia DM 107/2021 ({dashboardAnalytics.testArt6.quotaEntratePct}% entrate / {dashboardAnalytics.testArt6.quotaCostiPct}% costi)
                        </span>
                      )}
                      {dashboardAnalytics.soglieLegge104.note.length > 0 && (
                        <span className="text-[#A62639] font-semibold">
                          L. 104/2024: {dashboardAnalytics.soglieLegge104.etichettaBilancio}
                        </span>
                      )}
                      {dashboardAnalytics.gdprInScadenza > 0 && (
                        <span className="text-[#A62639] font-semibold">
                          GDPR Art. 12.3: {dashboardAnalytics.gdprInScadenza} richieste interessati in scadenza
                          {dashboardAnalytics.gdprScadute > 0 ? ` (${dashboardAnalytics.gdprScadute} scadute!)` : ''}
                        </span>
                      )}
                      {dashboardAnalytics.avvisi5x1000 > 0 && (
                        <span className="text-[#8A5D00] font-semibold">
                          5x1000: {dashboardAnalytics.avvisi5x1000} rendicontazioni in scadenza/scadute
                        </span>
                      )}
                      {dashboardAnalytics.statoTirocini.zeroVolontariConTirocini && (
                        <span className="text-[#A62639] font-semibold">
                          Tirocini: 0 volontari attivi (verifica prevalenza Art. 35 CTS)
                        </span>
                      )}
                      {dashboardAnalytics.statoTirocini.unilavMancanti > 0 && (
                        <span className="text-[#A62639] font-semibold">
                          Tirocini Puglia: {dashboardAnalytics.statoTirocini.unilavMancanti} UNILAV da inviare
                        </span>
                      )}
                      {dashboardAnalytics.statoTirocini.alertaQuotaSuperata && (
                        <span className="text-[#A62639] font-semibold">
                          Tirocini Puglia: quota massima L.R. 26/2023 superata
                        </span>
                      )}
                      {dashboardAnalytics.statoTirocini.inScadenza30gg > 0 && (
                        <span className="text-[#8A5D00] font-semibold">
                          Tirocini in scadenza entro 30 gg: {dashboardAnalytics.statoTirocini.inScadenza30gg}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(dashboardAnalytics.statoTirocini.zeroVolontariConTirocini ||
                      dashboardAnalytics.statoTirocini.unilavMancanti > 0 ||
                      dashboardAnalytics.statoTirocini.alertaQuotaSuperata ||
                      dashboardAnalytics.statoTirocini.inScadenza30gg > 0) && (
                      <button
                        type="button"
                        onClick={() => setModulo('tirocini')}
                        className="px-3 py-1.5 rounded-lg bg-white border border-[#EBD596] hover:bg-[#FEF3D1] font-semibold text-[#8A5D00] cursor-pointer"
                      >
                        Verifica Tirocini →
                      </button>
                    )}
                    {((dashboardAnalytics.testArt6.hasAttivitaDiverse && !dashboardAnalytics.testArt6.conforme) ||
                      dashboardAnalytics.soglieLegge104.note.length > 0 ||
                      dashboardAnalytics.avvisi5x1000 > 0) && (
                      <button
                        type="button"
                        onClick={() => setModulo('runts')}
                        className="px-3 py-1.5 rounded-lg bg-white border border-[#EBD596] hover:bg-[#FEF3D1] font-semibold text-[#8A5D00] cursor-pointer"
                      >
                        Verifica RUNTS →
                      </button>
                    )}
                    {dashboardAnalytics.gdprInScadenza > 0 && (
                      <button
                        type="button"
                        onClick={() => setModulo('gdpr')}
                        className="px-3 py-1.5 rounded-lg bg-white border border-[#EBD596] hover:bg-[#FEF3D1] font-semibold text-[#8A5D00] cursor-pointer"
                      >
                        Verifica GDPR →
                      </button>
                    )}
                    {dashboardAnalytics.fattureScadute > 0 && (
                      <button
                        type="button"
                        onClick={() => setModulo('tesoreria')}
                        className="px-3 py-1.5 rounded-lg bg-white border border-[#EBD596] hover:bg-[#FEF3D1] font-semibold text-[#8A5D00] cursor-pointer"
                      >
                        Verifica Fatture →
                      </button>
                    )}
                    {dashboardAnalytics.rapportiInAllerta > 0 && (
                      <button
                        type="button"
                        onClick={() => setModulo('rapporti')}
                        className="px-3 py-1.5 rounded-lg bg-white border border-[#EBD596] hover:bg-[#FEF3D1] font-semibold text-[#8A5D00] cursor-pointer"
                      >
                        Verifica Contratti →
                      </button>
                    )}
                  </div>
                </div>
              )}
              </div>

              <div className="pt-5 border-t border-[#DDE3ED] space-y-4">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    02. Analisi grafica &amp; confronti
                  </h2>
                  <p className="text-xs text-[#526075] mt-0.5">
                    Ripartizione liquidità, regolarità soci/volontari e andamento economico annuale per cassa.
                  </p>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <GraficoCiambella
                  titolo="Distribuzione Liquidità Cassa & Banca"
                  sottotitolo="Saldi reali disponibili separati dalle riserve vincolate (5x1000 / progetti)"
                  etichettaCentro="Liquidità"
                  valoreCentro={formatEuro(saldoTotale)}
                  messaggioVuoto="Nessun movimento registrato in Prima Nota."
                  azioneVuoto={{ label: 'Registra primo movimento', onClick: () => setModulo('primanota') }}
                  segmenti={[
                    {
                      id: 'banca-libera',
                      label: 'Banca disponibile',
                      value: Math.max(0, saldiDashboard.banca - saldiDashboard.vincolatoBanca),
                      color: PALETTE_RIPOSANTE.blu,
                      formattedValue: formatEuro(
                        Math.max(0, saldiDashboard.banca - saldiDashboard.vincolatoBanca)
                      ),
                      hint: 'Fondi liberi su conto corrente bancario',
                      onClick: () => setModulo('primanota'),
                    },
                    {
                      id: 'cassa-libera',
                      label: 'Cassa contanti',
                      value: Math.max(0, saldiDashboard.cassa - saldiDashboard.vincolatoCassa),
                      color: PALETTE_RIPOSANTE.verde,
                      formattedValue: formatEuro(
                        Math.max(0, saldiDashboard.cassa - saldiDashboard.vincolatoCassa)
                      ),
                      hint: 'Liquidità contanti disponibile in sede',
                      onClick: () => setModulo('primanota'),
                    },
                    {
                      id: 'vincolata',
                      label: 'Riserve vincolate',
                      value: Math.max(0, saldiDashboard.totaleVincolato),
                      color: PALETTE_RIPOSANTE.ocra,
                      formattedValue: formatEuro(saldiDashboard.totaleVincolato),
                      hint: 'Accantonamenti dedicati (non riducono il Modello D)',
                      onClick: () => setModulo('primanota'),
                    },
                  ]}
                />

                <GraficoCiambella
                  titolo="Stato Soci & Volontari Art. 18"
                  sottotitolo="Regolarità quote associative e copertura assicurativa volontari"
                  etichettaCentro="Soci attivi"
                  valoreCentro={`${dashboardAnalytics.sociAttiviCount}`}
                  messaggioVuoto="Nessun socio iscritto a Libro Soci."
                  azioneVuoto={{ label: 'Inserisci primo socio', onClick: () => setModulo('soci') }}
                  segmenti={[
                    {
                      id: 'soci-regola',
                      label: 'Quote in regola',
                      value: dashboardAnalytics.sociInRegola,
                      color: PALETTE_RIPOSANTE.verde,
                      formattedValue: `${dashboardAnalytics.sociInRegola}`,
                      hint: 'Soci con quota sociale in corso di validità',
                      onClick: () => setModulo('soci'),
                    },
                    {
                      id: 'soci-scaduti',
                      label: 'Quote scadute',
                      value: dashboardAnalytics.sociScaduti,
                      color: PALETTE_RIPOSANTE.ocra,
                      formattedValue: `${dashboardAnalytics.sociScaduti}`,
                      hint: 'Soci da sollecitare per rinnovo quota annuale',
                      onClick: () => setModulo('soci'),
                    },
                    {
                      id: 'vol-ok',
                      label: 'Volontari assicurati',
                      value: dashboardAnalytics.volontariConPolizza,
                      color: PALETTE_RIPOSANTE.blu,
                      formattedValue: `${dashboardAnalytics.volontariConPolizza}`,
                      hint: 'Copertura polizza Art. 18 CTS attiva',
                      onClick: () => setModulo('volontari'),
                    },
                    {
                      id: 'vol-alert',
                      label: 'Volontari polizza scaduta',
                      value: dashboardAnalytics.volontariSenzaPolizza,
                      color: PALETTE_RIPOSANTE.cremisi,
                      formattedValue: `${dashboardAnalytics.volontariSenzaPolizza}`,
                      hint: 'Aggiornare data polizza nel Libro Soci prima dei turni',
                      onClick: () => setModulo('volontari'),
                    },
                  ]}
                />
              </div>

              <GraficoBarreConfronto
                titolo={`Andamento Economico & Scadenze ${dashboardAnalytics.annoCorrente}`}
                sottotitolo="Confronto rapido per cassa Modello D RUNTS, partite aperte e soglia trasparenza contributi pubblici L. 124/2017"
                righe={[
                  {
                    id: 'entrate',
                    label: 'Entrate incassate anno corrente (Modello D RUNTS)',
                    valore: dashboardAnalytics.bilancioAnno.totEntrate,
                    formattedValue: formatEuro(dashboardAnalytics.bilancioAnno.totEntrate),
                    color: PALETTE_RIPOSANTE.verde,
                    nota: `Avanzo/Disavanzo attuale esercizio: ${formatEuro(dashboardAnalytics.bilancioAnno.avanzo)}`,
                  },
                  {
                    id: 'uscite',
                    label: 'Uscite pagate anno corrente (Modello D RUNTS)',
                    valore: dashboardAnalytics.bilancioAnno.totUscite,
                    formattedValue: formatEuro(dashboardAnalytics.bilancioAnno.totUscite),
                    color: PALETTE_RIPOSANTE.cremisi,
                  },
                  {
                    id: 'crediti',
                    label: 'Crediti da incassare su fatture fiscali emesse',
                    valore: dashboardAnalytics.creditiAperti,
                    formattedValue: formatEuro(dashboardAnalytics.creditiAperti),
                    color: PALETTE_RIPOSANTE.blu,
                  },
                  {
                    id: 'debiti',
                    label: 'Debiti da pagare su fatture fornitori ricevute',
                    valore: dashboardAnalytics.debitiAperti,
                    formattedValue: formatEuro(dashboardAnalytics.debitiAperti),
                    color: PALETTE_RIPOSANTE.ocra,
                  },
                  {
                    id: 'pa-l124',
                    label: `Contributi Pubblici PA L. 124/2017 (soglia obbligo ${formatEuro(SOGLIA_TRASPARENZA_L124)})`,
                    valore: dashboardAnalytics.trasparenzaPA.totaleComplessivoPubblico,
                    formattedValue: formatEuro(
                      dashboardAnalytics.trasparenzaPA.totaleComplessivoPubblico
                    ),
                    color: dashboardAnalytics.trasparenzaPA.obbligoPubblicazione
                      ? PALETTE_RIPOSANTE.ocra
                      : PALETTE_RIPOSANTE.bluChiaro,
                    nota: dashboardAnalytics.trasparenzaPA.obbligoPubblicazione
                      ? `Soglia superata: pubblicazione obbligatoria entro ${dashboardAnalytics.trasparenzaPA.scadenzaPubblicazione}`
                      : 'Sotto la soglia di pubblicazione obbligatoria annuale',
                  },
                ]}
              />
              </div>

              <div className="pt-5 border-t border-[#DDE3ED] space-y-3">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    03. Guida rapida al gestionale
                  </h2>
                </div>
                <GuidaModulo
                titolo="Come orientarsi nel Gestionale APS (Guida rapida per chi inizia)"
                sintesi="Clicca per leggere in 3 punti semplici il collegamento tra Soci, Prima Nota, Fatture e RUNTS"
                punti={[
                  {
                    titolo: '1. Soci, Volontari e Organi',
                    dettaglio:
                      'Inserisci i soci nel Libro Soci, indica chi svolge attività di volontariato (con data polizza Art. 18) e registra verbali di Assemblea, Consiglio e Cariche nell’Albo unico.',
                  },
                  {
                    titolo: '2. Denaro Reale & Fatture',
                    dettaglio:
                      'Il rendiconto RUNTS segue il principio di cassa: contano solo gli incassi e i pagamenti effettivamente registrati in Prima Nota. Puoi emettere Pro-Forma senza valore fiscale e convertirle dopo l’incasso.',
                  },
                  {
                    titolo: '3. Contratti, Rimborsi & Trasparenza',
                    dettaglio:
                      'I rimborsi spese controllano i limiti di legge (10 €/gg e 150 €/mese autocertificati). In Rapporti & Contratti tieni sotto controllo conti IBAN, polizze, noleggi e soglia PA L. 124/2017.',
                  },
                ]}
              />
              </div>

              <div className="pt-5 border-t border-[#DDE3ED] space-y-4">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    04. Configurazione ente &amp; sicurezza dati
                  </h2>
                  <p className="text-xs text-[#526075] mt-0.5">
                    Anagrafica propagata su PDF/XML e strumenti di backup e ripristino integrale dell&apos;archivio.
                  </p>
                </div>
                <div className="bg-white p-5 rounded-xl border border-[#DDE3ED] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <HeaderCardInfo
                    infoTitolo="Anagrafica Associativa & Dati Sociali"
                    infoTesto="Centralizza denominazione ETS/RUNTS, C.F., P.IVA, sede legale, firma grafica interna del Legale Rappresentante, esercizi chiusi e regime fiscale XML: modifica una sola volta e si aggiornano automaticamente tutti gli output PDF e FatturaPA."
                  >
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#1E3A6D] shrink-0" />
                      Anagrafica Associativa &amp; Dati Sociali (PDF)
                    </h3>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                        anagraficaEnte?.codiceFiscale || anagraficaEnte?.indirizzoSedeLegale
                          ? 'bg-[#EDF7F2] text-[#1B7A54]'
                          : 'bg-[#FEF8E7] text-[#8A5D00]'
                      }`}
                    >
                      {anagraficaEnte?.codiceFiscale || anagraficaEnte?.indirizzoSedeLegale
                        ? 'Configurata'
                        : 'Da completare'}
                    </span>
                  </div>
                  </HeaderCardInfo>
                  <div className="text-xs text-[#526075] space-y-0.5">
                    <div className="font-bold text-[#012169]">
                      {formatDenominazioneEnte(anagraficaEnte)}
                    </div>
                    {anagraficaEnte ? (
                      <>
                        {(anagraficaEnte.codiceFiscale || anagraficaEnte.partitaIva) && (
                          <div className="font-mono text-[11px]">
                            {[
                              anagraficaEnte.codiceFiscale
                                ? `C.F.: ${anagraficaEnte.codiceFiscale}`
                                : '',
                              anagraficaEnte.partitaIva
                                ? `P.IVA: ${anagraficaEnte.partitaIva}`
                                : '',
                              anagraficaEnte.iscrittaRunts && anagraficaEnte.numeroRepertorioRunts
                                ? `RUNTS rep. ${anagraficaEnte.numeroRepertorioRunts}`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                        {formatIndirizzoSedeLegale(anagraficaEnte) && (
                          <div>Sede legale: {formatIndirizzoSedeLegale(anagraficaEnte)}</div>
                        )}
                        {(anagraficaEnte.email || anagraficaEnte.telefono) && (
                          <div>
                            {[
                              anagraficaEnte.email,
                              anagraficaEnte.telefono ? `Tel. ${anagraficaEnte.telefono}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="italic">
                        Inserisci C.F., eventuale P.IVA, stato RUNTS (ETS), sede legale, email e telefono: verranno stampati automaticamente su tutti i 16 output PDF e nell&apos;XML FatturaPA.
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModaleAnagraficaAperto(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#1E3A6D] hover:bg-[#294982] text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Modifica Dati Sociali
                </button>
              </div>

              <div className="bg-white p-5 rounded-xl border border-[#DDE3ED] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <HeaderCardInfo
                    infoTitolo="Sicurezza e Portabilità Dati"
                    infoTesto="Esporta l'intero archivio Firestore (23 collezioni, allegati Base64 e metadati) in JSON v2.10 per backup locale o disaster recovery. Il ripristino supporta sia Unisci (non distruttivo) sia Sovrascrivi (con doppia conferma) preservando i backup precedenti v2.6–v2.9."
                  >
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-sm text-slate-900">Sicurezza e Portabilità Dati</h3>
                    <span className="text-[11px] font-mono tabular-nums font-semibold text-[#1E3A6D] bg-[#EAF0F8] px-2 py-0.5 rounded-md">
                      23 collezioni · {riepilogoBackupLive.totaleRecord} record · {riepilogoBackupLive.allegatiAttesiCount} allegati
                    </span>
                  </div>
                  </HeaderCardInfo>
                  <p className="text-xs text-[#526075] mt-0.5">
                    Scarica o ripristina copia integrale JSON v2.10 (compatibile con v2.6–v2.9). Include tutte le sezioni associative, Registro Ricevute Fiscali, Erogazioni in Natura, Tirocini &amp; Convenzioni, Anagrafica Ente, GDPR, Preventivi RUNTS e file allegati Base64 / metadati Storage.
                  </p>
                  {esitoBackup && (
                    <div
                      className={`text-xs font-medium mt-1.5 flex flex-wrap items-center gap-2 ${
                        esitoBackup.tipo === 'ok' ? 'text-[#1B7A54]' : 'text-[#B47B00]'
                      }`}
                    >
                      <span>{esitoBackup.testo}</span>
                      {esitoBackup.downloadUrl && esitoBackup.nomeFile && (
                        <a
                          href={esitoBackup.downloadUrl}
                          download={esitoBackup.nomeFile}
                          className="underline font-semibold text-[#1E3A6D] hover:text-[#294982]"
                        >
                          Salva manualmente ({esitoBackup.nomeFile})
                        </a>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setModaleRipristinaAperto(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-slate-50 border border-[#C8D6EA] text-[#1E3A6D] rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <UploadCloud className="w-4 h-4" />
                    Ripristina Backup JSON
                  </button>
                  <button
                    type="button"
                    disabled={backupInCorso}
                    onClick={scaricaBackupIntegrale}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#1E3A6D] hover:bg-[#294982] disabled:opacity-60 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <DatabaseBackup className="w-4 h-4" />
                    {backupInCorso ? 'Esportazione in corso...' : 'Scarica Backup JSON'}
                  </button>
                </div>
              </div>
              </div>
            </>
          )}

          {modulo === 'soci' && (
            <ModuloSoci
              soci={soci}
              protocolliEsistenti={protocolliEsistenti}
              anagraficaEnte={anagraficaEnte}
              movimenti={movimenti}
              cariche={cariche}
              rimborsi={rimborsi}
              turni={turni}
              verbAssemblee={verbAssemblee}
              verbConsigli={verbConsigli}
              tirocini={tirocini}
            />
          )}
          {modulo === 'primanota' && (
            <ModuloPrimaNota
              movimenti={movimenti}
              accantonamenti={accantonamenti}
              rapporti={rapporti}
              tirocini={tirocini}
              eventi={eventi}
              ricevuteFiscali={ricevuteFiscali}
              rimborsi={rimborsi}
              soci={soci}
              protocolliEsistenti={protocolliEsistenti}
              anagraficaEnte={anagraficaEnte}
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
              rapporti={rapporti}
              tirocini={tirocini}
              protocolliEsistenti={protocolliEsistenti}
            />
          )}
          {modulo === 'rapporti' && (
            <ModuloRapportiIstituzionali
              rapporti={rapporti}
              movimenti={movimenti}
              fatture={fatture}
              accantonamenti={accantonamenti}
              verbConsigli={verbConsigli}
              tirocini={tirocini}
              protocolliEsistenti={protocolliEsistenti}
              onApriTirocini={() => setModulo('tirocini')}
            />
          )}
          {modulo === 'agenda' && (
            <ModuloAgenda
              eventi={eventi}
              turni={turni}
              anagraficaEnte={anagraficaEnte}
              onApriEventi={() => setModulo('eventi')}
              onApriAnagrafica={() => setModaleAnagraficaAperto(true)}
            />
          )}
          {modulo === 'eventi' && (
            <ModuloEventiTurni
              eventi={eventi}
              turni={turni}
              soci={soci}
              movimenti={movimenti}
              rimborsi={rimborsi}
            />
          )}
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
            <ModuloAttiPresidente
              atti={attiPresidente}
              protocolliEsistenti={protocolliEsistenti}
              movimenti={movimenti}
            />
          )}
          {modulo === 'albo' && (
            <ModuloAlboProtocollo
              voci={vociAlbo}
              protocolliEsistenti={protocolliEsistenti}
              verbConsigli={verbConsigli}
              movimenti={movimenti}
              rimborsi={rimborsi}
              documentiStatutari={documentiStatutari}
              protocolloFocus={protocolloFocusAlbo}
              onConsumaFocus={consumaFocusAlbo}
            />
          )}
          {modulo === 'volontari' && (
            <ModuloVolontariTessere soci={soci} anagraficaEnte={anagraficaEnte} />
          )}
          {modulo === 'tirocini' && (
            <ModuloTirocini
              tirocini={tirocini}
              soci={soci}
              cariche={cariche}
              rapporti={rapporti}
              movimenti={movimenti}
              fatture={fatture}
              protocolliEsistenti={protocolliEsistenti}
              anagraficaEnte={anagraficaEnte}
              onApriPrimaNota={() => setModulo('primanota')}
              onApriAnagrafica={() => setModaleAnagraficaAperto(true)}
              onApriRapporti={() => setModulo('rapporti')}
            />
          )}
          {modulo === 'gdpr' && <ModuloGdpr voci={gdprRegistri} soci={soci} />}
          {modulo === 'runts' && (
            <ModuloRunts
              movimenti={movimenti}
              accantonamenti={accantonamenti}
              fatture={fatture}
              rapporti={rapporti}
              preventivi={preventiviRunts}
              ricevuteFiscali={ricevuteFiscali}
              erogazioniNatura={erogazioniNatura}
              soci={soci}
              anagraficaEnte={anagraficaEnte}
            />
          )}
        </main>
      </div>

      <ModaleAnagraficaEnte
        aperto={modaleAnagraficaAperto}
        anagrafica={anagraficaEnte}
        onChiudi={() => setModaleAnagraficaAperto(false)}
      />

      <ModaleRipristinaBackup
        aperto={modaleRipristinaAperto}
        onChiudi={() => setModaleRipristinaAperto(false)}
        conteggiAttuali={{
          soci: soci.length,
          primanota: movimenti.length,
          accantonamentiRiserve: accantonamenti.length,
          rimborsiSpese: rimborsi.length,
          fatture: fatture.length,
          rapportiIstituzionali: rapporti.length,
          eventi: eventi.length,
          turni: turni.length,
          documentiStatutari: documentiStatutari.length,
          cariche: cariche.length,
          convAssemblee: convAssemblee.length,
          verbAssemblee: verbAssemblee.length,
          convConsigli: convConsigli.length,
          verbConsigli: verbConsigli.length,
          attiPresidente: attiPresidente.length,
          alboProtocollo: alboAutonomo.length,
          gdprRegistri: gdprRegistri.length,
          preventiviRunts: preventiviRunts.length,
          anagraficaEnte: anagraficaEnte ? 1 : 0,
          tirocini: tirocini.length,
          ricevuteFiscali: ricevuteFiscali.length,
          erogazioniNatura: erogazioniNatura.length,
          allegatiDocumenti: riepilogoBackupLive.allegatiAttesiCount,
        }}
        onCompletato={(messaggio) =>
          setEsitoBackup({
            tipo: 'ok',
            testo: messaggio,
          })
        }
      />

      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-xs border-t border-[#DDE3ED] px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] z-20 print:hidden">
        <div className="flex items-stretch gap-1.5 overflow-x-auto [scrollbar-width:thin] pb-0.5">
          {navBlocks.map((block) => (
            <div
              key={block.id}
              className={`flex items-stretch gap-0.5 shrink-0 rounded-xl border p-1 ${block.mobileBgClass}`}
            >
              {block.items.map((item) => {
                const attivo = modulo === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setModulo(item.id)}
                    className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 min-w-[54px] max-w-[74px] shrink-0 transition cursor-pointer ${
                      attivo
                        ? 'bg-[#FFDC00] text-[#012169] shadow-xs ring-1 ring-[#012169]/30 font-bold'
                        : 'text-slate-700 hover:bg-white/60 font-medium'
                    }`}
                  >
                    {item.icon}
                    <span className="text-[9.5px] leading-[1.1] text-center break-words">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </nav>
    </div>
    </DialogProvider>
  );
}