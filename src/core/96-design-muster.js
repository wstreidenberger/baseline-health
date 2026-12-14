/* ===================================================================
   Design-Muster (Modul dm, Token „design-muster“) – Anmeldung des Bereichs (Design 2.0, Stufe D1).
   Zeigt alle zwölf Bauteile von Design 2.0 mit Beispieldaten in beiden Themen. Kein Eintrag in „Mehr“, kein Dock-Platz: erreichbar nur über die Suche
   (Bereiche, Titel „Design-Muster“) und über Einstellungen -> Über Baseline -> „Design-Muster“. Die Seite liest und schreibt keine Nutzerdaten.
   =================================================================== */
(function(){
  "use strict";
  function reg(translated){
    try{ BL.nav.register({pane: "dm", token: "design-muster", tab: "profil", title: translated ? BL.t("dm.nav") : "Design-Muster"}); }catch(e){ console.error("Bereich design-muster:", e); }
  }
  reg(false);
  if(BL.i18n && BL.i18n.whenReady) BL.i18n.whenReady(function(){ reg(true); });
})();
