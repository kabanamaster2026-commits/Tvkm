package com.kmplay.tv

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem as PlayerMediaItem
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import com.kmplay.tv.data.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val Ink = Color(0xFF090B12)
private val Panel = Color(0xFF151A26)
private val Accent = Color(0xFF7C5CFF)
private val Muted = Color(0xFF9BA4B5)
private val White = Color(0xFFF7F8FC)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { KMPlayApp() }
    }
}

@Composable
private fun KMPlayApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val addonClient = remember { StremioAddonClient() }
    val tvClient = remember { TvPortuguesaClient() }
    val yumaClient = remember { YumaMusicClient() }
    val prefs = remember { context.getSharedPreferences("kmplay_native", android.content.Context.MODE_PRIVATE) }
    val player = remember { ExoPlayer.Builder(context).build() }
    var tab by remember { mutableStateOf("INÍCIO") }
    var addons by remember { mutableStateOf(listOf(AddonConfig("Plavio", prefs.getString("addon_url", SourceEndpoints.PLAVIO) ?: SourceEndpoints.PLAVIO))) }
    var selectedAddon by remember { mutableStateOf<AddonConfig?>(null) }
    var catalogs by remember { mutableStateOf(emptyList<MediaItem>()) }
    var playlist by remember { mutableStateOf(emptyList<PlaylistItem>()) }
    var selectedMedia by remember { mutableStateOf<MediaItem?>(null) }
    var streams by remember { mutableStateOf(emptyList<StreamItem>()) }
    var playerUrl by remember { mutableStateOf<String?>(null) }
    var playerHeaders by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var addonUrl by remember { mutableStateOf(prefs.getString("addon_url", SourceEndpoints.PLAVIO) ?: SourceEndpoints.PLAVIO) }
    var m3uUrl by remember { mutableStateOf(prefs.getString("m3u_url", "") ?: "") }
    var musicUrl by remember { mutableStateOf(prefs.getString("music_url", "") ?: "") }
    var musicSearch by remember { mutableStateOf("") }
    var yumaTracks by remember { mutableStateOf(emptyList<YumaTrack>()) }

    DisposableEffect(Unit) { onDispose { player.release() } }

    fun loadCatalogs(section: String) {
        val addon = addons.firstOrNull { it.enabled } ?: run { error = "Adiciona um addon compatível."; return }
        selectedAddon = addon
        loading = true
        error = null
        scope.launch {
            try {
                val loaded = withContext(Dispatchers.IO) {
                    // Cinemeta fornece os catálogos e IDs IMDb; Plavio continua a ser
                    // a fonte prioritária de streams para cada filme/episódio.
                    val metadataAddon = AddonConfig("Cinemeta", SourceEndpoints.CINEMETA)
                    val manifest = addonClient.manifest(metadataAddon.manifestUrl)
                    val wanted = when (section) { "SÉRIES" -> "series"; else -> "movie" }
                    val refs = manifest.catalogs.filter { it.type == wanted }
                    refs.flatMap { addonClient.catalog(metadataAddon, it.type, it.id) }.distinctBy { it.id }
                }
                catalogs = loaded
                if (loaded.isEmpty()) error = "O addon respondeu, mas não publicou catálogos para esta secção."
            } catch (e: Exception) { error = e.message ?: "Não foi possível carregar o addon." }
            finally { loading = false }
        }
    }

    fun loadTvChannels() {
        loading = true
        error = null
        scope.launch {
            try {
                val loaded = withContext(Dispatchers.IO) { tvClient.channels() }
                playlist = loaded
                if (loaded.isEmpty()) error = "O addon TV Portuguesa não devolveu canais disponíveis."
            } catch (e: Exception) {
                error = e.message ?: "Não foi possível carregar a TV Portuguesa."
            } finally {
                loading = false
            }
        }
    }

    fun searchYuma() {
        if (musicSearch.isBlank()) {
            error = "Escreve o nome de uma música ou artista."
            return
        }
        loading = true
        error = null
        scope.launch {
            try {
                yumaTracks = withContext(Dispatchers.IO) { yumaClient.search(musicSearch.trim()) }
                if (yumaTracks.isEmpty()) error = "O Yuma não encontrou resultados."
            } catch (e: Exception) {
                error = e.message ?: "Não foi possível pesquisar no Yuma."
            } finally {
                loading = false
            }
        }
    }

    fun playYuma(track: YumaTrack) {
        loading = true
        error = null
        scope.launch {
            try {
                val url = withContext(Dispatchers.IO) { yumaClient.resolveAudio(track.videoId) }
                playerHeaders = emptyMap()
                playerUrl = url
            } catch (e: Exception) {
                error = e.message ?: "Não foi possível iniciar esta faixa no Yuma."
            } finally {
                loading = false
            }
        }
    }

    fun loadM3u(url: String, requestedKind: String) {
        loading = true; error = null
        scope.launch {
            try {
                val text = withContext(Dispatchers.IO) {
                    java.net.URL(url).openConnection().apply { connectTimeout = 10000; readTimeout = 15000 }.getInputStream().bufferedReader().use { it.readText() }
                }
                playlist = M3uParser.parse(text).filter { if (requestedKind == "TV") it.kind == "tv" else it.kind == "radio" }
                if (playlist.isEmpty()) error = "A lista não contém entradas compatíveis."
            } catch (e: Exception) { error = e.message ?: "Falha ao carregar lista." }
            finally { loading = false }
        }
    }

    fun loadStreams(item: MediaItem) {
        selectedMedia = item; loading = true; error = null
        scope.launch {
            try {
                streams = withContext(Dispatchers.IO) {
                    addons.filter { it.enabled }.flatMap { addon ->
                        runCatching { addonClient.streams(addon, item) }.getOrDefault(emptyList())
                    }
                }
                if (streams.isEmpty()) error = "Não foram encontrados streams. Confirma os addons e o identificador do conteúdo."
            } finally { loading = false }
        }
    }

    MaterialTheme(colorScheme = darkColorScheme(
        primary = Accent, background = Ink, surface = Panel, onBackground = White, onSurface = White
    )) {
        Box(Modifier.fillMaxSize().background(Ink)) {
            Row(Modifier.fillMaxSize()) {
                Column(Modifier.width(176.dp).fillMaxHeight().background(Color(0xFF0D111B)).padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("KM", color = Accent, fontSize = 34.sp, fontWeight = FontWeight.Black)
                    Text("PLAY", color = White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(18.dp))
                    listOf("INÍCIO", "FILMES", "SÉRIES", "TV", "MÚSICA", "ADDONS").forEach { item ->
                        var focused by remember { mutableStateOf(false) }
                        Box(
                            Modifier.fillMaxWidth().background(if (tab == item) Accent.copy(alpha = .22f) else Color.Transparent, RoundedCornerShape(12.dp))
                                .border(if (focused) 2.dp else 0.dp, if (focused) Accent else Color.Transparent, RoundedCornerShape(12.dp))
                                .onFocusChanged { focused = it.isFocused }
                                .clickable {
                                    tab = item
                                    when (item) { "FILMES", "SÉRIES" -> loadCatalogs(item); "TV" -> loadTvChannels(); "MÚSICA" -> Unit }
                                }.focusable().padding(horizontal = 12.dp, vertical = 14.dp)
                        ) { Text(item, color = if (tab == item) White else Muted, fontWeight = FontWeight.SemiBold) }
                    }
                }
                Column(Modifier.weight(1f).fillMaxHeight().padding(horizontal = 28.dp, vertical = 24.dp)) {
                    Text("A TUA CENTRAL DE ENTRETENIMENTO", color = Muted, fontSize = 12.sp, letterSpacing = 2.sp)
                    Spacer(Modifier.height(8.dp))
                    Text(when(tab) { "INÍCIO" -> "Tudo começa aqui."; "FILMES" -> "Filmes para descobrir."; "SÉRIES" -> "Continua a tua série."; "TV" -> "Televisão em direto."; "MÚSICA" -> "Ouve sem sair da KM Play."; else -> "As tuas fontes de conteúdo." }, color = White, fontSize = 30.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(20.dp))
                    when(tab) {
                        "INÍCIO" -> {
                            Box(Modifier.fillMaxWidth().weight(.7f).background(Panel, RoundedCornerShape(24.dp)).padding(28.dp)) {
                                Column(Modifier.align(Alignment.CenterStart), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Text("KM PLAY", color = Accent, fontWeight = FontWeight.Bold, letterSpacing = 3.sp)
                                    Text("Filmes · TV · Música", color = White, fontSize = 32.sp, fontWeight = FontWeight.Bold)
                                    Text("Uma experiência nativa, criada para o comando e para o ecrã grande.", color = Muted, fontSize = 16.sp)
                                    Button(onClick = { tab = "FILMES"; loadCatalogs("FILMES") }) { Text("Explorar filmes") }
                                }
                            }
                            Spacer(Modifier.height(16.dp))
                            Text("Liga os teus addons e listas nas definições.", color = Muted)
                        }
                        "FILMES", "SÉRIES", "TV", "MÚSICA" -> {
                            if (tab == "TV" || tab == "MÚSICA") {
                                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                    if (tab == "TV") {
                                        Button(onClick = { loadTvChannels() }) { Text("Carregar TV Portuguesa") }
                                    } else {
                                        BasicTextField(
                                            value = musicSearch,
                                            onValueChange = { musicSearch = it },
                                            singleLine = true,
                                            textStyle = androidx.compose.ui.text.TextStyle(color = White, fontSize = 16.sp),
                                            modifier = Modifier.weight(1f).background(Panel, RoundedCornerShape(10.dp)).padding(14.dp)
                                        )
                                        Button(onClick = { searchYuma() }) { Text("Pesquisar no Yuma") }
                                    }
                                    Button(onClick = { tab = "ADDONS" }) { Text("Configurar fontes") }
                                }
                                Spacer(Modifier.height(14.dp))
                            }
                            if (loading) Text("A carregar…", color = Muted)
                            error?.let { Text(it, color = Color(0xFFFF8B8B)) }
                            if (tab == "MÚSICA" && yumaTracks.isNotEmpty()) {
                                LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                    items(yumaTracks, key = { it.videoId }) { track ->
                                        Box(
                                            Modifier.width(190.dp).height(150.dp)
                                                .background(Panel, RoundedCornerShape(16.dp))
                                                .clickable { playYuma(track) }
                                                .focusable().padding(14.dp),
                                            contentAlignment = Alignment.BottomStart
                                        ) {
                                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                                Text(track.title, color = White, fontWeight = FontWeight.Bold, maxLines = 2)
                                                Text(track.artist, color = Muted, fontSize = 12.sp, maxLines = 1)
                                                Text(track.duration, color = Muted, fontSize = 11.sp)
                                                Text("REPRODUZIR  ›", color = Accent, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                            }
                                        }
                                    }
                                }
                            }
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                items(if (tab == "TV") playlist else if (tab == "MÚSICA") emptyList<PlaylistItem>() else catalogs, key = { if (it is PlaylistItem) it.url else (it as MediaItem).id }) { item ->
                                    val title = if (item is PlaylistItem) item.name else (item as MediaItem).name
                                    val subtitle = if (item is PlaylistItem) item.group else (item as MediaItem).year
                                    Box(Modifier.width(170.dp).height(190.dp).background(Panel, RoundedCornerShape(16.dp)).onFocusChanged { }.clickable {
                                        if (item is PlaylistItem) { playerHeaders = item.headers; playerUrl = item.url } else loadStreams(item as MediaItem)
                                    }.focusable().padding(14.dp), contentAlignment = Alignment.BottomStart) {
                                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Text(title, color = White, fontWeight = FontWeight.Bold, maxLines = 2)
                                            Text(subtitle, color = Muted, fontSize = 12.sp, maxLines = 1)
                                            Text("ABRIR  ›", color = Accent, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                        }
                                    }
                                }
                            }
                        }
                        else -> {
                            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                                Text("Addon de filmes e séries (protocolo Stremio)", color = White, fontWeight = FontWeight.Bold)
                                BasicTextField(value = addonUrl, onValueChange = { addonUrl = it }, singleLine = true, textStyle = androidx.compose.ui.text.TextStyle(color = White, fontSize = 16.sp), modifier = Modifier.fillMaxWidth().background(Panel, RoundedCornerShape(10.dp)).padding(14.dp))
                                Button(onClick = {
                                    scope.launch {
                                        loading = true
                                        try {
                                            val manifest = withContext(Dispatchers.IO) { addonClient.manifest(addonUrl) }
                                            addons = (addons.filterNot { it.name == manifest.name } + AddonConfig(manifest.name, addonUrl))
                                            prefs.edit().putString("addon_url", addonUrl).apply()
                                            error = "Ligado: ${manifest.name} · ${manifest.resources.joinToString()}"
                                        } catch (e: Exception) { error = e.message ?: "Addon inválido" }
                                        finally { loading = false }
                                    }
                                }) { Text("Validar e adicionar addon") }
                                Spacer(Modifier.height(8.dp))
                                Text("TV: addon TV Portuguesa integrado automaticamente", color = White, fontWeight = FontWeight.Bold)
                                BasicTextField(value = m3uUrl, onValueChange = { m3uUrl = it }, singleLine = true, textStyle = androidx.compose.ui.text.TextStyle(color = White, fontSize = 16.sp), modifier = Modifier.fillMaxWidth().background(Panel, RoundedCornerShape(10.dp)).padding(14.dp))
                                Spacer(Modifier.height(8.dp))
                                Text("Lista M3U de música / rádio (opcional)", color = White, fontWeight = FontWeight.Bold)
                                BasicTextField(value = musicUrl, onValueChange = { musicUrl = it }, singleLine = true, textStyle = androidx.compose.ui.text.TextStyle(color = White, fontSize = 16.sp), modifier = Modifier.fillMaxWidth().background(Panel, RoundedCornerShape(10.dp)).padding(14.dp))
                                Text("Filmes e séries: Plavio · Televisão: TV Portuguesa · Música: Yuma. As fontes são contactadas diretamente pela app, sem servidor KM Play.", color = Muted, fontSize = 13.sp)
                                Button(onClick = { prefs.edit().putString("addon_url", addonUrl).putString("m3u_url", m3uUrl).putString("music_url", musicUrl).apply(); error = "Fontes guardadas neste dispositivo." }) { Text("Guardar fontes") }
                                Spacer(Modifier.height(10.dp))
                                addons.forEach { Text("• ${it.name} — ${it.manifestUrl}", color = Muted, fontSize = 12.sp) }
                            }
                        }
                    }
                }
            }
            if (playerUrl != null) {
                Box(Modifier.fillMaxSize().background(Color.Black)) {
                    AndroidView(factory = { ctx ->
                        PlayerView(ctx).apply { this.player = player; useController = true }
                    }, modifier = Modifier.fillMaxSize())
                    LaunchedEffect(playerUrl, playerHeaders) {
                        val dataSourceFactory = DefaultHttpDataSource.Factory()
                            .setDefaultRequestProperties(playerHeaders)
                        val mediaSourceFactory = DefaultMediaSourceFactory(context)
                            .setDataSourceFactory(dataSourceFactory)
                        player.setMediaSource(
                            mediaSourceFactory.createMediaSource(PlayerMediaItem.fromUri(playerUrl!!))
                        )
                        player.prepare()
                        player.playWhenReady = true
                    }
                    Button(onClick = { player.pause(); playerUrl = null; playerHeaders = emptyMap() }, modifier = Modifier.align(Alignment.TopEnd).padding(24.dp)) { Text("Fechar") }
                }
            }
            if (selectedMedia != null) {
                AlertDialog(
                    onDismissRequest = { selectedMedia = null; streams = emptyList() },
                    title = { Text(selectedMedia!!.name) },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (loading) Text("A procurar fontes…")
                            streams.forEach { stream ->
                                Button(onClick = { playerUrl = stream.url; selectedMedia = null }) { Text(stream.title.ifBlank { stream.name }) }
                            }
                            error?.let { Text(it, color = Color.Red) }
                        }
                    },
                    confirmButton = { Button(onClick = { selectedMedia = null; streams = emptyList() }) { Text("Fechar") } }
                )
            }
        }
    }
}
