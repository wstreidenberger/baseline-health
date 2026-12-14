/* ===================================================================
   BL.ernaehrung – Rechenhilfen für den Bereich Ernährung (Design 2.0, Stufe D3 Paket E, docs/PLAN-2.0-DESIGN-D3.md). Die Satz-Regeln sind rein (kein DOM, kein Zustand), getestet in test/unit/ernaehrung2.spec.mjs.
   Texte stehen nur als Schlüssel (ernaehrung2.*, src/i18n/parts/ernaehrung2.<sprache>.json); das Modul (src/modules/er) setzt die Zahlen ein.
   Sätze kommen nur aus vorhandenen Daten (Ziele, erfasste Werte, Standardtag). Keine Ernährungsberatung, keine neuen Schwellen: „im Ziel“ heißt, was die bestehenden Zielbereiche der App schon sagen
   (Kalorien: über Ziel ab 105 % wie im Kalorien-Diagramm des Verlaufs; Protein und Ballaststoffe: unter Ziel = unter dem Zielwert des Referenztags).
   BL.ernaehrung.UEBER                    1,05 (bestehende Grenze „über Ziel“ der Kalorien)
   BL.ernaehrung.anteil(v, z)             Anteil 0 bis 1 (v gegen Ziel z); 0 ohne Zahl oder ohne Ziel
   BL.ernaehrung.zustand(art, v, z)       Zustand eines Zielbalkens: "abweichend" | "rahmen" | "keine"; art kcal | protein | fiber
   BL.ernaehrung.mittel(liste)            Mittelwert der Zahlen (null ohne Zahl)
   BL.ernaehrung.ringe(inp)               Anteile der drei Zielringe {kcal, protein, fiber} je {wert, vorschau}; inp {erfasst, kcal, protein, fiber, zKcal, zProtein, zFiber, ref: {kcal, protein, fiber}}
                                          Leerer Tag: wert 0, vorschau = Standardtag gegen Ziel (gepunktet). Erfasster Tag: wert = Stand, keine Vorschau.
   BL.ernaehrung.heuteSatz(inp)           Antwort-Satz der Seite Heute -> {art, key, p, unter: {key, p} | null}
                                          inp {geladen, hatRef, refKcal, erfasst, ausgewertet, kcal, zKcal, protein, zProtein, fiber, zFiber}
                                          Reihenfolge: lade | keinstandard | nichtausgewertet | leer | ueber | protein | fiber | ziel | erfasst
   BL.ernaehrung.verlaufSatz(inp)         Satz der Seite Verlauf -> {art, key, p, unter}; inp {erfasst, gesamt, kcal, protein}: erfasste Tage und Ø der letzten 7 Tage (S-2, fest, nicht der gewählte Zeitraum); gesamt = alle Tage im Log
   BL.ernaehrung.planSatz(inp)            Satz der Seite Plan -> {art, key, p}; inp {istStandard, name, kcal} (S-4)
   BL.ernaehrung.lebensmittelSatz(inp)    Satz der Seite Lebensmittel -> {art, key, p}; inp {geladen, n} (S-4)
   BL.ernaehrung.heuteZustand(art, v, z)  wie zustand, aber mit gerundeten Zahlen (Satz und Legende zeigen dieselbe Zahl, S-5)
   BL.ernaehrung.woche(heute, hatLog, ausgewertet, n)   n Tage (7) bis heute: [{datum, tag (0 = Sonntag), zustand: erfasst | offen | heute | aus, erfasst}]
   BL.ernaehrung.addTage(iso, n)          Datumstext JJJJ-MM-TT plus n Tage
   BL.ernaehrung.erfasseStandard(opt)     einzige Funktion mit Datenbankzugriff: erfasst heute wie der Standardtag, nur anlegen (siehe unten, Auflage S-1)
   =================================================================== */
