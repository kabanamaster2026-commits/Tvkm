/*
 * Adapted from Plavio's Live-screen library behavior (favorites and recents).
 * Copyright (c) 2026 Najam aka KotlinJS5. MIT License.
 * See THIRD_PARTY_NOTICES.md.
 */
package com.kmplay.tv.data

import android.content.SharedPreferences

/** Device-local favorites and recently opened live channels. */
class TvChannelLibrary(private val preferences: SharedPreferences) {
    fun favorites(): Set<String> = preferences.getStringSet(KEY_FAVORITES, emptySet())?.toSet().orEmpty()
    fun recents(): List<String> = preferences.getString(KEY_RECENTS, "").orEmpty()
        .split('|').filter(String::isNotBlank)

    fun toggleFavorite(channelId: String): Set<String> {
        val updated = favorites().toMutableSet().apply {
            if (!add(channelId)) remove(channelId)
        }
        preferences.edit().putStringSet(KEY_FAVORITES, updated).apply()
        return updated
    }

    fun recordRecent(channelId: String) {
        val updated = (listOf(channelId) + recents().filterNot { it == channelId }).take(20)
        preferences.edit().putString(KEY_RECENTS, updated.joinToString("|")).apply()
    }

    companion object {
        private const val KEY_FAVORITES = "tv_favorite_channels"
        private const val KEY_RECENTS = "tv_recent_channels"
    }
}
