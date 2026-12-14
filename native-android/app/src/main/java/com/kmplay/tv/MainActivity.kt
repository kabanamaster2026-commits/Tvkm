package com.kmplay.tv

import android.os.Bundle
import android.content.pm.ActivityInfo
import android.view.View
import android.view.MotionEvent
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.platform.LocalContext
import androidx.media3.common.MediaItem as PlayerMediaItem
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil.compose.AsyncImage
import com.kmplay.tv.data.PlaylistItem
import com.kmplay.tv.data.TvChannel
import com.kmplay.tv.data.TvChannelLibrary
import com.kmplay.tv.data.TvPortuguesaClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val Bg = Color(0xFF080B12)
private val Panel = Color(0xFF141B29)
private val PanelFocus = Color(0xFF222E42)
private val Accent = Color(0xFFE50935)
private val White = Color(0xFFF7F8FC)
private val Muted = Color(0xFF9BA8BA)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()
        setContent { KmPlayLiveTv() }
    }

    @Suppress("DEPRECATION")
    private fun hideSystemBars() {
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }
}

private fun channelCategory(channel: TvChannel): String {
    val n = channel.name.lowercase()
    val g = channel.group.lowercase()
    return when {
        listOf("rtp", "sic", "tvi", "cmtv", "nowo", "canal 11").any { n.contains(it) } -> "Generalistas"
        listOf("cnn", "notícias", "noticias", "news", "now", "euronews", "record news").any { n.contains(it) } -> "Notícias"
        listOf("sport", "eleven", "dazn", "benfica", "sporting", "porto", "gol").any { n.contains(it) } -> "Desporto"
        listOf("panda", "cartoon", "nick", "disney", "dreamworks", "baby tv").any { n.contains(it) } -> "Infantil"
        listOf("mtv", "music", "mcm", "trace", "mezzo").any { n.contains(it) } -> "Música"
        listOf("cinema", "cine", "hollywood", "fox", "axn", "amc", "star", "comedy").any { n.contains(it) } -> "Filmes e entretenimento"
        g.contains("portugal") || g.contains("portugu") -> "Portugueses"
        else -> "Internacionais"
    }
}

