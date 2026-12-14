/* ===================================================================
   Normwerte Tiefschlaf (Methode M5 in src/core/74-sleep-deep.js; Paket T1, Plan 1.4). BL.data.sleepNorms.
   Jede Zahl steht wörtlich in der PubMed-Zusammenfassung (Abstract) der genannten Arbeit; geprüft am 06.11.2026 über PubMed (PMID in Klammern).
   Nichts gerundet, nichts ergänzt. Wo eine Quelle keine Zahl nennt, steht hier keine.

   NORMEN (Tiefschlaf = Slow-Wave-Sleep, SWS, in % der Schlafzeit, Polysomnographie im Labor)
     Van Cauter E, Leproult R, Plat L. JAMA 2000;284:861-868, DOI 10.1001/jama.284.7.861 (PMID 10938176): 149 gesunde Männer, 16–83 Jahre.
       Abstract: "mean (SEM) percentage of deep slow wave sleep decreased from 18.9% (1.3%) during early adulthood (age 16-25 years) to 3.4% (1.0%) during
       midlife (age 36-50 years)"; von der Lebensmitte bis zum Alter (71–83) "no further significant decrease". Es sind Mittelwerte mit Standardfehler, KEINE
       Streubereiche: lo/hi bleiben leer, ein „Bereich“ wird nicht erfunden. Für 26–35 und 51–70 Jahre nennt das Abstract keine Zahl: keine Zeile.
     Boulos MI et al. Lancet Respir Med 2019;7:533-543, DOI 10.1016/S2213-2600(19)30057-8 (PMID 31006560): 169 Studien, 5273 gesunde Erwachsene, aktuelle AASM-Kriterien.
       Abstract: Veränderung des N3-Anteils je Altersdekade -0,1 % (95-%-KI -0,1 bis 0,0), "not significant". Den gepoolten N3-Mittelwert nennt das Abstract nicht
       (Volltext nicht frei verfügbar, nicht geprüft): keine Mittelwert-Zeile.
     Ohayon MM et al. Sleep 2004;27:1255-1273, DOI 10.1093/sleep/27.7.1255 (PMID 15586779): 65 Studien, 3577 Personen, 5–102 Jahre.
       Abstract: Slow-Wave-Anteil sinkt mit dem Alter signifikant ("significantly negatively correlated with age" bei Kindern/Jugendlichen, "significantly decreased with
       age" bei Erwachsenen); Effektstärken hängen stark davon ab, wie streng die Teilnehmenden gesichtet wurden. Keine Zahl im Abstract: keine Zeile.
   WIDERSPRUCH (Pflichthinweis im Sheet, Schlüssel sd.m5.widerspruch): Van Cauter (nur Männer, ältere Labordaten) zeigt einen starken Rückgang von 18,9 % auf 3,4 %, die
     Meta-Analyse von Boulos (beide Geschlechter, aktuelle Kriterien) findet keinen signifikanten Rückgang des N3-Anteils mit dem Alter. Die Quellen stimmen nicht überein.
     Ein grober Bereich ist deshalb nur dort angegeben, wo eine Quelle ihn trägt (derzeit nirgends); sonst steht nur der Mittelwert mit Quelle.

   GERAETE (Genauigkeit der Geräte gegen Polysomnographie; Grundlage für „unsicher“ bei M1, M5, M6):
     Dong X et al. PLoS One 2022;17:e0275287, DOI 10.1371/journal.pone.0275287 (PMID 36256631): Fitbit Charge 4, 37 Personen mit chronischer Insomnie; Tiefschlaf
       unterschätzt um 41,4 min (p < 0,0001), Leichtschlaf überschätzt um 37,7 min.
     Robbins R et al. Sensors 2024;24:6532, DOI 10.3390/s24206532 (PMID 39460013): 35 Gesunde (20–50 J.), eine Nacht; Fitbit Sense 2 unterschätzt Tiefschlaf um 15 min
       (p < 0,001), überschätzt Leichtschlaf um 18 min; Schlafdauer vergleichbar mit PSG.
     Lee T et al. JMIR Mhealth Uhealth 2023;11:e50983, DOI 10.2196/50983 (PMID 37917155): 11 Verbrauchergeräte (u. a. Withings Sleep Tracking Mat, Fitbit Sense 2),
       75 Personen; Makro-F1 der Schlafphasen je Gerät zwischen 0,26 und 0,69; Geräteklassen verhalten sich verschieden.
   GERAETE, Ergänzung E1 (PLAN-EEG-SCHLAF 1.3; nur Abstract-Zahlen, nichts gerundet; Referenz ist jeweils die Polysomnographie, PSG):
     Lanthier M et al. Sleep Adv 2025;7(1):zpaf089, DOI 10.1093/sleepadvances/zpaf089 (PMID 41523700): 56 Erwachsene, eine Labornacht, 47 auswertbar (20–71 J.); Muse-S mit
       automatischem Staging gegen PSG: Cohen-κ 0,76 (ganze Nacht), N3 „substantial agreement“, Genauigkeit 88–96 % über alle Stadien; Muse-S im Mittel +15 min N3 gegenüber PSG.
       Ob der dort verwendete Algorithmus dem der aktuellen Muse-App entspricht, nennt das Abstract nicht. Steht unter `eeg` (Referenzgerät dieser Kalibrierung), nicht unter `geraete`.
     de Zambotti M et al. Chronobiol Int 2018;35(4):465–476, DOI 10.1080/07420528.2017.1413578 (PMID 29235907): Fitbit Charge 2, 44 Gesunde, eine Labornacht; N3-Genauigkeit 0,49,
       N3 um 24 min unterschätzt, N1+N2 um 34 min überschätzt.
     Stefanos MA et al. JMIR Hum Factors 2026;13:e77033, DOI 10.2196/77033 (PMID 41926681): Withings Sleep Analyzer, 117 Gesunde, Heim-PSG (Autoren von Withings); Genauigkeit der
       Schlafstadien 63 %, κ 0,49; Tiefschlaf −46 min (95-%-KI −59 bis −34), Leichtschlaf +1 h 21 min, REM −15 min, Gesamtschlaf +20 min.
     Searles ME et al. Sleep Adv 2026;7(1):zpag006, DOI 10.1093/sleepadvances/zpag006 (PMID 41768372): 13 junge, 19 ältere Erwachsene, eine Nacht; bei Älteren Tiefschlaf-Bias Fitbit
       Sense 2 −29,3 min (Vorzeichen im Abstract widersprüchlich: dort „overestimated“ mit negativem Wert, deshalb unsicher), Withings Sleep Mat +97,4 min; „Devices performed poorly in
       identifying individual sleep stages, particularly deep sleep“. Die Richtung des Fehlers ist je Gerät und Studie nicht konstant (Withings −46 gegenüber +97,4 min):
       Die Kalibrierung rechnet deshalb nur aus eigenen gepaarten Nächten, nie aus diesen Zahlen.
   KONTEXT (nur für Texte im Sheet, nie für Rechnungen):
     Fung MM et al. Hypertension 2011;58:596-603, DOI 10.1161/HYPERTENSIONAHA.111.174409 (PMID 21876072): 784 Männer ab 65; niedriger SWS-Anteil (unterstes gegenüber
       oberstem Quartil) mit OR 1,83 (95-%-KI 1,18–2,85) für später auftretenden Bluthochdruck; Beobachtungsstudie.
     Himali JJ et al. JAMA Neurol 2023;80:1326-1333, DOI 10.1001/jamaneurol.2023.3889 (PMID 37902739): Framingham, 346 Personen ab 60; SWS-Anteil sank im Mittel um 0,6 %
       (SD 1,5) pro Jahr; je 1 % Rückgang pro Jahr HR 1,27 (95-%-KI 1,06–1,54) für Demenz; Beobachtungsstudie, kein Beleg für Ursache.
   Alle Angaben beschreiben Gruppen, nicht die einzelne Person, und sind keine ärztliche Bewertung.
   =================================================================== */
