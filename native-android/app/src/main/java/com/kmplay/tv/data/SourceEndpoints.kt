package com.kmplay.tv.data

/**
 * Public addon manifests used by KM Play.
 * PlavioHD may require a configured manifest URL from its official configure page.
 */
object SourceEndpoints {
    const val PLAVIO = "https://hd.plavio.site"
    const val PLAVIO_META = "https://plaviometa.vercel.app/manifest.json"
    const val OPEN_SUBTITLES = "https://opensubtitles-v3.strem.io/manifest.json"
    const val CINEMETA = "https://v3-cinemeta.strem.io"
    const val TV_PORTUGUESA = "https://tvs-de-portugal.fly.dev/portuguesa"
    const val TV_PORTUGUESA_LIVE = "https://tvs-de-portugal.fly.dev/tv"
    const val YUMA_INNERTUBE = "https://music.youtube.com/youtubei/v1"
    const val YUMA_PLAYER = "https://www.youtube.com/youtubei/v1/player"
    const val MAX_VIDEO_HEIGHT = 1080
}
