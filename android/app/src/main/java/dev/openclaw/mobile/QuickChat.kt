package dev.openclaw.mobile

import android.app.KeyguardManager
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.PowerManager
import android.view.*
import android.view.WindowManager.LayoutParams as W
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.*
import org.json.JSONObject
import java.util.UUID

internal class QuickChat(private val c: Context, private val anchor: () -> View?, private val open: () -> Unit) {
    private val wm = c.getSystemService(WindowManager::class.java)
    private val prefs = c.getSharedPreferences("companion", Context.MODE_PRIVATE)
    private val names = listOf("晚秋", "玲珑", "素心")
    private val ids = listOf("main", "yulinglong", "lisuxin")
    private val tints = listOf("#C7BDFF", "#FFBACC", "#92E5D6")
    private var panel: View? = null
    private var pending: JSONObject? = null
        set(value) {
            field = value
            onBusy?.invoke(value != null)
        }
    var onBusy: ((Boolean) -> Unit)? = null
    val busy get() = pending != null
    private var saved: Pair<Int,String>? = null
    private val portraits = mutableMapOf<Int, android.graphics.Bitmap>()
    fun portraits(data: JSONObject?) {
        if (data == null) return
        ids.forEachIndexed { i, id ->
            val uri = data.optString(id)
            if (uri.length !in 24..131072 || !uri.startsWith("data:image/")) return@forEachIndexed
            runCatching {
                val bytes = android.util.Base64.decode(uri.substringAfter("base64,"), android.util.Base64.DEFAULT)
                val opts = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
                android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
                if (opts.outWidth in 1..512 && opts.outHeight in 1..512) {
                    android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.let { portraits[i] = it }
                }
            }
        }
    }
    private var handed = false
    var navigate: ((String) -> Unit)? = null
    private fun dp(n: Int) = (n * c.resources.displayMetrics.density).toInt()
    private fun key(i: Int) = "agent:${ids[i]}:main"
    private fun unlocked() = !c.getSystemService(KeyguardManager::class.java).isKeyguardLocked &&
        c.getSystemService(PowerManager::class.java).isInteractive
    private fun shape(a: String, b: String, r: Int) = GradientDrawable(
        GradientDrawable.Orientation.TL_BR, intArrayOf(Color.parseColor(a), Color.parseColor(b))
    ).apply { cornerRadius = dp(r).toFloat(); setStroke(dp(1), 0x24FFFFFF) }
    private fun label(s: String, size: Int) = TextView(c).apply {
        text = s
        textSize = size.toFloat()
        gravity = Gravity.CENTER
        setTextColor(Color.WHITE)
    }
    private fun hide() {
        panel?.let { runCatching { wm.removeViewImmediate(it) } }
        panel = null
    }
    fun lock() { hide(); pending = null; saved = null }
    fun reset() { lock(); navigate = null; onBusy = null; portraits.clear() }
    private fun mount(v: View, editor: Boolean): Boolean {
        val base = anchor()?.layoutParams as? W ?: return false
        val params = W(minOf(dp(420), c.resources.displayMetrics.widthPixels - dp(24)),
            W.WRAP_CONTENT, base.type, W.FLAG_SECURE or W.FLAG_NOT_TOUCH_MODAL or
                (if (editor) W.FLAG_WATCH_OUTSIDE_TOUCH else W.FLAG_NOT_FOCUSABLE), PixelFormat.TRANSLUCENT).apply {
            token = base.token
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            y = dp(if (editor) 12 else 86)
            softInputMode = W.SOFT_INPUT_ADJUST_RESIZE or W.SOFT_INPUT_STATE_ALWAYS_VISIBLE
        }
        hide()
        return runCatching {
            wm.addView(v, params)
            panel = v
            v.translationY = dp(12).toFloat()
            v.alpha = 0f
            v.animate().alpha(1f).translationY(0f).setDuration(165).start()
        }.isSuccess
    }
    private fun full(i: Int) {
        hide()
        open()
        navigate?.invoke(key(i))
    }
    private fun note(s: String) = Toast.makeText(c, s, Toast.LENGTH_SHORT).show()
    fun show(i: Int = saved?.first ?: 0, draft: String = saved?.takeIf { it.first == i }?.second.orEmpty()) {
        if (!unlocked()) return
        if (pending != null && !received) { note("正在等回复，请稍候"); return }
        val tint = tints[i]
        val card = object : LinearLayout(c) {
            override fun dispatchKeyEvent(e: KeyEvent): Boolean {
                if (e.keyCode != KeyEvent.KEYCODE_BACK) return super.dispatchKeyEvent(e)
                if (e.action == KeyEvent.ACTION_UP) hide()
                return true
            }
            override fun dispatchTouchEvent(e: MotionEvent): Boolean {
                if (e.actionMasked != MotionEvent.ACTION_OUTSIDE) return super.dispatchTouchEvent(e)
                hide()
                return true
            }
        }.apply {
            orientation = LinearLayout.VERTICAL
            background = shape("#302E50", "#171C31", 26)
            setPadding(dp(14), dp(10), dp(14), dp(14))
        }
        val head = LinearLayout(c).apply { gravity = Gravity.CENTER_VERTICAL }
        val portrait = portraits[i]
        if (portrait != null) head.addView(ImageView(c).apply {
            setImageBitmap(portrait)
            scaleType = ImageView.ScaleType.CENTER_CROP
            background = shape(tint, "#FFFFFF", 24)
            clipToOutline = true
            contentDescription = "打开${names[i]}主会话"
            setOnClickListener { full(i) }
        }, dp(42), dp(42)) else head.addView(label(listOf("☾","✿","✧")[i], 23).apply {
            background = shape(tint, "#FFFFFF", 24)
            setTextColor(Color.parseColor("#302D56"))
            contentDescription = "打开${names[i]}主会话"
            setOnClickListener { full(i) }
        }, dp(42), dp(42))
        val input = EditText(c).apply {
            background = null
            setTextColor(Color.WHITE)
            setHintTextColor(Color.parseColor("#B3B6D0"))
            textSize = 16f
            hint = "想对${names[i]}说什么…"
            filters = arrayOf(android.text.InputFilter.LengthFilter(2000))
            setSingleLine(true)
            imeOptions = EditorInfo.IME_ACTION_SEND or EditorInfo.IME_FLAG_NO_EXTRACT_UI or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
            setText(draft)
            setSelection(length())
        }
        val chooser = LinearLayout(c).apply { visibility = View.GONE }
        names.forEachIndexed { j, name ->
            chooser.addView(label(name, 15).apply {
                setTextColor(Color.parseColor(tints[j]))
                setOnClickListener { show(j, input.text.toString()) }
            }, LinearLayout.LayoutParams(0, dp(44), 1f))
        }
        head.addView(label(names[i] + "  ▾", 17).apply {
            setOnClickListener { chooser.visibility = if (chooser.visibility == View.GONE) View.VISIBLE else View.GONE }
        }, dp(84), dp(48))
        head.addView(label("主会话", 12).apply { setTextColor(Color.parseColor(tint)); gravity = Gravity.CENTER_VERTICAL },
            LinearLayout.LayoutParams(0, dp(48), 1f))
        head.addView(label("×", 24).apply { contentDescription = "关闭"; setOnClickListener { hide() } }, dp(44), dp(48))
        card.addView(head)
        card.addView(chooser)
        fun submit() {
            val body = input.text.toString().trim()
            if (body.isEmpty() || !unlocked()) return
            if (pending != null) { note("上一条还在收尾，请稍候"); return }
            if (prefs.getBoolean("petQuiet", false)) { note("请先关闭桌宠免打扰"); return }
            val q = JSONObject().put("key", key(i)).put("id", UUID.randomUUID().toString()).put("text", body)
            saved = null
            received = false
            finishing = false
            pending = q
            handed = false
            hide()
            anchor()?.postDelayed({
                if (pending === q && !handed) fail(i, body)
            }, 15000)
            anchor()?.postDelayed({
                if (pending === q) { pending = null; note("回复未确认，请查看主会话") }
            }, 125000)
        }
        input.setOnEditorActionListener { _, action, _ ->
            if (action == EditorInfo.IME_ACTION_SEND) { submit(); true } else false
        }
        val row = LinearLayout(c).apply {
            gravity = Gravity.CENTER_VERTICAL
            background = shape("#191C33", "#20243E", 21)
            setPadding(dp(10), dp(5), dp(5), dp(5))
            addView(input, LinearLayout.LayoutParams(0, dp(46), 1f))
            addView(label("↑", 24).apply {
                background = shape("#FFFFFF", tint, 18)
                setTextColor(Color.parseColor("#272544"))
                contentDescription = "发送"
                filterTouchesWhenObscured = true
                setOnClickListener { submit() }
            }, dp(46), dp(46))
        }
        card.addView(row, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(9) })
        if (!mount(card, true)) { note("无法打开小窗"); return }
        input.requestFocus()
        input.postDelayed({ if (panel === card) c.getSystemService(InputMethodManager::class.java).showSoftInput(input, 0) }, 180)
    }
    private fun fail(i: Int, draft: String) {
        pending = null
        if (unlocked()) {
            saved = i to draft
            note(if (handed) "网关拒绝发送，长按恢复草稿" else "未发送，请打开主界面连接后长按恢复草稿")
        }
    }
    val target get() = pending?.optString("key")
    private var received = false
    private var finishing = false
    fun markPlayed() { received = true }
    fun follow(key: String, long: Boolean) {
        val index = ids.indices.firstOrNull { key(it) == key } ?: return
        if (!unlocked()) return
        if (long) full(index) else show(index)
    }
    fun exchange(result: JSONObject?): JSONObject? {
        val q = pending ?: return null
        if (!unlocked()) { lock(); return null }
        if (!handed) { handed = true; return q }
        if (result == null || result.optString("id") != q.optString("id")) return null
        val i = ids.indices.first { key(it) == q.optString("key") }
        when (result.optString("state")) {
            "failed" -> fail(i, q.optString("text"))
            "unknown" -> {
                pending = null
                if (!received) note("送达未确认，请先查看主会话")
            }
            "done" -> if (!finishing) {
                finishing = true
                // Allow the bridge poll and native playback acknowledgement to catch up.
                anchor()?.postDelayed({
                    if (pending === q) {
                        pending = null
                        if (!received && !prefs.getBoolean("petQuiet", false) && unlocked())
                            note("已回复，可在主会话查看")
                    }
                }, 4500)
            }
        }
        return null
    }
}
