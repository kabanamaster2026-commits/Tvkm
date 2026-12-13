# Preparação da KM Play para APK (Android TV & Tablet Horizontal)

Este projeto já inclui:
- Web App Manifest (`/public/manifest.webmanifest`) em modo horizontal (`landscape`) com ícones `192x192`, `512x512`, `maskable` e banner Android TV (`1280x720`).
- Service Worker (`/public/sw.js`) que mantém a interface rápida e ignora rotas `/api/*` para que os streams nunca falhem.
- Navegação nativa D-Pad (Setas, OK/Enter, Voltar/Escape/`popstate`) + suporte tátil em Tablet sem alternadores manuais.
- Configuração base Capacitor (`/capacitor.config.json`), workflow automático GitHub Actions (`/.github/workflows/build-android-apk.yml`) e manifesto Android TV (`/android-tv-apk/AndroidManifest.leanback.xml`).

---

## Opção 1 — Gerar APK automaticamente no GitHub Actions (Sem PC / ChromeOS)

1. Garante que a pasta `.github/workflows/build-android-apk.yml` está no teu repositório do GitHub.
2. Abre o separador **Actions** no GitHub -> seleciona **Gerar APK Android TV & Tablet** -> clica em **Run workflow**.
3. Quando terminar (verde), abre a execução, desce até **Artifacts** e descarrega **`km-play-android-tv-apk`**.
4. Extrai o `.zip` para obteres o `app-debug.apk` já assinado e pronto a instalar na Android TV e em tablets.

---

## Opção 2 — Gerar APK Android TV localmente via Capacitor / Android Studio

1. Descarrega/clona a pasta deste projeto para o teu computador (com **Node.js 20+**, **JDK 17+** e **Android Studio** instalados).
2. Confirma o endereço `url` em `/capacitor.config.json` (já aponta para o servidor KM Play publicado, ou altera para o IP local `http://192.168.1.X:3000` se correres `npm start` no teu PC).
3. No terminal, dentro da pasta do projeto:
   ```bash
   npm install
   npm install -D @capacitor/cli@^6.2.0 @capacitor/core@^6.2.0 @capacitor/android@^6.2.0
   npm run build
   npx cap add android
   ```
4. Copia o manifesto de Android TV e o banner para a pasta nativa gerada:
   - Copia `/android-tv-apk/AndroidManifest.leanback.xml` -> `android/app/src/main/AndroidManifest.xml`
   - Copia `/public/tv-banner-1280x720.png` -> `android/app/src/main/res/drawable/tv_banner.png`
   - Executa `npx cap sync android`
5. Gera o ficheiro `.apk`:
   - **Pelo Android Studio**: corre `npx cap open android` -> menu superior **Build** -> **Build App Bundle(s) / APK(s)** -> **Build APK(s)** (ou **Generate Signed App Bundle / APK** para `release`).
   - **Pelo Terminal**: `cd android && ./gradlew assembleDebug` (gera logo APK instalável sem keystore em `android/app/build/outputs/apk/debug/app-debug.apk`) ou `./gradlew assembleRelease`.
6. Envia o `.apk` gerado para a Android TV com a app **Send Files to TV** ou via cabo/rede com `adb install -r app-debug.apk`.

---

## Opção 2 — Método Mais Rápido sem Android Studio (Bubblewrap TWA)

Se apenas quiseres transformar o endereço web publicado em APK instalável diretamente por linha de comandos:
```bash
npm i -g @bubblewrap/cli
bubblewrap init --manifest="https://ais-pre-cjk67jmvixr7fztyvqfvb5-35761085720.europe-west3.run.app/manifest.webmanifest"
bubblewrap build
```
O comando gera automaticamente `app-release-signed.apk` na pasta atual, pronto a instalar na Android TV e em tablets Android.
