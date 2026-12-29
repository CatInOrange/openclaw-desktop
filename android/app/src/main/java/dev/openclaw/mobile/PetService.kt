package dev.openclaw.mobile

import android.annotation.SuppressLint
import android.app.*
import android.content.*
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.os.*
import android.provider.Settings
import android.view.*
import android.view.WindowManager.LayoutParams
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import org.json.JSONObject

/** Only the small, user-positioned pet owns a touchable window. No page, account or
 * Gateway credentials are passed to this renderer. */
class PetService : Service() {
    companion object {
        private const val CHANNEL = "companion"
        private const val STOP = "dev.openclaw.mobile.STOP_PET"
        private val main = Handler(Looper.getMainLooper())
        private var active: PetService? = null
        private var task: String? = null
        private var playing = false

        fun sync(activity: Activity) {
            val prefs = activity.getSharedPreferences(CHANNEL, MODE_PRIVATE)
            val service = Intent(activity, PetService::class.java)
            if (prefs.getInt("mode", 0) !in 1..2 || !Settings.canDrawOverlays(activity)) {
                activity.stopService(service)
                return
            }
            runCatching { activity.startForegroundService(service) }.onFailure {
                Toast.makeText(activity, "无法启动全局小宠，请检查系统悬浮窗和后台运行设置", Toast.LENGTH_LONG).show()
            }
        }

        private val stale = Runnable { task = null; active?.event("work", "unknown") }
        fun work(state: String) { main.post {
            main.removeCallbacks(stale)
            if (task != state) { task = state; active?.event("work", state) }
            main.postDelayed(stale, 30000L)
        } }
        fun music(playing: Boolean) { main.post { this.playing = playing; active?.event("music", playing) } }
        fun heart() { main.post { active?.event("heart") } }
    }

    private val prefs by lazy { getSharedPreferences(CHANNEL, MODE_PRIVATE) }
    private val ops by lazy { getSystemService(AppOpsManager::class.java) }
    private val permissions = AppOpsManager.OnOpChangedListener { _, _ ->
        main.post { if (active === this && !Settings.canDrawOverlays(this)) stopSelf() }
    }
    private val displayContext by lazy {
        if (Build.VERSION.SDK_INT >= 30) {
            val display = getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY)
            createDisplayContext(requireNotNull(display)).createWindowContext(LayoutParams.TYPE_APPLICATION_OVERLAY, null)
        } else this
    }
    private val wm by lazy { displayContext.getSystemService(WindowManager::class.java) }
    private var player: WebView? = null
    private var touch: PetTouch? = null
    private var ready = false
    private var paused = false
    private val screen = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = updateScreen()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        val filter = IntentFilter(Intent.ACTION_SCREEN_OFF).apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_USER_PRESENT)
        }
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(screen, filter, RECEIVER_NOT_EXPORTED)
        else registerReceiver(screen, filter)
        ops.startWatchingMode(AppOpsManager.OPSTR_SYSTEM_ALERT_WINDOW, packageName, permissions)
    }

    private fun launch(target: Class<out Activity>) = Intent(this, target)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)

    private fun foreground() {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "全局小宠", NotificationManager.IMPORTANCE_LOW))
        val stop = PendingIntent.getService(this, 321, Intent(this, PetService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
        val open = PendingIntent.getActivity(this, 322, launch(MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val notification = Notification.Builder(this, CHANNEL).setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("大肥鱼正在陪伴你").setContentText("双击打开应用 · 长按查看动作图鉴")
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
            .addAction(Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this,
                android.R.drawable.ic_menu_close_clear_cancel), "关闭全局小宠", stop).build()).build()
        startForeground(321, notification)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == STOP) prefs.edit().putInt("mode", 0).apply()
        val mode = prefs.getInt("mode", 0)
        if (mode !in 1..2 || !Settings.canDrawOverlays(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        try {
            foreground()
            active = this
            if (player == null) attach()
            touch?.configure(mode == 2)
            updateScreen()
        } catch (_: RuntimeException) {
            Toast.makeText(this, "小宠启动失败，请检查悬浮窗权限或系统 WebView", Toast.LENGTH_LONG).show()
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    private fun attach() {
        val layout = LayoutParams(1, 1, LayoutParams.TYPE_APPLICATION_OVERLAY,
            LayoutParams.FLAG_NOT_FOCUSABLE or LayoutParams.FLAG_NOT_TOUCH_MODAL or
                LayoutParams.FLAG_HARDWARE_ACCELERATED, PixelFormat.TRANSLUCENT).apply {
            gravity = Gravity.TOP or Gravity.LEFT
            softInputMode = LayoutParams.SOFT_INPUT_ADJUST_RESIZE
            if (Build.VERSION.SDK_INT >= 30) {
                flags = flags or LayoutParams.FLAG_LAYOUT_IN_SCREEN
                setFitInsetsTypes(0)
            }
        }
        val view = WebView(displayContext)
        player = view
        view.setBackgroundColor(Color.TRANSPARENT)
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            blockNetworkLoads = true
            allowContentAccess = false
            allowFileAccess = false // android_asset is available without general file access.
        }
        view.webViewClient = object : WebViewClient() {
            override fun onPageFinished(webView: WebView, url: String) {
                if (player !== webView) return
                ready = true
                if (paused) event("pause") else restore()
            }
            override fun onRenderProcessGone(webView: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                if (player === webView) stopSelf()
                return true
            }
        }
        val input = PetTouch(view, wm, layout, prefs, { event(it) }, { gallery ->
            val target = if (gallery) PetGalleryActivity::class.java else MainActivity::class.java
            runCatching { startActivity(launch(target)) }
        }, { stopSelf() })
        touch = input
        view.setOnTouchListener(input)
        wm.addView(view, layout)
        view.loadUrl("file:///android_asset/companion/index.html")
    }

    private fun event(name: String, value: Any? = null) {
        if (!ready || (paused && name != "pause")) return
        val data = when (value) {
            is Boolean -> value.toString()
            is String -> JSONObject.quote(value)
            else -> "null"
        }
        player?.evaluateJavascript("window.petEvent?.('$name',$data)", null)
    }

    private fun restore() {
        event("resume")
        task?.let { event("work", it) }
        event("music", playing)
    }

    private fun updateScreen() {
        val view = player ?: return
        val shouldPause = !getSystemService(PowerManager::class.java).isInteractive ||
            getSystemService(KeyguardManager::class.java).isKeyguardLocked
        if (paused == shouldPause) return
        paused = shouldPause
        if (paused) {
            touch?.cancel()
            event("pause")
            view.visibility = View.INVISIBLE
            view.onPause()
        } else {
            view.onResume()
            view.visibility = View.VISIBLE
            touch?.reflow()
            restore()
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        touch?.reflow()
    }

    override fun onDestroy() {
        if (active === this) active = null
        ops.stopWatchingMode(permissions)
        unregisterReceiver(screen)
        ready = false
        touch?.cancel()
        touch = null
        player?.let { view ->
            view.setOnTouchListener(null)
            runCatching { wm.removeViewImmediate(view) }
            view.destroy()
        }
        player = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}
