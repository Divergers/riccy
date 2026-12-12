import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.divergers.riccy',
  appName: 'Riccy',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    // Le distanze da barra di stato e di navigazione arrivano al CSS come --safe-area-inset-*.
    SystemBars: { insetsHandling: 'css' },
  },
}

export default config
