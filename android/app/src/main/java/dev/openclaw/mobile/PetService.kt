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
        internal var task: String? = null
        internal var playing = false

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

        internal var local: PetWindow? = null
        private fun dispatch(name: String, value: Any? = null) {
            local?.event(name, value)
            active?.overlay?.event(name, value)
        }
        private val stale = Runnable { task = null; dispatch("work", "unknown") }
        fun work(state: String) { main.post {
            main.removeCallbacks(stale)
            if (task != state) { task = state; dispatch("work", state) }
            main.postDelayed(stale, 30000L)
        } }
        internal fun currentPet(): PetWindow? = local ?: active?.overlay
        fun music(playing: Boolean) { main.post {
            if (playing && !this.playing) currentPet()?.count("music")
            this.playing = playing; dispatch("music", playing) } }
        fun heart(liked: Boolean) { main.post { dispatch(if (liked) "heart" else "unlike") } }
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
    private var overlay: PetWindow? = null
    private val screen = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) { overlay?.updateScreen() }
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
            .setContentTitle("大肥鱼正在陪伴你").setContentText("双击打开应用 · 长按播放或暂停 · 三击切换喜欢")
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
            if (overlay == null) {
                overlay = PetWindow(displayContext, { stopSelf() }, {
                    runCatching { startActivity(launch(MainActivity::class.java)) }
                })
                overlay?.attach()
            }
            overlay?.configure(mode == 2)
            overlay?.updateScreen()
        } catch (_: RuntimeException) {
            Toast.makeText(this, "小宠启动失败，请检查悬浮窗权限或系统 WebView", Toast.LENGTH_LONG).show()
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        overlay?.reflow()
    }

    override fun onDestroy() {
        if (active === this) active = null
        ops.stopWatchingMode(permissions)
        unregisterReceiver(screen)
        overlay?.close()
        overlay = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}

