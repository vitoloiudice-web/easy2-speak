export interface TemplateVerbaleAssemblea {
  id: string;
  etichetta: string;
  descrizione: string;
  ordineDelGiorno: string;
  svolgimento: string;
  delibereSintesi: string;
}

export interface TemplateVerbaleConsiglio {
  id: string;
  etichetta: string;
  descrizione: string;
  ordineDelGiorno: string;
  discussione: string;
  deliberaSuggerita?: {
    oggetto: string;
    testoDelibera: string;
  };
}

export const TEMPLATE_VERBALI_ASSEMBLEA: TemplateVerbaleAssemblea[] = [
  {
    id: 'approvazione_rendiconto',
    etichetta: 'Approvazione Rendiconto per Cassa (Modello D)',
    descrizione: 'Seduta ordinaria annuale per esame e approvazione bilancio RUNTS.',
    ordineDelGiorno:
      '1. Relazione del Presidente sulle attività svolte nell’esercizio chiuso;\n' +
      '2. Esame e approvazione del Rendiconto per Cassa (Modello D — D.M. 05/03/2020) e nota informativa;\n' +
      '3. Programmazione attività e preventivo esercizio successivo;\n' +
      '4. Varie ed eventuali.',
    svolgimento:
      'Il Presidente apre la seduta constatando la regolare convocazione ai sensi di statuto e la validità della costituzione in base alle presenze registrate.\n' +
      'Il Tesoriere illustra le voci di entrata e di uscita del Rendiconto per Cassa (Modello D), i saldi di cassa e banca al 31/12, le riserve vincolate e l’esito della verifica di secondarietà delle attività diverse (Art. 6 CTS).\n' +
      'Segue ampia discussione tra i soci presenti. Al termine, il Rendiconto viene posto in votazione.',
    delibereSintesi:
      'L’Assemblea, all’unanimità / a maggioranza dei presenti, approva il Rendiconto per Cassa (Modello D) dell’esercizio chiuso e dà mandato al Presidente/Tesoriere per il deposito sul portale RUNTS nei termini di legge (entro il 30 giugno).',
  },
  {
    id: 'rinnovo_cariche',
    etichetta: 'Rinnovo Cariche Sociali (Direttivo / Presidente)',
    descrizione: 'Elezione Consiglio Direttivo, Presidente, Segretario e Tesoriere.',
    ordineDelGiorno:
      '1. Determinazione numero componenti del Consiglio Direttivo;\n' +
      '2. Presentazione candidature ed elezione cariche sociali;\n' +
      '3. Accettazione incarichi e deleghe operative;\n' +
      '4. Varie ed eventuali.',
    svolgimento:
      'Accertata la validità dell’Assemblea e scaduto il mandato precedente, il Presidente invita i soci a presentare le candidature per il rinnovo del Consiglio Direttivo.\n' +
      'Raccolte le candidature e accertato il possesso dei requisiti statutari (elettorato attivo/passivo e regolarità quota associativa), si procede alle operazioni di voto.',
    delibereSintesi:
      'L’Assemblea elegge i nuovi componenti del Consiglio Direttivo per il mandato statutario [INSERIRE DURATA] anni. Gli eletti accettano la carica. Si dà mandato per l’aggiornamento delle cariche sul RUNTS e presso l’istituto bancario.',
  },
  {
    id: 'modifica_statuto',
    etichetta: 'Assemblea Straordinaria — Modifica Statuto',
    descrizione: 'Adeguamento o modifica clausole statutarie ai sensi CTS.',
    ordineDelGiorno:
      '1. Illustrazione proposta di modifica dello Statuto sociale;\n' +
      '2. Discussione e votazione degli articoli modificati;\n' +
      '3. Delega per registrazione atto e deposito RUNTS.',
    svolgimento:
      'Il Presidente verifica il quorum rafforzato previsto dallo Statuto per le assemblee straordinarie.\n' +
      'Vengono letti integralmente gli articoli oggetto di modifica, chiarendo le motivazioni associative e normative (D.Lgs. 117/2017).\n' +
      'Aperta la votazione articolo per articolo e sul testo coordinato finale.',
    delibereSintesi:
      'L’Assemblea Straordinaria approva il nuovo testo statutario allegato al presente verbale e delega il Presidente a provvedere agli adempimenti di registrazione presso l’Agenzia delle Entrate e variazione sul RUNTS.',
  },
  {
    id: 'convenzioni_mandato_stipula',
    etichetta: 'Convenzioni / Partenariati / Patrocini (Mandato a stipulare)',
    descrizione: 'Approvazione preventiva e affidamento mandato a Consiglio Direttivo/Presidente per negoziare e sottoscrivere accordi.',
    ordineDelGiorno:
      '1. Esame proposta di [convenzione / partenariato / patrocinio] con [DENOMINAZIONE ENTE / SOGGETTO];\n' +
      '2. Valutazione impegni operativi, economici e compatibilità statutaria (D.Lgs. 117/2017);\n' +
      '3. Conferimento mandato al [Consiglio Direttivo / Presidente] per negoziazione e sottoscrizione;\n' +
      '4. Varie ed eventuali.',
    svolgimento:
      'Il Presidente illustra i contenuti essenziali della proposta di [convenzione / partenariato / patrocinio] con [DENOMINAZIONE ENTE / SOGGETTO] (C.F./P.IVA [INSERIRE]), avente ad oggetto [DESCRIVERE OGGETTO E FINALITÀ], con durata prevista [DURATA / DATE] e [nessun onere economico / contributo o spesa prevista di € ...].\n' +
      'L’Assemblea verifica la coerenza dell’iniziativa con le finalità civiche, solidaristiche e di utilità sociale previste dallo Statuto, la sostenibilità organizzativa e gli eventuali obblighi di rendicontazione e trasparenza (es. Art. 55–56 CTS, L. 124/2017, CUP/CIG [SE APPLICABILE]).\n' +
      'Dopo ampia discussione e chiarimenti, la proposta di autorizzazione e conferimento mandato viene posta ai voti.',
    delibereSintesi:
      'L’Assemblea, all’unanimità / a maggioranza dei presenti, approva la bozza/proposta di [convenzione / partenariato / patrocinio] con [DENOMINAZIONE ENTE / SOGGETTO] e conferisce espresso mandato al [Consiglio Direttivo / Presidente] per negoziare i dettagli esecutivi, sottoscrivere l’atto definitivo entro [DATA/TERMINE] e provvedere agli adempimenti di archiviazione (Albo & Protocollo / Rapporti & Contratti), copertura in bilancio [VOCE RUNTS] ed eventuale pubblicazione di trasparenza.',
  },
  {
    id: 'convenzioni_ratifica_sottoscritti',
    etichetta: 'Convenzioni / Partenariati / Patrocini (Ratifica già sottoscritti)',
    descrizione: 'Approvazione e ratifica di accordi già sottoscritti, negoziati o contratti dal Consiglio Direttivo/Presidente.',
    ordineDelGiorno:
      '1. Informativa su [convenzione / partenariato / patrocinio] già sottoscritto/negoziato con [DENOMINAZIONE ENTE / SOGGETTO];\n' +
      '2. Esame clausole, effetti operativi e ricadute economico-finanziarie;\n' +
      '3. Approvazione e ratifica dell’operato del [Consiglio Direttivo / Presidente];\n' +
      '4. Varie ed eventuali.',
    svolgimento:
      'Il Presidente espone i termini dell’accordo di [convenzione / partenariato / patrocinio] stipulato/negoziato in data [DATA SOTTOSCRIZIONE] (Prot. [INSERIRE PROTOCOLLO]) con [DENOMINAZIONE ENTE / SOGGETTO] (C.F./P.IVA [INSERIRE]), avente ad oggetto [DESCRIVERE OGGETTO], validità [DURATA / SCADENZA] ed eventuale impatto economico [€ ... / gratuito].\n' +
      'Vengono illustrate le ragioni di opportunità e/o urgenza che hanno portato il [Consiglio Direttivo / Presidente] a procedere preventivamente, confermando la piena conformità alle finalità statutarie e alle norme del Codice del Terzo Settore (D.Lgs. 117/2017).\n' +
      'L’Assemblea prende visione del testo integrale allegato al verbale e procede alla votazione per la ratifica.',
    delibereSintesi:
      'L’Assemblea, all’unanimità / a maggioranza dei presenti, approva e ratifica ad ogni effetto il [convenzione / partenariato / patrocinio] già sottoscritto/negoziato dal [Consiglio Direttivo / Presidente] con [DENOMINAZIONE ENTE / SOGGETTO] (Prot. [INSERIRE PROTOCOLLO]), facendo propri gli impegni assunti e disponendone la registrazione e conservazione nell’archivio associativo (Albo & Protocollo / Rapporti & Contratti) e nella relativa documentazione contabile/di trasparenza (L. 124/2017, se dovuta).',
  },
];

