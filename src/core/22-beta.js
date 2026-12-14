/* ===================================================================
   2c. BETA-MARKE (docs/PLAN-BETA-MARKE.md, 2.6.2): wenig bearbeitete Bereiche tragen ein kleines Symbol (Kreis mit β) und den Namen „Beta“.
   Zentrale Liste LISTE: Schlüssel sind Sprungziele (BL.nav). Keine Einstellung, kein Feld in der Config, kein Schreiben in die Datenbank.
   Reine Funktionen: liste, ist, bereich, html, knopfHtml. Dünne Anbindung: oeffne (Hinweis-Blatt), binde (Knopf-Form), kopf (App-Bar).
   Das Symbol ist leer; der Buchstabe kommt aus dem Stil (.bl2-beta::before in components.css und shell.css), damit kein textContent sich ändert.
   Nur diese Datei schreibt die Klasse bl2-beta in Markup (Test test/unit/beta.spec.mjs).
   =================================================================== */
(function(){
  "use strict";
  /* Hier eintragen oder streichen: Sprungziel, optional mit Reiter (koerpermasse:dexa). Ohne Reiter gilt es für alle Reiter. */
  var LISTE = Object.freeze(["pflege", "eeg", "koerpermasse:dexa"]);

  function t(k){ try{ return BL.t ? BL.t(k) : k; }catch(e){ return k; } }
  function tn(k, d){ try{ var v = BL.t ? BL.t(k) : k; return v === k ? d : v; }catch(e){ return d; } }
  function esc(s){ return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function teile(z){
    var s = String(z == null ? "" : z).replace(/^#/, "").replace(/\//g, ":"), i = s.indexOf(":");
    if(i < 0) return [s, ""];
    var rest = s.slice(i + 1), j = rest.indexOf(":");
    return [s.slice(0, i), j < 0 ? rest : rest.slice(0, j)];
  }
  /** Trägt dieses Sprungziel die Marke? pflege, pflege:<reiter>, eeg, eeg:<…>, koerpermasse:dexa: ja. koerpermasse, koerpermasse:masse, alles andere: nein. */
  function ist(ziel){
    var z = teile(ziel); if(!z[0]) return false;
    for(var i = 0; i < LISTE.length; i++){
      var e = teile(LISTE[i]);
      if(e[0] === z[0] && (!e[1] || e[1] === z[1])) return true;
    }
    return false;
  }
  /** Trägt der Bereich (skin, health, …) die Marke? Ja, wenn er Module hat und alle in der Liste stehen. */
  function bereich(b){
    var mods = [];
    try{ (BL.config.moduleDefaults || []).forEach(function(d){ if(BL.bereiche.vonModul(d[0]) === b) mods.push(d[0]); }); }catch(e){ return false; }
    return mods.length > 0 && mods.every(function(k){ return ist(k); });
  }
  function name(){ return tn("beta.name", "Beta"); }
  /** Feste Form: nicht bedienbar, für Zeilen, Türen, Knöpfe, Schalter */
  function html(){ return '<span class="bl2-beta" role="img" aria-label="' + esc(name()) + '"></span>'; }
  /** Knopf-Form: öffnet das Hinweis-Blatt. o.id setzt die Kennung. */
  function knopfHtml(o){
    o = o || {};
    return '<button type="button" class="bl2-beta is-btn"' + (o.id ? ' id="' + esc(o.id) + '"' : "") + ' data-beta aria-label="' + esc(tn("beta.frage", "Beta. Was heißt das?")) + '"></button>';
  }
  /** Zeile für den Kopf eines Panels: Knopf-Form plus kurzer Satz. Danach binde(container, root). */
  function zeileHtml(){ return '<div class="bl2-beta-row">' + knopfHtml() + '<span>' + esc(tn("beta.zeile", "Beta: noch in Arbeit")) + '</span></div>'; }
  /** Legende (ein Satz) */
  function legende(){ return tn("beta.legende", "β Beta: noch in Arbeit. Funktionen können fehlen oder sich ändern. Deine Daten bleiben erhalten."); }
  /** Hinweis-Blatt (M5). Schreibt nichts. Der Fokus geht beim Schließen zurück auf opener. */
  function oeffne(root, opener){
    if(!root || !BL.ui || !BL.ui.sheet) return null;
    var ok = tn("beta.ok", "Verstanden");
    return BL.ui.sheet(root, {
      title: tn("beta.titel", "Beta"), cls: "beta-sheet", focus: "title",
      html: '<p class="beta-text">' + esc(tn("beta.text", "Dieser Bereich ist noch in Arbeit. Funktionen können fehlen oder sich ändern. Deine Daten bleiben erhalten.")) + '</p><button type="button" class="btn primary wide" data-sheet-close>' + esc(ok) + '</button>',
      onClose: function(){ try{ if(opener && opener.isConnected !== false && opener.focus) opener.focus(); }catch(e){} }
    });
  }
  /** Bindet Knopf-Formen (el selbst oder alle [data-beta] darin) an das Blatt. root: Shadow-Root des Moduls (Standard: Wurzel des Elements). */
  function binde(el, root){
    if(!el) return;
    var list = el.matches && el.matches("[data-beta]") ? [el] : Array.prototype.slice.call(el.querySelectorAll ? el.querySelectorAll("[data-beta]") : []);
    list.forEach(function(b){
      if(b.__betaBound) return; b.__betaBound = true;
      b.addEventListener("click", function(e){ e.stopPropagation(); e.preventDefault(); oeffne(root || b.getRootNode(), b); });
    });
  }
  /** App-Bar: Marke (Knopf-Form, #brand-beta) direkt nach #brand, wenn das Sprungziel in der Liste steht. Vor fitTitle aufrufen. */
  function kopf(token){
    var D = document, h = D.getElementById("brand"); if(!h) return;
    var el = D.getElementById("brand-beta"), an = !!token && ist(token);
    if(!an){ if(el && el.parentNode) el.parentNode.removeChild(el); return; }
    if(!el){
      h.insertAdjacentHTML("afterend", knopfHtml({id: "brand-beta"}));
      el = D.getElementById("brand-beta");
      el.addEventListener("click", function(e){
        e.preventDefault();
        var p = null; try{ p = BL.nav.currentPane(); }catch(x){}
        var r = null; try{ r = p && BL.nav.root(p); }catch(x){}
        oeffne(r || D.body, el);
      });
    }
    el.setAttribute("aria-label", tn("beta.frage", "Beta. Was heißt das?"));
  }

  /** Anzahl der Textzeilen von #brand (Höhe durch Zeilenhöhe) */
  function zeilen(h){
    var lh = parseFloat(getComputedStyle(h).lineHeight) || 0;
    return lh ? Math.round(h.getBoundingClientRect().height / lh) : 1;
  }
  /** BM-1: Die Marke darf die Zeilenzahl des Titels nicht ändern. Läuft nach fitTitle (fit = fitTitle, von 60-nav übergeben).
      Ohne Marke im Layout: nichts tun. Sonst: Zeilenzahl ohne Marke messen (Marke kurz aus dem Layout, fit läuft neu), mit Marke wieder herstellen und die Schrift in 0,5-px-Schritten
      verkleinern, bis die Zeilenzahl gleich ist, höchstens bis zur Untergrenze von fitTitle (max(13, 0,62 x Grundgröße)). */
  function titel(fit){
    var D = document, h = D.getElementById("brand"), b = D.getElementById("brand-beta");
    if(!h || !b || !b.getClientRects().length || typeof fit !== "function") return;
    var disp = b.style.display, ref;
    try{
      b.style.display = "none"; fit(); ref = zeilen(h);
    } finally { b.style.display = disp; }
    fit();
    if(zeilen(h) <= ref) return;
    var keep = h.style.fontSize; h.style.fontSize = "";
    var base = parseFloat(getComputedStyle(h).fontSize) || 21.6; h.style.fontSize = keep;
    var px = parseFloat(keep) || base, min = Math.max(13, base * 0.62);
    while(zeilen(h) > ref && px > min){ px -= 0.5; h.style.fontSize = px + "px"; }
  }

  BL.beta = {titel: titel, LISTE: LISTE, liste: function(){ return LISTE.slice(); }, ist: ist, bereich: bereich, html: html, knopfHtml: knopfHtml, zeileHtml: zeileHtml, legende: legende, oeffne: oeffne, binde: binde, kopf: kopf};
})();
