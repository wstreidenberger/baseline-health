<#
.SYNOPSIS
  Baseline Cloud: Ein-Befehl-Setup für Windows (Linux und macOS: setup.sh).

.DESCRIPTION
  Richtet den Cloudflare Worker "baseline-cloud" ein: Anmeldung, KV, D1 (EU), Migrationen, Geheimnisse, Deploy, Rauchtest.
  Das eigentliche Setup läuft in scripts/setup.mjs (Node); dieses Skript prüft nur Node 22, installiert die Abhängigkeiten
  und reicht die Parameter durch. Geheimnisse werden verdeckt abgefragt und nie gespeichert oder angezeigt.

.PARAMETER Domain
  Optional: eigene Domain für den Worker, z. B. cloud.example.de (Standard: workers.dev-Adresse).

.PARAMETER Email
  Anmeldung per E-Mail-Code: off (Standard), cloudflare, resend oder log (log gilt nur lokal).

.PARAMETER EmailFrom
  Absender, z. B. "Baseline <login@example.de>".

.PARAMETER EmailAllow
  Kommagetrennte Adressen, an die E-Mail-Codes gehen dürfen.

.PARAMETER GoogleClientId
  Web-Client-ID aus der Google Cloud Console (kein Geheimnis).

.PARAMETER GoogleJson
  Pfad zur von Google heruntergeladenen client_secret_….json (liest Client-ID und Secret). Ohne Angabe sucht das Setup
  im Ordner Downloads nach einer passenden Datei und fragt nach.

.PARAMETER Coach
  Coach-Guthaben (KI-Coach über das Anthropic-API-Guthaben des Betreibers): off (Standard), allowlist oder all.
  Ungleich off fragt das Setup den ANTHROPIC_API_KEY verdeckt ab.

.PARAMETER CoachAllow
  Kommagetrennte Konto-Adressen für -Coach allowlist (Pflicht dort).

.PARAMETER CoachModel
  Modell, das der Server erzwingt (Standard: claude-sonnet-5-5).

.PARAMETER Rotate
  Geheimnisse neu erzeugen bzw. neu abfragen.

.PARAMETER Check
  Nur Status anzeigen, nichts ändern.

.PARAMETER DryRun
  Nur die Befehle anzeigen, nichts ausführen und nichts schreiben.

.PARAMETER Local
  Lokale Entwicklung vorbereiten (.dev.vars, lokale Migrationen) statt Deploy.

.PARAMETER NoSmoke
  Rauchtest nach dem Deploy auslassen.

.EXAMPLE
  .\setup.ps1 -DryRun

.EXAMPLE
  .\setup.ps1 -GoogleClientId 1234-abc.apps.googleusercontent.com

.EXAMPLE
  .\setup.ps1 -Domain cloud.example.de -Email cloudflare -EmailFrom "Baseline <login@example.de>"
#>
[CmdletBinding()]
param(
  [string]$Domain = "",
  [ValidateSet("off", "cloudflare", "resend", "log")]
  [string]$Email = "",
  [string]$EmailFrom = "",
  [string]$EmailAllow = "",
  [string]$GoogleClientId = "",
  [string]$GoogleJson = "",
  [ValidateSet("off", "allowlist", "all")]
  [string]$Coach = "",
  [string]$CoachAllow = "",
  [string]$CoachModel = "",
  [switch]$Rotate,
  [switch]$Check,
  [switch]$DryRun,
  [switch]$Local,
  [switch]$NoSmoke
)

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js 22 oder neuer ist nicht installiert (https://nodejs.org)."
  exit 1
}
$major = [int](& node -p "process.versions.node.split('.')[0]")
if ($major -lt 22) {
  Write-Error ("Node.js 22 oder neuer wird gebraucht (gefunden: " + (& node -v) + ").")
  exit 1
}

if (-not (Test-Path -Path (Join-Path $PSScriptRoot "node_modules/wrangler"))) {
  Write-Host "Abhängigkeiten werden installiert (npm ci) ..."
  & npm ci
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$setupArgs = @()
if ($Domain)         { $setupArgs += @("--domain", $Domain) }
if ($Email)          { $setupArgs += @("--email", $Email) }
if ($EmailFrom)      { $setupArgs += @("--email-from", $EmailFrom) }
if ($EmailAllow)     { $setupArgs += @("--email-allow", $EmailAllow) }
if ($GoogleClientId) { $setupArgs += @("--google-client-id", $GoogleClientId) }
if ($GoogleJson)     { $setupArgs += @("--google-json", $GoogleJson) }
if ($Coach)          { $setupArgs += @("--coach", $Coach) }
if ($CoachAllow)     { $setupArgs += @("--coach-allow", $CoachAllow) }
if ($CoachModel)     { $setupArgs += @("--coach-model", $CoachModel) }
if ($Rotate)         { $setupArgs += "--rotate" }
if ($Check)          { $setupArgs += "--check" }
if ($DryRun)         { $setupArgs += "--dry-run" }
if ($Local)          { $setupArgs += "--local" }
if ($NoSmoke)        { $setupArgs += "--no-smoke" }

& node (Join-Path $PSScriptRoot "scripts/setup.mjs") @setupArgs
exit $LASTEXITCODE
