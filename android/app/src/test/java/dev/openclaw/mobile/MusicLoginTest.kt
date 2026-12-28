package dev.openclaw.mobile

import org.junit.Assert.*
import org.junit.Test

class MusicLoginTest {
    @Test fun updatedSessionReplacesOldValues() {
        assertEquals("id=2; token=a=b", MusicLogin.merge("id=1; old=x", "id=2; old=; token=a=b"))
    }
    @Test fun acceptOnlyMusicSession() {
        assertEquals("", MusicLogin.websiteSession("X_MUSIC_U=x; __csrf=abc"))
        assertEquals("MUSIC_U=a=b; __csrf=c", MusicLogin.websiteSession("other=a; MUSIC_U=a=b; __csrf=c"))
        assertEquals("", MusicLogin.websiteSession("MUSIC_U=a\r\nb"))
    }
    @Test fun challengeIsNotAnInvalidSmsCode() {
        assertTrue(MusicLogin.failure(8821).contains("安全验证"))
        assertFalse(MusicLogin.failure(8821).contains("验证码错误"))
    }
}
