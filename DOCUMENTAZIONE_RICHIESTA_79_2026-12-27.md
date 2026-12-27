# Documentazione Intervento — Richiesta #79 (2026-12-27)

## Oggetto
Adeguamento normativo e strutturale completo della sezione **Emissione Ricevute Fiscali** in `ModuloRunts` (Step 1–5 autorizzati in ordine crescente; **Opzione B** per registro immutabile `ricevute_fiscali`; **collezione dedicata + tab** per `erogazioni_natura`).

## Componenti creati / modificati
1. **`/src/types.ts`**
   - Esteso `MovimentoPrimaNota` con campi opzionali: `donatoreNome`, `donatoreCfPiva`, `donatoreIndirizzo`, `mezzoTracciabile` (`bonifico | pos_carta | assegno | paypal_wallet | altro_tracciabile`), `riferimentoTransazione`.
   - Aggiunti tipi `TipoRicevutaFiscale`, `StatoRicevutaFiscale`, `RicevutaFiscale` (`ricevute_fiscali`), `CategoriaBeneNatura`, `ErogazioneNatura` (`erogazioni_natura`).
2. **`/src/utils/ricevute.ts` (nuovo)**
   - Costanti: `SOGLIA_BOLLO_RICEVUTA_EUR = 77.47`, `SOGLIA_PERIZIA_NATURA_EUR = 30000`, etichette e prefissi (`A83`, `A17`, `RIC`, `NAT`).
   - Helper puri: `classificaMovimentoRicevuta`, `determinaSoggettoRicevuta`, `generaNumeroRicevutaProgressivo` (numerazione cronologica senza riutilizzo di numeri annullati), `formatModalitaPagamentoRicevuta`, `costruisciSnapshotRicevutaDaMovimento`, `costruisciSnapshotRicevutaDaErogazioneNatura`.
   - Stampa PDF da snapshot immutabile: `generaTitoloDocumentoRicevuta`, `generaCorpoHtmlRicevuta`, `stampaRicevutaDaSnapshot` (con `escapeHtml`, `anagraficaOverride`, nota esenzione bollo `Art. 82 c. 5 CTS` per importi `> 77,47 €`, avvisi rossi per dati donatore A.4 mancanti o perizia giurata `> 30.000 €` / immobile, banner `DOCUMENTO ANNULLATO`, firma `anagraficaEnte` e avviso FEQ).
3. **`/src/components/ModuloPrimaNota.tsx`**
   - Aggiunti state, reset, popolamento in modifica, pulizia su giroconto e salvataggio normalizzato (`null` se assenti) dei 5 campi donatore/mezzo tracciabile.
   - Blocco UI condizionale visibile per `A.4` o entrate bancarie.
4. **`/src/components/SezioneRicevuteRunts.tsx` (nuovo)** + integrato in **`/src/components/ModuloRunts.tsx`**
   - **Tab 1 — Emissione da Prima Nota**: rimosso `.slice(0, 10)`; aggiunti filtri categoria (`Tutti`, `Erogazioni Liberali A.4`, `Rimborsi Art. 17`, `Quote & Altre Entrate`, `Altre Uscite`), ricerca testuale, paginazione reale (`10 / 25 / 50 / Tutti`, `Prec`/`Succ`, `X–Y di N`, reset a pag. 1), badge normativi e di anomalia, `Emetti & Stampa` (snapshot immutabile su `ricevute_fiscali` + download PDF), `Ristampa` da snapshot, `Annulla` (soft-cancel con motivo opzionale).
   - **Tab 2 — Registro Emesse (Immutabile)**: contatori rapidi, filtri stato (`Tutte / Attive / Annullate`), tipo, ricerca, paginazione, `Ristampa` e `Annulla`.
   - **Tab 3 — Erogazioni in Natura (Art. 83 / D.M. 28/11/2019)**: CRUD completo (`erogazioni_natura`), calcolo automatico `periziaGiurataRichiesta` se `valoreNormaleEur > 30.000 €` o `bene_immobile`, checkbox `dichiarazioneDonatoreOk`, nota esplicita di esclusione dai totali di cassa del Modello D, emissione atomica `writeBatch` (`NAT-YYYY-NNNN` in `ricevute_fiscali` + link su `erogazioni_natura`).
5. **`/src/App.tsx`**
   - Aggiunti listener `onSnapshot` 21° (`ricevute_fiscali`) e 22° (`erogazioni_natura`) con `onSnapErr`, stato, reset al logout, conteggi backup/ripristino e props a `ModuloRunts`.
6. **`/src/utils/backup.ts`** e **`/src/components/ModaleRipristinaBackup.tsx`**
   - Bump backup a **`v2.10`** (**23 collezioni**).
   - Confronto versione numerico (`/^2\.(\d+)/`) per evitare bug lessicografico `'2.10' < '2.8'`.
   - Retrocompatibilità pre-`v2.10` (nessuno wipe su `ricevute_fiscali` / `erogazioni_natura` da backup precedenti).
   - Audit trail: in `sovrascrivi`, `ricevute_fiscali` non viene mai svuotata (`merge: true`), coerente con `firestore.rules`.
   - Avvisi FK orfani per `ricevuteFiscali.movimentoId` e `ricevuteFiscali.erogazioneNaturaId`.
7. **`/firestore.rules`** e **`/firebase-blueprint.json`**
   - Aggiornato blueprint a 23 collezioni.
   - Aggiunte regole validate per `ricevute_fiscali` (`allow delete: if false;`, update consentito solo `emessa -> annullata` con campi contabili immutabili) ed `erogazioni_natura`.
   - **Nota operativa**: deploy manuale richiesto sulla Console Firebase del progetto `easy2-speak` affinché le regole aggiornate diventino attive in produzione.

## Effetti propagati e cristallizzazione
- Totali di cassa del **Modello D RUNTS** invariati (erogazioni in natura segregate in `erogazioni_natura`).
- Ricevute già emesse restano immutabili anche se si modificano anagrafiche socio/ente o movimenti Prima Nota.
- Moduli precedenti (Sprint 01–24, Richieste `#62`–`#76`) invariati e cristallizzati.
