# E2S gestionale (`Easy2Speak APS`)

Gestionale associativo web/PWA offline-first per **Easy2Speak APS** dedicato a Libro Soci, Governance, Contabilità APS/ETS, Rimborsi Spese, Tesoreria/Fatture, Tirocini, Rapporti Istituzionali, GDPR, Albo Protocollo e Rendiconto RUNTS (Modello D).

- **Pacchetto (`package.json`)**: `e2s` v`0.0.0` (`type: "module"`)
- **Stato corrente (`PROJECT_STATE.md`)**: Richiesta `#86` (2026-12-27) — build (`vite build`), typecheck (`tsc --noEmit`) e verifiche di coerenza OK
- **Documentazione di progetto**:
  - `PROJECT_STATE.md` — stato architetturale e riepilogo interventi cristallizzati
  - `sprint.md` — archivio cronologico completo di sprint e documentazioni richieste

---

## Stack Tecnologico

Dipendenze principali (`package.json`):

| Pacchetto | Versione | Ruolo |
| :--- | :--- | :--- |
| `react` / `react-dom` | `^19.0.1` | Interfaccia SPA a componenti funzionali |
| `vite` / `@vitejs/plugin-react` | `^8.3.0` / `^6.1.1` | Dev server (porta `3000`) e build |
| `tailwindcss` / `@tailwindcss/vite` | `^4.3.3` | Styling utility-first (token `--e2s-*`) |
| `typescript` | `^7.0.2` | Tipizzazione statica (`tsc --noEmit`) |
| `firebase` | `^13.5.0` | Auth Email/Password, Firestore offline-first (`persistentLocalCache`), Storage |
| `vite-plugin-pwa` | `^2.0.0` | Manifest PWA, service worker, installabilità mobile/desktop |
| `pdfmake` / `@types/pdfmake` | `^0.3.16` / `^0.3.6` | Generazione PDF binari vettoriali lato client (`Roboto` offline) |
| `lucide-react` | `^1.91.0` | Iconografia UI |
| `qrcode.react` | `^4.2.0` | Generazione QR per tessere volontari |

---

## Comandi (`package.json`)

```bash
npm install      # Installa le dipendenze
npm run dev      # Avvia Vite su http://0.0.0.0:3000
npm run lint     # Controllo tipi TypeScript (tsc --noEmit)
npm run build    # Build di produzione in dist/
npm run preview  # Anteprima locale del build
npm run clean    # Rimuove dist/
```

---

## Configurazione Ambiente

Copia `.env.example` in `.env` solo se devi sovrascrivere la configurazione client Firebase predefinita del progetto `easy2-speak`:

```env
VITE_FIREBASE_API_KEY=""
VITE_FIREBASE_AUTH_DOMAIN=""
VITE_FIREBASE_PROJECT_ID=""
VITE_FIREBASE_STORAGE_BUCKET=""
VITE_FIREBASE_MESSAGING_SENDER_ID=""
VITE_FIREBASE_APP_ID=""
```

> Non inserire mai segreti privati nel codice client o nel repository. L'accesso all'app richiede un utente Email/Password registrato in Firebase Authentication sul progetto `easy2-speak`.

---

## Moduli Funzionali (`src/components/`)

