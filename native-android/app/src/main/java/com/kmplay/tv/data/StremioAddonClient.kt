package com.kmplay.tv.data

import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

/**
 * Stremio-compatible addon client.
 * Addons are independent capabilities: catalog, metadata, streams and subtitles.
 * Stream quality is capped at 1080p when the addon identifies a higher resolution.
 */
class StremioAddonClient {
    private val http = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    private fun manifestUrl(raw: String): String {
        val value = raw.trim()
        require(value.isNotBlank()) { "Indica o endereço do addon." }
        val withScheme = if (value.startsWith("https://") || value.startsWith("http://")) value else "https://$value"
        val parsed = withScheme.toHttpUrlOrNull() ?: error("URL de addon inválido.")
        val path = parsed.encodedPath.trimEnd('/')
        val manifestPath = if (path.endsWith("/manifest.json") || path == "manifest.json") path else "$path/manifest.json"
        return parsed.newBuilder().encodedPath(manifestPath).build().toString()
    }

    private fun baseAndQuery(raw: String): Pair<String, String> {
        val parsed = manifestUrl(raw).toHttpUrlOrNull() ?: error("URL de addon inválido.")
        val path = parsed.encodedPath.removeSuffix("/manifest.json").trimEnd('/')
        val query = parsed.encodedQuery?.let { "?$it" } ?: ""
        return parsed.newBuilder().encodedPath(path.ifBlank { "/" }).query(null).fragment(null).build().toString().trimEnd('/') to query
    }

    private fun endpoint(raw: String, path: String): String {
        val (base, query) = baseAndQuery(raw)
        return "$base/$path.json$query"
    }

