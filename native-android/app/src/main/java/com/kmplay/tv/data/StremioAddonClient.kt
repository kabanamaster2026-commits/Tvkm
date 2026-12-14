package com.kmplay.tv.data

import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class StremioAddonClient {
    private val http = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private fun getJson(url: String): JSONObject {
        require(url.startsWith("https://") || url.startsWith("http://")) { "URL inválido" }
        val request = Request.Builder().url(url).header("User-Agent", "KMPlay/1.0 Android").build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) error("HTTP ${response.code} ao contactar o addon")
            return JSONObject(response.body?.string().orEmpty())
        }
    }

    fun normalizeManifestUrl(raw: String): String {
        val value = raw.trim().trimEnd('/')
        require(value.isNotBlank()) { "Indica o endereço do addon." }
        return if (value.endsWith("/manifest.json")) value else "$value/manifest.json"
    }

    fun manifest(rawUrl: String): AddonManifest {
        val url = normalizeManifestUrl(rawUrl)
        val json = getJson(url)
        val resources = json.optJSONArray("resources")
        val resourceNames = buildList {
            if (resources != null) for (i in 0 until resources.length()) {
                val item = resources.opt(i)
                add(if (item is JSONObject) item.optString("name") else item.toString())
            }
        }
        val types = json.optJSONArray("types")
        val supportedTypes = buildList {
            if (types != null) for (i in 0 until types.length()) add(types.optString(i))
        }
        val catalogsJson = json.optJSONArray("catalogs")
        val catalogs = buildList {
            if (catalogsJson != null) for (i in 0 until catalogsJson.length()) {
                val item = catalogsJson.optJSONObject(i) ?: continue
                add(CatalogRef(item.optString("type"), item.optString("id"), item.optString("name", item.optString("id"))))
            }
        }
        return AddonManifest(
            id = json.optString("id", url),
            name = json.optString("name", url),
            description = json.optString("description"),
            types = supportedTypes,
            resources = resourceNames,
            catalogs = catalogs
        )
    }

    fun catalog(addon: AddonConfig, type: String, id: String, extra: Map<String, String> = emptyMap()): List<MediaItem> {
        val base = normalizeManifestUrl(addon.manifestUrl).removeSuffix("/manifest.json")
        val suffix = if (extra.isEmpty()) "" else "/" + extra.entries.joinToString("&") { (key, value) ->
            "$key=${URLEncoder.encode(value, Charsets.UTF_8.name())}"
        }
        val json = getJson("$base/catalog/$type/$id$suffix.json")
        val metas = json.optJSONObject("metas")?.optJSONArray("metas") ?: json.optJSONArray("metas")
        return buildList {
            if (metas != null) for (i in 0 until metas.length()) {
                val item = metas.optJSONObject(i) ?: continue
                add(MediaItem(
                    id = item.optString("id"),
                    type = item.optString("type", type),
                    name = item.optString("name", "Sem título"),
                    poster = item.optString("poster"),
                    background = item.optString("background"),
                    description = item.optString("description"),
                    year = item.optString("year"),
                    addonUrl = addon.manifestUrl
                ))
            }
        }
    }

    fun streams(addon: AddonConfig, item: MediaItem): List<StreamItem> {
        val base = normalizeManifestUrl(addon.manifestUrl).removeSuffix("/manifest.json")
        val encoded = URLEncoder.encode(item.id, Charsets.UTF_8.name())
        val json = getJson("$base/stream/${item.type}/$encoded.json")
        val streams = json.optJSONArray("streams") ?: return emptyList()
        return buildList {
            for (i in 0 until streams.length()) {
                val stream = streams.optJSONObject(i) ?: continue
                val url = stream.optString("url")
                if (url.isBlank()) continue
                val subtitlesJson = stream.optJSONArray("subtitles")
                val subtitles = buildList {
                    if (subtitlesJson != null) for (j in 0 until subtitlesJson.length()) {
                        val sub = subtitlesJson.optJSONObject(j) ?: continue
                        add(SubtitleItem(sub.optString("id"), sub.optString("url"), sub.optString("lang"), sub.optString("lang")))
                    }
                }
                add(StreamItem(
                    name = stream.optString("name", "Fonte"),
                    title = stream.optString("title", stream.optString("name", "Reproduzir")),
                    url = url,
                    description = stream.optString("description"),
                    subtitles = subtitles
                ))
            }
        }
    }
}
