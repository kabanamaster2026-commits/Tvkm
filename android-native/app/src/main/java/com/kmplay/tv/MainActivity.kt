package com.kmplay.tv

import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

private val Background = Color(0xFF080B12)
private val Panel = Color(0xFF131A26)
private val PanelSelected = Color(0xFF202C3D)
private val Accent = Color(0xFFE53945)
private val MainText = Color(0xFFF4F6FA)
private val MutedText = Color(0xFF929EAF)

private data class TvChannel(val id: String, val name: String, val logo: String, val category: String)
private data class TvStream(val url: String, val mimeType: String?)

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
        setContent { KmPlayApp(this) }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) immersive()
    }
}

@Composable
private fun KmPlayApp(context: Context) {
    val player = remember { ExoPlayer.Builder(context).build() }
    var channels by remember { mutableStateOf<List<TvChannel>>(emptyList()) }
    var selected by remember { mutableStateOf<TvChannel?>(null) }
    var category by remember { mutableStateOf("Todos") }
    var query by remember { mutableStateOf("") }
    var favorites by remember {
        mutableStateOf(context.getSharedPreferences("kmplay", Context.MODE_PRIVATE)
            .getStringSet("favorites", emptySet())?.toSet() ?: emptySet())
    }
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
                if (channels.isEmpty()) error = "A fonte não devolveu canais disponíveis."
            } catch (e: Exception) {
                error = e.message ?: "Não foi possível carregar os canais."
            } finally { loading = false }
        }
    }

    fun toggleFavorite(channel: TvChannel) {
        val updated = favorites.toMutableSet()
        if (!updated.add(channel.id)) updated.remove(channel.id)
        favorites = updated
        context.getSharedPreferences("kmplay", Context.MODE_PRIVATE)
            .edit().putStringSet("favorites", updated).apply()
    }

    LaunchedEffect(Unit) { refresh() }
    DisposableEffect(player) { onDispose { player.release() } }
    BackHandler(enabled = selected != null) {
        player.pause()
        player.clearMediaItems()
        selected = null
        playerError = null
    }
    LaunchedEffect(selected?.id) {
        val channel = selected ?: return@LaunchedEffect
        playerError = null
        player.stop()
        try {
            val stream = resolveStream(channel.id)
            val item = MediaItem.Builder().setUri(stream.url).apply {
                stream.mimeType?.let { setMimeType(it) }
            }.build()
            player.setMediaItem(item)
            player.prepare()
            player.playWhenReady = true
        } catch (e: Exception) {
            playerError = e.message ?: "Não foi possível iniciar este canal."
        }
    }

    MaterialTheme {
        Surface(Modifier.fillMaxSize(), color = Background) {
            if (selected != null) {
                Box(Modifier.fillMaxSize().background(Color.Black)) {
                    AndroidView(
                        factory = { ctx ->
                            PlayerView(ctx).apply {
                                this.player = player
                                useController = false
                                resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FILL
                                setShowBuffering(PlayerView.SHOW_BUFFERING_ALWAYS)
                                setOnTouchListener { _, event ->
                                    if (event.action == android.view.MotionEvent.ACTION_UP) {
                                        player.pause()
                                        player.clearMediaItems()
                                        selected = null
                                        playerError = null
                                    }
                                    true
                                }
                            }
                        },
                        update = { it.player = player },
                        modifier = Modifier.fillMaxSize()
                    )
                    if (playerError != null) {
                        Column(Modifier.align(Alignment.Center).clip(RoundedCornerShape(18.dp))
                            .background(Color(0xE6101520)).padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(playerError ?: "", color = MainText, fontSize = 17.sp)
                            Spacer(Modifier.height(10.dp))
                            Text("Toque para voltar aos canais", color = MutedText, fontSize = 13.sp)
                        }
                    }
                }
            } else {
                MainBrowser(channels, loading, error, category, { category = it }, query, { query = it },
                    favorites, ::toggleFavorite, { selected = it }, ::refresh)
            }
        }
    }
}

