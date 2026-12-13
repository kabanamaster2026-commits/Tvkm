// Configuração Capacitor para gerar o APK Android TV / Tablet da KM Play
// Instalar localmente com:
//   npm install -D @capacitor/cli @capacitor/core @capacitor/android
//   npm run build
//   npx cap add android && npx cap sync android

const config = {
  appId: 'com.kmplay.tv',
  appName: 'KM Play',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    cleartext: true,
    // Para o APK ligar diretamente ao servidor KM Play já alojado, descomenta a linha abaixo:
    // url: 'https://ais-pre-cjk67jmvixr7fztyvqfvb5-35761085720.europe-west3.run.app',
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#050203',
    webContentsDebuggingEnabled: false,
  },
};

export default config;
