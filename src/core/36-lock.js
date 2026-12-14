/* ===================================================================
   BL.lock – App-Sperre (PLAN-STUFE2 F4). Besitzer: C4.

   Wege zum Entsperren
     "geraet"  Biometrie mit Geräte-PIN-Rückfall im selben System-Dialog (@aparajita/capacitor-biometric-auth, allowDeviceCredential:true)
     App-PIN   eigener zweiter Weg (4 bis 8 Ziffern), nur als PBKDF2-SHA-256-Hash (100.000 Runden, Salt 16 Byte) in BL.secure (Schlüssel bl.lock.pin)
   Sperre beim Start (BL.lock.gate() in shell/boot.js, bevor BL.boot() irgendeinen Inhalt zeichnet) und nach einer Zeit im Hintergrund (0, 1, 5 oder 15 Minuten).
   Das Overlay #bl-lock liegt im Light DOM über allem; App, Dock, Mini-Leiste und Hinweise bekommen inert/aria-hidden, offene Blätter werden geschlossen.
   Fehlversuche der App-PIN: ab 5 wachsende Wartezeit (30 s, 1, 2, 5, 10 Minuten), nach 10 bleibt nur der Notausgang (zweistufig: optional verschlüsselte Sicherung
   mit dem hinterlegten Sicherungs-Passwort, dann Bestätigung, dann werden ALLE Daten dieser App gelöscht und die Sperre zurückgesetzt). Eine Sicherung mit einem frisch
   gewählten Passwort wird bewusst NICHT angeboten: wer das Gerät nur in der Hand hält, könnte sich damit an der Sperre vorbei die Daten holen.
   Zustand: localStorage "bl.lock" (geräteweit, vor dem Store lesbar) = {enabled, methode, timeoutMin, verbergen, pin, fails, bis}; die PIN selbst steht nie dort.
   Ein Neuladen der Seite innerhalb derselben Sitzung (Import, Profilwechsel) sperrt nicht erneut (sessionStorage-Marke nach erfolgreichem Entsperren);
   ein Neustart der App-Prozesses oder das Sperren (Zeit, Knopf) entfernt die Marke.
   Inhalte verbergen (optional, Standard aus): Cap.PrivacyScreen.enable()/disable() = FLAG_SECURE; blockiert auch Bildschirmfotos. Vor Kamera, Dateiauswahl und
   Teilen-Dialog ruft core/95-files.js pauseSecure()/resumeSecure() (schaltet FLAG_SECURE kurz ab und verhindert, dass der Wechsel in eine andere Activity sperrt).
   Artifact: keine Sperre (available() false; Einstellungen zeigen "nur in der App"). Web: BiometricAuth läuft in der Simulation des Plugins (Tests).

   API
     available() enabled() isLocked() settings() setSettings(patch) hasPin()
     setPin(pin) clearPin() verifyPin(pin) -> Promise     biometryInfo() -> Promise<{plugin, available, deviceSecure, type, strong, reason, code}>
     enable({methode}) -> Promise<{ok, fehler?}>          disable() -> Promise<{ok, fehler?}>
     lock({manual}) -> Promise (löst beim Entsperren)      unlock()                  gate() -> Promise (löst, wenn nicht gesperrt oder entsperrt)
     willLock() -> boolean (sync, für boot.js)             pauseSecure() resumeSecure() applyPrivacy()
     reset() (Einstellungen und PIN löschen)               wipeAll() -> Promise (Notausgang: alle Daten löschen)       testMode(on)
   Ereignisse: "lock" ({locked}), "lock:settings", "lock:degraded"
   =================================================================== */
