/* ===================================================================
   1. STORE
   =================================================================== */
/* STORE BACKENDS ====================================================
 * Oberfläche (Backend "local" = IndexedDB, siehe 11-store-local.js). Jedes Backend ist
 * eine async-Funktion, die ein Objekt mit dieser Oberfläche liefert oder null:
 *
 *   store.doc("coll/id")        -> DocumentReference
 *        .get()                 -> Promise<{id, exists, data()}>
 *        .set(obj)              -> Promise   (ersetzt das Dokument)
 *        .update(patch)         -> Promise   (mergt Felder, Dokument muss existieren)
 *        .delete()              -> Promise
 *        .onSnapshot(next, err) -> Unsubscribe
 *        .collection(sub)       -> CollectionReference
 *   store.collection("coll")    -> CollectionReference = Query &
 *        .doc(id?)              -> DocumentReference (ohne id: neue ID)
 *        .add(obj)              -> Promise<DocumentReference>
 *   Query:  .where(feld, op, wert)  op: == != < <= > >= in not-in array-contains
 *           .orderBy(feld, "asc"|"desc")  (höchstens eins)
 *           .limit(n)                      (1–1000)
 *           .get()                 -> Promise<{docs:[{id,exists,data()}], empty, size}>
 *           .onSnapshot(next, err) -> Unsubscribe
 * Dokumente sind flache JSON-Objekte (Warnung ab 1 MB). Keine Datei im Code darf das Backend
 * selbst ansprechen – alles läuft über BL.store().
 * ================================================================== */
var backends = {
  local: null /* wird von 11-store-local.js gesetzt: IndexedDB mit derselben Oberfläche */
};
var backendName = "local";
function wrapPrefix(ns, p){
  var w = {}, names = {};
  try{ for(var k in ns) names[k] = 1; }catch(e){}
  try{ Object.getOwnPropertyNames(ns).forEach(function(k){ names[k] = 1; }); }catch(e){}
  Object.keys(names).forEach(function(k){ var v = ns[k]; w[k] = typeof v === "function" ? v.bind(ns) : v; });
  w.collection = function(n){ return ns.collection(p + n); };
  w.doc = function(path){ return ns.doc(p + path); };
  return w;
}
/** BL.store(prefix?) -> Promise<store|null>. prefix stellt jedem Pfad ein Präfix voran (pz_, hc_, rm_, sp_). */
BL.store = async function(prefix){
  var b = backends[backendName]; if(!b) return null;
  var ns = await b(); if(!ns) return null;
  return prefix ? wrapPrefix(ns, prefix) : ns;
};
BL.storeBackend = function(){ return backendName; };

