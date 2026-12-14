# Project State — E2S gestionale (`easy2speak APS`)

- **Ultimo aggiornamento**: 2026-12-14
- **Richiesta corrente**: #22 (2026-12-14)
- **Sprint attivo / completato**: Sprint 09 (2026-12-14) — Convocazione WhatsApp selettiva con titolo e corpo messaggio editabili in `ModuloAssembleaSoci.tsx` (1ª/2ª convocazione, Soci Ordinari / Fondatori / Entrambi) e `ModuloConsiglioDirettivo.tsx` (soli membri attivi del Consiglio Direttivo tramite `cariche`)
- **Stato build / typecheck**: `vite build` OK, `tsc --noEmit` OK

## Architettura Cristallizzata
- **Stack**: React 19, Vite 8, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), `vite-plugin-pwa`, `firebase` (`Auth`, `Firestore` offline-first `persistentLocalCache`, `Storage`), `lucide-react`, `qrcode.react`.
- **Entry & Config**:
  - `index.html` (inclusi meta PWA/iOS e `apple-touch-icon`), `metadata.json`, `package.json` (`name: "e2s"`, sole dipendenze frontend reali), `.gitignore` (esclude `dist/`, `node_modules/`, `.env*`, `bun.lock`, `.aistudio/`, `public/assets/aistudio/`).
  - `vite.config.ts` (porta `3000`, `0.0.0.0`, `DISABLE_HMR`, `VitePWA` con `id: '/'`, `short_name: 'E2S'`, `icons` 192/512/maskable, `globIgnores: ['assets/aistudio/**']`, `devOptions.enabled: true`, `maximumFileSizeToCacheInBytes: 5 MiB`).
  - `tsconfig.json` (con `vite-plugin-pwa/client`), `.env.example` (documentazione override `VITE_FIREBASE_*`).
  - `public/`: `logo.png`, `favicon.svg`, `icons.svg`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png`.
- **Core (`src/`)**:
  - `src/firebase.ts`: inizializzazione progetto `easy2-speak` (`auth`, `db` IndexedDB multi-tab, `storage`), fallback da config `easy2_firebase_1f118989.txt` / env `VITE_FIREBASE_*`.
  - `src/branding.ts`: `BRAND` (`E2S gestionale`, `easy2speak APS`, palette `#012169` / `#ffdc00` / `#c8102e`).
  - `src/types.ts`: modelli dominio APS, `VoceAlboAutonoma`, `VoceAlboProtocollo` tracciabile (`sourceCollection`, `sourceId`), costanti `VOCI_RUNTS_ENTRATE` / `VOCI_RUNTS_USCITE`.
  - `src/utils/protocollo.ts`: `generaNumeroProtocollo`, `formatEuro`, `costruisciAlboProtocollo` (aggregazione 7 collezioni: `albo_protocollo` + 6 collezioni organi).
  - `src/utils/allegatiStorage.ts`: validazione, compressione client JPEG, salvataggio Base64 `< 980 KB` su `allegati_documenti`.
  - `src/utils/whatsapp.ts`: normalizzazione numeri telefonici WhatsApp (`+39`), formattazione date `DD/MM/YYYY`, template modificabili Assemblea Soci e Consiglio Direttivo, composizione titolo in grassetto `*...*` + corpo e generazione link `https://wa.me/...` (Sprint 09).
  - `src/components/DialogProvider.tsx`: provider modale di conferma asincrona (`conferma()`) e toast notifiche (`notifica()`) in-app compatibili con ambiente `<iframe>` (Sprint 06).
  - `src/components/PWAInstallButton.tsx`: hook `beforeinstallprompt` + modale guida Safari iOS montato in header `App.tsx` (Sprint 07).
  - `src/App.tsx`: gate `onAuthStateChanged` (`signInWithEmailAndPassword`), `DialogProvider` wrapper autenticato, 13 listener `onSnapshot` (inclusa `albo_protocollo`), propagazione `cariche` a `ModuloConsiglioDirettivo`, sidebar raggruppata (`navBlocks`: top Cruscotto, 3 gruppi bordati, fondo Eventi/RUNTS) sincronizzata con mobile/header, `PWAInstallButton`, indicatore online/offline responsive, export JSON backup integrale `v2.2`.
