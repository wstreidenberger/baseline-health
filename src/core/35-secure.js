/* ===================================================================
   BL.secure – API-Schlüssel im sicheren Speicher
   Besitzer: WP-C (PLAN.md 5.1).
   Nativ: @aparajita/capacitor-secure-storage (Android: AES-GCM mit KeyStore-Schlüssel, iOS: Keychain) über window.Cap.SecureStorage.
   Web (nur Entwicklung/Tests): localStorage unter „bl.sec.<key>“, dann ist BL.secure.insecure === true und die Einstellungen weisen darauf hin.
   Schlüssel stehen nie in IndexedDB, nie im Export/Backup und werden nie geloggt.
   Stufe 2: zusätzlich die Hash-Zeile der App-PIN (lockPin, core/36-lock.js) und das Passwort der verschlüsselten Auto-Sicherung (backupPw, core/90-backup.js).
   Alle Schlüssel gelten geräteweit, auch mit mehreren Profilen (der Web-Rückfall benutzt deshalb localStorage ohne Profil-Präfix).
   =================================================================== */
var SEC_PREFIX = "baseline_";
var SEC_KEYS = { anthropic:"bl.apikey.anthropic", openai:"bl.apikey.openai", lockPin:"bl.lock.pin", backupPw:"bl.backup.pw",
  cloudAccess:"bl.cloud.access", cloudRefresh:"bl.cloud.refresh", cloudClient:"bl.cloud.client" };   /* Cloud-Anmeldung (core/92-cloud.js); eraseAll löscht alle Schlüssel dieser Liste */
/* Web-Rückfall: geräteweit (kein Profil-Präfix wie bei LS), sonst fände ein Nebenprofil die PIN der Sperre nicht */
var secWeb = {
  get:function(k){ try{ return localStorage.getItem("bl.sec." + k); }catch(e){ return null; } },
  set:function(k, v){ try{ localStorage.setItem("bl.sec." + k, v); return true; }catch(e){ return false; } },
  del:function(k){ try{ localStorage.removeItem("bl.sec." + k); }catch(e){} }
};
var secInit = null;

function secPlugin(){
  var c = window.Cap;
  if(!c || !c.isNative) return null;
  return c.SecureStorage || c.secureStorage || null;
}
/* Liefert das Plugin erst nach setKeyPrefix. Wichtig: das Plugin-Objekt nie als Promise-Ergebnis zurückgeben – Capacitor-Plugins sind Proxys,
   die für JEDE Eigenschaft (auch "then") eine Methode liefern; ein Promise, das mit dem Plugin aufgelöst wird, ruft plugin.then() auf und bleibt
   für immer hängen (nur auf echten Geräten, Web-Attrappen sind gewöhnliche Objekte). Deshalb: Promise<boolean>, Plugin danach synchron holen. */
function secReady(){
  var p = secPlugin(); if(!p) return Promise.resolve(false);
  if(!secInit){
    secInit = (typeof p.setKeyPrefix === "function" ? p.setKeyPrefix(SEC_PREFIX) : Promise.resolve()).catch(function(){}).then(function(){ return true; });
  }
  return secInit;
}

BL.secure = {
  /** true, solange kein nativer Schlüsselspeicher vorhanden ist (Web-Entwicklung): Schlüssel liegen dann im localStorage. */
  insecure: !secPlugin(),
  KEYS: SEC_KEYS,
  /** -> Promise<string|null> */
  get: async function(key){
    try{
      var p = (await secReady()) ? secPlugin() : null;
      if(p){ var v = await p.get(key, false); return typeof v === "string" && v ? v : null; }
    }catch(e){ return null; }
    return secWeb.get(key) || null;
  },
  /** -> Promise<boolean> */
  set: async function(key, value){
    value = String(value == null ? "" : value);
    if(!value) return BL.secure.del(key);
    try{
      var p = (await secReady()) ? secPlugin() : null;
      if(p){ await p.set(key, value, false); return true; }
    }catch(e){ return false; }
    return secWeb.set(key, value);
  },
  /** -> Promise<boolean> */
  del: async function(key){
    try{
      var p = (await secReady()) ? secPlugin() : null;
      if(p){ try{ await p.remove(key); }catch(e){} return true; }
    }catch(e){ return false; }
    secWeb.del(key);
    return true;
  },
  /** Altstand: localStorage["bl.apikey"] (Browser-Version) in den sicheren Speicher übernehmen und löschen. */
  migrate: async function(){
    var old = LS.get("bl.apikey");
    if(!old) return false;
    var have = await BL.secure.get(SEC_KEYS.anthropic);
    var ok = true;
    if(!have) ok = await BL.secure.set(SEC_KEYS.anthropic, old);
    if(ok) LS.del("bl.apikey");
    return ok;
  }
};
/* Migration früh anstoßen (asynchron, Fehler egal); BL.ai.status() wartet ebenfalls darauf */
var secMigration = Promise.resolve().then(function(){ return BL.secure.migrate(); }).catch(function(){ return false; });
/* Schlüsselstatus früh holen, damit synchrone Anzeigen (BL.ai.keySeen) stimmen. aiKey/aiKeySeen stehen in 30-ai.js. */
secMigration.then(function(){ return Promise.all([aiKey("anthropic"), aiKey("openai")]); }).then(function(r){ aiKeySeen.anthropic = !!r[0]; aiKeySeen.openai = !!r[1]; }).catch(function(){});
