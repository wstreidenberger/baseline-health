# Play Store listing (Italiano)

Status: maschinell übersetzt aus listing-en.md (03.11.2026, Version 1.2). Nicht von Muttersprachlern geprüft; vor der Veröffentlichung gegenlesen lassen. Fachbegriffe nach src/i18n/glossar.md, Anrede wie in der App. Limits: Titel 30, Kurzbeschreibung 80, Beschreibung 4000 (`node store/check-listings.mjs`). Regeln: Wellness und Information, keine Diagnose-, Heil- oder Therapieversprechen; Aniva nur als gekennzeichneter Empfehlungslink.

## Title
Baseline: Longevità e salute

## Short description
Esami, allenamento, sonno, longevità: dati locali, tua IA, report per il medico

## Full description
Baseline è il tuo diario di salute personale per biohacking e longevità: esami del sangue, allenamento, sonno, alimentazione, integratori, benessere e misurazioni in un unico posto. Per impostazione predefinita i tuoi dati restano sul dispositivo: nessun account, nessuna pubblicità, nessun tracciamento.

INIZIA CON IL CHECK BASELINE

Il check Baseline ti guida attraverso i tuoi valori di partenza: profilo, un pannello iniziale di esami del sangue, test di forma fisica (stima del VO2max, forza di presa, test di alzata da seduto, equilibrio su una gamba), misure corporee e un primo piano di allenamento.

COSA FA BASELINE

Esami del sangue: registra i referti di laboratorio, segui ogni marcatore nel tempo, intervalli di riferimento, conversione delle unità, età biologica.
Allenamento: piani con rotazione, serie, timer di recupero, record, sequenze di movimento animate con mappa del corpo.
Sonno e recupero: fasi del sonno, frequenza cardiaca a riposo, HRV, zone di frequenza cardiaca, un punteggio di recupero dal tuo wearable.
Longevità: VO2max confrontato con una tabella di riferimento pubblicata, forza di presa, composizione corporea, curva glicemica giornaliera del tuo CGM con valori riassuntivi.
Assunzioni e iniezioni: pacchetti giornalieri da spuntare, regolarità nel tempo, registro delle iniezioni con rotazione dei siti.
Benessere ed esperimenti: check-in quotidiano; confronta due periodi delle tue serie di misure (solo statistica, senza interpretazione).
Alimentazione: calorie e proteine, il tuo database di alimenti.

LA TUA IA

Il coach funziona con la tua chiave API (Anthropic o un fornitore compatibile). Registra pasti, benessere, assunzioni, misurazioni e serie di allenamento direttamente quando glielo chiedi, e puoi annullare ogni voce per 24 ore. Modifiche e importazioni (referti, etichette, piani) vengono mostrate prima come proposta. Senza chiave e consenso l'app non invia nulla.

In via facoltativa colleghi Baseline al tuo account Claude o ChatGPT: con il tuo consenso esplicito l'app carica riepiloghi su un server (Cloudflare, UE) che puoi eliminare in qualsiasi momento. Claude e ChatGPT possono solo leggere e fare proposte.

PER LA VISITA DAL MEDICO

Il report per il medico riunisce i dati che hai registrato tu stesso (valori del sangue, farmaci, parametri vitali, allenamento, benessere, le tue domande) in un PDF o file FHIR. Non contiene alcuna valutazione. Decidi tu chi lo riceve.

PRIVACY

Blocco dell'app con impronta o PIN del dispositivo, esportazione cifrata con la tua password, più profili locali, nessun SDK di analisi. Dieci lingue, tutte tradotte automaticamente tranne tedesco e inglese.

HEALTH CONNECT

Se lo consenti, Baseline legge passi, frequenza cardiaca, frequenza cardiaca a riposo, HRV, sonno, saturazione di ossigeno, frequenza respiratoria, peso, massa grassa, pressione arteriosa, calorie, VO2max, glicemia e altezza. Non scrive nulla; puoi revocare ogni autorizzazione in qualsiasi momento.

AVVERTENZE IMPORTANTI

Baseline non è un dispositivo medico e serve a informare. L'app non formula diagnosi e non dà raccomandazioni di trattamento o di dosaggio; gli intervalli di riferimento sono orientativi. Report e risposte del coach IA non sostituiscono il parere medico e possono contenere errori. In caso di disturbi o emergenze rivolgiti a un medico o al numero di emergenza locale.

Avviso pubblicitario: nella sezione esami del sangue e nel check Baseline, Baseline rimanda a un fornitore di esami (Aniva). È un link di segnalazione indicato come raccomandazione; lo sviluppatore può ricevere una commissione in caso di acquisto. L'app funziona anche senza.

Per Android 8.0 o successivo. Tutte le funzioni sono gratuite in questa versione.

## Screenshots
Vorgaben und Aufnahmen wie in `store/listing-en.md` (1080 x 1920, dieselben acht Ansichten). Bildunterschriften in dieser Sprache:

| Nr. | Bildunterschrift |
|---|---|
| 1 | La tua giornata a colpo d'occhio |
| 2 | Allenamento con sequenza di movimento |
| 3 | Sonno e recupero |
| 4 | Esami del sangue nel tempo |
| 5 | Coach con la tua chiave |
| 6 | I tuoi valori di longevità |
| 7 | Report per la visita medica |
| 8 | I tuoi dati restano con te |
