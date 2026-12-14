# KM Play — reconstrução nativa

Esta pasta é uma aplicação Android nativa nova, independente da antiga interface web/Capacitor e do protótipo Android anterior.

## Objetivo
- Tablet Android em orientação horizontal.
- Interface Compose criada de raiz, com navegação simples por categorias e cartões grandes.
- Apenas televisão em direto: sem VOD, filmes, séries, música ou guia de programação.
- Catálogo e resolução de streams através do serviço público TV de Portugal usado pelo addon.
- Reprodução com AndroidX Media3 / ExoPlayer.
- Ecrã de vídeo imersivo, preenchido até às extremidades; toque no vídeo regressa à grelha.
- Pesquisa, favoritos locais e atualização da lista de canais.

## Compilação
Requisitos: JDK 17, Android SDK 35 e Gradle 8.9.

```bash
cd android-native
gradle assembleDebug
```

APK: `app/build/outputs/apk/debug/app-debug.apk`

O workflow `.github/workflows/build-kmplay-rebuild.yml` compila e publica a APK como artefacto GitHub Actions na branch `km-play-rebuild`.

## Fonte de canais
Catálogo: `https://tvs-de-portugal.fly.dev/tv/catalog/tv-pt.json`

Resolução: `https://tvs-de-portugal.fly.dev/tv/stream/tv/{id}.json`

A lista, os logótipos e os streams dependem da disponibilidade da fonte externa. A aplicação não aloja nem retransmite os conteúdos.