@Composable
private fun KmPlayLiveTv() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val client = remember { TvPortuguesaClient() }
    val prefs = remember { context.getSharedPreferences("kmplay_tv", android.content.Context.MODE_PRIVATE) }
    val library = remember { TvChannelLibrary(prefs) }
    val player = remember { ExoPlayer.Builder(context).build() }

    var channels by remember { mutableStateOf(emptyList<TvChannel>()) }
    var favorites by remember { mutableStateOf(library.favorites()) }
    var category by remember { mutableStateOf("Todos") }
    var query by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf<TvChannel?>(null) }
    var playing by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var resolving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun loadChannels() {
        loading = true
        error = null
        scope.launch {
            try {
                channels = withContext(Dispatchers.IO) { client.channels() }
                if (channels.isEmpty()) error = "O addon TV Portuguesa não disponibilizou canais."
            } catch (e: Exception) {
                error = e.message ?: "Não foi possível carregar os canais."
            } finally { loading = false }
        }
    }

    fun playChannel(channel: TvChannel) {
        selected = channel
        resolving = true
        error = null
        scope.launch {
            try {
                val stream: PlaylistItem = withContext(Dispatchers.IO) { client.resolve(channel) }
                val httpFactory = DefaultHttpDataSource.Factory()
                    .setUserAgent("KM Play TV/1.0 Android")
                    .setAllowCrossProtocolRedirects(true)
                    .setDefaultRequestProperties(stream.headers)
                player.setMediaSource(
                    DefaultMediaSourceFactory(httpFactory)
                        .createMediaSource(PlayerMediaItem.fromUri(stream.url))
                )
                player.prepare()
                player.playWhenReady = true
                library.recordRecent(channel.id)
                playing = true
            } catch (e: Exception) {
                error = e.message ?: "Não foi possível reproduzir este canal."
            } finally { resolving = false }
        }
    }

    DisposableEffect(Unit) { onDispose { player.release() } }
    LaunchedEffect(Unit) { loadChannels() }
    BackHandler(enabled = playing) { player.pause(); playing = false }

    MaterialTheme {
        Surface(Modifier.fillMaxSize(), color = Bg) {
            if (playing && selected != null) {
                Box(Modifier.fillMaxSize().background(Color.Black)) {
                    AndroidView(
                        factory = { ctx ->
                            PlayerView(ctx).apply {
                                this.player = player
                                useController = false
                                resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FILL
                                setShowBuffering(PlayerView.SHOW_BUFFERING_ALWAYS)
                                setOnTouchListener { _, event ->
                                    if (event.action == MotionEvent.ACTION_UP) {
                                        player.pause()
                                        playing = false
                                    }
                                    true
                                }
                            }
                        },
                        update = {
                            it.player = player
                            it.resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FILL
                        },
                        modifier = Modifier.fillMaxSize()
                    )
                }
            } else {
                Column(Modifier.fillMaxSize()) {
                    Header()
                    Row(Modifier.fillMaxSize()) {
                        CategoryRail(
                            channels = channels,
                            selected = category,
                            onSelect = { category = it }
                        )
                        Column(Modifier.weight(1f).fillMaxHeight().padding(start = 12.dp, end = 30.dp, top = 14.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column {
                                    Text(if (category == "Favoritos") "OS MEUS CANAIS" else category.uppercase(), color = White, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = .5.sp)
                                    Text(
                                        if (loading) "A carregar canais…" else "${visibleChannels(channels, favorites, category, query).size} canais disponíveis",
                                        color = Muted, fontSize = 12.sp
                                    )
                                }
                                Spacer(Modifier.weight(1f))
                                Row(
                                    Modifier.width(235.dp).clip(RoundedCornerShape(14.dp))
                                        .background(Panel).padding(horizontal = 14.dp, vertical = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text("⌕", color = Muted, fontSize = 21.sp)
                                    Spacer(Modifier.width(8.dp))
                                    BasicTextField(
                                        value = query,
                                        onValueChange = { query = it },
                                        singleLine = true,
                                        textStyle = androidx.compose.ui.text.TextStyle(color = White, fontSize = 13.sp),
                                        decorationBox = { inner ->
                                            Box { if (query.isBlank()) Text("Pesquisar canal", color = Muted, fontSize = 13.sp); inner() }
                                        }
                                    )
                                }
                            }
                            Spacer(Modifier.height(20.dp))
                            when {
                                loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                    CircularProgressIndicator(color = Accent)
                                }
                                else -> {
                                    val visible = visibleChannels(channels, favorites, category, query)
                                    if (visible.isEmpty()) {
                                        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                            Text(if (category == "Favoritos") "Ainda não tens canais favoritos." else "Não existem canais nesta categoria.", color = Muted)
                                        }
                                    } else {
                                        LazyVerticalGrid(
                                            columns = GridCells.Adaptive(minSize = 174.dp),
                                            modifier = Modifier.fillMaxSize(),
                                            horizontalArrangement = Arrangement.spacedBy(14.dp),
                                            verticalArrangement = Arrangement.spacedBy(14.dp),
                                            contentPadding = PaddingValues(bottom = 26.dp)
                                        ) {
                                            items(visible, key = { it.id }) { channel ->
                                                ChannelTile(
                                                    channel = channel,
                                                    favorite = channel.id in favorites,
                                                    onPlay = { playChannel(channel) },
                                                    onFavorite = {
                                                        favorites = library.toggleFavorite(channel.id)
                                                    }
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (resolving) {
                        Row(
                            Modifier.fillMaxWidth().background(Panel).padding(10.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            CircularProgressIndicator(Modifier.size(17.dp), color = Accent, strokeWidth = 2.dp)
                            Spacer(Modifier.width(10.dp))
                            Text("A ligar a ${selected?.name.orEmpty()}…", color = White, fontSize = 12.sp)
                        }
                    }
                    error?.let { Text(it, color = Color(0xFFFF8797), modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 8.dp)) }
                }
            }
        }
    }
}

private fun visibleChannels(
    channels: List<TvChannel>,
    favorites: Set<String>,
    category: String,
    query: String
): List<TvChannel> = channels.filter { channel ->
    (category == "Todos" || (category == "Favoritos" && channel.id in favorites) ||
        (category != "Favoritos" && category != "Todos" && channelCategory(channel) == category)) &&
        (query.isBlank() || channel.name.contains(query.trim(), ignoreCase = true))
}

@Composable
private fun Header() {
    Row(
        Modifier.fillMaxWidth().height(78.dp).background(Bg).padding(horizontal = 30.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            Modifier.size(43.dp).clip(RoundedCornerShape(13.dp))
                .background(Brush.linearGradient(listOf(Accent, Color(0xFF8C092B)))),
            contentAlignment = Alignment.Center
        ) { Text("K", color = Color.White, fontWeight = FontWeight.Black, fontSize = 26.sp) }
        Spacer(Modifier.width(12.dp))
        Column {
            Text("KM PLAY", color = White, fontSize = 19.sp, fontWeight = FontWeight.Black, letterSpacing = 1.2.sp)
            Text("TV EM DIRETO", color = Muted, fontSize = 9.sp, letterSpacing = 2.sp)
        }
        Spacer(Modifier.weight(1f))
        Text("TELEVISÃO  •  PORTUGAL", color = Muted, fontSize = 10.sp, letterSpacing = 1.4.sp)
    }
}

@Composable
private fun CategoryRail(channels: List<TvChannel>, selected: String, onSelect: (String) -> Unit) {
    val preferred = listOf("Todos", "Generalistas", "Notícias", "Desporto", "Filmes e entretenimento", "Infantil", "Música", "Portugueses", "Internacionais", "Favoritos")
    val available = preferred.filter { item ->
        item == "Todos" || item == "Favoritos" || channels.any { channelCategory(it) == item }
    }
    Column(
        Modifier.width(214.dp).fillMaxHeight().background(Color(0xFF0D131F))
            .padding(start = 20.dp, end = 14.dp, top = 18.dp)
    ) {
        Text("CATEGORIAS", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.8.sp, modifier = Modifier.padding(start = 12.dp, bottom = 13.dp))
        available.forEach { item ->
            val active = item == selected
            Row(
                Modifier.fillMaxWidth().padding(bottom = 7.dp).clip(RoundedCornerShape(12.dp))
                    .background(if (active) Accent.copy(alpha = .18f) else Color.Transparent)
                    .border(if (active) 1.dp else 1.dp, if (active) Accent.copy(alpha = .55f) else Color.Transparent, RoundedCornerShape(12.dp))
                    .clickable { onSelect(item) }.focusable()
                    .padding(horizontal = 13.dp, vertical = 13.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (active) Box(Modifier.width(3.dp).height(18.dp).clip(RoundedCornerShape(4.dp)).background(Accent))
                else Spacer(Modifier.width(3.dp))
                Spacer(Modifier.width(10.dp))
                Text(item, color = if (active) White else Muted, fontSize = 12.sp, fontWeight = if (active) FontWeight.Bold else FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (item == "Favoritos") {
                    Spacer(Modifier.weight(1f))
                    Text("♥", color = Accent, fontSize = 12.sp)
                }
            }
        }
    }
}

@Composable
private fun ChannelTile(
    channel: TvChannel,
    favorite: Boolean,
    onPlay: () -> Unit,
    onFavorite: () -> Unit
) {
    var focused by remember { mutableStateOf(false) }
    Box(
        Modifier.fillMaxWidth().height(142.dp).clip(RoundedCornerShape(18.dp))
            .background(if (focused) PanelFocus else Panel)
            .border(if (focused) 2.dp else 1.dp, if (focused) Accent else Color.White.copy(alpha = .07f), RoundedCornerShape(18.dp))
            .onFocusChanged { focused = it.isFocused }
            .clickable(onClick = onPlay).focusable()
            .padding(12.dp)
    ) {
        AsyncImage(
            model = channel.logo,
            contentDescription = channel.name,
            modifier = Modifier.align(Alignment.Center).fillMaxWidth(.78f).height(76.dp)
        )
        Text(
            channel.name,
            Modifier.align(Alignment.BottomCenter).fillMaxWidth(),
            color = White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold,
            maxLines = 1, overflow = TextOverflow.Ellipsis
        )
        Text(
            if (favorite) "♥" else "♡",
            Modifier.align(Alignment.TopEnd).clip(RoundedCornerShape(20.dp))
                .background(Color(0xCC080B12)).clickable(onClick = onFavorite).focusable()
                .padding(horizontal = 9.dp, vertical = 5.dp),
            color = if (favorite) Accent else Muted, fontSize = 16.sp
        )
        if (focused) {
            Text("VER AGORA", Modifier.align(Alignment.TopStart).clip(RoundedCornerShape(20.dp))
                .background(Accent).padding(horizontal = 9.dp, vertical = 5.dp),
                color = Color.White, fontSize = 8.sp, fontWeight = FontWeight.Bold)
        }
    }
}