1. **Cruscotto (`src/App.tsx`)** — 4 livelli (`01.–04.`): KPI cliccabili, alert prioritari (scadenze, GDPR Art. 12.3, tirocini, errori snapshot), grafici SVG interattivi, guida rapida, Anagrafica Ente e Backup/Ripristino JSON (`v2.10`).
2. **Anagrafica Ente (`ModaleAnagraficaEnte.tsx`)** — CRUD `anagrafica_ente/profilo_principale`, flag RUNTS/`ETS`, parametri fiscali 2026, `eserciziChiusi`, firma grafica riutilizzabile (PNG/JPG/Canvas) propagata su stampe PDF e XML FatturaPA.
3. **Soci & Volontari (`ModuloSoci.tsx`, `ModuloVolontariTessere.tsx`)** — Libro Soci, import CSV con deduplica C.F., rinnovo quota 1-click (`A.1`), registro volontari (Art. 17–18 CTS), consensi GDPR, tessere QR.
4. **Cariche & Governance (`ModuloCariche.tsx`, `ModuloAssembleaSoci.tsx`, `ModuloConsiglioDirettivo.tsx`, `ModuloAttiPresidente.tsx`)** — Cariche sociali, convocazioni e verbali con template editabili, deleghe e quorum CTS (Art. 24 c.3), delibere, invio WhatsApp selettivo, atti del Presidente collegabili a Prima Nota.
5. **Eventi & Turni (`ModuloEventiTurni.tsx`)** — Gestione eventi, fabbisogno turni, check-in presenze e copertura.
6. **Tirocini (`ModuloTirocini.tsx`)** — Curriculari ed extracurriculari (L.R. Puglia 26/2023 + CTS), controllo quote/indennità/polizze/UNILAV, editor convenzione e PFO/PFI, pipeline bidirezionale con `Rapporti & Contratti`, `Prima Nota` e `Fatture`.
7. **Rapporti & Contratti (`ModuloRapportiIstituzionali.tsx`)** — Banche/IBAN, polizze Art. 18, PA/CUP/CIG/L. 124/2017, associazioni e fornitori, scaglioni costi, rendicontazione reale.
8. **Rimborsi Spese (`ModuloRimborsiSpese.tsx`)** — Plafond cumulativo Art. 17 c.4 (`10 €/gg`, `150 €/mese`), verifica polizza Art. 18, calcolo km ACI, allegati giustificativi, liquidazione atomica (`A.5`/`E.2`).
9. **Tesoreria & Fatture (`ModuloTesoreriaFatture.tsx`)** — Fatture `TD01`, Pro-Forma, Note di Credito `TD04`, bozza XML `FPR12`, incassi multi-tranche, mora Art. 15, collegamenti opzionali (`Rapporto` / `Tirocinio`).
10. **Prima Nota & Riserve (`ModuloPrimaNota.tsx`)** — Entrate, uscite, giroconti interni `Cassa ↔ Banca`, classificazione Modello D, tracciabilità/donatore Art. 83 CTS, riserve vincolate e 5x1000, allegati dual-provider.
11. **Albo & Protocollo (`ModuloAlboProtocollo.tsx`)** — Registro `P.XXXX_AA_NNNN` autonomo e aggregato da tutte le sorgenti con ricerca parametrica e jump diretto.
12. **Costituzione & Statuto (`ModuloCostituzioneStatuto.tsx`)** — Fascicolo atti fondativi, modifiche statutarie e allegati collegati a protocollo.
13. **Privacy & GDPR (`ModuloGdpr.tsx`)** — Registro trattamenti Art. 30, nomine Art. 29 e richieste interessati Art. 15–22.
14. **RUNTS & PDF (`ModuloRunts.tsx`, `SezioneRicevuteRunts.tsx`)** — 13 card comprimibili (default tutte chiuse) ordinate in 4 livelli `A–D`: Modello D, riconciliazione, riserve, crediti/debiti 31/12, IBAN/L. 124, test Art. 6 CTS, indicatori fiscali 2026 / L. 104, 5x1000, progetti, preventivo vs consuntivo, ricevute Art. 83/17 (registro immutabile), erogazioni in natura e checklist finale deposito RUNTS PDF/A.
15. **Backup & Disaster Recovery (`ModaleRipristinaBackup.tsx`, `src/utils/backup.ts`)** — Esportazione/ripristino JSON `v2.10` (**23 collezioni**), retrocompatibilità `v2.6–v2.10`, controlli FK orfani, modalità `Unisci` / `Sovrascrivi`, gestione audit-safe su `ricevute_fiscali`.

Tutte le sezioni integrano guide info cliccabili (`GuidaModulo`, `HeaderCardInfo`, `CardComprimibileInfo`) e struttura UX a livelli numerati per ordine di dipendenza.

---

## Collezioni Firestore (`firebase-blueprint.json` — 23 collezioni)

`soci`, `primanota`, `accantonamenti_riserve`, `rimborsi_spese`, `fatture`, `rapporti_istituzionali`, `eventi`, `turni`, `documenti_statutari`, `cariche`, `conv_assemblee`, `verb_assemblee`, `conv_consigli`, `verb_consigli`, `atti_presidente`, `albo_protocollo`, `gdpr_registri`, `preventivi_runts`, `anagrafica_ente`, `tirocini`, `ricevute_fiscali`, `erogazioni_natura`, `allegati_documenti`.

---

## Struttura Principale

```text
.
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── .env.example
├── firebase-blueprint.json
├── firestore.rules
├── PROJECT_STATE.md
├── sprint.md
├── readme.md
├── public/
└── src/
    ├── App.tsx
    ├── branding.ts
    ├── firebase.ts
    ├── index.css
    ├── types.ts
    ├── components/
    └── utils/
```

---

## Note Operative e Limiti Noti

- **Regole Firestore**: `firestore.rules` è versionato nel repository (include schema validation e immutabilità `ricevute_fiscali` con `allow delete: if false;`) e va verificato/deployato manualmente dalla Console Firebase sul progetto `easy2-speak`.
- **Firebase Storage**: verificare attivazione bucket e security rules prima di caricare allegati `> 700 KB` (fino a `10 MB`). Gli allegati `<= 700 KB` restano offline-first in Base64 su `allegati_documenti`.
- **Firma grafica vs FEQ**: la firma PNG/Canvas salvata in `Anagrafica Ente` è destinata solo a stampe interne e quietanze; non sostituisce la Firma Elettronica Qualificata (FEQ/PAdES/CAdES AgID).
- **PDF/A RUNTS**: i PDF generati client-side sono vettoriali standard (non ISO PDF/A); usare la checklist in `RUNTS & PDF` per eventuale conversione PDF/A esterna prima del deposito.
- **XML FatturaPA (`FPR12`)**: verificare sempre indirizzo e P.IVA/C.F. del cessionario sulla bozza generata prima dell'invio allo SdI.
