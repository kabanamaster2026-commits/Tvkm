package com.kmplay.tv.data

import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * Biblioteca pessoal offline da KM Play. Guarda metadados das faixas localmente;
 * os URLs de áudio nunca são persistidos porque são temporários.
 */
class MusicLibraryStore(private val preferences: SharedPreferences) {
    fun playlistNames(): List<String> =
        (preferences.getStringSet(KEY_PLAYLISTS, setOf("A minha playlist")) ?: emptySet())
            .toList().sorted()

    fun createPlaylist(name: String): List<String> {
        val clean = name.trim()
        if (clean.isBlank()) return playlistNames()
        val names = (playlistNames() + clean).distinct()
        preferences.edit().putStringSet(KEY_PLAYLISTS, names.toSet()).apply()
        return names
    }

    fun tracks(key: String): List<YumaTrack> {
        val array = runCatching { JSONArray(preferences.getString(key, "[]") ?: "[]") }.getOrNull()
            ?: return emptyList()
        return (0 until array.length()).mapNotNull { index ->
            runCatching {
                val item = array.getJSONObject(index)
                YumaTrack(
                    videoId = item.getString("videoId"),
                    title = item.optString("title"),
                    artist = item.optString("artist"),
                    duration = item.optString("duration"),
                    artworkUrl = item.optString("artworkUrl")
                )
            }.getOrNull()
        }
    }

    fun saveTracks(key: String, tracks: List<YumaTrack>) {
        val array = JSONArray()
        tracks.forEach { track ->
            array.put(JSONObject()
                .put("videoId", track.videoId)
                .put("title", track.title)
                .put("artist", track.artist)
                .put("duration", track.duration)
                .put("artworkUrl", track.artworkUrl))
        }
        preferences.edit().putString(key, array.toString()).apply()
    }

    companion object {
        const val FAVORITES = "music_favorites"
        fun playlistKey(name: String) = "music_playlist:$name"
        private const val KEY_PLAYLISTS = "music_playlist_names"
    }
}
