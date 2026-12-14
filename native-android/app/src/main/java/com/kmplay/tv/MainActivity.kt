package com.kmplay.tv

import android.os.Bundle
import android.view.View
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem as PlayerMediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil.compose.AsyncImage
import com.kmplay.tv.data.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val Bg = Color(0xFF080B12)
private val Panel = Color(0xFF131B29)
private val Raised = Color(0xFF202C40)
private val Red = Color(0xFFE50935)
private val White = Color(0xFFF7F8FC)
private val Muted = Color(0xFF9BA8BA)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestedOrientation = android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
        setContent { KmPlayTvApp() }
    }
}

@Composable
private fun KmPlayTvApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val client = remember { TvPortuguesaClient() }
    val library = remember { TvChannelLibrary(context.getSharedPreferences("kmplay_tv", 0)) }
    val player = remember { ExoPlayer.Builder(context).build() }
    var channels by remember { mutableStateOf(emptyList<TvChannel>()) }
    var favorites by remember { mutableStateOf(library.favorites()) }
    var recents by remember { mutableStateOf(library.recents()) }
    var section by remember { mutableStateOf("INÍCIO") }
    var category by remember { mutableStateOf("Todos") }
    var query by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf<TvChannel?>(null) }
    var playing by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var resolving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun refresh() {
        loading = true
        scope.launch {
            try {
                channels = withContext(Dispatchers.IO) { client.channels() }
                if (channels.isEmpty()) error = "O addon TV Portuguesa não devolveu canais."
            } catch (e: Exception) { error = e.message ?: "Falha ao carregar os canais." }
            finally { loading = false }
        }
    }
    fun play(channel: TvChannel) {
        selected = channel
        resolving = true
        scope.launch {
            try {
                val stream = withContext(Dispatchers.IO) { client.resolve(channel) }
                val http = DefaultHttpDataSource.Factory().setUserAgent("KM Play TV/1.0 Android")
                    .setAllowCrossProtocolRedirects(true).setDefaultRequestProperties(stream.headers)
                player.setMediaSource(DefaultMediaSourceFactory(http).createMediaSource(PlayerMediaItem.fromUri(stream.url)))
                player.prepare()
                player.playWhenReady = true
                library.recordRecent(channel.id)
                recents = library.recents()
                playing = true
            } catch (e: Exception) { error = e.message ?: "Não foi possível iniciar este canal." }
            finally { resolving = false }
        }
    }
    DisposableEffect(Unit) { onDispose { player.release() } }
    LaunchedEffect(Unit) { refresh() }
    BackHandler(playing) { player.pause(); playing = false }

    MaterialTheme {
        Surface(Modifier.fillMaxSize(), color = Bg) {
            if (playing && selected != null) {
                PlayerScreen(selected!!, player, { player.pause(); playing = false }, {
                    val i = channels.indexOfFirst { it.id == selected?.id }
                    if (i > 0) play(channels[i - 1])
                }, {
                    val i = channels.indexOfFirst { it.id == selected?.id }
                    if (i in 0 until channels.lastIndex) play(channels[i + 1])
                })
            } else Column(Modifier.fillMaxSize()) {
                TopBar(section) { section = it; category = "Todos"; query = "" }
                if (section == "INÍCIO") HomeScreen(channels, favorites, recents, ::play) { section = "CANAIS" }
                else Browser(channels, favorites, section, category, query, loading,
                    { category = it }, { query = it }, ::play, {
                        favorites = library.toggleFavorite(it.id)
                    })
                if (resolving) Row(Modifier.fillMaxWidth().background(Panel).padding(10.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(18.dp), color = Red, strokeWidth = 2.dp)
                    Spacer(Modifier.width(10.dp)); Text("A preparar ${selected?.name ?: "canal"}…", color = White)
                }
                error?.let { Text(it, color = Color(0xFFFF8797), modifier = Modifier.padding(horizontal = 24.dp, vertical = 6.dp)) }
            }
        }
    }
}

@Composable
private fun TopBar(section: String, onSection: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().background(Bg).padding(horizontal = 30.dp, vertical = 15.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(42.dp).clip(RoundedCornerShape(13.dp)).background(Brush.linearGradient(listOf(Red, Color(0xFF790B27)))), contentAlignment = Alignment.Center) {
            Text("K", color = White, fontSize = 25.sp, fontWeight = FontWeight.Black)
        }
        Spacer(Modifier.width(12.dp))
        Column {
            Text("KM PLAY", color = White, fontSize = 19.sp, fontWeight = FontWeight.Black, letterSpacing = 1.sp)
            Text("TELEVISÃO", color = Muted, fontSize = 9.sp, letterSpacing = 2.sp)
        }
        Spacer(Modifier.width(42.dp))
        listOf("INÍCIO", "CANAIS", "FAVORITOS", "GUIA").forEach { item ->
            val active = item == section
            Box(Modifier.padding(end = 8.dp).clip(RoundedCornerShape(22.dp))
                .background(if (active) Red.copy(alpha = .18f) else Color.Transparent)
                .border(if (active) 1.dp else 0.dp, if (active) Red.copy(alpha = .7f) else Color.Transparent, RoundedCornerShape(22.dp))
                .clickable { onSection(item) }.focusable().padding(horizontal = 17.dp, vertical = 10.dp)) {
                Text(item, color = if (active) White else Muted, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            }
        }
        Spacer(Modifier.weight(1f))
        Text("PORTUGAL  •  TV EM DIRETO", color = Muted, fontSize = 10.sp, letterSpacing = 1.sp)
    }
}