- **Moduli (`src/components/`) — Matrice CRUD**:
  1. `ModuloSoci.tsx` (`soci`): CRUD completo + `DialogProvider` (Sprint 01 + Sprint 06).
  2. `ModuloPrimaNota.tsx` (`primanota`): CRUD completo + gestione differita rimozione `allegati_documenti` con `Promise.allSettled` + `DialogProvider` (Sprint 02 + Sprint 06).
  3. `ModuloRimborsiSpese.tsx` (`rimborsi_spese`): CRUD completo + gestione differita allegati (`Promise.allSettled`, salvaguardia allegati se collegato a Prima Nota) e preservazione stato/link Prima Nota + `DialogProvider` (Sprint 02 + Sprint 06).
  4. `ModuloTesoreriaFatture.tsx` (`fatture`): CRUD completo + righe dinamiche, preservazione flag `registrataInPrimaNota` + `DialogProvider` (Sprint 02 + Sprint 06).
  5. `ModuloEventiTurni.tsx` (`eventi`, `turni`): CRUD completo su eventi e turni con cascade-delete `turni` su eliminazione evento e riallineamento `presentiIds` + `DialogProvider` (Sprint 02 + Sprint 06).
  6. `ModuloCariche.tsx` (`cariche`): CRUD completo + `DialogProvider` (Sprint 02 + Sprint 06).
  7. `ModuloAssembleaSoci.tsx` (`conv_assemblee`, `verb_assemblee`): CRUD completo su convocazioni e verbali + `DialogProvider` + invio WhatsApp selettivo (`ordinari`, `fondatori`, `tutti`), selezione `1ª`/`2ª` convocazione, titolo e corpo messaggio modificabili (Sprint 02 + Sprint 06 + Sprint 09).
  8. `ModuloConsiglioDirettivo.tsx` (`conv_consigli`, `verb_consigli` + array `delibere`): CRUD completo su convocazioni, verbali e singole delibere; selettori e bottoni top-right uniformati + invio WhatsApp selettivo verso soli membri attivi del Consiglio Direttivo (`cariche` con `attiva && ruolo !== 'Altro'`), titolo e corpo messaggio modificabili + `DialogProvider` (Sprint 02 + Sprint 05 + Sprint 06 + Sprint 08 + Sprint 09).
  9. `ModuloAttiPresidente.tsx` (`atti_presidente`): CRUD completo con blocco duplicazione uscita Prima Nota in fase di modifica + `DialogProvider` (Sprint 02 + Sprint 06).
  10. `ModuloAlboProtocollo.tsx` (`albo_protocollo` + 6 sorgenti aggregate): CRUD completo autonomo + modifica/elimina in-place su voci derivate + stampa + `DialogProvider` (Sprint 03 + Sprint 06).
  11. `ModuloVolontariTessere.tsx` (generazione/stampa tessere QR da `soci`).
  12. `ModuloRunts.tsx` (Rendiconto per Cassa Modello D + export CSV).

## Sicurezza & Regole Firestore (Piano Spark)
- Regola remota dichiarata (`image_ec1cbd23.png`): `allow read, write: if request.auth != null;` su `/databases/{database}/documents/{document=**}`.
- Nessuna modifica automatica applicata a regole/database remoto esistente.

## Prossimi Passi / Note Operative
- Login applicativo richiede utente Email/Password registrato in Firebase Auth su progetto `easy2-speak`.
- Funzioni di stampa in `Modulo*` usano `window.open` / `window.print`: in ambiente iframe può essere necessario consenso popup del browser.
