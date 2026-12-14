# Signierung für Google Play

Diese Datei erklärt, wie Baseline signiert wird, wer welchen Schlüssel besitzt und was bei Verlust zu tun ist. Der Ablauf eines Releases steht in `docs/RELEASE.md` (Abschnitt Upload-Schlüssel verweist hierher). Schlüssel, Passwörter und `store/owner.json` gehören nie ins Repository; `.gitignore` blockiert `*.jks`, `*.keystore` und `store/owner.json`, und `build/check.mjs` bricht bei einem Fund ab.

## Zwei Schlüssel, zwei Zuständigkeiten

| Schlüssel | Besitzer | Zweck |
|---|---|---|
| Upload-Schlüssel | du (Datei `baseline-upload.jks`) | Signiert das App-Bundle, das du hochlädst. Google prüft damit, dass der Upload von dir kommt. |
| App-Signaturschlüssel | Google (Play App Signing) | Signiert die an Nutzer ausgelieferten APKs. Du siehst ihn nie. |

Play App Signing ist Pflicht für neue Apps im AAB-Format. Der Vorteil: Geht der Upload-Schlüssel verloren, lässt er sich über die Play Console zurücksetzen. Die App selbst bleibt aktualisierbar.

## Upload-Schlüssel erzeugen (einmalig, lokal)

```
keytool -genkeypair -v -keystore baseline-upload.jks -alias baseline -keyalg RSA -keysize 2048 -validity 10000
```

`keytool` kommt mit dem JDK 21. Das Werkzeug fragt zwei Passwörter (Keystore, Schlüssel) und Namensangaben ab; die Namensangaben dürfen frei bleiben. Du kannst beide Passwörter gleich wählen. Danach prüfen:

```
keytool -list -v -keystore baseline-upload.jks -alias baseline
```

Notiere den SHA-256-Fingerabdruck; die Play Console zeigt ihn nach dem ersten Upload ebenfalls an, damit lässt sich die Übereinstimmung prüfen.

## Sichern

- `baseline-upload.jks` und beide Passwörter in einem Passwortmanager und zusätzlich offline (zum Beispiel verschlüsselter USB-Stick) ablegen.
- Die Datei nie in Cloud-Notizen, Chats oder dieses Repository kopieren.

## GitHub-Geheimnisse

Settings, Secrets and variables, Actions, New repository secret:

| Name | Inhalt |
|---|---|
| `BL_KEYSTORE_B64` | Ausgabe von `base64 -w0 baseline-upload.jks` (eine Zeile) |
| `BL_KEYSTORE_PASSWORD` | Keystore-Passwort |
| `BL_KEY_ALIAS` | `baseline` |
| `BL_KEY_PASSWORD` | Passwort des Schlüssels |
| `BL_OWNER_JSON` | Inhalt von `store/owner.json` (für die Datenschutzerklärung, siehe `store/owner.example.json`) |

Der Workflow `android-release.yml` (manuell oder bei Tag `v*`) legt den Keystore für die Dauer des Laufs in ein temporäres Verzeichnis, baut mit Gradle `bundleRelease` und `assembleRelease`, prüft das APK mit `apksigner verify --print-certs`, löscht den Keystore wieder und legt AAB und APK als Artefakt ab. Der versionCode wird aus der Version in `package.json` berechnet (1.4.1 → 1004001); Google verlangt für jedes Upload einen höheren Code, also vor jedem Release die Version erhöhen.

## Lokal signiert bauen (ohne CI)

Gradle signiert nur, wenn alle vier Umgebungsvariablen gesetzt sind. Ohne sie entsteht ein unsigniertes Paket.

```
export BL_KEYSTORE_PATH=/pfad/zu/baseline-upload.jks
export BL_KEYSTORE_PASSWORD=...
export BL_KEY_ALIAS=baseline
export BL_KEY_PASSWORD=...
cd android && ./gradlew bundleRelease assembleRelease
```

Die Variablen nur in der aktuellen Shell setzen, nicht in Dateien schreiben.

## Erster Upload

Den allerersten Upload (Versions-Code 1) machst du von Hand in der Play Console: App anlegen, Play App Signing aktivieren, die `.aab` aus dem Artefakt hochladen. Damit registriert Google deinen Upload-Schlüssel. Alle späteren Releases laufen aus der CI. Auch hier gilt: Der Versions-Code muss bei jedem Upload größer sein als beim vorherigen.

## Verlust des Upload-Schlüssels

Bei Play App Signing: In der Play Console unter Test und Veröffentlichung, App-Integrität, App-Signatur den Upload-Schlüssel zurücksetzen (Support-Antrag mit neuem Zertifikat). Danach neuen Schlüssel mit dem Befehl oben erzeugen, die vier Geheimnisse ersetzen. Die Freischaltung dauert in der Regel einige Tage. Ohne Play App Signing wäre die App nicht mehr aktualisierbar; deshalb nie ohne betreiben.

## Verlust oder Preisgabe eines Passworts

Wurde das Keystore-Passwort oder die Datei offengelegt (zum Beispiel versehentlich committet), den Upload-Schlüssel sofort in der Play Console zurücksetzen lassen und alle Geheimnisse rotieren. Dann die Git-Historie bereinigen, nicht nur die Datei löschen.
