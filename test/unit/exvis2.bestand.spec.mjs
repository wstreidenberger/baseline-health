/* Übungsdarstellung 2: Bestandsschutz der freigegebenen Datensätze (Plan X4b-E14, N2).
   Je freigegebenem Datensatz zwei SHA-256-Werte: (1) alle Texte seines Vorsatzes (`<texte>.*`) in de und en, nach Schlüssel sortiert, als „Sprache, Schlüssel, Wert“;
   (2) seine Bilder: Start, drei Zwischenstände (u = .25, .5, .75), Ende, jedes Fehlbild, hell und dunkel, ohne Stil-Block (Muster exvis2.x1stabil.spec.mjs).
   Die Sollwerte der zwölf Datensätze stammen aus einem eigenen Worktree auf a75ad70 (2.8.0), nicht vom Branch.
   Neue Freigabe: Ihre zwei Werte kommen im selben Commit wie `abgenommen:true` in NEU (unten). Ein Datensatz mit `abgenommen:true` ohne Eintrag lässt den Test rot werden.
   Ein neuer Block mit schon vergebenem Vorsatz überschreibt in JSON still die alten Texte (JSON.parse nimmt den letzten Wert) und macht diesen Test rot. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ctx = { console, JSON, Date, Math, localStorage: { getItem: () => null, setItem() {} } };
ctx.window = ctx; vm.createContext(ctx);
for (const f of ['exvis.js', 'exvis2.js']) vm.runInContext(read('src/data/' + f), ctx);
for (const f of fs.readdirSync(path.join(ROOT, 'src/data')).filter((x) => /^exvis2\..+\.js$/.test(x)).sort()) vm.runInContext(read('src/data/' + f), ctx);
const X = ctx.BL.exvis2;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const shaImg = (s) => sha(s.replace(/<style>[\s\S]*?<\/style>/g, ''));
const TXT = { de: JSON.parse(read('src/i18n/parts/exvis2.de.json')), en: JSON.parse(read('src/i18n/parts/exvis2.en.json')) };
function hashes(n) {
  const d = X.data[n], pre = d.texte + '.', t = [];
  for (const l of ['de', 'en']) for (const k of Object.keys(TXT[l]).filter((k) => k.startsWith(pre)).sort()) t.push(l + '\t' + k + '\t' + TXT[l][k]);
  const img = [];
  for (const th of ['light', 'dark']) {
    for (const u of [0, .25, .5, .75, 1]) img.push(th + ' u' + u + ' ' + shaImg(X.frameSvg(n, u, { marks: true, trace: true, theme: th })));
    d.fehler.forEach((e, i) => img.push(th + ' f' + i + ' ' + shaImg(X.frameSvg(n, 0, { fehler: i, theme: th }))));
  }
  return { texte: sha(t.join('\n')), nTexte: t.length, bilder: sha(img.join('\n')), nBilder: img.length };
}

/* Stand 2.8.0 (a75ad70): die zwölf freigegebenen Datensätze */
const ALT = {
  "Arnold Press": { texte: "84540c3b3925bf139bcc7d66aa0150bc56ca443ddbde7c5a8b8a54c29dde8f30", nTexte: 124, bilder: "1187ff728c6b4217bff5b5d41c5b3ba2407b757a0ef3dd7cf8aa739a2a8d655a", nBilder: 16 },
  "Ausfallschritte": { texte: "0e6cbe10094775dbd7cd741eb1a7afc97bc4bf2fca3e4562a4caac70b09ec713", nTexte: 126, bilder: "17f9f79afc022f34affa567e0c875f94632d4dc1c8af7fd1f22d2e23ce934969", nBilder: 14 },
  "Brustmaschine eng": { texte: "6850f3fd05f7097be193823f3f106e50b00c48bf35eb5f59355e042cf9bc5e24", nTexte: 118, bilder: "297e68cd618373bf8c399f07c3051b223d428a60726cf3c90d80ca775cd2132b", nBilder: 16 },
  "Bulgarian Split Squat": { texte: "04b4b77332e59f7fc20432adba5d5ccbd2586e1a73b89b8dabc094ef25bf6a3e", nTexte: 116, bilder: "e4aea2c7b41229db11c065cdacfdd3eb4b1cd0538126ac25f6c24538ecc9b865", nBilder: 16 },
  "Goblet Squat": { texte: "10cb1a4d78d4c778dede928ca7741a41bd96da37c1b10168d5b7e2f58da84f46", nTexte: 124, bilder: "eac1def0dd254aa5cca54a5be9121a8e2613b60642f13332fe2381b5bb6929fc", nBilder: 16 },
  "Kurzhantel Bankdrücken": { texte: "4fa5bae77a15012bb5f89e97040708e73419f81d5fc8d6e27bd27fc26079b8f1", nTexte: 128, bilder: "0ea75c3ba6b7ac0d3853a8225847c15aa456bfa85d64d0c15b890804784f006f", nBilder: 16 },
  "Kurzhantel Rudern einarmig": { texte: "4fce4a7279b58225722ca67b73248844b8cb052db826313b293e89e0ad32d3a1", nTexte: 116, bilder: "3477728796a4bd935e8e51a7397852e8acc79ed3971baa1f6fc5b0f0f1b40f67", nBilder: 16 },
  "Kurzhantel Schrägbankdrücken": { texte: "2f772df55e726bc46790be13782184f85dff01012779eb9d3c39498254a04d29", nTexte: 122, bilder: "b3d3154c7b37d75692f31fa77cbf6cad7ace4fd60a73097c1b52609c2134fdc8", nBilder: 16 },
  "Kurzhantel Schulterdrücken": { texte: "4202f77ea2074cfd88c0ffa352e3f05e9fd08f4b80271202a897e2b7d3e57ea2", nTexte: 120, bilder: "f08c8ef8531e83921275951a78b8d258edcda9d035eb762862e73d14154a4637", nBilder: 16 },
  "Liegestütze": { texte: "302207aa5f822ddbbf4c3ec8c6c84c4c35b0aa468aaf3df1726adfa9697ab47a", nTexte: 122, bilder: "64943e221a1f8d72dccd4ba97946322d8cd69a305faf1ec1ee38a13602b3df29", nBilder: 16 },
  "Pulldown breit": { texte: "6d0342fe7336ffb6b4a79456caf5f5eecb0e647518f0e93168f91ec418942b0a", nTexte: 116, bilder: "a202e49849709392a7407910f1f5561612614e234aa09b625be69a0de98617ad", nBilder: 14 },
  "Rumänisches Kreuzheben Kurzhantel": { texte: "a0c4068f8855fbb50fc455a179e77c100bff741dba552a1fddf8f6d5ca3211a3", nTexte: 132, bilder: "3ba801a155677957e0e8ccfd086e682147800b98d7a8da71a51381d1e80d5c48", nBilder: 18 }
};
/* Seit 2.8.0 freigegeben: je Eintrag im Commit der Freischaltung */
const NEU = {
  "Rudern vertikal eng": { texte: "b912cf99d22fd53d1f651dda4c5f3ebaa3ac38842d351ce7a67156c5810c16c1", nTexte: 112, bilder: "9aa079f8060504e26964f7a9f49d0c036b5a2a1501e0b8f3410afd940316ead2", nBilder: 14 },
  "Klimmzug": { texte: "4102449fb8244732bcf8fabc0ff121a1faab8ca2785ee466002986189e1b519d", nTexte: 118, bilder: "03b1dbb74a422ff501caacdd5e707d8a826a4c53e1f31e72b5764c9b4461a6b0", nBilder: 16 },
  "Klimmzug mit Band": { texte: "72a53c260d7f1dd28c010d770c4d7e53b902a87764bfbc50afdc529fea9520de", nTexte: 124, bilder: "1443baf9e01b12d6b70026d4bdb34fcb420f7f0ba74cea7f48ac18bd63143f70", nBilder: 16 },
  "Hammer Curl": { texte: "6b12e0bc6c63ef0a917e1c307fb6af76202aacfd18866e3c6606783366ec59df", nTexte: 114, bilder: "3cddb2dec44f75daac0e8ed37b21f1f231145b9dfcff57bf330e443cd26a3824", nBilder: 14 },
  "Kurzhantel Seitheben": { texte: "56f159ad6e2dde0b28cda6eb32e0b5c7c57e3deba936e4ece70ea2bebd183df8", nTexte: 112, bilder: "e2205569161dd9bc8eb5c3e193c7cff9034341792093157594bf41c3d0f84a2e", nBilder: 14 },
  "Trizeps Überkopf Kurzhantel": { texte: "00f64d833ee0c3b3de3eade9fe4b91eb69a46847df6730d7f1eaad3d4aacb4f4", nTexte: 116, bilder: "d125ba319d9289a42a21145b4ef9eb8de209fc528cedb2c731942983f3a48c12", nBilder: 14 },
  "Trizeps Pushdown": { texte: "445a5df658f8109698daf15f07d7d353feb66bf14c45bd7d1e76d943ee0556ee", nTexte: 112, bilder: "fc9add1a64eb4550cb847636d7216a2157e6c57d4ca6ea6fe2bfcdc93aeff859", nBilder: 14 },
  "Trizeps Pushdown Seil": { texte: "7e539f764e274e1a77f381c60d22ba535278a0a8083d14d0b8adfb4b88197a31", nTexte: 114, bilder: "3958f414892f6ebc33665cae22bf1834693aab8651de493e334ea80ca8b60e60", nBilder: 14 },
  "Beinstrecker": { texte: "2e4d819e1c1e1ea2d29e46be769378e8dd4799d8557f64aeef067851a6187433", nTexte: 116, bilder: "f4bc064238964c9b39c5d9f35016ac770756c9c325d1b27f1320fdc808d3ba2f", nBilder: 16 },
  "Beinbeuger liegend": { texte: "8e3b5ff8233b9bb6bc87d2c30c8e0c90f235d2500122343da4113f07cf671007", nTexte: 128, bilder: "824d1544a3f73e118fec6a8f76308ff4f7249d2f45b3d0ffca216941083b10ca", nBilder: 18 },
  "Beinpresse": { texte: "570a5947d4873907c18f3b8904294083c804bc73c071fb25a8d04f5e635e12ed", nTexte: 132, bilder: "16df1f0b2fc69353c2303a15d8c85ac14ac8d9de263227feb649db0b639fedb2", nBilder: 18 },
  "Glute Kickback": { texte: "d7cbb4408ae8b8c8d495397ea7b6d6b7ce0975b60f90db4fc4992fbe3fce653c", nTexte: 116, bilder: "6363d6cb5c82eace70033e762b365ee18c164741cccc086a6b8a617b6db58ebd", nBilder: 14 },
  "Glute Kickback|maschine": { texte: "5031933c06758304f67a52558a52e35b837c49f822378d5aeb727becd8fe4a15", nTexte: 110, bilder: "58bf396fc206d107a51874922caba4886606e67c2a56130786c4279a54168b57", nBilder: 14 },
  "Seitheben Maschine": { texte: "ebba1749aa334a7bb9c1e5ac6d46d36318b882a37a6a46bf87dc661e59d8e599", nTexte: 118, bilder: "a43c732d453eb9df20c2507661f4e1549c13939c3e735322842a7b460e8ad514", nBilder: 14 },
  "Seitheben Maschine|lehne": { texte: "812cd6214ee2e6117c8a0764cb72994cf5b80db7605d24d447f5783fe2a2e49b", nTexte: 104, bilder: "0dff3659a64b636d2c5fddd4acf4af45bb097c712172dae7a52ea453b2c85b23", nBilder: 14 },
  "Seitheben Maschine|stehend": { texte: "ac1dac3ca98fb3ed451f72342c86a2280cea7e0e14ccd3e6492f30f4d3a25be1", nTexte: 98, bilder: "f7a08771cdea6af3a5682bc080e963863d47791fb3e4de78fe23714a14973a94", nBilder: 14 }
};
const SOLL = Object.assign({}, ALT, NEU);

