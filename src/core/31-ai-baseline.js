/* ===================================================================
   KI-Anbieter 3: Baseline-Guthaben (Coach über den Server von Baseline Cloud, ohne eigenen Schlüssel)
   Gleiches Nachrichtenformat und gleicher Stream wie Anthropic (anthTurn in 31-ai-anthropic.js); nur der Weg ist ein anderer:
   POST BASE/api/coach/messages mit dem Anmelde-Token der Cloud (BL.cloud.fetchRaw), ohne x-api-key. Modell, Grenzen, Wellness-Rahmen und
   Werkzeugsperre erzwingt der Server (server/src/coach/policy.ts); der Status (aktiviert, Modell, Restkontingent) kommt von GET /api/coach/status.
   Nur Funktionsdefinitionen, keine Nebenwirkungen beim Laden (die Datei wird auch ins Artifact gemischt; dort ist BL.cloud.available() falsch).
   =================================================================== */

/** Anbieter nutzbar? Cloud verfügbar (App-Build, Hauptprofil, Adresse) und angemeldet. */
function blCoachAvailable(){
  try{ return !!(BL.cloud && BL.cloud.available() && BL.cloud.state().loggedIn); }catch(e){ return false; }
}
/** Serverstatus des Coach-Guthabens (gemerkt, force = neu holen) oder null (nicht angemeldet, Fehler) */
async function blCoachStatus(force){
  if(!blCoachAvailable()) return null;
  try{ return await BL.cloud.coachStatus({force:!!force}); }catch(e){ return null; }
}
/** Gemerkter Status ohne Netzaufruf */
function blCoachStatusCached(){
  try{ return BL.cloud && BL.cloud.coachStatusCached ? BL.cloud.coachStatusCached() : null; }catch(e){ return null; }
}
/** Ein Modellzug über den Server. req wie bei anthTurn. */
async function blTurn(req){
  req.send = function(body, signal){
    return BL.cloud.fetchRaw("POST", "/api/coach/messages", {body:body, signal:signal, headers:{"Content-Type":"application/json", "Accept":"text/event-stream"}});
  };
  req.host = BL.cloud.host();
  req.key = "";
  req.noRetry = true;   /* eine Wiederholung würde das Tageskontingent ein zweites Mal verbrauchen */
  try{ return await anthTurn(req); }
  finally{ try{ BL.cloud.coachStale(); }catch(e){} }
}
