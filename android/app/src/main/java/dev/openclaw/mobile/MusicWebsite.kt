package dev.openclaw.mobile

import android.app.Activity
import android.app.Dialog
import android.view.WindowManager
import android.webkit.*
import android.widget.*

@android.annotation.SuppressLint("SetJavaScriptEnabled")
internal fun showMusicWebsite(activity: Activity, finishLogin: (String) -> Unit) {
    val origin = "https://music.163.com/"
    val dialog = Dialog(activity, android.R.style.Theme_Material_Light_NoActionBar)
    dialog.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    val browser = WebView(activity)
    val jar = CookieManager.getInstance()
    browser.settings.apply {
        allowFileAccess = false
        allowContentAccess = false
        javaScriptEnabled = true
        domStorageEnabled = true
        useWideViewPort = true
        loadWithOverviewMode = true
        builtInZoomControls = true
        displayZoomControls = false
        cacheMode = WebSettings.LOAD_NO_CACHE
    }
    browser.webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val uri = request.url
            return uri.scheme != "https" || (request.isForMainFrame && uri.host !in
                setOf("music.163.com", "login.163.com", "passport.163.com", "qa-yyy.igame.163.com"))
        }
    }
    val layout = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
    layout.addView(TextView(activity).apply {
        text = "网易云官方网页 · 请在网页内选择手机号登录。若未提供该选项，可返回扫码。"
    })
    layout.addView(browser, LinearLayout.LayoutParams(-1, 0, 1f))
    layout.addView(Button(activity).apply {
        text = "已完成网页登录，使用此账号"
        setOnClickListener {
            val session = MusicLogin.websiteSession(jar.getCookie(origin).orEmpty())
            if (session.isEmpty()) {
                Toast.makeText(activity, "尚未检测到登录，请先在网页内完成验证", Toast.LENGTH_LONG).show()
            } else {
                dialog.dismiss()
                finishLogin(session)
            }
        }
    })
    layout.addView(Button(activity).apply { text = "返回音乐面板"; setOnClickListener { dialog.dismiss() } })
    dialog.setContentView(layout)
    // This is the app's only Android WebView. Control UI uses GeckoView separately.
    dialog.setOnDismissListener {
        browser.stopLoading()
        layout.removeView(browser)
        browser.destroy()
        jar.removeAllCookies(null)
        WebStorage.getInstance().deleteAllData()
    }
    dialog.show()
    jar.removeAllCookies { if (dialog.isShowing) browser.loadUrl(origin + "login") }
}
