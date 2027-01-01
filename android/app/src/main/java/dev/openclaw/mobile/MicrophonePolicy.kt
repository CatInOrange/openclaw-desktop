package dev.openclaw.mobile

internal object MicrophonePolicy {
    const val RECORD = "android.permission.RECORD_AUDIO"

    fun onlyRecord(permissions: Array<out String>?) = permissions?.singleOrNull() == RECORD

    fun trusted(address: GatewayPolicy.Address?, page: String?, requester: String?): Boolean {
        if (address == null || page == null || requester == null) return false
        if (address.cleartext && address.host !in setOf("localhost", "127.0.0.1", "::1")) return false
        return GatewayPolicy.sameOrigin(page, address.url) && GatewayPolicy.sameOrigin(requester, address.url)
    }
}
