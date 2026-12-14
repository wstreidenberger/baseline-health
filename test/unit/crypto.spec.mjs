/* Verschlüsselung (PLAN-STUFE2 F4, Abnahme): src/core/91-crypto.js läuft ohne Browser in einem vm-Kontext mit der WebCrypto von Node 22.
   Geprüft: Roundtrip (mit und ohne gzip, Unicode), falsches Passwort -> bad_password, Formatfelder, Iterationen 600000, Zufall (Salt/IV je Aufruf neu),
   Manipulation des Kopfs und der Daten, Grenzen (Iterationen, Version, Algorithmus), Erkennung (isEncrypted/header), Passwortprüfung.
   Nur synthetische Eingaben. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'src/core/91-crypto.js'), 'utf8');

/** Kern laden; gzip=false simuliert eine Umgebung ohne CompressionStream */
function load({ gzip = true } = {}) {
  const BL = { version: '9.9.9', t: undefined };
  const sandbox = {
    BL, console, Promise, JSON, Math, Date, Object, Array, String, Number, Error,
    crypto: globalThis.crypto, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, atob, btoa, Blob, Response,
    CompressionStream: gzip ? CompressionStream : undefined, DecompressionStream: gzip ? DecompressionStream : undefined
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(SRC, ctx, { filename: '91-crypto.js' });
  return BL.crypto;
}

/* Promises aus dem vm-Kontext sind für expect().rejects fremd: in ein Promise dieses Kontexts einwickeln */
const rej = (p) => expect(Promise.resolve(p)).rejects;
const PW = 'Kaffee-Pause-2026!';
const SAMPLE = JSON.stringify({ format: 'baseline-export', version: 1, collections: { werte: { w1: { marker: 'Testmarker', wert: 4.2, notiz: 'Umlaute äöüß, Emoji-frei, 日本語' } } } });
/* Der Test senkt die Iterationen nur dort, wo es um etwas anderes geht (Geschwindigkeit); der Roundtrip und die Felder-Prüfung nutzen den echten Wert. */
const FAST = { iterations: 20000 };

test.describe('BL.crypto', () => {
  test('Roundtrip mit 600.000 Iterationen: Klartext kommt exakt zurück, Format-Felder stimmen', async () => {
    const C = load();
    expect(C.available()).toBe(true);
    const enc = await C.encrypt(SAMPLE, PW);
    const o = JSON.parse(enc);
    expect(o.format).toBe('baseline-export-enc');
    expect(o.version).toBe(1);
    expect(o.kdf).toMatchObject({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000 });
    expect(typeof o.kdf.salt).toBe('string');
    expect(Buffer.from(o.kdf.salt, 'base64').length).toBe(16);
    expect(o.cipher).toMatchObject({ name: 'AES-GCM', tagLength: 128 });
    expect(Buffer.from(o.cipher.iv, 'base64').length).toBe(12);
    expect(o.komprimiert).toBe('gzip');
    expect(typeof o.exportedAt).toBe('string');
    expect(o.app.version).toBe('9.9.9');
    expect(typeof o.data).toBe('string');
    expect(C.ITERATIONS).toBe(600000);
    expect(await C.decrypt(enc, PW)).toBe(SAMPLE);
    /* auch als bereits geparstes Objekt */
    expect(await C.decrypt(o, PW)).toBe(SAMPLE);
  });

  test('der Klartext taucht in der Datei nicht auf (weder Collections noch Werte)', async () => {
    const C = load();
    const enc = await C.encrypt(SAMPLE, PW, FAST);
    expect(enc).not.toContain('collections');
    expect(enc).not.toContain('Testmarker');
    expect(enc).not.toContain('baseline-export"');
    expect(enc.startsWith('{"format":"baseline-export-enc"')).toBe(true);
  });

  test('falsches Passwort -> Fehler mit code bad_password; leeres Passwort -> empty_password', async () => {
    const C = load();
    const enc = await C.encrypt(SAMPLE, PW, FAST);
    await rej(C.decrypt(enc, PW + 'x')).toMatchObject({ code: 'bad_password' });
    await rej(C.decrypt(enc, '')).toMatchObject({ code: 'empty_password' });
    await rej(C.decrypt(enc, 'kaffee-pause-2026!')).toMatchObject({ code: 'bad_password' });   /* Groß-/Kleinschreibung zählt */
  });

  test('zu kurzes Passwort wird beim Verschlüsseln abgelehnt (weak_password)', async () => {
    const C = load();
    await rej(C.encrypt(SAMPLE, 'kurz', FAST)).toMatchObject({ code: 'weak_password' });
    await rej(C.encrypt(SAMPLE, '', FAST)).toMatchObject({ code: 'weak_password' });
    await rej(C.encrypt(SAMPLE, 'siebenz', FAST)).toMatchObject({ code: 'weak_password' });
    expect(await C.encrypt(SAMPLE, 'achtzeic', FAST)).toBeTruthy();
  });

  test('Salt und IV sind bei jedem Aufruf neu; gleiche Eingabe ergibt unterschiedliche Dateien', async () => {
    const C = load();
    const a = JSON.parse(await C.encrypt(SAMPLE, PW, FAST)), b = JSON.parse(await C.encrypt(SAMPLE, PW, FAST));
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.cipher.iv).not.toBe(b.cipher.iv);
    expect(a.data).not.toBe(b.data);
  });

  test('Unicode-Passwort: NFC und NFD sind gleich (NFKC-Normalisierung)', async () => {
    const C = load();
    const nfc = 'Pässwörd-Ünïcode-1', nfd = nfc.normalize('NFD');
    expect(nfc).not.toBe(nfd);
    const enc = await C.encrypt(SAMPLE, nfc, FAST);
    expect(await C.decrypt(enc, nfd)).toBe(SAMPLE);
  });

  test('ohne gzip-Unterstützung: komprimiert ist null, Roundtrip funktioniert; gzip-Datei lässt sich dort nicht öffnen (unsupported)', async () => {
    const plain = load({ gzip: false }), full = load();
    const encPlain = await plain.encrypt(SAMPLE, PW, FAST);
    expect(JSON.parse(encPlain).komprimiert).toBeNull();
    expect(await plain.decrypt(encPlain, PW)).toBe(SAMPLE);
    expect(await full.decrypt(encPlain, PW)).toBe(SAMPLE);   /* unkomprimiert lässt sich überall öffnen */
    const encGz = await full.encrypt(SAMPLE, PW, FAST);
    await rej(plain.decrypt(encGz, PW)).toMatchObject({ code: 'unsupported' });
    /* die Option komprimieren:false erzwingt unkomprimiert */
    expect(JSON.parse(await full.encrypt(SAMPLE, PW, { ...FAST, komprimieren: false })).komprimiert).toBeNull();
  });

  test('großer Inhalt (3 MB) bleibt exakt erhalten und schrumpft durch gzip', async () => {
    const C = load();
    const big = JSON.stringify({ format: 'baseline-export', version: 1, collections: { x: { a: { s: 'abcdefghij'.repeat(300000) } } } });
    const enc = await C.encrypt(big, PW, FAST);
    expect(enc.length).toBeLessThan(big.length / 10);
    expect(await C.decrypt(enc, PW)).toBe(big);
  });

  test('Manipulation: verändertes Kopffeld (Kompression, Iterationen, Version) oder verändertes Datenbyte macht das Öffnen unmöglich', async () => {
    const C = load();
    const o = JSON.parse(await C.encrypt(SAMPLE, PW, FAST));
    /* Kompression entfernt: AAD stimmt nicht mehr */
    await rej(C.decrypt({ ...o, komprimiert: null }, PW)).toMatchObject({ code: 'bad_password' });
    /* andere (zulässige) Iterationen ergeben einen anderen Schlüssel */
    await rej(C.decrypt({ ...o, kdf: { ...o.kdf, iterations: o.kdf.iterations + 1 } }, PW)).toMatchObject({ code: 'bad_password' });
    /* ein Byte im Chiffretext kippen */
    const raw = Buffer.from(o.data, 'base64'); raw[5] ^= 1;
    await rej(C.decrypt({ ...o, data: raw.toString('base64') }, PW)).toMatchObject({ code: 'bad_password' });
    /* abgeschnittener Inhalt */
    await rej(C.decrypt({ ...o, data: o.data.slice(0, 8) }, PW)).toMatchObject({ code: 'bad_format' });
    /* anderer IV */
    const iv = Buffer.from(o.cipher.iv, 'base64'); iv[0] ^= 1;
    await rej(C.decrypt({ ...o, cipher: { ...o.cipher, iv: iv.toString('base64') } }, PW)).toMatchObject({ code: 'bad_password' });
  });

  test('Grenzen: Format, Version, Algorithmus und Iterationen werden geprüft, bevor gerechnet wird', async () => {
    const C = load();
    const o = JSON.parse(await C.encrypt(SAMPLE, PW, FAST));
    await rej(C.decrypt('kein json', PW)).toMatchObject({ code: 'bad_format' });
    await rej(C.decrypt({ format: 'baseline-export', version: 1, collections: {} }, PW)).toMatchObject({ code: 'bad_format' });
    await rej(C.decrypt({ ...o, version: 2 }, PW)).toMatchObject({ code: 'unsupported' });
    await rej(C.decrypt({ ...o, version: 'x' }, PW)).toMatchObject({ code: 'bad_format' });
    await rej(C.decrypt({ ...o, kdf: { ...o.kdf, name: 'scrypt' } }, PW)).toMatchObject({ code: 'unsupported' });
    await rej(C.decrypt({ ...o, cipher: { ...o.cipher, name: 'AES-CBC' } }, PW)).toMatchObject({ code: 'unsupported' });
    await rej(C.decrypt({ ...o, komprimiert: 'zip' }, PW)).toMatchObject({ code: 'unsupported' });
    const t0 = Date.now();
    await rej(C.decrypt({ ...o, kdf: { ...o.kdf, iterations: 900000000 } }, PW)).toMatchObject({ code: 'unsupported' });   /* kein Rechenzeit-Angriff */
    await rej(C.decrypt({ ...o, kdf: { ...o.kdf, iterations: 5 } }, PW)).toMatchObject({ code: 'unsupported' });
    await rej(C.decrypt({ ...o, kdf: { ...o.kdf, iterations: 12345.5 } }, PW)).toMatchObject({ code: 'unsupported' });
    expect(Date.now() - t0).toBeLessThan(500);
  });

  test('isEncrypted und header erkennen die Datei ohne Passwort', async () => {
    const C = load();
    const enc = await C.encrypt(SAMPLE, PW, FAST);
    expect(C.isEncrypted(enc)).toBe(true);
    expect(C.isEncrypted(JSON.parse(enc))).toBe(true);
    expect(C.isEncrypted(SAMPLE)).toBe(false);
    expect(C.isEncrypted('')).toBe(false);
    expect(C.isEncrypted('{kaputt')).toBe(false);
    expect(C.isEncrypted(null)).toBe(false);
    expect(C.isEncrypted({ format: 'baseline-export' })).toBe(false);
    const h = C.header(enc);
    expect(h).toMatchObject({ version: 1, iterations: 20000, komprimiert: 'gzip' });
    expect(typeof h.exportedAt).toBe('string');
    expect(C.header(SAMPLE)).toBeNull();
  });

  test('checkPassword: Mindestlänge und grobe Stufe', () => {
    const C = load();
    expect(C.MIN_LENGTH).toBe(8);
    expect(C.checkPassword('abc')).toMatchObject({ ok: false, stufe: 0, laenge: 3 });
    expect(C.checkPassword('abcdefgh')).toMatchObject({ ok: true, stufe: 1 });
    expect(C.checkPassword('Abcdefg1!')).toMatchObject({ ok: true, stufe: 2 });
    expect(C.checkPassword('ein-langes-passwort-aus-worten')).toMatchObject({ ok: true, stufe: 3 });
  });

  test('ohne WebCrypto: available() ist false, encrypt/decrypt werfen no_crypto', async () => {
    const BL = { version: '1.0.0' };
    const ctx = vm.createContext({ BL, console, Promise, JSON, Object, Array, String, Number, Error, TextEncoder, TextDecoder, Uint8Array, atob, btoa });
    vm.runInContext(SRC, ctx);
    expect(BL.crypto.available()).toBe(false);
    await rej(BL.crypto.encrypt('x', PW)).toMatchObject({ code: 'no_crypto' });
    await rej(BL.crypto.decrypt({}, PW)).toMatchObject({ code: 'no_crypto' });
  });
});
