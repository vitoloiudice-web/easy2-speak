# Project State — E2S gestionale (`easy2speak APS`)

- **Ultimo aggiornamento**: 2026-12-16
- **Richiesta corrente**: #35 (2026-12-16)
- **Sprint attivo / completato**: Sprint 14 (2026-12-16) — Completamento **`Scarica Backup JSON` (`v2.5`)**: esportazione integrale asincrona di tutte le 16 collezioni Firestore inclusi i file binari/DataURL di `allegati_documenti`, registro `alboProtocolloUnificato` e `riepilogoConteggi`
- **Stato build / typecheck**: `vite build` OK, `tsc --noEmit` OK

## Architettura Cristallizzata
- **Stack**: React 19, Vite 8, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), `vite-plugin-pwa`, `firebase` (`Auth`, `Firestore` offline-first `persistentLocalCache`, `Storage`), `lucide-react`, `qrcode.react`.
- **Entry & Config**:
  - `index.html` (inclusi meta PWA/iOS e `apple-touch-icon`), `metadata.json`, `package.json` (`name: "e2s"`, sole dipendenze frontend reali), `.gitignore` (esclude `dist/`, `node_modules/`, `.env*`, `bun.lock`, `.aistudio/`, `public/assets/aistudio/`).
  - `vite.config.ts` (porta `3000`, `0.0.0.0`, `DISABLE_HMR`, `VitePWA` con `id: '/'`, `short_name: 'E2S'`, `icons` 192/512/maskable, `globIgnores: ['assets/aistudio/**']`, `devOptions.enabled: true`, `maximumFileSizeToCacheInBytes: 5 MiB`).
  - `tsconfig.json` (con `vite-plugin-pwa/client`), `.env.example` (documentazione override `VITE_FIREBASE_*`).
  - `public/`: `logo.png`, `favicon.svg`, `icons.svg`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png`.
- **Core (`src/`)**:
  - `src/firebase.ts`: inizializzazione progetto `easy2-speak` (`auth`, `db` IndexedDB multi-tab, `storage`), fallback da config / env `VITE_FIREBASE_*`.
  - `src/branding.ts`: `BRAND` (`E2S gestionale`, `easy2speak APS`, palette `#012169` / `#ffdc00` / `#c8102e`).
  - `src/types.ts`: modelli dominio APS, `TipoMovimento` (`'entrata' | 'uscita' | 'giroconto'`), `canaleDestinazione` e `accantonamentoId` su `MovimentoPrimaNota`, `RiservaAccantonamento` (`TipologiaRiserva`, `StatoRiserva`), `CategoriaDocumentoStatutario`, `DocumentoStatutario`, `AcronimoProtocollo` (`'AS' | 'CD' | 'PR' | 'TE'`), `OrganoEmittenteProtocollo` (`'PR' | 'TE'`), `VoceAlboAutonoma`, `VoceAlboProtocollo` tracciabile (inclusa `accantonamenti_riserve` e `documenti_statutari`), `VOCI_RUNTS_ENTRATE` / `VOCI_RUNTS_USCITE` complete di `spiegazione` semplice ed `esempio` pratico.
  - `src/utils/contabilita.ts`: motore contabile puro con `calcolaStatoRiserve`, `calcolaSaldiLiquidita` (cassa, banca, totale, giroconti neutri, liquidità vincolata vs libera, alert tensione di cassa) e `calcolaBilancioRunts` (totali ufficiali Modello D senza giroconti né accantonamenti fittizi).
  - `src/utils/protocollo.ts`: `ACRONIMI_PROTOCOLLO`, `ETICHETTA_CATEGORIA_STATUTARIO`, `parseProtocollo`, `generaNumeroProtocollo(dataIso, protocolliEsistenti, acronimo)` (`P.XXXX_AA_NNNN`), `matchRicercaProtocollo`, `formatEuro`, `costruisciAlboProtocollo` (inclusi giroconti interni, riserve vincolate protocollate e `documenti_statutari` senza duplicazione su protocolli esistenti).
  - `src/utils/allegatiStorage.ts`: validazione con whitelist configurabile (`ESTENSIONI_AMMESSE`, `ESTENSIONI_COSTITUZIONE_STATUTO`, `ACCEPT_COSTITUZIONE_STATUTO`), compressione client JPEG/PNG, salvataggio Base64 `< 980 KB` su `allegati_documenti`.
  - `src/utils/backup.ts`: `estraiAllegatoDocIdsAttesi`, `caricaAllegatiPerBackup` (fetch `getDocs` on-demand + fallback mirato per `allegatoDocId`), `costruisciPayloadBackupIntegrale` (`v2.5` con tutte le 16 collezioni Firestore, `alboProtocolloUnificato` e `riepilogoConteggi`).
  - `src/utils/whatsapp.ts`: normalizzazione numeri telefonici WhatsApp (`+39`), formattazione date `DD/MM/YYYY`, template modificabili Assemblea Soci e Consiglio Direttivo, composizione titolo in grassetto `*...*` + corpo e generazione link `https://wa.me/...` (Sprint 09).
  - `src/components/DialogProvider.tsx`: provider modale di conferma asincrona (`conferma()`) e toast notifiche (`notifica()`) in-app compatibili con ambiente `<iframe>` (Sprint 06).
  - `src/components/PWAInstallButton.tsx`: hook `beforeinstallprompt` + modale guida Safari iOS montato in header `App.tsx` (Sprint 07).
  - `src/App.tsx`: gate `onAuthStateChanged` (`signInWithEmailAndPassword`), `DialogProvider` wrapper autenticato, 15 listener `onSnapshot` (incluse `albo_protocollo`, `accantonamenti_riserve` e `documenti_statutari`), pool unificato `protocolliEsistenti`, Cruscotto con saldo totale + dettaglio `Libera` / `Vincolata`, navigazione con `Costituzione & Statuto` tra `Eventi & Turni` e `RUNTS & PDF`, stato `protocolloFocusAlbo` per salto diretto verso `Albo & Protocollo`, export asincrono JSON backup integrale `v2.5` (tutte 16 collezioni + `allegati_documenti` reali).