@Composable
private fun MainBrowser(
    channels: List<TvChannel>, loading: Boolean, error: String?, category: String,
    onCategory: (String) -> Unit, query: String, onQuery: (String) -> Unit,
    favorites: Set<String>, onFavorite: (TvChannel) -> Unit,
    onSelect: (TvChannel) -> Unit, onRefresh: () -> Unit
) {
    val categories = listOf("Todos", "Generalistas", "Notícias", "Desporto", "Entretenimento", "Infantil", "Música", "Favoritos")
        .filter { it != "Favoritos" || favorites.isNotEmpty() }
    val visible = channels.filter { ch ->
        val matchesCategory = when (category) {
            "Todos" -> true
            "Favoritos" -> ch.id in favorites
            else -> ch.category == category
        }
        matchesCategory && ch.name.contains(query, ignoreCase = true)
    }

    Row(Modifier.fillMaxSize().background(Background)) {
        Column(Modifier.width(218.dp).fillMaxHeight()
            .background(Brush.verticalGradient(listOf(Color(0xFF111A29), Color(0xFF0B1019))))
            .padding(start = 20.dp, end = 14.dp, top = 26.dp, bottom = 20.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(Accent),
                    contentAlignment = Alignment.Center) {
                    Text("KM", color = Color.White, fontWeight = FontWeight.Black, fontSize = 16.sp, letterSpacing = (-1).sp)
                }
                Spacer(Modifier.width(10.dp))
                Column {
                    Text("KM TV", color = MainText, fontWeight = FontWeight.Black, fontSize = 17.sp, letterSpacing = 1.sp)
                    Text("TELEVISÃO EM DIRETO", color = MutedText, fontSize = 9.sp, letterSpacing = 1.4.sp)
                }
            }
            Spacer(Modifier.height(36.dp))
            Text("CANAIS", color = MutedText, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.8.sp)
            Spacer(Modifier.height(12.dp))
            categories.forEach { item ->
                val active = category == item
                Row(Modifier.fillMaxWidth().padding(vertical = 3.dp).clip(RoundedCornerShape(12.dp))
                    .background(if (active) PanelSelected else Color.Transparent)
                    .then(if (active) Modifier.border(1.dp, Accent.copy(alpha = .7f), RoundedCornerShape(12.dp)) else Modifier)
                    .clickable { onCategory(item) }.padding(horizontal = 13.dp, vertical = 13.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    if (active) Box(Modifier.width(3.dp).height(18.dp).clip(RoundedCornerShape(3.dp)).background(Accent))
                    else Spacer(Modifier.width(3.dp))
                    Spacer(Modifier.width(10.dp))
                    Text(item, color = if (active) MainText else MutedText, fontSize = 13.sp,
                        fontWeight = if (active) FontWeight.Bold else FontWeight.Medium)
                }
            }
            Spacer(Modifier.weight(1f))
            Text(channels.size.toString() + " canais disponíveis", color = MutedText, fontSize = 10.sp)
        }

        Column(Modifier.fillMaxSize().padding(start = 28.dp, end = 30.dp, top = 25.dp, bottom = 18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Televisão", color = MainText, fontSize = 26.sp, fontWeight = FontWeight.Bold)
                    Text("Escolhe um canal e começa a ver.", color = MutedText, fontSize = 12.sp)
                }
                Box(Modifier.width(230.dp).height(42.dp).clip(RoundedCornerShape(12.dp))
                    .background(Panel).border(1.dp, Color.White.copy(alpha = .07f), RoundedCornerShape(12.dp))
                    .padding(horizontal = 14.dp), contentAlignment = Alignment.CenterStart) {
                    if (query.isEmpty()) Text("Pesquisar canais…", color = MutedText, fontSize = 12.sp)
                    BasicTextField(query, onQuery, singleLine = true,
                        textStyle = TextStyle(color = MainText, fontSize = 13.sp),
                        modifier = Modifier.fillMaxWidth())
                }
                Spacer(Modifier.width(12.dp))
                Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(Panel)
                    .clickable(onClick = onRefresh), contentAlignment = Alignment.Center) {
                    Icon(Icons.Default.Refresh, contentDescription = "Atualizar canais", tint = MainText)
                }
            }
            Spacer(Modifier.height(24.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(category, color = MainText, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.width(10.dp))
                Text(visible.size.toString(), color = MutedText, fontSize = 12.sp)
            }
            Spacer(Modifier.height(14.dp))
            when {
                loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        CircularProgressIndicator(color = Accent)
                        Spacer(Modifier.height(12.dp))
                        Text("A carregar canais…", color = MutedText, fontSize = 13.sp)
                    }
                }
                error != null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(error, color = MainText, fontSize = 15.sp)
                        Spacer(Modifier.height(12.dp))
                        Text("Tentar novamente", color = Accent, fontSize = 13.sp,
                            modifier = Modifier.clickable(onClick = onRefresh).padding(10.dp))
                    }
                }
                visible.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text("Não foram encontrados canais nesta categoria.", color = MutedText, fontSize = 14.sp)
                }
                else -> LazyVerticalGrid(columns = GridCells.Adaptive(minSize = 168.dp),
                    modifier = Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    items(visible, key = { it.id }) { channel ->
                        ChannelCard(channel, channel.id in favorites, { onSelect(channel) }, { onFavorite(channel) })
                    }
                }
            }
        }
    }
}

