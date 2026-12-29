package dev.openclaw.mobile

import android.app.Activity
import android.os.Bundle
import android.webkit.WebView
import android.widget.Button
import android.widget.LinearLayout

class PetGalleryActivity : Activity() {
    private lateinit var gallery: WebView
    @android.annotation.SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        gallery = WebView(this).apply {
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowContentAccess = false
                allowFileAccess = false
                blockNetworkLoads = true
            }
            loadUrl("file:///android_asset/companion/index.html#gallery")
        }
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            fitsSystemWindows = true
            addView(Button(context).apply {
                text = "返回 · 大肥鱼动作图鉴"
                setOnClickListener { finish() }
            })
            addView(gallery, LinearLayout.LayoutParams(-1, 0, 1f))
        })
    }
    override fun onPause() { gallery.onPause(); super.onPause() }
    override fun onResume() { super.onResume(); gallery.onResume() }
    override fun onDestroy() {
        (gallery.parent as? LinearLayout)?.removeView(gallery)
        gallery.destroy()
        super.onDestroy()
    }
}
