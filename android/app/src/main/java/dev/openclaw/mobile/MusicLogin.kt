package dev.openclaw.mobile

internal object MusicLogin {
    fun merge(vararg headers: String): String {
        val values = linkedMapOf<String, String>()
        for (header in headers) for (item in header.split(';')) {
            val name = item.substringBefore('=').trim()
            val value = item.substringAfter('=', "").trim()
            if (!name.matches(Regex("[A-Za-z0-9_.-]+")) || value.any { it.code !in 33..126 }) continue
            if (value.isEmpty()) values.remove(name) else values[name] = value
        }
        return values.entries.joinToString("; ") { it.key + "=" + it.value }
    }

    fun websiteSession(raw: String): String {
        val items = merge(raw).split("; ").filter { it.substringBefore('=') in setOf("MUSIC_U", "__csrf", "NMTID") }
        return if (items.any { it.startsWith("MUSIC_U=") }) items.joinToString("; ") else ""
    }

    const val mobileLogin = "https://y.music.163.com/m/login"
    private val hosts = setOf("music.163.com", "y.music.163.com", "login.163.com",
        "passport.163.com", "qa-yyy.igame.163.com")
    fun allowed(scheme: String?, host: String?, port: Int) =
        scheme == "https" && host in hosts && port in setOf(-1, 443)

    fun failure(code: Int, sending: Boolean = false): String {
        val stage = if (sending) "发送短信" else "验证码登录"
        val reason = when {
            code == 8821 -> "网易云要求安全验证，请尝试官方网页登录"
            code == 503 && !sending -> "请核对最新验证码是否有效"
            code == 429 -> "请求过于频繁，请稍后再试"
            else -> "网易云未通过请求，可尝试官方网页登录或扫码"
        }
        return "$stage（返回码 $code）：$reason"
    }
}
