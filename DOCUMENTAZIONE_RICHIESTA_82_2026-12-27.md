# Documentazione — Richiesta #82 (2026-12-27)

## Oggetto
Audit e hardening completo pipeline dati, propagazione stato e salvataggio su 23 collezioni Firestore (`E2S gestionale`).

## Modifiche effettuate
1. **`src/utils/backup.ts` & `src/components/ModaleRipristinaBackup.tsx`**
   - `eseguiRipristinoBackup`: pre-lettura `ricevute_fiscali` esistenti prima del commit batch. Nuove ricevute create con `stato: 'emessa'` (eventuale annullamento in pass 2); ricevute esistenti aggiornate solo su transizione `emessa -> annullata` a parità di campi immutabili (`numeroProgressivo`, `importo`, `dataOperazione`, `tipo`); record già allineati/immutabili saltati e conteggiati in `saltatiRicevute` (evita `permission-denied` con `firestore.rules` hardened).
   - `validaBackupJson` / guard ripristino: estesa protezione pre-v2.7 (`minor < 7`) e controlli FK orfani a tutte le 22 relazioni (`tirocini`, `primanota`, `fatture`, `rimborsi_spese`, `accantonamenti_riserve`, `rapporti_istituzionali`, `turni`, `cariche`, `verb_assemblee`, `ricevute_fiscali`).
2. **`src/components/ModuloPrimaNota.tsx`**
   - Aggiunto `setTirocinioId('')` dopo creazione movimento (`addDoc`).
   - Conferma esplicita su modifica importo/data/tipo/canale di movimento collegato a ricevuta fiscale `emessa`.
   - Avviso collegamenti in `eliminaMovimento` (`ricevute_fiscali`, `rimborsi_spese`, `accantonamenti_riserve`).
   - `writeBatch` atomico in `eliminaRiserva` per azzerare `accantonamentoId: null` su `primanota` e `rapporti_istituzionali`.
3. **`src/components/ModuloSoci.tsx`, `ModuloEventiTurni.tsx`, `ModuloAssembleaSoci.tsx`**
   - `ModuloSoci.tsx`: `tirocini.socioIdCollegato` incluso in `contaRiferimentiSocio`.
   - `ModuloEventiTurni.tsx`: `eliminaEvento` scollega in `writeBatch` `primanota.eventoId` e `rimborsi_spese.eventoId` (oltre a eliminare `turni`).
   - `ModuloAssembleaSoci.tsx`: `eliminaConvocazione` scollega in `writeBatch` `verb_assemblee.convocazioneId`.
4. **`src/App.tsx`**
   - Aggiunto `clearSnapErr` nei 22 callback di successo `onSnapshot` (rimuove banner errore al ripristino rete/permessi).
   - Corretta etichetta toast esportazione backup `v2.9 -> v2.10`.
   - Cablate prop opzionali `tirocini` (`ModuloSoci`), `ricevuteFiscali`/`rimborsi` (`ModuloPrimaNota`), `movimenti`/`rimborsi` (`ModuloEventiTurni`).

## Effetti e propagazione
- Ripristino JSON compatibile con regole immutabili `ricevute_fiscali` senza alterare audit trail.
- Eliminazioni `accantonamenti_riserve`, `eventi`, `conv_assemblee` non lasciano FK orfane; eliminazione `soci` bloccata anche se collegata a `tirocini`.
- Nessuna modifica a `firestore.rules`, `firebase-blueprint.json`, `types.ts`, schemi di calcolo fiscale/RUNTS o PDF.

## Verifica eseguita
- `compile_applet` (`vite build`): OK.
- `lint_applet` (`tsc --noEmit`): OK.
- Test funzionale `validaBackupJson` + `eseguiRipristinoBackup` (mock Firestore): `RICHIESTA_82_TEST_OK 26/26 + RESTORE_IMMUTABLE_OK 4/4`.

## Nota operativa
- `firestore.rules` locale nel repo resta da verificare/deployare manualmente sulla Console Firebase del progetto `easy2-speak`.
