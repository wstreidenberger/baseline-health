/* ===================================================================
   BL.files – Dateien speichern/teilen, Dateien und Bilder wählen, Kamera, Links, Bild verkleinern
   Besitzer: WP-A (PLAN.md 6.1).

   Nativ (Capacitor, window.Cap.isNative): Filesystem + Share, FilePicker, Camera, Browser.
   Im Browser (Tests, Entwicklung): <a download>, <input type=file>, window.open. Dieselbe Oberfläche in beiden Fällen.

   saveText({filename, data, mime})    -> {ok, via:'share'|'download', uri?, canceled?}
   pickFiles({types, multiple, as})    -> [{name, mime, size, blob, base64?|text?}]   (as: 'base64' (Standard) | 'text' | 'blob')
   pickImages({limit})                 -> [{name, mime, size, base64, width, height}]
   takePhoto({name})                   -> {name, mime:'image/jpeg', base64} | null (abgebrochen)
   openUrl(url)                        -> Promise (nur http, https, mailto)
   openApp(url)                        -> Promise (http/https an eine andere App, z. B. Claude; Rückfall openUrl)
   copyText(text) -> Promise<boolean>; readClipboard() -> Promise<string>; canShare(); shareText({title, text}) -> {ok, via} | {ok:false, canceled}
   downscale(base64, mime, maxEdge, q) -> Promise<{base64, mime:'image/jpeg', width, height}>
   Hilfen: blobToBase64, base64ToBlob, base64ToText, textToBase64
   =================================================================== */
