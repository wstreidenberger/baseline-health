/* ===================================================================
   Artifact-Ziel: Texte der Einrichtung (Modul ob), die das Claude-Konto nennen dürfen (build/check.mjs erlaubt das nur unter src/artifact/**).
   Eigenes <script> nach der Sprachregistrierung; register() ergänzt die Schlüssel, ohne die Basis-Texte zu ändern.
   =================================================================== */
(function(){
  if(!BL.i18n || !BL.i18n.register) return;
  BL.i18n.register("de", {
    "onb.priv.art": "Diese Seite läuft in deinem Claude-Konto; Daten liegen in der Datenbank dieses Artifacts.",
    "onb.priv.art.titel": "Deine Daten bleiben bei dir.",
    "onb.hc.z1.art": "Verbinde Google Health, dann liest Baseline Schlaf, Puls und Gewicht automatisch.",
    "onb.hc.z2.art": "Die Freigabe erteilst du im Claude-Konto. Du kannst sie dort jederzeit entziehen.",
    "onb.ber.beschr.coach.art": "Claude in deinem Konto, der deine eingeschalteten Bereiche kennt"
  });
  BL.i18n.register("en", {
    "onb.priv.art": "This page runs in your Claude account; data is stored in this artifact's database.",
    "onb.priv.art.titel": "Your data stays with you.",
    "onb.hc.z1.art": "Connect Google Health and Baseline reads sleep, pulse and weight automatically.",
    "onb.hc.z2.art": "You grant access in your Claude account and can withdraw it there at any time.",
    "onb.ber.beschr.coach.art": "Claude in your account, which knows the areas you turned on"
  });
})();