@Composable
private fun ChannelCard(channel: TvChannel, favorite: Boolean, onClick: () -> Unit, onFavorite: () -> Unit) {
    Column(Modifier.fillMaxWidth().height(146.dp).clip(RoundedCornerShape(16.dp))
        .background(Panel).border(1.dp, Color.White.copy(alpha = .07f), RoundedCornerShape(16.dp))
        .clickable(onClick = onClick).padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("TV", color = MutedText, fontSize = 9.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            Icon(if (favorite) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                contentDescription = "Favorito", tint = if (favorite) Accent else MutedText,
                modifier = Modifier.size(18.dp).clickable(onClick = onFavorite))
        }
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            if (channel.logo.isNotBlank()) {
                AsyncImage(channel.logo, contentDescription = channel.name,
                    modifier = Modifier.fillMaxWidth(.78f).height(62.dp))
            } else {
                Text(channel.name.take(2).uppercase(), color = MainText, fontSize = 27.sp, fontWeight = FontWeight.Black)
            }
        }
        Text(channel.name, color = MainText, fontSize = 12.sp, fontWeight = FontWeight.SemiBold,
            maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

private suspend fun fetchChannels(): List<TvChannel> = withContext(Dispatchers.IO) {
    val connection = (URL("https://tvs-de-portugal.fly.dev/tv/catalog/tv-pt.json").openConnection() as HttpURLConnection).apply {
        connectTimeout = 12000
        readTimeout = 15000
        requestMethod = "GET"
        setRequestProperty("Accept", "application/json")
    }
    try {
        if (connection.responseCode !in 200..299) error("A fonte de canais respondeu com erro HTTP " + connection.responseCode + ".")
        val json = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
        val metas = json.optJSONArray("metas") ?: return@withContext emptyList()
        buildList {
            for (index in 0 until metas.length()) {
                val item = metas.optJSONObject(index) ?: continue
                val id = item.optString("id").takeIf { it.isNotBlank() } ?: continue
                val name = item.optString("name").takeIf { it.isNotBlank() } ?: id
                val logo = item.optString("poster").ifBlank { item.optString("logo") }
                add(TvChannel(id, name, logo, classifyChannel(name)))
            }
        }.distinctBy { it.id }
    } finally { connection.disconnect() }
}

private suspend fun resolveStream(channelId: String): TvStream = withContext(Dispatchers.IO) {
    val endpoint = "https://tvs-de-portugal.fly.dev/tv/stream/tv/" + Uri.encode(channelId) + ".json"
    val connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
        connectTimeout = 10000
        readTimeout = 15000
        requestMethod = "GET"
        setRequestProperty("Accept", "application/json")
    }
    try {
        if (connection.responseCode !in 200..299) error("Não foi possível obter o stream (HTTP " + connection.responseCode + ").")
        val json = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
        val streams = json.optJSONArray("streams") ?: error("Não há streams disponíveis para este canal.")
        for (index in 0 until streams.length()) {
            val stream = streams.optJSONObject(index) ?: continue
            val streamUrl = stream.optString("url").ifBlank { stream.optString("externalUrl") }
            if (!streamUrl.startsWith("http")) continue
            val lower = streamUrl.lowercase()
            val mime = when {
                ".m3u8" in lower -> MimeTypes.APPLICATION_M3U8
                ".mpd" in lower -> MimeTypes.APPLICATION_MPD
                else -> null
            }
            return@withContext TvStream(streamUrl, mime)
        }
        error("Este canal não tem um stream direto disponível.")
    } finally { connection.disconnect() }
}

private fun classifyChannel(name: String): String {
    val value = name.lowercase()
    return when {
        listOf("cnn", "cmtv", "now", "news", "euronews").any { it in value } -> "Notícias"
        listOf("sport", "eleven", "dazn", "eurosport", "gol").any { it in value } -> "Desporto"
        listOf("disney", "cartoon", "nick", "panda", "baby", "kids").any { it in value } -> "Infantil"
        listOf("mtv", "music", "vevo", "trace").any { it in value } -> "Música"
        listOf("sic", "tvi", "rtp", "generalista").any { it in value } -> "Generalistas"
        else -> "Entretenimento"
    }
}