(function(){
  "use strict";

  function cap(){ return window.Cap || null; }
  function native(){ var c = cap(); return !!(c && c.isNative); }
  function cancelled(e){ return !!e && /cancel|abbruch|dismiss/i.test(String(e.message || e.code || e)); }
  function wrapErr(e, fallback){
    var m = String((e && (e.message || e.code)) || e || "");
    if(/denied|permission/i.test(m)) return new Error("Zugriff verweigert. Erlaube ihn in den Android-Einstellungen unter Apps, Baseline, Berechtigungen.");
    return e instanceof Error ? e : new Error(m || fallback);
  }

  /* ---------- Umwandlungen ---------- */
  function blobToBase64(blob){
    return new Promise(function(resolve, reject){
      var r = new FileReader();
      r.onload = function(){ var s = typeof r.result === "string" ? r.result : ""; var i = s.indexOf("base64,"); resolve(i >= 0 ? s.slice(i + 7) : ""); };
      r.onerror = function(){ reject(r.error || new Error("Datei nicht lesbar")); };
      r.readAsDataURL(blob);
    });
  }
  function base64ToBlob(b64, mime){
    var bin = atob(b64), n = bin.length, u = new Uint8Array(n), i;
    for(i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], {type: mime || "application/octet-stream"});
  }
  function base64ToText(b64){
    var bin = atob(b64), n = bin.length, u = new Uint8Array(n), i;
    for(i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(u);
  }
  function textToBase64(text){
    var u = new TextEncoder().encode(text), s = "", i, CH = 0x8000;
    for(i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH));
    return btoa(s);
  }

  /* ---------- speichern / teilen ---------- */
  function safeName(n){ return String(n || "datei").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120) || "datei"; }

  /** schneidet nie mitten in einem Surrogatpaar (sonst wäre das UTF-8 je Block kaputt) */
  function chunks(s, size, isText){
    var out = [], i = 0;
    while(i < s.length){
      var e = Math.min(s.length, i + size);
      if(isText && e < s.length){ var c = s.charCodeAt(e - 1); if(c >= 0xD800 && c <= 0xDBFF) e -= 1; }
      out.push(s.slice(i, e)); i = e;
    }
    return out.length ? out : [""];
  }

  async function writeNative(filename, data, base64){
    var C = cap(), F = C.Filesystem, dir = C.Directory.Cache, path = "shared/" + safeName(filename);
    try{   /* alte Übergabedateien (älter als 1 Tag) aufräumen */
      var l = await F.readdir({path: "shared", directory: dir}), now = Date.now();
      for(var k = 0; k < (l.files || []).length; k++){ var f = l.files[k]; if(f.mtime && now - f.mtime > 864e5) await F.deleteFile({path: "shared/" + f.name, directory: dir}); }
    }catch(e){}
    var parts = chunks(String(data), 2097152, !base64), r = null, i;   /* 2097152 ist durch 4 teilbar (Base64-Blöcke bleiben gültig) */
    var enc = base64 ? undefined : C.Encoding.UTF8;
    r = await F.writeFile({path: path, data: parts[0], directory: dir, encoding: enc, recursive: true});
    for(i = 1; i < parts.length; i++) await F.appendFile({path: path, data: parts[i], directory: dir, encoding: enc});
    return r.uri;
  }

  function downloadWeb(filename, blob){
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = safeName(filename); a.rel = "noopener"; a.style.display = "none";
    document.body.appendChild(a); a.click();
    setTimeout(function(){ try{ a.remove(); URL.revokeObjectURL(url); }catch(e){} }, 4000);
  }

  async function saveFile(o, base64){
    o = o || {};
    var filename = safeName(o.filename), mime = o.mime || (base64 ? "application/octet-stream" : "application/json");
    var data = o.data == null ? "" : o.data;
    if(native()){
      try{
        var uri = await writeNative(filename, base64 ? data : String(data), base64);
        await cap().Share.share({title: filename, files: [uri], dialogTitle: "Datei speichern oder teilen"});
        return {ok: true, via: "share", uri: uri};
      }catch(e){
        if(cancelled(e)) return {ok: false, canceled: true, via: "share"};
        throw wrapErr(e, "Datei konnte nicht geteilt werden");
      }
    }
    var blob = base64 ? base64ToBlob(String(data), mime) : new Blob([String(data)], {type: mime + ";charset=utf-8"});
    downloadWeb(filename, blob);
    return {ok: true, via: "download"};
  }

  /* ---------- Dateien wählen ---------- */
  function pickWeb(accept, multiple, capture){
    return new Promise(function(resolve){
      var input = document.createElement("input"), done = false;
      input.type = "file"; if(accept) input.accept = accept; input.multiple = !!multiple;
      if(capture) input.setAttribute("capture", capture);
      input.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;width:1px;height:1px";
      document.body.appendChild(input);
      function fin(list){ if(done) return; done = true; window.removeEventListener("focus", onFocus); try{ input.remove(); }catch(e){} resolve(list); }
      function onFocus(){ setTimeout(function(){ if(!done && !(input.files && input.files.length)) fin([]); }, 900); }
      input.addEventListener("change", function(){ fin(Array.prototype.slice.call(input.files || [])); });
      input.addEventListener("cancel", function(){ fin([]); });
      if(!("oncancel" in input)) window.addEventListener("focus", onFocus, {once: true});
      input.click();
    });
  }

  async function blobOfNative(f){
    var C = cap(), url = f.webPath || (f.path && C.Capacitor && C.Capacitor.convertFileSrc ? C.Capacitor.convertFileSrc(f.path) : null);
    if(url){ try{ var r = await fetch(url); if(r.ok) return await r.blob(); }catch(e){} }
    if(f.path){   /* Ersatzweg über das Dateisystem-Plugin */
      var d = await C.Filesystem.readFile({path: f.path});
      return base64ToBlob(typeof d.data === "string" ? d.data : await blobToBase64(d.data), f.mimeType);
    }
    throw new Error("Datei nicht lesbar");
  }

  async function toItem(name, mime, size, blob, as){
    var o = {name: name, mime: mime || blob.type || "application/octet-stream", size: size != null ? size : blob.size, blob: blob};
    if(as === "text") o.text = await blob.text();
    else if(as !== "blob") o.base64 = await blobToBase64(blob);
    return o;
  }

  async function pickFiles(opts){
    opts = opts || {};
    var types = (opts.types || []).slice(), as = opts.as || "base64", multiple = !!opts.multiple, out = [], i;
    if(native()){
      if(types.indexOf("application/json") >= 0 && types.indexOf("application/octet-stream") < 0) types.push("application/octet-stream");   /* Android 9 und älter kennt .json nicht */
      var r;
      try{ r = await cap().FilePicker.pickFiles({types: types.length ? types : undefined, limit: multiple ? 0 : 1, readData: false}); }
      catch(e){ if(cancelled(e)) return []; throw wrapErr(e, "Dateiauswahl nicht möglich"); }
      for(i = 0; i < (r.files || []).length; i++){ var f = r.files[i]; out.push(await toItem(f.name, f.mimeType, f.size, await blobOfNative(f), as)); }
      return out;
    }
    var list = await pickWeb(types.join(","), multiple);
    for(i = 0; i < list.length; i++) out.push(await toItem(list[i].name, list[i].type, list[i].size, list[i], as));
    return out;
  }

  /* ---------- Bilder ---------- */
  async function loadBitmap(blob){
    if(window.createImageBitmap){
      try{ var b = await createImageBitmap(blob, {imageOrientation: "from-image"}); return {width: b.width, height: b.height, src: b, close: function(){ try{ b.close(); }catch(e){} }}; }
      catch(e){}
    }
    return new Promise(function(resolve, reject){
      var url = URL.createObjectURL(blob), img = new Image();
      img.onload = function(){ resolve({width: img.naturalWidth, height: img.naturalHeight, src: img, close: function(){ URL.revokeObjectURL(url); }}); };
      img.onerror = function(){ URL.revokeObjectURL(url); reject(new Error("Bild nicht lesbar")); };
      img.src = url;
    });
  }

  async function downscale(base64, mime, maxEdge, q){
    maxEdge = maxEdge || 1568; q = q == null ? 0.85 : q;
    var bmp = await loadBitmap(base64ToBlob(base64, mime || "image/jpeg"));
    try{
      var w = bmp.width, h = bmp.height, s = Math.min(1, maxEdge / Math.max(w, h));
      if(s >= 1 && /jpe?g/i.test(mime || "")) return {base64: base64, mime: "image/jpeg", width: w, height: h};
      var tw = Math.max(1, Math.round(w * s)), th = Math.max(1, Math.round(h * s));
      var cv = document.createElement("canvas"); cv.width = tw; cv.height = th;
      var cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, tw, th); cx.drawImage(bmp.src, 0, 0, tw, th);
      var url = cv.toDataURL("image/jpeg", q);
      return {base64: url.slice(url.indexOf(",") + 1), mime: "image/jpeg", width: tw, height: th};
    }finally{ bmp.close(); }
  }

  async function pickImages(opts){
    opts = opts || {};
    var limit = opts.limit || 0, out = [], i, items;
    if(native()){
      var r;
      try{ r = await cap().FilePicker.pickImages({limit: limit === 1 ? 1 : 0, readData: false}); }
      catch(e){ if(cancelled(e)) return []; throw wrapErr(e, "Bildauswahl nicht möglich"); }
      items = [];
      for(i = 0; i < (r.files || []).length; i++){ var f = r.files[i]; items.push({name: f.name, mime: f.mimeType, size: f.size, blob: await blobOfNative(f), w: f.width, h: f.height}); }
    }else{
      var list = await pickWeb("image/*", limit !== 1);
      items = list.map(function(b){ return {name: b.name, mime: b.type, size: b.size, blob: b}; });
    }
    if(limit > 1) items = items.slice(0, limit);
    for(i = 0; i < items.length; i++){
      var it = items[i], w = it.w, h = it.h;
      if(!w || !h){ try{ var bm = await loadBitmap(it.blob); w = bm.width; h = bm.height; bm.close(); }catch(e){ w = 0; h = 0; } }
      out.push({name: it.name, mime: it.mime || it.blob.type || "image/jpeg", size: it.size, base64: await blobToBase64(it.blob), width: w, height: h});
    }
    return out;
  }

  function stamp(){
    var d = new Date(), p = function(n){ return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "_" + p(d.getHours()) + p(d.getMinutes());
  }

  async function takePhoto(opts){
    opts = opts || {};
    var base = safeName(opts.name || stamp()).replace(/\.jpe?g$/i, "") + ".jpg";
    if(native()){
      var C = cap(), r;
      try{ r = await C.Camera.takePhoto({quality: 85, correctOrientation: true, saveToGallery: false}); }
      catch(e){ if(cancelled(e)) return null; throw wrapErr(e, "Kamera nicht verfügbar"); }
      var b64 = null;
      if(r.uri){ var d = await C.Filesystem.readFile({path: r.uri}); b64 = typeof d.data === "string" ? d.data : await blobToBase64(d.data); }
      else if(r.thumbnail) b64 = r.thumbnail;
      if(!b64) throw new Error("Foto konnte nicht gelesen werden");
      return {name: base, mime: "image/jpeg", base64: b64};
    }
    var list = await pickWeb("image/*", false, "environment");
    if(!list.length) return null;
    return {name: base, mime: list[0].type || "image/jpeg", base64: await blobToBase64(list[0])};
  }

  /* ---------- Links ---------- */
  async function openUrl(url){
    url = String(url || "").trim();
    if(!/^(https?:\/\/|mailto:)/i.test(url)) throw new Error("Nur http, https und mailto werden geöffnet");
    if(native()){ await cap().Browser.open({url: url}); return; }
    window.open(url, "_blank", "noopener,noreferrer");
  }
  /** Link an eine andere App geben (Android: ACTION_VIEW, damit z. B. die Claude-App den Link übernimmt, wenn sie installiert ist);
      ohne AppLauncher oder wenn das System ablehnt: wie openUrl (Custom Tab bzw. neues Fenster) */
  async function openApp(url){
    url = String(url || "").trim();
    if(!/^https?:\/\//i.test(url)) throw new Error("Nur http und https werden an andere Apps gegeben");
    if(native() && cap().AppLauncher && cap().AppLauncher.openUrl){
      try{ var r = await cap().AppLauncher.openUrl({url: url}); if(!r || r.completed !== false) return; }catch(e){}
    }
    return openUrl(url);
  }

  /* ---------- Zwischenablage, Text teilen ---------- */
  async function copyText(text){
    text = String(text == null ? "" : text);
    if(native() && cap().Clipboard){ await cap().Clipboard.write({string: text}); return true; }
    try{ if(navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(text); return true; } }catch(e){}
    try{   /* Rückfall: verstecktes Textfeld + execCommand (läuft nur innerhalb einer Tippgeste) */
      var ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;left:-9999px;top:0";
      document.body.appendChild(ta); ta.select(); var ok = document.execCommand && document.execCommand("copy"); ta.remove(); return !!ok;
    }catch(e){ return false; }
  }
  async function readClipboard(){
    if(native() && cap().Clipboard){ var r = await cap().Clipboard.read(); return (r && typeof r.value === "string") ? r.value : ""; }
    if(navigator.clipboard && navigator.clipboard.readText) return await navigator.clipboard.readText();
    throw new Error("Zwischenablage nicht lesbar");
  }
  function canShare(){ return (native() && !!cap().Share) || (typeof navigator !== "undefined" && typeof navigator.share === "function"); }
  async function shareText(o){
    o = o || {}; var text = String(o.text == null ? "" : o.text);
    if(native() && cap().Share){
      try{ await cap().Share.share({title: o.title || "Baseline", text: text, dialogTitle: o.title || "Baseline"}); return {ok:true, via:"share"}; }
      catch(e){ if(cancelled(e)) return {ok:false, canceled:true}; throw wrapErr(e, "Teilen nicht möglich"); }
    }
    if(typeof navigator.share === "function"){ try{ await navigator.share({title: o.title || "Baseline", text: text}); return {ok:true, via:"webshare"}; }catch(e){ if(cancelled(e) || (e && e.name === "AbortError")) return {ok:false, canceled:true}; throw e; } }
    throw new Error("Teilen ist hier nicht verfügbar");
  }

  /* ---------- interner Dateispeicher (nur nativ: Directory.Data, z. B. für Auto-Backups) ---------- */
  function dirOf(name){ var C = cap(); return C.Directory[name || "Data"]; }
  async function fsWrite(path, text, dirName){
    var C = cap(); if(!native()) throw new Error("Dateispeicher nur in der App verfügbar");
    var parts = chunks(String(text), 2097152, true), dir = dirOf(dirName), enc = C.Encoding.UTF8, i;
    await C.Filesystem.writeFile({path: path, data: parts[0], directory: dir, encoding: enc, recursive: true});
    for(i = 1; i < parts.length; i++) await C.Filesystem.appendFile({path: path, data: parts[i], directory: dir, encoding: enc});
    return true;
  }
  async function fsRead(path, dirName){
    var C = cap(); if(!native()) throw new Error("Dateispeicher nur in der App verfügbar");
    var r = await C.Filesystem.readFile({path: path, directory: dirOf(dirName), encoding: C.Encoding.UTF8});
    return typeof r.data === "string" ? r.data : await r.data.text();
  }
  async function fsList(path, dirName){
    var C = cap(); if(!native()) return [];
    try{ var r = await C.Filesystem.readdir({path: path, directory: dirOf(dirName)}); return (r.files || []).map(function(f){ return {name: f.name, size: f.size || 0, mtime: f.mtime || 0}; }); }
    catch(e){ return []; }
  }
  async function fsRemove(path, dirName){
    var C = cap(); if(!native()) return false;
    try{ await C.Filesystem.deleteFile({path: path, directory: dirOf(dirName)}); return true; }catch(e){ return false; }
  }

  /* Kamera, Dateiauswahl und Teilen-Dialog sind eigene Activities: die App geht kurz in den Hintergrund. Ohne diese Klammer würde die App-Sperre (Zeit 0) beim Zurückkehren
     greifen und FLAG_SECURE (Inhalte verbergen) könnte den Vorschaubildschirm der Kamera stören. pauseSecure()/resumeSecure() stehen in core/36-lock.js. */
  async function external(fn){
    var L = BL.lock;
    if(L && L.pauseSecure) L.pauseSecure();
    try{ return await fn(); }
    finally{ if(L && L.resumeSecure) L.resumeSecure(); }
  }

  BL.files = {
    isNative: native,
    writeText: fsWrite,
    readText: fsRead,
    listDir: fsList,
    removeFile: fsRemove,
    saveText: function(o){ return external(function(){ return saveFile(o, false); }); },
    saveBase64: function(o){ return external(function(){ return saveFile(o, true); }); },
    pickFiles: function(o){ return external(function(){ return pickFiles(o); }); },
    pickImages: function(o){ return external(function(){ return pickImages(o); }); },
    takePhoto: function(o){ return external(function(){ return takePhoto(o); }); },
    openUrl: openUrl,
    openApp: openApp,
    copyText: copyText,
    readClipboard: readClipboard,
    canShare: canShare,
    shareText: function(o){ return external(function(){ return shareText(o); }); },
    downscale: downscale,
    blobToBase64: blobToBase64,
    base64ToBlob: base64ToBlob,
    base64ToText: base64ToText,
    textToBase64: textToBase64
  };
})();
