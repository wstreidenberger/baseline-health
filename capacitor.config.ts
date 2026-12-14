import type { CapacitorConfig } from '@capacitor/cli';

/* webDir kann pro Agent/Lauf per BL_WWW überschrieben werden (siehe README). */
const config: CapacitorConfig = {
  appId: 'app.baselinehealth',
  appName: 'Baseline',
  webDir: process.env.BL_WWW || 'www',
  server: { androidScheme: 'https' },
  /* Die WebView läuft unter https://localhost. Ohne allowMixedContent blockiert sie jedes http-Ziel (z. B. LM Studio im Heimnetz). Mit true entscheidet nur noch
     network_security_config.xml, welche Hosts Klartext dürfen (alle anderen bleiben gesperrt). */
  android: { allowMixedContent: true },
  plugins: {
    SplashScreen: { launchShowDuration: 0, backgroundColor: '#0B0C14' },
    /* Android bis 14: WebView unterhalb der Statusleiste; ab 15 erzwingt das System Rand-zu-Rand, dort regelt SystemBars die Ränder (env(safe-area-inset-*)). */
    StatusBar: { style: 'DARK', backgroundColor: '#0B0C14', overlaysWebView: false },
    SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover', style: 'DARK' },
    /* Erinnerungen: monochromes Symbol aus res/drawable/ic_stat_baseline.xml, Akzentfarbe der App. Keine exakten Alarme (siehe AndroidManifest). */
    LocalNotifications: { smallIcon: 'ic_stat_baseline', iconColor: '#FFB81F' },
    /* Inhalte verbergen (FLAG_SECURE): standardmäßig aus; die App schaltet per Cap.PrivacyScreen.enable()/disable() nach dem Sicherheitsschalter. */
    PrivacyScreen: { enable: false }
  }
};

export default config;
