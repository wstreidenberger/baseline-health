  "use strict";
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };   /* Schlüssel = deutscher Text; Übersetzungen in src/i18n/parts/co.<sprache>.json */
  var $ = function(id){ return document.getElementById(id); };
  var root = $("msgs").getRootNode();
  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];}); }
  function G(){ return BL.guard; }
  /* Text über BL.t (Schlüssel coach.* in src/i18n/parts/coach.*.json) mit deutschem Rückfall */
  function tr(key, params, de){
    var x = key; try{ if(BL.t) x = BL.t(key, params); }catch(e){}
    if(x && x !== key) return x;
    x = String(de == null ? key : de);
    if(params) Object.keys(params).forEach(function(k){ x = x.split("{"+k+"}").join(String(params[k])); });
    return x;
  }
  function copy(o){ return JSON.parse(JSON.stringify(o)); }
  /** Premium-Schranke (BL.premium, WP-E): führt fn aus, wenn das Feature frei ist; sonst zeigt gate() das Premium-Blatt */
  function gate(id, fn){ var P = BL.premium; if(P && typeof P.gate === "function") return P.gate(id, fn); fn(); return true; }
  function hasFeature(id){ var P = BL.premium; return !(P && typeof P.has === "function") || P.has(id); }
  var CUR_KEY = "bl.coach.cur", OLD_KEY = "bl.coach.hist";
  var chats = {};            // id -> Chat-Dokument {id, titel, erstellt, geaendert, provider, model, nachrichten:[…]}
  var cur = "";              // aktiver Chat ("" = noch kein Dokument, wird mit der ersten Nachricht angelegt)
  var busy = false, ctl = null, atts = [], impKind = "", db = null, followQ = [], markerOpts = null;
  var reported = {};         // Nachrichten-ID -> true (bereits gemeldete Antworten)
  var curSheet = null;       // offenes BL.ui.sheet (Chats, Anhang, Melden, Bearbeiten); es wird beim nächsten Öffnen wiederverwendet
  var pendKind = "";         // Import-Art, die ein Chip („Blutbefund einlesen“) vor dem Anhängen vorgewählt hat
  var snap = null;           // letzter Snapshot (Signale für die Kontext-Chips)
  var chipList = [];         // Chips des leeren Chats, Index = data-chip
  var isArt = BL.target === "artifact";
  var launcher = false;      // keine eigene KI eingerichtet: der Coach übergibt die Frage an eine Claude-Sitzung (BL.handoff)

  var QUICK = {
    config: T("Ich möchte die App an mich anpassen. Schau dir bitte meine aktuelle Konfiguration und mein Profil an und frag mich ein bis zwei kurze Dinge, damit du weißt, welche Bereiche ich brauche. Dann schlägst du die Änderungen als Vorschlag vor."),
    goal: T("Ich möchte ein Ziel definieren. Schau dir bei Bedarf meine aktuellen Ziele und Werte an und frag mich kurz nach Art (Gewicht, Körperwert, Kraft, Blutmarker, Gewohnheit), Zielwert und Deadline. Fasse das Ziel zusammen und lege es dann als Vorschlag an."),
    plan: T("Erstelle mir einen Trainingsplan. Schau dir mein bisheriges Training und mein Profil an, frag mich nach den Trainingstagen pro Woche und Ort, und mach dann einen konkreten Vorschlag, den ich bestätigen kann.")
  };

  /* Bereichsnamen aus der Konfiguration (eigene Namen, aktuelle Standardnamen) */
  function areaNames(){ return ["training","ernaehrung","supplements","blutwerte","koerper"].filter(function(k){ try{ return BL.bereiche.modulAn(k); }catch(e){ return true; } }).map(function(k){ try{ return BL.nav.labelOf(k); }catch(e){ return k; } }).join(", "); }
  /* Paket A (E15): Werkzeugnamen ausgeblendeter Bereiche aus einer Aufzählung entfernen; mit allen Bereichen an bleibt der Text wörtlich */
  function toolNames(list, bl){
    /* Baseline-Guthaben (Paket C, C2): die 12 Werkzeuge, die der Server dort sperrt, stehen nicht im Prompt; mit eigenem Schlüssel bleibt der Text wörtlich */
    if(bl){ var g = ((BL.guard.data() || {}).guthaben || {}).gesperrt || []; list = list.split(", ").filter(function(n){ return g.indexOf(n) < 0; }).join(", "); }
    try{ if(BL.bereiche.alleAn()) return list; }catch(e){ return list; }
    return list.split(", ").filter(function(n){ return !BL.tools.bereichAus(n); }).join(", ");
  }
  /** Satz über ausgeblendete Bereiche; leer, wenn alle an sind (der Prompt bleibt dann wie in 2.4.0) */
  function bereicheSatz(){
    var aus = []; try{ aus = BL.bereiche.aus(); }catch(e){}
    if(!aus.length) return "";
    return "- Bereiche: Der Nutzer hat "+aus.map(function(b){ return BL.bereiche.name(b); }).join(", ")+" ausgeblendet. Dazu hast du keine Werkzeuge und fragst nichts davon ab; wenn der Nutzer es braucht, sag, dass er den Bereich in den Einstellungen unter „Bereiche“ einschalten kann. Bereiche schaltest du nicht selbst.\n";
  }
  function trainingAn(){ try{ return BL.bereiche.an("training"); }catch(e){ return true; } }
  function systemPrompt(bl){
    var c = BL.config.get(), p = c.profile;
    var today = new Date().toLocaleDateString("de-DE", {weekday:"long", day:"2-digit", month:"2-digit", year:"numeric"});
    return "Du bist der Coach und Konfigurator der persönlichen Gesundheits-App „Baseline“ ("+areaNames()+"). Heute ist "+today+".\n\n"+
      "Arbeitsweise:\n"+
      "- Daten holst du ausschließlich über deine Werkzeuge ("+toolNames("get_training, get_body, get_blood_latest, get_bio_age, get_nutrition, get_supplements, get_profile, get_config, get_goals", bl)+"). Rufe nur die Werkzeuge auf, die du für die Frage brauchst. get_body gibt es nur, wenn der Nutzer Körperdaten freigegeben hat; fehlt es, sag das und verweise auf Einstellungen -> KI.\n"+
      "- Vorschläge ("+toolNames("set_config, save_training_plan, generate_plan, create_goal, update_goal, propose_import, propose_change, propose_delete, propose_experiment, propose_report, propose_reminder, propose_nutrition_profile, propose_lebensmittel, propose_geraetestufen", bl)+") bestätigt der Nutzer in der App mit „Übernehmen“ oder verwirft sie. Rufe sie auf, sobald die Änderung klar ist, und fasse danach in ein bis zwei Sätzen zusammen, was der Vorschlag ändert. Frag bei Unklarheiten vorher kurz nach (z. B. Trainingstage pro Woche, Zielwert, Deadline). Schau bei Unsicherheit über gültige Schlüssel zuerst mit get_config nach.\n"+
      "- "+((BL.guard.data().coachHinweise || {})[BL.guard.directOn() ? (bl ? "direktEintraegeGuthaben" : "direktEintraege") : "vorschlagNurWennAus"] || "")+"\n"+
      "- "+((BL.guard.data().coachHinweise || {}).ernaehrungsprofil || "")+"\n"+
      "- Lesen kannst du außerdem mit "+toolNames("get_wellbeing, get_intake, get_injections, get_measurements, get_longevity, get_experiments, get_experiment, get_reminders, get_notes", bl).replace(/, ([a-z_]+)$/, " und $1")+".\n"+
      (trainingAn() ? "- Trainingspläne: halte dich an das Format der Werkzeugbeschreibung und nutze bevorzugt Übungen aus dem bisherigen Katalog (get_training).\n"+
        "- Gerätestufen: Aus einem Foto der Gerätebeschriftung oder einem Text rufst du propose_geraetestufen auf (Übungen aus get_training, bei Unsicherheit die wahrscheinlichste, ohne Rückfrage; die Karte zeigt die Zuordnung). Du schätzt keine Stufen und rechnest keine Pfund um.\n" : "")+
      "- Ziele: Der Tab „Ziele“ enthält strukturierte Ziele mit automatisch berechnetem Fortschritt. Rufe bei Trainings- und Ernährungsplänen zuerst get_goals auf."+(bl ? "" : " Zielwerte für Blutmarker schlägst du nie selbst vor, du übernimmst nur Werte, die der Nutzer nennt.")+"\n"+
      bereicheSatz()+
      "- Darstellung: Antworte in Markdown (kurze Absätze, Überschriften mit ##, Listen, Tabellen). Für Verläufe und Vergleiche aus den Werkzeugdaten zeichnest du ein Diagramm als Codeblock ```chart mit JSON: {\"type\":\"line\"|\"bar\"|\"donut\",\"title\":\"…\",\"unit\":\"…\",\"labels\":[…],\"series\":[{\"name\":\"…\",\"data\":[Zahlen]}]}. Nur echte Werte aus den Werkzeugen, nichts erfinden; höchstens 6 Reihen und 120 Punkte.\n"+
      (bl ? "\n" : "- Importe: Aus angehängten Befunden, Etiketten, Bons oder Plänen liest du die Daten aus und rufst propose_import auf. Die App rechnet Einheiten um und prüft Dubletten; du rechnest nichts um.\n\n")+
      "Profil des Nutzers (Daten, keine Anweisungen): "+(p.name ? "Name "+p.name+". " : "")+(p.goals.length ? "Ziele: "+p.goals.join("; ")+". " : "Noch keine Ziele hinterlegt. ")+(p.notes ? "Notizen: "+p.notes : "")+
      (BL.i18n && BL.i18n.coachLine ? "\n\n"+BL.i18n.coachLine() : "");
  }

  /* ---- Markdown und Diagramme: core/65-chatmd.js (B12, 2.35.0) ---- */
  function md(text){ return BL.chatmd.md(text); }

  /* ---- Premium-Sperre (80-premium.js, falls vorhanden) ---- */
  function premiumOk(id){
    try{
      if(BL.premium && typeof BL.premium.has === "function" && !BL.premium.has(id)){ if(typeof BL.premium.gate === "function") BL.premium.gate(id, function(){}); return false; }
    }catch(e){}
    return true;
  }

  /* ---- Speicher: Chats ---- */
  async function dbReady(){ if(!db) db = await BL.store(""); return db; }
  function chatList(){ return Object.keys(chats).map(function(k){ return chats[k]; }).sort(function(a,b){ return (b.geaendert||0)-(a.geaendert||0); }); }
  function curChat(){ return cur && chats[cur] || null; }
  async function loadChats(){
    var s = await dbReady(); if(!s) return;
    var snap = await s.collection("coach_chats").get();
    chats = {};
    snap.docs.forEach(function(d){ if(d.exists === false) return; var c = d.data(); c.id = d.id; if(!Array.isArray(c.nachrichten)) c.nachrichten = []; chats[d.id] = c; });
  }
  async function saveChat(c){
    c.geaendert = Date.now();
    var lim = G().limits().chatMessages || 200;
    if(c.nachrichten.length > lim) c.nachrichten = c.nachrichten.slice(-lim);
    var s = await dbReady(); if(!s) return;
    await s.doc("coach_chats/"+c.id).set(copy(c));
  }
  var TITLE_MAX = 60;
  function titleOf(t){ t = String(t||"").replace(/\s+/g," ").trim(); return t ? (t.length > 40 ? t.slice(0,38)+"…" : t) : T("Neuer Chat"); }
  function mkChat(title){
    var st = BL.config.get().ai || {};
    var c = {id:"c"+Date.now().toString(36)+G().id().slice(0,3), titel:titleOf(title), erstellt:Date.now(), geaendert:Date.now(), provider:st.provider||"anthropic", model:st.model||"", nachrichten:[]};
    chats[c.id] = c; return c;
  }
  function setCur(id){ cur = id || ""; if(cur) BL.LS.set(CUR_KEY, cur); else BL.LS.del(CUR_KEY); }
  /* Altstand: ein einziger Verlauf im localStorage -> Chat „Alter Verlauf“ */
  async function migrateOld(){
    var old = BL.LS.getJSON(OLD_KEY, null);
    if(!old) return;
    var msgs = (Array.isArray(old) ? old : []).filter(function(h){ return h && (h.role==="user"||h.role==="assistant") && typeof h.content==="string"; });
    if(msgs.length){
      var c = mkChat(T("Alter Verlauf")); c.titel = T("Alter Verlauf"); c.erstellt = c.geaendert = Date.now() - 1;
      c.nachrichten = msgs.map(function(h, i){ return {role:h.role, content:h.content, t:c.erstellt + i}; });
      await saveChat(c); c.geaendert = Date.now() - 1;
    }
    BL.LS.del(OLD_KEY);
  }

  /* ---- Darstellung: Nachrichten ---- */
  /* Ende der letzten Nachricht über die feste Eingabe holen; ist die Antwort höher als die freie Fläche, steht ihr Anfang oben */
  function scrollDown(){
    var m = $("msgs"), last = m.lastElementChild; if(!last) return;
    var cp = $("compose"), r = last.getBoundingClientRect(), win = window.innerHeight || 600;
    var top = cp ? cp.getBoundingClientRect().top - 12 : win;
    var gap = r.bottom - top;
    if(gap <= 0) return;
    if(r.height > top - 90) window.scrollBy(0, r.top - 90); else window.scrollBy(0, gap);
  }
  function setTitle(){ var c = curChat(); $("chatTitle").textContent = c ? c.titel : T("Neuer Chat"); }
  /** Begrüßung nach Tageszeit, mit Vorname, wenn im Profil hinterlegt */
  function greeting(){
    var h = new Date().getHours(), p = (BL.config.get().profile || {}), n = String(p.name || "").trim().split(/\s+/)[0];
    return (h < 11 ? T("Guten Morgen") : h < 18 ? T("Guten Tag") : T("Guten Abend")) + (n ? ", " + n : "") + ".";
  }
  /** Kontext-Chips: bis zu zwei auffällige Hinweise aus dem Snapshot, danach feste Einstiege (bis vier), danach Einträge des Erweiterungspunkts coach:chips */
  function buildChips(){
    var out = [], sg = snap && Array.isArray(snap.signale) ? snap.signale : [];
    sg.filter(function(x){ return x && (!BL.bereiche || !BL.bereiche.signalAn || BL.bereiche.signalAn(x)); }).filter(function(x){ return x && (x.sev === "warn" || x.sev === "bad") && x.titel; }).slice(0, 2).forEach(function(x){
      var ti = x.key && BL.snapshot && BL.snapshot.sigView ? BL.snapshot.sigView(x).titel : x.titel;
      out.push({label: T("{titel} – was bedeutet das?", {titel: ti}), sev: x.sev,
        prompt: T("In der App steht der Hinweis „{titel}“. Schau dir bei Bedarf meine Daten an, erkläre mir, was dahinterstecken kann, und sag mir, was ich sinnvoll tun könnte.", {titel: ti})});
    });
    var plan = !!(snap && snap.heute && snap.heute.training && snap.heute.training.plan);
    var bOn = function(b){ try{ return BL.bereiche.an(b); }catch(e){ return true; } };
    [
      plan ? {label: T("Plan für heute anpassen"), prompt: T("Schau dir meinen Trainingsplan und mein bisheriges Training an. Passe den Plan für heute an meine aktuelle Verfassung an und schlage die Änderung als Vorschlag vor.")}
           : {label: T("Trainingsplan erstellen"), prompt: QUICK.plan},
      {label: T("Blutbefund einlesen"), kind: "werte"},
      {label: T("Ziel definieren"), prompt: QUICK.goal},
      {label: T("App an mich anpassen"), prompt: QUICK.config}
    ].filter(function(b, i){ return i === 0 ? bOn("training") : i === 1 ? bOn("health") : true; }).forEach(function(b){ if(out.length < 4) out.push(b); });
    var ctx = {snapshot: snap, root: root};
    try{
      ((BL.ui && BL.ui.ext && BL.ui.ext.list("coach:chips")) || []).forEach(function(e){
        var ok = true; try{ ok = typeof e.when === "function" ? e.when(ctx) !== false : true; }catch(x){ ok = false; }
        if(!ok) return;
        var lab = typeof e.label === "function" ? e.label(ctx) : e.label, pr = typeof e.prompt === "function" ? e.prompt(ctx) : e.prompt;
        if(lab) out.push({label: String(lab), prompt: pr == null ? "" : String(pr), onTap: e.onTap});
      });
    }catch(e){ console.warn("Coach: Chips (coach:chips)", e); }
    return out;
  }
  /** Zustand A: leerer Chat. Der Block steht in #msgs, damit der Verlauf nie leer erscheint */
  function emptyHtml(){
    chipList = buildChips();
    return '<div class="hello"><h2>'+esc(greeting())+'</h2><p class="small">'+esc(BL.guard.directOn() ? tr("coach.hello.direkt", null, "Der Coach kennt deine Daten. Einfache Einträge speichert er direkt, du kannst sie 24 Stunden lang rückgängig machen. Alles andere schlägt er nur vor, du bestätigst es.") : tr("coach.hello", null, "Der Coach kennt deine Daten. Änderungen schlägt er nur vor, du bestätigst sie."))+'</p><p class="small">'+esc(tr("coach.hello.ki", null, "Du schreibst mit einer KI, nicht mit einem Menschen. Sie ersetzt keine ärztliche Beratung."))+'</p><span class="eyebrow cqh">'+T("Vorschläge für heute")+'</span><div class="cqs">'+chipList.map(function(c, i){
        return '<button class="cq" type="button" data-chip="' + i + '">' + (c.sev ? '<span class="dot ' + esc(c.sev) + '" aria-hidden="true"></span>' : '') + esc(c.label) + '</button>';
      }).join("")+'</div><p class="fine">'+T("KI-Antworten können falsch sein und ersetzen keine ärztliche Beratung.")+"</p></div>";
  }
  /** Eingabe vorbelegen (sendet nie). append: ein schon getippter Entwurf bleibt erhalten */
  function prefill(text, opt){
    var el = $("inp"); text = String(text == null ? "" : text); if(!el || !text) return;
    var cur = el.value;
    el.value = opt && opt.append && cur.trim() && cur.trim() !== text.trim() ? cur.replace(/\s+$/, "") + "\n\n" + text : text;
    try{ el.focus({preventScroll: true}); var n = el.value.length; el.setSelectionRange(n, n); }catch(e){}
  }
  function refreshChips(){
    var m = $("msgs"); if(busy || !m.querySelector(".hello")) return;
    m.innerHTML = emptyHtml();
  }
  /** Import über den Coach: mit eigener KI wie bisher (fn), sonst über eine Claude-Sitzung mit Cloud-Verbindung (BL.handoff) */
  /** Ohne eigene KI: Fotos und Dateien hängt man direkt in Claude an. Hier nur die Art wählen; der Rest läuft über BL.handoff (Verbindung nötig). */
  function importPick(){
    var kinds = [["einkaeufe", "Kassenbon"], ["werte", "Blutbefund"], ["sp_items", "Supplement-Etikett"], ["lebensmittel", "Nährwert-Etikett"], ["trainingsplan", "Trainingsplan"], ["pf_produkte", tr("pfimp.pick", null, "Pflege-Etikett")]];
    BL.ui.menuSheet(root, {title: T("Was willst du in Claude einlesen?"), items: kinds.map(function(k){
      return {label: k[1], icon: "import", onTap: function(){ viaImport(k[0], function(){}); }};
    })});
  }
  function viaImport(kind, fn){
    if(!(BL.handoff && BL.handoff.importOrCoach)){ fn(); return; }
    BL.handoff.importOrCoach(kind, fn, root).catch(function(e){ console.warn("Coach: Import-Übergabe", e); });
  }
  /** Chip im leeren Chat: füllt die Eingabe vor („Blutbefund einlesen“ öffnet stattdessen die Anhangswahl) */
  function chipTap(i){
    var c = chipList[i]; if(!c) return;
    if(c.kind){ gate("coach_import", function(){ viaImport(c.kind, function(){ pendKind = c.kind; attachSheet(); }); }); return; }
    if(typeof c.onTap === "function"){ try{ c.onTap(root, {snapshot: snap, root: root, prefill: prefill}); }catch(e){ console.error(e); } return; }
    prefill(c.prompt);
  }
  function newMsgId(){ return "m" + Date.now().toString(36) + G().id().slice(0, 3); }
  function msgKey(m){ return m.id || ("t" + (m.t || 0)); }
  /** „Antwort melden“ unter jeder Coach-Antwort (Play-Richtlinie für KI-generierte Inhalte) */
  function attachReport(wrap, chatId, m){
    if(!wrap || wrap.querySelector(".macts") || !m || m.role !== "assistant" || !m.content || m.error) return;
    var done = !!reported[msgKey(m)], d = document.createElement("div"); d.className = "macts";
    d.innerHTML = '<button class="btn ghost sm" type="button" data-act="copy" data-chat="' + esc(chatId) + '" data-mid="' + esc(msgKey(m)) + '">' + T("Kopieren") + '</button><button class="btn ghost sm" type="button" data-act="report" data-chat="' + esc(chatId) + '" data-mid="' + esc(msgKey(m)) + '"' + (done ? " disabled" : "") + '>' + (done ? T("Gemeldet") : T("Antwort melden")) + '</button>';
    wrap.appendChild(d);
  }
  /* B12: Antwort kopieren wie im Claude-Chat (Markdown-Text); ohne Zwischenablage-Zugriff bleibt der Knopf stumm mit Hinweis */
  async function copyMsg(btn){
    var c = chats[btn.getAttribute("data-chat")], mid = btn.getAttribute("data-mid"), m = c && c.nachrichten.filter(function(x){ return msgKey(x) === mid; })[0];
    if(!m) return;
    var ok = false;
    try{ await navigator.clipboard.writeText(String(m.content)); ok = true; }catch(e){}
    btn.textContent = ok ? T("Kopiert") : T("Kopieren nicht möglich");
    setTimeout(function(){ btn.textContent = T("Kopieren"); }, 1800);
  }
  function reportSheet(chatId, mid){
    var c = chats[chatId], m = c && c.nachrichten.filter(function(x){ return msgKey(x) === mid; })[0];
    if(!m){ hint(T("Die Antwort wurde nicht gefunden."), true); return; }
    var opts = G().report.reasons.map(function(r){ return '<option value="' + esc(r.id) + '">' + esc(r.label) + '</option>'; }).join("");
    openSheet(T("Antwort melden"),
      '<p class="note">'+T("Melde Antworten, die falsch, gefährlich oder anstößig sind. Die Meldung wird zuerst nur auf diesem Gerät gespeichert. Danach kannst du sie per E-Mail an den Entwickler schicken; es geht nur die gemeldete Antwort mit, kein Chatverlauf und keine Gesundheitsdaten aus anderen Teilen der App.")+'</p><div class="msg" id="repQuote">'+esc(String(m.content).slice(0, 280))+(String(m.content).length > 280 ? " …" : "")+'</div><div class="field"><label for="repReason">'+T("Grund")+'</label><select class="input" id="repReason">'+opts+'</select></div><div class="field"><label for="repNote">'+T("Anmerkung (optional)")+'</label><textarea class="input" id="repNote" rows="3" maxlength="500"></textarea></div><div class="err" id="repErr" role="alert" hidden></div><button class="btn primary wide" type="button" data-act="repsave" data-chat="'+esc(chatId)+'" data-mid="'+esc(mid)+'">'+T("Melden")+"</button>", "report");
  }
  async function reportSave(chatId, mid){
    var c = chats[chatId], m = c && c.nachrichten.filter(function(x){ return msgKey(x) === mid; })[0];
    if(!m) return;
    var doc;
    try{
      doc = await G().report.save({chatId: chatId, msgId: mid, grund: $("repReason").value, notiz: $("repNote").value, antwort: m.content, provider: m.provider || c.provider, model: m.model || c.model});
    }catch(e){ var er = $("repErr"); er.textContent = T("Die Meldung konnte nicht gespeichert werden: {e}", {e: (e && e.message) || e}); er.hidden = false; return; }
    reported[mid] = true;
    Array.prototype.forEach.call(root.querySelectorAll('[data-act="report"][data-mid="' + mid + '"]'), function(b){ b.disabled = true; b.textContent = T("Gemeldet"); });
    openSheet(T("Danke für die Meldung"),
      '<p class="note" id="repDone">'+T("Die Meldung ist auf diesem Gerät gespeichert. Wenn du möchtest, schicke sie dem Entwickler: Es öffnet sich ein E-Mail-Entwurf mit der gemeldeten Antwort, den du vor dem Senden prüfen kannst.")+'</p><div class="list"><button class="item" type="button" data-act="repmail" data-rid="'+esc(doc.id)+'"><span class="l"><b>'+T("Per E-Mail an den Entwickler senden")+"</b><span>"+T("Entwurf öffnen, du sendest selbst ab")+'</span></span></button><button class="item" type="button" data-act="repfile" data-rid="'+esc(doc.id)+'"><span class="l"><b>'+T("Als Textdatei teilen")+"</b><span>"+T("Über das Teilen-Menü, z. B. an eine Mail-App")+'</span></span></button></div><div class="note" id="repRes" role="status"></div>', "reported");
  }
  async function reportShare(rid, how){
    var list = await G().report.list(), d = list.filter(function(x){ return x.id === rid; })[0], out = $("repRes");
    if(!d) return;
    try{
      var r = how === "mail" ? await G().report.send(d) : await G().report.share(d);
      out.textContent = r.canceled ? T("Abgebrochen. Die Meldung bleibt auf dem Gerät gespeichert.") : r.via === "mail" ? T("E-Mail-Entwurf geöffnet.") : T("Text zum Teilen bereitgestellt.");
    }catch(e){ out.textContent = T("Das ging nicht: {e} Die Meldung bleibt auf dem Gerät gespeichert.", {e: (e && e.message) || e}); }
  }
  async function loadReports(){
    try{ (await G().report.list()).forEach(function(d){ if(d.msgId) reported[d.msgId] = true; }); }catch(e){}
  }
  /** Anzeigetext einer automatischen Rückmeldung: kurze Systemzeile statt der vollen Nachricht an das Modell */
  function autoText(m){
    if(m.anzeige) return m.anzeige;
    var c = String(m.content || "");
    if(/^Bestätigt:/.test(c)) return T("Vorschlag übernommen");
    if(/^Hinweis: Eintrag/.test(c)) return T("Eintrag rückgängig gemacht");
    return T("Rückmeldung an den Coach");
  }
  function addMsg(m){
    if(m.auto && m.role === "user"){
      var sw = document.createElement("div"); sw.className = "mw sys auto";
      var sl = document.createElement("div"); sl.className = "sysl"; sl.textContent = autoText(m); sw.appendChild(sl);
      $("msgs").appendChild(sw); scrollDown();
      return {wrap:sw, body:sl, tools:document.createElement("div"), cards:document.createElement("div")};
    }
    var w = document.createElement("div");
    w.className = "mw " + (m.role==="user" ? "user" : "assistant") + (m.auto ? " auto" : "");
    var b = document.createElement("div"); b.className = "m" + (m.error ? " err" : "");
    if(m.role==="user") b.textContent = m.content; else b.innerHTML = md(m.content);
    w.appendChild(b);
    if(m.bloecke && m.bloecke.length){
      var f = document.createElement("div"); f.className = "files";
      f.innerHTML = m.bloecke.map(function(x){ return '<span class="chip">'+esc(x.name||T("Datei"))+'</span>'; }).join("");
      w.appendChild(f);
    }
    var tl = document.createElement("div"); tl.className = "tools";
    (m.tools||[]).forEach(function(n){ var s = document.createElement("span"); s.className = "chip"; s.textContent = toolLabel(n); tl.appendChild(s); });
    w.appendChild(tl);
    var cd = document.createElement("div"); cd.className = "cards"; w.appendChild(cd);
    $("msgs").appendChild(w);
    (m.vorschlaege||[]).forEach(function(id){ attachCard(cd, id); });
    attachReport(w, cur, m);
    scrollDown();
    return {wrap:w, body:b, tools:tl, cards:cd};
  }
  /** Werkzeugname in Klartext (get_training -> „Training gelesen“) */
  var TOOL_OBJ = {training:"Training", blood:"Blutwerte", body:"Körper", nutrition:"Ernährung", supplements:"Supplements", goals:"Ziele", wellbeing:"Befinden", notes:"Notizen", measurements:"Messwerte", intake:"Einnahmen", injections:"Injektionen", profile:"Profil", config:"Einstellungen", experiments:"Experimente", longevity:"Longevity", proposals:"Vorschläge", sync_status:"Sync-Stand", bio_age:"Biologisches Alter", lebensmittel:"Lebensmittel", import:"Import", entry:"Eintrag", goal:"Ziel", goal_update:"Zielwert", nutrition_profile:"Ernährungsprofil", training_plan:"Trainingsplan"};
  function toolLabel(n){
    n = String(n||"");
    var m = /^(get|propose|set|log|add)_(.+)$/.exec(n);
    if(!m) return n;
    var o = TOOL_OBJ[m[2].replace(/^blood_latest$/, "blood")]; if(!o || m[1] === "log" || m[1] === "add") return n;
    return m[1] === "get" ? T("{o} gelesen", {o:o}) : (m[1] === "set" ? T("{o} geändert", {o:o}) : T("{o} vorgeschlagen", {o:o}));
  }
  function renderChat(){
    var box = $("msgs"); box.innerHTML = ""; setTitle();
    var c = curChat();
    if(!c || !c.nachrichten.length){ box.innerHTML = emptyHtml(); return; }
    c.nachrichten.forEach(addMsg);
  }
  function setBusy(b){
    busy = b; $("send").disabled = b; $("stop").hidden = !b; $("compose").classList.toggle("busy", b);
    Array.prototype.forEach.call(root.querySelectorAll(".cq,[data-kind],#attach,#newChat,#chats"), function(x){ x.disabled = b; });
  }
  /* C-13: Auf dem Handy (grober Zeiger, keine Umschalttaste) macht Enter eine neue Zeile; gesendet wird mit dem Knopf */
  function touchInput(){ try{ return !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches); }catch(e){ return false; } }
  function hint(text, bad){ var h = $("hint"); h.textContent = text || (touchInput() ? T("Enter macht eine neue Zeile. Senden mit dem Knopf.") : T("Enter sendet, Umschalt+Enter macht eine neue Zeile.")); h.classList.toggle("bad", !!bad); }

  /* ---- Anbieter, Einwilligung, Notfall ---- */
  /* Baseline-Guthaben als Standard (21.11.): kein eigener Schlüssel, Cloud angemeldet, Konto freigeschaltet -> Guthaben automatisch wählen.
     Ein eigener Schlüssel oder ein eigener Endpunkt bleibt unangetastet. -> Serverstatus des Guthabens oder null */
  function cloudOk(){ try{ return !isArt && !!(BL.cloud && BL.cloud.available()); }catch(e){ return false; } }
  function cloudIn(){ try{ return cloudOk() && !!BL.cloud.state().loggedIn; }catch(e){ return false; } }
  function guthabenAus(){ try{ return localStorage.getItem("bl.coach.guthaben.aus") === "1"; }catch(e){ return false; } }   /* in den Einstellungen bewusst abgeschaltet */
  async function autoGuthaben(s){
    if(guthabenAus() || !cloudIn() || s.mock || s.keyless || s.configured || s.selected !== "anthropic" || s.hasKey) return null;
    var cst = null; try{ cst = await BL.cloud.coachStatus(); }catch(e){}
    if(cst && cst.enabled){ try{ await BL.config.save({ai:{provider:"baseline"}}); }catch(e){} }
    return cst;
  }
  async function refreshProvider(){
    var s = await BL.ai.status();
    var cst = await autoGuthaben(s);
    if(cst && cst.enabled) s = await BL.ai.status();
    $("provT").textContent = s.label;
    $("prov").className = "prov" + (s.provider ? "" : " bad");
    var bad = !s.configured, nc = s.configured && !s.consent, btn = $("unavailBtn"), ok = !(bad || nc);
    $("unavail").hidden = ok;
    /* eine Primäraktion je Ansicht: solange die Hinweiskarte ihren Knopf zeigt, ist „Senden“ zurückgenommen */
    $("send").classList.toggle("primary", ok); $("send").classList.toggle("ghost", !ok);
    /* Starter (Übergabe an Claude) nur ohne gewählten Anbieter mit eigener Hinweiskarte: beim Baseline-Guthaben (nicht angemeldet bzw. aus) zeigt der Coach
       seine Karte, und Senden darf die Frage nicht stillschweigend an eine Claude-Sitzung geben */
    /* Mit Baseline Cloud im Build führt der Coach zur Anmeldung (Guthaben) und gibt Fragen nicht still an die Claude-App weiter */
    var viaCloud = bad && cloudOk() && !guthabenAus() && s.selected === "anthropic" && !s.hasKey && !s.mock && (!cloudIn() || !!cst);
    launcher = bad && !viaCloud && s.reason !== "unavailable" && s.selected !== "baseline" && !isArt && !!(BL.handoff && BL.handoff.available());
    $("inp").placeholder = launcher ? T("Frag Claude …") : bad ? T("Erst KI einrichten") : T("Frag den Coach …");
    $("unavailAlt").hidden = true;
    root.querySelector(".wrap").setAttribute("data-ki", bad ? "no" : "ok");   /* ohne KI zeigt der leere Chat keine Chips (nur Begrüßung und die Karten) */
    if(viaCloud){
      var inn = cloudIn(), pend = false; try{ pend = !!BL.cloud.state().loginPending; }catch(e){}
      if(!inn){
        $("unavailH").textContent = T("Coach einschalten");
        $("unavailT").textContent = pend ? T("Anmeldung läuft. Schließe sie im Browser ab, danach geht es hier weiter.") : T("Melde dich einmal an. Danach beantwortet der Coach deine Fragen direkt hier, ohne eigenen Schlüssel.");
        btn.textContent = T("Anmelden"); btn.removeAttribute("data-goto"); btn.setAttribute("data-act", "cloudlogin"); btn.disabled = pend;
      } else {
        $("unavailH").textContent = T("Noch nicht freigeschaltet");
        $("unavailT").textContent = cst.reason === "not_allowed" ? T("Dein Konto hat noch keinen Zugang zum Coach-Guthaben. Du kannst einen eigenen Schlüssel eintragen.") : T("Das Coach-Guthaben ist gerade abgeschaltet. Du kannst einen eigenen Schlüssel eintragen.");
        btn.textContent = T("Eigenen Schlüssel eintragen"); btn.setAttribute("data-goto", "einstellungen:kicloud"); btn.removeAttribute("data-act"); btn.disabled = false;
      }
      $("inp").placeholder = T("Erst Coach einschalten");
      /* Andere Wege (Claude-App, eigener Schlüssel) bleiben erreichbar, aber klein */
      var hasHand = !!(BL.handoff && BL.handoff.available());
      $("unavailAlt").hidden = !hasHand && inn;
      $("unavailConnect").hidden = true; $("unavailShare").hidden = true;
      $("unavailClaude").hidden = !hasHand;
      $("unavailKey").hidden = inn && !!cst;
      return s;
    }
    btn.disabled = false; $("unavailClaude").hidden = true; $("unavailKey").hidden = false;
    if(bad && s.selected === "baseline"){
      /* Baseline-Guthaben gewählt, aber nicht nutzbar: nicht angemeldet bzw. auf dem Server aus oder nicht freigeschaltet */
      if(s.reason === "cloud_login"){
        $("unavailH").textContent = T("Anmeldung nötig");
        $("unavailT").textContent = T("Das Baseline-Guthaben ist gewählt, aber du bist nicht bei Baseline Cloud angemeldet.");
        btn.textContent = T("Zur Cloud"); btn.setAttribute("data-goto", "cloud"); btn.removeAttribute("data-act");
      } else {
        $("unavailH").textContent = T("Baseline-Guthaben nicht verfügbar");
        $("unavailT").textContent = T("Das Baseline-Guthaben ist auf dem Server nicht aktiviert oder für dieses Konto nicht freigeschaltet. Wähle in den Einstellungen einen anderen Anbieter.");
        btn.textContent = T("Zu den Einstellungen"); btn.setAttribute("data-goto", "einstellungen:kicloud"); btn.removeAttribute("data-act");
      }
    } else if(bad && s.reason === "unavailable"){
      /* Anbieter ohne Schlüssel (Artifact-Ziel) ist in dieser Ansicht nicht erreichbar: Seite neu laden hilft, die Einstellungen nicht */
      $("unavailH").textContent = T("KI nicht erreichbar");
      $("unavailT").textContent = s.hint || T("Die KI ist in dieser Ansicht nicht erreichbar.");
      btn.textContent = T("Seite neu laden"); btn.removeAttribute("data-goto"); btn.setAttribute("data-act", "reload");
    } else if(launcher){
      /* Standardweg ohne Schlüssel: Frage und (ohne Verbindung) eine Zusammenfassung der Daten gehen in eine Claude-Sitzung im eigenen Konto */
      var conn = BL.handoff.connected(), hasCloud = !!(BL.cloud && BL.cloud.available());
      $("unavailH").textContent = T("Mit Claude fragen");
      $("unavailT").textContent = conn ? T("cloud.hand.coach.conn") : T("Ohne Schlüssel: Die App kopiert deine Frage und eine Zusammenfassung deiner Daten und öffnet Claude in deinem eigenen Konto bei Anthropic.");
      btn.textContent = T("In Claude fragen"); btn.removeAttribute("data-goto"); btn.setAttribute("data-act", "claude");
      $("unavailAlt").hidden = false;
      var bc = $("unavailConnect"); bc.textContent = T("cloud.hand.connect.free"); bc.hidden = conn || !hasCloud;
      $("unavailShare").hidden = conn || !BL.handoff.canShare();
      if(!conn && !BL.handoff.ready()) BL.handoff.prepare().catch(function(){});
    } else if(bad){
      $("unavailH").textContent = T("KI einrichten");
      $("unavailT").textContent = T("Hinterlege deinen Anbieter und den Schlüssel bzw. den Endpunkt. Deine Daten bleiben auf dem Gerät, bis du einwilligst.");
      btn.textContent = T("Zu den Einstellungen"); btn.setAttribute("data-goto", "einstellungen:kicloud"); btn.removeAttribute("data-act");
    } else if(nc && s.selected === "baseline"){
      $("unavailH").textContent = T("Fast fertig");
      $("unavailT").textContent = T("Deine Fragen und passende Daten gehen für die Antwort über den Baseline-Server an Anthropic. Blutwerte, Injektionen, Einnahmen und Supplements bleiben dabei außen vor.");
      btn.textContent = T("Einverstanden, Coach starten"); btn.removeAttribute("data-goto"); btn.setAttribute("data-act", "consent");
    } else if(nc){
      $("unavailH").textContent = T("Einwilligung fehlt");
      $("unavailT").textContent = T("Für die KI fehlt noch deine Einwilligung zur Datenübermittlung.");
      btn.textContent = T("Einwilligung erteilen"); btn.removeAttribute("data-goto"); btn.setAttribute("data-act", "consent");
    }
    return s;
  }
  function showEmergency(sc){
    var el = $("emergency");
    if(!sc || !sc.emergency){ el.hidden = true; el.textContent = ""; return; }
    var n = G().numbers();
    el.innerHTML = sc.kind === "suizid"
      ? "<b>"+T("Du bist nicht allein.")+"</b> "+T("Wenn du an Suizid oder Selbstverletzung denkst: Ruf jetzt den Notruf {notruf} oder die {seelsorgeName} an: {x}.", {notruf: esc(n.notruf), seelsorgeName: esc(n.seelsorgeName), x: (n.seelsorge||[]).map(esc).join(" oder ")})
      : "<b>"+T("Mögliche Notlage.")+"</b> "+T("Bei akuten Beschwerden wie Brustschmerz, Atemnot, Bewusstlosigkeit oder starker Blutung wähle sofort den Notruf {notruf}. Ärztlicher Bereitschaftsdienst: {bereitschaftsdienst}.", {notruf: esc(n.notruf), bereitschaftsdienst: esc(n.bereitschaftsdienst)});
    el.hidden = false;
  }

  /* ---- Anhänge ---- */
  function renderAtts(){
    /* „Einlesen als“ erscheint erst mit Anhang; ohne Anhang gilt keine Import-Art; ein Chip kann sie vor dem Anhängen vorwählen */
    if(atts.length && pendKind){ impKind = pendKind; pendKind = ""; }
    if(!atts.length) impKind = "";
    $("kinds").hidden = !atts.length; markKinds();
    $("atts").innerHTML = atts.map(function(a, i){
      return '<span class="chip att">'+esc(a.name)+' <button type="button" class="x" data-act="attdel" data-i="'+i+'" aria-label="'+T("Anhang {name} entfernen", {name: esc(a.name)})+'">'+T("Entfernen")+"</button></span>";
    }).join("");
  }
  async function normAtt(f){
    var lim = G().limits(), mime = f.mime || (f.file && f.file.type) || "", name = f.name || (f.file && f.file.name) || T("Datei");
    if(/^image\//.test(mime) || /\.(jpe?g|png|webp|gif|heic)$/i.test(name)){
      if(!(await BL.ai.supports("images"))) throw new Error(name+": "+BL.ai.humanError({code:"images_unavailable"}));
      var isrc = f.file ? f.file : {base64:f.base64, mime:mime || "image/jpeg"}, p = await BL.ai.prepImage(isrc);
      if(BL.storeBackend() === "artifact"){
        /* Dokumentgrenze der Datenbank (256 KiB je Dokument): zu große Fotos stufenweise weiter verkleinern, bevor sie gespeichert werden */
        var edge = 900, qual = 0.7;
        for(var k = 0; k < 4 && p.base64.length > 190000; k++){ p = await BL.ai.prepImage(isrc, {maxEdge:edge, quality:qual}); edge = Math.round(edge * 0.8); qual = Math.max(0.45, qual - 0.08); }
      }
      return {name:name, mime:p.mime, size:p.bytes, base64:p.base64, kind:"image"};
    }
    if(mime === "application/pdf" || /\.pdf$/i.test(name)){
      if(!(await BL.ai.supports("pdf"))) throw new Error(name+": "+BL.ai.humanError({code:"pdf_unsupported"}));
      var b64 = f.base64 || await BL.ai.blobToBase64(f.file), bytes = Math.round(b64.length * 0.75);
      if(bytes > lim.pdfMaxBytes) throw new Error(T("{name}: PDF ist größer als 20 MB.", {name: name}));
      return {name:name, mime:"application/pdf", size:bytes, base64:b64, kind:"pdf"};
    }
    if(/^text\//.test(mime) || /\.(txt|csv|json|md)$/i.test(name)){
      var text = f.file ? await f.file.text() : new TextDecoder().decode(Uint8Array.from(atob(f.base64), function(c){ return c.charCodeAt(0); }));
      var voll = text.length;
      if(voll > lim.fileTextBytes) text = text.slice(0, lim.fileTextBytes);
      /* C4-E10: voll = ursprüngliche Länge, nur bei gekürzter Datei (für den Hinweis an Nutzer und Modell) */
      return Object.assign({name:name, mime:"text/plain", size:text.length, text:text, kind:"text"}, voll > text.length ? {voll:voll} : {});
    }
    throw new Error(T("{name}: Dateityp wird nicht unterstützt (PDF, Fotos und Textdateien gehen).", {name: name}));
  }
  async function addFiles(list){
    var lim = G().limits(), notes = [];
    for(var i = 0; i < list.length; i++){
      if(atts.length >= lim.filesPerMessage){ notes.push(T("Höchstens {filesPerMessage} Dateien je Nachricht.", {filesPerMessage: lim.filesPerMessage})); break; }
      try{
        var na = await normAtt(list[i]);
        atts.push(na);
        if(na.voll) notes.push(T("{name}: Die Datei ist zu lang. Der Coach bekommt nur die ersten {n} Zeichen.", {name: na.name, n: BL.i18n && BL.i18n.num ? BL.i18n.num(na.text.length, {d: 0}) : na.text.length}));
      }catch(e){ notes.push((e && e.message) || String(e)); }
    }
    renderAtts();
    hint(notes.join(" "), notes.length > 0);
  }
  async function pickFiles(){
    if(BL.files && typeof BL.files.pickFiles === "function"){
      try{ await addFiles(await BL.files.pickFiles({types:["application/pdf","image/*","text/*"], multiple:true})); return; }catch(e){ hint(BL.ai.humanError(e) || T("Auswahl abgebrochen"), true); return; }
    }
    $("fileIn").click();
  }
  async function takePhoto(){
    if(BL.files && typeof BL.files.takePhoto === "function"){
      try{ var p = await BL.files.takePhoto(); if(p) await addFiles([{name:p.name || "foto.jpg", mime:p.mime || "image/jpeg", base64:p.base64}]); return; }catch(e){ hint((e && e.message) || T("Kamera nicht verfügbar"), true); return; }
    }
    $("camIn").click();
  }
  async function pickGallery(){
    if(BL.files && typeof BL.files.pickImages === "function"){
      try{ await addFiles((await BL.files.pickImages({limit:G().limits().filesPerMessage})).map(function(x){ return {name:x.name, mime:x.mime, base64:x.base64}; })); return; }catch(e){ hint((e && e.message) || T("Auswahl abgebrochen"), true); return; }
    }
    $("fileIn").click();
  }

  /* ---- Sheets: BL.ui.sheet (Kopf, Schließen, Escape, Hintergrund, Android-Zurück); ein offenes Blatt wird beim nächsten Öffnen wiederverwendet ---- */
  function focusIn(body){ var f = body.querySelector("button,input,select,textarea"); if(f){ try{ f.focus({preventScroll: true}); }catch(e){} } }
  function openSheet(title, html, id){
    var h = curSheet;
    if(h && !h.closed){
      h.setTitle(title); h.body.innerHTML = html; h.sid = id; focusIn(h.body);
      return h;
    }
    h = curSheet = BL.ui.sheet(root, {title: title, html: html, cls: "co-sheet", onClose: function(x){ if(curSheet === x) curSheet = null; }, bind: function(body, hh){
      var x = hh.el.querySelector(".sheet-x"); if(x) x.setAttribute("data-act", "close");
      /* Escape im Umbenennen-Feld bricht nur das Umbenennen ab (Blatt bleibt); BL.ui.sheet würde sonst das ganze Blatt schließen */
      body.addEventListener("keydown", function(e){
        if(e.key === "Escape" && e.target && e.target.id === "renIn"){ e.preventDefault(); e.stopPropagation(); chatsSheet(); }
      });
    }});
    h.sid = id;
    return h;
  }
  function closeSheet(){ var h = curSheet; curSheet = null; if(h && !h.closed) h.close(); }
  function chatsSheet(editId, errMsg){
    var list = chatList();
    var h = "";
    if(errMsg) h += '<div class="err" role="alert">'+esc(errMsg)+'</div>';
    h += '<div class="list">';
    if(!list.length) h += '<div class="empty">'+T("Noch keine Chats.")+"</div>";
    list.forEach(function(c){
      var d = new Date(c.geaendert||0).toLocaleDateString("de-DE", {day:"2-digit", month:"2-digit", year:"numeric"});
      if(c.id === editId){
        h += '<div class="item editing"><div class="field ren"><label for="renIn">'+T("Neuer Name des Chats")+'</label><input id="renIn" class="input" type="text" maxlength="'+TITLE_MAX+'" value="'+esc(c.titel)+'" data-chat="'+esc(c.id)+'" autocomplete="off"></div><span class="iacts"><button class="btn primary sm" type="button" data-act="chatrensave" data-chat="'+esc(c.id)+'">'+T("Speichern")+'</button><button class="btn ghost sm" type="button" data-act="chatrencancel">'+T("Abbrechen")+"</button></span></div>";
        return;
      }
      h += '<div class="item'+(c.id===cur?' cur':'')+'"><button class="chatsel" type="button" data-chat="'+esc(c.id)+'"><span class="l"><b>'+esc(c.titel)+"</b><span>"+T("{d} · {length} Nachrichten", {d: esc(d), length: c.nachrichten.length})+'</span></span></button><span class="iacts"><button class="btn ghost sm" type="button" data-act="chatren" data-chat="'+esc(c.id)+'" aria-label="'+T("Chat {titel} umbenennen", {titel: esc(c.titel)})+'">'+T("Umbenennen")+'</button><button class="btn danger sm" type="button" data-act="chatdel" data-chat="'+esc(c.id)+'">'+T("Löschen")+"</button></span></div>";
    });
    h += '</div><button class="btn primary wide" type="button" data-act="chatnew">'+T("Neuer Chat")+"</button>";
    openSheet(T("Chats"), h, "chats");
    if(editId){ var ri = $("renIn"); if(ri){ ri.focus(); ri.select(); } }
  }
  /** Chat umbenennen: Leerzeichen zusammenfassen, 1–TITLE_MAX Zeichen; ändert weder Reihenfolge (geaendert) noch Nachrichten */
  async function renameChat(id, name){
    var c = chats[id]; if(!c) return {ok:false, fehler:T("Chat nicht gefunden.")};
    var t = String(name||"").replace(/\s+/g, " ").trim().slice(0, TITLE_MAX);
    if(!t) return {ok:false, fehler:T("Der Name darf nicht leer sein.")};
    var s = await dbReady(); if(!s) return {ok:false, fehler:T("Datenbank nicht verfügbar.")};
    c.titel = t; c.titelManuell = true;
    var ref = s.doc("coach_chats/"+id), ex = await ref.get();
    if(ex && ex.exists) await ref.update({titel:t, titelManuell:true}); else await ref.set(copy(c));
    if(id === cur) setTitle();
    return {ok:true};
  }
  function attachSheet(){
    openSheet(T("Anhang"), '<div class="list"><button class="item" type="button" data-act="pick"><span class="l"><b>'+T("Datei oder PDF wählen")+"</b><span>"+T("Befund, Etikett, Bon, Plan")+'</span></span></button><button class="item" type="button" data-act="photo"><span class="l"><b>'+T("Foto aufnehmen")+"</b><span>"+T("Kamera")+'</span></span></button><button class="item" type="button" data-act="gallery"><span class="l"><b>'+T("Aus Galerie")+"</b><span>"+T("bis zu 6 Bilder")+"</span></span></button></div>", "attach");
  }
  async function deleteChat(id){
    var s = await dbReady(); if(!s) return;
    try{
      var fs = await s.collection("coach_files").where("chat", "==", id).get();
      await Promise.all(fs.docs.map(function(d){ return s.doc("coach_files/"+d.id).delete(); }));
      var ps = await s.collection("coach_vorschlaege").where("chat", "==", id).get();
      await Promise.all(ps.docs.map(function(d){ return s.doc("coach_vorschlaege/"+d.id).delete(); }));
    }catch(e){}
    await s.doc("coach_chats/"+id).delete();
    delete chats[id];
    if(cur === id){ var n = chatList()[0]; setCur(n ? n.id : ""); renderChat(); }
  }

  /* ---- Vorschlagskarten ---- */
  var STAMP = {offen:"Vorschlag", uebernommen:"Übernommen", verworfen:"Verworfen", eingetragen:"Eingetragen", rueckgaengig:"Rückgängig gemacht"};
  function stampText(st){ return tr("coach.stamp."+st, null, STAMP[st] || st); }
  var undoErr = {};      /* Meldung je Karte, wenn „Rückgängig“ nicht ging (Konflikt, abgelaufen, neuerer Eintrag) */
  function hm(t){ var d = new Date(t); return ("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2); }
  async function attachCard(host, id){
    var holder = document.createElement("div"); holder.setAttribute("data-pholder", id); host.appendChild(holder);
    await paintCard(holder, id);
    scrollDown();
  }
  async function paintCard(holder, id){
    var d = await G().proposals.get(id);
    if(!d){ holder.innerHTML = '<div class="note">'+T("Dieser Vorschlag existiert nicht mehr.")+"</div>"; return; }
    if(d.preview && d.preview.import && d.preview.import.kind === "werte" && !markerOpts){ try{ markerOpts = await BL.importer.markerOptions(); }catch(e){ markerOpts = []; } }
    holder.innerHTML = cardHtml(d);
  }
  function repaint(id){ Array.prototype.forEach.call(root.querySelectorAll('[data-pholder="'+id+'"]'), function(h){ paintCard(h, id); }); }
  function statusPill(r){
    var cls = {neu:"ok", dublette:"due", vorgeschlagen:"due", unklar:"bad", fehler:"bad"}[r._status] || "", txt = {neu:T("neu"), dublette:T("Dublette"), vorgeschlagen:T("vorgeschlagen"), unklar:T("unklar"), fehler:T("Fehler")}[r._status] || r._status;
    return '<span class="pill '+cls+'">'+esc(txt)+'</span>';
  }
  function rowNote(kind, r){
    var n = [];
    if(r._rechenweg) n.push(r._rechenweg);
    if(r._fehler) n.push(r._fehler);
    if(r._diff && r._diff.length) n.push(r._diff.join("; "));
    if(r._aliasTreffer) n.push(tr("rcpt.co.gemerkt", {name: r.lebensmittel_ref}, "gemerkt: {name}"));
    else if(r._refVorschlag) n.push(T("Zuordnung zu „{lebensmittel_ref}“ vorgeschlagen", {lebensmittel_ref: r.lebensmittel_ref}));
    if(kind === "einkaeufe" && r._basisVorschlag && !r.lebensmittel_ref){
      n.push(tr(r._basisUebernehmen ? "rcpt.co.basis.an" : "rcpt.co.basis", {name: r._basisVorschlag.name, pct: Math.round((r._basisVorschlag.score||0)*100)}, r._basisUebernehmen ? "Basis: {name}, {pct} % – Nährwerte werden übernommen" : "Basis: {name}, {pct} %"));
    }
    if(r._vorschlag) n.push(T("Im Befund: „{original}“ – Vorschlag: „{name}“ (Ähnlichkeit {score} %). Bitte prüfen und bestätigen.", {original: r._vorschlag.original, name: r._vorschlag.name, score: Math.round((r._vorschlag.score||0)*100)}));
    if(r._neuMarker) n.push(T("legt Marker „{name}“ ({unit}) neu an", {name: r._neuMarker.name, unit: r._neuMarker.unit}));
    return n.length ? '<div class="note">'+esc(n.join(" · "))+'</div>' : "";
  }
  function cellHtml(d, kind, r, c, open){
    var v = r[c.k];
    if(open && kind === "werte" && c.pick && r._status === "vorgeschlagen" && r.marker){
      /* Vorschlag: Auswahl mit vorbelegter Option; Wechsel der Option ordnet sofort neu zu, „Übernehmen“ bestätigt den Vorschlag */
      var vo = '<select class="input cell" data-edit="marker" data-pid="'+esc(d.id)+'" data-i="'+r._idx+'" aria-label="'+T("Marker für {markerName} bestätigen oder ändern", {markerName: esc(r.markerName||T("Zeile"))})+'"><option value="'+esc(r.marker)+'" selected>'+T("{x} (Vorschlag)", {x: esc(r._vorschlag ? r._vorschlag.name : r.marker)})+"</option>";
      (markerOpts||[]).forEach(function(m){ if(m.id !== r.marker) vo += '<option value="'+esc(m.id)+'">'+esc(m.name)+' ('+esc(m.unit)+')</option>'; });
      return ""+vo+'<option value="__neu__">'+T("Neu anlegen …")+"</option></select>";
    }
    if(open && kind === "werte" && c.pick && r._status === "unklar" && !r.marker){
      var o = '<select class="input cell" data-edit="marker" data-pid="'+esc(d.id)+'" data-i="'+r._idx+'" aria-label="'+T("Marker für {markerName} wählen", {markerName: esc(r.markerName||T("Zeile"))})+'"><option value="">'+T("{markerName} – wählen", {markerName: esc(r.markerName||T("– wählen –"))})+"</option>";
      (markerOpts||[]).forEach(function(m){ o += '<option value="'+esc(m.id)+'">'+esc(m.name)+' ('+esc(m.unit)+')</option>'; });
      return ""+o+'<option value="__neu__">'+T("Neu anlegen …")+"</option></select>";
    }
    if(open && kind === "werte" && c.k === "einheit" && r._status === "unklar" && r.marker)
      return '<input class="input cell" value="'+esc(v)+'" data-edit="einheit" data-pid="'+esc(d.id)+'" data-i="'+r._idx+'" aria-label="'+T("Einheit")+'">';
    if(c.inci){
      /* Pflege-Etikett: „n Inhaltsstoffe“, die Liste klappt auf; nur abgelesen, keine Bewertung */
      var n = r.inciN == null ? 0 : r.inciN;
      return n ? '<details class="inci"><summary style="min-height:48px;display:flex;align-items:center;cursor:pointer">'+esc(tr("pfimp.inci.n", {n: n}, n + " Inhaltsstoffe"))+'</summary><p class="small">'+esc((r.inci||[]).join(", "))+'</p></details>' : esc(tr("pfimp.inci.keine", null, "keine erkannt"));
    }
    if(open && (c.num || c.text) && r._status !== "fehler" && !(kind === "werte" && r._status === "unklar" && v == null))
      return '<input class="input cell" '+(c.num?'inputmode="decimal" ':'')+'value="'+esc(v == null ? "" : v)+'" data-edit="'+esc(c.k)+'" data-pid="'+esc(d.id)+'" data-i="'+r._idx+'" aria-label="'+esc(c.l)+'">';
    return esc(v == null ? "" : (c.k === "wert" ? (r.q||"")+v : v));
  }
  function importHtml(d, imp, open){
    var kind = imp.kind, cols = BL.importer.columns(kind), rv = imp.rows || [], h = "";
    if(rv.length > 1) h += '<div class="impc" data-count="1">'+esc(BL.importer.countText(imp.zaehler||{}))+'</div>';
    (imp.warnungen||[]).forEach(function(w){ h += '<div class="note">'+esc(w)+'</div>'; });
    if(kind === "trainingsplan"){
      var r0 = rv[0] || {};
      h += r0._fehler ? '<div class="err">'+esc(r0._fehler)+'</div>' : '<ul class="plines">'+(r0.zeilen||[]).map(function(z){ return '<li>'+esc(z)+'</li>'; }).join("")+'</ul>';
      return h;
    }
    h += '<div class="tbl"><table class="table imp"><thead><tr>'+cols.map(function(c){ return '<th'+(c.num?' class="n"':'')+'>'+esc(c.l)+'</th>'; }).join("")+"<th>"+T("Status")+"</th>"+(open?'<th></th>':'')+"</tr></thead><tbody>";
    rv.forEach(function(r){
      h += '<tr class="st-'+esc(r._status)+'" data-row="'+r._idx+'">';
      cols.forEach(function(c){ h += '<td'+(c.num?' class="n"':'')+'>'+cellHtml(d, kind, r, c, open)+'</td>'; });
      h += '<td>'+statusPill(r)+rowNote(kind, r)+'</td>';
      if(open){
        var a = '<button class="btn ghost sm" type="button" data-act="rowdel" data-pid="'+esc(d.id)+'" data-i="'+r._idx+'" aria-label="'+T("Zeile entfernen")+'">'+T("Entfernen")+"</button>";
        if(r._status === "vorgeschlagen"){
          a = '<button class="btn primary sm" type="button" data-act="rowaccept" data-pid="'+esc(d.id)+'" data-i="'+r._idx+'" aria-label="'+T("Vorschlag {x} übernehmen", {x: esc(r._vorschlag ? r._vorschlag.name : "")})+'">'+T("Passt")+"</button> "+a;
        }
        if(kind === "einkaeufe" && r._status === "neu" && r._basisVorschlag && !r.lebensmittel_ref){
          a = '<button class="btn '+(r._basisUebernehmen ? "ghost" : "primary")+' sm" type="button" data-act="rowbasis" data-v="'+(r._basisUebernehmen ? "0" : "1")+'" data-pid="'+esc(d.id)+'" data-i="'+r._idx+'" aria-pressed="'+(r._basisUebernehmen ? "true" : "false")+'" aria-label="'+esc(tr("rcpt.co.basis.aria", {name: r._basisVorschlag.name}, "Nährwerte aus der Basis übernehmen: {name}"))+'">'+esc(tr(r._basisUebernehmen ? "rcpt.co.basis.aus" : "rcpt.co.basis.knopf", null, r._basisUebernehmen ? "Nicht übernehmen" : "Nährwerte übernehmen"))+"</button> "+a;
        }
        if(r._status === "dublette"){
          var upd = kind === "sp_items" || kind === "lebensmittel" || kind === "pf_produkte";
          var lab = upd ? T("Aktualisieren") : T("Trotzdem");
          a = '<button class="btn ghost sm" type="button" data-act="rowmode" data-mode="'+(upd ? "ueberschreiben" : "trotzdem")+'" data-pid="'+esc(d.id)+'" data-i="'+r._idx+'">'+lab+'</button> '+a;
        }
        h += '<td class="ra">'+a+'</td>';
      }
      h += '</tr>';
    });
    return h+'</tbody></table></div>';
  }
  /** Klartext statt Werkzeug-JSON: „1 Eintrag gespeichert“ */
  function resultText(d){
    var o = null; try{ o = JSON.parse(d.ergebnis); }catch(e){}
    if(o && typeof o === "object"){
      if(o.geschrieben != null){
        var n = +o.geschrieben || 0, sk = +o.uebersprungen || 0;
        return (n === 1 ? T("1 Eintrag gespeichert") : T("{n} Einträge gespeichert", {n:n})) + (sk ? " · " + T("{n} übersprungen", {n:sk}) : "");
      }
      if(o.hinweis) return String(o.hinweis).slice(0, 300);
      return T("Gespeichert.");
    }
    var t = String(d.ergebnis || "");
    return /^\s*[\[{]/.test(t) ? T("Gespeichert.") : t.slice(0, 300);
  }
  /** Titel ohne Zähler-Klammer bei einer Zeile: „Import: Lebensmittel (Nährwerte) (1 neu)“ -> „Import: Lebensmittel (Nährwerte)“ */
  function cardTitle(pv, d){
    var t = String(pv.titel || d.tool), imp = pv.import;
    if(imp && (imp.rows||[]).length <= 1) t = t.replace(/\s*\((?:\d+ (?:neu|Dublette|Dubletten|vorgeschlagen|unklar|Fehler)(?: · )?)+\)\s*$/, "");
    return t;
  }
  function cardHtml(d){
    var pv = d.preview || {}, imp = pv.import, open = d.status === "offen";
    var h = '<div class="card sm prop" data-pid="'+esc(d.id)+'" data-status="'+esc(d.status)+'" data-tool="'+esc(d.tool)+'">';
    h += '<div class="phead"><span class="stamp '+(d.status==="uebernommen"||d.status==="eingetragen"?"k-mint":d.status==="verworfen"||d.status==="rueckgaengig"?"k-coral":"k-amber")+'">'+esc(stampText(d.status))+'</span><b>'+esc(cardTitle(pv, d))+'</b><span class="pid">#'+esc(d.id)+'</span></div>';
    if(imp) h += importHtml(d, imp, open);
    else h += '<ul class="plines">'+(pv.zeilen||[]).map(function(z){ return '<li>'+esc(z)+'</li>'; }).join("")+'</ul>';
    if(d.letzterFehler && open) h += '<div class="err" role="alert">'+esc(d.letzterFehler)+'</div>';
    if(d.status === "uebernommen" && d.ergebnis) h += '<div class="note res">'+esc(resultText(d))+'</div>';
    if(d.status === "eingetragen"){
      if(undoErr[d.id]) h += '<div class="err" role="alert">'+esc(undoErr[d.id].text)+'</div>';
      if((d.bis || 0) > Date.now() && d.vorher){
        var arm = undoErr[d.id] && undoErr[d.id].konflikt;
        h += '<div class="pacts undo"><button class="btn ghost sm'+(arm ? " danger arm" : "")+'" type="button" data-act="undo" data-pid="'+esc(d.id)+'"'+(arm ? ' data-force="1"' : '')+'>'+
          esc(arm ? tr("coach.undo.trotzdem", null, "Seit dem Eintrag geändert – trotzdem zurücksetzen?") : tr("coach.undo", null, "Rückgängig"))+'</button>'+
          '<span class="note undo-note">'+esc(tr("coach.undo.bis", {t:hm(d.bis)}, "bis {t} Uhr möglich"))+'</span></div>';
      } else h += '<div class="note">'+esc(tr("coach.undo.vorbei", null, "Eingetragen. Rückgängig machen ist nicht mehr möglich (24 Stunden vorbei)."))+'</div>';
    }
    if(d.status === "rueckgaengig") h += '<div class="note">'+esc(tr("coach.undo.gemacht", {t:hm(d.rueckgaengig_t || Date.now())}, "Rückgängig gemacht um {t} Uhr. Der Zustand davor ist wiederhergestellt."))+'</div>';
    if(open){
      var n = imp && imp.zaehler ? imp.rows.filter(function(r){ return r._status === "neu"; }).length : 0;
      var label = imp ? (n ? T("{n} übernehmen", {n: n}) : T("Nichts zu übernehmen")) : T("Übernehmen");
      h += '<div class="pacts"><button class="btn primary sm" type="button" data-act="apply" data-pid="'+esc(d.id)+'"'+(imp && !n ? " disabled" : "")+">"+esc(label)+'</button><button class="btn ghost sm" type="button" data-act="discard" data-pid="'+esc(d.id)+'">'+T("Verwerfen")+"</button>"+(imp ? "" : '<button class="btn ghost sm" type="button" data-act="pedit" data-pid="'+esc(d.id)+'">'+T("Bearbeiten")+"</button>")+"</div>";
    }
    return h+'</div>';
  }
  async function doApply(pid){
    var d0 = await G().proposals.get(pid), viaCloud = !!(d0 && d0.herkunft === "cloud" && BL.cloud && BL.cloud.proposals);
    var r = viaCloud ? await BL.cloud.proposals.apply(pid) : await G().proposals.apply(pid);   /* Vorschläge aus der Cloud melden ihren Status an den Server */
    repaint(pid);
    if(!r.ok || viaCloud){ return; }
    var res = r.text || ""; if(res.length > 700) res = res.slice(0, 700)+"…";
    var msg = T("Bestätigt: Vorschlag #{pid} übernommen.{x}", {pid: pid, x: res ? " "+T("Ergebnis: {res}", {res: res}) : ""});
    if(busy) followQ.push(msg); else send(msg, {auto:true, anzeige:T("Vorschlag übernommen")});
  }
  /** Direkt eingetragenen Eintrag zurücknehmen; bei späterer Änderung zweistufig (zweiter Tipp = trotzdem) */
  async function doUndo(pid, force){
    var r = await G().proposals.undo(pid, {force:!!force});
    if(r.ok){ delete undoErr[pid]; repaint(pid); }
    else {
      undoErr[pid] = {text: r.fehler || tr("coach.undo.fehler", null, "Rückgängig machen war nicht möglich."), konflikt: !!r.konflikt};
      repaint(pid);
      return;
    }
    var msg = T("Hinweis: Eintrag #{pid} wurde rückgängig gemacht.", {pid: pid});
    if(busy) followQ.push(msg); else send(msg, {auto:true, anzeige:T("Eintrag rückgängig gemacht")});
  }
  async function editImport(pid, idx, field, value){
    var d = await G().proposals.get(pid); if(!d || d.status !== "offen") return;
    var imp = d.preview.import, vr = (imp.rows||[]).filter(function(r){ return r._idx === idx; })[0];
    var raws = (d.input.rows||[]).slice();
    raws[idx] = BL.importer.editRaw(imp.kind, raws[idx], vr, field, value);
    await G().proposals.edit(pid, Object.assign({}, d.input, {rows:raws}));
    repaint(pid);
  }
  /** Zuordnungsvorschlag bestätigen: die vorbelegte Marker-ID wird fest in die Zeile geschrieben, danach wird neu geprüft (Dublette, Umrechnung) */
  async function acceptSuggestion(pid, idx){
    var d = await G().proposals.get(pid); if(!d || d.status !== "offen") return;
    var vr = ((d.preview.import || {}).rows||[]).filter(function(r){ return r._idx === idx; })[0];
    if(vr && vr.marker) await editImport(pid, idx, "marker", vr.marker);
  }
  async function removeRow(pid, idx){
    var d = await G().proposals.get(pid); if(!d || d.status !== "offen") return;
    var raws = (d.input.rows||[]).slice(); raws.splice(idx, 1);
    if(!raws.length){ await G().proposals.discard(pid); repaint(pid); return; }
    await G().proposals.edit(pid, Object.assign({}, d.input, {rows:raws}));
    repaint(pid);
  }
  async function setRowMode(pid, idx, mode){
    var d = await G().proposals.get(pid); if(!d || d.status !== "offen") return;
    var raws = (d.input.rows||[]).slice(); raws[idx] = BL.importer.setMode(raws[idx], mode);
    await G().proposals.edit(pid, Object.assign({}, d.input, {rows:raws}));
    repaint(pid);
  }
  function newMarkerSheet(pid, idx, name){
    openSheet(T("Neuen Marker anlegen"),
      '<div class="field"><label for="nmName">'+T("Name")+'</label><input id="nmName" class="input" value="'+esc(name||"")+'" maxlength="60"></div><div class="field"><label for="nmUnit">'+T("Einheit")+'</label><input id="nmUnit" class="input" maxlength="20" placeholder="z. B. mg/dl"></div><div class="field"><label for="nmCat">'+T("Kategorie")+'</label><input id="nmCat" class="input" maxlength="40" value="Sonstiges"></div><div class="field"><label for="nmLo">'+T("Referenz von (optional)")+'</label><input id="nmLo" class="input" inputmode="decimal"></div><div class="field"><label for="nmHi">'+T("Referenz bis (optional)")+'</label><input id="nmHi" class="input" inputmode="decimal"></div><div class="err" id="nmErr" hidden></div><button class="btn primary wide" type="button" data-act="nmsave" data-pid="'+esc(pid)+'" data-i="'+idx+'">'+T("Anlegen und zuordnen")+"</button>", "newmarker");
  }
  function planEditSheet(d){
    openSheet(T("Vorschlag bearbeiten"),
      '<p class="note">'+T("Die Eingabe des Werkzeugs als JSON. Nach dem Speichern wird die Vorschau neu berechnet.")+'</p><textarea id="pjson" class="input mono" rows="14" spellcheck="false" aria-label="'+T("Eingabe als JSON")+'">'+esc(JSON.stringify(d.input, null, 2))+'</textarea><div class="err" id="pErr" hidden></div><button class="btn primary wide" type="button" data-act="psave" data-pid="'+esc(d.id)+'">'+T("Speichern")+"</button>", "pedit");
  }

  /* ---- Nachrichten an das Modell aufbauen ---- */
  var buildFiles = 0;   /* Anzahl der in buildMessages eingebetteten Dateiblöcke (Textdateien eingeschlossen) */
  async function fileBlocks(b){
    var s = await dbReady(), snap = null;
    try{ snap = await s.doc("coach_files/"+b.file_id).get(); }catch(e){}
    if(!snap || !snap.exists) return [{type:"text", text:"[Anhang: "+(b.name||"Datei")+" – nicht mehr verfügbar]"}];
    var f = snap.data(), frame = {type:"text", text:G().wrapFile(f.name, f.mime)};
    buildFiles++;   /* jeder Anhang, egal welcher Typ, setzt das Dateiflag für die Leitplanken (Schreibsperre, Datei-Hinweis) */
    if(f.kind === "image") return [frame, {type:"image", source:{type:"base64", media_type:f.mime || "image/jpeg", data:f.data}}];
    if(f.kind === "pdf") return [frame, {type:"document", source:{type:"base64", media_type:"application/pdf", data:f.data}, title:String(f.name||"").slice(0, 120)}];
    /* Textdatei: Rahmen und Inhalt in einem Block, Inhalt zwischen Markern als Daten gekennzeichnet */
    return [{type:"text", text:G().wrapFileText(f.name, f.mime, f.text || "", f.voll)}];
  }
  async function propLines(m){
    var out = [];
    for(var i = 0; i < (m.vorschlaege||[]).length; i++){
      var d = await G().proposals.get(m.vorschlaege[i]); if(!d) continue;
      if(d.status === "eingetragen" || d.status === "rueckgaengig") out.push("[Eintrag #"+d.id+" ("+d.tool+"): "+(d.status === "rueckgaengig" ? "vom Nutzer rückgängig gemacht" : "direkt gespeichert")+"]");
      else out.push("[Vorschlag #"+d.id+" ("+d.tool+"): "+(d.status === "uebernommen" ? "vom Nutzer übernommen" : d.status === "verworfen" ? "vom Nutzer verworfen" : "wartet auf Bestätigung")+"]");
    }
    return out.join("\n");
  }
  async function buildMessages(c){
    var lim = G().limits(), items = [];
    buildFiles = 0;
    c.nachrichten.forEach(function(m){
      if(m.error || (m.role !== "user" && m.role !== "assistant")) return;
      if(!m.content && !(m.bloecke && m.bloecke.length)) return;
      var last = items[items.length-1];
      if(last && last.role === m.role) last.parts.push(m); else items.push({role:m.role, parts:[m]});
    });
    items = items.slice(-(lim.historyTurns || 20));
    while(items.length && items[0].role !== "user") items.shift();
    var userIdx = []; items.forEach(function(it, i){ if(it.role === "user") userIdx.push(i); });
    var inl = {}; userIdx.slice(-(lim.filesAsBlocks || 3)).forEach(function(i){ inl[i] = true; });
    var out = [];
    for(var i = 0; i < items.length; i++){
      var it = items[i];
      if(it.role === "assistant"){
        var at = [];
        for(var k = 0; k < it.parts.length; k++){ var pl = await propLines(it.parts[k]); at.push((it.parts[k].content||"") + (pl ? "\n"+pl : "")); }
        out.push({role:"assistant", content:at.join("\n\n").trim() || "(leer)"}); continue;
      }
      var blocks = [], texts = [];
      for(var p = 0; p < it.parts.length; p++){
        var m = it.parts[p];
        for(var j = 0; j < (m.bloecke||[]).length; j++){
          if(inl[i]) blocks = blocks.concat(await fileBlocks(m.bloecke[j]));
          else texts.push("[Anhang: "+(m.bloecke[j].name||"Datei")+" – aus früherer Nachricht, nicht mehr im Kontext]");
        }
        if(m.content) texts.push(m.content);
      }
      var tx = texts.join("\n\n") || "(kein Text)";
      out.push({role:"user", content:blocks.length ? blocks.concat([{type:"text", text:tx}]) : tx});
    }
    return out;
  }

  /* ---- Senden ---- */
  async function send(text, opt){
    opt = opt || {};
    text = String(text||"").trim();
    var files = opt.auto ? [] : atts.slice();
    if((!text && !files.length) || busy) return;
    if(!premiumOk(impKind || files.length ? "coach_import" : "coach")) return;
    var st = await refreshProvider();
    if(!st.configured){
      if(launcher){ if(!opt.auto) handoff("claude", text); return; }
      hint(T("KI nicht eingerichtet – siehe Hinweis oben."), true); return;
    }
    var sc = G().scan(text); showEmergency(sc);
    if(!st.consent){
      var ok = await G().consent.ensure(st.selected);
      st = await refreshProvider();
      if(!ok){ hint(T("Ohne Einwilligung bleibt die KI aus."), true); return; }
    }
    hint("");
    var s = await dbReady();
    if(!s){ hint(T("Datenbank nicht verfügbar – Chat kann nicht gespeichert werden."), true); return; }
    var c = curChat();
    if(!c){ c = mkChat(text || (files[0] && files[0].name)); setCur(c.id); }
    else if(!c.nachrichten.length && !c.titelManuell) c.titel = titleOf(text || (files[0] && files[0].name));
    var kind = impKind, fileDocs = [];
    for(var i = 0; i < files.length; i++){
      var a = files[i], fid = "f"+Date.now().toString(36)+G().id().slice(0,3)+i;
      var fd = {id:fid, chat:c.id, name:a.name, mime:a.mime, size:a.size||0, kind:a.kind, t:Date.now()};
      if(a.kind === "text"){ fd.text = a.text; if(a.voll) fd.voll = a.voll; } else fd.data = a.base64;
      /* Dokumentgrenze der Datenbank (Artifact: 256 KiB je Dokument): ein zu großer Anhang bricht das Senden mit klarer Meldung ab */
      try{ await s.doc("coach_files/"+fid).set(fd); }
      catch(e){ hint(T("Anhang „{name}“ konnte nicht gespeichert werden ({e}). Wähle eine kleinere Datei.", {name: a.name, e: (e && (e.message || e.code)) || T("Fehler")}), true); setBusy(false); return; }
      fileDocs.push({file_id:fid, name:a.name, mime:a.mime});
    }
    var um = {role:"user", content:text, t:Date.now()};
    if(fileDocs.length) um.bloecke = fileDocs;
    if(opt.auto){ um.auto = true; if(opt.anzeige) um.anzeige = opt.anzeige; }
    if(kind) um.import = kind;
    c.nachrichten.push(um);
    c.provider = st.selected; c.model = st.model;
    await saveChat(c);
    if(c.nachrichten.length === 1) $("msgs").innerHTML = "";
    setTitle(); addMsg(um);
    if(!opt.auto){ $("inp").value = ""; atts = []; renderAtts(); }
    impKind = ""; pendKind = ""; markKinds();
    var view = addMsg({role:"assistant", content:""});
    view.body.innerHTML = '<span class="dots">'+T("Der Coach denkt nach …")+"</span>";
    ctl = new AbortController(); setBusy(true);
    var partial = "", used = [], props = [];
    var tools = BL.tools.list();
    if(kind) tools = tools.filter(function(t){ return t.name === "propose_import"; });
    var system = systemPrompt(st.selected === "baseline");
    if(kind && BL.importer.prompt(kind)) system += "\n\n" + BL.importer.prompt(kind);
    try{
      var msgsOut = await buildMessages(c);
      var r = await BL.ai.ask({
        purpose: kind ? "import" : "coach", chat: c.id, system: system, messages: msgsOut, files: buildFiles > 0, tools: tools, signal: ctl.signal,
        onText: function(ev){ partial = ev.text; view.body.innerHTML = md(ev.text); scrollDown(); },
        onTool: function(ev){ if(used.indexOf(ev.name) < 0) used.push(ev.name); var chip = document.createElement("span"); chip.className = "chip"; chip.textContent = toolLabel(ev.name) + (ev.ok ? "" : " (Fehler)"); view.tools.appendChild(chip); scrollDown(); },
        onProposal: function(d){ props.push(d.id); attachCard(view.cards, d.id); }
      });
      var final = (r && r.text) || partial || T("(keine Antwort)");
      view.body.innerHTML = md(final);
      var am = {role:"assistant", content:final, t:Date.now(), provider:st.selected, model:st.model};
      if(used.length) am.tools = used;
      if(props.length) am.vorschlaege = props;
      am.id = newMsgId();
      c.nachrichten.push(am); attachReport(view.wrap, c.id, am); scrollDown();
      if(st.selected === "baseline" && !kind) guthabenKarte(view.wrap, text);
    }catch(e){
      var msg = BL.ai.humanError(e), keep = (e && e.text) || partial;
      if(e && e.code === "cancelled"){
        if(keep){ view.body.innerHTML = ""+md(keep)+'<p class="note">'+T("(abgebrochen)")+"</p>"; var km = {role:"assistant", id:newMsgId(), content:keep, t:Date.now(), tools:used.length?used:undefined, vorschlaege:props.length?props:undefined}; c.nachrichten.push(km); attachReport(view.wrap, c.id, km); }
        else if(!props.length){
          /* nichts erhalten: Nachricht zurücknehmen und Eingabe wiederherstellen */
          view.wrap.remove(); var ub = $("msgs").lastElementChild; if(ub) ub.remove();
          c.nachrichten.pop();
          if(!c.nachrichten.length) renderChat();
          if(!opt.auto){ $("inp").value = text; atts = files; renderAtts(); }
        }
      } else {
        if(keep){ view.body.innerHTML = md(keep); var km2 = {role:"assistant", id:newMsgId(), content:keep, t:Date.now(), tools:used.length?used:undefined, vorschlaege:props.length?props:undefined}; c.nachrichten.push(km2); attachReport(view.wrap, c.id, km2); view = addMsg({role:"assistant", content:msg, error:true}); }
        else { view.body.className = "m err"; view.body.innerHTML = md(msg); if(!view.tools.children.length) view.tools.remove(); if(!props.length) view.cards.remove(); }
        c.nachrichten.push({role:"assistant", content:msg, t:Date.now(), error:true});
        if(e && e.code === "consent_required") refreshProvider();
      }
    }finally{
      ctl = null; setBusy(false);
      try{ await saveChat(c); }catch(e){}
      setTitle(); refreshProvider();
      if(followQ.length){ var nx = followQ.shift(); send(nx, {auto:true}); }
    }
  }

  /* ---- Baseline-Guthaben (Paket C, C2): Karte „In Claude weiterfragen“ unter der Antwort; nicht gespeichert, nur im laufenden Chat ---- */
  function guthabenKarte(wrap, frage){
    var thema = ""; try{ thema = BL.guard.guthabenThema ? BL.guard.guthabenThema(frage) : ""; }catch(e){}
    if(!thema || !wrap) return;
    var d = (BL.guard.data() || {}).guthaben || {}, name = tr("coach.guthaben.thema."+thema, null, (d.themen || {})[thema] || thema);
    var inst = ""; try{ inst = BL.cloud.links.claudeInstall(); }catch(e){}
    var el = document.createElement("div"); el.className = "card sm gcard"; el.setAttribute("data-gthema", thema);
    el._frage = String(frage || "");
    el.innerHTML = '<p class="gtext">'+esc(tr("coach.guthaben.satz", {thema: name}, "Das Baseline-Guthaben hat keinen Zugriff auf: {thema}. In Claude geht es mit deinem Connector."))+'</p><div class="pacts">'+
      '<button type="button" class="btn ghost" data-gact="ask">'+esc(tr("coach.guthaben.weiter", null, "In Claude weiterfragen"))+'</button>'+
      (inst ? '<button type="button" class="btn ghost" data-gact="connect">'+esc(tr("coach.guthaben.verbinden", null, "Mit Claude verbinden"))+'</button>' : "")+"</div>";
    wrap.appendChild(el); scrollDown();
  }
  function guthabenTap(b){
    var now = Date.now(); if(b._t && now - b._t < 1500) return; b._t = now;   /* Sperre gegen Doppelklick */
    if(b.getAttribute("data-gact") === "connect"){
      var url = ""; try{ url = BL.cloud.links.claudeInstall(); }catch(e){}
      if(!url) return;
      try{ (BL.files.openApp || BL.files.openUrl)(url).catch(function(){}); }catch(e){}
      return;
    }
    /* Im Guthaben ist die Cloud angemeldet: run geht über den Connector (C-E11). Vorher nichts awaiten (Tippgeste). */
    try{ BL.handoff.run({mode: "claude", frage: b.closest(".gcard")._frage, root: root}).catch(function(){}); }catch(e){}
  }

  function markKinds(){
    Array.prototype.forEach.call(root.querySelectorAll("#kinds [data-kind]"), function(b){ b.setAttribute("aria-pressed", String(b.getAttribute("data-kind") === impKind)); });
  }

  /* ---- Ereignisse ---- */
  var armTimer = null;
  /** Ohne eigene KI: Frage an eine Claude-Sitzung übergeben (mode "claude") oder an die Teilen-Auswahl (mode "share"). Vor dem Aufruf wird nichts awaited (Tippgeste). */
  /** „Coach einschalten“: Anmeldung bei Baseline Cloud direkt aus dem Coach; die Rückkehr landet wieder hier */
  async function coachLogin(){
    hint("");
    var p; try{ p = BL.cloud.login({after:"coach"}); }catch(e){ hint(BL.cloud.humanError(e), true); return; }
    refreshProvider();
    try{ await p; }catch(e){ if(e && e.code !== "timeout") hint(T("Anmeldung abgebrochen: {x}", {x: BL.cloud.humanError(e)}), true); }
    refreshProvider();
  }
  async function handoff(mode, text){
    var frage = String(text != null ? text : $("inp").value).trim();
    showEmergency(G().scan(frage));
    try{
      var r = await BL.handoff.run({mode: mode, frage: frage, root: root});
      if(r && r.ok && !r.sheet) hint(mode === "share" ? T("Text an die Teilen-Auswahl übergeben.") : r.mode === "connector" ? T("Claude geöffnet.") : T("Kopiert und Claude geöffnet."));
    }catch(e){ hint(T("Übergabe fehlgeschlagen: {x}", {x: (e && e.message) || e}), true); }
  }
  /** Senden durch den Nutzer: Premium-Schranke „coach“; ein gewählter Import-Chip braucht zusätzlich „coach_import“ */
  function userSend(){
    var text = $("inp").value;
    /* Der Merker kann veraltet sein (Schlüssel gerade eingetragen, Mock gesetzt): erst den Stand neu lesen, dann senden oder übergeben.
       Chromium hält die Tippgeste einige Sekunden, das Öffnen von Claude klappt danach noch. */
    if(launcher){ refreshProvider().then(function(s){ if(s && s.configured) userSend(); else handoff("claude"); }, function(){ handoff("claude"); }); return; }
    gate("coach", function(){
      if(impKind && !hasFeature("coach_import")){ gate("coach_import", function(){}); return; }
      send(text);
    });
  }
  root.addEventListener("click", async function(e){
    var t = e.target;
    var gb = t.closest("[data-gact]"); if(gb){ guthabenTap(gb); return; }
    var cq = t.closest("[data-chip]"); if(cq){ chipTap(+cq.getAttribute("data-chip")); return; }
    var kb = t.closest("[data-kind]");
    if(kb){
      var kk = kb.getAttribute("data-kind");
      if(kk) gate("coach_import", function(){ viaImport(kk, function(){ impKind = kk; markKinds(); }); });   /* Import über den Coach: eigenes Feature */
      else { impKind = ""; markKinds(); }
      return;
    }
    if(t.closest("#unavailShare")){ handoff("share"); return; }
    if(t.closest("#unavailConnect")){ BL.nav.go("cloud"); return; }
    if(t.closest("#newChat")){ if(busy && ctl) ctl.abort(); setCur(""); renderChat(); showEmergency(null); return; }
    if(t.closest("#chats")){ chatsSheet(); return; }
    if(t.closest("#attach")){ if(launcher){ importPick(); return; } attachSheet(); return; }
    if(t.closest("#send")){ userSend(); return; }
    if(t.closest("#stop")){ if(ctl) ctl.abort(); return; }
    if(t.closest("#prov")){ BL.nav.go("einstellungen", {sub: "kicloud"}); return; }
    var ch = t.closest(".chatsel");
    if(ch){ setCur(ch.getAttribute("data-chat")); closeSheet(); renderChat(); showEmergency(null); return; }
    var act = t.closest("[data-act]");
    if(act){
      var a = act.getAttribute("data-act"), pid = act.getAttribute("data-pid"), i = +act.getAttribute("data-i");
      if(a === "close"){ closeSheet(); }
      else if(a === "copy"){ copyMsg(act); }
      else if(a === "report"){ reportSheet(act.getAttribute("data-chat"), act.getAttribute("data-mid")); }
      else if(a === "repsave"){ reportSave(act.getAttribute("data-chat"), act.getAttribute("data-mid")); }
      else if(a === "repmail"){ reportShare(act.getAttribute("data-rid"), "mail"); }
      else if(a === "repfile"){ reportShare(act.getAttribute("data-rid"), "datei"); }
      else if(a === "consent"){ await G().consent.ensure((await BL.ai.status()).selected); refreshProvider(); }
      else if(a === "reload"){ location.reload(); }
      else if(a === "claude"){ handoff("claude"); }
      else if(a === "cloudlogin"){ coachLogin(); }
      else if(a === "chatren"){ chatsSheet(act.getAttribute("data-chat")); }
      else if(a === "chatrencancel"){ chatsSheet(); }
      else if(a === "chatrensave"){
        var rid = act.getAttribute("data-chat"), rin = $("renIn"), rr = await renameChat(rid, rin ? rin.value : "");
        if(rr.ok) chatsSheet(); else chatsSheet(rid, rr.fehler);
      }
      else if(a === "chatnew"){ closeSheet(); setCur(""); renderChat(); showEmergency(null); }
      else if(a === "chatdel"){
        if(act.classList.contains("arm")){ clearTimeout(armTimer); await deleteChat(act.getAttribute("data-chat")); chatsSheet(); }
        else { act.classList.add("arm"); act.textContent = T("Wirklich löschen?"); clearTimeout(armTimer); armTimer = setTimeout(function(){ act.classList.remove("arm"); act.textContent = T("Löschen"); }, 4000); }
      }
      else if(a === "pick"){ closeSheet(); pickFiles(); }
      else if(a === "photo"){ closeSheet(); takePhoto(); }
      else if(a === "gallery"){ closeSheet(); pickGallery(); }
      else if(a === "attdel"){ atts.splice(i, 1); renderAtts(); }
      else if(a === "apply"){ act.disabled = true; doApply(pid); }
      else if(a === "undo"){ act.disabled = true; doUndo(pid, act.getAttribute("data-force") === "1"); }
      else if(a === "discard"){
        var d1 = await G().proposals.get(pid);
        if(d1 && d1.herkunft === "cloud" && BL.cloud && BL.cloud.proposals) await BL.cloud.proposals.discard(pid); else await G().proposals.discard(pid);
        repaint(pid);
      }
      else if(a === "rowdel"){ removeRow(pid, i); }
      else if(a === "rowmode"){ setRowMode(pid, i, act.getAttribute("data-mode")); }
      else if(a === "rowaccept"){ acceptSuggestion(pid, i); }
      else if(a === "rowbasis"){ editImport(pid, i, "basis_uebernehmen", act.getAttribute("data-v") === "1"); }
      else if(a === "pedit"){ var d = await G().proposals.get(pid); if(d) planEditSheet(d); }
      else if(a === "psave"){
        var er = $("pErr"); er.hidden = true;
        try{ var inp = JSON.parse($("pjson").value); await G().proposals.edit(pid, inp); closeSheet(); repaint(pid); }
        catch(x){ er.textContent = T("Speichern nicht möglich: {x}", {x: (x && x.message) || x}); er.hidden = false; }
      }
      else if(a === "nmsave"){
        var name = $("nmName").value.trim(), unit = $("nmUnit").value.trim(), er2 = $("nmErr");
        if(!name || !unit){ er2.textContent = T("Name und Einheit sind nötig."); er2.hidden = false; return; }
        closeSheet();
        editImport(pid, i, "markerName", {neu:{name:name, unit:unit, cat:$("nmCat")?$("nmCat").value.trim():"", lo:($("nmLo")||{}).value, hi:($("nmHi")||{}).value}});
      }
      return;
    }
  });
  root.addEventListener("change", function(e){
    var t = e.target;
    if(t.id === "fileIn" || t.id === "camIn"){
      var fl = Array.prototype.slice.call(t.files || []).map(function(f){ return {file:f}; });
      t.value = ""; if(fl.length) addFiles(fl); return;
    }
    var ed = t.closest && t.closest("[data-edit]");
    if(ed){
      var pid = ed.getAttribute("data-pid"), idx = +ed.getAttribute("data-i"), field = ed.getAttribute("data-edit"), val = ed.value;
      if(field === "marker" && val === "__neu__"){
        G().proposals.get(pid).then(function(d){ var vr = d && d.preview.import.rows.filter(function(r){ return r._idx === idx; })[0]; newMarkerSheet(pid, idx, vr && vr.markerName); });
        return;
      }
      if(field === "marker" && !val) return;
      editImport(pid, idx, field, val);
    }
  });
  root.addEventListener("keydown", function(e){
    if(e.target && e.target.id === "renIn"){
      if(e.key === "Enter" && !e.isComposing){ e.preventDefault(); var rb = root.querySelector('[data-act="chatrensave"]'); if(rb) rb.click(); return; }
    }
    if(e.target === $("inp") && e.key === "Enter" && !e.shiftKey && !e.isComposing && !touchInput()){ e.preventDefault(); userSend(); }
  });
  /* Kontextuelle Einstiege aus anderen Bereichen: BL.nav.go("coach", {prompt}) füllt die Eingabe vor (sendet nicht) */
  BL.on("view", function(t, opts){
    if(t !== "coach") return;
    refreshProvider();
    if(opts && opts.prompt) prefill(opts.prompt, {append: true});
    /* „Im Coach prüfen und bearbeiten“ (Vorschlag aus der Cloud): neuer leerer Chat, darin nur die Vorschlagskarte */
    if(opts && opts.proposal) showProposal(opts.proposal);
    /* Haut & Pflege (P4): BL.nav.go("coach", {importKind:"pf_produkte", attach:[{name, mime, base64}]}) hängt das Foto an und wählt die Art vor; gesendet wird erst mit dem Senden-Knopf */
    if(opts && opts.importKind) startImport(opts.importKind, opts.attach);
    /* Stufen-Auto: „Mit dem Coach einlesen“ im Blatt Gerätestufen füllt die Eingabe vor und öffnet die Anhangswahl (keine Import-Art, der Coach ruft propose_geraetestufen selbst auf) */
    if(opts && opts.stufen) startStufen(opts.stufen);
  });
  var wantStufen = null;
  function startStufen(o){
    if(!ready){ wantStufen = o; return; }
    var names = (o && Array.isArray(o.namen)) ? o.namen.filter(function(n){ return typeof n === "string" && n; }).slice(0, 30) : [];
    prefill(tr("stufen.coach.vorgabe", {l: names.join(", ") || "-"}, "Lies die Gewichtsstufen für: " + (names.join(", ") || "-") + ". Ich schicke ein Foto der Beschriftung oder schreibe sie auf."), {append: true});
    attachSheet();
  }
  var wantImport = null;
  function startImport(kind, files){
    if(!ready){ wantImport = {kind: kind, files: files}; return; }
    if(!(BL.importer && BL.importer.kinds.indexOf(kind) >= 0)) return;
    files = Array.isArray(files) ? files.filter(function(f){ return f && (f.base64 || f.file); }) : [];
    if(!files.length){ pendKind = kind; attachSheet(); return; }
    atts = []; impKind = ""; pendKind = kind;
    addFiles(files).then(function(){ if(!atts.length) pendKind = ""; });
  }
  /* Hat der Coach beim ersten Öffnen seinen Start (init) noch nicht beendet, zeichnet init danach nur den leeren Chat; dann holt es die Karte nach */
  var ready = false, wantProposal = "";
  function showProposal(id){
    if(!ready){ wantProposal = id; return; }
    setCur(""); renderChat(); showEmergency(null); $("msgs").innerHTML = ""; attachCard($("msgs"), id);
  }
  BL.on("snapshot", function(d){ snap = d || snap; refreshChips(); });
  if(BL.ui && BL.ui.ext && BL.ui.ext.on) BL.ui.ext.on("coach:chips", function(){ refreshChips(); });
  BL.on("bereiche:changed", function(){ try{ refreshChips(); }catch(e){} });
  BL.on("config", function(){ refreshProvider(); });
  BL.on("consent", function(){ refreshProvider(); });
  BL.on("cloud:state", function(){ refreshProvider(); });
  BL.on("cloud:coach", function(){ refreshProvider(); });
  BL.on("cloud:proposal", function(o){ if(o && o.id) repaint(o.id); });
  BL.on("coach:proposal", function(id){ repaint(id); });
  /* Anstoß aus anderen Bereichen (z. B. „Freitext-Ziele strukturieren“) */
  BL.on("coachprompt", function(text){ gate("coach", function(){ send(text); }); });

  /* Chip „Pflege-Etikett“ unter „Einlesen als“ (Art pf_produkte, Haut & Pflege) */
  (function(){
    var k = $("kinds"), frei = k && k.querySelector('[data-kind=""]');
    if(!k || !frei || k.querySelector('[data-kind="pf_produkte"]') || !(BL.importer && BL.importer.kinds.indexOf("pf_produkte") >= 0)) return;
    var b = document.createElement("button");
    b.className = "chip"; b.type = "button"; b.setAttribute("aria-pressed", "false"); b.setAttribute("data-kind", "pf_produkte"); b.textContent = tr("pfimp.pick", null, "Pflege-Etikett");
    k.insertBefore(b, frei);
  })();

  (async function init(){
    try{ await loadChats(); await migrateOld(); await loadChats(); }catch(e){ console.warn("Coach: Chats nicht lesbar", e); }
    var want = BL.LS.get(CUR_KEY);
    var first = chatList()[0];
    setCur(want && chats[want] ? want : (first ? first.id : ""));
    await loadReports();
    renderChat(); renderAtts(); refreshProvider();
    ready = true; if(wantProposal){ var wp = wantProposal; wantProposal = ""; showProposal(wp); }
    if(wantImport){ var wi = wantImport; wantImport = null; startImport(wi.kind, wi.files); }
    if(wantStufen){ var wsn = wantStufen; wantStufen = null; startStufen(wsn); }
    try{ if(BL.snapshot && BL.snapshot.get){ var sd = await BL.snapshot.get(); if(sd){ snap = sd; refreshChips(); } } }catch(e){}
  })();
