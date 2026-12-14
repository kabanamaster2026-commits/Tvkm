package com.kmplay.tv.data

import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.net.URLEncoder
import java.text.Normalizer
import java.util.concurrent.TimeUnit

/**
 * Carrega primeiro apenas o catálogo; resolve o stream só quando o utilizador
 * escolhe um canal, para a grelha aparecer rapidamente mesmo com muitos canais.
 */
class TvPortuguesaClient {
    private val http = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    private fun getJson(url: String): JSONObject {
        val request = Request.Builder().url(url)
            .header("User-Agent", "KMPlay/1.0 Android").build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) error("TV Portuguesa respondeu HTTP ${response.code}")
            return JSONObject(response.body?.string().orEmpty())
        }
    }

    fun channels(): List<TvChannel> {
        val catalog = getJson("${SourceEndpoints.TV_PORTUGUESA_LIVE}/catalog/tv/tv-pt.json")
        val metas = catalog.optJSONArray("metas") ?: return emptyList()
        return buildList {
            for (index in 0 until metas.length()) {
                val meta = metas.optJSONObject(index) ?: continue
                val id = meta.optString("id")
                if (id.isBlank()) continue
                val original = meta.optString("name", "Canal").trim()
                // Remove diacríticos antes de comparar nomes (ex.: África -> AFRICA).
                val normalized = Normalizer.normalize(original.uppercase(), Normalizer.Form.NFD)
                    .replace(Regex("\\p{Mn}+"), "")
                    .replace("HD", "")
                    .replace(Regex("[^A-Z0-9 ]"), " ")
                    .replace(Regex("\\s+"), " ")
                    .trim()
                val display = when {
                    normalized == "RTP1" -> "RTP 1"
                    normalized == "RTP2" -> "RTP 2"
                    normalized == "V" || normalized == "V MAIS" -> "V+ TVI"
                    normalized.contains("CNN") && normalized.contains("PORTUGAL") -> "CNN Portugal"
                    normalized == "CNN" -> "CNN Portugal"
                    normalized.contains("TVI") -> when {
                        normalized.contains("FICCAO") -> "TVI Ficção"
                        normalized.contains("REALITY") -> "TVI Reality"
                        normalized.contains("INTERNACIONAL") -> "TVI Internacional"
                        else -> "TVI"
                    }
                    else -> original
                }
                // Logos verificados no repositório público LITUATUI/M3UPT.
                // Os nomes dos ficheiros são sensíveis a maiúsculas/minúsculas.
                val logoByChannel = mapOf(
                    "TVI" to "TVI.pt.png",
                    "CNN Portugal" to "CNNPortugal.pt.png",
                    "TVI Internacional" to "TVIInternacional.pt.png",
                    "TVI África" to "TVIAfrica.pt.png",
                    "TVI Ficção" to "TVIFiccao.pt.png",
                    "TVI Reality" to "TVIReality.pt.png",
                    "V+ TVI" to "VPlusTVI.pt.png"
                )
                val officialLogoFallback = logoByChannel[display]?.let { fileName ->
                    "https://raw.githubusercontent.com/LITUATUI/M3UPT/main/logos/$fileName"
                }.orEmpty()
                // Preferir o logótipo oficial conhecido; o poster do catálogo pode ser genérico.
                val poster = officialLogoFallback.ifBlank { meta.optString("poster") }
                val genres = meta.optJSONArray("genres")
                val group = if (genres != null && genres.length() > 0) {
                    "${genres.optString(0)} · TV Portuguesa"
                } else "TV Portuguesa"
                add(TvChannel(id, display, poster, group))
            }
        }
    }

    fun resolve(channel: TvChannel): PlaylistItem {
        val encoded = URLEncoder.encode(channel.id, Charsets.UTF_8.name())
        val payload = getJson("${SourceEndpoints.TV_PORTUGUESA_LIVE}/stream/tv/$encoded.json")
        val streams = payload.optJSONArray("streams") ?: error("Não há stream disponível para ${channel.name}.")
        val stream = (0 until streams.length()).asSequence()
            .mapNotNull { streams.optJSONObject(it) }
            .firstOrNull { it.optString("url").startsWith("https://") }
            ?: error("Não foi encontrada uma fonte compatível para ${channel.name}.")

        val requestHeaders = stream.optJSONObject("behaviorHints")
            ?.optJSONObject("proxyHeaders")?.optJSONObject("request")
        val headers = buildMap {
            requestHeaders?.keys()?.forEach { key ->
                val value = requestHeaders.optString(key)
                if (key.isNotBlank() && value.isNotBlank()) put(key, value)
            }
        }
        return PlaylistItem(
            name = channel.name,
            url = stream.optString("url"),
            logo = channel.logo,
            group = channel.group,
            kind = "tv",
            headers = headers
        )
    }
}