/* X6c-2: zweite Bauart des Datensatzes „Beinpresse“ (Freischaltung je Bauart, X6c2-E1): Texte `exvis2.legpress45.*` (de, en) und Bilder der schrägen Bauart wie oben (bauart:1). Die Zahl der freigegebenen Datensätze bleibt 23. */
function hashesBau(n, bi) {
  const d = X.data[n], b = d.bauarten[bi], pre = b.texte + '.', t = [];
  for (const l of ['de', 'en']) for (const k of Object.keys(TXT[l]).filter((k) => k.startsWith(pre)).sort()) t.push(l + '\t' + k + '\t' + TXT[l][k]);
  const img = [];
  for (const th of ['light', 'dark']) {
    for (const u of [0, .25, .5, .75, 1]) img.push(th + ' u' + u + ' ' + shaImg(X.frameSvg(n, u, { marks: true, trace: true, theme: th, bauart: bi })));
    b.d.fehler.forEach((e, i) => img.push(th + ' f' + i + ' ' + shaImg(X.frameSvg(n, 0, { fehler: i, theme: th, bauart: bi }))));
  }
  return { texte: sha(t.join('\n')), nTexte: t.length, bilder: sha(img.join('\n')), nBilder: img.length };
}
const BAU = {
  "Beinpresse|schraeg": { texte: "d4db4de2725c7daf7f69525a3e9c8c682f42bdf51da8807d80ba0cdd26dec5c4", nTexte: 16, bilder: "7be0d661ad4e08a424bb5cb98c016f12dc6b0ffae0c4106b5f221ae61bcc84be", nBilder: 18 }
};

