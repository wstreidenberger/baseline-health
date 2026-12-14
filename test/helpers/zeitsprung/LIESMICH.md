# Zeitsprung: Tests an einem späteren Kalendertag laufen lassen

Zweck: finden, welche Tests rot werden, nur weil Zeit vergeht (Beispieldaten mit festem Stand, feste Daten im Test). Nur Diagnose, gehört zu keinem Build.

```
export TZ=Europe/Berlin
BL_CLOUD_URL= BL_WWW=www-zs npm run build
cp -r www-zs www-zs98
node test/helpers/zeitsprung/inject.mjs www-zs98/index.html 98
BL_SHIFT_DAYS=98 NODE_OPTIONS="--import=$PWD/test/helpers/zeitsprung/shift-node.mjs" \
  BL_WWW=www-zs98 BL_PORT=<frei> npx playwright test --workers=1 --timeout=30000
```

- Beide Teile gehören zusammen: `inject.mjs` stellt die Uhr der Seite vor, `shift-node.mjs` die Uhr des Test-Prozesses. Die Zahl der Tage muss gleich sein.
- Tests mit eigener fester Uhr (`page.clock.setFixedTime`) bleiben fest. Das ist gewollt: Sie sind gegen den Kalender schon geschützt.
- Ein Test ist erst dann eine Zeitbombe, wenn er mit Zeitsprung immer rot und in echter Zeit immer grün ist (einzeln je dreimal wiederholen).
- Behebung im Test: feste Uhr setzen (Muster `test/e2e/autofill.spec.mjs`) oder das Datum relativ zu heute rechnen. Keine Prüfung abschwächen.
- Stand 13.11.2026 (plus 98 Tage, 2.016 Tests): 1.993 bestanden, 16 übersprungen, 7 rot; davon 4 Zeitbomben (behoben), 3 Wackler. Einordnung: `docs/design-2.0/FORTSCHRITT.md`, „Messung mit plus 98 Tagen“.
- Die Ordner `www-zs*` nicht committen.
