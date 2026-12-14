/* ===================================================================
   BL.ui.chipCard – Karte mit Chips auf Heute (Plan 1.8, P3; herausgelöst aus der Karte „Supps & Meds heute“ in core/77-ext-log.js, A5).
   Wird von „Supps & Meds heute“ (77-ext-log.js) und „Haut & Pflege heute“ (83-care-ext.js) benutzt. Markup und Klassen bleiben wie in A5:
   section.card.pk-card > header.pk-card-h (h2.eyebrow, span.pk-sum), div.pk-chips[role=group] > button.pk-chip.<state>[data-…], p.pk-note.

     BL.ui.chipCard({id, title, sum?, groupLabel, chips:[{key, label, aria, state}], note?, dataAttr?, onTap(key, host, back)})  ->  {html, bind(el)}
       id          Kennung des Eintrags in BL.ui.ext (data-ext="<id>"), damit der Fokus nach dem Neuzeichnen den neuen Chip findet
       state       "voll" | "teil" | "offen" | "auto" | "skip" (Klasse am Chip)
       dataAttr    Attribut mit dem Schlüssel des Chips, "data-zeit" (Standard) oder "data-key"
       onTap       Tipp auf einen Chip; host = Wurzel des Chips (ShadowRoot der Heute-Ansicht), back() gibt den Fokus an den Chip desselben
                   Schlüssels zurück (der Aufrufer ruft back() beim Schließen des Blatts)
     html ist ein String; bind(el) braucht nur id, dataAttr und onTap (die Chips selbst nicht), kann also mit einer Teilbeschreibung gerufen werden.
   Einklappen: html() legt die Chips in div.fold-b und setzt data-fold="<id>"; bind(el) ruft BL.ui.fold.scan (core/66-fold.js). Kurzwert = span.pk-sum.
   Fokus-Rückgabe: Heute zeichnet nach dem Schreiben neu (und noch bis ca. 2,4 s nach dem Start). back() fasst deshalb bei 0, 120, 400 und 900 ms nach,
   solange der Fokus verloren ist (body/null) oder auf einem abgelösten Element liegt.
   =================================================================== */
(function(){
  "use strict";
  var esc = BL.ui.esc;
  var ATTR_OK = /^data-[a-z][a-z-]*$/;
  function attrOf(o){ return o && ATTR_OK.test(o.dataAttr || "") ? o.dataAttr : "data-zeit"; }
  function chipHtml(c, attr){
    return '<button class="pk-chip ' + esc(c.state || "offen") + '" type="button" ' + attr + '="' + esc(c.key) + '" aria-label="' + esc(c.aria || c.label) + '">' + esc(c.label) + "</button>";
  }
  function html(o){
    var attr = attrOf(o);
    return '<section class="card pk-card"' + (o.id ? ' data-fold="' + esc(o.id) + '"' : "") + '><header class="pk-card-h"><h2 class="eyebrow">' + esc(o.title) + "</h2>" + (o.sum != null && o.sum !== "" ? '<span class="pk-sum">' + esc(o.sum) + "</span>" : "") + "</header>" +
      '<div class="fold-b"><div class="pk-chips" role="group" aria-label="' + esc(o.groupLabel || o.title) + '">' + (o.chips || []).map(function(c){ return chipHtml(c, attr); }).join("") + "</div>" +
      (o.note ? '<p class="small pk-note">' + esc(o.note) + "</p>" : "") + "</div></section>";
  }
  function isChip(a, attr, key){ return !!(a && a.isConnected && a.classList && a.classList.contains("pk-chip") && a.getAttribute(attr) === key); }
  function backFocus(host, id, attr, key){
    [0, 120, 400, 900].forEach(function(ms){ setTimeout(function(){ try{
      var a = host.activeElement;
      if(a && a !== document.body && a.isConnected && !isChip(a, attr, key)){ if(ms > 0) return; }
      if(isChip(a, attr, key)) return;
      var all = host.querySelectorAll('[data-ext="' + id + '"] .pk-chip'), c = null;
      for(var i = 0; i < all.length; i++) if(all[i].getAttribute(attr) === key) c = all[i];
      if(c && c.focus) c.focus({preventScroll: true});
    }catch(x){} }, ms); });
  }
  function bind(o){
    var attr = attrOf(o);
    return function(el){
      /* Einklappen (Plan 1.9, B5): Kopf wird Umschalter, Chips und Hinweis liegen in div.fold-b; Zustand aus localStorage „bl.ov.fold“ */
      try{ if(BL.ui.fold && BL.ui.fold.scan) BL.ui.fold.scan(el); }catch(x){ console.warn("chipCard: fold", x); }
      el.addEventListener("click", function(e){
        var b = e.target.closest && e.target.closest(".pk-chip"); if(!b) return;
        var key = b.getAttribute(attr), host = b.getRootNode();
        if(typeof o.onTap === "function") o.onTap(key, host, function(){ backFocus(host, o.id, attr, key); });
      });
    };
  }
  BL.ui.chipCard = function(o){ o = o || {}; return {html: html(o), bind: bind(o)}; };
})();
