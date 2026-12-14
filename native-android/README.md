# KM Play — TV em direto para Android

Aplicação Android nativa, pensada para tablets em orientação horizontal. A aplicação abre diretamente na grelha de canais do addon TV Portuguesa.

## Funcionalidades
- Catálogo de canais carregado a partir do addon TV Portuguesa.
- Categorias simples e pesquisa por nome.
- Cartões de canais com logótipo e acesso direto à reprodução.
- Lista de favoritos guardada localmente no dispositivo.
- Reprodução com AndroidX Media3 / ExoPlayer.
- Ecrã de reprodução integral, preenchido até às extremidades; um toque no vídeo regressa à grelha.
- Orientação horizontal e interface imersiva, sem barras do sistema.
- Sem guia de programação, filmes, séries ou música.

## Compilar
Requisitos: JDK 17, Android SDK 36 e Gradle 8.13.

A partir desta pasta:
```bash
gradle assembleDebug
```

APK gerada em:
`app/build/outputs/apk/debug/app-debug.apk`

## Fonte de canais
O catálogo e os endereços de reprodução são obtidos em tempo de execução através do addon TV Portuguesa. A disponibilidade dos canais e dos respetivos streams depende da fonte externa e da rede. A compilação não garante que cada stream esteja ativo ou autorizado em todas as regiões.

## Identificação
- Nome: KM Play
- Application ID: `com.kmplay.tv`
- Orientação: horizontal
- Motor: AndroidX Media3 / ExoPlayer

Usa apenas fontes e conteúdos a que tens direito de acesso.
