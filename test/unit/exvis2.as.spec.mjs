/* Bauplan AS-Quellen (docs/PLAN-EXVIS-2.md, AS-E9): Ausfallschritte nach den Fachquellen berichtigt.
   Feste Zeichenketten aus AS-E2 bis AS-E5, nicht aus dem Code gelesen. Bild-Hashes: Stand vor dem Patch (9b06dd3). */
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
const X = ctx.BL.exvis2, N = 'Ausfallschritte', P = 'exvis2.lunge.';
const de = JSON.parse(read('src/i18n/parts/exvis2.de.json')), en = JSON.parse(read('src/i18n/parts/exvis2.en.json'));
const sha = (s) => crypto.createHash('sha256').update(s.replace(/<style>[\s\S]*?<\/style>/g, '')).digest('hex');

const FEST_DE = {
  "punkt.2.t": "Vorderes Knie über dem Knöchel.",
  "punkt.2.s": "Das Knie schiebt nicht über die Zehen und fällt nicht nach innen. Nach innen siehst du am besten von vorn.",
  "fehler.2.why": "Das vordere Knie wandert über die Zehen. Ursache kann ein zu kurzer Schritt sein oder eine Hüfte, die beim Absenken nach vorn statt gerade nach unten geht.",
  "fehler.2.fix": "Mach den Schritt etwas größer. Die Hüfte geht gerade nach unten und wieder nach oben. Das vordere Knie steht über dem Knöchel, nicht über den Zehen.",
  "fehler.1.h": "Oberkörper zu weit nach vorn gebeugt",
  "fehler.1.why": "Der Oberkörper beugt sich zu weit nach vorn. Das gehört zu den häufigen Fehlern beim Ausfallschritt.",
  "fehler.1.fix": "Oberkörper aufrecht halten, Brust und Kopf oben, Blick geradeaus. Nicht in der Taille nach vorn beugen.",
  "punkt.1.t": "Oberkörper aufrecht.",
  "punkt.1.s": "Rücken gerade, Brust und Kopf oben, Blick geradeaus. Spann den Bauch an und mach kein Hohlkreuz. Beuge dich nicht in der Taille nach vorn.",
  "quellen.intro": "Inhaltlich gegen acht Quellen:",
  "quelle.6": "National Strength and Conditioning Association (NSCA): The Undervalued Lunge (Personal Training Quarterly)",
  "quelle.7": "American Council on Exercise: Exercise Library, Forward Lunge (ohne Gewicht)",
  "quelle.8": "National Federation of Professional Trainers (NFPT): 12 Common Exercise Form Mistakes",
  "abweichung": "Diese Punkte weichen ab. Start: ACE beschreibt einen Schritt nach vorn. Die Figur beginnt in der Schrittstellung und zeigt Absenken und Aufrichten. Fußbreite: ACE hüftbreit, Hattiesburg Clinic schulterbreit. Es gilt hüftbreit. Tiefe: ACE nennt einen angenehmen Bewegungsumfang, Hattiesburg Clinic den Oberschenkel parallel zum Boden, Calgary, Cleveland Clinic und NSCA etwa 90 Grad im vorderen Knie. Es gilt der angenehme Umfang, 90 Grad dient als Orientierung. Hinteres Knie: Calgary und NSCA nennen etwa 90 Grad, Cleveland Clinic etwa 45 Grad. Die Darstellung nennt dafür keinen Winkel. Oberkörper: NSCA verlangt einen geraden, aufrechten Oberkörper und führt das Vorbeugen als Fehler. Die ACE-Anleitung zum Ausfallschritt ohne Gewicht beschreibt dagegen ein Vorbeugen aus der Hüfte mit flachem Rücken, NFPT ein nur leichtes Vorbeugen; ein ganz starr senkrechter Rücken kann laut NFPT das Hohlkreuz im unteren Rücken verstärken. Es gilt aufrecht. Als Fehler zeigt die Darstellung ein zu weites Vorbeugen. Schienbein: NSCA verlangt das vordere Knie direkt über dem Knöchel und nicht über den Zehen, die Cleveland Clinic ein senkrechtes Schienbein. Die ACE-Anleitung zum Ausfallschritt ohne Gewicht beschreibt ein leicht nach vorn geneigtes Schienbein. Es gilt: Knie über dem Knöchel. Calgary beschreibt die Übung für Eishockey. Die Technikpunkte sind allgemein. Knie, die nach innen fallen, sind nur von vorn sichtbar. Die Seitenansicht zeigt dazu kein Fehlbild."
};
const FEST_EN = {
  "punkt.2.t": "Front knee over the ankle.",
  "punkt.2.s": "The knee does not drift past the toes and does not cave inward. You see \"inward\" best from the front.",
  "fehler.2.why": "The front knee travels past the toes. A step that is too short can cause this, or hips that move forward instead of straight down as you lower.",
  "fehler.2.fix": "Take a slightly longer step. The hips move straight down and up. The front knee is over the ankle, not over the toes.",
  "fehler.1.h": "Torso bent too far forward",
  "fehler.1.why": "The torso bends too far forward. This is one of the common lunge mistakes.",
  "fehler.1.fix": "Keep the torso upright, chest and head up, looking straight ahead. Do not bend at the waist.",
  "punkt.1.t": "Torso upright.",
  "punkt.1.s": "Back straight, chest and head up, looking straight ahead. Brace your abs and do not arch your lower back. Do not bend at the waist.",
  "quellen.intro": "Content checked against eight sources:",
  "quelle.6": "National Strength and Conditioning Association (NSCA): The Undervalued Lunge (Personal Training Quarterly)",
  "quelle.7": "American Council on Exercise: Exercise Library, Forward Lunge (no weights)",
  "quelle.8": "National Federation of Professional Trainers (NFPT): 12 Common Exercise Form Mistakes",
  "abweichung": "These points differ. Start: ACE describes a step forward. The figure starts in the split stance and shows lowering and rising. Stance width: ACE hip-width, Hattiesburg Clinic shoulder-width. Hip-width applies. Depth: ACE says a comfortable range of motion, Hattiesburg Clinic the thigh parallel to the floor, Calgary, Cleveland Clinic and NSCA about 90 degrees in the front knee. The comfortable range applies, 90 degrees is a guide. Back knee: Calgary and NSCA say about 90 degrees, Cleveland Clinic about 45 degrees. The illustration gives no angle for it. Torso: NSCA calls for a straight, upright torso and lists a forward torso lean as an error. The ACE instructions for the forward lunge without weights, by contrast, describe bending forward at the hips with a flat back, and NFPT says the torso should lean only slightly forward; according to NFPT, a rigidly upright back can increase the arch in the lower back. Upright applies. As an error, the illustration shows leaning too far forward. Shin: NSCA wants the front knee directly above the ankle and not over the toe, Cleveland Clinic a vertical front shin. The ACE instructions for the forward lunge without weights describe the shin in a slight forward lean. Knee over the ankle applies. Calgary describes the exercise for ice hockey. The technique points are general. Knees caving inward are only visible from the front. The side view shows no error image for it."
};
const BILDER = {
  "dark-u0": "7dac7f7b72c18ed661896fa3c8d1ea79d31f527d74e77d3dc58930a4bd66b8d7",
  "dark-u0.5": "8dcfd1f5dbc779b83fbcf1aee8d3785358240ad86f81aa1b2f8d14fd8e487674",
  "dark-u1": "ef9d2685c610c731f76dda58d4f5df17541b3baeb1890b83ddc5647ab24298dc",
  "dark-f0": "c4a3ce8cc7857747f37d0fbd9d7b73c93d722a7fadf6594bab2a8799b0445f34",
  "dark-f1": "c79db385ddf76bbd099f69c430e0ca78135c93aa992252b04e78a5485c8c3f74",
  "light-u0": "deb6f126889aafd164fcc057f55323293b74ba495926f08406a48446c5b8ae77",
  "light-u0.5": "148ab8fd1ca95bc034b3c0ba9ebd8b765868b45a35575e32ece5c5ff635134fa",
  "light-u1": "638494b5ab7a930328f822e4db65093d2470e5df6dab07b7bace704521091c20",
  "light-f0": "bae7ae4e669f4fb68d5c5dc3e761a87a735a9ad50807bd1d427550fcd39e2742",
  "light-f1": "ac7c91d6186495008e232984a9e28359d01f939686adf38abf0a9e39e7fa9849"
};

