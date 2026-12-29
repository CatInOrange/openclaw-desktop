package dev.openclaw.mobile

import android.content.SharedPreferences
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.view.*
import kotlin.math.*

/** Positions are relative to usable space, never raw pixels from the last orientation. */
internal class PetTouch(
    private val pet: View,
    private val windows: WindowManager,
    private val params: WindowManager.LayoutParams,
    private val prefs: SharedPreferences,
    private val event: (String) -> Unit,
    private val open: () -> Unit,
    private val detached: () -> Unit
) : View.OnTouchListener {
    private val density get() = pet.resources.displayMetrics.density
    private val slop = ViewConfiguration.get(pet.context).scaledTouchSlop
    private var edge = false
    private var size = 120f
    private var left = 0
    private var right = 0
    private var top = 0
    private var bottom = 0
    private var x = 0f
    private var y = 0f

    init {
        pet.setOnApplyWindowInsetsListener { view, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val ime = insets.getInsets(WindowInsets.Type.ime()).bottom
                if (ime != keyboard) {
                    keyboard = ime
                    view.post { reflow() }
                }
            }
            view.onApplyWindowInsets(insets)
        }
    }

    private var keyboard = 0
    fun configure(compact: Boolean) {
        edge = compact
        size = prefs.getFloat(if (edge) "edgeSize" else "size", if (edge) 72f else 120f).coerceIn(56f, 196f)
        // addView attaches on the next traversal. Size once the window is attached.
        if (pet.isAttachedToWindow) reflow() else pet.post { reflow() }
    }

    fun reflow() {
        if (!pet.isAttachedToWindow) return
        cancel()
        bounds()
        x = left + (right - left) * prefs.getFloat("x", 1f)
        y = top + (bottom - top) * prefs.getFloat("y", 0.55f)
        dock()
        draw()
    }

    @Suppress("DEPRECATION")
    private fun bounds() {
        val area = Rect()
        if (Build.VERSION.SDK_INT >= 30) {
            val metrics = windows.currentWindowMetrics
            val safe = metrics.windowInsets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            area.set(safe.left, safe.top, metrics.bounds.width() - safe.right,
                metrics.bounds.height() - max(safe.bottom, keyboard))
        } else {
            windows.defaultDisplay.getRectSize(area)
            // Legacy overlay coordinates are relative to the system's content frame.
            area.bottom -= (32 * density).roundToInt()
        }
        val pixels = (size * density).roundToInt().coerceIn(1, min(area.width(), area.height()).coerceAtLeast(1))
        params.width = pixels
        params.height = pixels
        left = area.left
        right = max(left, area.right - pixels)
        top = area.top
        bottom = max(top, area.bottom - pixels)
    }

    private fun dock() {
        if (edge || min(x - left, right - x) < 14 * density) x = (if (x < (left + right) / 2f) left else right).toFloat()
    }

    private fun draw() {
        x = x.coerceIn(left.toFloat(), right.toFloat())
        y = y.coerceIn(top.toFloat(), bottom.toFloat())
        params.x = x.roundToInt()
        params.y = y.roundToInt()
        if (pet.isAttachedToWindow) {
            try { windows.updateViewLayout(pet, params) }
            catch (_: RuntimeException) { detached() }
        }
    }

    private fun remember() {
        prefs.edit().putFloat("x", (x - left) / max(1, right - left))
            .putFloat("y", (y - top) / max(1, bottom - top))
            .putFloat(if (edge) "edgeSize" else "size", size).apply()
    }

    private enum class Touch { IDLE, PRESS, PAT, MOVE, SCALE, CONSUMED }
    private var gesture = Touch.IDLE
    private var downX = 0f
    private var downY = 0f
    private var anchorX = 0f
    private var anchorY = 0f
    private var head = false
    private var lastX = 0f
    private var lastY = 0f
    private var lastTime = 0L
    private var vx = 0f
    private var vy = 0f
    private var span = 0f
    private var scaleSize = 0f
    private var taps = 0
    private var patDirection = 0
    private val tap = Runnable {
        when (taps) {
            2 -> open()
            3 -> music("like")
            else -> repeat(taps) { event("tap") }
        }
        taps = 0
    }
    private var track = 0L
    private fun music(command: String) {
        val state = MusicService.state
        val warning = when {
            command == "like" && track == 0L -> "请先播放歌曲"
            command == "like" && track != state.id -> "歌曲已切换，请重新三击"
            command == "like" && state.busy -> "音乐处理中，请稍后再试"
            else -> null
        }
        if (warning != null) {
            android.widget.Toast.makeText(pet.context, warning, android.widget.Toast.LENGTH_SHORT).show()
            return
        }
        pet.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        try {
            MusicService.send(pet.context, command)
        } catch (_: IllegalStateException) {
            android.widget.Toast.makeText(pet.context, "请打开应用后重试", android.widget.Toast.LENGTH_SHORT).show()
        }
    }
    private val hold = Runnable {
        if (gesture == Touch.PRESS) {
            gesture = Touch.CONSUMED
            taps = 0
            music("toggle")
        }
    }

    private fun distance(e: MotionEvent) = hypot(e.getX(1) - e.getX(0), e.getY(1) - e.getY(0))

    override fun onTouch(view: View, e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                view.removeCallbacks(tap)
                if (taps == 0) track = MusicService.state.id
                if (flying) land()
                gesture = Touch.PRESS
                downX = e.rawX; downY = e.rawY
                lastX = downX; lastY = downY; lastTime = e.eventTime
                anchorX = x; anchorY = y
                vx = 0f; vy = 0f
                head = e.y < params.height * 0.5f
                view.postDelayed(hold, 600L)
            }
            MotionEvent.ACTION_POINTER_DOWN -> if (e.pointerCount == 2) {
                view.removeCallbacks(hold)
                taps = 0
                if (gesture == Touch.MOVE) event("release")
                gesture = Touch.SCALE
                span = distance(e).coerceAtLeast(1f)
                scaleSize = size
            }
            MotionEvent.ACTION_POINTER_UP -> if (gesture == Touch.SCALE) {
                gesture = Touch.CONSUMED
                dock(); draw(); remember()
            }
            MotionEvent.ACTION_MOVE -> {
                if (gesture == Touch.SCALE && e.pointerCount >= 2) {
                    val old = params.width
                    size = (scaleSize * distance(e) / span).coerceIn(56f, 196f)
                    bounds()
                    x += (old - params.width) / 2f
                    y += (old - params.height) / 2f
                    draw()
                    return true
                }
                val dx = e.rawX - downX
                val dy = e.rawY - downY
                if (gesture == Touch.PRESS && hypot(dx, dy) > slop) {
                    view.removeCallbacks(hold)
                    taps = 0
                    if (head && abs(dx) > 2 * abs(dy)) {
                        gesture = Touch.PAT
                        patDirection = dx.sign.toInt()
                    } else {
                        gesture = Touch.MOVE
                        event("drag")
                    }
                }
                if (gesture == Touch.PAT) {
                    if ((e.rawX - lastX) * patDirection < -slop) {
                        event("pat")
                        gesture = Touch.CONSUMED
                    } else if (abs(dx) > params.width * 0.55f || abs(dy) > slop * 2) {
                        gesture = Touch.MOVE
                        event("drag")
                    } else if ((e.rawX - lastX) * patDirection > 0) lastX = e.rawX
                }
                if (gesture == Touch.MOVE) {
                    val dt = (e.eventTime - lastTime).coerceAtLeast(1)
                    vx = vx * 0.35f + 650f * (e.rawX - lastX) / dt
                    vy = vy * 0.35f + 650f * (e.rawY - lastY) / dt
                    lastTime = e.eventTime; lastX = e.rawX; lastY = e.rawY
                    x = anchorX + dx; y = anchorY + dy
                    draw()
                }
            }
            MotionEvent.ACTION_UP -> {
                view.removeCallbacks(hold)
                when (gesture) {
                    Touch.PRESS -> {
                        // Wait for the burst to end so four rapid taps do not launch the app twice.
                        view.removeCallbacks(tap)
                        taps = (taps + 1).coerceAtMost(4)
                        view.postDelayed(tap, ViewConfiguration.getDoubleTapTimeout().toLong())
                    }
                    Touch.PAT -> event("pat")
                    Touch.MOVE -> {
                        if (e.eventTime - lastTime < 90 && hypot(vx, vy) > 860 * density) startFlight()
                        else { dock(); draw(); remember(); event("release") }
                    }
                    else -> Unit
                }
                gesture = Touch.IDLE
            }
            MotionEvent.ACTION_CANCEL -> cancel()
        }
        return true
    }

    private var flying = false
    private var start = 0L
    private var previous = 0L
    private var bounced = false
    private fun startFlight() {
        flying = true
        bounced = false
        vx = vx.coerceIn(-2200 * density, 2200 * density)
        vy = vy.coerceIn(-2200 * density, 2200 * density)
        start = SystemClock.uptimeMillis()
        previous = start
        event("throw")
        pet.postOnAnimation(frame)
    }

    private val frame = object : Runnable {
        override fun run() {
            if (!flying || !pet.isAttachedToWindow) return
            val now = SystemClock.uptimeMillis()
            val dt = (now - previous).coerceIn(1L, 32L) / 1000f
            previous = now
            vy += 3300 * density * dt
            x += vx * dt
            y += vy * dt
            if (x < left || x > right) {
                vx *= -0.52f
                event("impact")
            }
            if (y < top) { vy *= -0.42f; event("impact") }
            if (y > bottom) {
                if (bounced || vy < 380 * density) { y = bottom.toFloat(); land(); return }
                bounced = true
                vy *= -0.28f
                vx *= 0.68f
                event("impact")
            }
            if (now - start > 2200) { land(); return }
            draw()
            pet.postOnAnimation(this)
        }
    }

    private fun land() {
        flying = false
        pet.removeCallbacks(frame)
        dock(); draw(); remember()
        event("land")
    }

    fun cancel() {
        pet.removeCallbacks(frame)
        pet.removeCallbacks(tap)
        pet.removeCallbacks(hold)
        if (flying || gesture == Touch.MOVE) event("release")
        taps = 0
        flying = false
        gesture = Touch.IDLE
    }
}
