/* Umrechnung der Blutwert-Marker für die Anzeige (BL.units, core/16-units.js). Speicherung bleibt die Katalog-Einheit (src/data/bw-catalog.js).
   Je Marker-ID eine Liste alternativer Einheiten: {u: Einheit, mul: Faktor} bedeutet Anzeige = Katalogwert × mul; affine Fälle (HbA1c) tragen to(x) / from(x).
   Quelle der Faktoren: dieselben Umrechnungen wie der Befund-Import (core/34-importer.js IM_CONV, dort Quelleinheit -> Katalog-Einheit);
   hier steht jeweils die Gegenrichtung (Kehrwert bzw. gleicher Faktor, je nach Richtung des Importfaktors). Allgemeine SI-Umrechnungsfaktoren der klinischen Chemie
   (z. B. Cholesterin 38,67 mg/dl je mmol/l, Triglyzeride 88,57, Glukose 18,016, Kreatinin 88,4 µmol/l je mg/dl, Harnsäure 59,48 µmol/l je mg/dl).
   "approx": true markiert Näherungen (Lp(a) in mg/dl hängt vom Assay ab). Nur Anzeige; Referenzbereiche der Marker werden mit demselben Faktor umgerechnet. */
BL.data.unitsMarker = {
  tt:   [{u:"ng/ml", mul:1/3.467}, {u:"ng/dl", mul:1/0.03467}],
  ft:   [{u:"pg/ml", mul:1000}, {u:"ng/dl", mul:100}],
  e2:   [{u:"pg/ml", mul:1/3.671}, {u:"ng/dl", mul:1/36.71}],
  prl:  [{u:"mU/l", mul:21.2}],
  cort: [{u:"nmol/l", mul:27.59}],
  dhea: [{u:"µmol/l", mul:1/36.85}],
  ft4:  [{u:"pmol/l", mul:12.87}],
  ft3:  [{u:"pmol/l", mul:15.36}],
  chol: [{u:"mmol/l", mul:1/38.67}],
  ldl:  [{u:"mmol/l", mul:1/38.67}],
  hdl:  [{u:"mmol/l", mul:1/38.67}],
  tg:   [{u:"mmol/l", mul:1/88.57}],
  apob: [{u:"g/l", mul:0.01}],
  apoa1:[{u:"g/l", mul:0.01}],
  lpa:  [{u:"mg/dl", mul:1/2.15, approx:true}],
  glu:  [{u:"mmol/l", mul:1/18.016}],
  hba1c:[{u:"%", to:function(x){ return x / 10.929 + 2.15; }, from:function(x){ return (x - 2.15) * 10.929; }}],
  ins:  [{u:"pmol/l", mul:6.945}],
  hsc:  [{u:"mg/dl", mul:0.1}],
  uric: [{u:"µmol/l", mul:59.48}, {u:"mmol/l", mul:1/16.81}],
  krea: [{u:"µmol/l", mul:88.4}],
  ure:  [{u:"mmol/l", mul:1/6.006}],
  alb:  [{u:"g/l", mul:10}],
  hb:   [{u:"g/l", mul:10}, {u:"mmol/l", mul:1/1.611}],
  hk:   [{u:"l/l", mul:0.01}],
  mchc: [{u:"g/l", mul:10}],
  alt:  [{u:"µkat/l", mul:1/60}],
  ast:  [{u:"µkat/l", mul:1/60}],
  ggt:  [{u:"µkat/l", mul:1/60}],
  alp:  [{u:"µkat/l", mul:1/60}],
  fer:  [{u:"pmol/l", mul:2.247}],
  vitd: [{u:"nmol/l", mul:2.496}],
  b12:  [{u:"pmol/l", mul:1/1.355}]
};
