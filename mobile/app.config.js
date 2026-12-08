// Build-time configuration. Values come from environment variables (or the `env` block of the EAS build
// profile) so the same code base can be published under your own name, identifiers and Expo project.
const APP_NAME = process.env.APP_NAME || 'PG Manager';
const APP_ID = process.env.APP_IDENTIFIER || 'com.pgmanager.app';
const RAW_PROJECT_ID = process.env.EAS_PROJECT_ID || '';
const PROJECT_ID = /^[0-9a-f-]{36}$/i.test(RAW_PROJECT_ID) ? RAW_PROJECT_ID : '';
const OWNER = process.env.EXPO_OWNER || undefined;

module.exports = {
  expo: {
    name: APP_NAME,
    slug: 'pg-manager',
    owner: OWNER,
    scheme: 'pgmanager',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    runtimeVersion: { policy: 'appVersion' },
    updates: PROJECT_ID ? { url: `https://u.expo.dev/${PROJECT_ID}`, enabled: true } : { enabled: false },
    ios: {
      supportsTablet: true,
      bundleIdentifier: APP_ID,
      config: { usesNonExemptEncryption: false },
      infoPlist: {
        NSCameraUsageDescription: 'Take a photo of your ID proof for verification by your PG.',
        NSPhotoLibraryUsageDescription: 'Choose a photo of your ID proof for verification by your PG.',
      },
    },
    android: {
      package: APP_ID,
      adaptiveIcon: {
        backgroundColor: '#4f46e5',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
      blockedPermissions: ['android.permission.RECORD_AUDIO'],
    },
    web: {
      favicon: './assets/favicon.png',
    },
    plugins: [
      ['expo-notifications', { color: '#4f46e5' }],
      [
        'expo-image-picker',
        {
          photosPermission: 'Choose a photo of your ID proof for verification by your PG.',
          cameraPermission: 'Take a photo of your ID proof for verification by your PG.',
          microphonePermission: false,
        },
      ],
      'expo-document-picker',
    ],
    extra: {
      eas: { projectId: PROJECT_ID || undefined },
    },
  },
};
