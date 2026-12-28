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
    val status = TextView(activity).apply { text = "正在打开网易云登录页…" }
    browser.webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val uri = request.url
            if (!request.isForMainFrame) return uri.scheme != "https"
            if (MusicLogin.allowed(uri.scheme, uri.host, uri.port)) return false
            status.text = "已阻止站外跳转，请留在网易云网页内登录，或返回扫码"
            return true
        }
        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) status.text = "登录页加载失败（WebView ${error.errorCode}），点此重试"
        }
        override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
            if (request.isForMainFrame) status.text = "登录页返回 HTTP ${response.statusCode}，点此重试"
        }
        override fun onPageCommitVisible(view: WebView, url: String) {
            if (status.text.startsWith("正在")) status.text = "请在网易云网页内选择手机号登录。页面空白可点此重试"
        }
    }
    status.setOnClickListener {
        status.text = "正在重新加载网易云登录页…"
        browser.loadUrl(MusicLogin.mobileLogin)
    }
    val layout = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
    layout.addView(status)
    layout.addView(browser, LinearLayout.LayoutParams(-1, 0, 1f))
    layout.addView(Button(activity).apply {
        text = "已完成网页登录，使用此账号"
        setOnClickListener {
            val session = MusicLogin.websiteSession(MusicLogin.merge(
                jar.getCookie(MusicLogin.mobileLogin).orEmpty(), jar.getCookie(origin).orEmpty()
            ))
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
    dialog.window?.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
    jar.removeAllCookies { if (dialog.isShowing) browser.loadUrl(MusicLogin.mobileLogin) }
}
