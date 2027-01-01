package dev.openclaw.mobile

import org.junit.Assert.*
import org.junit.Test

class MicrophonePolicyTest {
    @Test fun onlyAnIsolatedMicrophoneRequestIsAllowed() {
        assertTrue(MicrophonePolicy.onlyRecord(arrayOf("android.permission.RECORD_AUDIO")))
        assertFalse(MicrophonePolicy.onlyRecord(arrayOf("android.permission.RECORD_AUDIO", "android.permission.CAMERA")))
        assertFalse(MicrophonePolicy.onlyRecord(null))
        assertFalse(MicrophonePolicy.onlyRecord(emptyArray()))
    }

    @Test fun requireBothTopPageAndRequesterToMatch() {
        val site = GatewayPolicy.normalize("https://chat.example:443/")
        val chat = "https://chat.example/chat"
        assertTrue(MicrophonePolicy.trusted(site, chat, site.origin))
        for (other in listOf(null, "https://chat.example.evil", "https://chat.example:8443", "http://chat.example", "about:blank")) {
            assertFalse(MicrophonePolicy.trusted(site, chat, other))
            assertFalse(MicrophonePolicy.trusted(site, other, chat))
        }
    }

    @Test fun doNotTreatCleartextLanAsSecure() {
        val local = GatewayPolicy.normalize("http://192.168.1.1:18789/")
        assertFalse(MicrophonePolicy.trusted(local, local.url, local.url))
        val loopback = GatewayPolicy.normalize("http://localhost:18789/")
        assertTrue(MicrophonePolicy.trusted(loopback, loopback.url, loopback.url))
    }
}
