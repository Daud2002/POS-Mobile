import type { ExpoConfig } from 'expo/config';

/** Shared by the infoPlist and the expo-camera plugin, which writes the same key. */
const CAMERA_PURPOSE =
  "TapNtrade uses the camera to scan product barcodes and your shop's setup QR code.";

const LOCAL_NETWORK_PURPOSE =
  "TapNtrade connects to your shop's store server on the local Wi-Fi.";

/**
 * Expo app configuration.
 *
 * Native Bluetooth modules (react-native-ble-plx, react-native-bluetooth-classic)
 * cannot run in Expo Go — this app requires a Dev Client build:
 *   npx expo prebuild --clean && npx expo run:android
 */
const config: ExpoConfig = {
  name: 'TapNtrade',
  slug: 'tapntrade',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  scheme: 'tapntrade',
  // Splash is configured through the expo-splash-screen plugin below; SDK 54+
  // no longer accepts a top-level `splash` key.
  userInterfaceStyle: 'automatic',

  ios: {
    supportsTablet: true,
    bundleIdentifier: 'store.tapntrade.pos',
    infoPlist: {
      // Required for BLE thermal printers. Bluetooth Classic (SPP) printers are
      // Android-only — iOS requires MFi certification, which generic ESC/POS
      // printers do not have. See PrinterSetupScreen for the platform gating.
      NSBluetoothAlwaysUsageDescription:
        'TapNtrade connects to your Bluetooth receipt printer to print sales receipts.',
      NSCameraUsageDescription: CAMERA_PURPOSE,
      /**
       * Staff phones talk to the shop's store server on the cashier PC over
       * the shop Wi-Fi; iOS asks the user first, with this text.
       *
       * ios/ is hand-patched (SceneDelegate for the iOS 27 lifecycle) and is
       * never regenerated, so any change here must be copied into
       * ios/TapnTrade/Info.plist by hand. Do NOT run `expo prebuild --clean`
       * for iOS.
       */
      NSLocalNetworkUsageDescription: LOCAL_NETWORK_PURPOSE,
    },
  },

  android: {
    package: 'store.tapntrade.pos',
    adaptiveIcon: {
      // The mark is dark navy, so it needs a light ground to read at all.
      backgroundColor: '#FFFFFF',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    permissions: [
      // Android 12+ (API 31+)
      'android.permission.BLUETOOTH_SCAN',
      'android.permission.BLUETOOTH_CONNECT',
      // Android 11 and below
      'android.permission.BLUETOOTH',
      'android.permission.BLUETOOTH_ADMIN',
      // Location is added by plugins/withReleasePermissions, for Android 11
      // and below only.
      'android.permission.CAMERA',
    ],
    /**
     * Added by libraries and templates, used by nothing in this app. Each one
     * is a question on Google Play's review forms, and a reason for a shop
     * owner to distrust the install screen.
     */
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
  },

  web: {
    favicon: './assets/favicon.png',
    bundler: 'metro',
    // Single-page output: the app is a native-first SPA, not a static site.
    output: 'single',
  },

  plugins: [
    'expo-dev-client',
    'expo-secure-store',
    'expo-font',
    'expo-sharing',
    // The kitchen bell. A native module: the dev client and store builds have
    // to be rebuilt after adding it.
    [
      'expo-audio',
      {
        // It only plays the bell, and only while the kitchen screen is open:
        // no microphone, and no background service.
        recordAudioAndroid: false,
        microphonePermission: false,
        enableBackgroundPlayback: false,
      },
    ],
    [
      'expo-splash-screen',
      {
        /**
         * Intentionally a blank image: the native splash paints the brand
         * background only, and AnimatedSplash then flies the logo up from the
         * bottom. Pointing this at the real artwork would draw the logo
         * centred first, so the animation would start with a visible jump.
         */
        image: './assets/splash-blank.png',
        backgroundColor: '#FFFFFF',
        imageWidth: 16,
      },
    ],
    // Listed BEFORE the Bluetooth plugin so that it runs after it (Expo applies
    // manifest changes last-to-first) and can cap the location it adds.
    './plugins/withReleasePermissions',
    [
      'react-native-ble-plx',
      {
        isBackgroundEnabled: false,
        // We only scan for printers, never to infer location.
        neverForLocation: true,
        modes: ['peripheral'],
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: CAMERA_PURPOSE,
      },
    ],
    // Trust the shop certificate users install for their store server
    // (Android ignores user CAs otherwise). See the plugin for details.
    './plugins/withUserCaTrust',
  ],

  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api',
    eas: {
      projectId: 'b8a40d60-b167-4d95-8977-6c0741c7577a',
    },
  },
};

export default config;