test('Die Zahl der freigegebenen Datensätze stimmt mit der Liste überein (keine stille Freigabe, keine stille Rücknahme)', () => {
  const frei = Object.keys(X.data).filter((n) => X.data[n].abgenommen).sort();
  expect(frei).toEqual(Object.keys(SOLL).sort());
  expect(Object.keys(ALT)).toHaveLength(12); expect(Object.keys(NEU)).toEqual(['Rudern vertikal eng', 'Klimmzug', 'Klimmzug mit Band', 'Hammer Curl', 'Kurzhantel Seitheben', 'Trizeps Überkopf Kurzhantel', 'Trizeps Pushdown', 'Trizeps Pushdown Seil', 'Beinstrecker', 'Beinbeuger liegend', 'Beinpresse', 'Glute Kickback', 'Glute Kickback|maschine', 'Seitheben Maschine', 'Seitheben Maschine|lehne', 'Seitheben Maschine|stehend']);   /* geändert mit der Freischaltung X7: drei Einträge mehr (Blätter der Seitheben Maschine), ältere Sollwerte unverändert */
});
for (const n of Object.keys(SOLL)) {
  test('Bestand unverändert: ' + n + ' (Texte seines Vorsatzes de und en, Bilder hell und dunkel)', () => {
    const h = hashes(n), s = SOLL[n];
    expect(h.nTexte, 'Zahl der Textschlüssel unter ' + X.data[n].texte + '.').toBe(s.nTexte);
    expect(h.texte, 'Texte').toBe(s.texte);
    expect(h.nBilder, 'Zahl der Bilder').toBe(s.nBilder);
    expect(h.bilder, 'Bilder').toBe(s.bilder);
  });
}

for (const key of Object.keys(BAU)) {
  test('Bestand unverändert: Bauart ' + key + ' (Texte exvis2.legpress45.* de und en, Bilder hell und dunkel); Bauart freigegeben', () => {
    const [n, k] = key.split('|'), bi = X.data[n].bauarten.findIndex((b) => b.k === k);
    expect(bi).toBeGreaterThan(0); expect(X.data[n].bauarten[bi].abgenommen).toBe(true); expect(typeof X.data[n].bauarten[bi].abnahme).toBe('string');
    const h = hashesBau(n, bi), s = BAU[key];
    expect(h.nTexte).toBe(s.nTexte); expect(h.texte, 'Texte').toBe(s.texte); expect(h.nBilder).toBe(s.nBilder); expect(h.bilder, 'Bilder').toBe(s.bilder);
  });
}
test('Jede weitere Bauart mit abgenommen:true hat einen Eintrag (keine stille Freigabe)', () => {
  const frei = []; for (const n of Object.keys(X.data)) (X.data[n].bauarten || []).forEach((b, i) => { if (i > 0 && b.abgenommen === true) frei.push(n + '|' + b.k); });
  expect(frei.sort()).toEqual(Object.keys(BAU).sort());
});
