/* ===================================================================
   BL.crypto – passwortverschlüsselter Export (PLAN-STUFE2 F4). Besitzer: C4.

   Verfahren (WebCrypto, nichts Eigenes):
     Schlüsselableitung  PBKDF2, HMAC-SHA-256, 600.000 Iterationen (OWASP-Empfehlung für PBKDF2-HMAC-SHA256), Salt 16 Byte zufällig
     Verschlüsselung     AES-GCM mit 256-Bit-Schlüssel, 96-Bit-IV zufällig, 128-Bit-Tag; die Kopfwerte (Format, Version, Iterationen, Kompression) sind als
                         zusätzlich authentifizierte Daten (AAD) gebunden: ein verändertes Kopffeld macht die Entschlüsselung unmöglich
     Kompression         gzip (CompressionStream) vor der Verschlüsselung, wenn die Laufzeit sie bietet; sonst unkomprimiert (Feld komprimiert: null)
     Passwort            wird als Unicode NFKC normalisiert (gleiche Zeichen, unterschiedliche Tastatur-Kodierung), mindestens 8 Zeichen

   Ehrlich: Argon2 (speicherharte Schlüsselableitung) gibt es in WebCrypto nicht. PBKDF2 ist rechenhart, aber nicht speicherhart; gegen Angreifer mit
   Grafikkarten-Clustern bleibt die Stärke des Passworts entscheidend (lange Passphrase statt kurzem Passwort). Ein Eigenbau von Argon2 in JavaScript würde
   auf dem Telefon sehr langsam laufen und eine nicht geprüfte Abhängigkeit bedeuten, deshalb wird er hier nicht verwendet.

   Dateiformat (JSON, Klartext-Kopf, verschlüsselter Inhalt):
     { format: "baseline-export-enc", version: 1, exportedAt, app: {version, platform},
       kdf: {name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: <base64>},
       cipher: {name: "AES-GCM", iv: <base64>, tagLength: 128},
       komprimiert: "gzip" | null, data: <base64 von Chiffretext + Tag> }
   Der Klartext ist das unveränderte Baseline-Export-JSON (format "baseline-export", siehe core/90-backup.js).

   API
     BL.crypto.available()                          -> boolean   (WebCrypto mit subtle vorhanden)
     BL.crypto.encrypt(text, password, {app})       -> Promise<string>   JSON-Text im Format oben
     BL.crypto.decrypt(jsonOderObjekt, password)    -> Promise<string>   Klartext; Fehler mit .code:
          "bad_password"   Passwort falsch oder Datei verändert (AES-GCM kann beides nicht unterscheiden)
          "bad_format"     keine gültige baseline-export-enc-Datei
          "unsupported"    neuere Version, anderer Algorithmus oder unzulässige Iterationszahl
          "no_crypto"      WebCrypto nicht verfügbar
          "weak_password"  (nur encrypt) kürzer als MIN_LENGTH
          "empty_password" (nur decrypt) leer
     BL.crypto.isEncrypted(textOderObjekt)          -> boolean   erkennt die Formatkennung, ohne zu entschlüsseln
     BL.crypto.header(textOderObjekt)               -> {version, exportedAt, app, iterations, komprimiert} | null   Kopf ohne Passwort
     BL.crypto.checkPassword(pw)                    -> {ok, laenge, stufe: 0..3}   für Anzeigen (kein Sicherheitsurteil)
     BL.crypto.FORMAT, VERSION, ITERATIONS, MIN_LENGTH
   =================================================================== */
