/* ===================================================================
   FITNESS-TESTS NACH DON'T DIE (Bryan Johnson, „Test Your Biological Age for $0“, Stand 10/2025)
   Normtabellen 1:1 aus dem Don't-Die-Leitfaden (Männer). Die App rechnet daraus ein Gesamt-Bioalter,
   die Formel dafür ist nicht veröffentlicht – deshalb hier nur die Einordnung je Test, kein Gesamtalter.
   Ausnahmen mit Jahresangabe stammen direkt aus den Tabellen: Taille-Größe („loss of 1–3 years“) und
   das Altersäquivalent der Reaktionszeit (Umkehr der MindCrowd-Kurve, eigene Ableitung).
   =================================================================== */
BL.dontdie = (function(){
  var TESTS = [
    {k:"pushups", name:"Liegestütze am Stück"},
    {k:"sitrise", name:"Sit-Rise-Test"},
    {k:"sitreach", name:"Sit and Reach"},
    {k:"oneleg", name:"Einbeinstand (Augen zu)"},
    {k:"reaction", name:"Reaktionszeit"},
    {k:"whtr", name:"Taille-Größe-Verhältnis"},
    {k:"grip", name:"Griffkraft"}
  ];
  /* Liegestütze, Männer, Standard: Untergrenzen [Excellent, Good, Average, Below Avg] je Dekade */
  var PU = {teens:[45,31,26,14], 20:[39,26,22,12], 30:[33,22,18,9], 40:[27,18,15,7], 50:[24,15,12,5], 60:[23,14,10,3]};
  var PU_L = ["sehr gut","gut","Durchschnitt","unter Durchschnitt","schwach"];
  /* Sit-Rise, Männer: Quartil je Altersband für Score 0, 0.5 … 10 (R=1, Y=2, G=3, B=4) */
  var SR_BANDS = [[20,"RRRRRRRRRRRRRRRRRYYYG"],[25,"RRRRRRRRRRRRRRRRRRYYG"],[30,"RRRRRRRRRRRRRRRRRRYGG"],[35,"RRRRRRRRRRRRRRRRRYGGG"],
    [40,"RRRRRRRRRRRRRRRRRYGGG"],[45,"RRRRRRRRRRRRRRRRYGGGG"],[50,"RRRRRRRRRRRRRRRRYGGGB"],[55,"RRRRRRRRRRRRRRRRGGGBB"],
    [60,"RRRRRRRRRRRRRRRYGGBBB"],[65,"RRRRRRRRRRRRRYYYGBBBB"],[70,"RRRRRRRRRRYYYYYGGBBBB"],[75,"RRRRRRYYYYYYGGGGBBBBB"],
    [80,"RRYYYYYYGGGGGBBBBBBBB"],[85,"YYYYYYGGGGGBBBBBBBBBB"],[999,"YGGGGGGGBBBBBBBBBBBBB"]];
  /* Sit and Reach (YMCA), Männer, Zoll: Perzentile 90…10 je Altersband */
  var SNR_P = [90,80,70,60,50,40,30,20,10];
  var SNR = [[25,[22,20,19,18,17,15,14,13,11]],[35,[21,19,17,17,16,14,13,11,9]],[45,[21,19,17,16,15,13,13,11,7]],
    [55,[19,17,15,14,13,11,10,9,6]],[65,[17,15,13,13,11,9,9,7,5]],[999,[17,15,13,12,10,9,8,7,4]]];
  /* Einbeinstand, Männer, Sekunden: Normbereich je Altersband */
  var OLS = [[39,19.3,34.8],[59,11.5,26.9],[999,6.4,13.4]];
  /* Reaktionszeit, MindCrowd-Kurve Männer (Mittelwert, ms), aus dem Diagramm abgelesen */
  var RT = [[20,357],[25,356],[30,360],[35,366],[40,373],[45,380],[50,388],[55,396],[60,404],[65,413],[70,423],[75,432],[80,441],[85,449]];
  /* Griffkraft, Männer, lb: [bis Alter, schwach unter, stark über] */
  var GRIP = [[19,78.7,122.4],[24,81.1,124.8],[29,83.1,126.8],[34,79.4,123.0],[39,78.9,122.6],[44,78.3,121.9],[49,76.5,120.2],
    [54,72.5,111.8],[59,67.7,106.9],[64,66.6,105.8],[69,62.2,97.0],[999,47.0,77.4]];

  function n(x){ return typeof x==="number" && isFinite(x) ? x : null; }
  function f(x, d){ return x==null ? "–" : Number(x).toLocaleString("de-DE",{minimumFractionDigits:d||0, maximumFractionDigits:d||0}); }
  function band(tab, age){ for(var i=0;i<tab.length;i++) if(age <= tab[i][0]) return tab[i]; return tab[tab.length-1]; }
  function rtMean(age){
    if(age <= RT[0][0]) return RT[0][1];
    for(var i=1;i<RT.length;i++) if(age <= RT[i][0]){ var a=RT[i-1], b=RT[i]; return a[1] + (b[1]-a[1])*(age-a[0])/(b[0]-a[0]); }
    return RT[RT.length-1][1];
  }
  function rtAgeEq(ms){
    if(ms <= 360) return "≤ 30";
    for(var i=3;i<RT.length;i++) if(ms <= RT[i][1]){ var a=RT[i-1], b=RT[i]; return f(a[0] + (b[0]-a[0])*(ms-a[1])/(b[1]-a[1])); }
    return "≥ 85";
  }

  /* d: {datum, pushups, sitrise, sitreach_cm, oneleg_l, oneleg_r, reaction_ms, waist_cm, height_cm, grip_l_kg, grip_r_kg} */
  function evaluate(d){
    var age = BL.clocks.chronoAt(d.datum), out = [];
    /* Ohne Geburtsdatum (optional seit der App-Version) keine altersabhängige Einordnung */
    if(age==null) return {datum:d.datum, alter:null, tests:[], ok:0, fehlt:"Geburtsdatum (Einstellungen)"};
    /* 1 Liegestütze */
    var pu = n(d.pushups);
    if(pu!=null){
      var dec = age < 20 ? "teens" : Math.min(60, Math.floor(age/10)*10), t = PU[dec], i = 0;
      while(i < 4 && pu < t[i]) i++;
      out.push({k:"pushups", wert:f(pu)+" Wdh.", rang:PU_L[i], st:i<=1?"ok":i===2?"warn":"bad", ziel:"gut ab "+t[1]+" (Altersgruppe "+(dec==="teens"?"Teens":dec+"er")+")"});
    }
    /* 2 Sit-Rise */
    var sr = n(d.sitrise);
    if(sr!=null){
      var row = band(SR_BANDS, age)[1], q = "RYGB".indexOf(row.charAt(Math.max(0, Math.min(20, Math.round(sr*2))))) + 1;
      out.push({k:"sitrise", wert:f(sr,1)+" / 10", rang:q+". Quartil ("+["1–25","26–50","51–75","76–99"][q-1]+". Perzentil)", st:sr>=8 && q>=3 ? "ok" : sr>=8 || q>=2 ? "warn" : "bad", ziel:"ideal ab 8 Punkten"});
    }
    /* 3 Sit and Reach */
    var cm = n(d.sitreach_cm);
    if(cm!=null){
      var inch = cm/2.54, tb = band(SNR, age)[1], p = null;
      for(var j=0;j<tb.length;j++) if(inch >= tb[j]){ p = SNR_P[j]; break; }
      out.push({k:"sitreach", wert:f(cm,1)+" cm ("+f(inch,1)+" Zoll)", rang:p ? p+". Perzentil" : "unter 10. Perzentil", st:p>=50?"ok":p>=30?"warn":"bad", ziel:"50. Perzentil ab "+f(tb[4]*2.54,1)+" cm"});
    }
    /* 4 Einbeinstand */
    var l = n(d.oneleg_l), r = n(d.oneleg_r);
    if(l!=null || r!=null){
      var vals = [l, r].filter(function(x){ return x!=null; }), m = vals.reduce(function(a,b){ return a+b; },0)/vals.length, ob = band(OLS, age);
      out.push({k:"oneleg", wert:f(m,1)+" s"+(vals.length===2?" (Ø L "+f(l,1)+" / R "+f(r,1)+")":""), rang:m<ob[1]?"unter Normbereich":m>ob[2]?"über Normbereich":"im Normbereich",
        st:m>=ob[1]?"ok":"bad", ziel:"Norm "+f(ob[1],1)+"–"+f(ob[2],1)+" s"});
    }
    /* 5 Reaktionszeit */
    var rt = n(d.reaction_ms);
    if(rt!=null){
      var mean = rtMean(age), diff = rt - mean;
      out.push({k:"reaction", wert:f(rt)+" ms", rang:(diff<=0?f(-diff)+" ms schneller":f(diff)+" ms langsamer")+" als der Schnitt · entspricht "+(/^[≤≥]/.test(rtAgeEq(rt))?"":"~")+rtAgeEq(rt)+" J",
        st:diff<=0?"ok":diff<=25?"warn":"bad", ziel:"schneller als ~"+f(mean)+" ms (Schnitt deines Alters)"});
    }
    /* 6 Taille-Größe */
    var w = n(d.waist_cm), h = n(d.height_cm);
    if(w!=null && h){
      var x = Math.round(w/h*100)/100;
      var c = x<0.50 ? ["gesund","ok"] : x<0.58 ? ["erhöhtes Risiko","warn"] : x<0.61 ? ["−1 Lebensjahr (laut Tabelle)","bad"] : x<0.66 ? ["−2 Lebensjahre (laut Tabelle)","bad"] : ["−3 Lebensjahre (laut Tabelle)","bad"];
      out.push({k:"whtr", wert:f(x,2)+" ("+f(w,1)+" / "+f(h)+" cm)", rang:c[0], st:c[1], ziel:"unter 0,50"});
    }
    /* 7 Griffkraft */
    var gl = n(d.grip_l_kg), gr = n(d.grip_r_kg);
    if(gl!=null || gr!=null){
      var kg = Math.max(gl||0, gr||0), lb = kg*2.20462, gb = band(GRIP, age);
      out.push({k:"grip", wert:f(kg,1)+" kg (bessere Hand)", rang:lb<gb[1]?"schwach":lb>gb[2]?"stark":"normal", st:lb<gb[1]?"bad":"ok",
        ziel:"normal "+f(gb[1]/2.20462,1)+"–"+f(gb[2]/2.20462,1)+" kg"});
    }
    out.forEach(function(o){ o.name = TESTS.filter(function(t){ return t.k===o.k; })[0].name; });
    return {datum:d.datum, alter:age, tests:out, ok:out.filter(function(o){ return o.st==="ok"; }).length};
  }

  var FIELDS = [
    ["pushups","Liegestütze am Stück","Wdh.","1"],["sitrise","Sit-Rise-Score","0–10","0.5"],["sitreach_cm","Sit and Reach","cm","0.5"],
    ["oneleg_l","Einbeinstand links, Augen zu","s","0.1"],["oneleg_r","Einbeinstand rechts, Augen zu","s","0.1"],["reaction_ms","Reaktionszeit (bester von 5)","ms","1"],
    ["waist_cm","Taillenumfang","cm","0.5"],["height_cm","Körpergröße","cm","1"],["grip_l_kg","Griffkraft links","kg","0.1"],["grip_r_kg","Griffkraft rechts","kg","0.1"]
  ];
  return {TESTS:TESTS, FIELDS:FIELDS, evaluate:evaluate};
})();

