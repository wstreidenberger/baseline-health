/* ===================================================================
   Dateien im Artifact (PLAN-ARTIFACT 3.4): Speichern über die Capability downloads (der Betrachter bestätigt), Links per Anker-Klick.
   Dateien wählen, Fotos und Galerie laufen unverändert über <input type="file"> (95-files.js, Browser-Pfad). Läuft nach 95-files.js und ersetzt dessen
   saveText/saveBase64/openUrl.
   =================================================================== */
(function(){
  var dlP = null;
  function dl(){
    if(!dlP) dlP = (window.claude && typeof window.claude.use === "function" ? window.claude.use("downloads") : Promise.resolve(null)).then(function(x){ return x || null; }, function(){ return null; });
    return dlP;
  }
  function safeName(n){ return String(n || "datei.txt").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120) || "datei.txt"; }
  async function save(o, base64){
    o = o || {};
    var d = await dl(), name = safeName(o.filename);
    if(!d) throw new Error("Speichern ist in dieser Ansicht nicht möglich.");
    var data = base64 ? BL.files.base64ToBlob(String(o.data || ""), o.mime) : String(o.data == null ? "" : o.data);
    if(!(typeof data === "string" ? data.length : data.size)) throw new Error("Die Datei wäre leer und wird nicht gespeichert.");
    try{ await d.save({filename: name, data: data}); return {ok: true, via: "download"}; }
    catch(e){
      var c = e && e.code;
      if(c === "declined") return {ok: false, canceled: true, via: "download"};
      if(c === "rate_limited") throw new Error("Gerade ist schon eine Speicher-Abfrage offen. Kurz warten und erneut versuchen.");
      if(c === "rejected_extension" || c === "extension_not_enabled") throw new Error("Dieser Dateityp kann hier nicht gespeichert werden (" + name + ").");
      if(c === "too_large") throw new Error("Die Datei ist für diese Ansicht zu groß.");
      throw new Error("Speichern fehlgeschlagen (" + (c || (e && e.message) || "unbekannt") + ").");
    }
  }
  BL.files.saveText = function(o){ return save(o, false); };
  BL.files.saveBase64 = function(o){ return save(o, true); };
  BL.files.openUrl = async function(url){
    url = String(url || "").trim();
    if(!/^(https?:\/\/|mailto:)/i.test(url)) throw new Error("Nur http, https und mailto werden geöffnet");
    var a = document.createElement("a");
    a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.style.display = "none";
    document.body.appendChild(a); a.click();
    setTimeout(function(){ try{ a.remove(); }catch(e){} }, 1000);
  };
})();
