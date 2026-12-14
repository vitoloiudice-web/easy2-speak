# Project State — E2S gestionale (`easy2speak APS`)

- **Ultimo aggiornamento**: 2026-12-14
- **Richiesta corrente**: #28 (2026-12-14)
- **Sprint attivo / completato**: Sprint 11 (2026-12-14) — Popup esplicativo contestuale Modello D RUNTS (15 entrate / 13 uscite) in `ModuloPrimaNota.tsx`, ottimizzato per PC desktop, smartphone portrait/landscape (`max-h-[90dvh] overflow-y-auto`, blocco scroll `body`, target touch `44px`, tap iOS backdrop) e build PWA (`dist/`)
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
  - `src/types.ts`: modelli dominio APS, `AcronimoProtocollo` (`'AS' | 'CD' | 'PR' | 'TE'`), `OrganoEmittenteProtocollo` (`'PR' | 'TE'`), `VoceAlboAutonoma`, `VoceAlboProtocollo` tracciabile (`sourceCollection`, `sourceId`, `deliberaId`, `acronimo`), campi `protocollo`/`organoEmittente`/`fatturaId`/`attoPresidenteId` per collegamenti Prima Nota, costanti `VOCI_RUNTS_ENTRATE` / `VOCI_RUNTS_USCITE` complete di `spiegazione` semplice ed `esempio` pratico.
  - `src/utils/protocollo.ts`: `ACRONIMI_PROTOCOLLO`, `parseProtocollo`, `generaNumeroProtocollo(dataIso, protocolliEsistenti, acronimo)` (progressivo separato per anno e acronimo `P.XXXX_AA_NNNN`), `matchRicercaProtocollo` (filtri anno/acronimo + ricerca parametrica multi-token su prefisso `P`, anno, acronimo, progressivo padding/unpadded, formato legacy `PROT-YYYY-NNN`), `formatEuro`, `costruisciAlboProtocollo` (aggregazione 10 sorgenti: `albo_protocollo`, `conv_assemblee`, `verb_assemblee`, `conv_consigli`, `verb_consigli` + singole `delibere`, `atti_presidente`, `cariche`, `rimborsi_spese`, `fatture`, `primanota` autonome escludendo movimenti derivati con `richiestaRimborsoId || fatturaId || attoPresidenteId`).
  - `src/utils/allegatiStorage.ts`: validazione, compressione client JPEG, salvataggio Base64 `< 980 KB` su `allegati_documenti`.
  - `src/utils/whatsapp.ts`: normalizzazione numeri telefonici WhatsApp (`+39`), formattazione date `DD/MM/YYYY`, template modificabili Assemblea Soci e Consiglio Direttivo, composizione titolo in grassetto `*...*` + corpo e generazione link `https://wa.me/...` (Sprint 09).
  - `src/components/DialogProvider.tsx`: provider modale di conferma asincrona (`conferma()`) e toast notifiche (`notifica()`) in-app compatibili con ambiente `<iframe>` (Sprint 06).
  - `src/components/PWAInstallButton.tsx`: hook `beforeinstallprompt` + modale guida Safari iOS montato in header `App.tsx` (Sprint 07).
  - `src/App.tsx`: gate `onAuthStateChanged` (`signInWithEmailAndPassword`), `DialogProvider` wrapper autenticato, 13 listener `onSnapshot` (inclusa `albo_protocollo`), pool unificato `protocolliEsistenti` (incluse `fatture`, `primanota`, `delibere`), propagazione a `ModuloPrimaNota`, `ModuloTesoreriaFatture`, `ModuloAlboProtocollo`, `ModuloConsiglioDirettivo`, sidebar raggruppata (`navBlocks`), `PWAInstallButton`, indicatore online/offline responsive, export JSON backup integrale `v2.2`.
