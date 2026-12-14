/* Legacy-Zusammenbau: setzt die Originaldatei (Claude-Artifact) aus build/legacy.json und den Dateien in src/ wieder zusammen.
   legacy.json ist ein "Skelett": Liste aus Textstücken ({t}) und Dateiverweisen ({f, from?, to?, chomp?}) in Originalreihenfolge.
   Wird von build.mjs (--legacy) und split.mjs (Selbstprüfung) benutzt. */

/** @param {Array} skeleton  @param {(relPath:string)=>string} readFile  @returns {string} */
export function assembleLegacy(skeleton, readFile) {
  let out = '';
  for (const s of skeleton) {
    if (s.t !== undefined) { out += s.t; continue; }
    let c = readFile(s.f);
    if (s.from || s.to) {
      const lines = c.split('\n');
      // Zeilen sind 1-basiert und inklusiv; jede Zeile endet mit "\n" (Datei endet mit "\n")
      const hasTrail = c.endsWith('\n');
      const body = hasTrail ? lines.slice(0, -1) : lines;
      const part = body.slice((s.from || 1) - 1, s.to || body.length);
      c = part.join('\n') + (part.length ? '\n' : '');
    }
    if (s.chomp) c = c.replace(/\n$/, '');
    out += c;
  }
  return out;
}
