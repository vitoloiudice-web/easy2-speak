# Project State — E2S gestionale (`easy2speak APS`)

- **Ultimo aggiornamento**: 2026-12-18
- **Richiesta corrente**: #40 (2026-12-18)
- **Sprint attivo / completato**: Sprint 16 (2026-12-18) — Hardening & UX **Rimborsi Spese** (`Art. 17 D.Lgs. 117/2017`): controllo cumulativo per socio/volontario (`10 €/gg`, `150 €/mese`), blocco autocertificazioni a non volontari, obbligo delibera CD preventiva, calcolo chilometrico ACI analitico (`km × €/km`, tratta, targa), verifica polizza Art. 18 CTS, prontuario limiti e lock liquidazione Prima Nota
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
  - `src/types.ts`: modelli dominio APS, `TipoMovimento`, `canaleDestinazione` e `accantonamentoId` su `MovimentoPrimaNota`, `RiservaAccantonamento`, `TipoDocumentoFattura` e campi su `FatturaTesoriere`, `VoceSpesaRimborso` estesa con campi analitici opzionali (`kmPercorsi`, `tariffaKm`, `tratta`, `veicoloTarga`), `CategoriaDocumentoStatutario`, `DocumentoStatutario`, `VoceAlboProtocollo`, `VOCI_RUNTS_ENTRATE` / `VOCI_RUNTS_USCITE`.
  - `src/utils/contabilita.ts`: motore contabile puro con `calcolaStatoRiserve`, `calcolaSaldiLiquidita`, `calcolaBilancioRunts`, `getTipoDocumentoFattura`, `calcolaStatoFattura` e `calcolaCreditiDebitiApertiAl31Dic`.
  - `src/utils/rimborsi.ts`: calcolo cumulativo `calcolaPlafondRimborsiSocio` (soglie giornaliere 10 €/gg e mensili 150 €/mese su tutto lo storico non respinto, cumulo annuale documentato vs autocertificato, verifica polizza Art. 18 CTS).
  - `src/utils/protocollo.ts`: `ACRONIMI_PROTOCOLLO`, `ETICHETTA_CATEGORIA_STATUTARIO`, `parseProtocollo`, `generaNumeroProtocollo(dataIso, protocolliEsistenti, acronimo)`, `matchRicercaProtocollo`, `formatEuro`, `costruisciAlboProtocollo` (inclusi giroconti interni, riserve vincolate, `documenti_statutari`, distinzione `Pro-Forma (Non fiscale)` / `Nota Credito TD04` / `Fattura`).
  - `src/utils/allegatiStorage.ts`: validazione con whitelist configurabile (`ESTENSIONI_AMMESSE`, `ESTENSIONI_COSTITUZIONE_STATUTO`, `ACCEPT_COSTITUZIONE_STATUTO`), compressione client JPEG/PNG, salvataggio Base64 `< 980 KB` su `allegati_documenti`.
  - `src/utils/backup.ts`: `estraiAllegatoDocIdsAttesi`, `caricaAllegatiPerBackup` (fetch `getDocs` on-demand + fallback mirato per `allegatoDocId`), `costruisciPayloadBackupIntegrale` (`v2.5` con tutte le 16 collezioni Firestore, `alboProtocolloUnificato` e `riepilogoConteggi`).
  - `src/utils/whatsapp.ts`: normalizzazione numeri telefonici WhatsApp (`+39`), formattazione date `DD/MM/YYYY`, template modificabili Assemblea Soci e Consiglio Direttivo, composizione titolo in grassetto `*...*` + corpo e generazione link `https://wa.me/...` (Sprint 09).
  - `src/components/DialogProvider.tsx`: provider modale di conferma asincrona (`conferma()`) e toast notifiche (`notifica()`) in-app compatibili con ambiente `<iframe>` (Sprint 06).
  - `src/components/PWAInstallButton.tsx`: hook `beforeinstallprompt` + modale guida Safari iOS montato in header `App.tsx` (Sprint 07).
  - `src/App.tsx`: gate `onAuthStateChanged` (`signInWithEmailAndPassword`), `DialogProvider` wrapper autenticato, 15 listener `onSnapshot` (incluse `albo_protocollo`, `accantonamenti_riserve` e `documenti_statutari`), pool unificato `protocolliEsistenti`, Cruscotto, navigazione con `Costituzione & Statuto`, prop `movimenti={movimenti}` verso `ModuloTesoreriaFatture`, `fatture={fatture}` verso `ModuloRunts` e `verbConsigli={verbConsigli}` verso `ModuloRimborsiSpese`, export asincrono JSON backup integrale `v2.5`.
