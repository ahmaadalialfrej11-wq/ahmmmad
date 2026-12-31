/**
 * Capacitor native packaging configuration for iOS (App Store) and Android (Google Play).
 * Run `npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android`
 * after exporting to GitHub, then follow APP_STORE_GUIDE.md.
 */
const config = {
  appId: 'app.tarjuman.alarabi',
  appName: 'ترجمان للعربي',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#FFFFFF',
  },
  android: {
    backgroundColor: '#FFFFFF',
    allowMixedContent: false,
  },
  plugins: {
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#15803D',
    },
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#FFFFFF',
      showSpinner: false,
    },
  },
};

export default config;
