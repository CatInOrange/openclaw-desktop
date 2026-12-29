package dev.openclaw.mobile

internal object MusicPolicy {
    fun heartForm(id: Long, liked: Boolean, csrf: String?): Map<String, String> {
        require(!csrf.isNullOrBlank()) { "缺少登录校验信息，请重新登录" }
        return mapOf("trackId" to id.toString(), "like" to liked.toString(), "time" to "3", "csrf_token" to csrf.trim())
    }

    fun synced(desired: Boolean, code: Int?, read: () -> Boolean?): Boolean =
        code == 200 || read() == desired

    fun advance(active: Boolean, playing: Boolean, token: Long, current: Long, epoch: Long, latest: Long) =
        active && playing && token == current && epoch == latest
}
