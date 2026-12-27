# Documentazione — Richiesta #81 (2026-12-27)

## Obiettivo
Migliorare usabilità e leggibilità di **E2S gestionale (`Easy2Speak APS`)**:
1. Rendere comprimibili (con freccetta di espansione coerente con la Checklist Deposito RUNTS) **tutte le 13 card** di `RUNTS & PDF`, con **default tutte chiuse** e pulsante globale `Espandi tutto / Comprimi tutto`.
2. Dotare ogni sezione (16/16), le card principali e le modali di sistema (`Anagrafica Ente`, `Ripristina Backup`) di guide info cliccabili inline (`print:hidden`).

## Componenti Creati / Modificati

### 1. Componente condiviso UI
- **`src/components/ui/CardComprimibileInfo.tsx`**
  - `InfoCardToggle`: icona info circolare cliccabile (`aria-expanded`, `stopPropagation`).
  - `InfoCardBox`: callout informativo inline anti-clipping mobile/desktop (`print:hidden`).
  - `GuidaCardInline`: wrapper compatto self-contained per icona info singola.
  - `HeaderCardInfo`: intestazione card riutilizzabile con icona info a destra e box esplicativo inline a tutta larghezza.
  - `CardComprimibileInfo`: card comprimibile (`role="button"` su header per evitare nested `<button>`), supporto `badge`, `azioniHeaderDestra`, `controlloEsterno` (sincronizzazione espandi/comprimi tutto) e `stampaSempreVisibile` (`hidden print:block` per stampa browser Modello D).

### 2. Sezione RUNTS & PDF (default tutte chiuse)
- **`src/components/ModuloRunts.tsx`** e **`src/components/SezioneRicevuteRunts.tsx`**:
  - Tutte le 13 card (`modelloD`, `riconciliazione`, `riserve`, `creditiDebiti`, `ibanL124`, `art6`, `riforma2026`, `legge104`, `checklist`, `cinquePerMille`, `progetti`, `preventivo`, `ricevute`) partono **chiuse (`false`)**.
  - Pulsante globale `Espandi tutto / Comprimi tutto`.
  - Card sempre presenti anche quando vuote (`ibanL124`, `cinquePerMille`, `progetti`) con stato vuoto esplicito e badge contatore.
  - Compatibilità stampa browser (`print:block`) e motore vettoriale `pdfModelloD` preservate integralmente.

### 3. Guide di Sezione (`GuidaModulo`) estese a 16/16 sezioni
Aggiunte a:
- `src/components/ModuloVolontariTessere.tsx`
- `src/components/ModuloCostituzioneStatuto.tsx`
- `src/components/ModuloCariche.tsx`
- `src/components/ModuloAssembleaSoci.tsx`
- `src/components/ModuloConsiglioDirettivo.tsx`
- `src/components/ModuloAttiPresidente.tsx`
- `src/components/ModuloAlboProtocollo.tsx`
- `src/components/ModuloRimborsiSpese.tsx` (preservando il toggle esistente `Vedi regole e limiti`)

### 4. Guide Info Cliccabili (`HeaderCardInfo`) su Dashboard, Modali e Card Principali
- **`src/App.tsx`**: 4 KPI del Cruscotto convertiti da `<button>` a `<div role="button">` (evita `<button>` annidati invalidi; click su icona info non attiva navigazione) + card `Anagrafica Associativa & Dati Sociali` + card `Sicurezza e Portabilità Dati`.
- **`src/components/ModaleAnagraficaEnte.tsx`**: blocchi Anteprima Intestazione PDF, Firma Grafica vs FEQ AgID, Parametri Fiscali 2026 & Esercizi Chiusi.
- **`src/components/ModaleRipristinaBackup.tsx`**: spiegazione dry-run diff, modalità `Unisci` vs `Sovrascrivi`, retrocompatibilità `v2.6–v2.10` e audit trail `ricevute_fiscali`.
- Card principali di `ModuloSoci.tsx`, `ModuloPrimaNota.tsx` (popup `HelpCircle` RUNTS esistente preservato), `ModuloTesoreriaFatture.tsx`, `ModuloRapportiIstituzionali.tsx`, `ModuloEventiTurni.tsx`, `ModuloGdpr.tsx`.

## Effetti e Integrità Sistemica
- Intervento **puramente UI/UX** (`print:hidden` su guide e toggle).
- Nessuna modifica a `src/types.ts`, `firestore.rules`, `firebase-blueprint.json`, `src/utils/backup.ts`, `src/utils/ricevute.ts`, `src/utils/contabilita.ts`, calcoli fiscali/contabili o PDF.
- Nota onesta: le righe/schede ripetitive interne (singoli soci, movimenti, eventi o convocazioni) usano la guida di card/sezione per evitare sovraccarico visivo.

## Verifica Eseguita
- `compile_applet` (`vite build`): **OK**
- `lint_applet` (`tsc --noEmit`): **OK**
