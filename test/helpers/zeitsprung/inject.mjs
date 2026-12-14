/* Zeitsprung, Teil Seite: schreibt in die Kopie eines Builds ein Skript, das die freie Uhr der Seite um <Tage> vorstellt.
   Aufruf: node test/helpers/zeitsprung/inject.mjs <Ordner>/index.html <Tage>. Nie auf einen Build anwenden, der veröffentlicht wird.
   Eine feste Uhr aus page.clock bleibt fest (das Skript greift nur, solange Date das eingebaute ist). Siehe LIESMICH.md. */
import fs from 'node:fs';
const [file, days] = process.argv.slice(2);
const js = `<script>/*BLSHIFT*/(function(){if(!/\\[native code\\]/.test(Function.prototype.toString.call(Date)))return;var off=${Number(days)}*864e5,RD=Date;function SD(){var a=arguments;if(!(this instanceof SD))return new RD(RD.now()+off).toString();if(!a.length)return new RD(RD.now()+off);return new (Function.prototype.bind.apply(RD,[null].concat([].slice.call(a))))()}Object.setPrototypeOf(SD,RD);SD.prototype=RD.prototype;SD.now=function(){return RD.now()+off};window.Date=SD})()</script>`;
let h = fs.readFileSync(file, 'utf8');
if (h.includes('BLSHIFT')) { console.log('schon injiziert'); process.exit(0); }
const i = h.indexOf('<meta charset="utf-8">');
if (i < 0) throw new Error('Anker fehlt');
h = h.slice(0, i + 22) + '\n' + js + h.slice(i + 22);
fs.writeFileSync(file, h);
console.log('injiziert', file, days);
