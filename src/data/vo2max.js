/* ===================================================================
   VO2max: Schätzer aus Testprotokollen und Einordnung nach Normtabelle (PLAN-STUFE2 F6). Besitzer: C5.
   BL.vo2 = { cooper(meter), uth(hfmax, ruhepuls), rockport({gewicht_kg, alter, geschlecht, minuten, puls}), perzentil(wert, alter, geschlecht), TABELLE, QUELLE, METHODEN }
   Alle Werte in ml/min/kg. Das sind Schätzungen aus Formeln der Literatur, keine Messung im Labor; die Einordnung ist ein Vergleichswert aus einer Normtabelle,
   keine Bewertung der Person.

   Quellen der Formeln
     Cooper 12-Minuten-Lauf:  VO2max = (Strecke in m - 504,9) / 44,73   (Cooper KH, JAMA 1968;203:201-204)
     Uth-Formel:              VO2max = 15,3 x HFmax / Ruhepuls          (Uth N et al., Eur J Appl Physiol 2004;91:111-115)
     Rockport 1-Meilen-Gehtest: VO2max = 132,853 - 0,0769 x Gewicht (lb) - 0,3877 x Alter + 6,315 x Geschlecht (Mann 1, Frau 0) - 3,2649 x Zeit (min) - 0,1565 x Puls
                              (Kline GM et al., Med Sci Sports Exerc 1987;19:253-259)
   Normtabelle: FRIEND-Register, Laufband, gemessene VO2max, Perzentile 10/25/50/75/90/95 je Dekade.
     Kaminsky LA, Arena R, Myers J. Reference Standards for Cardiorespiratory Fitness Measured With Cardiopulmonary Exercise Testing: Data From the Fitness Registry
     and the Importance of Exercise National Database. Mayo Clin Proc 2015;90(11):1515-1523, Tabelle 3 (DOI 10.1016/j.mayocp.2015.07.026, PMC4919021).
     Die Werte sind aus dem PMC-Volltext übernommen (zweimal gelesen, Stichprobe 40-49 und 60-69 beider Geschlechter mit der Originalzeile verglichen). Außerhalb der
     Tabelle (unter 20, ab 80 Jahren, Geschlecht nicht m/w) gibt es kein Perzentil: dort bleibt das Ergebnis leer, es wird nie geschätzt.
   =================================================================== */
BL.vo2 = (function(){
  var P = [10, 25, 50, 75, 90, 95];
  var TABELLE = {
    m: {20: [32.1, 40.1, 48.0, 55.2, 61.8, 66.3], 30: [30.2, 35.9, 42.4, 49.2, 56.5, 59.8], 40: [26.8, 31.9, 37.8, 45.0, 52.1, 55.6],
        50: [22.8, 27.1, 32.6, 39.7, 45.6, 50.7], 60: [19.8, 23.7, 28.2, 34.5, 40.3, 43.0], 70: [17.1, 20.4, 24.4, 30.4, 36.6, 39.7]},
    w: {20: [23.9, 30.5, 37.6, 44.7, 51.3, 56.0], 30: [20.9, 25.3, 30.2, 36.1, 41.4, 45.8], 40: [18.8, 22.1, 26.7, 32.4, 38.4, 41.7],
        50: [17.3, 19.9, 23.4, 27.6, 32.0, 35.9], 60: [14.6, 17.2, 20.0, 23.8, 27.0, 29.4], 70: [13.6, 15.6, 18.3, 20.8, 23.1, 24.1]}
  };
  var QUELLE = "FRIEND-Register (Kaminsky et al. 2015, Mayo Clin Proc 90:1515, Tabelle 3), Laufband";
  var METHODEN = [
    {k: "direkt", name: "Direkte Eingabe (Uhr oder Labor)"},
    {k: "cooper", name: "Cooper-12-Minuten-Lauf"},
    {k: "uth", name: "Uth-Formel (HFmax und Ruhepuls)"},
    {k: "rockport", name: "Rockport-1-Meilen-Gehtest"}
  ];
  function num(x){ x = typeof x === "string" ? parseFloat(x.replace(",", ".")) : x; return typeof x === "number" && isFinite(x) ? x : null; }
  function r1(v){ return Math.round(v * 10) / 10; }

  /* Strecke in Metern, die in 12 Minuten zurückgelegt wurde */
  function cooper(meter){ var m = num(meter); if(m == null || m < 500 || m > 5000) return null; return r1((m - 504.9) / 44.73); }
  function uth(hfmax, ruhepuls){ var a = num(hfmax), b = num(ruhepuls); if(a == null || b == null || b < 25 || a < 100 || a <= b) return null; return r1(15.3 * a / b); }
  /* o: {gewicht_kg, alter, geschlecht: "m"|"w", minuten (Zeit für 1 Meile = 1609 m zügig gehen), puls (Herzfrequenz am Ende)} */
  function rockport(o){
    o = o || {};
    var kg = num(o.gewicht_kg), age = num(o.alter), min = num(o.minuten), hr = num(o.puls);
    if(kg == null || age == null || min == null || hr == null || (o.geschlecht !== "m" && o.geschlecht !== "w")) return null;
    var v = 132.853 - 0.0769 * (kg * 2.20462) - 0.3877 * age + 6.315 * (o.geschlecht === "m" ? 1 : 0) - 3.2649 * min - 0.1565 * hr;
    return v > 0 ? r1(v) : null;
  }
  /* Einordnung: lineare Näherung zwischen den Tabellenwerten. -> {p, grenze: null|"unter"|"ueber", gruppe, quelle} oder null (außerhalb der Tabelle) */
  function perzentil(wert, alter, geschlecht){
    var v = num(wert), a = num(alter);
    if(v == null || a == null || (geschlecht !== "m" && geschlecht !== "w")) return null;
    var dec = Math.floor(a / 10) * 10;
    if(a < 20 || a >= 80 || !TABELLE[geschlecht][dec]) return null;
    var T = TABELLE[geschlecht][dec], gruppe = dec + "-" + (dec + 9), out = {p: null, grenze: null, gruppe: gruppe, geschlecht: geschlecht, quelle: QUELLE};
    if(v < T[0]){ out.p = P[0]; out.grenze = "unter"; return out; }
    if(v >= T[T.length - 1]){ out.p = P[P.length - 1]; out.grenze = "ueber"; return out; }
    for(var i = 0; i < T.length - 1; i++){
      if(v >= T[i] && v < T[i + 1]){ out.p = Math.round(P[i] + (v - T[i]) / (T[i + 1] - T[i]) * (P[i + 1] - P[i])); return out; }
    }
    return null;
  }
  return {cooper: cooper, uth: uth, rockport: rockport, perzentil: perzentil, TABELLE: TABELLE, PERZENTILE: P, QUELLE: QUELLE, METHODEN: METHODEN};
})();
