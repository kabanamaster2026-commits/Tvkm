package com.kmplay.tv.data

import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

/**
 * Cliente nativo do catálogo TV Portuguesa (Stremio).
 * Obtém os canais do catálogo oficial do addon e resolve o stream no momento
 * em que a lista é carregada, preservando os headers publicados pelo addon.
 */
class TvPortuguesaClient {
    private val http = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    private fun getJson(url: String): JSONObject {
        val request = Request.Builder()
            .url(url)
            .header("User-Agent", "KMPlay/1.0 Android")
            .build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) error("TV Portuguesa respondeu HTTP ${response.code}")
            return JSONObject(response.body?.string().orEmpty())
        }
    }

    fun channels(): List<PlaylistItem> {
        val catalog = getJson("${SourceEndpoints.TV_PORTUGUESA_LIVE}/catalog/tv/tv-pt.json")
        val metas = catalog.optJSONArray("metas") ?: return emptyList()
        val result = mutableListOf<PlaylistItem>()

        for (index in 0 until metas.length()) {
            val meta = metas.optJSONObject(index) ?: continue
            val id = meta.optString("id")
            if (id.isBlank()) continue

            runCatching {
                val encodedId = URLEncoder.encode(id, Charsets.UTF_8.name())
                val payload = getJson("${SourceEndpoints.TV_PORTUGUESA_LIVE}/stream/tv/$encodedId.json")
                val streams = payload.optJSONArray("streams") ?: return@runCatching
                val stream = (0 until streams.length())
                    .asSequence()
                    .mapNotNull { streams.optJSONObject(it) }
                    .firstOrNull { it.optString("url").startsWith("https://") }
                    ?: return@runCatching

                val url = stream.optString("url")
                val requestHeaders = stream
                    .optJSONObject("behaviorHints")
                    ?.optJSONObject("proxyHeaders")
                    ?.optJSONObject("request")

                val headers = buildMap {
                    requestHeaders?.keys()?.forEach { key ->
                        val value = requestHeaders.optString(key)
                        if (key.isNotBlank() && value.isNotBlank()) put(key, value)
                    }
                }

                val originalName = meta.optString("name", "Canal")
                val displayName = when (originalName) {
                    "RTP1" -> "RTP 1"
                    "RTP2" -> "RTP 2"
                    "V+" -> "V+ TVI"
                    else -> originalName
                }
                val genres = meta.optJSONArray("genres")
                val group = if (genres != null && genres.length() > 0) {
                    "${genres.optString(0)} · TV Portuguesa"
                } else {
                    "TV Portuguesa"
                }

                result += PlaylistItem(
                    name = displayName,
                    url = url,
                    logo = meta.optString("poster"),
                    group = group,
                    kind = "tv",
                    headers = headers
                )
            }
        }
        return result
    }
}