/* ---------- Übersicht: Fitness-Tests (Don't Die) unter „Biologisches Alter“ ---------- */
var ddOpen = false, ddSeq = 0;
async function renderOvDontDie(){
  var seq = ++ddSeq;
  try{
    var root = BL.nav && BL.nav.root && BL.nav.root("ov"); if(!root) return;
    var box = root.getElementById("dd-ov"); if(!box) return;
    var c = BL.config.get(); if(c.overview.sections.bioage===false) return;
    if(box.contains(root.activeElement)) return; /* nicht während der Eingabe neu zeichnen */
    var s = await BL.store(""); if(!s) return;
    var snap = await s.collection("dd_tests").get();
    if(seq!==ddSeq) return;
    var docs = (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists!==false; }).map(function(d){ return Object.assign({datum:d.id}, d.data()); })
      .filter(function(d){ return /^\d{4}-\d{2}-\d{2}$/.test(d.datum); }).sort(function(a,b){ return b.datum.localeCompare(a.datum); });
    var esc = function(x){ return String(x==null?"":x).replace(/[&<>"']/g,function(ch){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch];}); };
    var dd = function(iso){ var p = iso.split("-"); return p[2]+"."+p[1]+"."+p[0].slice(2); };
    var last = docs[0] ? BL.dontdie.evaluate(docs[0]) : null, prev = docs[1] ? BL.dontdie.evaluate(docs[1]) : null;
    var today = new Date(Date.now() - new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
    var pre = docs[0] || {};
    var sum = last && last.fehlt ? "Fitness-Tests nach Don't Die · Einordnung braucht dein Geburtsdatum (Einstellungen)" :
      last ? "Fitness-Tests nach Don't Die · "+last.ok+"/"+last.tests.length+" im Zielbereich · "+dd(last.datum) : "Fitness-Tests nach Don't Die · noch keine Messung";
    var rows = last ? last.tests.map(function(t){
      var pv = prev && prev.tests.filter(function(x){ return x.k===t.k; })[0];
      return '<div class="ddrow"><span class="ddn"><span class="ddst '+t.st+'"></span>'+esc(t.name)+'</span><span class="ddv">'+esc(t.wert)+'</span><span class="ddr">'+esc(t.rang)+(pv?' <span class="dim">(vorher '+esc(pv.wert)+')</span>':'')+'</span><span class="ddz dim">'+esc(t.ziel)+'</span></div>';
    }).join("") : "";
    box.innerHTML = '<details class="dd"'+(ddOpen?' open':'')+'><summary>'+esc(sum)+'</summary>'+
      (last ? '<p class="bio-note" style="margin:0 0 6px">Einordnung für Männer, '+BL.clocks.fmt1(last.alter)+' Jahre</p><div class="ddlist">'+rows+'</div>' : '')+
      '<p class="bio-note">Normtabellen aus dem Don\'t-Die-Leitfaden. Die Don\'t-Die-App rechnet daraus ein Gesamt-Bioalter, die Formel ist aber nicht veröffentlicht. Deshalb zeigt Baseline nur die Einordnung je Test und kein Gesamtalter. Das Altersäquivalent der Reaktionszeit ist aus der MindCrowd-Kurve abgeleitet.</p>'+
      '<form class="ddf"><label><span>Datum</span><input type="date" name="datum" value="'+today+'" required></label>'+
      BL.dontdie.FIELDS.map(function(fd){ var v = fd[0]==="height_cm" && pre.height_cm ? pre.height_cm : "";
        return '<label><span>'+esc(fd[1])+' <span class="dim">('+esc(fd[2])+')</span></span><input name="'+fd[0]+'" type="number" inputmode="decimal" step="'+fd[3]+'" min="0" value="'+v+'"></label>'; }).join("")+
      '<div class="ddb"><button class="btn" type="submit">Messung speichern</button><span class="dim ddmsg"></span></div></form>'+
      (docs.length ? '<p class="bio-note">Gespeichert: '+docs.map(function(d){ return dd(d.datum); }).join(" · ")+'. Gleiches Datum überschreibt die Messung.</p>' : '')+
      '</details>';
    var det = box.querySelector("details"); det.addEventListener("toggle", function(){ ddOpen = det.open; });
    box.querySelector("form").addEventListener("submit", async function(e){
      e.preventDefault();
      var fm = e.target, msg = fm.querySelector(".ddmsg"), datum = fm.datum.value, data = {};
      BL.dontdie.FIELDS.forEach(function(fd){ var v = fm[fd[0]].value.trim().replace(",", "."); if(v!=="" && isFinite(+v)) data[fd[0]] = +v; });
      if(!datum || Object.keys(data).filter(function(k){ return k!=="height_cm"; }).length===0){ msg.textContent = "Mindestens einen Test eintragen."; return; }
      data.erfasst = new Date().toISOString();
      try{
        var old = docs.filter(function(d){ return d.datum===datum; })[0];
        if(old){ Object.keys(old).forEach(function(k){ if(data[k]===undefined && k!=="datum") data[k] = old[k]; }); }
        await s.collection("dd_tests").doc(datum).set(data);
        msg.textContent = "Gespeichert."; root.activeElement && root.activeElement.blur && root.activeElement.blur();
        setTimeout(renderOvDontDie, 300);
      }catch(err){ msg.textContent = "Speichern fehlgeschlagen ("+((err&&err.message)||err)+")."; }
    });
  }catch(e){ console.warn("Don't-Die-Tests (Übersicht)", e); }
}
BL.on("view", function(t){ if(t==="uebersicht") setTimeout(renderOvDontDie, 90); });
BL.on("config", function(){ setTimeout(renderOvDontDie, 90); });
