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
}
