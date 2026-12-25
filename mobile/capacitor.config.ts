import type { CapacitorConfig } from '@capacitor/cli';

const liveGameUrl = (
  process.env.LIVE_GAME_URL || 'https://ahwa-cyber-kings.pages.dev'
).trim();

const config: CapacitorConfig = {
  appId: 'com.seif421.ahwacyberkings',
  appName: 'قهوة وسايبر',
  webDir: 'www',
  server: {
    url: liveGameUrl,
    cleartext: false,
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#0f172a',
    allowMixedContent: false,
  },
};

export default config;
