/* ===================================================================
   Artifact-Ziel: Texte und Grenzen der Einwilligung für den Anbieter "sample" (Claude über das Konto des Betrachters), PLAN-ARTIFACT 3.5.
   Eigenes <script> nach guardrails-config.js; ergänzt BL.data.guardrails, ohne den Kern (Regeln, Notfall, Nummern) zu berühren.
   =================================================================== */
(function(){
  var g = BL.data.guardrails = BL.data.guardrails || {}, e = g.einwilligung = g.einwilligung || {};
  g.endpoints = Object.assign({}, g.endpoints, {sample: "claude.ai"});
  e.anbieter = Object.assign({}, e.anbieter, {sample: "Anthropic PBC, USA – über dein Claude-Konto (claude.ai)"});
  e.keinVersandJe = Object.assign({}, e.keinVersandJe, {sample: "Die Seite sendet sonst nichts. Es gibt keinen Server des Entwicklers, keine Analyse und keine Werbung. Daten gehen nur an Anthropic, nur wenn du eine Nachricht sendest oder eine KI-Funktion (Auswertung, Import) startest – über dein eigenes Claude-Konto. Die Nutzung zählt auf dein Abo, und claude.ai fragt beim ersten Mal zusätzlich nach deiner Freigabe."});
  e.koerperLabel = "Körperwerte (Schlaf, Puls, Gewicht, Blutdruck) dürfen vom Coach gelesen werden.";
  e.daten = (e.daten || []).slice(0, 3).concat(["Körperwerte (Schlaf, Puls, Gewicht, Blutdruck) nur, wenn du den Schalter unten einschaltest"]);
  e.loeschung = "Chats und Anhänge liegen in der Datenbank dieses Artifacts und lassen sich im Coach oder unter Einstellungen löschen. Bei Anthropic gelten die Aufbewahrungs- und Löschfristen für dein Claude-Konto. Du kannst die Einwilligung jederzeit unter Einstellungen -> KI widerrufen.";
  g.limits = Object.assign({}, g.limits, {imageMaxEdge: 1100, imageQuality: 0.78});   /* Dokumente der Artifact-Datenbank sind auf 256 KiB begrenzt: Anhänge (coach_files) müssen klein bleiben */
})();
