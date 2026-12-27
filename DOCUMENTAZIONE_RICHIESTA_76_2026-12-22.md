# Documentazione Sprint — Richiesta #76 (2026-12-22)

## Oggetto
Collegamento contabile opzionale `tirocinioId` tra **Tirocini** (`tirocini`), **Prima Nota** (`primanota`) e **Fatture & Pro-Forma** (`fatture`), con rendiconto economico live per tirocinante e protezione anti-orfani in eliminazione e backup.

## Modifiche eseguite
1. **`src/types.ts`**
   - Aggiunto `tirocinioId?: string` opzionale su `MovimentoPrimaNota` e `FatturaTesoriere`.
2. **`src/utils/tirocini.ts`**
   - Aggiunta interfaccia `RendicontoEconomicoTirocinio` e funzione pura `calcolaRendicontoEconomicoTirocinio(tirocinio, movimenti, fatture)`.
   - Esclude `giroconto` dai movimenti e `annullata` dalle fatture; calcola `totalePrevistoIndennitaEur` (`indennitaMensileEur * mesiDurata` per extracurriculari o con indennità > 0), `totalePagatoUsciteEur`, `totaleEntrateCollegateEur`, `totaleFattureCollegateEur` e `residuoStimatoEur`.
3. **`src/utils/backup.ts`**
   - Esteso `validaBackupJson` con warning se `primanota` o `fatture` contengono `tirocinioId` assenti in `tirocini`.
4. **`src/components/ModuloPrimaNota.tsx`**
   - Aggiunto prop `tirocini?: Tirocinio[]`, stato/reset/modifica `tirocinioId`, normalizzazione `tirocinioId: isGiroconto ? null : tirocinioId || null`, `<select>` opzionale filtrata su tirocini non conclusi/interrotti (o già collegato) con gestione esplicita ID orfano.
5. **`src/components/ModuloTesoreriaFatture.tsx`**
   - Aggiunto prop `tirocini?: Tirocinio[]`, stato/reset/modifica `tirocinioId`, normalizzazione `tirocinioId: tirocinioId || null`, `<select>` opzionale e propagazione automatica `tirocinioId` in conversione Pro-Forma → Fattura e in registrazione movimenti Prima Nota (incasso/pagamento + eventuali interessi di mora).
6. **`src/App.tsx`**
   - Passati `tirocini` a `ModuloPrimaNota` e `ModuloTesoreriaFatture`, e `movimenti` + `fatture` a `ModuloTirocini`.
7. **`src/components/ModuloTirocini.tsx`**
   - Aggiunti prop opzionali `movimenti` e `fatture`.
   - Riepilogo economico (`Previsto` / `Pagato` / `Residuo` / contatore `mov.` e `fatt.`) su card elenco e modale modifica (con jump a Prima Nota).
   - Guard integrità in `eliminaTirocinio`: avviso esplicito e `writeBatch` atomico che azzera `tirocinioId: null` su tutti i movimenti e fatture collegati (incluse fatture annullate o giroconti legacy) lasciando intatti registrazioni e saldi RUNTS.

## Propagazione ed effetti nel sistema
- Nessuna nuova collezione Firestore; nessuna modifica a `firestore.rules` o `metadata.json`.
- Piena retrocompatibilità con documenti esistenti privi di `tirocinioId` e con backup `v2.6`/`v2.7`/`v2.8`/`v2.9`.

## Test e verifica
- `compile_applet` (`vite build`): OK (`Build succeeded`).
- `lint_applet` (`tsc --noEmit`): OK (zero errori).
- Test SSR deterministico (`calcolaRendicontoEconomicoTirocinio` + `validaBackupJson`): `RICHIESTA_76_TEST_OK 14/14`.