@Composable
private fun HomeScreen(channels: List<TvChannel>, favorites: Set<String>, recents: List<String>, onPlay: (TvChannel) -> Unit, onAll: () -> Unit) {
    val featured = channels.firstOrNull { it.name.contains("RTP 1", true) } ?: channels.firstOrNull()
    val recentChannels = recents.mapNotNull { id -> channels.find { it.id == id } }
    val favoriteChannels = channels.filter { it.id in favorites }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 30.dp)) {
        if (featured != null) {
            Box(Modifier.fillMaxWidth().height(220.dp).clip(RoundedCornerShape(22.dp))
                .background(Brush.horizontalGradient(listOf(Color(0xFF292D3B), Color(0xFF111827), Color(0xFF390F1E))))) {
                Column(Modifier.align(Alignment.CenterStart).padding(start = 32.dp).widthIn(max = 440.dp)) {
                    Text("TELEVISÃO PORTUGUESA", color = Color(0xFFFF8B9F), fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                    Spacer(Modifier.height(9.dp))
                    Text("O melhor da TV,\nnum só lugar.", color = White, fontSize = 33.sp, lineHeight = 38.sp, fontWeight = FontWeight.ExtraBold)
                    Spacer(Modifier.height(15.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.clip(RoundedCornerShape(22.dp)).background(Red).clickable { onPlay(featured) }.focusable().padding(horizontal = 20.dp, vertical = 11.dp)) {
                            Text("▶  VER TV AGORA", color = White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                        Spacer(Modifier.width(14.dp)); Text("${channels.size} canais disponíveis", color = Muted, fontSize = 11.sp)
                    }
                }
                AsyncImage(model = featured.logo, contentDescription = featured.name, modifier = Modifier.align(Alignment.CenterEnd).padding(end = 55.dp).size(130.dp))
            }
        } else if (channels.isEmpty()) Box(Modifier.fillMaxWidth().height(220.dp), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = Red)
        }
        Spacer(Modifier.height(22.dp))
        if (recentChannels.isNotEmpty()) Rail("CONTINUAR A VER", recentChannels, onPlay)
        if (favoriteChannels.isNotEmpty()) Rail("OS MEUS FAVORITOS", favoriteChannels, onPlay)
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("TODOS OS CANAIS", color = White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.weight(1f))
            Text("VER TODOS  →", Modifier.clickable(onClick = onAll).focusable().padding(8.dp), color = Color(0xFFFF8196), fontSize = 11.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(12.dp))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) { items(channels.take(10), key = { it.id }) { ChannelCard(it) { onPlay(it) } } }
        Spacer(Modifier.height(20.dp))
    }
}

@Composable
private fun Rail(title: String, channels: List<TvChannel>, onPlay: (TvChannel) -> Unit) {
    Column {
        Text(title, color = White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(10.dp))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) { items(channels, key = { it.id }) { ChannelCard(it) { onPlay(it) } } }
        Spacer(Modifier.height(20.dp))
    }
}