(function(){
  "use strict";

  var KEY = "bl.lock", PIN_ITER = 100000, MAX_FAILS = 10, TIMEOUTS = [0, 1, 5, 15];
  var DELAYS = {5: 30, 6: 60, 7: 120, 8: 300, 9: 600};   /* Sekunden Wartezeit nach dem n-ten Fehlversuch */
  var PASS_KEY = "bl.lock.ok";                            /* sessionStorage: Marke "in dieser Sitzung entsperrt" */

  function t(k, p, de){
    var s = k;
    try{ if(BL.t) s = BL.t(k, p); }catch(e){}
    if(s && s !== k) return s;
    s = String(de == null ? k : de);
    if(p) Object.keys(p).forEach(function(x){ s = s.split("{" + x + "}").join(String(p[x])); });
    return s;
  }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function cap(){ return window.Cap || null; }
  function native(){ var c = cap(); return !!(c && c.isNative); }
  function ss(){ try{ return window.sessionStorage; }catch(e){ return null; } }

  var testing = false;
  function bio(){ var c = cap(); return (c && c.BiometricAuth) || null; }
  function priv(){ var c = cap(); return (c && c.PrivacyScreen && (c.isNative || testing)) ? c.PrivacyScreen : null; }
  function available(){ return BL.target !== "artifact" && typeof crypto !== "undefined" && !!crypto.subtle; }

  /* ---------- Einstellungen (localStorage "bl.lock", geräteweit) ---------- */
  function clampInt(n){ n = Math.floor(+n); return n > 0 ? Math.min(n, 1000) : 0; }
  function norm(o){
    o = o && typeof o === "object" ? o : {};
    return {
      enabled: o.enabled === true, methode: o.methode === "pin" ? "pin" : "geraet",
      timeoutMin: TIMEOUTS.indexOf(o.timeoutMin) >= 0 ? o.timeoutMin : 1,
      verbergen: o.verbergen === true, pin: o.pin === true, fails: clampInt(o.fails), bis: +o.bis > 0 ? Math.floor(+o.bis) : 0
    };
  }
  var S = norm(LS.getJSON(KEY, null));
  function persist(){ LS.setJSON(KEY, S); }
  function save(patch){ Object.keys(patch).forEach(function(k){ S[k] = patch[k]; }); S = norm(S); persist(); return S; }
  function settings(){ return JSON.parse(JSON.stringify(S)); }
  function setSettings(patch){
    patch = patch || {};
    var p = {};
    if(patch.methode === "pin" || patch.methode === "geraet") p.methode = patch.methode;
    if(TIMEOUTS.indexOf(patch.timeoutMin) >= 0) p.timeoutMin = patch.timeoutMin;
    if(typeof patch.verbergen === "boolean") p.verbergen = patch.verbergen;
    save(p);
    BL.emit("lock:settings", settings());
    if("verbergen" in p) applyPrivacy();
    return settings();
  }
  function enabled(){ return S.enabled && available(); }
  function willLock(){ return enabled() && !passed(); }

  /* ---------- App-PIN ---------- */
  function hex(u8){ var s = "", i; for(i = 0; i < u8.length; i++) s += (u8[i] < 16 ? "0" : "") + u8[i].toString(16); return s; }
  function unhex(h){ var n = h.length >> 1, u = new Uint8Array(n), i; for(i = 0; i < n; i++) u[i] = parseInt(h.substr(i * 2, 2), 16); return u; }
  async function pbkdf2(pin, salt, iter){
    var s = crypto.subtle, base = await s.importKey("raw", new TextEncoder().encode(String(pin)), "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(await s.deriveBits({name: "PBKDF2", salt: salt, iterations: iter, hash: "SHA-256"}, base, 256));
  }
  function validPin(pin){ return /^\d{4,8}$/.test(String(pin == null ? "" : pin)); }
  async function setPin(pin){
    if(!validPin(pin)) return {ok: false, code: "format", fehler: t("lock.err.pinFormat", null, "Die PIN braucht 4 bis 8 Ziffern.")};
    if(!available()) return {ok: false, code: "no_crypto", fehler: t("backup.err.no_crypto", null, "Verschlüsselung ist in dieser Umgebung nicht verfügbar.")};
    var salt = crypto.getRandomValues(new Uint8Array(16)), h = await pbkdf2(pin, salt, PIN_ITER);
    var ok = await BL.secure.set(BL.secure.KEYS.lockPin, ["pbkdf2-sha256", PIN_ITER, hex(salt), hex(h)].join("$"));
    if(!ok) return {ok: false, code: "store", fehler: t("lock.err.speicher", null, "Die PIN konnte nicht im sicheren Speicher abgelegt werden.")};
    save({pin: true, fails: 0, bis: 0});
    return {ok: true};
  }
  async function clearPin(){
    await BL.secure.del(BL.secure.KEYS.lockPin);
    save({pin: false});
    return {ok: true};
  }
  /** vergleicht ohne Abbruch beim ersten Unterschied */
  function same(a, b){ if(a.length !== b.length) return false; var d = 0, i; for(i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }
  async function verifyPin(pin){
    if(!validPin(pin) || !available()) return false;
    var line = await BL.secure.get(BL.secure.KEYS.lockPin);
    if(!line) return false;
    var p = String(line).split("$");
    if(p.length !== 4 || p[0] !== "pbkdf2-sha256") return false;
    var iter = parseInt(p[1], 10);
    if(!(iter >= 1000 && iter <= 5000000) || !/^[0-9a-f]+$/.test(p[2]) || !/^[0-9a-f]+$/.test(p[3])) return false;
    try{ return same(await pbkdf2(pin, unhex(p[2]), iter), unhex(p[3])); }catch(e){ return false; }
  }
  /** Versuch mit Fehlzählung und Wartezeit -> {ok, warte?, notfall?, fails?} */
  async function attemptPin(pin){
    var now = Date.now();
    if(S.fails >= MAX_FAILS) return {ok: false, notfall: true, fails: S.fails};
    if(S.bis > now) return {ok: false, warte: Math.ceil((S.bis - now) / 1000), fails: S.fails};
    if(await verifyPin(pin)){ save({fails: 0, bis: 0}); return {ok: true}; }
    var f = S.fails + 1, bis = (f >= 5 && f < MAX_FAILS) ? Date.now() + DELAYS[f] * 1000 : 0;
    save({fails: f, bis: bis});
    return {ok: false, fails: f, warte: bis ? Math.ceil((bis - Date.now()) / 1000) : 0, notfall: f >= MAX_FAILS};
  }

  /* ---------- Biometrie / Geräte-PIN ---------- */
  async function biometryInfo(){
    var B = bio();
    if(!B) return {plugin: false, available: false, deviceSecure: false, type: 0, strong: false, reason: "", code: ""};
    try{
      var r = await B.checkBiometry();
      return {plugin: true, available: !!r.isAvailable, deviceSecure: !!r.deviceIsSecure, type: r.biometryType || 0, strong: !!r.strongBiometryIsAvailable, reason: r.reason || "", code: r.code || ""};
    }catch(e){ return {plugin: true, available: false, deviceSecure: false, type: 0, strong: false, reason: String((e && e.message) || e), code: "error"}; }
  }
  function deviceUsable(i){ return !!(i && i.plugin && (i.available || i.deviceSecure)); }

  var authBusy = false, lastPromptEnd = 0;
  /** System-Dialog -> {ok} | {ok:false, code} (code = BiometryErrorType, z. B. userCancel) */
  async function promptDevice(reason){
    var B = bio();
    if(!B) return {ok: false, code: "no_plugin"};
    authBusy = true;
    try{
      await B.authenticate({reason: reason || t("lock.reason", null, "Baseline entsperren"), cancelTitle: t("lock.abbrechen", null, "Abbrechen"), allowDeviceCredential: true,
        androidTitle: "Baseline", androidSubtitle: reason || t("lock.reason", null, "Baseline entsperren"), androidConfirmationRequired: false});
      return {ok: true};
    }catch(e){
      return {ok: false, code: (e && e.code) ? String(e.code) : "error", message: String((e && e.message) || "")};
    }finally{ authBusy = false; lastPromptEnd = Date.now(); }
  }
  function deviceError(code){
    if(code === "userCancel" || code === "systemCancel" || code === "appCancel" || code === "no_plugin") return "";
    if(code === "biometryLockout") return t("lock.err.lockout", null, "Die Biometrie ist vorübergehend gesperrt. Nutze die Geräte-PIN oder die App-PIN.");
    if(code === "noDeviceCredential" || code === "passcodeNotSet" || code === "biometryNotAvailable" || code === "biometryNotEnrolled") return t("lock.err.keinGeraet", null, "Auf diesem Gerät ist keine Bildschirmsperre oder Biometrie eingerichtet.");
    return t("lock.err.bio", null, "Nicht erkannt. Versuche es noch einmal oder nutze die App-PIN.");
  }

  /* ---------- Inhalte verbergen (FLAG_SECURE) ---------- */
  var secureHold = 0, holdCount = 0;
  async function applyPrivacy(){
    var p = priv();
    if(!p) return;
    try{ if(S.verbergen && !secureHold) await p.enable(); else await p.disable(); }catch(e){}
  }
  function pauseSecure(){ holdCount++; secureHold++; applyPrivacy(); }
  function resumeSecure(){
    setTimeout(function(){
      holdCount = Math.max(0, holdCount - 1);
      secureHold = Math.max(0, secureHold - 1);
      if(!secureHold) applyPrivacy();
    }, 1500);
  }

  /* ---------- Sitzungsmarke ---------- */
  function passed(){ var s = ss(); try{ return !!(s && s.getItem(PASS_KEY)); }catch(e){ return false; } }
  function setPassed(on){ var s = ss(); try{ if(s){ if(on) s.setItem(PASS_KEY, String(Date.now())); else s.removeItem(PASS_KEY); } }catch(e){} }

  /* ---------- Overlay ---------- */
  var locked = false, waiters = [], el = null, view = {eff: null, stage: "login", msg: "", checking: true, onPause: false, wait: 0};
  var SHELL = ["app", "dock", "minibar", "toasts"];
  var CSS = "#bl-lock{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:max(24px,env(safe-area-inset-top)) 20px max(24px,env(safe-area-inset-bottom));overflow-y:auto;" +
    "background:var(--paper,#0F141B);color:var(--ink,#F3F4F6);font:500 16px/1.5 var(--f-ui,system-ui,sans-serif)}" +
    "#bl-lock .bl-lock-in{width:100%;max-width:380px;display:grid;gap:14px;justify-items:stretch;text-align:center}" +
    "#bl-lock .bl-lock-mark{justify-self:center;width:64px;height:64px;border-radius:20px;display:grid;place-items:center;background:var(--accent-l,rgba(59,130,246,.18));color:var(--accent-t,#60A5FA)}" +
    "#bl-lock h1{margin:0;font:700 1.35rem/1.2 var(--f-ui,system-ui,sans-serif);letter-spacing:-.02em}" +
    "#bl-lock p{margin:0;color:var(--ink2,#D1D5DB)}#bl-lock .bl-lock-sub{color:var(--g1,#9CA3AF);font-size:.94rem}" +
    "#bl-lock button,#bl-lock input{font:inherit}" +
    "#bl-lock .bl-lock-btn{min-height:48px;padding:0 18px;border-radius:14px;border:1.5px solid var(--line2,#374151);background:var(--surface,#1A222D);color:var(--ink,#F3F4F6);font-weight:600;cursor:pointer}" +
    "#bl-lock .bl-lock-btn.primary{background:var(--accent,#3B82F6);border-color:var(--accent,#3B82F6);color:var(--accent-ink,#0B1220)}" +
    "#bl-lock .bl-lock-btn.danger{background:transparent;border-color:var(--coral,#FB7185);color:var(--coral,#FB7185)}" +
    "#bl-lock .bl-lock-btn[disabled]{opacity:.55;cursor:default}" +
    "#bl-lock form{display:grid;gap:10px;text-align:left}" +
    "#bl-lock label{font:500 .72rem var(--f-mono,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--g1,#9CA3AF)}" +
    "#bl-lock input[type=password]{width:100%;min-height:52px;padding:0 14px;border-radius:14px;border:1.5px solid var(--line2,#374151);background:var(--wash,#161D27);color:var(--ink,#F3F4F6);font-size:1.4rem;letter-spacing:.35em;text-align:center}" +
    "#bl-lock input:focus{border-color:var(--accent,#3B82F6);box-shadow:0 0 0 3px var(--accent-l,rgba(59,130,246,.18));outline:none}" +
    "#bl-lock .bl-lock-or{color:var(--g1,#9CA3AF);font-size:.85rem}" +
    "#bl-lock .bl-lock-msg{min-height:1.4em;color:var(--coral,#FB7185);font-size:.92rem}" +
    "#bl-lock .bl-lock-chk{display:flex;gap:12px;align-items:flex-start;text-align:left;color:var(--ink2,#D1D5DB);min-height:44px}" +
    "#bl-lock .bl-lock-chk input{width:22px;height:22px;flex:none;margin-top:2px}" +
    "@media (prefers-reduced-motion:reduce){#bl-lock *{transition:none!important;animation:none!important}}";
  var LOCK_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>';

  function ensureStyle(){
    if(document.getElementById("bl-lock-style")) return;
    var st = document.createElement("style"); st.id = "bl-lock-style"; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }
  /* Symbol für Einstellungen und andere Stellen: i-lock im Symbolsatz der Hülle ergänzen (der Satz liegt in shell/index.html) */
  function addIcon(){
    try{
      var sp = document.querySelector("svg.sprite");
      if(sp && !document.getElementById("i-lock")){
        var sym = document.createElementNS("http://www.w3.org/2000/svg", "symbol");
        sym.setAttribute("id", "i-lock"); sym.setAttribute("viewBox", "0 0 24 24");
        sym.innerHTML = '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>';
        sp.appendChild(sym);
      }
    }catch(e){}
  }
  function shellNodes(){ return SHELL.map(function(id){ return document.getElementById(id); }).filter(Boolean); }
  function inertShell(on){
    shellNodes().forEach(function(n){
      try{ n.inert = !!on; }catch(e){}
      if(on) n.setAttribute("aria-hidden", "true"); else n.removeAttribute("aria-hidden");
    });
  }

  function overlayHtml(){
    var v = view, h = '<div class="bl-lock-in"><div class="bl-lock-mark">' + LOCK_SVG + "</div>";
    if(v.stage === "notfall1"){
      var hatPw = !!v.backupPw;
      h += '<h1 id="bl-lock-h">' + esc(t("lock.notfall.titel", null, "Zu viele Fehlversuche")) + "</h1>" +
        '<p id="bl-lock-sub">' + esc(t("lock.notfall.text", null, "Die App-PIN ist gesperrt. Du kannst die Sperre nur zurücksetzen, indem alle Daten dieser App gelöscht werden.")) + "</p>" +
        '<p class="bl-lock-sub">' + esc(hatPw ? t("lock.notfall.backup.mit", null, "Vorher kannst du eine verschlüsselte Sicherung teilen. Sie ist mit dem Passwort geschützt, das du für die automatische Sicherung festgelegt hast.") : t("lock.notfall.backup.ohne", null, "Eine Sicherung ist aus der gesperrten App nicht möglich, weil kein Sicherungs-Passwort hinterlegt ist.")) + "</p>" +
        (hatPw ? '<button type="button" class="bl-lock-btn" id="bl-lock-nbk">' + esc(t("lock.notfall.backup", null, "Verschlüsselte Sicherung teilen")) + "</button>" : "") +
        '<button type="button" class="bl-lock-btn" id="bl-lock-nweiter">' + esc(t("lock.notfall.weiter", null, "Weiter zum Löschen")) + "</button>" +
        '<button type="button" class="bl-lock-btn" id="bl-lock-nzurueck">' + esc(t("lock.notfall.zurueck", null, "Zurück")) + "</button>" +
        '<p class="bl-lock-msg" id="bl-lock-msg" role="status" aria-live="polite">' + esc(v.msg) + "</p>";
    }else if(v.stage === "notfall2"){
      h += '<h1 id="bl-lock-h">' + esc(t("lock.notfall.loeschen.titel", null, "Alle Daten löschen?")) + "</h1>" +
        '<p id="bl-lock-sub">' + esc(t("lock.notfall.loeschen.text", null, "Alle Daten dieser App werden auf diesem Gerät gelöscht: Training, Blutwerte, Ernährung, Gesundheitsdaten, Fotos, Coach-Gespräche, Profile, Schlüssel und automatische Sicherungen. Das lässt sich nicht rückgängig machen.")) + "</p>" +
        '<label class="bl-lock-chk"><input type="checkbox" id="bl-lock-nok"><span>' + esc(t("lock.notfall.bestaetigen", null, "Ich weiß, dass alle Daten dieser App unwiderruflich gelöscht werden.")) + "</span></label>" +
        '<button type="button" class="bl-lock-btn danger" id="bl-lock-nloesch" disabled>' + esc(t("lock.notfall.loeschen", null, "Alles löschen und Sperre zurücksetzen")) + "</button>" +
        '<button type="button" class="bl-lock-btn" id="bl-lock-nzurueck">' + esc(t("lock.notfall.zurueck", null, "Zurück")) + "</button>" +
        '<p class="bl-lock-msg" id="bl-lock-msg" role="status" aria-live="polite">' + esc(v.msg) + "</p>";
    }else{
      var sub = v.checking ? "" : (v.eff === "geraet" ? t("lock.overlay.sub.geraet", null, "Entsperre mit Fingerabdruck, Gesicht oder Geräte-PIN.") : t("lock.overlay.sub.pin", null, "Gib deine App-PIN ein."));
      h += '<h1 id="bl-lock-h">' + esc(t("lock.overlay.titel", null, "Baseline ist gesperrt")) + "</h1>" + '<p class="bl-lock-sub" id="bl-lock-sub">' + esc(sub) + "</p>";
      if(!v.checking && v.eff === "geraet") h += '<button type="button" class="bl-lock-btn primary" id="bl-lock-bio">' + esc(t("lock.overlay.entsperren", null, "Entsperren")) + "</button>";
      if(!v.checking && S.pin){
        if(v.eff === "geraet") h += '<div class="bl-lock-or">' + esc(t("lock.overlay.oder", null, "oder mit App-PIN")) + "</div>";
        h += '<form id="bl-lock-form" autocomplete="off" novalidate><label for="bl-lock-pin">' + esc(t("lock.overlay.pin.label", null, "App-PIN")) + "</label>" +
          '<input id="bl-lock-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off" autocapitalize="off" spellcheck="false"' + (v.wait > 0 || S.fails >= MAX_FAILS ? " disabled" : "") + ">" +
          '<button type="submit" class="bl-lock-btn' + (v.eff === "pin" ? " primary" : "") + '" id="bl-lock-go"' + (v.wait > 0 || S.fails >= MAX_FAILS ? " disabled" : "") + ">" + esc(t("lock.overlay.pin.go", null, "Mit PIN entsperren")) + "</button></form>";
      }
      h += '<p class="bl-lock-msg" id="bl-lock-msg" role="status" aria-live="polite">' + esc(v.msg) + "</p>";
      if(S.fails >= MAX_FAILS) h += '<button type="button" class="bl-lock-btn danger" id="bl-lock-notfall">' + esc(t("lock.notfall.oeffnen", null, "Zurücksetzen durch Löschen aller Daten")) + "</button>";
    }
    return h + "</div>";
  }
  function render(){
    if(!el) return;
    el.innerHTML = overlayHtml();
    el.setAttribute("aria-labelledby", "bl-lock-h"); el.setAttribute("aria-describedby", "bl-lock-sub");
    bindOverlay();
  }
  function setMsg(text){ view.msg = text || ""; var m = el && el.querySelector("#bl-lock-msg"); if(m) m.textContent = view.msg; }
  function q(id){ return el ? el.querySelector("#" + id) : null; }

  function bindOverlay(){
    var b = q("bl-lock-bio"); if(b) b.onclick = function(){ tryDevice(); };
    var f = q("bl-lock-form");
    if(f) f.onsubmit = async function(ev){
      ev.preventDefault();
      var inp = q("bl-lock-pin"), pin = inp ? inp.value : "";
      if(!validPin(pin)){ setMsg(t("lock.err.pinFormat", null, "Die PIN braucht 4 bis 8 Ziffern.")); return; }
      if(inp) inp.disabled = true;
      var r = await attemptPin(pin);
      if(r.ok){ unlockDone(); return; }
      view.wait = r.warte || 0;
      if(r.notfall){ render(); setMsg(t("lock.err.zuViele", null, "Zu viele Fehlversuche.")); focusFirst(); return; }
      var msg = r.warte ? t("lock.err.warte", {s: r.warte}, "Zu viele Fehlversuche. Bitte warte {s} Sekunden.") : t("lock.err.pin", null, "Die PIN stimmt nicht.");
      if(r.warte){ render(); setMsg(msg); armWaitTimer(r.warte); return; }
      if(inp){ inp.disabled = false; inp.value = ""; inp.focus(); }
      setMsg(msg);
    };
    var nf = q("bl-lock-notfall"); if(nf) nf.onclick = function(){ view.stage = "notfall1"; view.msg = ""; BL.secure.get(BL.secure.KEYS.backupPw).then(function(pw){ view.backupPw = !!pw; render(); focusFirst(); }); };
    var nz = q("bl-lock-nzurueck"); if(nz) nz.onclick = function(){ view.stage = "login"; view.msg = ""; render(); focusFirst(); };
    var nw = q("bl-lock-nweiter"); if(nw) nw.onclick = function(){ view.stage = "notfall2"; view.msg = ""; render(); focusFirst(); };
    var nb = q("bl-lock-nbk"); if(nb) nb.onclick = async function(){
      nb.disabled = true; setMsg(t("lock.notfall.backup.laeuft", null, "Sicherung wird erstellt …"));
      try{
        var pw = await BL.secure.get(BL.secure.KEYS.backupPw);
        if(!pw){ setMsg(t("lock.notfall.backup.ohne", null, "Eine Sicherung ist aus der gesperrten App nicht möglich, weil kein Sicherungs-Passwort hinterlegt ist.")); nb.disabled = false; return; }
        var r = await BL.backup.share({passwort: pw});
        setMsg(r && r.ok ? t("lock.notfall.backup.fertig", null, "Die verschlüsselte Sicherung wurde bereitgestellt.") : (r && r.canceled ? "" : t("lock.notfall.backup.fehler", null, "Die Sicherung konnte nicht erstellt werden.")));
      }catch(e){ setMsg(t("lock.notfall.backup.fehler", null, "Die Sicherung konnte nicht erstellt werden.")); }
      nb.disabled = false;
    };
    var ok = q("bl-lock-nok"), nl = q("bl-lock-nloesch");
    if(ok && nl){
      ok.onchange = function(){ nl.disabled = !ok.checked; };
      nl.onclick = async function(){
        if(!ok.checked) return;
        nl.disabled = true; setMsg(t("lock.notfall.laeuft", null, "Daten werden gelöscht …"));
        try{ await wipeAll(); }catch(e){ setMsg(t("lock.notfall.fehler", {fehler: (e && e.message) || String(e)}, "Löschen fehlgeschlagen: {fehler}")); nl.disabled = false; }
      };
    }
  }
  var waitTimer = null;
  function armWaitTimer(sec){
    clearTimeout(waitTimer);
    waitTimer = setTimeout(function(){ view.wait = 0; if(locked && view.stage === "login"){ render(); setMsg(""); focusFirst(); } }, Math.max(1000, sec * 1000));
  }
  function focusFirst(){
    if(!el) return;
    var n = el.querySelector("#bl-lock-pin:not([disabled])") && view.eff !== "geraet" ? el.querySelector("#bl-lock-pin") : (el.querySelector("button:not([disabled]),input:not([disabled])"));
    if(n) try{ n.focus({preventScroll: true}); }catch(e){}
  }
  function trapTab(ev){
    if(ev.key !== "Tab" || !el) return;
    var f = el.querySelectorAll("button:not([disabled]),input:not([disabled])");
    if(!f.length){ ev.preventDefault(); return; }
    var first = f[0], last = f[f.length - 1], a = document.activeElement;
    if(ev.shiftKey && (a === first || !el.contains(a))){ ev.preventDefault(); last.focus(); }
    else if(!ev.shiftKey && (a === last || !el.contains(a))){ ev.preventDefault(); first.focus(); }
  }

  async function tryDevice(){
    if(!locked || authBusy) return;
    setMsg("");
    var r = await promptDevice();
    if(r.ok){ unlockDone(); return; }
    var m = deviceError(r.code);
    if(r.code === "noDeviceCredential" || r.code === "passcodeNotSet" || r.code === "biometryNotAvailable" || r.code === "biometryNotEnrolled"){
      /* kein Geräteweg mehr: App-PIN übernimmt, sonst ist die Sperre nicht mehr durchsetzbar (siehe configure) */
      await configure();
    }
    if(locked) setMsg(m);
  }

  /** wählt den wirksamen Weg (geraet | pin | null) und zeichnet das Overlay; null = nichts mehr zum Entsperren, Sperre fällt weg */
  async function configure(){
    var info = await biometryInfo();
    var eff = (S.methode === "geraet" && deviceUsable(info)) ? "geraet" : (S.pin ? "pin" : null);
    if(!eff){ degrade(); return null; }
    view.eff = eff; view.checking = false;
    if(S.bis > Date.now()) view.wait = Math.ceil((S.bis - Date.now()) / 1000);
    render();
    if(view.wait > 0){ setMsg(t("lock.err.warte", {s: view.wait}, "Zu viele Fehlversuche. Bitte warte {s} Sekunden.")); armWaitTimer(view.wait); }
    else if(S.fails >= MAX_FAILS) setMsg(t("lock.err.zuViele", null, "Zu viele Fehlversuche."));
    focusFirst();
    return eff;
  }
  /** Sperre ohne Entsperr-Weg (Gerätesperre entfernt, keine App-PIN): lieber offen lassen als die Daten dauerhaft auszusperren; die Einstellungen zeigen den Grund */
  function degrade(){
    BL.lock.degraded = true;
    BL.emit("lock:degraded");
    unlockDone(true);
  }

  var lockPromise = null;
  function lockNow(opts){
    opts = opts || {};
    if(locked) return lockPromise;
    locked = true; setPassed(false);
    ensureStyle();
    view = {eff: null, stage: "login", msg: "", checking: true, onPause: !!opts.onPause, wait: 0, backupPw: false};
    el = document.createElement("div"); el.id = "bl-lock"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
    document.body.appendChild(el);
    el.addEventListener("keydown", trapTab);
    inertShell(true);
    try{ var a = document.activeElement; if(a && a.blur) a.blur(); }catch(e){}
    try{ if(BL.ui && BL.ui.closeAll) BL.ui.closeAll(); }catch(e){}
    render();
    BL.emit("lock", {locked: true});
    lockPromise = new Promise(function(res){ waiters.push(res); });
    var i18nReady = BL.i18n && BL.i18n.ready && !BL.i18n.isReady() ? Promise.race([BL.i18n.ready, new Promise(function(r){ setTimeout(r, 1500); })]) : Promise.resolve();
    i18nReady.then(function(){ return locked ? configure() : null; }).then(function(eff){
      if(eff === "geraet" && locked && !opts.noPrompt && document.visibilityState !== "hidden") tryDevice();
    });
    return lockPromise;
  }
  function unlockDone(silent){
    if(!locked) return;
    locked = false; clearTimeout(waitTimer);
    if(!silent) setPassed(true);
    if(el && el.parentNode) el.parentNode.removeChild(el);
    el = null;
    inertShell(false);
    BL.emit("lock", {locked: false});
    var w = waiters; waiters = []; lockPromise = null;
    w.forEach(function(r){ r(); });
  }

  /* ---------- Start und Hintergrund ---------- */
  async function gate(){
    ensureStyle(); addIcon();
    await applyPrivacy();
    if(!enabled() || passed()) return;
    return lockNow({});
  }

  var pausedAt = 0;
  function onPause(){
    if(!enabled() || locked || holdCount > 0 || authBusy) return;
    pausedAt = Date.now();
    if(S.timeoutMin === 0) lockNow({noPrompt: true, onPause: true});   /* sofort: Overlay steht schon, wenn die App-Übersicht das Bild abgreift */
  }
  function onResume(){
    if(!enabled()) return;
    if(holdCount > 0){ pausedAt = 0; return; }
    if(locked){
      if(view.onPause && view.eff === "geraet" && !authBusy && Date.now() - lastPromptEnd > 1500){ view.onPause = false; tryDevice(); }
      return;
    }
    if(!pausedAt) return;
    var away = Date.now() - pausedAt; pausedAt = 0;
    if(away < 0 || away >= S.timeoutMin * 60000) lockNow({});
  }
  BL.on("app:pause", onPause);
  BL.on("app:resume", onResume);
  /* Im Browser (Entwicklung, Tests) meldet nur die Sichtbarkeit des Tabs, was in der App Cap.App meldet; in der App wären es doppelte Meldungen für dasselbe Ereignis */
  if(!native() && typeof document !== "undefined"){
    document.addEventListener("visibilitychange", function(){ if(document.visibilityState === "hidden") BL.emit("app:pause"); else BL.emit("app:resume"); });
  }
  BL.on("i18n:ready", function(){ if(locked && view.stage !== "notfall2") { render(); if(view.msg) setMsg(view.msg); } });

  /* ---------- Ein- und Ausschalten ---------- */
  async function enable(opts){
    opts = opts || {};
    if(!available()) return {ok: false, fehler: t("lock.nurApp", null, "Die App-Sperre gibt es nur in der installierten App.")};
    var methode = opts.methode === "pin" ? "pin" : (opts.methode === "geraet" ? "geraet" : S.methode);
    if(methode === "pin"){
      if(!S.pin) return {ok: false, code: "pin_noetig", fehler: t("lock.err.pinNoetig", null, "Lege zuerst eine App-PIN fest.")};
    }else{
      var info = await biometryInfo();
      if(!deviceUsable(info)) return {ok: false, code: "kein_geraet", fehler: t("lock.err.keinGeraet", null, "Auf diesem Gerät ist keine Bildschirmsperre oder Biometrie eingerichtet.")};
      var r = await promptDevice(t("lock.reason.einschalten", null, "App-Sperre einschalten"));
      if(!r.ok) return {ok: false, code: r.code, fehler: deviceError(r.code) || t("lock.err.abgebrochen", null, "Die Bestätigung wurde abgebrochen. Die Sperre bleibt aus.")};
    }
    save({enabled: true, methode: methode, fails: 0, bis: 0});
    BL.lock.degraded = false;
    BL.emit("lock:settings", settings());
    await applyPrivacy();
    return {ok: true};
  }
  /** ausschalten verlangt dieselbe Bestätigung wie das Entsperren: aktuelle PIN (wenn eine gesetzt ist) oder Geräte-Dialog */
  async function disable(opts){
    opts = opts || {};
    if(S.pin && !opts.skipVerify){
      if(!(await verifyPin(opts.pin))) return {ok: false, code: "pin_falsch", fehler: t("lock.err.pinAktuell", null, "Die aktuelle PIN stimmt nicht.")};
    }else if(!S.pin && !opts.skipVerify && bio()){
      var info = await biometryInfo();
      if(deviceUsable(info)){
        var r = await promptDevice(t("lock.reason.ausschalten", null, "App-Sperre ausschalten"));
        if(!r.ok) return {ok: false, code: r.code, fehler: deviceError(r.code) || t("lock.err.abgebrochen", null, "Die Bestätigung wurde abgebrochen. Die Sperre bleibt an.")};
      }
    }
    save({enabled: false, fails: 0, bis: 0});
    BL.emit("lock:settings", settings());
    return {ok: true};
  }
  function reset(){
    S = norm(null); try{ LS.del(KEY); }catch(e){}
    setPassed(false);
    try{ BL.secure.del(BL.secure.KEYS.lockPin); BL.secure.del(BL.secure.KEYS.backupPw); }catch(e){}
    BL.emit("lock:settings", settings());
    applyPrivacy();
  }

  /** Notausgang: löscht ALLES (alle Profile, Sicherungen, Schlüssel, Einstellungen) und lädt neu */
  async function wipeAll(){
    var own = null;
    try{ own = BL.profiles && BL.profiles.dbName ? BL.profiles.dbName() : "baseline"; }catch(e){ own = "baseline"; }
    await BL.backup.eraseAll({mitBackups: true, mitSchluesseln: true});
    try{
      if(indexedDB && indexedDB.databases){
        var dbs = await indexedDB.databases();
        for(var i = 0; i < dbs.length; i++){
          var n = dbs[i].name;
          if(n && n !== own && /^baseline/.test(n)) await new Promise(function(res){ var r = indexedDB.deleteDatabase(n); r.onsuccess = r.onerror = r.onblocked = function(){ res(); }; });
        }
      }
    }catch(e){}
    var c = cap();
    if(native() && c.Preferences){ try{ await c.Preferences.clear(); }catch(e){} }
    try{ localStorage.clear(); }catch(e){}
    try{ if(ss()) ss().clear(); }catch(e){}
    setPassed(false);
    S = norm(null);
    try{ location.hash = ""; }catch(e){}
    location.reload();
  }

  BL.lock = {
    degraded: false, KEY: KEY, MAX_FAILS: MAX_FAILS, PIN_ITERATIONS: PIN_ITER,
    available: available, enabled: enabled, willLock: willLock, isLocked: function(){ return locked; },
    settings: settings, setSettings: setSettings, hasPin: function(){ return S.pin; },
    setPin: setPin, clearPin: clearPin, verifyPin: verifyPin, biometryInfo: biometryInfo,
    enable: enable, disable: disable, lock: function(o){ return lockNow(o); }, unlock: function(){ unlockDone(); }, gate: gate,
    pauseSecure: pauseSecure, resumeSecure: resumeSecure, applyPrivacy: applyPrivacy,
    reset: reset, wipeAll: wipeAll,
    testMode: function(on){ testing = !!on; }
  };

  /* =================================================================
     Einstellungen -> Sicherheit (Slot settings:sections)
     ================================================================= */
  var SCSS = "<style>" +
    ".lk{display:grid;gap:16px;min-width:0}.lk>*{min-width:0}" +
    ".lk .lk-g{display:grid;gap:10px;padding-top:14px;border-top:1px solid var(--line)}.lk .lk-g:first-of-type{border-top:0;padding-top:0}" +
    ".lk h3{margin:0;font:var(--t-h2);letter-spacing:var(--ls-h2)}" +
    ".lk .seg{display:flex;flex-wrap:wrap}.lk .seg button{flex:1 1 auto;min-height:44px}" +
    ".lk .lk-r{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}" +
    ".lk .lk-bt{display:flex;flex-wrap:wrap;gap:10px}.lk .lk-bt .btn{min-height:44px}" +
    ".lk .lk-st{min-height:1.4em}" +
    "</style>";
  var secUi = {el: null};
  function secSub(){
    if(!available()) return t("lock.sub.nurApp", null, "Nur in der App");
    if(!S.enabled) return t("lock.sub.aus", null, "Aus");
    return S.methode === "pin" ? t("lock.sub.pin", null, "An · App-PIN") : t("lock.sub.geraet", null, "An · Biometrie / Geräte-PIN");
  }
  function seg(id, aria, items, cur){
    return '<div class="seg" role="group" id="' + id + '" aria-label="' + esc(aria) + '">' + items.map(function(i){
      return '<button type="button" data-v="' + esc(i.v) + '" aria-pressed="' + (String(i.v) === String(cur)) + '">' + esc(i.l) + "</button>";
    }).join("") + "</div>";
  }
  function secHtml(){
    return SCSS + '<div class="lk">' +
      '<p class="dim">' + esc(t("lock.intro", null, "Die App-Sperre fragt beim Start und nach einer Zeit im Hintergrund nach Fingerabdruck, Gesicht oder Geräte-PIN. Zusätzlich gibt es eine eigene App-PIN. Alles bleibt auf diesem Gerät.")) + "</p>" +
      '<div class="msg warn" id="lkNurApp" hidden>' + esc(t("lock.nurApp", null, "Die App-Sperre gibt es nur in der installierten App.")) + "</div>" +
      '<div class="msg warn" id="lkDeg" hidden>' + esc(t("lock.degraded", null, "Die Sperre ist im Moment nicht wirksam: Auf dem Gerät gibt es keine Bildschirmsperre oder Biometrie mehr und keine App-PIN. Richte eine davon ein.")) + "</div>" +
      '<div class="lk-g"><label class="chk"><input type="checkbox" class="switch" id="lkOn"><span><b>' + esc(t("lock.switch", null, "App-Sperre")) + "</b></span></label>" +
        '<div class="lk-bt"><button type="button" class="btn ghost sm" id="lkNow" hidden>' + esc(t("lock.jetzt", null, "Jetzt sperren")) + "</button></div></div>" +
      '<div class="lk-g"><h3>' + esc(t("lock.methode", null, "Entsperren mit")) + "</h3>" +
        seg("lkMeth", t("lock.methode", null, "Entsperren mit"), [{v: "geraet", l: t("lock.methode.geraet", null, "Biometrie / Geräte-PIN")}, {v: "pin", l: t("lock.methode.pin", null, "Nur App-PIN")}], S.methode) +
        '<p class="dim" id="lkBioInfo"></p></div>' +
      '<div class="lk-g"><h3>' + esc(t("lock.timeout", null, "Sperren nach")) + "</h3>" +
        seg("lkTime", t("lock.timeout", null, "Sperren nach"), TIMEOUTS.map(function(m){ return {v: m, l: m === 0 ? t("lock.timeout.0", null, "Sofort") : t("lock.timeout.n", {n: m}, "{n} Min.")}; }), S.timeoutMin) +
        '<p class="dim">' + esc(t("lock.timeout.hint", null, "So lange darf die App im Hintergrund bleiben, bevor beim Zurückkehren entsperrt werden muss.")) + "</p></div>" +
      '<div class="lk-g"><h3>' + esc(t("lock.pin.titel", null, "App-PIN")) + '</h3><p class="dim" id="lkPinState"></p>' +
        '<div class="field" id="lkCurF"><label for="lkCur">' + esc(t("lock.pin.cur", null, "Aktuelle PIN")) + '</label><input class="input" id="lkCur" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off"></div>' +
        '<div class="lk-r"><div class="field"><label for="lkNew">' + esc(t("lock.pin.neu", null, "Neue PIN (4 bis 8 Ziffern)")) + '</label><input class="input" id="lkNew" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="new-password"></div>' +
        '<div class="field"><label for="lkNew2">' + esc(t("lock.pin.neu2", null, "PIN wiederholen")) + '</label><input class="input" id="lkNew2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="new-password"></div></div>' +
        '<div class="lk-bt"><button type="button" class="btn" id="lkPinSave">' + esc(t("lock.pin.speichern", null, "PIN speichern")) + '</button><button type="button" class="btn ghost" id="lkPinDel" hidden>' + esc(t("lock.pin.entfernen", null, "PIN entfernen")) + "</button></div>" +
        '<p class="dim">' + esc(t("lock.pin.hinweis", null, "Die PIN liegt nur als Hash im sicheren Speicher des Geräts (PBKDF2, 100.000 Runden). Nach 5 Fehlversuchen wächst die Wartezeit; nach 10 bleibt nur das Zurücksetzen durch Löschen aller Daten.")) + "</p></div>" +
      '<div class="lk-g"><label class="chk"><input type="checkbox" class="switch" id="lkHide"><span><b>' + esc(t("lock.verbergen", null, "Inhalte in der App-Übersicht verbergen")) + "</b></span></label>" +
        '<p class="dim">' + esc(t("lock.verbergen.hint", null, "Die App erscheint in der Android-App-Übersicht leer; Bildschirmfotos und Bildschirmaufnahmen sind dann nicht möglich. Standard: aus.")) + "</p></div>" +
      '<div class="lk-g"><h3>' + esc(t("lock.backup.titel", null, "Passwort für die automatische Sicherung")) + '</h3><p class="dim" id="lkBpState"></p>' +
        '<div class="field"><label for="lkBp">' + esc(t("lock.backup.feld", null, "Passwort (mindestens 8 Zeichen)")) + '</label><input class="input" id="lkBp" type="password" autocomplete="new-password" spellcheck="false"></div>' +
        '<div class="lk-bt"><button type="button" class="btn" id="lkBpSave">' + esc(t("lock.backup.speichern", null, "Passwort speichern")) + '</button><button type="button" class="btn ghost" id="lkBpDel" hidden>' + esc(t("lock.backup.entfernen", null, "Passwort entfernen")) + "</button></div>" +
        '<p class="dim">' + esc(t("lock.backup.hint", null, "Mit Passwort wird die tägliche Sicherung auf dem Gerät verschlüsselt (AES-256-GCM, Schlüssel per PBKDF2). Notiere das Passwort: ohne es lässt sich die Sicherung nicht wiederherstellen. Argon2 bietet WebCrypto nicht; wähle deshalb eine lange Passphrase.")) + "</p>" +
        '<p class="dim" id="lkBpWeb" hidden>' + esc(t("lock.backup.web", null, "Im Browser liegt das Passwort ungeschützt im Speicher des Browsers; die App legt es im sicheren Speicher des Geräts ab.")) + "</p></div>" +
      '<p class="lk-st dim" id="lkNote" role="status" aria-live="polite"></p></div>';
  }
  function secBind(sec){
    var $ = function(id){ return sec.querySelector("#" + id); };
    function note(text, kind){ var n = $("lkNote"); if(!n) return; n.textContent = text || ""; n.style.color = kind === "bad" ? "var(--coral)" : kind === "ok" ? "var(--mint)" : ""; }
    async function refresh(){
      var art = !available(), info = art ? {plugin: false, available: false, deviceSecure: false, type: 0} : await biometryInfo();
      $("lkNurApp").hidden = !art;
      $("lkDeg").hidden = !(BL.lock.degraded && S.enabled);
      ["lkOn", "lkHide", "lkPinSave", "lkPinDel", "lkBpSave", "lkBpDel", "lkNow"].forEach(function(id){ var n = $(id); if(n && art) n.disabled = true; });
      $("lkOn").checked = S.enabled; $("lkHide").checked = S.verbergen;
      $("lkNow").hidden = !(S.enabled && !art);
      Array.prototype.forEach.call($("lkMeth").children, function(b){ b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === S.methode)); });
      Array.prototype.forEach.call($("lkTime").children, function(b){ b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(S.timeoutMin))); });
      var du = deviceUsable(info);
      $("lkBioInfo").textContent = !info.plugin ? t("lock.bio.keinPlugin", null, "Biometrie und Geräte-PIN sind in dieser Ansicht nicht verfügbar.") :
        info.available ? t("lock.bio.verfuegbar", null, "Biometrie ist eingerichtet. Im System-Dialog steht auch die Geräte-PIN zur Wahl.") :
        du ? t("lock.bio.nurPin", null, "Keine Biometrie eingerichtet; die Geräte-PIN wird verwendet.") : t("lock.bio.keine", null, "Auf diesem Gerät ist weder Biometrie noch eine Bildschirmsperre eingerichtet. Verwende die App-PIN.");
      $("lkPinState").textContent = S.pin ? t("lock.pin.gesetzt", null, "Eine App-PIN ist gesetzt.") : t("lock.pin.keine", null, "Keine App-PIN gesetzt.");
      $("lkCurF").hidden = !S.pin; $("lkPinDel").hidden = !S.pin;
      $("lkPinSave").textContent = S.pin ? t("lock.pin.aendern", null, "PIN ändern") : t("lock.pin.speichern", null, "PIN speichern");
      var pw = await BL.secure.get(BL.secure.KEYS.backupPw);
      $("lkBpState").textContent = pw ? t("lock.backup.gesetzt", null, "Passwort hinterlegt: die automatische Sicherung wird verschlüsselt.") : t("lock.backup.keins", null, "Kein Passwort: die automatische Sicherung ist unverschlüsselt.");
      $("lkBpDel").hidden = !pw; $("lkBpWeb").hidden = !BL.secure.insecure;
      syncRow();
    }
    secUi.refresh = refresh;
    /* Untertitel in der Startliste der Einstellungen nachführen (die Liste zeichnet sich nur bei Slot-Änderungen neu) */
    function syncRow(){
      try{ var rt = sec.getRootNode(), r = rt && rt.querySelector && rt.querySelector('[data-page="ext-sicherheit"] small'); if(r) r.textContent = secSub(); }catch(e){}
    }
    $("lkOn").addEventListener("change", async function(ev){
      var box = ev.target, want = box.checked;
      box.disabled = true;
      var r = want ? await enable({}) : await disable({pin: $("lkCur").value});
      box.disabled = false;
      if(!r.ok){ box.checked = !want; note(r.fehler, "bad"); }
      else{ note(want ? t("lock.ein.ok", null, "App-Sperre ist an.") : t("lock.aus.ok", null, "App-Sperre ist aus."), "ok"); $("lkCur").value = ""; }
      refresh(); BL.emit("lock:settings", settings());
    });
    $("lkMeth").addEventListener("click", async function(ev){
      var b = ev.target.closest && ev.target.closest("button[data-v]"); if(!b) return;
      var m = b.getAttribute("data-v");
      if(m === S.methode) return;
      if(m === "pin" && !S.pin){ note(t("lock.err.pinNoetig", null, "Lege zuerst eine App-PIN fest."), "bad"); $("lkNew").focus(); return; }
      if(m === "geraet" && !deviceUsable(await biometryInfo())){ note(t("lock.err.keinGeraet", null, "Auf diesem Gerät ist keine Bildschirmsperre oder Biometrie eingerichtet."), "bad"); return; }
      setSettings({methode: m}); note(t("lock.gespeichert", null, "Gespeichert."), "ok"); refresh();
    });
    $("lkTime").addEventListener("click", function(ev){
      var b = ev.target.closest && ev.target.closest("button[data-v]"); if(!b) return;
      setSettings({timeoutMin: parseInt(b.getAttribute("data-v"), 10)}); note(t("lock.gespeichert", null, "Gespeichert."), "ok"); refresh();
    });
    $("lkHide").addEventListener("change", function(ev){
      setSettings({verbergen: ev.target.checked}); note(t("lock.gespeichert", null, "Gespeichert."), "ok");
      if(ev.target.checked && !priv() && available()) note(t("lock.verbergen.web", null, "Gespeichert. Wirksam wird die Einstellung nur in der installierten App."), "");
    });
    $("lkNow").addEventListener("click", function(){ lockNow({}); });
    $("lkPinSave").addEventListener("click", async function(){
      var cur = $("lkCur").value, a = $("lkNew").value, b = $("lkNew2").value;
      if(!validPin(a)){ note(t("lock.err.pinFormat", null, "Die PIN braucht 4 bis 8 Ziffern."), "bad"); return; }
      if(a !== b){ note(t("lock.err.pinGleich", null, "Die beiden PINs stimmen nicht überein."), "bad"); return; }
      if(S.pin && !(await verifyPin(cur))){ note(t("lock.err.pinAktuell", null, "Die aktuelle PIN stimmt nicht."), "bad"); return; }
      var r = await setPin(a);
      if(!r.ok){ note(r.fehler, "bad"); return; }
      $("lkCur").value = ""; $("lkNew").value = ""; $("lkNew2").value = "";
      note(t("lock.pin.ok", null, "App-PIN gespeichert."), "ok"); refresh(); BL.emit("lock:settings", settings());
    });
    $("lkPinDel").addEventListener("click", async function(){
      if(S.enabled && S.methode === "pin"){ note(t("lock.err.pinPflicht", null, "Die Sperre nutzt nur die App-PIN. Stelle zuerst auf Biometrie / Geräte-PIN um oder schalte die Sperre aus."), "bad"); return; }
      if(!(await verifyPin($("lkCur").value))){ note(t("lock.err.pinAktuell", null, "Die aktuelle PIN stimmt nicht."), "bad"); return; }
      await clearPin(); $("lkCur").value = "";
      note(t("lock.pin.entfernt", null, "App-PIN entfernt."), "ok"); refresh(); BL.emit("lock:settings", settings());
    });
    $("lkBpSave").addEventListener("click", async function(){
      var pw = $("lkBp").value, c = BL.crypto ? BL.crypto.checkPassword(pw) : {ok: pw.length >= 8};
      if(!c.ok){ note(t("backup.err.weak_password", null, "Das Passwort ist zu kurz (mindestens 8 Zeichen)."), "bad"); return; }
      var ok = await BL.secure.set(BL.secure.KEYS.backupPw, pw);
      $("lkBp").value = "";
      note(ok ? t("lock.backup.ok", null, "Passwort gespeichert. Die nächste automatische Sicherung ist verschlüsselt.") : t("lock.err.speicher", null, "Die PIN konnte nicht im sicheren Speicher abgelegt werden."), ok ? "ok" : "bad"); refresh();
    });
    $("lkBpDel").addEventListener("click", async function(){
      await BL.secure.del(BL.secure.KEYS.backupPw);
      note(t("lock.backup.entfernt", null, "Passwort entfernt. Neue automatische Sicherungen sind unverschlüsselt."), "ok"); refresh();
    });
    BL.on("lock:degraded", refresh);
    /* Verfügbarkeit von Biometrie / Bildschirmsperre neu prüfen: beim Öffnen der Seite (data-off fällt weg), beim Zurückkehren in die App (resume; Fingerabdruck im System eingerichtet) und beim Öffnen der Einstellungen */
    function recheck(){ if(sec.isConnected && !sec.hasAttribute("data-off") && available()) refresh(); }
    BL.on("app:resume", recheck);
    BL.on("view", function(tt){ if(tt === "einstellungen") recheck(); });
    try{ new MutationObserver(function(){ recheck(); }).observe(sec, {attributes: true, attributeFilter: ["data-off"]}); }catch(e){}
    refresh();
  }
  function registerSection(){
    if(!BL.ui || !BL.ui.ext) return;
    BL.ui.ext.add("settings:sections", {id: "sicherheit", group: "sicher", order: 10, icon: "lock", terms: ["App-Sperre", "PIN", "Passwort", "Verschlüsselung", "Inhalte verbergen"],
      titel: function(){ return t("lock.title", null, "Sicherheit"); },
      untertitel: secSub,
      html: secHtml, bind: secBind});
  }
  /* BL.ui entsteht erst in 62-ui.js (nach dieser Datei): Registrierung, sobald der Kern fertig geladen ist */
  Promise.resolve().then(function(){ addIcon(); registerSection(); });
})();
