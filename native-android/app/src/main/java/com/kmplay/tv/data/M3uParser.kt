package com.kmplay.tv.data

object M3uParser {
    fun parse(text: String): List<PlaylistItem> {
        var name = ""
        var logo = ""
        var group = ""
        var kind = "tv"
        val result = mutableListOf<PlaylistItem>()
        text.lineSequence().map(String::trim).forEach { line ->
            when {
                line.startsWith("#EXTINF", ignoreCase = true) -> {
                    name = line.substringAfterLast(',').trim().ifBlank { "Canal sem nome" }
                    logo = Regex("""tvg-logo=["']([^"']+)["']""", RegexOption.IGNORE_CASE)
                        .find(line)?.groupValues?.getOrNull(1).orEmpty()
                    group = Regex("""group-title=["']([^"']+)["']""", RegexOption.IGNORE_CASE)
                        .find(line)?.groupValues?.getOrNull(1).orEmpty()
                    kind = if (group.contains("radio", true) || group.contains("music", true)) "radio" else "tv"
                }
                line.startsWith("#EXTGRP:", true) -> group = line.substringAfter(':').trim()
                line.startsWith("#") || line.isBlank() -> Unit
                line.startsWith("http://") || line.startsWith("https://") -> {
                    val audio = line.substringBefore('?').substringAfterLast('.').lowercase() in setOf("mp3", "aac", "m4a", "ogg", "opus", "flac")
                    result += PlaylistItem(name.ifBlank { line.substringAfterLast('/') }, line, logo, group, if (audio) "radio" else kind)
                    name = ""; logo = ""; group = ""; kind = "tv"
                }
            }
        }
        return result
    }
}
