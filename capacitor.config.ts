import type { CapacitorConfig } from '@capacitor/cli';

// The iPhone app wraps the same web build (dist/). `npm run ios` builds it and opens Xcode;
// `npm run ios:phone` installs it on a paired phone (scripts/ios-phone.mjs).
const config: CapacitorConfig = {
  appId: 'com.kimsantiago.kusina',
  appName: 'Kusina',
  webDir: 'dist',
  ios: {
    // Pages handle the notch and home bar themselves with env(safe-area-inset-*).
    contentInset: 'never',
  },
};

export default config;
