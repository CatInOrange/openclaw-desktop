package dev.openclaw.mobile

import org.junit.Assert.*
import org.junit.Test

class MusicPolicyTest {
    @Test fun verifyAmbiguousWritesWithoutRepeatingThem() {
        assertTrue(MusicPolicy.synced(true, 200) { error("unexpected read") })
        assertTrue(MusicPolicy.synced(true, 500) { true })
        assertTrue(MusicPolicy.synced(false, null) { false })
        assertFalse(MusicPolicy.synced(false, 400) { null })
        assertFalse(MusicPolicy.synced(true, 400) { false })
    }
    @Test fun onlyCurrentUninterruptedTrackAdvances() {
        assertTrue(MusicPolicy.advance(true, true, 1, 1, 2, 2))
        assertFalse(MusicPolicy.advance(true, false, 1, 1, 2, 2))
        assertFalse(MusicPolicy.advance(true, true, 1, 2, 2, 2))
        assertFalse(MusicPolicy.advance(true, true, 1, 1, 2, 3))
        assertFalse(MusicPolicy.advance(false, true, 1, 1, 2, 2))
    }

    @org.junit.Test fun heartFields() {
        for (liked in listOf(true, false)) {
            org.junit.Assert.assertEquals(mapOf("trackId" to "4000000000", "like" to liked.toString(),
                "time" to "3", "csrf_token" to "token"), MusicPolicy.heartForm(4000000000L, liked, "token"))
        }
        org.junit.Assert.assertTrue(runCatching { MusicPolicy.heartForm(1L, true, " ") }.isFailure)
    }
}
