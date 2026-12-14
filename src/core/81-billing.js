/* ===================================================================
   BL.billing – vorbereitete Abrechnungsschicht (PLAN-STUFE2 F10). Besitzer: C4.
   Es gibt in dieser Version KEINE Live-Produkte und kein installiertes Abrechnungs-Plugin; die APK trägt deshalb auch keine BILLING-Berechtigung.
   Die Schicht arbeitet mit window.Cap.NativePurchases, falls ein Build es später bereitstellt (vorgesehen: @capgo/native-purchases 8.9.6,
   Google Play Billing 7.x; Aufrufe isBillingSupported, getProducts, purchaseProduct, getPurchases, restorePurchases). Ohne Plugin liefern alle
   Funktionen {ok:false, grund:"nicht verfügbar"} und ändern nichts. Einstellungen > Premium (st) zeigt die Kaufknöpfe nur bei available().

   Aktivieren (siehe docs/RELEASE.md, Abschnitt "Play Billing aktivieren"): Produkte in der Play Console anlegen und die IDs unten prüfen, Plugin installieren und in
   src/native/plugins.js nach window.Cap.NativePurchases legen, BILLING-Berechtigung im Manifest, Data-Safety-Angaben anpassen. Eine Prüfung der Belege auf einem
   Server gibt es nicht: der Status "pro" wird auf dem Gerät gesetzt (BL.premium.setEntitlements) und ist eine Bequemlichkeit, kein Schutz vor Manipulation.

   API
     PRODUCTS    {premium_monat:"app.baselinehealth.premium.monat", premium_jahr:"app.baselinehealth.premium.jahr"}   (Schlüssel = Kürzel für buy())
     PLANS       {} – optionale Base-Plan-IDs je Kürzel (Play Console), werden als planIdentifier mitgegeben
     available()  -> boolean   Plugin da, App nativ und Hauptprofil (Käufe gehören zum Google-Konto des Geräts, nicht zu einem Nebenprofil)
     reason()     -> "" | "plugin" | "profil"
     products()   -> Promise<{ok, produkte:[{key, id, titel, preis, waehrung}], grund?}>
     buy(key)     -> Promise<{ok, produkt?, bis?, grund?, abgebrochen?}>   bei Erfolg BL.premium.setEntitlements({pro:true, bis, quelle:"play"})
     restore()    -> Promise<{ok, produkt?, bis?, grund?}>                 ohne aktive Käufe bleibt der Status unverändert (pro:false bleibt false)
   =================================================================== */
(function(){
  "use strict";

  var PRODUCTS = {premium_monat: "app.baselinehealth.premium.monat", premium_jahr: "app.baselinehealth.premium.jahr"};
  var PLANS = {};
  var TYPE = "subs";
  var NA = "nicht verfügbar";

  function plugin(){ var c = window.Cap; return (c && c.isNative && c.NativePurchases) || null; }
  function mainProfile(){ try{ return !(BL.profiles && typeof BL.profiles.isMain === "function" && !BL.profiles.isMain()); }catch(e){ return true; } }
  function reason(){ if(!plugin()) return "plugin"; if(!mainProfile()) return "profil"; return ""; }
  function available(){ return reason() === ""; }
  function nope(){ return {ok: false, grund: reason() === "profil" ? NA + " (nur im Hauptprofil)" : NA}; }

  function keyOf(x){
    if(PRODUCTS[x]) return x;
    var k = null;
    Object.keys(PRODUCTS).forEach(function(n){ if(PRODUCTS[n] === x) k = n; });
    return k;
  }
  function ids(){ return Object.keys(PRODUCTS).map(function(k){ return PRODUCTS[k]; }); }
  /** Datum/ms/ISO -> ISO-String oder null */
  function iso(v){
    if(v == null || v === "") return null;
    var d = new Date(typeof v === "string" && /^\d+$/.test(v) ? +v : v);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }
  function msg(e){ return String((e && (e.message || e.errorMessage)) || e || "Unbekannter Fehler"); }
  function cancelled(e){
    var s = (String((e && (e.code || e.errorCode)) || "") + " " + msg(e)).toLowerCase();
    return /cancel|abgebrochen|user_cancel|usercancel/.test(s);
  }
  function active(tx){
    if(!tx || keyOf(tx.productIdentifier || tx.productId || tx.identifier) == null) return false;
    if(tx.isActive === false) return false;
    var until = iso(tx.expirationDate || tx.expiresDate || tx.expiryTime);
    return !until || Date.parse(until) > Date.now();
  }
  function latest(list){
    var best = null;
    list.forEach(function(tx){
      var u = iso(tx.expirationDate || tx.expiresDate || tx.expiryTime);
      if(!best || (u && (!best.bis || u > best.bis))) best = {tx: tx, bis: u};
    });
    return best;
  }
  async function grant(tx, bis){
    await BL.premium.setEntitlements({pro: true, bis: bis, quelle: "play"});
    return {ok: true, produkt: keyOf(tx.productIdentifier || tx.productId || tx.identifier), bis: bis};
  }

  async function products(){
    var p = plugin();
    if(!available()) return Object.assign(nope(), {produkte: []});
    try{
      var r = await p.getProducts({productIdentifiers: ids(), productType: TYPE});
      var list = (r && (r.products || r.produkte)) || [];
      return {ok: true, produkte: list.map(function(x){
        var id = x.identifier || x.productIdentifier || x.productId;
        return {key: keyOf(id), id: id, titel: x.title || "", preis: x.priceString || (x.price != null ? String(x.price) : ""), waehrung: x.currencyCode || ""};
      }).filter(function(x){ return x.key; })};
    }catch(e){ return {ok: false, grund: msg(e), produkte: []}; }
  }

  async function buy(key){
    var k = keyOf(key);
    if(!available()) return nope();
    if(!k) return {ok: false, grund: "unbekanntes Produkt"};
    var p = plugin(), req = {productIdentifier: PRODUCTS[k], productType: TYPE, quantity: 1};
    if(PLANS[k]) req.planIdentifier = PLANS[k];
    try{
      var tx = await p.purchaseProduct(req);
      tx = tx && tx.transaction ? tx.transaction : (tx || {});
      if(!tx.productIdentifier) tx.productIdentifier = PRODUCTS[k];
      if(tx.isActive === false) return {ok: false, grund: "Kauf nicht abgeschlossen"};
      return await grant(tx, iso(tx.expirationDate || tx.expiresDate || tx.expiryTime));
    }catch(e){
      if(cancelled(e)) return {ok: false, abgebrochen: true, grund: "abgebrochen"};
      return {ok: false, grund: msg(e)};
    }
  }

  async function restore(){
    if(!available()) return nope();
    var p = plugin();
    try{
      try{ if(typeof p.restorePurchases === "function") await p.restorePurchases(); }catch(e){ /* Android kennt kein Wiederherstellen im iOS-Sinn; die Käufe liest getPurchases */ }
      var r = typeof p.getPurchases === "function" ? await p.getPurchases({productType: TYPE}) : null;
      var list = ((r && (r.purchases || r.transactions || r.kaeufe)) || []).filter(active);
      if(!list.length) return {ok: false, grund: "keine Käufe gefunden"};
      var b = latest(list);
      return await grant(b.tx, b.bis);
    }catch(e){ return {ok: false, grund: msg(e)}; }
  }

  BL.billing = {PRODUCTS: PRODUCTS, PLANS: PLANS, available: available, reason: reason, products: products, buy: buy, restore: restore};
})();
