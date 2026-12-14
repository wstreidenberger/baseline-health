/* 2.35.0 (B9, Wunsch Nutzer 22.11.: „Baue überall Verlinkungen ein anstelle zu zitieren, wo sie sind“).
   Hinweistexte nennen Orte („Einstellungen, KI“, „Öffne ‚Datenabruf‘“, „unter „Ziele““). Diese Stellen werden automatisch zu Links mit data-goto;
   der Text bleibt wörtlich gleich, er wird nur tippbar. Läuft je Ansicht (Shadow-Root) über einen MutationObserver, der nur Textknoten anfasst,
   die einen bekannten Ort nennen. Nicht verlinkt: Text in Links, Knöpfen, Eingabefeldern, Labels, Überschriften der Ansicht, und Orte außerhalb der App
   („Android-Einstellungen“, „Einstellungen, Apps“ im Browser). Andere Sprachen: Die Ortsnamen sind deutsch; dort bleibt der Text wie bisher. */
(function(){
  var SUB = {"ki": "kicloud", "ki & cloud": "kicloud", "bereiche": "bereiche", "sicherheit": "sicherheit", "tiefschlaf": "schlaf", "schlaf": "schlaf", "über": "ueber",
    "profil": "profil", "anzeige": "darstellung", "darstellung": "darstellung", "daten": "daten", "erinnerungen": "erinnerungen", "gesundheitsdaten": "gesund", "health": "gesund",
    "sprache": "sprache", "premium": "premium"};
  var PLACE = {"datenabruf": "abruf", "cloud": "cloud", "profil & mehr": "profil", "training": "training", "ernährung": "ernaehrung", "supplements": "supplements",
    "coach": "coach", "ziele": "ziele", "blutwerte": "blutwerte", "körper": "koerper", "pflege": "pflege", "sicherung & import": "import", "einstellungen": "einstellungen", "heute": "uebersicht"};
  /* 1: Einstellungen + Unterseite; 2: Ort in Anführungszeichen. „Einstellungen und Pläne“ (Import-Liste) ist ein Datenbereich, kein Ort (P6, 24.11.) */
  var RX = /(^|[^-\wäöüÄÖÜß])(Einstellungen(?:(?:, | → | -> | unter )[„‚]?(KI & Cloud|KI|Bereiche|Sicherheit|Tiefschlaf|Schlaf|Über|Profil|Anzeige|Darstellung|Daten|Erinnerungen|Gesundheitsdaten|Health|Sprache|Premium)(?![\wäöüß])[“‘]?)?)(?!(?:, | unter )Apps)(?! und )|([„‚])(Datenabruf|Cloud|Profil & Mehr|Training|Ernährung|Supplements|Coach|Ziele|Blutwerte|Körper|Pflege|Sicherung & Import|Einstellungen|Heute)([“‘])/g;
  var QUICK = /Einstellungen|Datenabruf|[„‚](Cloud|Profil|Training|Ernährung|Supplements|Coach|Ziele|Blutwerte|Körper|Pflege|Sicherung|Heute)/;
  var SKIP = "a,button,input,textarea,select,option,label,summary,[contenteditable],[data-no-link],[role=button],[role=tab],[data-goto],h1,.ch,svg,code,pre,.ctitle,.sr-only,.chip";

  function tokenOk(t){ try{ return !BL.nav || !BL.nav.moduleOf || BL.nav.moduleOf(t.split(":")[0]) != null || t.split(":")[0] === "cloud"; }catch(e){ return true; } }
  /** Text -> Teile [{text}|{text, goto}] (ohne DOM, für Tests) */
  function parts(text){
    var out = [], last = 0, m;
    text = String(text == null ? "" : text);
    if(!QUICK.test(text)) return [{text: text}];
    RX.lastIndex = 0;
    while((m = RX.exec(text))){
      var start, len, tok;
      if(m[2]){
        start = m.index + m[1].length; len = m[2].length;
        tok = "einstellungen" + (m[3] ? ":" + (SUB[m[3].toLowerCase()] || "") : "");
        if(/:$/.test(tok)) tok = "einstellungen";
      } else {
        start = m.index; len = m[0].length; tok = PLACE[m[5].toLowerCase()];
      }
      if(!tok || !tokenOk(tok)) continue;
      if(start > last) out.push({text: text.slice(last, start)});
      out.push({text: text.slice(start, start + len), goto: tok});
      last = start + len;
    }
    if(last < text.length) out.push({text: text.slice(last)});
    return out.length ? out : [{text: text}];
  }
  /* nur in der deutschen Oberfläche: andere Sprachen zitieren Ortsnamen teils deutsch, dort bliebe ein halber Satz deutsch verlinkt */
  function deutsch(D){ try{ var l = (D.documentElement && D.documentElement.getAttribute("lang")) || "de"; return /^de/i.test(l); }catch(e){ return true; } }
  function linkNode(n){
    var p = n.parentNode;
    if(!deutsch(n.ownerDocument)) return;
    if(!p || !n.nodeValue || !QUICK.test(n.nodeValue)) return;
    if(p.closest && p.closest(SKIP)) return;
    var ps = parts(n.nodeValue);
    if(ps.length < 2 && !ps[0].goto) return;
    var D = n.ownerDocument, f = D.createDocumentFragment();
    ps.forEach(function(x){
      if(!x.goto){ f.appendChild(D.createTextNode(x.text)); return; }
      var a = D.createElement("a"); a.href = "#" + x.goto.replace(":", "/"); a.setAttribute("data-goto", x.goto); a.className = "ortlink"; a.textContent = x.text;
      f.appendChild(a);
    });
    p.replaceChild(f, n);
  }
  function scan(el){
    if(!el) return;
    if(el.nodeType === 3){ linkNode(el); return; }
    if(el.nodeType !== 1 && el.nodeType !== 11) return;
    if(el.nodeType === 1 && el.closest && el.closest(SKIP)) return;
    var D = el.ownerDocument || el, w = D.createTreeWalker(el, 4, null), list = [], t;
    while((t = w.nextNode())) if(QUICK.test(t.nodeValue)) list.push(t);
    list.forEach(linkNode);
  }
  function watch(root){
    if(!root || root.__ortlinks || typeof MutationObserver === "undefined") return;
    root.__ortlinks = true;
    scan(root);
    var queued = [], timer = 0;
    new MutationObserver(function(muts){
      muts.forEach(function(m){
        if(m.type === "characterData") queued.push(m.target);
        else for(var i = 0; i < m.addedNodes.length; i++) queued.push(m.addedNodes[i]);
      });
      if(!timer) timer = setTimeout(function(){ timer = 0; var q = queued; queued = []; q.forEach(function(n){ if(n.isConnected) scan(n); }); }, 0);
    }).observe(root, {childList: true, subtree: true, characterData: true});
  }
  BL.ortLinks = {parts: parts, watch: watch, scan: scan};
})();
