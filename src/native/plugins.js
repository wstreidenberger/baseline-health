/* ===================================================================
   Capacitor-Plugins -> window.Cap (wird mit esbuild nach www/native.js gebündelt, PLAN.md 2.4)
   Besitzer: WP-A.

   Im Browser (Tests, Entwicklung) laufen die Plugins im Web-Modus oder melden "nicht verfügbar";
   Cap.isNative unterscheidet das. Die App-Schicht (src/core) benutzt ausschließlich window.Cap und
   prüft Cap.isNative, bevor sie ein natives Plugin voraussetzt.

   Namen: Capacitor, Health, Filesystem, Directory, Encoding, Share, Clipboard, Camera, FilePicker, SecureStorage,
          Preferences, StatusBar, Style, SplashScreen, App, Browser, AppLauncher (Links an andere Apps, z. B. Claude), isNative, platform
          + Stufe 2: LocalNotifications (Erinnerungen), BiometricAuth + BiometryType + BiometryError (App-Sperre),
            PrivacyScreen (Inhalte verbergen/FLAG_SECURE), PdfGenerator (Arzt-Report als PDF)
          + Version 1.4: CapacitorHttp (aus @capacitor/core; Open-Food-Facts-Abfrage mit eigenem User-Agent, core/48-off.js)
          + Version 1.3: ShareTarget (Teilen-Ziel für PDF aus anderen Apps, Ereignis shareReceived; nur Android, Empfang in core/47-receipt.js)
   =================================================================== */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { AppLauncher } from '@capacitor/app-launcher';
import { Camera } from '@capacitor/camera';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import { Clipboard } from '@capacitor/clipboard';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { Health } from '@capgo/capacitor-health';
import { LocalNotifications } from '@capacitor/local-notifications';
import { BiometricAuth, BiometryType, BiometryError, BiometryErrorType } from '@aparajita/capacitor-biometric-auth';
import { PrivacyScreen } from '@capacitor-community/privacy-screen';
import { PdfGenerator } from '@capgo/capacitor-pdf-generator';
import { CapacitorShareTarget } from '@capgo/capacitor-share-target';

window.Cap = {
  Capacitor, CapacitorHttp, Health, Filesystem, Directory, Encoding, Share, Clipboard, Camera, FilePicker, SecureStorage,
  Preferences, StatusBar, Style, SplashScreen, App, Browser, AppLauncher,
  LocalNotifications, BiometricAuth, BiometryType, BiometryError, BiometryErrorType, PrivacyScreen, PdfGenerator,
  ShareTarget: CapacitorShareTarget,
  isNative: Capacitor.isNativePlatform(),
  platform: Capacitor.getPlatform()
};
