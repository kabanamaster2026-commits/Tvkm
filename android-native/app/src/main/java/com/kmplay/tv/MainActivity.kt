package com.kmplay.tv

import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

private val OledBlack = Color(0xFF000000)
private val CardBlack = Color(0xFF090909)
private val CardEdge = Color(0xFF202020)
private val AccentRed = Color(0xFFFF3347)
private val White = Color(0xFFF7F7F7)
private val SoftWhite = Color(0xFFB8B8B8)
private val DimWhite = Color(0xFF686868)

private data class TvChannel(val id: String, val name: String, val logo: String)
private data class TvStream(val url: String, val mimeType: String?, val headers: Map<String, String>)

class MainActivity : ComponentActivity() {
    @Suppress("DEPRECATION")
    private fun immersive() {
        window.decorView.systemUiVisibility =
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
            View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        immersive()
        setContent { KmTvApp(this) }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) immersive()
    }
}

@Composable
private fun KmTvApp(context: Context) {
    val player = remember { ExoPlayer.Builder(context).build() }
    var channels by remember { mutableStateOf<List<TvChannel>>(emptyList()) }
    var selected by remember { mutableStateOf<TvChannel?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var playerError by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun refresh() {
        scope.launch {
            loading = true
            error = null
            try {
                channels = fetchChannels()
                if (channels.isEmpty()) error = "Não existem canais disponíveis neste momento."
            } catch (e: Exception) {
                error = e.message ?: "Não foi possível carregar os canais."
            } finally {
                loading = false
            }
        }
    }

    fun closePlayer() {
        player.pause()
        player.clearMediaItems()
        selected = null
        playerError = null
    }

    LaunchedEffect(Unit) { refresh() }
    DisposableEffect(player) { onDispose { player.release() } }
    BackHandler(enabled = selected != null) { closePlayer() }

    LaunchedEffect(selected?.id) {
        val channel = selected ?: return@LaunchedEffect
        playerError = null
        player.stop()
        try {
            val stream = resolveStream(channel.id)
            val item = MediaItem.Builder().setUri(stream.url).apply {
                stream.mimeType?.let { setMimeType(it) }
            }.build()
            val httpFactory = DefaultHttpDataSource.Factory()
                .setUserAgent("Stremio/4.4 (Android)")
                .setAllowCrossProtocolRedirects(true)
                .setDefaultRequestProperties(stream.headers)
            val mediaSource = DefaultMediaSourceFactory(httpFactory).createMediaSource(item)
            player.setMediaSource(mediaSource)
            player.prepare()
            player.playWhenReady = true
        } catch (e: Exception) {
            playerError = e.message ?: "Não foi possível iniciar este canal."
        }
    }

    MaterialTheme {
        Surface(Modifier.fillMaxSize(), color = OledBlack) {
            if (selected != null) {
                Box(Modifier.fillMaxSize().background(OledBlack)) {
                    AndroidView(
                        factory = { ctx ->
                            PlayerView(ctx).apply {
                                this.player = player
                                useController = false
                                resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FILL
                                setShowBuffering(PlayerView.SHOW_BUFFERING_ALWAYS)
                                setOnTouchListener { _, event ->
                                    if (event.action == MotionEvent.ACTION_UP) closePlayer()
                                    true
                                }
                            }
                        },
                        update = { it.player = player },
                        modifier = Modifier.fillMaxSize()
                    )
                    if (playerError != null) {
                        Column(
                            Modifier.align(Alignment.Center).clip(RoundedCornerShape(16.dp))
                                .background(Color(0xEE101010)).padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text("Não foi possível reproduzir", color = White, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                            Spacer(Modifier.height(8.dp))
                            Text(playerError ?: "", color = SoftWhite, fontSize = 12.sp)
                            Spacer(Modifier.height(10.dp))
                            Text("TOCA PARA VOLTAR", color = AccentRed, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            } else {
                ChannelHome(
                    channels = channels,
                    loading = loading,
                    error = error,
                    onRefresh = ::refresh,
                    onSelect = { selected = it }
                )
            }
        }
    }
}

@Composable
private fun ChannelHome(
    channels: List<TvChannel>,
    loading: Boolean,
    error: String?,
    onRefresh: () -> Unit,
    onSelect: (TvChannel) -> Unit
) {
    Column(
        Modifier.fillMaxSize()
            .background(Brush.verticalGradient(listOf(Color(0xFF050505), OledBlack)))
            .padding(start = 34.dp, end = 34.dp, top = 25.dp, bottom = 22.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(43.dp).clip(RoundedCornerShape(13.dp)).background(AccentRed),
                contentAlignment = Alignment.Center
            ) {
                Text("KM", color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.Black, letterSpacing = (-1).sp)
            }
            Spacer(Modifier.width(13.dp))
            Column {
                Text("KM TV", color = White, fontSize = 19.sp, fontWeight = FontWeight.Black, letterSpacing = 1.3.sp)
                Text("TELEVISÃO EM DIRETO", color = DimWhite, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.2.sp)
            }
            Spacer(Modifier.weight(1f))
            Row(
                Modifier.clip(CircleShape).background(Color(0xFF101010))
                    .border(1.dp, CardEdge, CircleShape).padding(horizontal = 13.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(Modifier.size(7.dp).clip(CircleShape).background(AccentRed))
                Spacer(Modifier.width(8.dp))
                Text("EM DIRETO", color = SoftWhite, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.4.sp)
            }
            Spacer(Modifier.width(14.dp))
            Box(
                Modifier.size(40.dp).clip(CircleShape).background(Color(0xFF111111))
                    .border(1.dp, CardEdge, CircleShape).clickable(onClick = onRefresh),
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.Default.Refresh, contentDescription = "Atualizar", tint = SoftWhite, modifier = Modifier.size(19.dp))
            }
        }

        Spacer(Modifier.height(27.dp))
        Row(verticalAlignment = Alignment.Bottom) {
            Column(Modifier.weight(1f)) {
                Text("A tua televisão.", color = White, fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-.8).sp)
                Spacer(Modifier.height(4.dp))
                Text("Escolhe um canal e entra em direto.", color = DimWhite, fontSize = 12.sp)
            }
            if (!loading && error == null) {
                Text("${channels.size} CANAIS", color = DimWhite, fontSize = 9.sp,
                    fontWeight = FontWeight.Bold, letterSpacing = 1.8.sp, modifier = Modifier.padding(bottom = 4.dp))
            }
        }

        Spacer(Modifier.height(20.dp))
        Box(Modifier.fillMaxSize()) {
            when {
                loading -> Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator(color = AccentRed, strokeWidth = 2.dp, modifier = Modifier.size(30.dp))
                    Spacer(Modifier.height(16.dp))
                    Text("A preparar os canais", color = SoftWhite, fontSize = 13.sp)
                }
                error != null -> Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Não foi possível carregar a televisão", color = White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(8.dp))
                    Text(error, color = DimWhite, fontSize = 12.sp)
                    Spacer(Modifier.height(18.dp))
                    Text("TENTAR NOVAMENTE", color = AccentRed, fontSize = 10.sp, fontWeight = FontWeight.Bold,
                        letterSpacing = 1.4.sp, modifier = Modifier.clickable(onClick = onRefresh).padding(10.dp))
                }
                else -> LazyVerticalGrid(
                    columns = GridCells.Adaptive(minSize = 174.dp),
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(13.dp),
                    verticalArrangement = Arrangement.spacedBy(13.dp)
                ) {
                    items(channels, key = { it.id }) { channel ->
                        OledChannelCard(channel = channel, onClick = { onSelect(channel) })
                    }
                }
            }
        }
    }
}

@Composable
private fun OledChannelCard(channel: TvChannel, onClick: () -> Unit) {
    var focused by remember { mutableStateOf(false) }
    val scale by animateFloatAsState(
        targetValue = if (focused) 1.035f else 1f,
        animationSpec = tween(130),
        label = "channel-card-scale"
    )
    Column(
        Modifier.fillMaxWidth().height(122.dp).graphicsLayer { scaleX = scale; scaleY = scale }
            .clip(RoundedCornerShape(17.dp))
            .background(if (focused) Color(0xFF141414) else CardBlack)
            .border(
                width = if (focused) 1.5.dp else 1.dp,
                color = if (focused) AccentRed.copy(alpha = .85f) else CardEdge,
                shape = RoundedCornerShape(17.dp)
            )
            .onFocusChanged { focused = it.isFocused }
            .clickable(onClick = onClick).focusable()
            .padding(horizontal = 13.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(5.dp).clip(CircleShape).background(AccentRed))
            Spacer(Modifier.width(5.dp))
            Text("LIVE", color = DimWhite, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
            Spacer(Modifier.weight(1f))
            Box(Modifier.size(4.dp).clip(CircleShape).background(Color(0xFF383838)))
        }
        Box(Modifier.weight(1f).fillMaxWidth().padding(horizontal = 7.dp, vertical = 7.dp), contentAlignment = Alignment.Center) {
            if (channel.logo.isNotBlank()) {
                AsyncImage(
                    model = channel.logo,
                    contentDescription = channel.name,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxWidth(.82f).fillMaxHeight()
                )
            } else {
                Text(channel.name.take(3).uppercase(), color = White, fontSize = 25.sp,
                    fontWeight = FontWeight.Black, letterSpacing = (-1).sp)
            }
        }
        Text(channel.name, color = if (focused) White else SoftWhite, fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

private const val ADDON_BASE = "https://tvs-de-portugal.fly.dev/tv"

private fun getJson(url: String): JSONObject {
    val connection = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 15000
        readTimeout = 20000
        requestMethod = "GET"
        setRequestProperty("Accept", "application/json")
        setRequestProperty("User-Agent", "KM-TV/1.0 (Android)")
    }
    try {
        val status = connection.responseCode
        if (status !in 200..299) {
            val detail = connection.errorStream?.bufferedReader()?.use { it.readText() }?.take(180)
            error("HTTP $status em $url" + (detail?.let { ": $it" } ?: ""))
        }
        val body = connection.inputStream.bufferedReader().use { it.readText() }
        return JSONObject(body)
    } finally {
        connection.disconnect()
    }
}

private suspend fun fetchChannels(): List<TvChannel> = withContext(Dispatchers.IO) {
    val manifest = getJson("$ADDON_BASE/manifest.json")
    val catalogs = manifest.optJSONArray("catalogs")
        ?: error("O manifest do addon não anuncia catálogos.")
    val found = linkedMapOf<String, TvChannel>()
    val errors = mutableListOf<String>()

    for (index in 0 until catalogs.length()) {
        val catalog = catalogs.optJSONObject(index) ?: continue
        val type = catalog.optString("type")
        val catalogId = catalog.optString("id")
        if (type != "tv" || catalogId.isBlank()) continue

        val catalogUrl = "$ADDON_BASE/catalog/\${Uri.encode(type)}/\${Uri.encode(catalogId)}.json"
        try {
            val response = getJson(catalogUrl)
            val metas = response.optJSONArray("metas") ?: continue
            for (metaIndex in 0 until metas.length()) {
                val meta = metas.optJSONObject(metaIndex) ?: continue
                val id = meta.optString("id").takeIf { it.isNotBlank() } ?: continue
                val name = meta.optString("name").takeIf { it.isNotBlank() } ?: id
                val logo = meta.optString("logo").ifBlank { meta.optString("poster") }
                found.putIfAbsent(id, TvChannel(id, name, logo))
            }
        } catch (e: Exception) {
            errors += "$catalogId: \${e.message}"
        }
    }

    if (found.isEmpty()) {
        val available = (0 until catalogs.length()).mapNotNull { catalogs.optJSONObject(it) }
            .joinToString { item -> item.optString("type") + "/" + item.optString("id") }
        val detail = errors.firstOrNull()
        error(
            if (available.isBlank()) "O addon respondeu, mas não anunciou catálogos de canais."
            else "O addon anunciou catálogos ($available), mas não devolveu canais." +
                (detail?.let { " Detalhe: $it" } ?: "")
        )
    }
    found.values.toList()
}

private suspend fun resolveStream(channelId: String): TvStream = withContext(Dispatchers.IO) {
    val endpoint = "$ADDON_BASE/stream/tv/\${Uri.encode(channelId)}.json"
    val response = getJson(endpoint)
    val streams = response.optJSONArray("streams")
        ?: error("O addon não devolveu streams para $channelId.")
    for (index in 0 until streams.length()) {
        val stream = streams.optJSONObject(index) ?: continue
        val streamUrl = stream.optString("url").ifBlank { stream.optString("externalUrl") }
        if (!streamUrl.startsWith("http")) continue

        val headers = linkedMapOf<String, String>()
        val directHeaders = stream.optJSONObject("headers")
        if (directHeaders != null) {
            val keys = directHeaders.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                headers[key] = directHeaders.optString(key)
            }
        }
        val proxyHeaders = stream.optJSONObject("behaviorHints")?.optJSONObject("proxyHeaders")
        val requestHeaders = proxyHeaders?.optJSONObject("request")
        if (requestHeaders != null) {
            val keys = requestHeaders.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                headers[key] = requestHeaders.optString(key)
            }
        }
        val lower = streamUrl.substringBefore("?").lowercase()
        val mime = when {
            lower.endsWith(".m3u8") -> MimeTypes.APPLICATION_M3U8
            lower.endsWith(".mpd") -> MimeTypes.APPLICATION_MPD
            else -> null
        }
        return@withContext TvStream(streamUrl, mime, headers)
    }
    error("O addon não disponibilizou um endereço de stream válido.")
}
