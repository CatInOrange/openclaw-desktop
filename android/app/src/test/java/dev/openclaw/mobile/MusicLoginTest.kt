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
    @Test fun allowOfficialMobileRedirectOnlyOverHttps() {
        val url = java.net.URI(MusicLogin.mobileLogin)
        assertTrue(MusicLogin.allowed(url.scheme, url.host, url.port))
        assertFalse(MusicLogin.allowed("http", url.host, -1))
        assertFalse(MusicLogin.allowed("https", "y.music.163.com.invalid", -1))
        assertFalse(MusicLogin.allowed("https", url.host, 8443))
    }
    @Test fun distinguishSendAndSubmit() {
        assertTrue(MusicLogin.failure(503, true).startsWith("发送短信"))
        assertFalse(MusicLogin.failure(503, true).contains("最新验证码"))
        assertTrue(MusicLogin.failure(400).startsWith("验证码登录（返回码 400）"))
    }
}
