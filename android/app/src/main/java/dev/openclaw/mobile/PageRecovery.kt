package dev.openclaw.mobile

/** Only retry the original GET, never arbitrary in-page navigations or submissions. */
internal class PageRecovery {
    private val delays = longArrayOf(2000, 5000, 12000)
    private var entry: String? = null
    private var pending = false
    var attempts = 0
        private set

    fun start(url: String) { entry = url; attempts = 0; pending = false }
    fun stop() { entry = null; pending = false }
    fun failure(uri: String?, transient: Boolean) {
        pending = transient && entry != null && uri == entry && attempts < delays.size
        if (!pending) stop()
    }
    fun delay(): Long? = if (pending) delays.getOrNull(attempts) else null
    fun take(active: Boolean): String? {
        if (!active || !pending) return null
        pending = false
        attempts++
        return entry
    }
}
