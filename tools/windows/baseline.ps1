# Baseline unter Windows bauen und testen.
#
# Die npm-Skripte in package.json sind fuer Linux/macOS geschrieben (z. B. "BL_TARGET=artifact node ...",
# "./gradlew"). Dieses Skript ruft sie unter Windows ueber Git Bash auf und setzt JDK 21 und Android SDK
# nur fuer diesen Aufruf. Es aendert keine globalen Einstellungen.
#
# Aufruf aus dem Repo-Ordner (PowerShell):
#   powershell -ExecutionPolicy Bypass -File tools\windows\baseline.ps1 <befehl>
#
# Befehle:
#   doctor      Werkzeuge pruefen (Node, Git Bash, JDK 21, Android SDK)
#   setup       npm ci (App und Server)
#   build       Web-Build nach www/
#   artifact    Artifact-Build nach www-artifact/artifact.html
#   test        Playwright gegen www/ (alle E2E- und Unit-Tests, dauert lange)
#   test-artifact  Artifact-Tests (rund 100 Tests)
#   server-test Server: typecheck und vitest
#   apk         Debug-APK bauen (android/app/build/outputs/apk/debug/app-debug.apk)
#   dev         Web-Build und lokaler Server auf http://127.0.0.1:8080

param([Parameter(Position = 0)][string]$Command = "doctor", [Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest)

$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $repo

function Find-GitBash {
  $candidates = @("$env:ProgramFiles\Git\bin\bash.exe", "${env:ProgramFiles(x86)}\Git\bin\bash.exe", "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe")
  foreach ($c in $candidates) { if ($c -and (Test-Path $c)) { return $c } }
  throw "Git Bash nicht gefunden. Git fuer Windows installieren: https://git-scm.com/download/win"
}

function Find-Jdk21 {
  if ($env:BL_JAVA_HOME -and (Test-Path "$env:BL_JAVA_HOME\bin\java.exe")) { return $env:BL_JAVA_HOME }
  $roots = @("$env:ProgramFiles\Eclipse Adoptium", "$env:ProgramFiles\Microsoft", "$env:ProgramFiles\Java", "$env:USERPROFILE\.jdks")
  foreach ($r in $roots) {
    if (Test-Path $r) {
      $hit = Get-ChildItem $r -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match "jdk-?21" } | Sort-Object Name -Descending | Select-Object -First 1
      if ($hit) { return $hit.FullName }
    }
  }
  $jbr = "$env:ProgramFiles\Android\Android Studio\jbr"
  if (Test-Path "$jbr\bin\java.exe") { return $jbr }
  throw "JDK 21 nicht gefunden. Installieren (z. B. winget install EclipseAdoptium.Temurin.21.JDK) oder BL_JAVA_HOME setzen."
}

function Find-AndroidSdk {
  foreach ($c in @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, "$env:LOCALAPPDATA\Android\Sdk")) { if ($c -and (Test-Path "$c\platform-tools")) { return $c } }
  throw "Android SDK nicht gefunden. Android Studio installieren oder ANDROID_HOME setzen."
}

function Invoke-Bash([string]$cmd) {
  $bash = Find-GitBash
  & $bash -lc "cd '$($repo.Path -replace '\\','/')' && $cmd"
  if ($LASTEXITCODE -ne 0) { throw "Fehlgeschlagen (Exit $LASTEXITCODE): $cmd" }
}

function Invoke-Npm([string]$script) {
  $bash = (Find-GitBash) -replace '\\', '/'
  Invoke-Bash "npm run $script --script-shell '$bash' $($Rest -join ' ')"
}

function Set-AndroidEnv {
  $env:JAVA_HOME = Find-Jdk21
  $env:ANDROID_HOME = Find-AndroidSdk
  $env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
}

switch ($Command) {
  "doctor" {
    "Repo:        $repo"
    "Node:        " + (node --version)
    "npm:         " + (npm --version)
    "Git Bash:    " + (Find-GitBash)
    "JDK 21:      " + (Find-Jdk21)
    "Android SDK: " + (Find-AndroidSdk)
    "Branch:      " + (git rev-parse --abbrev-ref HEAD)
    "autocrlf:    " + (git config core.autocrlf) + "  (egal, .gitattributes erzwingt LF)"
    if (-not (Test-Path "node_modules")) { "Hinweis: node_modules fehlt -> 'setup' ausfuehren" }
    if (-not (Test-Path "store\owner.json")) { "Hinweis: store\owner.json fehlt (Datenschutz-Marker sichtbar, Cloud in der App unsichtbar). Vorlage: store\owner.example.json" }
  }
  "setup"         { Invoke-Bash "npm ci && npm --prefix server ci" }
  "build"         { Invoke-Npm "build" }
  "artifact"      { Invoke-Npm "build:artifact" }
  "test"          { Invoke-Npm "test" }
  "test-artifact" { Invoke-Npm "test:artifact" }
  "server-test"   { Invoke-Bash "npm --prefix server run typecheck && npm --prefix server test" }
  "dev"           { Invoke-Npm "dev" }
  "apk" {
    Set-AndroidEnv
    Invoke-Npm "build"
    Invoke-Bash "npx cap sync android"
    Push-Location android
    try { .\gradlew.bat assembleDebug; if ($LASTEXITCODE -ne 0) { throw "Gradle fehlgeschlagen" } } finally { Pop-Location }
    "APK: android\app\build\outputs\apk\debug\app-debug.apk"
  }
  default { throw "Unbekannter Befehl '$Command'. Siehe Kopf dieser Datei." }
}
