package com.kmplay.tv.data

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

data class OpenSubtitle(
    val fileId: Long,
    val language: String,
    val release: String,
    val downloadCount: Int
)

class OpenSubtitlesClient {
    private val http = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    fun search(apiKey: String, imdbId: String, title: String): List<OpenSubtitle> {
        require(apiKey.isNotBlank()) { "Configura a chave API do OpenSubtitles nas definições." }
        val numericImdb = imdbId.removePrefix("tt").takeIf { it.isNotBlank() && it.all(Char::isDigit) }\n        val query = if (numericImdb != null) "imdb_id=$numericImdb" else "query=${URLEncoder.encode(title, "UTF-8")}"
        val url = "https://api.opensubtitles.com/api/v1/subtitles?$query&languages=pt,pt-br"
        val request = Request.Builder().url(url)
            .header("Api-Key", apiKey.trim())
            .header("User-Agent", "KMPlay v1.0")
            .header("Accept", "application/json")
            .build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) error("OpenSubtitles HTTP ${response.code}. Verifica a chave API.")
            val data = JSONObject(response.body?.string().orEmpty()).optJSONArray("data") ?: return emptyList()
            return buildList {
                for (i in 0 until data.length()) {
                    val attrs = data.optJSONObject(i)?.optJSONObject("attributes") ?: continue
                    val files = attrs.optJSONArray("files") ?: continue
                    val file = files.optJSONObject(0) ?: continue
                    val id = file.optLong("file_id")
                    if (id > 0) add(OpenSubtitle(
                        id,
                        attrs.optString("language"),
                        attrs.optString("release"),
                        attrs.optInt("download_count")
                    ))
                }
            }.sortedByDescending { it.downloadCount }
        }
    }

    fun downloadUrl(apiKey: String, fileId: Long): String {
        val body = JSONObject().put("file_id", fileId).toString()
            .toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url("https://api.opensubtitles.com/api/v1/download")
            .header("Api-Key", apiKey.trim())
            .header("User-Agent", "KMPlay v1.0")
            .post(body).build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) error("Falha ao obter legenda (HTTP ${response.code}).")
            return JSONObject(response.body?.string().orEmpty()).optString("link")
                .takeIf { it.startsWith("https://") } ?: error("OpenSubtitles não devolveu o ficheiro.")
        }
    }
}