    private fun getJson(url: String): JSONObject {
        val request = Request.Builder()
            .url(url)
            .header("User-Agent", "KMPlay/2.0 Android")
            .header("Accept", "application/json")
            .build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) error("HTTP ${response.code} ao contactar o addon.")
            return JSONObject(response.body?.string().orEmpty())
        }
    }

    private fun JSONArray?.strings(): List<String> = buildList {
        val array = this@strings ?: return@buildList
        for (i in 0 until array.length()) {
            val value = array.opt(i)
            when (value) {
                is JSONObject -> value.optString("name").takeIf { it.isNotBlank() }?.let(::add)
                else -> value?.toString()?.takeIf { it.isNotBlank() }?.let(::add)
            }
        }
    }

    fun normalizeManifestUrl(raw: String): String = manifestUrl(raw)

    fun manifest(rawUrl: String): AddonManifest {
        val url = manifestUrl(rawUrl)
        val json = getJson(url)
        val catalogsJson = json.optJSONArray("catalogs")
        val catalogs = buildList {
            if (catalogsJson != null) for (i in 0 until catalogsJson.length()) {
                val item = catalogsJson.optJSONObject(i) ?: continue
                val extras = item.optJSONArray("extra").strings()
                add(CatalogRef(
                    type = item.optString("type"),
                    id = item.optString("id"),
                    name = item.optString("name", item.optString("id")),
                    extra = extras
                ))
            }
        }
        val hints = json.optJSONObject("behaviorHints")
        return AddonManifest(
            id = json.optString("id", url),
            name = json.optString("name", url),
            description = json.optString("description"),
            version = json.optString("version"),
            logo = json.optString("logo"),
            types = json.optJSONArray("types").strings(),
            resources = json.optJSONArray("resources").strings(),
            catalogs = catalogs,
            configurable = hints?.optBoolean("configurable", false) ?: false
        )
    }

    fun catalog(
        addon: AddonConfig,
        type: String,
        id: String,
        extra: Map<String, String> = emptyMap()
    ): List<MediaItem> {
        val suffix = extra.entries.joinToString("/") { (key, value) ->
            "$key=${URLEncoder.encode(value, Charsets.UTF_8.name())}"
        }
        val route = "catalog/$type/${UriPath.encode(id)}" + if (suffix.isBlank()) "" else "/$suffix"
        val json = getJson(endpoint(addon.manifestUrl, route))
        val metas = json.optJSONArray("metas") ?: json.optJSONObject("metas")?.optJSONArray("metas")
        return buildList {
            if (metas != null) for (i in 0 until metas.length()) {
                val item = metas.optJSONObject(i) ?: continue
                val itemId = item.optString("id")
                if (itemId.isBlank()) continue
                add(MediaItem(
                    id = itemId,
                    type = item.optString("type", type),
                    name = item.optString("name", "Sem título"),
                    poster = item.optString("poster"),
                    background = item.optString("background"),
                    description = item.optString("description"),
                    year = item.optString("releaseInfo", item.optString("year")),
                    addonUrl = addon.manifestUrl,
                    genres = item.optJSONArray("genres").strings()
                ))
            }
        }
    }

    fun metadata(addon: AddonConfig, item: MediaItem): MediaItem? {
        val json = getJson(endpoint(addon.manifestUrl, "meta/${item.type}/${UriPath.encode(item.id)}"))
        val meta = json.optJSONObject("meta") ?: return null
        val videos = buildList {
            val array = meta.optJSONArray("videos") ?: return@buildList
            for (i in 0 until array.length()) {
                val video = array.optJSONObject(i) ?: continue
                val videoId = video.optString("id")
                if (videoId.isBlank()) continue
                add(MediaVideo(
                    id = videoId,
                    title = video.optString("title", video.optString("name", "Episódio")),
                    season = video.optInt("season", 0),
                    episode = video.optInt("episode", 0),
                    overview = video.optString("overview", video.optString("description")),
                    thumbnail = video.optString("thumbnail", video.optString("poster")),
                    released = video.optString("released"),
                    runtime = video.optString("runtime")
                ))
            }
        }
        return item.copy(
            name = meta.optString("name", item.name),
            poster = meta.optString("poster", item.poster),
            background = meta.optString("background", item.background),
            description = meta.optString("description", item.description),
            year = meta.optString("releaseInfo", item.year),
            videos = videos,
            genres = meta.optJSONArray("genres").strings().ifEmpty { item.genres }
        )
    }

    fun streams(addon: AddonConfig, item: MediaItem): List<StreamItem> {
        val route = "stream/${item.type}/${UriPath.encode(item.id)}"
        val json = getJson(endpoint(addon.manifestUrl, route))
        val rootSubtitles = parseSubtitles(json.optJSONArray("subtitles"))
        val streams = json.optJSONArray("streams") ?: return emptyList()
        return buildList {
            for (i in 0 until streams.length()) {
                val stream = streams.optJSONObject(i) ?: continue
                val url = stream.optString("url")
                if (url.isBlank()) continue
                val name = stream.optString("name", "Fonte")
                val title = stream.optString("title", stream.optString("description", name))
                val qualityText = "$name $title ${stream.optString("description")}"
                // Explicit UHD/4K sources are excluded; unknown labels remain available.
                if (Regex("(?i)(2160p|4320p|\\b4k\\b|\\buhd\\b|8k)").containsMatchIn(qualityText)) continue
                val headers = linkedMapOf<String, String>()
                val hints = stream.optJSONObject("behaviorHints")
                    ?.optJSONObject("proxyHeaders")?.optJSONObject("request")
                if (hints != null) {
                    val keys = hints.keys()
                    while (keys.hasNext()) {
                        val key = keys.next()
                        val value = hints.optString(key)
                        if (value.isNotBlank()) headers[key] = value
                    }
                }
                val explicitHeaders = stream.optJSONObject("headers")
                if (explicitHeaders != null) {
                    val keys = explicitHeaders.keys()
                    while (keys.hasNext()) {
                        val key = keys.next()
                        val value = explicitHeaders.optString(key)
                        if (value.isNotBlank()) headers[key] = value
                    }
                }
                val streamSubs = parseSubtitles(stream.optJSONArray("subtitles"))
                add(StreamItem(
                    name = name,
                    title = title,
                    url = url,
                    description = stream.optString("description"),
                    subtitles = (streamSubs + rootSubtitles).distinctBy { it.url },
                    headers = headers
                ))
            }
        }
    }

    fun subtitles(addon: AddonConfig, item: MediaItem): List<SubtitleItem> {
        val route = "subtitles/${item.type}/${UriPath.encode(item.id)}"
        return parseSubtitles(getJson(endpoint(addon.manifestUrl, route)).optJSONArray("subtitles"))
    }

    private fun parseSubtitles(array: JSONArray?): List<SubtitleItem> = buildList {
        if (array != null) for (i in 0 until array.length()) {
            val sub = array.optJSONObject(i) ?: continue
            val url = sub.optString("url")
            if (!url.startsWith("http://") && !url.startsWith("https://")) continue
            val lang = sub.optString("lang", "und")
            add(SubtitleItem(sub.optString("id", url), url, lang, sub.optString("label", lang)))
        }
    }
}

/** Encodes Stremio resource identifiers as a single URL path segment. */
private object UriPath {
    fun encode(value: String): String = java.net.URLEncoder.encode(value, Charsets.UTF_8.name())
        .replace("+", "%20")
}
