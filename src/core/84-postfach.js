/* ===================================================================
   Postfach (Version 1.8.0): Aufträge des „Baseline Coach“ ansehen. Nur lesen.
   Datenquelle: Collection "auftraege" (ohne Modul-Präfix, wie werte/marker), Doc-ID JJJJ-MM-TT-kurzname.
   Felder: titel, text (Markdown), von, erstellt (ISO), status (offen | in_arbeit | erledigt | abgelehnt), antwort, erledigt_am (ISO, optional).
   Die Collection steht bewusst NICHT in KNOWN (artifact/core/12-store-artifact.js): Sie gehört dem Coach-Weg; Export und „Alles löschen“ lassen sie aus.

   - „Postfach“ in Mehr (Slot profil:card, Profilkarte; eine eigene Zeile hätte die Höhengrenzen von Mehr gesprengt): Knopf mit Zähler-Abzeichen (Anzahl offener
     Aufträge, bei 0 ohne Abzeichen) und die Zeile „Postfach: n offen · m in Arbeit“ bzw. „keine offenen Aufträge“. Erscheint immer; es zeichnet nur der Knopf bei geänderten Zählern neu.
   - Blatt (BL.ui.sheet im Root von Mehr): Offen, In Arbeit, Erledigt (abgelehnt mit eigenem Chip), neueste zuerst. Tippen klappt auf (aria-expanded).
   - Live: onSnapshot ab app:ready. Eine Signatur der normalisierten Dokumente entscheidet, ob überhaupt etwas passiert; das Blatt aktualisiert Einträge
     nach Kennung (keine Neuzeichnung der Liste, Fokus und Aufgeklapptes bleiben).
   - Sicherheit: Daten gelangen nie als HTML in die Seite. Markdown (Absätze, „-“-Listen, **fett**, `Code`) wird über createElement/textContent gebaut.
   - Suche: BL.search.addSource (Titel „Postfach“, Begriffe „Aufträge“, „Coach-Aufträge“, „Wünsche“). Texte: Namensraum postfach.* (parts/postfach.*.json).
   =================================================================== */
