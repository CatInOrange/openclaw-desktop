package dev.openclaw.mobile

internal object MusicPolicy {
    fun synced(desired: Boolean, code: Int?, read: () -> Boolean?): Boolean =
        code == 200 || read() == desired

    fun advance(active: Boolean, playing: Boolean, token: Long, current: Long, epoch: Long, latest: Long) =
        active && playing && token == current && epoch == latest
}
