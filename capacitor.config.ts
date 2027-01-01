import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.target.study',
  appName: 'Target',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https'
  },
  plugins: {
    // Inject display-cutout and system-bar insets as CSS variables for responsive layouts.
    SystemBars: {
      insetsHandling: 'css'
    }
  }
};

export default config;
