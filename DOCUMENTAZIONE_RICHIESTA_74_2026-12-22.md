# Documentazione Sprint — Richiesta #74 (2026-12-22)

## Oggetto
Completamento pipeline bidirezionale, integrità referenziale e coerenza documentale tra **Tirocini** (`tirocini`), **Rapporti & Contratti** (`rapporti_istituzionali`), **Albo & Protocollo** (`ModuloAlboProtocollo`) e **Backup** (`v2.9`).

## Modifiche eseguite
1. **`src/utils/rapporti.ts`**
   - Aggiunti sottotipi dedicati: `'Polizza RCT Tirocinanti'` (`assicurazione`) e `'Convenzione Quadro Tirocini (D.M. 142/1998 / L.R. Puglia 26/2023)'` (`ente_pubblico`, `altra_associazione`).
   - Esteso `StatoRapportoCalcolato` con `tirociniCollegati: Tirocinio[]`.
   - Esteso `calcolaStatoRapporti` con parametro opzionale `options.tirocini` (ordinati per `dataInizio` desc).
2. **`src/utils/tirocini.ts`**
   - Esteso `valutaAmmissibilitaTirocinio` con parametro opzionale `rapporti?: RapportoIstituzionale[]`.
   - Aggiunti controlli incrociati non bloccanti: `RAPPORTO_ORFANO`, `RAPPORTO_CHIUSO`, `RAPPORTO_SOSPESO`, `RAPPORTO_SCADUTO`, `RAPPORTO_SCADENZA_CONVENZIONE`, `RAPPORTO_SCADENZA_POLIZZA`.
3. **`src/App.tsx`**
   - Passato `tirocini` a `calcolaStatoRapporti` (Cruscotto) e `ModuloRapportiIstituzionali`.
   - Aggiunte callback di navigazione reciproca `onApriTirocini` e `onApriRapporti`.
4. **`src/components/ModuloTirocini.tsx`**
   - Filtro `<select>` su rapporti non chiusi (`r.stato !== 'chiuso' || r.id === form.rapportoId`), etichetta arricchita (`[Categoria] Controparte — Oggetto · Prot. · [STATO]`) e gestione esplicita ID orfano.
   - Azione esplicita `Importa promotore & date` / `Importa polizza RCT` dal rapporto selezionato + dropdown rapido import polizze RCT attive.
   - Normalizzazione `rapportoId: rest.rapportoId?.trim() || null` in salvataggio Firestore (allineata a `Prima Nota` e `Fatture`).
   - Passato `rapporti` a `valutaAmmissibilitaTirocinio` (form e card); visualizzazione rapporto collegato cliccabile (o alert rosso se orfano) sulle card.
   - Aggiornata guida info cliccabile `GUIDE_CAMPI_TIROCINIO.rapportoId`.
5. **`src/components/ModuloRapportiIstituzionali.tsx`**
   - Box `Tirocini Collegati` sulle card con pulsante `Apri Tirocini →`.
   - Tabella `Tirocini Collegati` nella stampa PDF `stampaSchedaRapportoA4` (`escapeHtml`).
   - Protezione integrità FK in `eliminaRapporto`: avviso esplicito e `writeBatch` atomico (`rapportoId: null` sui tirocini collegati + eliminazione rapporto).
6. **`src/components/ModuloAlboProtocollo.tsx`**
   - Aggiunta opzione filtro area `Tirocini`.
   - Aggiunto `case 'tirocini'` in modifica protocollo (`protocollo`, `organoEmittente`) ed escluso campo `oggetto` (derivato da nominativo + promotore).
   - Rimozione protocollo dal tirocinio (`protocollo: null`) senza eliminare il fascicolo + tooltip dedicato.
7. **`src/utils/backup.ts`**
   - Aggiunto controllo integrità referenziale in `validaBackupJson`: segnala warning se `tirocini.rapportoId` punta a ID assente in `rapportiIstituzionali`.

## Propagazione ed effetti nel sistema
- Nessuna nuova collezione Firestore, nessuna modifica a `firestore.rules`, `metadata.json` o `types.ts`.
- Retrocompatibilità completa su backup `v2.6`/`v2.7`/`v2.8`/`v2.9` e su chiamate esistenti a `calcolaStatoRapporti` / `valutaAmmissibilitaTirocinio`.
- Rimane intenzionalmente invariato l'assenza di `tirocinioId` in `MovimentoPrimaNota` / `FatturaTesoriere` (fuori perimetro step 1–3; se richiesto per contabilità per singolo tirocinante, da autorizzare in richiesta dedicata).

## Test e verifica
- `compile_applet` (`vite build`): OK (`Build succeeded`).
- `lint_applet` (`tsc --noEmit`): OK (zero errori).
- Test SSR deterministico (`src/utils/rapporti.ts`, `src/utils/tirocini.ts`, `src/utils/backup.ts`): `RICHIESTA_74_TEST_OK 14/14`.
