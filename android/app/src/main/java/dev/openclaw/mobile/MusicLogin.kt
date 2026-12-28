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

    fun failure(code: Int) = when (code) {
        8821 -> "网易云要求安全验证（8821），请点下方官方网页登录，选择手机号登录。"
        503 -> "验证码错误或已失效，请核对最新短信"
        else -> "短信请求未通过（返回码 $code），可尝试官方网页登录或扫码"
    }
}
