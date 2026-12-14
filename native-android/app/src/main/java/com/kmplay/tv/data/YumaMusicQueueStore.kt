/*
 * Adapted from YumaPlayer queue and persistent playback-state design.
 * Copyright (C) 2026 MuwMix and contributors.
 * This file is distributed under GNU GPL version 3.0 or later.
 * See LICENSE-GPL-3.0.txt and THIRD_PARTY_NOTICES.md.
 */
package com.kmplay.tv.data

import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * Small native adapter for Yuma's queue model. Keeps an ordered queue and
 * current index on device; expiring stream URLs are deliberately never saved.
 */
class YumaMusicQueueStore(private val preferences: SharedPreferences) {
    data class Snapshot(val tracks: List<YumaTrack>, val currentIndex: Int)

    fun load(): Snapshot {
        val raw = preferences.getString(KEY_QUEUE, "[]") ?: "[]"
        val tracks = runCatching { JSONArray(raw) }.getOrNull()?.let { array ->
            (0 until array.length()).mapNotNull { i ->
                runCatching {
                    val item = array.getJSONObject(i)
                    YumaTrack(
                        videoId = item.getString("videoId"),
                        title = item.optString("title"),
                        artist = item.optString("artist"),
                        duration = item.optString("duration"),
                        artworkUrl = item.optString("artworkUrl")
                    )
                }.getOrNull()
            }
        }.orEmpty()
        val index = preferences.getInt(KEY_INDEX, 0).coerceIn(0, (tracks.size - 1).coerceAtLeast(0))
        return Snapshot(tracks, index)
    }

    fun save(tracks: List<YumaTrack>, currentIndex: Int) {
        val array = JSONArray()
        tracks.forEach { track ->
            array.put(JSONObject()
                .put("videoId", track.videoId)
                .put("title", track.title)
                .put("artist", track.artist)
                .put("duration", track.duration)
                .put("artworkUrl", track.artworkUrl))
        }
        preferences.edit()
            .putString(KEY_QUEUE, array.toString())
            .putInt(KEY_INDEX, currentIndex.coerceIn(0, (tracks.size - 1).coerceAtLeast(0)))
            .apply()
    }

    companion object {
        private const val KEY_QUEUE = "yuma_music_queue"
        private const val KEY_INDEX = "yuma_music_queue_index"
    }
}
