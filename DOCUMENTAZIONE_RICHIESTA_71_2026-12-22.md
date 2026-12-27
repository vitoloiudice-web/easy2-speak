# Documentazione Sprint — Richiesta #71 (2026-12-22)

## Oggetto
Supporto completo per gestione **tirocini curriculari** e **tirocini extracurriculari** in **E2S gestionale (`Easy2Speak APS`)**, conforme a normativa nazionale, **Regione Puglia** e Codice del Terzo Settore (`D.Lgs. 117/2017`).

## Riferimenti normativi applicati
- **Extracurriculari Regione Puglia**: **L.R. 10 novembre 2023, n. 26** (abroga integralmente L.R. 23/2013 e R.R. 3/2014), allineata a Accordo Conferenza Stato-Regioni 25/05/2017.
  - Indennità minima lorda: **600,00 €/mese** primi 6 mesi; **700,00 €/mese** oltre 6 mesi; proporzionale se orario < 70% CCNL ma min **300,00 €/mese** (subordinata a frequenza ≥ 70%).
  - Durata: min **2 mesi** (1 stagionale), max **6 mesi** (proroghe incluse), fino **12 mesi** svantaggiati, fino **24 mesi** disabilità.
  - Limiti numerici per unità operativa: **0–5 dipendenti → 1**, **6–20 → 2**, **>20 → 10%** (arrotondato per eccesso).
  - Obblighi: **UNILAV** preventivo, **INAIL + RCT**, **D.Lgs. 81/2008**, **L. 68/1999** ove applicabile, divieto sostituzione lavoratori.
- **Curriculari**: **D.M. 25 marzo 1998, n. 142** (attuazione L. 196/1997) + regolamenti ente promotore.
- **CTS (`D.Lgs. 117/2017`)**:
  - **Art. 17 + Nota MLPS 27/02/2020**: incompatibilità tra volontario attivo nel Registro Volontari e tirocinante indennizzato nella stessa APS.
  - **Art. 35 c.1 + Art. 36 + Nota MLPS 18244/2021**: prevalenza del volontariato e tetto max 50% volontari / 5% associati ("per teste").
  - **Policy A (`volontariAttivi === 0`)**: blocco duro su attivazione extracurriculari indennizzati; alert rosso con presa d'atto esplicita del responsabile su curriculari gratuiti.

## File creati / modificati
- **Nuovi**:
  - `src/utils/tirocini.ts`: motore normativo puro (`valutaAmmissibilitaTirocinio`, `calcolaQuotaTirocinantiPuglia`, `calcolaIndennitaMinimaPuglia`, `ottieniCandidatiTutor`, `calcolaStatoGlobaleTirocini`).
  - `src/utils/templateConvenzioniTirocinio.ts`: schemi precompilati editabili per Convenzione Curriculare (D.M. 142/1998), Convenzione Extracurriculare (L.R. Puglia 26/2023), PFO/PFI tripartito, stampa PDF vettoriale tramite `stampaDocumentoHtml` esistente.
  - `src/components/ModuloTirocini.tsx`: CRUD tirocini, KPI conformità live, banner critico `0 volontari`, abbinamento tutor da `cariche` attive (max 3 tirocinanti/tutor), editor Convenzione editabile con rigenerazione da schema precompilato, esportazione PDF Convenzione e PDF PFO/PFI.
- **Modificati (additivi, nessuna regressione su Sprint 01–24)**:
  - `src/types.ts`: tipi `Tirocinio`, `TipoTirocinio`, `StatoTirocinio`, `FasciaDurataTirocinio`, `SoggettoPromotoreTirocinio`, `TutorOspitanteTirocinio`, `PolizzaTirocinio`, `ConvenzioneTirocinio`; estese union `CollezioneSorgenteAlbo` e `VoceAlboProtocollo['area']`.
  - `src/utils/protocollo.ts`: aggregazione opzionale `tirocini` in `costruisciAlboProtocollo` (area `'Tirocini'`).
  - `src/utils/backup.ts`: bump `v2.9` (**21 collezioni**), retrocompatibile con `v2.6`/`v2.7`/`v2.8` con guard non distruttivo in modalità `sovrascrivi`.
  - `src/App.tsx`: 20° listener `onSnapshot` con error handler, voce nav `Tirocini` (`soci-organi`), alert Cruscotto (0 volontari, UNILAV mancanti, quota superata, scadenze 30 gg), wiring backup `v2.9` e protocollo.
  - `firestore.rules` e `firebase-blueprint.json`: regola schema-validata per collezione `tirocini` (versionata in repo; richiede deploy manuale su progetto `easy2-speak`).

## Effetti e propagazione nel sistema
- Nessuna alterazione ai layout PDF cristallizzati: Convenzione e PFO/PFI riusano testata 3 colonne, `separaTitoloEDidascaliaPdf`, firma grafica riutilizzabile Presidente e disclaimer FEQ esterna.
- L'abbinamento del tutor legge in tempo reale `cariche` attive e `soci`.
- La verifica dei limiti numerici legge `anagraficaEnte.dipendentiMediAnno` (modificabile da Anagrafica Ente).
- La verifica della prevalenza del volontariato e dell'incompatibilità Art. 17 legge `soci` (`isVolontario`, `stato`, `dataCessazioneVolontario`, `codiceFiscale`).

## Avvertenze operative (onestà tecnica)
- `firestore.rules` non è stato deployato automaticamente: verificare e pubblicare manualmente in Firebase Console (`easy2-speak`).
- Immagine firma grafica PNG ≠ FEQ certificata AgID (PAdES/CAdES).
- Confermare con Soggetto Promotore e consulente del lavoro / commercialista eventuali clausole di bando, incompatibilità parentali, adempimenti UNILAV, trattamento CU/IRAP e classificazione Modello D (`A.4`/`A.5`/`E.2`) delle indennità extracurriculari.