- **Moduli (`src/components/`) — Matrice CRUD**:
  1. `ModuloSoci.tsx` (`soci`): CRUD completo + `DialogProvider` (Sprint 01 + Sprint 06).
  2. `ModuloPrimaNota.tsx` (`primanota`, `accantonamenti_riserve`): CRUD completo su entrate, uscite, giroconti interni `Cassa ↔ Banca` (`⇄ GIROCONTO`), gestione completa Riserve & Accantonamenti Vincolati con svincolo parziale/totale e collegamento automatico uscite reali, KPI `Cassa` / `Banca` / `Totale` (`Libera` + `Vincolata`), popup esplicativo semplice voci RUNTS (PC + smartphone), filtri + CSV + allegati (Sprint 02 + 06 + 10 + 11 + 12).
  3. `ModuloRimborsiSpese.tsx` (`rimborsi_spese`): CRUD completo + organo emittente (`TE`/`PR`), filtri anno/organo + ricerca parametrica, propagazione `protocollo` e `organoEmittente` in Prima Nota su liquidazione + salvaguardia allegati + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 10).
  4. `ModuloTesoreriaFatture.tsx` (`fatture`): CRUD completo + righe dinamiche, organo emittente (`TE`/`PR`), auto-protocollazione `P.XXXX_TE/PR_NNNN`, filtri anno/organo + ricerca parametrica, registrazione Prima Nota con `canale: 'banca'`, `categoriaRunts` valido (`'A.7'`/`'A.2'`) e collegamento `fatturaId`/`protocollo` (Sprint 02 + Sprint 06 + Sprint 10).
  5. `ModuloEventiTurni.tsx` (`eventi`, `turni`): CRUD completo su eventi e turni con cascade-delete `turni` su eliminazione evento e riallineamento `presentiIds` + `DialogProvider` (Sprint 02 + Sprint 06).
  6. `ModuloCostituzioneStatuto.tsx` (`documenti_statutari`): selezione master-detail + CRUD completo su Atto Costitutivo, Statuto, atti nascita e comunicazioni Agenzia Entrate; upload multi-file Firestore (`allegati_documenti`) con filtro estensioni `.doc, .docx, .xls, .xlsx, .vcf, .txt, .pdf, .jpg, .jpeg, .png`; collegamento a protocollo esistente o nuovo `P.XXXX_AA_NNNN` con bottone cliccabile di salto diretto a `Albo & Protocollo` + `DialogProvider` (Sprint 13).
  7. `ModuloCariche.tsx` (`cariche`): CRUD completo + selettore organo (`AS`/`CD`/`PR`), protocollo `P.XXXX_AA_NNNN`, filtro anno e ricerca parametrica + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 10).
  8. `ModuloAssembleaSoci.tsx` (`conv_assemblee`, `verb_assemblee`): CRUD completo + auto-protocollo `AS` (`P.XXXX_AS_NNNN`), filtro anno + ricerca parametrica, invio WhatsApp selettivo (`ordinari`, `fondatori`, `tutti`) con titolo/corpo editabili + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 09 + Sprint 10).
  9. `ModuloConsiglioDirettivo.tsx` (`conv_consigli`, `verb_consigli` + `delibere`): CRUD completo convocazioni, verbali e singole delibere con auto-protocollo `CD` (`P.XXXX_CD_NNNN`), filtro anno + ricerca parametrica, bottoni uniformati + WhatsApp selettivo Consiglio Direttivo + `DialogProvider` (Sprint 02 + Sprint 05 + Sprint 06 + Sprint 08 + Sprint 09 + Sprint 10).
  10. `ModuloAttiPresidente.tsx` (`atti_presidente`): CRUD completo + organo emittente (`PR` default / `TE`), filtri anno/organo + ricerca parametrica, creazione Prima Nota su `mandato_pagamento` con `canale: 'banca'`, `categoriaRunts: 'A.2'` e collegamento `attoPresidenteId`/`protocollo` + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 10).
  11. `ModuloAlboProtocollo.tsx` (`albo_protocollo` + tutte le sorgenti aggregate incluse `rimborsi_spese`, `fatture`, `primanota`, `accantonamenti_riserve`, `documenti_statutari` e `delibere` del `verb_consigli`): CRUD completo autonomo, modifica/scollegamento/elimina in-place su voci derivate, focus automatico ed evidenziazione riga su jump da `Costituzione & Statuto`, filtri anno/organo/area + ricerca parametrica + stampa + `DialogProvider` (Sprint 03 + Sprint 06 + Sprint 10 + Sprint 12 + Sprint 13).
  12. `ModuloVolontariTessere.tsx` (generazione/stampa tessere QR da `soci`).
  13. `ModuloRunts.tsx` (Rendiconto per Cassa Modello D con esclusione giroconti e accantonamenti dai totali + prospetto integrativo a calce Cassa/Banca, Giroconti interni e Riserve Vincolate + ricevute Art. 83/17).

## Sicurezza & Regole Firestore (Piano Spark)
- Regola remota dichiarata (`image_ec1cbd23.png`): `allow read, write: if request.auth != null;` su `/databases/{database}/documents/{document=**}`.
- Nessuna modifica automatica applicata a regole/database remoto esistente.

## Prossimi Passi / Note Operative
- Login applicativo richiede utente Email/Password registrato in Firebase Auth su progetto `easy2-speak`.
- Funzioni di stampa in `Modulo*` usano `window.open` / `window.print`: in ambiente iframe può essere necessario consenso popup del browser.
