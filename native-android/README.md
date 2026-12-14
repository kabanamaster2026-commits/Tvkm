# KM Play — Android nativo

Projeto Android nativo independente da aplicação web existente. A aplicação antiga permanece no repositório, mas não é usada como runtime, backend ou dependência.

## Requisitos
- Android Studio recente
- JDK 17
- Android SDK 36
- Gradle 8.13 ou compatível

## Compilar
A partir desta pasta:
```bash
gradle assembleDebug
```
APK: `app/build/outputs/apk/debug/app-debug.apk`

## Estado da primeira base
- Kotlin + Jetpack Compose para TV.
- Interface com navegação por comando (D-pad) e toque.
- Motor de reprodução AndroidX Media3/ExoPlayer para HLS, DASH e ficheiros comuns.
- Cliente de addons compatíveis com o protocolo Stremio: manifesto, catálogos e streams.
- Leitor M3U para listas TV/radio/áudio.
- Configuração direta de fontes sem servidor KM Play.

## Limites importantes
- A compatibilidade depende do manifesto, recursos e formatos realmente publicados por cada addon.
- A URL base do Plavio é pré-preenchida para facilitar a configuração, mas tem de ser validada na própria aplicação; não se presume que o endpoint ou os streams estejam disponíveis.
- Música via M3U/URL de áudio funciona como fonte direta. Addons de música proprietários exigem o respetivo protocolo/API e autorização; não existe um protocolo universal de música equivalente ao Stremio.
- Streams protegidos por DRM, tokens temporários, cookies, headers específicos ou proxies externos podem exigir integração adicional.
- Usa apenas fontes e conteúdos a que tens direito de acesso.

## Arquitetura
`data/StremioAddonClient.kt` trata do protocolo de addons; `data/M3uParser.kt` interpreta listas; a interface e o ciclo de reprodução estão em `MainActivity.kt`.
