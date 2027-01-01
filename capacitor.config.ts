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
    },
    // Route Android predictive edge-back commits through the app's own navigation stack.
    App: {
      enableEdgeGestureHandler: true
    }
  }
};

export default config;