internal class PetWindow(
    private val displayContext: Context,
    private val detached: () -> Unit,
    private val open: () -> Unit
) {
    private val prefs = displayContext.getSharedPreferences("companion", Context.MODE_PRIVATE)
    private val wm by lazy { displayContext.getSystemService(WindowManager::class.java) }
    private var player: WebView? = null
    val quick = QuickChat(displayContext, { player }, open)
    var blockedScreenRequests = 0L
        private set
    private var touch: PetTouch? = null
    private var ready = false
    private var paused = false
    private var bubble: android.widget.TextView? = null
    private var session = ""
    private var counts = JSONObject()
    var lastExpression = ""
        private set
    var playback = "尚未收到表情"
        private set
    private var attempt = 0
    private var busyUntil = 0L
    private fun stamp() = android.text.format.DateFormat.format("HH:mm:ss", System.currentTimeMillis()).toString()

    fun preview() {
        express(JSONObject().put("action","wave").put("effect","heart").put("name","大肥鱼")
            .put("bubble","本地测试 · 你好呀！").put("until",System.currentTimeMillis()+9000)
            .put("id","preview").put("sessionKey",session), local = true) {}
    }
    private var latestSample = 0L

    fun count(kind: String) {
        if (session.isEmpty() || paused || SystemClock.elapsedRealtime() - latestSample > 10000L ||
            !prefs.getBoolean("petShare", false)) return
        counts.put(kind, (counts.optInt(kind) + 1).coerceAtMost(999))
    }

    fun sample(key: String, enabled: Boolean, share: Boolean): JSONObject {
        val now = SystemClock.elapsedRealtime()
        if (!enabled || key != session || now - latestSample > 10000L) {
            dismissBubble()
            counts = JSONObject()
        }
        latestSample = now
        session = if (enabled && !paused) key else ""
        val result = counts
        counts = JSONObject()
        return if (share && session.isNotEmpty()) result else JSONObject()
    }

    private fun dismissBubble() {
        bubble?.let { runCatching { wm.removeViewImmediate(it) } }
        bubble = null
    }

    fun express(message: JSONObject, local: Boolean = false, navigate: (String) -> Unit) {
        val pet = player ?: return
        val key = message.optString("sessionKey")
        val fromQuick = !local && quick.target == key
        val id = message.optString("id")
        if (!local && id == lastExpression) return
        val source = if (local) "本地测试" else "收到表情"
        val reason = when {
            !ready || !pet.isAttachedToWindow -> "播放器未就绪"
            paused -> "已暂停"
            !local && (key.isBlank() || key != (quick.target ?: session)) -> "会话不匹配"
            id.isBlank() || message.optLong("until") <= System.currentTimeMillis() -> "消息已过期"
            else -> null
        }
        if (reason != null) { playback = "${stamp()} $source · $reason"; return }
        if (SystemClock.elapsedRealtime() < busyUntil) return
        val token = ++attempt
        busyUntil = SystemClock.elapsedRealtime() + 3000
        playback = "${stamp()} $source · 等待播放"
        val duration = message.optInt("duration", 5000).coerceIn(2000, 9000)
        event("expression", JSONObject().put("action", message.optString("action").take(24))
            .put("token", token).put("effect", message.optString("effect").take(24)).put("duration", duration))
        fun verify(left: Int) {
            if (player !== pet || attempt != token) return
            pet.evaluateJavascript("window.petPlayed") { result ->
                if (player !== pet || attempt != token) return@evaluateJavascript
                if (!local && (quick.target ?: session) != key) {
                    playback = "${stamp()} $source · 会话已切换"
                } else if (result == token.toString()) {
                    if (!local) lastExpression = id
                    if (fromQuick) quick.markPlayed()
                    playback = "${stamp()} $source · 已开始播放"
                } else if (left > 0) {
                    pet.postDelayed({ verify(left - 1) }, 180)
                    return@evaluateJavascript
                } else playback = "${stamp()} $source · 播放未确认"
                busyUntil = 0L
            }
        }
        pet.postDelayed({ verify(12) }, 120)
        dismissBubble()
        val line = message.optString("bubble").take(60).trim()
        if (line.isEmpty() || !prefs.getBoolean("petBubble", true)) return
        val name = message.optString("name").ifBlank { message.optString("agentId", "Agent") }.take(20)
        val metrics = displayContext.resources.displayMetrics
        val dp = metrics.density
        val label = android.widget.TextView(displayContext).apply {
            text = "●  $name\n$line"
            textSize = 14f
            setTextColor(Color.WHITE)
            maxLines = 6
            ellipsize = android.text.TextUtils.TruncateAt.END
            maxWidth = minOf((236 * dp).toInt(), metrics.widthPixels)
            val pad = (12 * dp).toInt()
            setPadding(pad, pad / 2, pad, pad / 2)
            background = android.graphics.drawable.GradientDrawable().apply {
                setColor(Color.argb(235, 36, 47, 74))
                cornerRadius = 15 * dp
            }
            setOnClickListener {
                dismissBubble()
                if (fromQuick && !paused) quick.follow(key, false)
                else if (!local && key == session && !paused) { open(); navigate(key) }
            }
            if (fromQuick) setOnLongClickListener {
                dismissBubble()
                if (!paused) quick.follow(key, true)
                true
            }
        }
        val anchor = pet.layoutParams as LayoutParams
        val params = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT,
            anchor.type, LayoutParams.FLAG_NOT_FOCUSABLE or LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT).apply {
            this.token = anchor.token
            gravity = Gravity.TOP or Gravity.LEFT
            label.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED)
            x = (anchor.x + (anchor.width - label.measuredWidth) / 2)
                .coerceIn(0, (metrics.widthPixels - label.measuredWidth).coerceAtLeast(0))
            y = if (anchor.y > label.measuredHeight + 32 * dp) anchor.y - label.measuredHeight
                else anchor.y + anchor.height
        }
        runCatching { wm.addView(label, params) }.onSuccess {
            bubble = label
            fun followAnchor() {
                if (bubble !== label || !pet.isAttachedToWindow) return
                val pos = pet.layoutParams as LayoutParams
                val left = (pos.x + (pos.width - label.measuredWidth) / 2)
                    .coerceIn(0, (metrics.widthPixels - label.measuredWidth).coerceAtLeast(0))
                val top = (if (pos.y > label.measuredHeight + 32 * dp) pos.y - label.measuredHeight
                    else pos.y + pos.height).coerceIn(0, (metrics.heightPixels - label.measuredHeight).coerceAtLeast(0))
                if (params.x != left || params.y != top) {
                    params.x = left
                    params.y = top
                    runCatching { wm.updateViewLayout(label, params) }
                }
                label.postDelayed({ followAnchor() }, 40)
            }
            followAnchor()
            label.postDelayed({ if (bubble === label) dismissBubble() }, if (fromQuick) 10000L else duration.toLong())
        }
    }

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    fun attach() {
        val layout = LayoutParams(1, 1, if (displayContext is Activity) LayoutParams.TYPE_APPLICATION_PANEL else LayoutParams.TYPE_APPLICATION_OVERLAY,
            LayoutParams.FLAG_NOT_FOCUSABLE or LayoutParams.FLAG_NOT_TOUCH_MODAL or
                LayoutParams.FLAG_HARDWARE_ACCELERATED, PixelFormat.TRANSLUCENT).apply {
            if (displayContext is Activity) token = displayContext.window.decorView.windowToken
            gravity = Gravity.TOP or Gravity.LEFT
            softInputMode = LayoutParams.SOFT_INPUT_ADJUST_RESIZE
            if (Build.VERSION.SDK_INT >= 30) {
                flags = flags or LayoutParams.FLAG_LAYOUT_IN_SCREEN
                setFitInsetsTypes(0)
            }
        }
        // Decorative playback must not keep the display awake. Scope this to the pet only.
        val view = object : WebView(displayContext) {
            override fun setKeepScreenOn(keepScreenOn: Boolean) {
                if (keepScreenOn) this@PetWindow.blockedScreenRequests++
                super.setKeepScreenOn(false)
            }
        }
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
                if (player === webView) detached()
                return true
            }
        }
        val input = PetTouch(view, wm, layout, prefs, {
            when (it) {
                "tap" -> count("poke")
                "pat" -> count("pat")
                "throw" -> count("toss")
                else -> Unit
            }
            event(it)
        }, { quick.show() }, detached)
        touch = input
        view.setOnTouchListener(input)
        wm.addView(view, layout)
        view.loadUrl("file:///android_asset/companion/index.html")
    }

    fun event(name: String, value: Any? = null) {
        if (!ready || (paused && name != "pause")) return
        val data = when (value) {
            is Boolean, is JSONObject -> value.toString()
            is String -> JSONObject.quote(value)
            else -> "null"
        }
        player?.evaluateJavascript("window.petEvent?.('$name',$data)", null)
    }

    private fun restore() {
        event("resume")
        PetService.task?.let { event("work", it) }
        event("music", PetService.playing)
    }

    fun updateScreen() {
        val view = player ?: return
        val shouldPause = !displayContext.getSystemService(PowerManager::class.java).isInteractive ||
            displayContext.getSystemService(KeyguardManager::class.java).isKeyguardLocked
        if (paused == shouldPause) return
        paused = shouldPause
        if (paused) {
            quick.lock()
            dismissBubble()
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

    fun configure(edge: Boolean) = touch?.configure(edge)
    fun reflow() = touch?.reflow()
    fun close() {
        quick.reset()
        dismissBubble()
        ready = false
        touch?.cancel()
        touch = null
        player?.let { view ->
            view.setOnTouchListener(null)
            runCatching { wm.removeViewImmediate(view) }
            view.destroy()
        }
        player = null
    }
}
