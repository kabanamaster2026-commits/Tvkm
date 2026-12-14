package com.kmplay.tv.data

data class AddonConfig(val name: String, val manifestUrl: String, val enabled: Boolean = true)
data class AddonManifest(
    val id: String,
    val name: String,
    val description: String = "",
    val types: List<String> = emptyList(),
    val resources: List<String> = emptyList(),
    val catalogs: List<CatalogRef> = emptyList()
)
data class CatalogRef(val type: String, val id: String, val name: String)
data class MediaItem(
    val id: String,
    val type: String,
    val name: String,
    val poster: String = "",
    val background: String = "",
    val description: String = "",
    val year: String = "",
    val addonUrl: String = ""
)
data class StreamItem(
    val name: String,
    val title: String,
    val url: String,
    val description: String = "",
    val subtitles: List<SubtitleItem> = emptyList()
)
data class SubtitleItem(val id: String, val url: String, val lang: String, val label: String)
data class PlaylistItem(
    val name: String,
    val url: String,
    val logo: String = "",
    val group: String = "",
    val kind: String = "tv",
    val headers: Map<String, String> = emptyMap()
)

data class TvChannel(
    val id: String,
    val name: String,
    val logo: String = "",
    val group: String = "TV Portuguesa"
)