test('AS-E2 bis AS-E5: geänderte und feste Texte de zeichengenau', () => {
  for (const [k, v] of Object.entries(FEST_DE)) expect(de[P + k], k).toBe(v);
});
test('AS-E2 bis AS-E5: geänderte und feste Texte en zeichengenau', () => {
  for (const [k, v] of Object.entries(FEST_EN)) expect(en[P + k], k).toBe(v);
});
test('AS-E2: kein "senkrecht" und kein "vertical" in punkt.* und fehler.* von Ausfallschritte', () => {
  for (const [tx, re] of [[de, /senkrecht/i], [en, /vertical/i]]) {
    const keys = Object.keys(tx).filter((k) => k.startsWith(P + 'punkt.') || k.startsWith(P + 'fehler.'));
    expect(keys.length).toBeGreaterThan(10);
    for (const k of keys) expect(tx[k], k).not.toMatch(re);
  }
});
test('AS-E5: belege tragen Index 5 an den sechs Schlüsseln, Quellen 5 bis 7 sind Fachorganisationen', () => {
  const d = X.data[N];
  for (const k of ['punkt.1', 'punkt.2', 'punkt.3', 'ablauf.2', 'fehler.1', 'fehler.2']) expect(d.belege[k], k).toContain(5);
  expect(d.belege['fehler.2']).toEqual([1, 3, 5, 6]);
  expect(d.belege['punkt.1']).toEqual([0, 1, 2, 3, 5, 6]);
  expect(d.belege.tiefe).toEqual([0, 1, 2, 3, 5]);
  expect(d.quellen).toHaveLength(8);
  for (const i of [5, 6, 7]) expect(d.quellen[i].org, 'Quelle ' + i).toBe(true);
});
test('AS-E4: Ausfallschritte hat abweichung und alle Quellentexte de und en', () => {
  for (let i = 1; i <= 8; i++) { expect(de[P + 'quelle.' + i], 'de ' + i).toBeTruthy(); expect(en[P + 'quelle.' + i], 'en ' + i).toBeTruthy(); }
  expect(de[P + 'quelle.9']).toBeUndefined();
});
test('AS-E9 (4): X.check meldet für alle zwanzig freigegebenen (seit X5d-2 mit „Trizeps Pushdown Seil“) Übungen nichts', () => {
  const names = Object.keys(X.data).filter((n) => X.data[n].abgenommen);
  expect(names).toHaveLength(28);   /* geändert mit der Freischaltung X7: 28 (drei Blätter Seitheben Maschine), vorher 25 */
  for (const n of names) expect(X.check(n), n).toEqual([]);
});
test('AS-E6: Bilder von Ausfallschritte (Start, Mitte, Ende, 2 Fehlbilder, hell und dunkel) gleichen dem Stand vor dem Patch', () => {
  const now = {};
  for (const th of ['dark', 'light']) {
    for (const u of [0, .5, 1]) now[th + '-u' + u] = sha(X.frameSvg(N, u, { marks: true, trace: true, theme: th }));
    X.data[N].fehler.forEach((e, i) => { now[th + '-f' + i] = sha(X.frameSvg(N, 0, { fehler: i, theme: th })); });
  }
  expect(Object.keys(now)).toHaveLength(10);
  expect(now).toEqual(BILDER);
});
test('AS-E8: keine Quelle auf sfuathletics.com oder gopurpleaces.com trägt org:true', () => {
  let n = 0;
  for (const name of Object.keys(X.data)) for (const q of X.data[name].quellen || []) {
    if (/sfuathletics\.com|gopurpleaces\.com/.test(q.url)) { n++; expect(q.org, q.url).not.toBe(true); }
  }
  expect(n).toBe(2);
});
