package dev.openclaw.mobile

import org.junit.Assert.*
import org.junit.Test

class PageRecoveryTest {
    private val url = "https://example.org/chat"
    @Test fun boundedAndForegroundOnly() {
        val r = PageRecovery()
        r.start(url)
        for (delay in listOf(2000L, 5000L, 12000L)) {
            r.failure(url, true)
            assertEquals(delay, r.delay()!!)
            assertNull(r.take(false))
            assertEquals(url, r.take(true))
            assertNull(r.take(true))
        }
        r.failure(url, true)
        assertNull(r.delay())
        assertNull(r.take(true))
    }
    @Test fun neverReplayOtherNavigationOrPermanentError() {
        val r = PageRecovery()
        for (uri in listOf(null, url, "$url/other", "https://other.org/")) {
            r.start(url)
            r.failure(uri, uri != url)
            assertNull(r.take(true))
        }
        r.start(url)
        r.failure(url, true)
        r.stop()
        assertNull(r.take(true))
        r.failure(url, true)
        assertNull(r.delay())
    }
}