BL.data = BL.data || {};
BL.data.sleepNorms = {
  version: 1,
  einheit: "%",
  /* von/bis: Alter in Jahren (einschließlich); geschlecht: null (beide) | "m" | "w"; lo/hi: Streubereich in % (null = die Quelle nennt keinen);
     mittel/sem: Mittelwert und Standardfehler in % (null = nicht genannt) */
  tabelle: [
    {von: 16, bis: 25, geschlecht: "m", lo: null, hi: null, mittel: 18.9, sem: 1.3, quelle: "10.1001/jama.284.7.861", hinweis: "Van Cauter 2000, nur Männer, Mittelwert (SEM)"},
    {von: 36, bis: 50, geschlecht: "m", lo: null, hi: null, mittel: 3.4, sem: 1.0, quelle: "10.1001/jama.284.7.861", hinweis: "Van Cauter 2000, nur Männer, Mittelwert (SEM)"}
  ],
  widerspruch: true,
  widerspruch_key: "sd.m5.widerspruch",
  /* Quellen der Normaussagen (Reihenfolge fest) */
  quellen: ["10.1093/sleep/27.7.1255", "10.1016/S2213-2600(19)30057-8", "10.1001/jama.284.7.861"],
  /* Boulos 2019: Änderung des N3-Anteils je Dekade (Abstract), nicht signifikant */
  trend_dekade: {wert: -0.1, ki_lo: -0.1, ki_hi: 0.0, signifikant: false, quelle: "10.1016/S2213-2600(19)30057-8"},
  geraete: [
    {quelle: "10.1371/journal.pone.0275287", geraet: "Fitbit Charge 4", tief_diff_min: -41.4, leicht_diff_min: 37.7, n: 37, gruppe: "chronische Insomnie"},
    {quelle: "10.3390/s24206532", geraet: "Fitbit Sense 2", tief_diff_min: -15, leicht_diff_min: 18, n: 35, gruppe: "gesund, 20–50 Jahre"},
    {quelle: "10.1080/07420528.2017.1413578", geraet: "Fitbit Charge 2", tief_diff_min: -24, leicht_diff_min: 34, n: 44, gruppe: "gesund, eine Labornacht (leicht = N1+N2)"},
    {quelle: "10.2196/77033", geraet: "Withings Sleep Analyzer", tief_diff_min: -46, tief_ki_lo: -59, tief_ki_hi: -34, leicht_diff_min: 81, n: 117, gruppe: "gesund, Heim-PSG, Autoren von Withings"},
    {quelle: "10.1093/sleepadvances/zpag006", geraet: "Fitbit Sense 2", tief_diff_min: -29.3, n: 19, gruppe: "ältere Erwachsene, eine Nacht", unsicher_vorzeichen: true},
    {quelle: "10.1093/sleepadvances/zpag006", geraet: "Withings Sleep Mat", tief_diff_min: 97.4, n: 19, gruppe: "ältere Erwachsene, eine Nacht"},
    {quelle: "10.2196/50983", geraet: "11 Verbrauchergeräte (u. a. Withings Sleep Tracking Mat, Fitbit Sense 2)", makro_f1_min: 0.26, makro_f1_max: 0.69, n: 75, gruppe: "Schlaflabor, Korea"}
  ],
  /* Referenzgerät der EEG-Kalibrierung (Muse-S gegen PSG); n = auswertbare Nächte */
  eeg: [
    {quelle: "10.1093/sleepadvances/zpaf089", geraet: "Muse-S", kappa: 0.76, n3_diff_min: 15, genauigkeit_min: 88, genauigkeit_max: 96, n: 47, gruppe: "Erwachsene 20–71 Jahre, eine Labornacht"}
  ],
  kontext: [
    {quelle: "10.1161/HYPERTENSIONAHA.111.174409", art: "Beobachtung", aussage: "SWS niedrig, Bluthochdruck später (Männer ab 65), OR 1,83 (1,18–2,85)"},
    {quelle: "10.1001/jamaneurol.2023.3889", art: "Beobachtung", aussage: "SWS-Verlust pro Jahr, Demenz später (ab 60), HR 1,27 (1,06–1,54)"}
  ]
};
