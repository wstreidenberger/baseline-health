/* 2.35.0 (B12, Wunsch Nutzer 22.11.): Antworten des Coachs wie im Claude-Chat. Sicherer Markdown-Renderer (BL.chatmd.md) mit Überschriften, Listen,
   Tabellen, Zitat, Trennlinie, Links (nur http/https), Code und Diagrammen. Ein Codeblock ```chart mit JSON wird ein SVG-Diagramm (BL.chatmd.chart):
   {"type":"line"|"bar"|"donut","title":"…","unit":"kg","labels":["…"],"series":[{"name":"…","data":[1,2]}]}
   Ungültiges JSON bleibt als Codeblock stehen (auch während die Antwort noch läuft). Alles läuft ohne DOM (Text rein, HTML raus). */
(function(){
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }

  /* ---- Inline: Code zuerst herauslösen, dann Links, fett, kursiv, durchgestrichen ---- */
  function inline(s){
    var codes = [];
    s = String(s == null ? "" : s).replace(/`([^`]+)`/g, function(_, c){ codes.push(c); return "\u0000" + (codes.length - 1) + "\u0000"; });
    var links = [];
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, function(_, t, u){ links.push([t, u]); return "\u0001" + (links.length - 1) + "\u0001"; });
    s = esc(s)
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;:!?])/g, function(_, p, u){ return p + '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + "</a>"; })
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/__([^_]+)__/g, "<b>$1</b>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>")
      .replace(/~~([^~]+)~~/g, "<s>$1</s>");
    s = s.replace(/\u0001(\d+)\u0001/g, function(_, k){ var l = links[+k]; return '<a href="' + esc(l[1]) + '" target="_blank" rel="noopener noreferrer">' + inline(l[0]) + "</a>"; });
    return s.replace(/\u0000(\d+)\u0000/g, function(_, k){ return "<code>" + esc(codes[+k]) + "</code>"; });
  }
  function cells(l){ l = l.trim().replace(/^\|/, "").replace(/\|$/, ""); return l.split("|").map(function(c){ return c.trim(); }); }
  function isSep(l){ return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && l.indexOf("-") >= 0 && l.indexOf("|") >= 0; }

  function md(text){
    var lines = String(text || "").split("\n"), out = [], list = null, para = [], quote = [], i = 0;
    function flushP(){ if(para.length){ out.push("<p>" + para.map(inline).join("<br>") + "</p>"); para = []; } }
    function flushL(){ if(list){ out.push("</" + list + ">"); list = null; } }
    function flushQ(){ if(quote.length){ out.push("<blockquote>" + md(quote.join("\n")) + "</blockquote>"); quote = []; } }
    function flush(){ flushP(); flushL(); flushQ(); }
    while(i < lines.length){
      var l = lines[i], m;
      if((m = /^\s*```\s*([\w-]*)/.exec(l))){
        flush();
        var lang = (m[1] || "").toLowerCase(), code = [], closed = false; i++;
        while(i < lines.length && !/^\s*```/.test(lines[i])){ code.push(lines[i]); i++; }
        if(i < lines.length) closed = true;
        i++;
        var svg = (lang === "chart" || lang === "diagramm") && closed ? chartFromText(code.join("\n")) : "";
        out.push(svg || ('<pre><code' + (lang ? ' data-lang="' + esc(lang) + '"' : "") + ">" + esc(code.join("\n")) + "</code></pre>"));
        continue;
      }
      if((m = /^\s*>\s?(.*)$/.exec(l))){ flushP(); flushL(); quote.push(m[1]); i++; continue; }
      flushQ();
      if(l.indexOf("|") >= 0 && i + 1 < lines.length && isSep(lines[i + 1])){
        flushP(); flushL();
        var head = cells(l), al = cells(lines[i + 1]).map(function(c){ return /^:-*:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : ""; });
        var t = '<div class="tbl"><table class="table"><thead><tr>' + head.map(function(c, k){ return "<th" + (al[k] ? ' style="text-align:' + al[k] + '"' : "") + ">" + inline(c) + "</th>"; }).join("") + "</tr></thead><tbody>";
        i += 2;
        while(i < lines.length && lines[i].indexOf("|") >= 0 && lines[i].trim()){
          var cs = cells(lines[i]);
          t += "<tr>" + head.map(function(_, k){ return "<td" + (al[k] ? ' style="text-align:' + al[k] + '"' : "") + ">" + inline(cs[k] || "") + "</td>"; }).join("") + "</tr>"; i++;
        }
        out.push(t + "</tbody></table></div>"); continue;
      }
      if(/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)){ flush(); out.push("<hr>"); }
      else if((m = /^\s*[-*•]\s+\[( |x|X)\]\s+(.*)$/.exec(l))){ flushP(); if(list !== "ul"){ flushL(); out.push("<ul>"); list = "ul"; } out.push('<li class="task' + (m[1] !== " " ? " done" : "") + '"><span class="box" aria-hidden="true">' + "" + "</span>" + inline(m[2]) + "</li>"); }
      else if((m = /^\s*[-*•]\s+(.*)$/.exec(l))){ flushP(); if(list !== "ul"){ flushL(); out.push("<ul>"); list = "ul"; } out.push("<li>" + inline(m[1]) + "</li>"); }
      else if((m = /^\s*(\d+)[.)]\s+(.*)$/.exec(l))){ flushP(); if(list !== "ol"){ flushL(); out.push(+m[1] > 1 ? '<ol start="' + (+m[1]) + '">' : "<ol>"); list = "ol"; } out.push("<li>" + inline(m[2]) + "</li>"); }
      else if((m = /^(#{1,6})\s+(.*)$/.exec(l))){ flush(); var lv = m[1].length <= 2 ? "h2" : m[1].length === 3 ? "h3" : "h4"; out.push("<" + lv + ">" + inline(m[2]) + "</" + lv + ">"); }
      else if(!l.trim()){ flushP(); flushL(); }
      else { flushL(); para.push(l); }
      i++;
    }
    flush();
    return out.join("");
  }

  /* ---- Diagramme ---- */
  var COLORS = ["var(--accent)", "var(--mint)", "var(--amber)", "var(--coral)", "var(--violet,#8b5cf6)", "var(--g1)"];
  function num(v){ var n = typeof v === "number" ? v : parseFloat(String(v == null ? "" : v).replace(",", ".")); return isFinite(n) ? n : null; }
  function fmt(n){
    if(n == null) return "–";
    var a = Math.abs(n), d = a >= 100 ? 0 : a >= 10 ? 1 : 2;
    return (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toLocaleString("de-DE");
  }
  /** „schöne“ Achsenwerte: 3–5 Striche zwischen lo und hi */
  function ticks(lo, hi){
    if(lo === hi){ lo -= 1; hi += 1; }
    var span = hi - lo, raw = span / 4, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p;
    var step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p, a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step, out = [];
    for(var v = a; v <= b + step / 2; v += step) out.push(Math.round(v / step) * step);
    return out;
  }
  /** Spezifikation prüfen und vereinheitlichen; null, wenn nichts Zeichenbares drin ist */
  function norm(spec){
    if(!spec || typeof spec !== "object") return null;
    var type = String(spec.type || spec.typ || "line").toLowerCase();
    type = /bar|balken|säule|saeule|column/.test(type) ? "bar" : /pie|donut|kreis|torte/.test(type) ? "donut" : "line";
    var series = Array.isArray(spec.series) ? spec.series : Array.isArray(spec.data) ? [{name: spec.name || "", data: spec.data}] : [];
    series = series.slice(0, 6).map(function(s){ return {name: String((s && (s.name || s.label)) || ""), data: (Array.isArray(s && s.data) ? s.data : Array.isArray(s && s.values) ? s.values : []).slice(0, 120).map(num)}; })
      .filter(function(s){ return s.data.some(function(v){ return v != null; }); });
    if(!series.length) return null;
    var n = Math.max.apply(null, series.map(function(s){ return s.data.length; }));
    var labels = (Array.isArray(spec.labels) ? spec.labels : []).slice(0, n).map(function(x){ return String(x == null ? "" : x); });
    while(labels.length < n) labels.push(String(labels.length + 1));
    return {type: type, title: String(spec.title || spec.titel || ""), unit: String(spec.unit || spec.einheit || ""), labels: labels, series: series, n: n};
  }
  function legend(c){
    if(c.series.length < 2 && c.type !== "donut") return "";
    var items = c.type === "donut" ? c.labels.map(function(l, k){ return [l, COLORS[k % COLORS.length], c.series[0].data[k]]; }) : c.series.map(function(s, k){ return [s.name || ("Reihe " + (k + 1)), COLORS[k % COLORS.length]]; });
    return '<div class="ch-leg">' + items.map(function(it){ return '<span><i style="background:' + it[1] + '"></i>' + esc(it[0]) + (it.length > 2 ? " · " + esc(fmt(it[2])) + (c.unit ? " " + esc(c.unit) : "") : "") + "</span>"; }).join("") + "</div>";
  }
  function chart(spec){
    var c = norm(spec);
    if(!c) return "";
    var W = 340, H = 200, L = 40, R = 10, T = 12, B = 30, svg = "", aria = (c.title ? c.title + ": " : "") + c.series.map(function(s){ return (s.name ? s.name + " " : "") + s.data.map(fmt).join(", "); }).join("; ") + (c.unit ? " " + c.unit : "");
    if(c.type === "donut"){
      var vals = c.series[0].data.map(function(v){ return Math.max(0, v || 0); }), sum = vals.reduce(function(a, b){ return a + b; }, 0);
      if(!sum) return "";
      var cx = 100, cy = 100, r = 70, ang = -Math.PI / 2;
      vals.forEach(function(v, k){
        if(!v) return;
        var a2 = ang + v / sum * Math.PI * 2, large = a2 - ang > Math.PI ? 1 : 0;
        var x1 = cx + r * Math.cos(ang), y1 = cy + r * Math.sin(ang), x2 = cx + r * Math.cos(a2 - 1e-4), y2 = cy + r * Math.sin(a2 - 1e-4);
        svg += '<path d="M' + x1.toFixed(1) + " " + y1.toFixed(1) + "A" + r + " " + r + " 0 " + large + " 1 " + x2.toFixed(1) + " " + y2.toFixed(1) + '" fill="none" stroke-width="26" style="stroke:' + COLORS[k % COLORS.length] + '"><title>' + esc(c.labels[k] + ": " + fmt(v) + (c.unit ? " " + c.unit : "") + " (" + Math.round(v / sum * 100) + " %)") + "</title></path>";
        ang = a2;
      });
      svg += '<text x="100" y="98" text-anchor="middle" class="ch-big">' + esc(fmt(sum)) + '</text><text x="100" y="116" text-anchor="middle" class="ch-ax">' + esc(c.unit || "gesamt") + "</text>";
      return wrap(c, '<svg viewBox="0 0 200 200" class="ch-svg ch-donut" role="img" aria-label="' + esc(aria) + '">' + svg + "</svg>");
    }
    var all = []; c.series.forEach(function(s){ s.data.forEach(function(v){ if(v != null) all.push(v); }); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    if(c.type === "bar"){ lo = Math.min(0, lo); hi = Math.max(0, hi); }
    else { var pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.05 || 1; lo -= pad; hi += pad; }
    var tk = ticks(lo, hi); lo = tk[0]; hi = tk[tk.length - 1];
    var pw = W - L - R, ph = H - T - B;
    function y(v){ return T + ph - (v - lo) / (hi - lo) * ph; }
    tk.forEach(function(v){ svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" class="ch-grid"/><text x="' + (L - 6) + '" y="' + (y(v) + 3.5).toFixed(1) + '" text-anchor="end" class="ch-ax">' + esc(fmt(v)) + "</text>"; });
    var every = Math.max(1, Math.ceil(c.n / 6));
    function x(k){ return c.type === "bar" ? L + (k + 0.5) * pw / c.n : L + (c.n === 1 ? pw / 2 : k * pw / (c.n - 1)); }
    c.labels.forEach(function(l, k){ var last = k === c.n - 1; if(!last && k % every) return; if(!last && k && c.n - 1 - k < every * 0.6) return; svg += '<text x="' + x(k).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" class="ch-ax">' + esc(l.length > 8 ? l.slice(0, 7) + "…" : l) + "</text>"; });
    if(c.type === "bar"){
      var g = pw / c.n, bw = Math.max(2, Math.min(28, g * 0.75 / c.series.length)), y0 = y(0);
      c.series.forEach(function(s, si){
        s.data.forEach(function(v, k){
          if(v == null) return;
          var bx = L + k * g + (g - bw * c.series.length) / 2 + si * bw, top = Math.min(y(v), y0), h = Math.max(1, Math.abs(y(v) - y0));
          svg += '<rect x="' + bx.toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + (bw - 1).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" style="fill:' + COLORS[si % COLORS.length] + '"><title>' + esc((s.name ? s.name + " · " : "") + c.labels[k] + ": " + fmt(v) + (c.unit ? " " + c.unit : "")) + "</title></rect>";
        });
      });
    } else {
      c.series.forEach(function(s, si){
        var d = "", pen = false, col = COLORS[si % COLORS.length];
        s.data.forEach(function(v, k){ if(v == null){ pen = false; return; } d += (pen ? "L" : "M") + x(k).toFixed(1) + " " + y(v).toFixed(1); pen = true; });
        svg += '<path d="' + d + '" fill="none" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" style="stroke:' + col + '"/>';
        if(c.n <= 40) s.data.forEach(function(v, k){ if(v == null) return; svg += '<circle cx="' + x(k).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="3" style="fill:' + col + '"><title>' + esc((s.name ? s.name + " · " : "") + c.labels[k] + ": " + fmt(v) + (c.unit ? " " + c.unit : "")) + "</title></circle>"; });
      });
    }
    return wrap(c, '<svg viewBox="0 0 ' + W + " " + H + '" class="ch-svg" role="img" aria-label="' + esc(aria) + '">' + svg + "</svg>");
  }
  function wrap(c, svg){
    return '<figure class="ch">' + (c.title ? '<figcaption class="ch-t">' + esc(c.title) + (c.unit && c.type !== "donut" ? ' <span class="ch-u">' + esc(c.unit) + "</span>" : "") + "</figcaption>" : "") + svg + legend(c) + "</figure>";
  }
  function chartFromText(t){ try{ return chart(JSON.parse(t)); }catch(e){ return ""; } }

  BL.chatmd = {md: md, inline: inline, chart: chart, norm: norm, ticks: ticks};
})();