(function(){
  "use strict";
  var COLL = "auftraege", STATUS = ["offen", "in_arbeit", "erledigt", "abgelehnt"];
  var SEC_OF = {offen: "offen", in_arbeit: "arbeit", erledigt: "erledigt", abgelehnt: "erledigt"}, SECS = ["offen", "arbeit", "erledigt"];
  var MAXTXT = 20000;
  function t(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  function esc(s){ return BL.ui && BL.ui.esc ? BL.ui.esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function str(x, max){ return typeof x === "string" ? x.slice(0, max) : (typeof x === "number" && isFinite(x) ? String(x) : ""); }

  /* ---------- Normalisierung (rein) ---------- */
  function norm(id, d){
    d = d && typeof d === "object" ? d : {};
    var erstellt = str(d.erstellt, 40), ts = Date.parse(erstellt);
    return {id: String(id), titel: str(d.titel, 300), text: str(d.text, MAXTXT), von: str(d.von, 100), erstellt: erstellt, ts: isNaN(ts) ? null : ts,
      status: STATUS.indexOf(d.status) >= 0 ? d.status : "offen", antwort: str(d.antwort, MAXTXT), erledigt_am: str(d.erledigt_am, 40)};
  }
  function newer(a, b){   /* neueste zuerst; ohne gültige Zeit zuletzt, bei Gleichstand die größere Kennung zuerst */
    if(a.ts != null && b.ts != null && a.ts !== b.ts) return b.ts - a.ts;
    if((a.ts == null) !== (b.ts == null)) return a.ts == null ? 1 : -1;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  }
  function counts(docs){
    var c = {offen: 0, in_arbeit: 0, erledigt: 0, abgelehnt: 0};
    (docs || []).forEach(function(d){ c[d.status]++; });
    return c;
  }

  /* ---------- Markdown (klein, sicher): Absätze, Listen mit „-“, **fett**, `Code` ---------- */
  function node(tag, cls, text){ var e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e; }
  function inline(parent, s, plain){
    var parts = String(s).split(/(`[^`\n]+`|\*\*[^*\n]+?\*\*)/);
    parts.forEach(function(p, i){
      if(!p) return;
      if(i % 2 === 1){
        if(p.charAt(0) === "`") { parent.appendChild(node("code", "", p.slice(1, -1))); return; }
        if(!plain){ var b = node("strong"); inline(b, p.slice(2, -2), true); parent.appendChild(b); return; }
      }
      parent.appendChild(document.createTextNode(p));
    });
  }
  function md(text){
    var frag = document.createDocumentFragment(), lines = String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n"), para = null, list = null;
    function flush(){ para = null; list = null; }
    lines.forEach(function(raw){
      var ln = raw.replace(/\s+$/, ""), m = /^\s{0,3}-\s+(.*)$/.exec(ln);
      if(!ln.trim()){ flush(); return; }
      if(m){
        if(!list){ list = node("ul"); frag.appendChild(list); para = null; }
        var li = node("li"); inline(li, m[1]); list.appendChild(li); return;
      }
      if(list && /^\s{2,}\S/.test(ln)){ var last = list.lastChild; last.appendChild(document.createTextNode(" ")); inline(last, ln.trim()); return; }
      if(!para){ para = node("p"); frag.appendChild(para); list = null; } else para.appendChild(document.createTextNode("\n"));
      inline(para, ln.trim());
    });
    return frag;
  }

  /* ---------- Zustand und Abo ---------- */
  var S = {docs: [], sig: "", rowSig: "0/0", snapshots: 0, renders: 0, rowEmits: 0, unsub: null, started: false}, listeners = [];
  function stats(){ return {snapshots: S.snapshots, renders: S.renders, rowEmits: S.rowEmits}; }
  function onSnap(qs){
    var docs = [];
    ((qs && qs.docs) || []).forEach(function(d){ var x = d && (typeof d.data === "function" ? d.data() : d); if(x && typeof x === "object") docs.push(norm(d.id, x)); });
    docs.sort(newer);
    var sig = JSON.stringify(docs);
    S.snapshots++;
    if(sig === S.sig) return;
    S.sig = sig; S.docs = docs;
    var c = counts(docs), rs = c.offen + "/" + c.in_arbeit;
    listeners.slice().forEach(function(fn){ try{ fn(); }catch(e){ console.error("postfach:", e); } });
    if(rs !== S.rowSig){ S.rowSig = rs; S.rowEmits++; refreshRow(); }
  }
  /* Zähler geändert: vorhandenen Knopf nur umschreiben (Beschriftung, Abzeichen) und die Textzeile neu setzen; neu erzeugt wird er nur, wenn er fehlt.
     So behält er den Fokus (Nachprüfung 1.8.0, N-3). */
  function refreshRow(){
    var r = null; try{ r = BL.nav && BL.nav.root ? BL.nav.root("pr") : null; }catch(e){}
    var b = r && r.querySelector ? r.querySelector('[data-row="postfach"]') : null;
    if(!b){ try{ BL.emit("ext:profil:card", null); }catch(e){} return; }
    var n = counts(S.docs).offen, lbl = t("postfach.titel") + ", " + rowSub(), bd = b.querySelector(".pfx-badge");
    b.setAttribute("aria-label", lbl); b.setAttribute("title", lbl);
    if(n > 0){
      if(!bd){ bd = document.createElement("span"); bd.className = "pfx-badge"; bd.setAttribute("aria-hidden", "true"); b.appendChild(bd); }
      if(bd.textContent !== String(n)) bd.textContent = String(n);
    } else if(bd && bd.parentNode) bd.parentNode.removeChild(bd);
    try{ BL.emit("profil:zeile", null); }catch(e){}
  }
  function subscribe(){
    if(S.unsub){ try{ S.unsub(); }catch(e){} S.unsub = null; }
    BL.store("").then(function(db){
      if(!db) return;
      S.unsub = db.collection(COLL).onSnapshot(onSnap, function(e){ console.warn("Postfach: Abo", e && e.code); });
    }).catch(function(e){ console.warn("Postfach:", e); });
  }
  function start(){ if(S.started) return; S.started = true; subscribe(); }
  BL.on("app:ready", start);
  BL.on("profil:wechsel", function(){ if(S.started){ S.sig = ""; S.docs = []; subscribe(); } });

  /* ---------- Eintrag in der Profilkarte von Mehr (Slot profil:card) ----------
     Eine eigene Zeile würde Mehr über die Grenzen (mehr.spec 1.800 px, redesign.spec 1.850 px) heben: gemessen 1.808 bzw. 1.877 px. Darum sitzt „Postfach“ in der
     Profilkarte, einem bestehenden Element: Knopf mit Zähler-Abzeichen neben „Voreinstellung wechseln“ und die Zeile „Postfach: …“ unter dem Namen. */
  function rowSub(){
    var c = counts(S.docs), p = [];
    if(c.offen) p.push(t("postfach.row.offen", {n: c.offen}));
    if(c.in_arbeit) p.push(t("postfach.row.arbeit", {n: c.in_arbeit}));
    return p.length ? p.join(" · ") : t("postfach.row.leer");
  }
  BL.ui.ext.add("profil:card", {id: "postfach", order: 50,
    line: function(){ return t("postfach.card.zeile", {x: rowSub()}); },
    html: function(){
      var n = counts(S.docs).offen, lbl = t("postfach.titel") + ", " + rowSub();
      return '<button class="pfx-pill" type="button" data-row="postfach" data-ext-tap aria-label="' + esc(lbl) + '" title="' + esc(lbl) + '">' + BL.ui.icon("chats") +
        (n > 0 ? '<span class="pfx-badge" aria-hidden="true">' + n + "</span>" : "") + "</button>";
    },
    onTap: function(root){ open(root); }});

  /* ---------- Blatt ---------- */
  var cur = null, uid = 0;
  function fmtDate(iso, style){ var d = new Date(iso); return isNaN(d.getTime()) ? "" : BL.i18n.date(d, style); }
  function fill(li, d, isOpen, bodyId){
    var head = li.querySelector(".pfx-head"), body = li.querySelector(".pfx-detail");
    head.querySelector(".pfx-title").textContent = d.titel || t("postfach.ohne_titel");
    head.querySelector(".pfx-meta").textContent = [fmtDate(d.erstellt, "short2"), d.von].filter(Boolean).join(" · ");
    var chip = head.querySelector(".pfx-chip"); chip.className = "pfx-chip s-" + d.status; chip.textContent = t("postfach.status." + d.status);
    body.textContent = "";
    if(d.text){ var m = node("div", "pfx-md"); m.appendChild(md(d.text)); body.appendChild(m); }
    if(d.antwort){ body.appendChild(node("h4", "pfx-lbl", t("postfach.antwort"))); var a = node("div", "pfx-md"); a.appendChild(md(d.antwort)); body.appendChild(a); }
    var when = d.erledigt_am ? fmtDate(d.erledigt_am, "datetime") : "";
    if(when) body.appendChild(node("p", "pfx-when", t(d.status === "abgelehnt" ? "postfach.abgelehnt_am" : "postfach.erledigt_am", {datum: when})));
  }
  function buildItem(d, bodyId){
    var li = node("li", "pfx-item"); li.setAttribute("data-id", d.id);
    var head = node("button", "pfx-head"); head.type = "button"; head.setAttribute("aria-expanded", "false"); head.setAttribute("aria-controls", bodyId);
    var tt = node("span", "pfx-t"); tt.appendChild(node("b", "pfx-title")); tt.appendChild(node("small", "pfx-meta"));
    head.appendChild(tt); head.appendChild(node("span", "pfx-chip"));
    var chev = node("i", "chev"); chev.setAttribute("aria-hidden", "true"); head.appendChild(chev);
    var body = node("div", "pfx-detail"); body.id = bodyId; body.hidden = true;
    li.appendChild(head); li.appendChild(body);
    fill(li, d);
    return li;
  }
  function open(root, opts){
    root = root || (BL.nav && BL.nav.root && BL.nav.root("pr"));
    if(!root) return null;
    if(cur && !cur.handle.closed) return cur.handle;
    var wrap = node("div", "pfx"), leer = node("p", "pfx-leer", t("postfach.leer")), secs = node("div", "pfx-secs"), lists = {}, heads = {}, nones = {}, items = {};
    wrap.appendChild(leer); wrap.appendChild(secs);
    SECS.forEach(function(sec){
      var s = node("section", "pfx-sec"), h = node("h3", "pfx-h"), nm = node("span", "", t("postfach.sec." + sec)), n = node("span", "pfx-n");
      s.setAttribute("data-sec", sec); h.appendChild(nm); h.appendChild(n);
      var ul = node("ul", "pfx-list"), none = node("p", "pfx-none", t("postfach.sec.leer"));
      s.appendChild(h); s.appendChild(ul); s.appendChild(none); secs.appendChild(s);
      lists[sec] = ul; heads[sec] = n; nones[sec] = none;
    });
    var handle, openIds = {};
    function focusedId(){
      var a = root.activeElement, li = a && a.closest ? a.closest(".pfx-item") : null;
      return li ? li.getAttribute("data-id") : null;
    }
    function update(){
      var by = {offen: [], arbeit: [], erledigt: []}, seen = {}, changed = false, fid = focusedId();
      S.docs.forEach(function(d){ by[SEC_OF[d.status]].push(d); });
      SECS.forEach(function(sec){
        var ul = lists[sec], want = by[sec];
        want.forEach(function(d, i){
          seen[d.id] = 1;
          var rec = items[d.id], sig = JSON.stringify(d);
          if(!rec){ rec = items[d.id] = {li: buildItem(d, "pfx-d" + (++uid)), sig: sig}; changed = true; }
          else if(rec.sig !== sig){ fill(rec.li, d); rec.sig = sig; changed = true; }
          if(ul.children[i] !== rec.li){ ul.insertBefore(rec.li, ul.children[i] || null); changed = true; }
        });
      });
      Object.keys(items).forEach(function(id){ if(!seen[id]){ var li = items[id].li; if(li.parentNode) li.parentNode.removeChild(li); delete items[id]; delete openIds[id]; changed = true; } });
      SECS.forEach(function(sec){
        var n = by[sec].length, txt = n ? String(n) : "";
        if(heads[sec].textContent !== txt) heads[sec].textContent = txt;
        nones[sec].hidden = n > 0; lists[sec].hidden = n === 0;
      });
      var empty = S.docs.length === 0; leer.hidden = !empty; secs.hidden = empty;
      if(fid && handle){
        var a = root.activeElement;
        if(!a || a === document.body || !a.closest || !a.closest(".pfx")){
          var rec = items[fid], tgt = rec ? rec.li.querySelector(".pfx-head") : handle.el;
          try{ tgt.focus({preventScroll: true}); }catch(e){}
        }
      }
      return changed;
    }
    function render(){ if(update()) S.renders++; }
    wrap.addEventListener("click", function(ev){
      var b = ev.target.closest && ev.target.closest(".pfx-head"); if(!b) return;
      var li = b.closest(".pfx-item"), id = li.getAttribute("data-id"), on = b.getAttribute("aria-expanded") !== "true";
      b.setAttribute("aria-expanded", on ? "true" : "false"); li.querySelector(".pfx-detail").hidden = !on;
      if(on) openIds[id] = 1; else delete openIds[id];
    });
    function back(){
      var n = 0;
      (function tryFocus(){
        var a = root.activeElement, ok = a && a !== document.body && a.isConnected;
        if(ok) return;
        var r = root.querySelector('[data-row="postfach"]'); if(r) try{ r.focus({preventScroll: true}); }catch(e){}
        if(++n < 4) setTimeout(tryFocus, [0, 120, 280, 500][n]);
      })();
    }
    handle = BL.ui.sheet(root, {title: t("postfach.titel"), html: "", onClose: function(){
      var i = listeners.indexOf(render); if(i >= 0) listeners.splice(i, 1);
      cur = null; back();
    }});
    handle.body.appendChild(wrap);
    cur = {handle: handle};
    listeners.push(render);
    update(); S.renders++;
    return handle;
  }

  /* Aus der Suche: nach Mehr wechseln, dann das Blatt öffnen, sobald der Root bereit ist */
  function openViaNav(){
    try{ BL.nav.go("profil"); }catch(e){ return; }
    var n = 0;
    (function wait(){
      var r = BL.nav.root && BL.nav.root("pr");
      if(r && r.getElementById && r.getElementById("grpApp")) { setTimeout(function(){ open(r); }, 60); return; }
      if(++n < 40) setTimeout(wait, 50);
    })();
  }
  function searchEntries(){
    var terms = []; try{ terms = String(BL.i18n && BL.i18n.tn ? BL.i18n.tn("postfach.syn", "") : "").split(/\s*,\s*/).filter(Boolean); }catch(e){}
    var sub = ""; try{ sub = String(BL.nav.titleOf("profil")); }catch(e){}
    return [{id: "x:postfach", group: "bereiche", title: t("postfach.titel"), sub: sub, icon: "chats", terms: terms, run: openViaNav}];
  }
  if(BL.search && BL.search.addSource) BL.search.addSource(searchEntries);

  BL.postfach = {open: open, md: md, norm: norm, counts: counts, stats: stats, list: function(){ return S.docs.slice(); }, rowSub: rowSub};
})();
