package com.kmplay.tv

import android.os.Bundle
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.C
import androidx.media3.common.MimeTypes
import androidx.media3.common.MediaItem as PlayerMediaItem
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.ui.PlayerView
import coil.compose.AsyncImage
import com.kmplay.tv.data.*
import com.kmplay.tv.ui.components.KmTvFocusableCard
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

private val Ink = Color(0xFF05070D)
private val Surface = Color(0xFF0D1421)
private val Surface2 = Color(0xFF172338)
private val Accent = Color(0xFF55E6D0)
private val AccentPink = Color(0xFFA78BFA)
private val Muted = Color(0xFFA6B2C4)
private val White = Color(0xFFF8FAFF)

private data class CatalogShelf(val title: String, val items: List<MediaItem>, val source: String)

private fun isPortugueseSubtitle(language: String): Boolean {
    val code = language.trim().lowercase()
    return code.startsWith("pt") || code == "por" || code == "pob" || code.contains("portuguese")
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { KMPlayApp() }
    }
}

@Composable
private fun FocusSurface(
    modifier: Modifier = Modifier,
    selected: Boolean = false,
    onClick: () -> Unit,
    content: @Composable BoxScope.() -> Unit
) {
    KmTvFocusableCard(
        modifier = modifier,
        selected = selected,
        onClick = onClick,
        content = content
    )
}

@Composable
private fun InputField(value: String, onValueChange: (String) -> Unit, hint: String, modifier: Modifier = Modifier) {
    Box(modifier.clip(RoundedCornerShape(12.dp)).background(Surface2).padding(horizontal = 16.dp, vertical = 14.dp)) {
        if (value.isBlank()) Text(hint, color = Muted, fontSize = 15.sp)
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            textStyle = androidx.compose.ui.text.TextStyle(color = White, fontSize = 15.sp),
            modifier = Modifier.fillMaxWidth()
        )
    }
}