- **Moduli (`src/components/`) — Matrice CRUD**:
  1. `ModuloSoci.tsx` (`soci`): CRUD completo + `DialogProvider` (Sprint 01 + Sprint 06).
  2. `ModuloPrimaNota.tsx` (`primanota`, `accantonamenti_riserve`): CRUD completo su entrate, uscite, giroconti interni `Cassa ↔ Banca` (`⇄ GIROCONTO`), gestione completa Riserve & Accantonamenti Vincolati con svincolo parziale/totale e collegamento automatico uscite reali, KPI `Cassa` / `Banca` / `Totale` (`Libera` + `Vincolata`), popup esplicativo semplice voci RUNTS (PC + smartphone), filtri + CSV + allegati (Sprint 02 + 06 + 10 + 11 + 12).
  3. `ModuloRimborsiSpese.tsx` (`rimborsi_spese`, `primanota`): CRUD + organo (`TE`/`PR`), KPI anno e guida limiti ETS, box live plafond cumulativo socio (`10 €/gg`, `150 €/mese`, annuo), controllo polizza Art. 18 e qualifica Registro Volontari, blocco autocertificazioni a non volontari, picker delibere CD da `verb_consigli`, calcolatore km ACI analitico, Modello A4 aggiornato con CF ente e dettagli km, lock liquidazione `A.5`/`E.2` (Sprint 02 + 06 + 10 + 16).
  4. `ModuloTesoreriaFatture.tsx` (`fatture`, `primanota`): CRUD su Fatture (`TD01`), Pro-Forma (non fiscali, blocco SdI XML, conversione TD01) e Note di Credito (`TD04`); modale incassi/pagamenti multi-tranche su `dataMovimento` reale, mora Art. 15 (`D.1`/`E.5`), scadenzario e badge `Cassa esercizio successivo`, payload Firestore normalizzati `null` + lock invio (Sprint 02 + 06 + 10 + 15).
  5. `ModuloEventiTurni.tsx` (`eventi`, `turni`): CRUD completo su eventi e turni con cascade-delete `turni` su eliminazione evento e riallineamento `presentiIds` + `DialogProvider` (Sprint 02 + Sprint 06).
  6. `ModuloCostituzioneStatuto.tsx` (`documenti_statutari`): selezione master-detail + CRUD completo su Atto Costitutivo, Statuto, atti nascita e comunicazioni Agenzia Entrate; upload multi-file Firestore (`allegati_documenti`) con filtro estensioni `.doc, .docx, .xls, .xlsx, .vcf, .txt, .pdf, .jpg, .jpeg, .png`; collegamento a protocollo esistente o nuovo `P.XXXX_AA_NNNN` con bottone cliccabile di salto diretto a `Albo & Protocollo` + `DialogProvider` (Sprint 13).
  7. `ModuloCariche.tsx` (`cariche`): CRUD completo + selettore organo (`AS`/`CD`/`PR`), protocollo `P.XXXX_AA_NNNN`, filtro anno e ricerca parametrica + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 10).
  8. `ModuloAssembleaSoci.tsx` (`conv_assemblee`, `verb_assemblee`): CRUD completo + auto-protocollo `AS` (`P.XXXX_AS_NNNN`), filtro anno + ricerca parametrica, invio WhatsApp selettivo (`ordinari`, `fondatori`, `tutti`) con titolo/corpo editabili + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 09 + Sprint 10).
  9. `ModuloConsiglioDirettivo.tsx` (`conv_consigli`, `verb_consigli` + `delibere`): CRUD completo convocazioni, verbali e singole delibere con auto-protocollo `CD` (`P.XXXX_CD_NNNN`), filtro anno + ricerca parametrica, bottoni uniformati + WhatsApp selettivo Consiglio Direttivo + `DialogProvider` (Sprint 02 + Sprint 05 + Sprint 06 + Sprint 08 + Sprint 09 + Sprint 10).
  10. `ModuloAttiPresidente.tsx` (`atti_presidente`): CRUD completo + organo emittente (`PR` default / `TE`), filtri anno/organo + ricerca parametrica, creazione Prima Nota su `mandato_pagamento` con `canale: 'banca'`, `categoriaRunts: 'A.2'` e collegamento `attoPresidenteId`/`protocollo` + `DialogProvider` (Sprint 02 + Sprint 06 + Sprint 10).
  11. `ModuloAlboProtocollo.tsx` (`albo_protocollo` + tutte le sorgenti aggregate incluse `rimborsi_spese`, `fatture`, `primanota`, `accantonamenti_riserve`, `documenti_statutari` e `delibere` del `verb_consigli`): CRUD completo autonomo, modifica/scollegamento/elimina in-place su voci derivate, focus automatico ed evidenziazione riga su jump da `Costituzione & Statuto`, filtri anno/organo/area + ricerca parametrica + stampa + `DialogProvider` (Sprint 03 + Sprint 06 + Sprint 10 + Sprint 12 + Sprint 13).
  12. `ModuloVolontariTessere.tsx` (generazione/stampa tessere QR da `soci`).
  13. `ModuloRunts.tsx` (Rendiconto per Cassa Modello D con esclusione giroconti e accantonamenti dai totali + prospetto integrativo Cassa/Banca, Giroconti, Riserve Vincolate + **Prospetto Informativo Crediti & Debiti Aperti al 31/12** fuori totali cassa + ricevute Art. 83/17).

## Sicurezza & Regole Firestore (Piano Spark)
- Regola remota dichiarata (`image_ec1cbd23.png`): `allow read, write: if request.auth != null;` su `/databases/{database}/documents/{document=**}`.
- Nessuna modifica automatica applicata a regole/database remoto esistente.

## Prossimi Passi / Note Operative
- Login applicativo richiede utente Email/Password registrato in Firebase Auth su progetto `easy2-speak`.
- Funzioni di stampa in `Modulo*` usano `window.open` / `window.print`: in ambiente iframe può essere necessario consenso popup del browser.