(function(){
  "use strict";
  var UEBER = 1.05;
  function isN(x){ return typeof x === "number" && isFinite(x); }
  function mittel(l){ var a = (l || []).filter(isN); if(!a.length) return null; var s = 0; a.forEach(function(x){ s += x; }); return s / a.length; }
  function anteil(v, z){ return isN(v) && isN(z) && z > 0 ? Math.max(0, Math.min(1, v / z)) : 0; }
  function zustand(art, v, z){
    if(!isN(v) || !isN(z) || !(z > 0)) return "keine";
    if(art === "kcal") return v > z * UEBER ? "abweichend" : "rahmen";
    return v < z ? "abweichend" : "rahmen";
  }
  /* Auflage S-5: Satz und Legende rechnen mit derselben gerundeten Zahl. Die Legende zeigt Stand und Ziel auf ganze Zahlen gerundet; der Zustand im Satz
     vergleicht deshalb die gerundeten Zahlen. Ein gerundeter Stand gleich dem gerundeten Ziel gilt als erreicht (kein „Noch 1 g offen“ neben „150 von 150 g“). */
  function rund(x){ return isN(x) ? Math.round(x) : x; }
  function heuteZustand(art, v, z){ return zustand(art, rund(v), rund(z)); }
  function ringe(inp){
    inp = inp || {}; var ref = inp.ref || {}, er = !!inp.erfasst;
    function eins(v, z, rv){ return {wert: er ? anteil(v, z) : 0, vorschau: er ? 0 : anteil(rv, z)}; }
    return {kcal: eins(inp.kcal, inp.zKcal, ref.kcal), protein: eins(inp.protein, inp.zProtein, ref.protein), fiber: eins(inp.fiber, inp.zFiber, ref.fiber)};
  }
  function heuteSatz(inp){
    inp = inp || {};
    if(!inp.geladen) return {art: "lade", key: "ernaehrung2.he.lade", p: {}, unter: null};
    if(!inp.hatRef && !inp.erfasst) return {art: "keinstandard", key: "ernaehrung2.he.keinstandard", p: {}, unter: {key: "ernaehrung2.he.unter.keinstandard", p: {}}};
    if(inp.erfasst && inp.ausgewertet === false) return {art: "nichtausgewertet", key: "ernaehrung2.he.nichtausgewertet", p: {}, unter: null};
    if(!inp.erfasst){
      return {art: "leer", key: "ernaehrung2.he.leer", p: {}, unter: isN(inp.refKcal) && inp.refKcal > 0 ? {key: "ernaehrung2.he.unter.vorschau", p: {kcal: Math.round(inp.refKcal)}} : {key: "ernaehrung2.he.unter.refleer", p: {}}};
    }
    var unter = isN(inp.kcal) && isN(inp.zKcal) ? {key: "ernaehrung2.he.unter.stand", p: {kcal: Math.round(inp.kcal), z: Math.round(inp.zKcal)}} : null;
    if(heuteZustand("kcal", inp.kcal, inp.zKcal) === "abweichend") return {art: "ueber", key: "ernaehrung2.he.ueber", p: {}, unter: unter};
    if(heuteZustand("protein", inp.protein, inp.zProtein) === "abweichend") return {art: "protein", key: "ernaehrung2.he.protein", p: {n: rund(inp.zProtein) - rund(inp.protein)}, unter: unter};
    if(heuteZustand("fiber", inp.fiber, inp.zFiber) === "abweichend") return {art: "fiber", key: "ernaehrung2.he.fiber", p: {n: rund(inp.zFiber) - rund(inp.fiber)}, unter: unter};
    /* 2.38: Unter 70 % des Kalorienziels ist der Tag noch nicht „im Ziel“ (vorher stand „Im Ziel.“ bei 370 von 2.300 kcal) */
    if(isN(inp.kcal) && isN(inp.zKcal) && inp.zKcal > 0 && rund(inp.kcal) < rund(inp.zKcal) * 0.7) return {art: "laeuft", key: "ernaehrung2.he.laeuft", p: {n: rund(inp.zKcal) - rund(inp.kcal)}, unter: unter};
    if(isN(inp.kcal) && isN(inp.zKcal)) return {art: "ziel", key: "ernaehrung2.he.ziel", p: {}, unter: unter};
    return {art: "erfasst", key: "ernaehrung2.he.erfasst", p: {}, unter: null};
  }
  /* Auflage S-2: Satz und Ø-Unterzeile gelten fest für die letzten 7 Tage (wie die Wochenleiste), nicht für den gewählten Zeitraum 7/14/30.
     inp.erfasst = Zahl der erfassten (zählenden) Tage der letzten 7; inp.gesamt = alle Tage im Log (ohne Angabe 0). inp.tage wird ignoriert. */
  var WOCHE = 7;
  function verlaufSatz(inp){
    inp = inp || {};
    var n = isN(inp.erfasst) ? inp.erfasst : 0, gesamt = isN(inp.gesamt) ? inp.gesamt : 0;
    if(n <= 0 && gesamt <= 0) return {art: "keiner", key: "ernaehrung2.vl.keiner", p: {}, unter: null};      /* Auflage S-3: leer = noch gar kein Tag */
    var unter = null;
    if(n > 0 && isN(inp.kcal) && isN(inp.protein)) unter = {key: "ernaehrung2.vl.unter", p: {kcal: Math.round(inp.kcal), protein: Math.round(inp.protein)}};
    else if(n > 0 && isN(inp.kcal)) unter = {key: "ernaehrung2.vl.unter.kcal", p: {kcal: Math.round(inp.kcal)}};
    /* Rechenprüfung 03.12.: nicht ausgewertete Tage (z. B. Coach-Schätzung) im Satz nennen, sonst wirkt „1 von 7 erfasst“ wie fehlende Tage */
    var aus = isN(inp.aus) ? inp.aus : 0;
    if(aus > 0) return {art: "erfasst", key: "ernaehrung2.vl.erfasst.aus", p: {n: n, m: WOCHE, k: aus}, unter: unter};
    return {art: "erfasst", key: "ernaehrung2.vl.erfasst", p: {n: n, m: WOCHE}, unter: unter};
  }
  /* Auflage S-4 (Regel 1): Antwort-Satz im Plan aus vorhandenen Zahlen. inp {istStandard, name, kcal}: Standardtag -> „Standardtag: 2.384 kcal.“, andere Vorlage -> „<Name>: 1.900 kcal.“;
     höchstens 6 Wörter (sonst nur der Name, die Zahl steht in der Unterzeile); ohne Mahlzeiten ein Satz, der sagt, was zu tun ist */
  function woerter(t){ return String(t == null ? "" : t).trim().split(/\s+/).filter(Boolean).length; }
  function planSatz(inp){
    inp = inp || {};
    if(!(isN(inp.kcal) && inp.kcal > 0)) return {art: "leer", key: "ernaehrung2.pl.satz.leer", p: {}};
    var kcal = Math.round(inp.kcal);
    if(inp.istStandard) return {art: "standard", key: "ernaehrung2.pl.satz.standard", p: {kcal: kcal}};
    var name = String(inp.name == null ? "" : inp.name).trim();
    if(!name) return {art: "standard", key: "ernaehrung2.pl.satz.standard", p: {kcal: kcal}};
    if(woerter(name) + 2 > 6) return {art: "name", key: "ernaehrung2.pl.satz.name", p: {name: name}};
    return {art: "vorlage", key: "ernaehrung2.pl.satz.vorlage", p: {name: name, kcal: kcal}};
  }
  /* Auflage S-4: Antwort-Satz der Lebensmittel („8 Lebensmittel.“, Einzahl beachten); inp {geladen, n} */
  function lebensmittelSatz(inp){
    inp = inp || {};
    if(!inp.geladen) return {art: "lade", key: "ernaehrung2.he.lade", p: {}};
    var n = isN(inp.n) ? inp.n : 0;
    if(n <= 0) return {art: "keine", key: "ernaehrung2.lm.keine", p: {}};
    return {art: "anzahl", key: "ernaehrung2.lm.satz", p: {n: n}};
  }
  function addTage(iso, n){
    var p = String(iso).split("-"), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n, 12));
    return d.toISOString().slice(0, 10);
  }
  function woche(heute, hatLog, ausgewertet, n){
    var out = [], k = isN(n) ? n : 7;
    for(var i = k - 1; i >= 0; i--){
      var iso = addTage(heute, -i), has = !!(hatLog && hatLog(iso)), zaehlt = !ausgewertet || ausgewertet(iso) !== false;
      var z = iso === heute ? "heute" : has && !zaehlt ? "aus" : has ? "erfasst" : "offen";
      out.push({datum: iso, tag: new Date(iso + "T12:00:00Z").getUTCDay(), zustand: z, erfasst: has && zaehlt});
    }
    return out;
  }
  /* ---------- Erfassen wie Standardtag aus dem Kern (D3 T, Auflage S-1) ----------
     „Als Nächstes“ auf Heute erfasst immer direkt, auch wenn das Modul Ernährung in dieser Sitzung nie offen war. Die Rechenbausteine (Tagesdokument, Lebensmittel, Vorlage)
     liegen im Kern (BL.toolsWrite.er, core/41-tools-write.js). Sicherheit: nur anlegen, nie überschreiben. Der Tag wird unmittelbar vor dem Schreiben frisch aus der Datenbank gelesen;
     gibt es ihn schon (auch von einem anderen Gerät), wird nichts geschrieben (grund "vorhanden"). Ein offener Tagesdialog des Moduls bleibt unberührt (grund "dialog").
     Ergebnis {ok, datum, erfasst, name, undo} oder {ok:false, grund}; grund: beschaeftigt | dialog | db | keine_vorlage | leer | vorhanden | speichern | fehler */
  var busy = false;
  function tr(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  function ink(x){ return Array.isArray(x) ? x.map(ink) : x && typeof x === "object" ? Object.keys(x).sort().reduce(function(o, k){ o[k] = ink(x[k]); return o; }, {}) : x; }
  function ohneId(o){ var c = Object.assign({}, o); delete c.id; return JSON.stringify(ink(c)); }
  function dialogOffen(){
    try{ var r = BL.nav && BL.nav.root ? BL.nav.root("er") : null, bd = r && r.getElementById ? r.getElementById("vlModalBackdrop") : null; return !!(bd && bd.classList.contains("open")); }
    catch(e){ return false; }
  }
  function neuBauen(){ try{ if(BL.snapshot && BL.snapshot.schedule) BL.snapshot.schedule("ernaehrung"); }catch(e){} }
  async function rueckgaengig(iso, saved){
    var d = null, cur = null;
    try{
      d = await BL.store("");
      var sn = await d.doc("ernaehrung_log/" + iso).get(); cur = sn && sn.exists !== false && typeof sn.data === "function" ? sn.data() : null;
    }catch(e){ console.error(e); BL.ui.toast(tr("Löschen fehlgeschlagen."), {kind: "bad"}); return {ok: false}; }
    if(!cur) return {ok: true};
    /* frisch gelesen und ganz verglichen: eine inzwischen hinzugefügte Mahlzeit oder eine Prüfung hält den Tag am Leben */
    if(cur.geprueft || ohneId(cur) !== ohneId(saved)){ BL.ui.toast(tr("ernaehrung2.he.undo.geaendert"), {kind: "bad"}); return {ok: false}; }
    try{ await d.doc("ernaehrung_log/" + iso).delete(); BL.ui.toast(tr("ernaehrung2.he.undo.ok"), {kind: "ok"}); neuBauen(); return {ok: true}; }
    catch(e){ console.error(e); BL.ui.toast(tr("Löschen fehlgeschlagen."), {kind: "bad"}); return {ok: false}; }
  }
  /* Vorlage wie der Knopf im Bereich Ernährung (modules/er: stdRef nach syncActiveTag): id „standard“, sonst die gewählte Vorlage (ernaehrung_activeTag, derselbe Schlüssel wie im Modul),
     sonst die Vorlage mit dem Namen „Standard“, sonst die erste. Abnahme Auflagen E: ohne „standard“ schrieb der Kern sonst die erste statt der gewählten Vorlage. */
  async function vorlage(d){
    var sn = await d.collection("beispieltag").get(), all = (sn && sn.docs ? sn.docs : []).filter(function(x){ return x.exists !== false; }).map(function(x){ return Object.assign({id: x.id}, x.data()); });
    var by = function(id){ return id ? all.filter(function(t){ return t.id === id; })[0] || null : null; };
    var akt = null; try{ akt = localStorage.getItem("ernaehrung_activeTag"); }catch(e){}
    /* Protokolle: das Ernährungsprotokoll von heute geht vor */
    var pv = null; try{ pv = BL.protokolle && BL.protokolle.geladen() ? BL.protokolle.vorlage() : null; }catch(e){}
    return by(pv) || by("standard") || by(akt) || all.filter(function(t){ return String(t.name || "").trim().toLowerCase() === "standard"; })[0] || all[0] || null;
  }
  async function erfasseStandard(opt){
    if(busy) return {ok: false, grund: "beschaeftigt"};
    busy = true;
    try{
      var E = BL.toolsWrite && BL.toolsWrite.er;
      if(!E) return {ok: false, grund: "fehler"};
      if(dialogOffen()) return {ok: false, grund: "dialog"};
      var d = await BL.store("");
      if(!d) return {ok: false, grund: "db"};
      var ref = await vorlage(d);
      if(!ref) return {ok: false, grund: "keine_vorlage"};
      if(!E.refMeals(ref).length) return {ok: false, grund: "leer"};
      var foods = await E.loadFoods(d), iso = BL.util.day.ymd(), path = "ernaehrung_log/" + iso;
      var doc = E.buildDayDoc({datum: iso, ref: ref, foods: foods, ausgelassen: [], extra: [], notiz: "", quelle: "app"}).doc;
      /* Tag frisch lesen, unmittelbar vor dem Schreiben: nur anlegen, nie überschreiben */
      var pre = await d.doc(path).get();
      if(pre && pre.exists !== false) return {ok: false, grund: "vorhanden"};
      if(dialogOffen()) return {ok: false, grund: "dialog"};
      await d.doc(path).set(JSON.parse(JSON.stringify(doc)));
      var sn = await d.doc(path).get(), saved = sn && sn.exists !== false && typeof sn.data === "function" ? sn.data() : null;
      if(!saved || !saved.erfasst) return {ok: false, grund: "speichern"};
      neuBauen();
      var name = (ref && ref.name) || (ref && ref.id === "standard" ? tr("Standard") : ref && ref.id) || "";
      return {ok: true, datum: iso, erfasst: saved.erfasst, kcal: saved.summe && isN(saved.summe.kcal) ? saved.summe.kcal : null, name: name, undo: function(){ return rueckgaengig(iso, saved); }};
    }catch(e){ console.warn("Erfassen wie Standardtag", e); return {ok: false, grund: "fehler"}; }
    finally{ busy = false; }
  }
  BL.ernaehrung = {erfasseStandard: erfasseStandard, UEBER: UEBER, WOCHE: WOCHE, anteil: anteil, zustand: zustand, heuteZustand: heuteZustand, mittel: mittel, ringe: ringe, heuteSatz: heuteSatz, verlaufSatz: verlaufSatz, planSatz: planSatz, lebensmittelSatz: lebensmittelSatz, woche: woche, addTage: addTage};
})();