@Composable
private fun Browser(
    channels: List<TvChannel>, favorites: Set<String>, section: String, category: String, query: String, loading: Boolean,
    onCategory: (String) -> Unit, onQuery: (String) -> Unit, onPlay: (TvChannel) -> Unit, onFavorite: (TvChannel) -> Unit
) {
    val categories = listOf("Todos", "Generalistas", "Notícias", "Desporto", "Infantil", "Música", "Entretenimento", "Internacionais")
    val base = if (section == "FAVORITOS") channels.filter { it.id in favorites } else channels
    val filtered = base.filter { c ->
        val n = c.name.lowercase()
        val categoryMatch = when (category) {
            "Todos" -> true
            "Generalistas" -> listOf("rtp", "sic", "tvi").any(n::contains)
            "Notícias" -> listOf("cnn", "notícias", "now").any(n::contains)
            "Desporto" -> listOf("sport", "eleven", "benfica", "sporting", "porto").any(n::contains)
            "Infantil" -> listOf("panda", "cartoon", "nick", "disney").any(n::contains)
            "Música" -> listOf("mtv", "music", "mcm").any(n::contains)
            "Entretenimento" -> listOf("fox", "axn", "star", "amc", "hollywood").any(n::contains)
            "Internacionais" -> !listOf("rtp", "sic", "tvi", "cnn portugal").any(n::contains)
            else -> true
        }
        categoryMatch && (query.isBlank() || c.name.contains(query, true))
    }
    Column(Modifier.fillMaxSize().padding(horizontal = 30.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column {
                Text(if (section == "FAVORITOS") "OS MEUS CANAIS" else if (section == "GUIA") "GUIA DE PROGRAMAÇÃO" else "CANAIS DE TELEVISÃO", color = White, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold)
                Text(if (section == "GUIA") "A programação aparece quando a fonte disponibilizar dados EPG." else "${filtered.size} canais", color = Muted, fontSize = 11.sp)
            }
            Spacer(Modifier.weight(1f))
            Row(Modifier.width(235.dp).clip(RoundedCornerShape(12.dp)).background(Panel).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("⌕", color = Muted, fontSize = 19.sp); Spacer(Modifier.width(8.dp))
                BasicTextField(query, onQuery, singleLine = true, textStyle = androidx.compose.ui.text.TextStyle(color = White, fontSize = 12.sp),
                    decorationBox = { inner -> Box { if (query.isBlank()) Text("Pesquisar canal…", color = Muted, fontSize = 12.sp); inner() } })
            }
        }
        Spacer(Modifier.height(14.dp))
        if (section != "GUIA") LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(categories) { item ->
                val active = item == category
                Box(Modifier.clip(RoundedCornerShape(20.dp)).background(if (active) Red else Panel).clickable { onCategory(item) }.focusable().padding(horizontal = 15.dp, vertical = 9.dp)) {
                    Text(item, color = if (active) White else Muted, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        when {
            loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Red) }
            section == "GUIA" -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("GUIA TV", color = White, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                    Text("O catálogo atual não fornece horários EPG.", color = Muted, fontSize = 12.sp)
                }
            }
            filtered.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(if (section == "FAVORITOS") "Ainda não adicionaste canais aos favoritos." else "Não foram encontrados canais.", color = Muted)
            }
            else -> LazyVerticalGrid(columns = GridCells.Adaptive(minSize = 155.dp), modifier = Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                items(filtered, key = { it.id }) { channel ->
                    Box {
                        ChannelCard(channel) { onPlay(channel) }
                        Text(if (channel.id in favorites) "♥" else "♡",
                            Modifier.align(Alignment.TopEnd).padding(7.dp).clip(CircleShape).background(Raised).clickable { onFavorite(channel) }.focusable().padding(horizontal = 9.dp, vertical = 4.dp),
                            color = if (channel.id in favorites) Red else Muted, fontSize = 15.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun ChannelCard(channel: TvChannel, onClick: () -> Unit) {
    var focused by remember { mutableStateOf(false) }
    Column(Modifier.width(155.dp).height(98.dp).clip(RoundedCornerShape(15.dp))
        .background(if (focused) Raised else Panel)
        .border(if (focused) 2.dp else 1.dp, if (focused) Red else Color.White.copy(alpha = .07f), RoundedCornerShape(15.dp))
        .onFocusChanged { focused = it.isFocused }.clickable(onClick = onClick).focusable().padding(11.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        AsyncImage(model = channel.logo, contentDescription = channel.name, modifier = Modifier.fillMaxWidth().height(43.dp))
        Spacer(Modifier.height(6.dp))
        Text(channel.name, color = White, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun PlayerScreen(channel: TvChannel, player: ExoPlayer, onBack: () -> Unit, onPrevious: () -> Unit, onNext: () -> Unit) {
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        AndroidView(factory = { ctx -> PlayerView(ctx).apply {
            this.player = player
            useController = true
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            setShowBuffering(PlayerView.SHOW_BUFFERING_ALWAYS)
        } }, update = { it.player = player }, modifier = Modifier.fillMaxSize())
        Row(Modifier.align(Alignment.TopStart).padding(16.dp).clip(RoundedCornerShape(22.dp))
            .background(Color.Black.copy(alpha = .6f)).clickable(onClick = onBack).focusable().padding(horizontal = 15.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically) {
            Text("‹  VOLTAR", color = White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.width(12.dp)); Text(channel.name, color = White, fontSize = 11.sp)
        }
        Row(Modifier.align(Alignment.BottomEnd).padding(20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PlayerButton("‹ CANAL", onPrevious); PlayerButton("CANAL ›", onNext)
        }
    }
}

@Composable
private fun PlayerButton(label: String, onClick: () -> Unit) {
    Box(Modifier.clip(RoundedCornerShape(20.dp)).background(Color.Black.copy(alpha = .65f)).clickable(onClick = onClick).focusable().padding(horizontal = 15.dp, vertical = 9.dp)) {
        Text(label, color = White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
    }
}