export const TEMPLATE_VERBALI_CONSIGLIO: TemplateVerbaleConsiglio[] = [
  {
    id: 'ammissione_esclusione_soci',
    etichetta: 'Ammissione / Esclusione Soci',
    descrizione: 'Valutazione nuove domande di adesione e aggiornamento Libro Soci.',
    ordineDelGiorno:
      '1. Esame e ratifica nuove domande di ammissione a socio;\n' +
      '2. Eventuale verifica decadenza / esclusione soci morosi o dimissionari;\n' +
      '3. Aggiornamento Registro Volontari (Art. 17 CTS);\n' +
      '4. Varie ed eventuali.',
    discussione:
      'Il Consiglio esamina le domande di ammissione pervenute, verificando la completezza anagrafica, la presa visione dell’informativa privacy GDPR e la condivisione delle finalità statutarie.',
    deliberaSuggerita: {
      oggetto: 'Ammissione nuovi soci e aggiornamento Libro Soci',
      testoDelibera:
        'Il Consiglio Direttivo delibera di accogliere le domande di ammissione pervenute (vedi elenco protocolli allegato), autorizzando l’iscrizione progressiva nel Libro Soci e il rilascio della tessera annuale previo versamento della quota associativa.',
    },
  },
  {
    id: 'rimborsi_volontari_art17',
    etichetta: 'Delibera Rimborsi Spese Volontari (Art. 17 CTS)',
    descrizione: 'Criteri massimali e autorizzazione rimborsi documentati/autocertificati.',
    ordineDelGiorno:
      '1. Approvazione criteri e massimali rimborsi spese volontari ex Art. 17 D.Lgs. 117/2017;\n' +
      '2. Esame richieste di rimborso pendenti;\n' +
      '3. Varie ed eventuali.',
    discussione:
      'Il Consiglio richiama il divieto di rimborsi forfettari (Art. 17 c. 3 CTS) e i limiti massimi per l’autocertificazione delle spese non documentabili (10 €/giorno e 150 €/mese, Art. 17 c. 4 CTS), verificando l’eventuale utilizzo di mezzi propri e relative tariffe ACI.',
    deliberaSuggerita: {
      oggetto: 'Adozione regolamento e autorizzazione rimborsi spese Art. 17 CTS',
      testoDelibera:
        'Il Consiglio Direttivo approva il rimborso delle spese effettivamente sostenute e documentate dai volontari regolarmente iscritti e assicurati, nel rispetto delle tipologie e dei massimali deliberati (max 10 €/giorno e 150 €/mese per autocertificazioni Art. 17 c. 4 CTS).',
    },
  },
  {
    id: 'polizza_convenzione',
    etichetta: 'Stipula / Rinnovo Polizza Art. 18 o Convenzione',
    descrizione: 'Approvazione copertura assicurativa obbligatoria o accordo con enti terzi.',
    ordineDelGiorno:
      '1. Esame preventivo polizza assicurativa volontari (Art. 18 CTS) o bozza convenzione;\n' +
      '2. Copertura finanziaria e imputazione in bilancio;\n' +
      '3. Delega alla sottoscrizione al Presidente.',
    discussione:
      'Vengono esaminate condizioni economiche, massimali infortuni/malattie/RCT e clausole di recesso della polizza o della convenzione proposta, verificando la disponibilità di cassa/banca.',
    deliberaSuggerita: {
      oggetto: 'Approvazione stipula/rinnovo contratto e delega firma Presidente',
      testoDelibera:
        'Il Consiglio Direttivo approva la stipula/rinnovo dell’accordo alle condizioni esaminate, autorizza la relativa spesa con imputazione alla voce RUNTS competente e conferisce delega al Presidente per la sottoscrizione.',
    },
  },
  {
    id: 'cd_convenzioni_mandato_presidente',
    etichetta: 'Convenzioni / Partenariati / Patrocini — Mandato al Presidente',
    descrizione: 'Approvazione accordo da sottoscrivere/negoziare e affidamento mandato al Presidente.',
    ordineDelGiorno:
      '1. Esame bozza/proposta di [convenzione / partenariato / patrocinio] con [DENOMINAZIONE ENTE / SOGGETTO];\n' +
      '2. Verifica sostenibilità operativa, copertura finanziaria e conformità statutaria;\n' +
      '3. Affidamento mandato al Presidente per negoziazione e sottoscrizione;\n' +
      '4. Varie ed eventuali.',
    discussione:
      'Il Presidente presenta al Consiglio i contenuti della proposta di [convenzione / partenariato / patrocinio] con [DENOMINAZIONE ENTE / SOGGETTO] (C.F./P.IVA [INSERIRE]), avente ad oggetto [DESCRIVERE OGGETTO], durata [DURATA / DATE] e condizioni economiche [nessun onere / spesa o contributo previsto di € ... — voce RUNTS ...].\n' +
      'Il Consiglio valuta l’interesse associativo, la compatibilità con lo Statuto e gli adempimenti normativi connessi (Art. 55–56 CTS, polizza Art. 18 CTS se presenti volontari, trasparenza L. 124/2017 se ente pubblico), nonché eventuali limiti e condizioni negoziali.',
    deliberaSuggerita: {
      oggetto: 'Approvazione [convenzione / partenariato / patrocinio] con [ENTE] e mandato al Presidente',
      testoDelibera:
        'Il Consiglio Direttivo approva la proposta di [convenzione / partenariato / patrocinio] con [DENOMINAZIONE ENTE / SOGGETTO] e conferisce espresso mandato al Presidente per negoziare, perfezionare e sottoscrivere l’accordo entro [DATA/TERMINE] nel rispetto dei limiti approvati ([onere max € ... / assenza di oneri]), autorizzando gli atti esecutivi e la registrazione in Albo & Protocollo / Rapporti & Contratti.',
    },
  },
  {
    id: 'cd_convenzioni_ratifica_presidente',
    etichetta: 'Convenzioni / Partenariati / Patrocini — Ratifica atti Presidente',
    descrizione: 'Approvazione e ratifica di accordi già sottoscritti, negoziati o contratti dal Presidente.',
    ordineDelGiorno:
      '1. Relazione del Presidente su [convenzione / partenariato / patrocinio] già sottoscritto/negoziato con [DENOMINAZIONE ENTE / SOGGETTO];\n' +
      '2. Verifica clausole, impegni assunti e coerenza di bilancio;\n' +
      '3. Ratifica dell’operato del Presidente;\n' +
      '4. Varie ed eventuali.',
    discussione:
      'Il Presidente riferisce in merito alla [convenzione / partenariato / patrocinio] già sottoscritto/negoziato/contratto in data [DATA SOTTOSCRIZIONE] (Prot. [INSERIRE PROTOCOLLO]) con [DENOMINAZIONE ENTE / SOGGETTO] (C.F./P.IVA [INSERIRE]), avente ad oggetto [DESCRIVERE OGGETTO], validità [DURATA / SCADENZA] ed eventuale impatto economico [€ ... / gratuito].\n' +
      'Esaminata copia dell’atto allegato e valutate le motivazioni operative/di urgenza, il Consiglio ne accerta la piena rispondenza alle finalità statutarie e la copertura finanziaria in bilancio (se onerosa).',
    deliberaSuggerita: {
      oggetto: 'Ratifica [convenzione / partenariato / patrocinio] sottoscritto dal Presidente con [ENTE]',
      testoDelibera:
        'Il Consiglio Direttivo approva e ratifica ad ogni effetto di legge e di statuto la [convenzione / partenariato / patrocinio] già sottoscritto/negoziato dal Presidente con [DENOMINAZIONE ENTE / SOGGETTO] in data [DATA] (Prot. [INSERIRE PROTOCOLLO]), facendo propri gli obblighi assunti e disponendone l’archiviazione in Albo & Protocollo / Rapporti & Contratti, nonché il rispetto degli obblighi di rendicontazione e trasparenza (L. 124/2017, se applicabile).',
    },
  },
];