@Composable
private fun TopNavItem(
    label: String,
    selected: Boolean,
    onClick: () -> Unit
) {
    KmTvFocusableCard(
        modifier = Modifier.widthIn(min = 92.dp).height(58.dp),
        selected = selected,
        onClick = onClick
    ) {
        Box(Modifier.fillMaxSize().padding(horizontal = 15.dp), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(7.dp)) {
                Text(
                    label,
                    color = if (selected) White else Color(0xFFB8C3D4),
                    fontSize = 12.sp,
                    fontWeight = if (selected) FontWeight.ExtraBold else FontWeight.SemiBold,
                    letterSpacing = .35.sp,
                    maxLines = 1
                )
                Box(
                    Modifier.width(if (selected) 30.dp else 5.dp).height(3.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(if (selected) Accent else Color.Transparent)
                )
            }
        }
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
    val musicLibrary = remember { MusicLibraryStore(prefs) }
    val musicQueueStore = remember { YumaMusicQueueStore(prefs) }
    val tvLibrary = remember { TvChannelLibrary(prefs) }

    val mediaCache = remember {
        SimpleCache(
            File(context.cacheDir, "kmplay_stream_cache"),
            LeastRecentlyUsedCacheEvictor(256L * 1024L * 1024L),
            StandaloneDatabaseProvider(context)
        )
    }
    val loadControl = remember {
        DefaultLoadControl.Builder()
            .setBufferDurationsMs(25_000, 75_000, 2_500, 6_000)
            .setPrioritizeTimeOverSizeThresholds(true)
            .build()
    }
    val trackSelector = remember {
        DefaultTrackSelector(context).apply {
            setParameters(buildUponParameters().setMaxVideoSize(1920, 1080).build())
        }
    }
    val player = remember {
        ExoPlayer.Builder(context)
            .setTrackSelector(trackSelector)
            .setLoadControl(loadControl)
            .build()
            .apply { setHandleAudioBecomingNoisy(true) }
    }

    var tab by remember { mutableStateOf("INÍCIO") }
    var addons by remember {
        mutableStateOf(
            buildList {
                add(AddonConfig("PlavioHD", prefs.getString("addon_url", SourceEndpoints.PLAVIO) ?: SourceEndpoints.PLAVIO))
                add(AddonConfig("PlavioMeta", SourceEndpoints.PLAVIO_META))
                add(AddonConfig("OpenSubtitles v3", SourceEndpoints.OPEN_SUBTITLES))
                add(AddonConfig("Cinemeta", SourceEndpoints.CINEMETA))
                prefs.getString("installed_addons", "").orEmpty().lineSequence().forEach { line ->
                    val parts = line.split("|", limit = 2)
                    if (parts.size == 2 && parts[1].startsWith("http")) {
                        add(AddonConfig(parts[0], parts[1]))
                    }
                }
            }.distinctBy { it.manifestUrl }
        )
    }
    var catalogs by remember { mutableStateOf(emptyList<MediaItem>()) }
    var catalogShelves by remember { mutableStateOf(emptyList<CatalogShelf>()) }
    var providerShelves by remember { mutableStateOf(emptyList<CatalogShelf>()) }
    var selectedProvider by remember { mutableStateOf("") }
    var tvChannels by remember { mutableStateOf(emptyList<TvChannel>()) }
    var tvQuery by remember { mutableStateOf("") }
    var tvCategory by remember { mutableStateOf("TODOS") }
    var tvFavorites by remember { mutableStateOf(tvLibrary.favorites()) }
    var tvRecentIds by remember { mutableStateOf(tvLibrary.recents()) }
    var selectedMedia by remember { mutableStateOf<MediaItem?>(null) }
    var streams by remember { mutableStateOf(emptyList<StreamItem>()) }
    var playerUrl by remember { mutableStateOf<String?>(null) }
    var playerHeaders by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var nowPlayingTitle by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var addonUrl by remember {
        mutableStateOf(prefs.getString("addon_url", SourceEndpoints.PLAVIO) ?: SourceEndpoints.PLAVIO)
    }
    var musicSearch by remember { mutableStateOf("") }
    var globalSearch by remember { mutableStateOf("") }
    var genre by remember { mutableStateOf("Todos") }
    var yumaTracks by remember { mutableStateOf(emptyList<YumaTrack>()) }
    var yumaCollections by remember { mutableStateOf(emptyList<YumaBrowseItem>()) }
    var musicQueue by remember { mutableStateOf(musicQueueStore.load().tracks) }
    var musicQueueIndex by remember { mutableIntStateOf(musicQueueStore.load().currentIndex) }
    var isMusicPlayback by remember { mutableStateOf(false) }
    var musicPaused by remember { mutableStateOf(false) }
    var musicShuffle by remember { mutableStateOf(false) }
    var musicRepeat by remember { mutableStateOf(false) }
    var musicSection by remember { mutableStateOf("DESTAQUES") }
    var musicFavorites by remember { mutableStateOf(musicLibrary.tracks(MusicLibraryStore.FAVORITES)) }
    var playlistNames by remember { mutableStateOf(musicLibrary.playlistNames()) }
    var selectedPlaylistName by remember { mutableStateOf(playlistNames.firstOrNull() ?: "A minha playlist") }
    var playlistTracks by remember { mutableStateOf(musicLibrary.tracks(MusicLibraryStore.playlistKey(selectedPlaylistName))) }
    var newPlaylistName by remember { mutableStateOf("") }
    var subtitleApiKey by remember { mutableStateOf(prefs.getString("opensubtitles_key", "") ?: "") }
    var subtitleResults by remember { mutableStateOf(emptyList<OpenSubtitle>()) }
    var addonSubtitleResults by remember { mutableStateOf(emptyList<SubtitleItem>()) }
    var subtitleUrl by remember { mutableStateOf<String?>(null) }
    val subtitlesClient = remember { OpenSubtitlesClient() }

    DisposableEffect(Unit) {
        onDispose {
            player.release()
            mediaCache.release()
        }
    }

    fun loadCatalogs(section: String, selectedGenre: String = "") {
        genre = if (selectedGenre.isBlank()) "Todos" else selectedGenre
        selectedProvider = ""
        loading = true
        error = null
        scope.launch {
            try {
                val shelves = withContext(Dispatchers.IO) {
                    val wanted = if (section == "SÉRIES") "series" else "movie"
                    addons.filter { it.enabled }.flatMap { addon ->
                        runCatching {
                            val manifest = addonClient.manifest(addon.manifestUrl)
                            if ("catalog" !in manifest.resources) emptyList()
                            else manifest.catalogs.filter { it.type == wanted }.mapNotNull { ref ->
                                val extras = if (selectedGenre.isNotBlank() && "genre" in ref.extra) {
                                    mapOf("genre" to selectedGenre)
                                } else emptyMap()
                                val titles = addonClient.catalog(addon, ref.type, ref.id, extras)
                                    .distinctBy { "${it.type}:${it.id}" }
                                if (titles.isEmpty()) null else CatalogShelf(
                                    title = ref.name.ifBlank { ref.id },
                                    items = titles,
                                    source = addon.name
                                )
                            }
                        }.getOrDefault(emptyList())
                    }
                }
                catalogShelves = shelves
                providerShelves = shelves.filter { shelf ->
                    Regex("(?i)netflix|prime video|amazon|disney\\+?|max|hbo|apple tv|paramount|skyshowtime|mubi|filmin").containsMatchIn(shelf.title)
                }
                catalogs = shelves.flatMap { it.items }.distinctBy { "${it.type}:${it.id}" }
                if (catalogs.isEmpty()) error = "Não foi possível obter este catálogo."
            } catch (e: Exception) {
                error = e.message ?: "Falha ao carregar o catálogo."
            } finally {
                loading = false
            }
        }
    }

    fun loadTvChannels() {
        loading = true
        error = null
        scope.launch {
            try {
                tvChannels = withContext(Dispatchers.IO) { tvClient.channels() }
                if (tvChannels.isEmpty()) error = "O addon TV Portuguesa não devolveu canais disponíveis."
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
                if (yumaTracks.isEmpty()) error = "Não foram encontrados resultados."
            } catch (e: Exception) {
                error = e.message ?: "A pesquisa Yuma falhou."
            } finally {
                loading = false
            }
        }
    }



    fun searchYumaCollections(kind: String) {
        if (musicSearch.isBlank()) { error = "Escreve o nome para pesquisar."; return }
        loading = true
        error = null
        scope.launch {
            try {
                yumaCollections = withContext(Dispatchers.IO) { yumaClient.searchCollections(musicSearch.trim(), kind) }
                if (yumaCollections.isEmpty()) error = "Não foram encontrados resultados."
            } catch (e: Exception) { error = e.message ?: "A pesquisa de música falhou." }
            finally { loading = false }
        }
    }

    fun searchAll(query: String) {
        if (query.isBlank()) return
        loading = true
        error = null
        scope.launch {
            try {
                val found = withContext(Dispatchers.IO) {
                    addons.filter { it.enabled }.flatMap { addon ->
                        runCatching {
                            val manifest = addonClient.manifest(addon.manifestUrl)
                            if ("catalog" !in manifest.resources) emptyList()
                            else manifest.catalogs.filter { it.extra.any { extra -> extra.equals("search", true) } }
                                .flatMap { ref ->
                                    addonClient.catalog(addon, ref.type, ref.id, mapOf("search" to query.trim()))
                                }
                        }.getOrDefault(emptyList())
                    }.distinctBy { "${it.type}:${it.id}" }
                }
                catalogs = found
                if (found.isEmpty()) error = "Não foram encontrados resultados."
            } catch (e: Exception) {
                error = e.message ?: "A pesquisa falhou."
            } finally { loading = false }
        }
    }

    fun playYumaAt(index: Int) {
        val track = musicQueue.getOrNull(index) ?: return
        musicQueueIndex = index
        musicQueueStore.save(musicQueue, index)
        loading = true
        error = null
        scope.launch {
            try {
                val resolved = withContext(Dispatchers.IO) { yumaClient.resolveAudio(track.videoId) }
                playerHeaders = emptyMap()
                nowPlayingTitle = "${track.title} · ${track.artist}"
                isMusicPlayback = true
                musicPaused = false
                playerUrl = resolved
            } catch (e: Exception) {
                error = e.message ?: "Não foi possível reproduzir esta faixa."
            } finally { loading = false }
        }
    }

    fun playYuma(track: YumaTrack, queue: List<YumaTrack> = listOf(track), startIndex: Int = 0) {
        musicQueue = queue.ifEmpty { listOf(track) }
        val index = startIndex.coerceIn(musicQueue.indices)
        musicQueueIndex = index
        musicQueueStore.save(musicQueue, index)
        playYumaAt(index)
    }

    fun playNextYuma() {
        if (musicQueue.isEmpty()) return
        val nextIndex = when {
            musicShuffle && musicQueue.size > 1 -> (musicQueue.indices.filter { it != musicQueueIndex }).random()
            musicQueueIndex < musicQueue.lastIndex -> musicQueueIndex + 1
            musicRepeat -> 0
            else -> musicQueueIndex
        }
        if (nextIndex != musicQueueIndex || musicRepeat || musicShuffle) playYumaAt(nextIndex)
    }

    fun playPreviousYuma() {
        if (musicQueue.isEmpty()) return
        if (player.currentPosition > 5_000L) {
            player.seekTo(0)
            return
        }
        val previousIndex = if (musicShuffle && musicQueue.size > 1) {
            (musicQueue.indices.filter { it != musicQueueIndex }).random()
        } else (musicQueueIndex - 1).coerceAtLeast(0)
        playYumaAt(previousIndex)
    }

    DisposableEffect(player, musicQueueIndex, musicQueue, isMusicPlayback, musicShuffle, musicRepeat) {
        val queueListener = object : androidx.media3.common.Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == androidx.media3.common.Player.STATE_ENDED && isMusicPlayback) {
                    when {
                        musicRepeat -> playYumaAt(musicQueueIndex)
                        musicShuffle && musicQueue.size > 1 -> playYumaAt((musicQueue.indices.filter { it != musicQueueIndex }).random())
                        musicQueueIndex < musicQueue.lastIndex -> playYumaAt(musicQueueIndex + 1)
                    }
                }
            }
        }
        player.addListener(queueListener)
        onDispose { player.removeListener(queueListener) }
    }

    fun toggleTvFavorite(channel: TvChannel) {
        tvFavorites = tvLibrary.toggleFavorite(channel.id)
    }

    fun playTvChannel(channel: TvChannel) {
        loading = true
        error = null
        scope.launch {
            try {
                val live = withContext(Dispatchers.IO) { tvClient.resolve(channel) }
                tvLibrary.recordRecent(channel.id)
                tvRecentIds = tvLibrary.recents()
                playerHeaders = live.headers
                nowPlayingTitle = live.name
                isMusicPlayback = false
                playerUrl = live.url
            } catch (e: Exception) {
                error = e.message ?: "Não foi possível abrir o canal."
            } finally { loading = false }
        }
    }

    fun toggleMusicFavorite(track: YumaTrack) {
        val updated = if (musicFavorites.any { it.videoId == track.videoId }) {
            musicFavorites.filterNot { it.videoId == track.videoId }
        } else musicFavorites + track
        musicFavorites = updated
        musicLibrary.saveTracks(MusicLibraryStore.FAVORITES, updated)
    }

    fun addMusicToPlaylist(track: YumaTrack) {
        val updated = (playlistTracks + track).distinctBy { it.videoId }
        playlistTracks = updated
        musicLibrary.saveTracks(MusicLibraryStore.playlistKey(selectedPlaylistName), updated)
    }

    fun selectMusicPlaylist(name: String) {
        selectedPlaylistName = name
        playlistTracks = musicLibrary.tracks(MusicLibraryStore.playlistKey(name))
    }

    fun createMusicPlaylist() {
        val name = newPlaylistName.trim()
        if (name.isBlank()) return
        playlistNames = musicLibrary.createPlaylist(name)
        selectMusicPlaylist(name)
        newPlaylistName = ""
        musicSection = "PLAYLISTS"
    }

    fun fetchStreamsFor(item: MediaItem) {
        selectedMedia = item
        subtitleUrl = null
        subtitleResults = emptyList()
        addonSubtitleResults = emptyList()
        streams = emptyList()
        loading = true
        error = null
        scope.launch {
            try {
                // PlavioMeta is a metadata provider: enrich movie details before asking stream addons.
                val playableItem = if (item.type == "movie") {
                    withContext(Dispatchers.IO) {
                        addons.filter { it.enabled }.firstNotNullOfOrNull { addon ->
                            runCatching {
                                val manifest = addonClient.manifest(addon.manifestUrl)
                                if ("meta" in manifest.resources) addonClient.metadata(addon, item) else null
                            }.getOrNull()
                        }
                    } ?: item
                } else item
                selectedMedia = playableItem
                val available = withContext(Dispatchers.IO) {
                    addons.filter { it.enabled }.flatMap { addon ->
                        runCatching {
                            val manifest = addonClient.manifest(addon.manifestUrl)
                            if ("stream" in manifest.resources) addonClient.streams(addon, playableItem) else emptyList()
                        }.getOrDefault(emptyList())
                    }.distinctBy { it.url }
                }
                streams = available
                if (available.isEmpty()) {
                    error = "Nenhuma fonte compatível até 1080p foi devolvida pelos addons instalados."
                } else {
                    val first = available.first()
                    val addonSubs = withContext(Dispatchers.IO) {
                        addons.filter { it.enabled }.flatMap { addon ->
                            runCatching {
                                val manifest = addonClient.manifest(addon.manifestUrl)
                                if ("subtitles" in manifest.resources) addonClient.subtitles(addon, playableItem) else emptyList()
                            }.getOrDefault(emptyList())
                        }
                    }
                    subtitleUrl = first.subtitles.firstOrNull { isPortugueseSubtitle(it.lang) }?.url
                        ?: addonSubs.firstOrNull { isPortugueseSubtitle(it.lang) }?.url
                    playerHeaders = first.headers
                    nowPlayingTitle = playableItem.name
                    playerUrl = first.url
                    selectedMedia = null
                }
            } catch (e: Exception) {
                error = e.message ?: "Não foi possível obter fontes para este título."
            } finally {
                loading = false
            }
        }
    }

    fun loadStreams(item: MediaItem) {
        if (item.type != "series") {
            selectedMedia = item
            streams = emptyList()
            subtitleUrl = null
            subtitleResults = emptyList()
            addonSubtitleResults = emptyList()
            error = null
            return
        }
        selectedMedia = item
        streams = emptyList()
        loading = true
        error = null
        scope.launch {
            try {
                val enriched = withContext(Dispatchers.IO) {
                    addons.filter { it.enabled }.firstNotNullOfOrNull { addon ->
                        runCatching {
                            val manifest = addonClient.manifest(addon.manifestUrl)
                            if ("meta" in manifest.resources) addonClient.metadata(addon, item) else null
                        }.getOrNull()?.takeIf { it.videos.isNotEmpty() }
                    }
                }
                if (enriched != null) {
                    selectedMedia = enriched
                } else {
                    fetchStreamsFor(item)
                }
            } catch (e: Exception) {
                error = e.message ?: "Não foi possível carregar os detalhes da série."
            } finally {
                loading = false
            }
        }
    }

    fun loadEpisodeStreams(series: MediaItem, episode: MediaVideo) {
        val label = "T${episode.season.toString().padStart(2, '0')} · E${episode.episode.toString().padStart(2, '0')}  ${episode.title}"
        fetchStreamsFor(series.copy(id = episode.id, name = label, videos = emptyList()))
    }

    LaunchedEffect(Unit) { loadCatalogs("FILMES") }

    MaterialTheme(colorScheme = darkColorScheme(primary = Accent, background = Ink, surface = Surface, onSurface = White)) {
        Box(Modifier.fillMaxSize().background(Ink)) {
            if (playerUrl == null) {
                Column(Modifier.fillMaxSize()) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .height(104.dp)
                            .background(Brush.verticalGradient(listOf(Color(0xFF17263A), Color(0xFF080D17))))
                            .padding(horizontal = 54.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(25.dp)
                    ) {
                        Box(
                            Modifier.size(58.dp).clip(RoundedCornerShape(18.dp))
                                .background(Brush.linearGradient(listOf(Accent, Color(0xFF3478B9)))),
                            contentAlignment = Alignment.Center
                        ) {
                            Text("KM", color = Ink, fontSize = 21.sp, fontWeight = FontWeight.Black)
                        }
                        Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
                            Text("KM PLAY", color = White, fontSize = 16.sp, fontWeight = FontWeight.Black, letterSpacing = 1.8.sp)
                            Text("ENTERTAINMENT", color = Muted, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                        }
                        Spacer(Modifier.width(8.dp))
                        Row(
                            Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(9.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            listOf("INÍCIO", "FILMES", "SÉRIES", "TV", "MÚSICA", "PESQUISAR", "DEFINIÇÕES").forEach { destination ->
                                TopNavItem(destination, tab == destination) {
                                    tab = destination
                                    error = null
                                    when (destination) {
                                        "FILMES", "SÉRIES" -> loadCatalogs(destination)
                                        "TV" -> loadTvChannels()
                                        "PESQUISAR" -> { catalogs = emptyList(); globalSearch = "" }
                                    }
                                }
                            }
                        }
                        if (loading) {
                            Text("A CARREGAR", color = Accent, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                        }
                    }

                    Column(
                        Modifier.fillMaxWidth().weight(1f).verticalScroll(rememberScrollState()).padding(start = 56.dp, end = 56.dp, top = 30.dp, bottom = 58.dp),
                        verticalArrangement = Arrangement.spacedBy(22.dp)
                    ) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text("KM PLAY  /  ${tab}", color = Accent, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.4.sp)
                                Text(
                                    when (tab) {
                                        "INÍCIO" -> "Descobre algo incrível."
                                        "FILMES" -> "Filmes"
                                        "SÉRIES" -> "Séries"
                                        "TV" -> "Televisão em direto"
                                        "MÚSICA" -> "A tua música"
                                        else -> "Definições"
                                    },
                                    color = White,
                                    fontSize = 42.sp,
                                    fontWeight = FontWeight.Black
                                )
                            }
                            if (loading) Text("A CARREGAR", color = Accent, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        }

                        when (tab) {
                            "INÍCIO" -> {
                                Box(Modifier.fillMaxWidth().height(410.dp).shadow(30.dp, RoundedCornerShape(30.dp)).clip(RoundedCornerShape(30.dp)).background(Surface2)) {
                                    val hero = catalogs.firstOrNull { it.background.isNotBlank() } ?: catalogs.firstOrNull()
                                    val heroArtwork = hero?.background?.takeIf { it.isNotBlank() } ?: hero?.poster
                                    if (!heroArtwork.isNullOrBlank()) {
                                        AsyncImage(model = heroArtwork, contentDescription = hero?.name, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                                    }
                                    Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Ink.copy(alpha = .98f), Ink.copy(alpha = .70f), Ink.copy(alpha = .12f), Color.Transparent))))
                                    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Ink.copy(alpha = .18f), Ink.copy(alpha = .78f)))))
                                    Column(Modifier.align(Alignment.CenterStart).padding(start = 48.dp, top = 30.dp, bottom = 30.dp).widthIn(max = 660.dp), verticalArrangement = Arrangement.spacedBy(11.dp)) {
                                        Text(if (hero != null) "EM DESTAQUE  ·  KM PLAY" else "KM PLAY  ·  O TEU ENTRETENIMENTO", color = Accent, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                        Text(hero?.name ?: "Tudo o que gostas.\nNum só lugar.", color = White, fontSize = if (hero != null) 46.sp else 52.sp, fontWeight = FontWeight.Black, lineHeight = 44.sp, maxLines = 2)
                                        if (hero != null) {
                                            Text(listOfNotNull(hero.year.takeIf { it.isNotBlank() }, hero.genres.takeIf { it.isNotEmpty() }?.take(2)?.joinToString("  ·  ")).joinToString("  ·  "), color = Muted, fontSize = 12.sp, maxLines = 1)
                                            if (hero.description.isNotBlank()) Text(hero.description, color = White.copy(alpha = .86f), fontSize = 15.sp, maxLines = 2)
                                        } else {
                                            Text("Filmes  ·  Séries  ·  TV em direto  ·  Música", color = Muted, fontSize = 14.sp)
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                            if (hero != null) Button(onClick = { loadStreams(hero) }) { Text("▶  VER AGORA") }
                                            Button(onClick = { tab = "FILMES"; loadCatalogs("FILMES") }) { Text("Explorar filmes") }
                                            Button(onClick = { tab = "TV"; loadTvChannels() }) { Text("TV em direto") }
                                        }
                                    }
                                }
                                Text("ENTRA NO TEU UNIVERSO", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                    listOf("FILMES", "SÉRIES", "TV", "MÚSICA").forEach { item ->
                                        FocusSurface(Modifier.weight(1f).height(96.dp), onClick = {
                                            tab = item
                                            when (item) {
                                                "FILMES", "SÉRIES" -> loadCatalogs(item)
                                                "TV" -> loadTvChannels()
                                            }
                                        }) {
                                            Column(Modifier.fillMaxSize().padding(14.dp), verticalArrangement = Arrangement.Center) {
                                                Text(item, color = White, fontWeight = FontWeight.Bold)
                                                Text("ABRIR  ›", color = Accent, fontSize = 10.sp)
                                            }
                                        }
                                    }
                                }
                                catalogShelves.forEachIndexed { shelfIndex, shelf ->
                                    Text(shelf.title.uppercase(), color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                    LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                        items(shelf.items.take(18), key = { "home-shelf-${shelfIndex}-${it.type}-${it.id}" }) { item ->
                                            FocusSurface(Modifier.width(210.dp).height(314.dp), onClick = { loadStreams(item) }) {
                                                Box(Modifier.fillMaxSize()) {
                                                    AsyncImage(model = item.poster, contentDescription = item.name, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                                                    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Ink.copy(alpha = .97f)))))
                                                    Column(Modifier.align(Alignment.BottomStart).padding(13.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                        Text(item.name, color = White, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 2)
                                                        Text(item.year.ifBlank { shelf.source }, color = Muted, fontSize = 10.sp)
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                                if (catalogShelves.isEmpty() && catalogs.isNotEmpty()) {
                                    Text("FILMES PARA DESCOBRIR", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                    LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                        items(catalogs.take(16), key = { "home-${it.type}-${it.id}" }) { item ->
                                            FocusSurface(Modifier.width(188.dp).height(282.dp), onClick = { loadStreams(item) }) {
                                                Box(Modifier.fillMaxSize()) {
                                                    AsyncImage(model = item.poster, contentDescription = item.name, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                                                    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Ink.copy(alpha = .96f)))))
                                                    Column(Modifier.align(Alignment.BottomStart).padding(12.dp)) {
                                                        Text(item.name, color = White, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 2)
                                                        Text(item.year, color = Muted, fontSize = 10.sp)
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            "FILMES", "SÉRIES" -> {

                                val genres = listOf("Todos", "Ação", "Aventura", "Animação", "Comédia", "Crime", "Documentário", "Drama", "Fantasia", "Ficção científica", "Mistério", "Terror", "Thriller", "Romance", "Guerra", "Família", "Musical", "História", "Western")
                                LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    items(genres) { label ->
                                        FocusSurface(Modifier.height(40.dp).widthIn(min = 76.dp), selected = genre == label || (label == "Ação" && genre == "Action") || (label == "Aventura" && genre == "Adventure") || (label == "Animação" && genre == "Animation") || (label == "Comédia" && genre == "Comedy") || (label == "Documentário" && genre == "Documentary") || (label == "Fantasia" && genre == "Fantasy") || (label == "Ficção científica" && genre == "Sci-Fi") || (label == "Terror" && genre == "Horror"), onClick = {
                                            val apiGenre = when(label) {
                                                "Todos" -> ""
                                                "Ação" -> "Action"
                                                "Aventura" -> "Adventure"
                                                "Animação" -> "Animation"
                                                "Comédia" -> "Comedy"
                                                "Crime" -> "Crime"
                                                "Documentário" -> "Documentary"
                                                "Drama" -> "Drama"
                                                "Fantasia" -> "Fantasy"
                                                "Ficção científica" -> "Sci-Fi"
                                                "Terror" -> "Horror"
                                                "Mistério" -> "Mystery"
                                                "Guerra" -> "War"
                                                "Família" -> "Family"
                                                "Musical" -> "Music"
                                                "História" -> "History"
                                                "Western" -> "Western"
                                                "Thriller" -> "Thriller"
                                                "Romance" -> "Romance"
                                                else -> label
                                            }
                                            loadCatalogs(tab, apiGenre)
                                        }) {
                                            Box(Modifier.fillMaxSize().padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                                                Text(label, color = if (genre == label) White else Muted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                            }
                                        }
                                    }
                                }
                                val featuredTitle = catalogs.firstOrNull { it.background.isNotBlank() } ?: catalogs.firstOrNull()
                                if (featuredTitle != null) {
                                    Box(Modifier.fillMaxWidth().height(290.dp).shadow(24.dp, RoundedCornerShape(24.dp)).clip(RoundedCornerShape(24.dp)).background(Surface2)) {
                                        val backdrop = featuredTitle.background.ifBlank { featuredTitle.poster }
                                        AsyncImage(model = backdrop, contentDescription = null, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                                        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Ink.copy(alpha = .98f), Ink.copy(alpha = .76f), Color.Transparent))))
                                        Column(Modifier.align(Alignment.CenterStart).padding(24.dp).widthIn(max = 520.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Text(if (tab == "FILMES") "ESCOLHA DA KM PLAY" else "SÉRIE EM DESTAQUE", color = Accent, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                            Text(featuredTitle.name, color = White, fontSize = 30.sp, fontWeight = FontWeight.Black, maxLines = 2)
                                            Text(featuredTitle.year, color = Muted, fontSize = 12.sp)
                                            Text(featuredTitle.description, color = White.copy(alpha = .82f), fontSize = 12.sp, maxLines = 2)
                                            Button(onClick = { loadStreams(featuredTitle) }) { Text("▶  REPRODUZIR AGORA") }
                                        }
                                    }
                                }
                                if (catalogs.isEmpty() && !loading) Text("Ainda sem títulos para mostrar.", color = Muted)
                                if (providerShelves.isNotEmpty()) {
                                    Text("POR SERVIÇO DE STREAMING", color = Accent, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                    LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                                        item {
                                            FocusSurface(Modifier.height(42.dp).widthIn(min = 82.dp), selected = selectedProvider.isBlank(), onClick = { selectedProvider = "" }) {
                                                Box(Modifier.fillMaxSize().padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                                                    Text("Todos", color = White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                                }
                                            }
                                        }
                                        items(providerShelves, key = { "provider-${it.source}-${it.title}" }) { shelf ->
                                            FocusSurface(
                                                Modifier.height(42.dp).widthIn(min = 112.dp),
                                                selected = selectedProvider == shelf.title,
                                                onClick = { selectedProvider = shelf.title }
                                            ) {
                                                Box(Modifier.fillMaxSize().padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                                                    Text(shelf.title, color = White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                                }
                                            }
                                        }
                                    }
                                }
                                val visibleShelves = if (selectedProvider.isBlank()) catalogShelves else catalogShelves.filter { it.title == selectedProvider }
                                if (visibleShelves.isNotEmpty()) {
                                    visibleShelves.forEachIndexed { index, shelf ->
                                        Text(shelf.title.uppercase(), color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                        LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                            items(shelf.items, key = { "${shelf.source}-${shelf.title}-${it.type}-${it.id}" }) { item ->
                                                FocusSurface(Modifier.width(190.dp).height(282.dp), onClick = { loadStreams(item) }) {
                                                    Box(Modifier.fillMaxSize()) {
                                                        AsyncImage(model = item.poster, contentDescription = item.name, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                                                        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Ink.copy(alpha = .95f)))))
                                                        Column(Modifier.align(Alignment.BottomStart).padding(11.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                            Text(item.name, color = White, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 2)
                                                            Text(item.year, color = Muted, fontSize = 10.sp)
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                                val genreRows = catalogs.flatMap { item ->
                                    item.genres.map { it to item }
                                }.groupBy({ it.first }, { it.second })
                                    .filterValues { it.size >= 2 }
                                    .toList()
                                    .sortedBy { it.first }
                                if (genreRows.isNotEmpty() && selectedProvider.isBlank()) {
                                    Text("EXPLORAR POR CATEGORIA", color = Accent, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                    genreRows.forEach { (category, titles) ->
                                        Text(category.uppercase(), color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                        LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                            items(titles.distinctBy { it.id }, key = { "genre-${category}-${it.type}-${it.id}" }) { item ->
                                                FocusSurface(Modifier.width(168.dp).height(250.dp), onClick = { loadStreams(item) }) {
                                                    Box(Modifier.fillMaxSize()) {
                                                        AsyncImage(model = item.poster, contentDescription = item.name, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                                                        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Ink.copy(alpha = .96f)))))
                                                        Text(item.name, color = White, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.align(Alignment.BottomStart).padding(10.dp), maxLines = 2)
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            "TV" -> {
                                if (tvChannels.isNotEmpty()) {
                                    val featured = tvChannels.first()
                                    Box(Modifier.fillMaxWidth().height(238.dp).shadow(18.dp, RoundedCornerShape(24.dp)).clip(RoundedCornerShape(24.dp)).background(
                                        Brush.horizontalGradient(listOf(Color(0xFF202B42), Color(0xFF101722), Color(0xFF090D15)))
                                    )) {
                                        Row(Modifier.fillMaxSize().padding(28.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                                            if (featured.logo.isNotBlank()) AsyncImage(featured.logo, contentDescription = featured.name, modifier = Modifier.size(112.dp), contentScale = ContentScale.Fit)
                                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                                Text("KM PLAY  ·  EM DIRETO", color = Accent, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                                Text(featured.name, color = White, fontSize = 30.sp, fontWeight = FontWeight.Black)
                                                Text("Canais em direto · TV Portuguesa", color = Muted, fontSize = 14.sp)
                                                Button(onClick = { playTvChannel(featured) }) { Text("▶  VER AGORA") }
                                            }
                                        }
                                    }
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                    InputField(tvQuery, { tvQuery = it }, "Pesquisar canais em direto", Modifier.weight(1f))
                                    Button(onClick = { loadTvChannels() }) { Text("Atualizar") }
                                }
                                val tvCategories = listOf("TODOS", "FAVORITOS", "RECENTES") + tvChannels.map { it.group }.distinct()
                                LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    items(tvCategories.distinct()) { category ->
                                        FocusSurface(Modifier.height(38.dp).widthIn(min = 88.dp), selected = tvCategory == category, onClick = { tvCategory = category }) {
                                            Box(Modifier.fillMaxSize().padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                                                Text(category.uppercase(), color = White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                            }
                                        }
                                    }
                                }
                                val filteredTvChannels = tvChannels.filter { channel ->
                                    val matchesQuery = tvQuery.isBlank() || channel.name.contains(tvQuery, true)
                                    val matchesCategory = when (tvCategory) {
                                        "TODOS" -> true
                                        "FAVORITOS" -> channel.id in tvFavorites
                                        "RECENTES" -> channel.id in tvRecentIds
                                        else -> channel.group == tvCategory
                                    }
                                    matchesQuery && matchesCategory
                                }.sortedBy { channel -> tvRecentIds.indexOf(channel.id).let { if (it < 0) Int.MAX_VALUE else it } }
                                if (tvChannels.isEmpty() && !loading) Text("Carrega os canais do addon TV Portuguesa para começar.", color = Muted)
                                if (tvCategory == "FAVORITOS" && filteredTvChannels.isEmpty()) Text("Ainda não tens canais favoritos. Usa o coração num canal para o guardar.", color = Muted, fontSize = 12.sp)
                                if (tvCategory == "RECENTES" && filteredTvChannels.isEmpty()) Text("Os canais que abrires aparecem aqui.", color = Muted, fontSize = 12.sp)
                                val groups = filteredTvChannels.groupBy { it.group }.toList()
                                groups.forEach { (group, channels) ->
                                    Text(group.uppercase(), color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                    LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                        items(channels, key = { it.id }) { channel ->
                                            FocusSurface(Modifier.width(190.dp).height(132.dp), onClick = { playTvChannel(channel) }) {
                                                Column(Modifier.fillMaxSize().padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                                        if (channel.logo.isNotBlank()) AsyncImage(channel.logo, contentDescription = channel.name, modifier = Modifier.size(48.dp), contentScale = ContentScale.Fit)
                                                        Spacer(Modifier.weight(1f))
                                                        Button(onClick = { toggleTvFavorite(channel) }) { Text(if (channel.id in tvFavorites) "♥" else "♡") }
                                                    }
                                                    Text(channel.name, color = White, fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                                                    Text("VER EM DIRETO  ›", color = Accent, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                                                }
                                            }
                                        }
                                    }
                                }
                            }


                            "PESQUISAR" -> {
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                    InputField(globalSearch, { globalSearch = it }, "Pesquisar filmes e séries", Modifier.weight(1f))
                                    Button(onClick = { searchAll(globalSearch) }) { Text("Pesquisar") }
                                }
                                if (catalogs.isNotEmpty()) {
                                    Text("RESULTADOS", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                    LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                        items(catalogs, key = { it.id }) { item ->
                                            FocusSurface(Modifier.width(176.dp).height(264.dp), onClick = { loadStreams(item) }) {
                                                Column(Modifier.fillMaxSize()) {
                                                    AsyncImage(item.poster, item.name, Modifier.fillMaxWidth().weight(1f), contentScale = ContentScale.Crop)
                                                    Text(item.name, color = White, fontSize = 12.sp, modifier = Modifier.padding(8.dp), maxLines = 2)
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            "MÚSICA" -> {
                                Text("A TUA MÚSICA", color = Accent, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                    InputField(musicSearch, { musicSearch = it }, "Pesquisar canções, álbuns ou artistas no Yuma", Modifier.weight(1f))
                                    Button(onClick = {
                                        when (musicSection) {
                                            "ÁLBUNS" -> searchYumaCollections("album")
                                            "ARTISTAS" -> searchYumaCollections("artist")
                                            else -> { musicSection = "CANÇÕES"; searchYuma() }
                                        }
                                    }) { Text("Pesquisar") }
                                }
                                LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    items(listOf("DESTAQUES", "CANÇÕES", "ÁLBUNS", "ARTISTAS", "FAVORITOS", "PLAYLISTS")) { section ->
                                        FocusSurface(Modifier.height(40.dp).widthIn(min = 96.dp), selected = musicSection == section, onClick = {
                                            musicSection = section
                                            if (section == "FAVORITOS") musicFavorites = musicLibrary.tracks(MusicLibraryStore.FAVORITES)
                                            if (section == "PLAYLISTS") selectMusicPlaylist(selectedPlaylistName)
                                            if (section == "ÁLBUNS" || section == "ARTISTAS") searchYumaCollections(if (section == "ÁLBUNS") "album" else "artist")
                                        }) {
                                            Box(Modifier.fillMaxSize().padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                                                Text(section, color = White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                            }
                                        }
                                    }
                                }
                                if (musicSection == "PLAYLISTS") {
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                        InputField(newPlaylistName, { newPlaylistName = it }, "Nome da nova playlist", Modifier.weight(1f))
                                        Button(onClick = { createMusicPlaylist() }) { Text("Criar") }
                                    }
                                    LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        items(playlistNames) { name ->
                                            FocusSurface(Modifier.height(38.dp).widthIn(min = 100.dp), selected = selectedPlaylistName == name, onClick = { selectMusicPlaylist(name) }) {
                                                Box(Modifier.fillMaxSize().padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                                                    Text(name, color = White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                                }
                                            }
                                        }
                                    }
                                }

                                if (musicSection == "ÁLBUNS" || musicSection == "ARTISTAS") {
                                    Text(if (musicSection == "ÁLBUNS") "ÁLBUNS ENCONTRADOS" else "ARTISTAS ENCONTRADOS",
                                        color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                    if (yumaCollections.isEmpty() && !loading) {
                                        Text("Pesquisa para descobrir resultados.", color = Muted, fontSize = 12.sp)
                                    }
                                    LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                        items(yumaCollections, key = { it.browseId }) { item ->
                                            FocusSurface(Modifier.width(184.dp).height(250.dp), onClick = {
                                                musicSearch = item.title
                                                musicSection = "CANÇÕES"
                                                searchYuma()
                                            }) {
                                                Column(Modifier.fillMaxSize().padding(10.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                                                    AsyncImage(model = item.artworkUrl, contentDescription = item.title,
                                                        modifier = Modifier.fillMaxWidth().height(154.dp).clip(RoundedCornerShape(12.dp)), contentScale = ContentScale.Crop)
                                                    Text(item.title, color = White, fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 2)
                                                    Text(item.subtitle, color = Muted, fontSize = 10.sp, maxLines = 2)
                                                    Text("PESQUISAR FAIXAS RELACIONADAS  ›", color = Accent, fontSize = 8.sp, fontWeight = FontWeight.Bold)
                                                }
                                            }
                                        }
                                    }
                                }
                                val visibleMusicTracks = when (musicSection) {
                                    "FAVORITOS" -> musicFavorites
                                    "PLAYLISTS" -> playlistTracks
                                    "ÁLBUNS", "ARTISTAS" -> emptyList()
                                    else -> yumaTracks
                                }
                                Text(
                                    when (musicSection) {
                                        "FAVORITOS" -> "AS TUAS CANÇÕES FAVORITAS"
                                        "PLAYLISTS" -> selectedPlaylistName.uppercase()
                                        "CANÇÕES" -> "RESULTADOS · CANÇÕES"
                                        else -> "DESTAQUES E DESCOBERTA"
                                    },
                                    color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp
                                )
                                if (visibleMusicTracks.isEmpty() && !loading) {
                                    Text(
                                        when (musicSection) {
                                            "FAVORITOS" -> "Ainda não guardaste músicas favoritas. Pesquisa e toca no coração para guardar."
                                            "PLAYLISTS" -> "Esta playlist está vazia. Pesquisa músicas e adiciona-as à tua lista."
                                            else -> "Pesquisa uma canção ou artista para começar a ouvir."
                                        },
                                        color = Muted, fontSize = 12.sp
                                    )
                                }
                                if (musicSection != "ÁLBUNS" && musicSection != "ARTISTAS") LazyRow(modifier = Modifier.focusGroup(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                    itemsIndexed(items = visibleMusicTracks, key = { _, track: YumaTrack -> track.videoId }) { index: Int, track: YumaTrack ->
                                        FocusSurface(Modifier.width(202.dp).height(284.dp), onClick = { playYuma(track, visibleMusicTracks, index) }) {
                                            Column(Modifier.fillMaxSize().padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                                AsyncImage(
                                                    model = track.artworkUrl,
                                                    contentDescription = track.title,
                                                    modifier = Modifier.fillMaxWidth().height(132.dp).clip(RoundedCornerShape(12.dp)),
                                                    contentScale = ContentScale.Crop
                                                )
                                                Text(track.title, color = White, fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 2)
                                                Text(track.artist, color = Muted, fontSize = 10.sp, maxLines = 1)
                                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                    Button(onClick = { toggleMusicFavorite(track) }, modifier = Modifier.weight(1f)) {
                                                        Text(if (musicFavorites.any { it.videoId == track.videoId }) "♥" else "♡")
                                                    }
                                                    Button(onClick = { addMusicToPlaylist(track) }, modifier = Modifier.weight(1f)) { Text("+ Lista") }
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            else -> {
                                Text("LEGENDAS · OPENSUBTITLES", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                        InputField(subtitleApiKey, { subtitleApiKey = it }, "Chave API OpenSubtitles", Modifier.fillMaxWidth())
                        Button(onClick = { prefs.edit().putString("opensubtitles_key", subtitleApiKey.trim()).apply(); error = "Chave OpenSubtitles guardada neste dispositivo." }) { Text("Guardar chave de legendas") }
                        Text("A pesquisa prioriza português e português do Brasil.", color = Muted, fontSize = 11.sp)
                        Text("FONTES DA KM PLAY", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                Text("ADDONS CONFIGURADOS", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                addons.forEach { addon ->
                                    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Column(Modifier.weight(1f)) {
                                            Text(addon.name, color = White, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                                            Text(addon.manifestUrl, color = Muted, fontSize = 9.sp, maxLines = 1)
                                        }
                                        Text("ADICIONADO", color = Accent, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                                Button(onClick = {
                                    runCatching {
                                        context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, Uri.parse("https://hd.plavio.site/configure")))
                                    }.onFailure { error = "Não foi possível abrir a configuração do PlavioHD." }
                                }) { Text("Configurar PlavioHD") }
                                Text("Para importar addons que já tens no Nuvio ou Stremio, cola aqui o respetivo URL manifest.json e valida. A app não consegue ler automaticamente os dados privados dessas outras aplicações. Plugins exclusivos do Nuvio não são addons Stremio e exigem o runtime original.", color = Muted, fontSize = 11.sp)
                                Text("Filmes e séries · PlavioHD + PlavioMeta", color = White, fontWeight = FontWeight.Bold)
                                Text("OpenSubtitles v3 está instalado automaticamente para legendas PT / PT-BR. Cinemeta funciona como catálogo de reserva.", color = Muted, fontSize = 11.sp)
                                InputField(addonUrl, { addonUrl = it }, "URL do manifesto PlavioHD configurado", Modifier.fillMaxWidth())
                                Button(onClick = {
                                    scope.launch {
                                        loading = true
                                        try {
                                            val manifest = withContext(Dispatchers.IO) { addonClient.manifest(addonUrl) }
                                            addons = (addons.filterNot { it.manifestUrl == addonUrl } + AddonConfig(manifest.name, addonUrl))
                                                .distinctBy { it.manifestUrl }
                                            prefs.edit()
                                                .putString("addon_url", addonUrl)
                                                .putString("installed_addons", addons.joinToString("\n") { "${it.name}|${it.manifestUrl}" })
                                                .apply()
                                            error = "Addon validado e adicionado: ${manifest.name}"
                                        } catch (e: Exception) {
                                            error = e.message ?: "Addon inválido."
                                        } finally {
                                            loading = false
                                        }
                                    }
                                }) { Text("Validar Plavio") }
                                Text("Televisão · TV Portuguesa", color = White, fontWeight = FontWeight.Bold)
                                Text("Integrada diretamente na secção TV.", color = Muted)
                                Text("Música · Yuma", color = White, fontWeight = FontWeight.Bold)
                                Text("Pesquisa e reprodução através do Yuma.", color = Muted)
                                Text("A reprodução depende da disponibilidade e dos direitos de acesso de cada fonte.", color = Muted, fontSize = 11.sp)
                            }
                        }

                        error?.let {
                            Text(it, color = Color(0xFFFF9696), fontSize = 12.sp)
                        }
                    }
                }
            } else {
                Box(Modifier.fillMaxSize().background(Color.Black)) {
                    val httpFactory = remember(playerHeaders) {
                        DefaultHttpDataSource.Factory()
                            .setConnectTimeoutMs(12_000)
                            .setReadTimeoutMs(25_000)
                            .setAllowCrossProtocolRedirects(true)
                            .setDefaultRequestProperties(playerHeaders)
                    }
                    val cacheFactory = remember(httpFactory) {
                        CacheDataSource.Factory()
                            .setCache(mediaCache)
                            .setUpstreamDataSourceFactory(httpFactory)
                            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
                    }
                    val mediaSourceFactory = remember(cacheFactory) {
                        DefaultMediaSourceFactory(context).setDataSourceFactory(cacheFactory)
                    }
                    AndroidView(
                        factory = { ctx -> PlayerView(ctx).apply { this.player = player; useController = true; keepScreenOn = true } },
                        modifier = Modifier.fillMaxSize()
                    )
                    LaunchedEffect(playerUrl, mediaSourceFactory) {
                        val uri = playerUrl ?: return@LaunchedEffect
                        val mediaItem = PlayerMediaItem.Builder()
                            .setUri(uri)
                            .apply {
                                val subtitle = subtitleUrl
                                if (!subtitle.isNullOrBlank()) {
                                    setSubtitleConfigurations(listOf(
                                        PlayerMediaItem.SubtitleConfiguration.Builder(Uri.parse(subtitle))
                                            .setMimeType(if (subtitle.substringBefore('?').endsWith(".vtt", true)) MimeTypes.TEXT_VTT else MimeTypes.APPLICATION_SUBRIP)
                                            .setLanguage("pt")
                                            .setSelectionFlags(C.SELECTION_FLAG_DEFAULT)
                                            .build()
                                    ))
                                }
                            }
                            .build()
                        player.setMediaSource(mediaSourceFactory.createMediaSource(mediaItem))
                        player.prepare()
                        player.playWhenReady = true
                    }
                    Column(Modifier.align(Alignment.TopStart).padding(22.dp)) {
                        Text("A REPRODUZIR", color = Accent, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        Text(nowPlayingTitle, color = White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    }
                    if (isMusicPlayback) {
                        Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().background(Ink.copy(alpha = .92f)).padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            val currentTrack = musicQueue.getOrNull(musicQueueIndex)
                            Text("A FILA YUMA  ·  ${musicQueueIndex + 1}/${musicQueue.size}", color = Accent, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                            Text(if (musicShuffle) "Reprodução aleatória ativa" else if (musicRepeat) "Repetição da faixa ativa" else "Reprodução sequencial", color = Muted, fontSize = 10.sp)
                            Text(currentTrack?.let { "${it.title} · ${it.artist}" } ?: nowPlayingTitle, color = White, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Button(onClick = { musicShuffle = !musicShuffle }) { Text(if (musicShuffle) "Aleatório: ON" else "Aleatório") }
                                Button(onClick = { playPreviousYuma() }, enabled = musicQueue.isNotEmpty()) { Text("Anterior") }
                                Button(onClick = {
                                    if (player.isPlaying) {
                                        player.pause()
                                        musicPaused = true
                                    } else {
                                        player.play()
                                        musicPaused = false
                                    }
                                }) { Text(if (musicPaused) "Retomar" else "Pausar") }
                                Button(onClick = { playNextYuma() }, enabled = musicQueue.isNotEmpty()) { Text("Seguinte") }
                                Button(onClick = { musicRepeat = !musicRepeat }) { Text(if (musicRepeat) "Repetir: ON" else "Repetir") }
                            }
                            LazyRow(modifier = Modifier.fillMaxWidth().focusGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                itemsIndexed(items = musicQueue, key = { _, track -> track.videoId }) { index, track ->
                                    FocusSurface(
                                        Modifier.width(190.dp).height(52.dp),
                                        selected = index == musicQueueIndex,
                                        onClick = { playYumaAt(index) }
                                    ) {
                                        Column(Modifier.fillMaxSize().padding(horizontal = 10.dp, vertical = 6.dp), verticalArrangement = Arrangement.Center) {
                                            Text(track.title, color = White, fontSize = 10.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                                            Text(track.artist, color = Muted, fontSize = 9.sp, maxLines = 1)
                                        }
                                    }
                                }
                            }
                        }
                    }
                    Button(
                        onClick = { player.pause(); playerUrl = null; playerHeaders = emptyMap(); isMusicPlayback = false; musicPaused = false },
                        modifier = Modifier.align(Alignment.TopEnd).padding(20.dp)
                    ) { Text("Fechar") }
                }
            }

            if (selectedMedia != null) {
                AlertDialog(
                    onDismissRequest = { selectedMedia = null; streams = emptyList() },
                    title = { Text(selectedMedia?.name ?: "Escolher fonte") },
                    text = {
                        Column(
                            modifier = Modifier.widthIn(max = 680.dp).heightIn(max = 560.dp).verticalScroll(rememberScrollState()),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            val item = selectedMedia
                            if (item != null && item.poster.isNotBlank()) {
                                AsyncImage(
                                    model = item.background.ifBlank { item.poster },
                                    contentDescription = item.name,
                                    modifier = Modifier.fillMaxWidth().height(150.dp).clip(RoundedCornerShape(12.dp)),
                                    contentScale = ContentScale.Crop
                                )
                            }
                            if (item != null) {
                                Text(item.name, color = White, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                                Text(
                                    listOfNotNull(item.year.takeIf { it.isNotBlank() }, item.genres.takeIf { it.isNotEmpty() }?.joinToString(" · "))
                                        .joinToString("  ·  "),
                                    color = Accent,
                                    fontSize = 11.sp
                                )
                                if (item.description.isNotBlank()) Text(item.description, color = Muted, fontSize = 12.sp)
                            }
                            if (loading) Text("A procurar streams…")
                            if (item != null && item.type != "series") {
                                Button(onClick = { fetchStreamsFor(item) }, enabled = !loading) {
                                    Text("▶  PROCURAR FONTES E REPRODUZIR")
                                }
                            }
                            Button(onClick = {
                                val item = selectedMedia
                                if (item != null) scope.launch {
                                    try {
                                        addonSubtitleResults = withContext(Dispatchers.IO) {
                                            addons.filter { it.enabled }.flatMap { addon ->
                                                runCatching {
                                                    val manifest = addonClient.manifest(addon.manifestUrl)
                                                    if ("subtitles" in manifest.resources) addonClient.subtitles(addon, item) else emptyList()
                                                }.getOrDefault(emptyList())
                                            }.filter { isPortugueseSubtitle(it.lang) }.distinctBy { it.url }
                                        }
                                        if (addonSubtitleResults.isEmpty()) error = "O OpenSubtitles não encontrou legendas para este título."
                                    } catch (e: Exception) { error = e.message ?: "Falha ao procurar legendas nos addons." }
                                }
                            }) { Text("Procurar legendas · OpenSubtitles") }
                            addonSubtitleResults.forEach { subtitle ->
                                Button(onClick = {
                                    subtitleUrl = subtitle.url
                                    error = "Legenda selecionada: ${subtitle.lang}"
                                }) { Text("${subtitle.lang.uppercase()} · ${subtitle.label}") }
                            }
                            Button(onClick = {
                                val item = selectedMedia
                                if (item != null && subtitleApiKey.isNotBlank()) scope.launch {
                                    try {
                                        subtitleResults = withContext(Dispatchers.IO) {
                                            subtitlesClient.search(subtitleApiKey, item.id, item.name)
                                        }
                                        if (subtitleResults.isEmpty()) error = "Não foram encontradas legendas adicionais."
                                    } catch (e: Exception) { error = e.message ?: "Falha na pesquisa OpenSubtitles API." }
                                }
                            }, enabled = subtitleApiKey.isNotBlank()) { Text("Pesquisa API OpenSubtitles (opcional)") }
                            subtitleResults.forEach { subtitle ->
                                Button(onClick = {
                                    scope.launch {
                                        try {
                                            subtitleUrl = withContext(Dispatchers.IO) {
                                                subtitlesClient.downloadUrl(subtitleApiKey, subtitle.fileId)
                                            }
                                            error = "Legenda selecionada: ${subtitle.language} · ${subtitle.release}"
                                        } catch (e: Exception) { error = e.message ?: "Não foi possível descarregar a legenda." }
                                    }
                                }) { Text("PT · ${subtitle.release.ifBlank { "Legenda" }}") }
                            }
                            if (item != null && item.type == "series" && item.videos.isNotEmpty()) {
                                Text("ESCOLHE A TEMPORADA E O EPISÓDIO", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                item.videos.sortedWith(compareBy<MediaVideo> { it.season }.thenBy { it.episode }).forEach { episode ->
                                    Button(onClick = { loadEpisodeStreams(item, episode) }) {
                                        Text("T${episode.season.toString().padStart(2, '0')} E${episode.episode.toString().padStart(2, '0')}  ·  ${episode.title}")
                                    }
                                }
                            }
                            streams.forEach { stream ->
                                Button(onClick = {
                                    nowPlayingTitle = selectedMedia?.name ?: stream.title
                                    playerHeaders = stream.headers
                                    subtitleUrl = stream.subtitles.firstOrNull { it.lang.startsWith("pt", true) }?.url
                                    playerUrl = stream.url
                                    selectedMedia = null
                                }) { Text("▶  PLAY  ·  ${stream.name}  ·  ${stream.title}") }
                            }
                            error?.let { Text(it, color = Color.Red) }
                        }
                    },
                    confirmButton = {
                        Button(onClick = { selectedMedia = null; streams = emptyList() }) { Text("Fechar") }
                    }
                )
            }
        }
    }
}