(function(){
  "use strict";

  var FORMAT = "baseline-export-enc", VERSION = 1, ITER = 600000, MIN_ITER = 10000, MAX_ITER = 5000000;
  var SALT_BYTES = 16, IV_BYTES = 12, TAG_BITS = 128, MIN_LEN = 8;

  function t(k, p, de){
    var s = k;
    try{ if(BL.t) s = BL.t(k, p); }catch(e){}
    if(s && s !== k) return s;
    s = String(de == null ? k : de);
    if(p) Object.keys(p).forEach(function(x){ s = s.split("{" + x + "}").join(String(p[x])); });
    return s;
  }
  function err(code, de){ var e = new Error(t("backup.err." + code, null, de)); e.code = code; return e; }
  function isObject(o){ return o !== null && typeof o === "object" && !Array.isArray(o); }
  function webcrypto(){ return (typeof crypto !== "undefined" && crypto && crypto.subtle && crypto.getRandomValues) ? crypto : null; }
  function available(){ return !!webcrypto(); }

  /* ---------- Base64 und Bytes ---------- */
  function toB64(u8){
    var s = "", i, CH = 0x8000;
    for(i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(s);
  }
  function fromB64(b64){
    var bin = atob(String(b64)), n = bin.length, u = new Uint8Array(n), i;
    for(i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function utf8(text){ return new TextEncoder().encode(String(text)); }

  /* ---------- gzip ---------- */
  function canGzip(){ return typeof CompressionStream === "function" && typeof DecompressionStream === "function" && typeof Response === "function" && typeof Blob === "function"; }
  async function pipe(u8, stream){
    var out = new Blob([u8]).stream().pipeThrough(stream);
    return new Uint8Array(await new Response(out).arrayBuffer());
  }
  function gzip(u8){ return pipe(u8, new CompressionStream("gzip")); }
  function gunzip(u8){ return pipe(u8, new DecompressionStream("gzip")); }

  /* ---------- Kopf lesen und prüfen ---------- */
  function asObject(input){
    if(typeof input === "string"){
      var s = input.replace(/^﻿/, "");
      try{ return JSON.parse(s); }catch(e){ return null; }
    }
    return isObject(input) ? input : null;
  }
  function isEncrypted(input){
    if(typeof input === "string"){
      /* nur den Anfang prüfen, damit ein großer Klartext-Export nicht komplett geparst wird: die Kennung steht im Kopf (wir schreiben format zuerst) */
      if(!/"format"\s*:\s*"baseline-export-enc"/.test(input.slice(0, 2000))) return false;
    }
    var o = asObject(input);
    return !!o && o.format === FORMAT;
  }
  /** prüft Aufbau und Wertebereiche; liefert das Objekt oder wirft bad_format / unsupported */
  function validate(o){
    if(!isObject(o) || o.format !== FORMAT) throw err("bad_format", "Das ist keine verschlüsselte Baseline-Sicherung.");
    if(typeof o.version !== "number" || o.version < 1) throw err("bad_format", "Das ist keine verschlüsselte Baseline-Sicherung.");
    if(o.version > VERSION) throw err("unsupported", "Diese Sicherung stammt aus einer neueren Version von Baseline. Bitte die App aktualisieren.");
    var k = o.kdf, c = o.cipher;
    if(!isObject(k) || !isObject(c) || typeof o.data !== "string" || typeof k.salt !== "string" || typeof c.iv !== "string") throw err("bad_format", "Das ist keine verschlüsselte Baseline-Sicherung.");
    if(k.name !== "PBKDF2" || k.hash !== "SHA-256" || c.name !== "AES-GCM" || (c.tagLength != null && c.tagLength !== TAG_BITS)) throw err("unsupported", "Diese Sicherung nutzt ein Verfahren, das diese Version nicht kennt.");
    if(typeof k.iterations !== "number" || !isFinite(k.iterations) || Math.floor(k.iterations) !== k.iterations || k.iterations < MIN_ITER || k.iterations > MAX_ITER) throw err("unsupported", "Die Sicherung enthält eine unzulässige Iterationszahl.");
    if(o.komprimiert != null && o.komprimiert !== "gzip") throw err("unsupported", "Diese Sicherung nutzt ein Verfahren, das diese Version nicht kennt.");
    return o;
  }
  function header(input){
    var o = asObject(input);
    try{ validate(o); }catch(e){ return null; }
    return {version: o.version, exportedAt: o.exportedAt || null, app: o.app || null, iterations: o.kdf.iterations, komprimiert: o.komprimiert || null};
  }

  /* ---------- Schlüssel ---------- */
  function normPw(pw){
    var s = String(pw == null ? "" : pw);
    try{ s = s.normalize("NFKC"); }catch(e){}
    return s;
  }
  async function deriveKey(pw, salt, iterations, usages){
    var s = webcrypto().subtle;
    var base = await s.importKey("raw", utf8(normPw(pw)), "PBKDF2", false, ["deriveKey"]);
    return s.deriveKey({name: "PBKDF2", salt: salt, iterations: iterations, hash: "SHA-256"}, base, {name: "AES-GCM", length: 256}, false, usages);
  }
  /** zusätzlich authentifizierte Daten: bindet die Kopfwerte an den Chiffretext */
  function aad(version, iterations, komprimiert){ return utf8([FORMAT, version, iterations, komprimiert || "none"].join("|")); }

  /* ---------- verschlüsseln / entschlüsseln ---------- */
  async function encrypt(text, password, opts){
    opts = opts || {};
    var w = webcrypto();
    if(!w) throw err("no_crypto", "Verschlüsselung ist in dieser Umgebung nicht verfügbar.");
    var pw = normPw(password);
    if(pw.length < MIN_LEN) throw err("weak_password", "Das Passwort ist zu kurz (mindestens 8 Zeichen).");
    var plain = utf8(text), komp = null;
    if(canGzip() && opts.komprimieren !== false){
      try{ plain = await gzip(plain); komp = "gzip"; }catch(e){ plain = utf8(text); komp = null; }
    }
    var salt = w.getRandomValues(new Uint8Array(SALT_BYTES)), iv = w.getRandomValues(new Uint8Array(IV_BYTES));
    var iterations = opts.iterations > 0 ? Math.floor(opts.iterations) : ITER;   /* nur Tests dürfen die Zahl senken (Mindestwert gilt beim Entschlüsseln) */
    var key = await deriveKey(pw, salt, iterations, ["encrypt"]);
    var ct = new Uint8Array(await w.subtle.encrypt({name: "AES-GCM", iv: iv, tagLength: TAG_BITS, additionalData: aad(VERSION, iterations, komp)}, key, plain));
    var app = opts.app || {version: BL.version, platform: (typeof window !== "undefined" && window.Cap && window.Cap.platform) || "web"};
    /* format steht ganz vorn: isEncrypted() erkennt die Datei am Anfang, ohne sie komplett zu parsen */
    return JSON.stringify({
      format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), app: app,
      kdf: {name: "PBKDF2", hash: "SHA-256", iterations: iterations, salt: toB64(salt)},
      cipher: {name: "AES-GCM", iv: toB64(iv), tagLength: TAG_BITS},
      komprimiert: komp, data: toB64(ct)
    });
  }

  async function decrypt(input, password){
    var w = webcrypto();
    if(!w) throw err("no_crypto", "Verschlüsselung ist in dieser Umgebung nicht verfügbar.");
    var o = asObject(input);
    validate(o);
    var pw = normPw(password);
    if(!pw) throw err("empty_password", "Bitte ein Passwort eingeben.");
    var salt, iv, ct;
    try{ salt = fromB64(o.kdf.salt); iv = fromB64(o.cipher.iv); ct = fromB64(o.data); }
    catch(e){ throw err("bad_format", "Das ist keine verschlüsselte Baseline-Sicherung."); }
    if(salt.length < 8 || iv.length !== IV_BYTES || ct.length < TAG_BITS / 8) throw err("bad_format", "Das ist keine verschlüsselte Baseline-Sicherung.");
    var key = await deriveKey(pw, salt, o.kdf.iterations, ["decrypt"]), plain;
    try{
      plain = new Uint8Array(await w.subtle.decrypt({name: "AES-GCM", iv: iv, tagLength: TAG_BITS, additionalData: aad(o.version, o.kdf.iterations, o.komprimiert)}, key, ct));
    }catch(e){ throw err("bad_password", "Das Passwort ist falsch oder die Datei wurde verändert."); }
    if(o.komprimiert === "gzip"){
      if(!canGzip()) throw err("unsupported", "Diese Umgebung kann die komprimierte Sicherung nicht entpacken.");
      try{ plain = await gunzip(plain); }catch(e){ throw err("bad_format", "Der Inhalt der Sicherung ist beschädigt."); }
    }
    return new TextDecoder("utf-8").decode(plain);
  }

  /** Anzeigehilfe für Passwortfelder (kein Sicherheitsurteil): Länge und grobe Stufe nach Länge und Zeichenarten */
  function checkPassword(pw){
    var s = normPw(pw), n = s.length, kinds = 0;
    if(/[a-zäöüß]/.test(s)) kinds++;
    if(/[A-ZÄÖÜ]/.test(s)) kinds++;
    if(/[0-9]/.test(s)) kinds++;
    if(/[^A-Za-z0-9äöüÄÖÜß]/.test(s)) kinds++;
    var stufe = n < MIN_LEN ? 0 : (n >= 16 || (n >= 12 && kinds >= 3)) ? 3 : (n >= 12 || kinds >= 3) ? 2 : 1;
    return {ok: n >= MIN_LEN, laenge: n, stufe: stufe};
  }

  BL.crypto = {
    FORMAT: FORMAT, VERSION: VERSION, ITERATIONS: ITER, MIN_LENGTH: MIN_LEN,
    available: available, encrypt: encrypt, decrypt: decrypt, isEncrypted: isEncrypted, header: header, checkPassword: checkPassword
  };
})();
