package com.kmplay.tv.data

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class YumaTrack(
    val videoId: String,
    val title: String,
    val artist: String,
    val duration: String,
    val artworkUrl: String
)

data class YumaBrowseItem(val browseId: String, val title: String, val subtitle: String, val artworkUrl: String)

class YumaMusicClient {
    private val http = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    private fun post(endpoint: String, payload: JSONObject): JSONObject {
        val body = payload.toString().toRequestBody(jsonType)
        val request = Request.Builder()
            .url("${SourceEndpoints.YUMA_INNERTUBE}/$endpoint?prettyPrint=false")
            .post(body)
            .header("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36")
            .header("Origin", "https://music.youtube.com")
            .header("Referer", "https://music.youtube.com/")
            .build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) error("Yuma respondeu HTTP ${response.code}")
            return JSONObject(response.body?.string().orEmpty())
        }
    }

    private fun context(clientName: String, version: String): JSONObject =
        JSONObject().put("client", JSONObject()
            .put("clientName", clientName)
            .put("clientVersion", version)
            .put("hl", "pt")
            .put("gl", "PT"))

    fun search(query: String): List<YumaTrack> {
        val payload = JSONObject()
            .put("query", query)
            .put("params", "EgWKAQIIAWoMEAMQBBAJEAoQBRAV")
            .put("context", context("WEB_REMIX", "1.20241202.01.00"))
        val response = post("search", payload)
        val tracks = mutableListOf<YumaTrack>()
        val seen = mutableSetOf<String>()

        fun textAt(value: JSONObject?): String {
            val runs = value?.optJSONArray("runs") ?: return ""
            return (0 until runs.length()).mapNotNull { runs.optJSONObject(it)?.optString("text") }
                .joinToString("").trim()
        }

        fun walk(value: Any?) {
            if (tracks.size >= 35 || value == null) return
            when (value) {
                is JSONArray -> for (i in 0 until value.length()) walk(value.opt(i))
                is JSONObject -> {
                    val renderer = value.optJSONObject("musicResponsiveListItemRenderer")
                    if (renderer != null) {
                        val videoId = renderer.optJSONObject("playlistItemData")?.optString("videoId").orEmpty()
                        val columns = renderer.optJSONArray("flexColumns")
                        fun column(index: Int): String {
                            val col = columns?.optJSONObject(index)
                                ?.optJSONObject("musicResponsiveListItemFlexColumnRenderer")
                                ?.optJSONObject("text")
                            return textAt(col)
                        }
                        val title = column(0)
                        val metadata = column(1)
                        if (videoId.matches(Regex("[A-Za-z0-9_-]{11}")) && title.isNotBlank() && seen.add(videoId)) {
                            val parts = metadata.split(" • ").map(String::trim).filter(String::isNotBlank)
                            val thumbnailList = renderer.optJSONObject("thumbnail")
                                ?.optJSONObject("musicThumbnailRenderer")
                                ?.optJSONObject("thumbnail")
                                ?.optJSONArray("thumbnails")
                            val artwork = thumbnailList?.optJSONObject((thumbnailList.length() - 1).coerceAtLeast(0))
                                ?.optString("url").orEmpty()
                            tracks += YumaTrack(
                                videoId = videoId,
                                title = title,
                                artist = parts.firstOrNull().orEmpty().ifBlank { "Artista" },
                                duration = parts.lastOrNull { it.matches(Regex("\\d{1,2}:\\d{2}")) }.orEmpty(),
                                artworkUrl = artwork.replace(Regex("=w\\d+-h\\d+"), "=w600-h600")
                            )
                        }
                    }
                    val keys = value.keys()
                    while (keys.hasNext()) walk(value.opt(keys.next()))
                }
            }
        }
        walk(response)
        return tracks
    }

    fun searchCollections(query: String, kind: String): List<YumaBrowseItem> {
        require(kind == "album" || kind == "artist") { "Tipo de pesquisa inválido." }
        val params = if (kind == "album") "EgWKAQIYAWoKEAkQChAFEAMQBA%3D%3D" else "EgWKAQIgAWoKEAkQChAFEAMQBA%3D%3D"
        val payload = JSONObject().put("query", query).put("params", params)
            .put("context", context("WEB_REMIX", "1.20241202.01.00"))
        val response = post("search", payload)
        val results = mutableListOf<YumaBrowseItem>()
        val seen = mutableSetOf<String>()
        fun runsText(value: JSONObject?): String {
            val runs = value?.optJSONArray("runs") ?: return value?.optString("simpleText").orEmpty()
            return (0 until runs.length()).mapNotNull { runs.optJSONObject(it)?.optString("text") }.joinToString("").trim()
        }
        fun walk(value: Any?) {
            if (results.size >= 30 || value == null) return
            when (value) {
                is JSONArray -> for (i in 0 until value.length()) walk(value.opt(i))
                is JSONObject -> {
                    val renderer = value.optJSONObject("musicTwoRowItemRenderer")
                    if (renderer != null) {
                        val title = runsText(renderer.optJSONObject("title"))
                        val subtitle = runsText(renderer.optJSONObject("subtitle"))
                        val browseId = renderer.optJSONObject("navigationEndpoint")?.optJSONObject("browseEndpoint")?.optString("browseId").orEmpty()
                        val thumbs = renderer.optJSONObject("thumbnailRenderer")?.optJSONObject("musicThumbnailRenderer")?.optJSONObject("thumbnail")?.optJSONArray("thumbnails")
                        val artwork = thumbs?.optJSONObject((thumbs.length() - 1).coerceAtLeast(0))?.optString("url").orEmpty()
                            .replace(Regex("=w\\d+-h\\d+"), "=w600-h600")
                        if (browseId.isNotBlank() && title.isNotBlank() && seen.add(browseId)) results += YumaBrowseItem(browseId, title, subtitle, artwork)
                    }
                    val keys = value.keys()
                    while (keys.hasNext()) walk(value.opt(keys.next()))
                }
            }
        }
        walk(response)
        return results
    }

    /**
     * Resolve o URL de áudio publicado pelo player do YouTube Music.
     * O endereço devolvido é temporário e pode expirar; resolve novamente em cada reprodução.
     */
    fun resolveAudio(videoId: String): String {
        require(videoId.matches(Regex("[A-Za-z0-9_-]{11}"))) { "ID de música inválido." }
        val payload = JSONObject()
            .put("videoId", videoId)
            .put("contentCheckOk", true)
            .put("racyCheckOk", true)
            .put("context", context("ANDROID_MUSIC", "7.29.52").put("client",
                context("ANDROID_MUSIC", "7.29.52").getJSONObject("client")
                    .put("osName", "Android").put("osVersion", "14")))
        val request = Request.Builder()
            .url("${SourceEndpoints.YUMA_PLAYER}?prettyPrint=false")
            .post(payload.toString().toRequestBody(jsonType))
            .header("User-Agent", "com.google.android.apps.youtube.music/7.29.52 (Linux; U; Android 14)")
            .build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) error("Yuma Player respondeu HTTP ${response.code}")
            val data = JSONObject(response.body?.string().orEmpty())
            val status = data.optJSONObject("playabilityStatus")?.optString("status")
            if (status != "OK") error("Esta faixa não está disponível para reprodução direta.")
            val formats = data.optJSONObject("streamingData")?.optJSONArray("adaptiveFormats")
                ?: error("Yuma não devolveu formatos de áudio.")
            val candidates = (0 until formats.length()).mapNotNull { formats.optJSONObject(it) }
                .filter { it.optString("mimeType").startsWith("audio/") && it.optString("url").startsWith("https://") }
                .sortedByDescending { it.optInt("bitrate") }
            return candidates.firstOrNull()?.optString("url")
                ?.takeIf(String::isNotBlank)
                ?: error("Yuma não devolveu um URL de áudio compatível.")
        }
    }
}
