/* ===================================================================
   FHIR-Codes für den Export (BL.fhir, src/core/87-fhir.js; PLAN-STUFE2 F10). Besitzer: C5.

   Enthalten sind nur Codes, die im Plan (1.5) geprüft stehen. Alles andere (Blutmarker, Schlaf, Schritte, Tests ...) geht ohne LOINC-Code hinaus:
   als `text` mit einem lokalen Code im System urn:baseline:marker (Blutmarker) bzw. urn:baseline:messwert (übrige Werte). Nichts wird erfunden.
   `display` ist eine Anzeigehilfe, maßgeblich ist der Code.
     LOINC:  Körpergewicht 29463-7, Körpergröße 8302-2, Blutdruck-Panel 85354-9 (systolisch 8480-6, diastolisch 8462-4), Herzfrequenz 8867-4,
             Ruhepuls 40443-4, SpO2 2708-6, Atemfrequenz 9279-1, Körperfett % 41982-0, Glukose (Blut, Masse/Volumen) 2339-0,
             VO2 peak/kg 94122-9, HRV-SDNN 80404-7 (RMSSD hat keinen eigenen LOINC und geht als lokaler Code hinaus)
     UCUM:   kg, cm, mm[Hg], /min, %, mg/dL, mL/min/kg, ms, min, s, kcal, Cel und die Einheiten der Laborwerte (Tabelle UCUM_MARKER)
   =================================================================== */
BL.data = BL.data || {};
BL.data.fhirCodes = {
  SYSTEM: {loinc: "http://loinc.org", ucum: "http://unitsofmeasure.org", kategorie: "http://terminology.hl7.org/CodeSystem/observation-category",
    marker: "urn:baseline:marker", messwert: "urn:baseline:messwert"},
  LOINC: {
    gewicht: {code: "29463-7", display: "Body weight"},
    groesse: {code: "8302-2", display: "Body height"},
    blutdruck: {code: "85354-9", display: "Blood pressure panel with all children optional"},
    sys: {code: "8480-6", display: "Systolic blood pressure"},
    dia: {code: "8462-4", display: "Diastolic blood pressure"},
    puls: {code: "8867-4", display: "Heart rate"},
    ruhepuls: {code: "40443-4", display: "Heart rate --resting"},
    spo2: {code: "2708-6", display: "Oxygen saturation in Arterial blood"},
    atem: {code: "9279-1", display: "Respiratory rate"},
    kfa: {code: "41982-0", display: "Percentage of body fat Measured"},
    glukose: {code: "2339-0", display: "Glucose [Mass/volume] in Blood"},
    vo2: {code: "94122-9", display: "Oxygen consumption (VO2)/Body weight --peak during exercise"},
    sdnn: {code: "80404-7", display: "R-R interval.standard deviation (Heart rate variability)"}
  },
  /* App-Einheit -> [Anzeige, UCUM-Code]; Zählgrößen als UCUM-Annotation */
  UNIT: {
    "kg": ["kg", "kg"], "cm": ["cm", "cm"], "mmHg": ["mmHg", "mm[Hg]"], "/min": ["/min", "/min"], "%": ["%", "%"], "mg/dL": ["mg/dL", "mg/dL"],
    "mL/min/kg": ["mL/min/kg", "mL/min/kg"], "ms": ["ms", "ms"], "min": ["min", "min"], "s": ["s", "s"], "kcal": ["kcal", "kcal"], "Cel": ["°C", "Cel"],
    "g/cm2": ["g/cm²", "g/cm2"], "g": ["g", "g"], "steps": ["steps", "{steps}"], "reps": ["repetitions", "{repetitions}"], "score": ["points", "{score}"]
  },
  /* Einheiten des Blutwerte-Katalogs (src/data/bw-catalog.js) -> UCUM */
  UCUM_MARKER: {
    "%": "%", "g/dl": "g/dL", "/pl": "10*6/uL", "fl": "fL", "pg": "pg", "/nl": "10*3/uL", "nmol/l": "nmol/L", "ng/ml": "ng/mL", "pmol/l": "pmol/L", "IU/l": "[IU]/L",
    "µg/dl": "ug/dL", "mU/l": "m[IU]/L", "ng/dl": "ng/dL", "mg/dl": "mg/dL", "mmol/mol": "mmol/mol", "µU/ml": "u[IU]/mL", "mg/l": "mg/L", "ml/min": "mL/min",
    "U/l": "U/L", "pg/ml": "pg/mL", "µmol/l": "umol/L", "mmol/l": "mmol/L", "µg/l": "ug/L", "ng/l": "ng/L"
  }
};