- **Moduli (`src/components/`) — Matrice CRUD**:
  1. `ModuloSoci.tsx` (`soci`): CRUD completo + `DialogProvider` (Sprint 01 + Sprint 06).
  2. `ModuloPrimaNota.tsx` (`primanota`): CRUD completo + auto-protocollazione `TE`/`PR` (`P.XXXX_TE/PR_NNNN`), collegamento atto d'origine (`Rif. Atto Origine`), filtri anno/organo + ricerca parametrica, popup esplicativo semplice per voce Modello D RUNTS selezionata, gestione differita `allegati_documenti` (`Promise.allSettled`) + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 10 + Sprint 11).
  3. `ModuloRimborsiSpese.tsx` (`rimborsi_spese`): CRUD completo + organo emittente (`TE`/`PR`), filtri anno/organo + ricerca parametrica, propagazione `protocollo` e `organoEmittente` in Prima Nota su liquidazione + salvaguardia allegati + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 10).
  4. `ModuloTesoreriaFatture.tsx` (`fatture`): CRUD completo + righe dinamiche, organo emittente (`TE`/`PR`), auto-protocollazione `P.XXXX_TE/PR_NNNN`, filtri anno/organo + ricerca parametrica, registrazione Prima Nota con `canale: 'banca'`, `categoriaRunts` valido (`'A.7'`/`'A.2'`) e collegamento `fatturaId`/`protocollo` (Sprint 02 + Sprint 06 + Sprint 10).
  5. `ModuloEventiTurni.tsx` (`eventi`, `turni`): CRUD completo su eventi e turni con cascade-delete `turni` su eliminazione evento e riallineamento `presentiIds` + `DialogProvider` (Sprint 02 + Sprint 06).
  6. `ModuloCariche.tsx` (`cariche`): CRUD completo + selettore organo (`AS`/`CD`/`PR`), protocollo `P.XXXX_AA_NNNN`, filtro anno e ricerca parametrica + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 10).
  7. `ModuloAssembleaSoci.tsx` (`conv_assemblee`, `verb_assemblee`): CRUD completo + auto-protocollo `AS` (`P.XXXX_AS_NNNN`), filtro anno + ricerca parametrica, invio WhatsApp selettivo (`ordinari`, `fondatori`, `tutti`) con titolo/corpo editabili + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 09 + Sprint 10).
  8. `ModuloConsiglioDirettivo.tsx` (`conv_consigli`, `verb_consigli` + `delibere`): CRUD completo convocazioni, verbali e singole delibere con auto-protocollo `CD` (`P.XXXX_CD_NNNN`), filtro anno + ricerca parametrica, bottoni uniformati + WhatsApp selettivo Consiglio Direttivo + `DialogProvider` (Sprint 02 + Sprint 05 + Sprint 06 + Sprint 08 + Sprint 09 + Sprint 10).
  9. `ModuloAttiPresidente.tsx` (`atti_presidente`): CRUD completo + organo emittente (`PR` default / `TE`), filtri anno/organo + ricerca parametrica, creazione Prima Nota su `mandato_pagamento` con `canale: 'banca'`, `categoriaRunts: 'A.2'` e collegamento `attoPresidenteId`/`protocollo` + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 10).
  10. `ModuloAlboProtocollo.tsx` (`albo_protocollo` + tutte le sorgenti aggregate incluse `rimborsi_spese`, `fatture`, `primanota` e `delibere` del `verb_consigli`): CRUD completo autonomo con selettore acronimo (`AS`/`CD`/`PR`/`TE`), modifica/elimina in-place su voci derivate, filtri anno/organo/area + ricerca parametrica + stampa + `DialogProvider` (Sprint 03 + Sprint 06 + Sprint 10).
  11. `ModuloVolontariTessere.tsx` (generazione/stampa tessere QR da `soci`).
  12. `ModuloRunts.tsx` (Rendiconto per Cassa Modello D + export CSV).

## Sicurezza & Regole Firestore (Piano Spark)
- Regola remota dichiarata (`image_ec1cbd23.png`): `allow read, write: if request.auth != null;` su `/databases/{database}/documents/{document=**}`.
- Nessuna modifica automatica applicata a regole/database remoto esistente.

## Prossimi Passi / Note Operative
- Login applicativo richiede utente Email/Password registrato in Firebase Auth su progetto `easy2-speak`.
- Funzioni di stampa in `Modulo*` usano `window.open` / `window.print`: in ambiente iframe può essere necessario consenso popup del browser.
