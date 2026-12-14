/* ===================================================================
   BL.ui.fold – einklappbare Karten auf Heute (Plan 1.9, B5 „Heute kürzer“; Entscheidung Nutzer 08.11.2026).
     BL.ui.fold(section, {key, head, body, title?, sum?})  ->  {set(open), isOpen(), update(text), button}   (idempotent je section)
       section  Karte (section.card oder section.blk) im Shadow-Root von Heute
       key      Kennung im Speicher (signals, ziele, doors, er-check, einnahme, pflege)
       head     Kopfelement; bekommt button.fold-t (liegt über dem ganzen Kopf, ≥ 44 px, aria-expanded/aria-controls); Titel und Kurzwert bleiben unverändert
                im Kopf stehen (Titeltext also nie im Knopf: applyOverview und Specs lesen ihn dort). Weitere Knöpfe im Kopf bleiben Geschwister.
       body     Inhalt; wird zugeklappt hidden
       title    Element mit dem Titeltext (Standard: erstes h1–h3, b oder .eyebrow im Kopf)
       sum      Kurzwert (Text oder Funktion); sonst Attribut data-fold-sum der Karte; ein vorhandenes .pk-sum bleibt der Kurzwert
     BL.ui.fold.state()          -> {key: true|false} aus localStorage „bl.ov.fold“ (fehlender Schlüssel = offen; kaputtes JSON = alles offen)
     BL.ui.fold.set(key, open)   schreibt den Speicher und sendet „ov:fold“ (kein config-Ereignis, kein Neuzeichnen)
     BL.ui.fold.scan(container)  bindet alle section[data-fold] darin, die noch keinen Knopf haben (Kopf .fold-h oder .pk-card-h, Inhalt :scope > .fold-b)
   Ein Tap schaltet nur body.hidden, aria-expanded und den Speicher. Der Fokus bleibt auf dem Knopf. Wird die Karte kurz nach einem Tap neu gezeichnet
   (Snapshot, Erweiterungspunkt), setzt der neue Knopf den Fokus zurück. Keine Animation.
   =================================================================== */
(function(){
  "use strict";
  var KEY = "bl.ov.fold", KEY_OK = /^[a-z0-9][a-z0-9-]*$/, lastTap = null;
  function read(){
    var v = null, out = {};
    try{ v = BL.LS.getJSON(KEY, null); }catch(e){}
    if(v && typeof v === "object" && !Array.isArray(v)) Object.keys(v).forEach(function(k){ if(typeof v[k] === "boolean") out[k] = v[k]; });
    return out;
  }
  function write(key, open){
    if(typeof key !== "string" || !KEY_OK.test(key)) return false;
    var s = read(); s[key] = !!open; BL.LS.setJSON(KEY, s);
    try{ BL.emit("ov:fold", {key: key, open: !!open}); }catch(e){}
    return true;
  }
  function uid(el, id){ if(!el.id) el.id = id; return el.id; }
  function restore(btn, key){
    if(!lastTap || lastTap.key !== key || Date.now() - lastTap.t > 4000) return;
    [0, 120, 400, 900].forEach(function(ms){ setTimeout(function(){ try{
      if(!btn.isConnected) return;
      var a = btn.getRootNode().activeElement;
      if(a && a !== document.body) return;
      btn.focus({preventScroll: true});
    }catch(x){} }, ms); });
  }
  function fold(section, o){
    o = o || {};
    if(!section) return null;
    if(section.__fold) return section.__fold;
    var key = o.key, head = o.head, body = o.body;
    if(typeof key !== "string" || !KEY_OK.test(key) || !head || !body) return null;
    var doc = section.ownerDocument || document, pre = "fold-" + key + "-";
    head.classList.add("fold-h"); body.classList.add("fold-b");
    uid(body, pre + "b");
    var title = o.title || head.querySelector("h1,h2,h3,b,.eyebrow") || head;
    uid(title, pre + "t");
    var sumEl = head.querySelector(".pk-sum,.fold-sum");
    if(!sumEl){ sumEl = doc.createElement("span"); sumEl.className = "fold-sum"; head.appendChild(sumEl); }
    uid(sumEl, pre + "s");
    function setSum(v){ if(v != null) sumEl.textContent = String(v); }
    var sv = typeof o.sum === "function" ? o.sum() : o.sum;
    if(sv == null) sv = section.getAttribute("data-fold-sum");
    setSum(sv);
    var btn = doc.createElement("button");
    btn.type = "button"; btn.className = "fold-t";
    btn.setAttribute("aria-controls", body.id);
    btn.setAttribute("aria-labelledby", title.id + " " + sumEl.id);
    btn.innerHTML = '<i class="chev" aria-hidden="true"></i>';
    head.appendChild(btn);
    function apply(open){
      body.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      section.classList.toggle("fold-zu", !open);
    }
    var h = {
      button: btn,
      isOpen: function(){ return !body.hidden; },
      set: function(open){ apply(!!open); write(key, !!open); },
      update: setSum
    };
    section.__fold = h;
    apply(read()[key] !== false);
    btn.addEventListener("click", function(){
      var n = !h.isOpen();
      lastTap = {key: key, t: Date.now()};
      h.set(n);
    });
    restore(btn, key);
    return h;
  }
  fold.state = read;
  fold.set = write;
  fold.scan = function(container){
    if(!container || !container.querySelectorAll) return;
    Array.prototype.forEach.call(container.querySelectorAll("section[data-fold]"), function(s){
      if(s.__fold) return;
      var head = s.querySelector(":scope > .fold-h, :scope > .pk-card-h"), body = s.querySelector(":scope > .fold-b");
      if(head && body) fold(s, {key: s.getAttribute("data-fold"), head: head, body: body});
    });
  };
  BL.ui.fold = fold;
})();
