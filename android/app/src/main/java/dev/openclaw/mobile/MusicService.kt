package dev.openclaw.mobile

import android.app.*
import android.content.*
import android.media.*
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.*
import org.json.JSONObject
import org.json.JSONArray
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Audio belongs to this private service, never to Gecko or the panel. */
class MusicService : Service() {
    data class State(val title: String = "心动音乐", val artist: String = "", val id: Long = 0, val playing: Boolean = false,
        val busy: Boolean = false, val liked: Boolean = false, val authenticated: Boolean = false,
        val message: String = "点击播放，开启心动模式", val qr: String = "", val nickname: String = "")
    companion object {
        @Volatile var state = State(); private set
        val loginRequests = CopyOnWriteArraySet<() -> Unit>()
        val listeners = CopyOnWriteArraySet<(State) -> Unit>()
        fun send(context: Context, command: String, phone: String = "", code: String = "") {
            val intent = Intent(context, MusicService::class.java).setAction(command).putExtra("phone", phone).putExtra("code", code).putExtra("trackId", state.id)
            if (command in listOf("toggle", "play", "next")) context.startForegroundService(intent) else context.startService(intent)
        }
    }
    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadScheduledExecutor()
    private val api = MusicApi()
    private var smsPhone = ""
    private var smsSession = ""
    private var smsUntil = 0L
    private fun clearSms() { smsPhone = ""; smsSession = ""; smsUntil = 0L }
    private lateinit var vault: MusicVault
    private lateinit var media: MediaSession
    private lateinit var audio: AudioManager
    private var player: MediaPlayer? = null
    @Volatile private var ready = false
    @Volatile private var alive = true
    @Volatile private var pauseEpoch = 0L
    @Volatile private var generation = 0L
    private var loginGeneration = 0L
    @Volatile private var failures = 0
    private var playlistReady = false
    private var authenticated = false
    private var playlist = 0L
    private val seeds = mutableListOf<Long>()
    private var seedIndex = 0
    private val queue = HeartQueue<JSONObject> { it.getLong("id") }
    private var accountId = 0L
    private val liked = mutableSetOf<Long>()
    private val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()
    private val focus by lazy { AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attributes).setOnAudioFocusChangeListener({ change ->
        if (change != AudioManager.AUDIOFOCUS_GAIN) interruptPlayback()
    }, main).build() }
    private val noisy = object : BroadcastReceiver() { override fun onReceive(context: Context, intent: Intent) { interruptPlayback() } }

    override fun onCreate() {
        super.onCreate(); state = State(); vault = MusicVault(this); api.cookie = vault.load()
        audio = getSystemService(AudioManager::class.java)
        getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("music", "心动音乐", NotificationManager.IMPORTANCE_LOW))
        media = MediaSession(this, "OpenClaw music").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() { foreground(); command("play") }
                override fun onPause() { interruptPlayback() }
                override fun onSkipToNext() { foreground(); command("next") }
                override fun onStop() { stopSelf() }
            }); isActive = true
        }
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisy, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), RECEIVER_NOT_EXPORTED)
        else { @Suppress("DEPRECATION") registerReceiver(noisy, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)) }
    }
    override fun onBind(intent: Intent): IBinder? = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: "state"
        if (action in listOf("toggle", "play", "next")) foreground()
        if (action == "stop") { stopSelf(); return START_NOT_STICKY }
        if (action == "pause") { interruptPlayback(); return START_NOT_STICKY }
        command(action, intent?.getStringExtra("phone").orEmpty(), intent?.getStringExtra("code").orEmpty(), intent?.getLongExtra("trackId", 0) ?: 0)
        return START_NOT_STICKY
    }
    @Synchronized private fun emit(change: (State) -> State) {
        if (!alive) return
        val value = change(state)
        if (value.playing != state.playing) PetService.music(value.playing)
        state = value
        main.post { if (alive) { listeners.forEach { it(state) }; updateMedia(state) } }
    }
    private fun command(action: String, phone: String = "", code: String = "", target: Long = state.id) {
        if (!alive) return
        val epoch = pauseEpoch
        worker.execute {
            if (!alive || (action in listOf("toggle", "play", "next") && epoch != pauseEpoch)) return@execute
            emit { current -> current.copy(busy = true) }
            if (action in listOf("sms", "login", "logout", "webStart", "webFinish")) clearSms()
            if (action in listOf("webStart", "webFinish")) {
                if (authenticated) { emit { it.copy(busy = false) }; return@execute }
                loginGeneration++
                emit { it.copy(qr = "", message = "等待网易云网页登录") }
            }
            if (action == "sms" || action == "smsLogin") {
                if (authenticated) { emit { it.copy(busy = false) }; return@execute }
                loginGeneration++
                emit { it.copy(qr = "", message = if (action == "sms") "正在发送验证码…" else "正在验证…") }
            }
            try {
                when (action) {
                    "state" -> Unit
                    "pause" -> pause()
                    "logout" -> { resetSession(); emit { current -> State(message = "已退出网易云登录") } }
                    "login" -> login()
                    "webStart" -> Unit
                    "webFinish" -> acceptLogin(JSONObject().put("sessionCookie", MusicLogin.websiteSession(code)))
                    "sms" -> {
                        require(phone.matches(Regex("[0-9]{6,15}"))) { "请输入手机号码（中国大陆）" }
                        val result = api.call("/api/sms/captcha/sent", JSONObject().put("ctcode", "86").put("secrete", "music_middleuser_pclogin").put("cellphone", phone), true, false)
                        require(result.optInt("code") == 200) { MusicLogin.failure(result.optInt("code"), sending = true) }
                        smsSession = MusicLogin.merge(result.optString("sessionCookie"))
                        smsPhone = phone
                        smsUntil = SystemClock.elapsedRealtime() + 300000
                        emit { current -> current.copy(message = "验证码已发送，请输入短信验证码") }
                    }
                    "smsLogin" -> {
                        require(phone.matches(Regex("[0-9]{6,15}")) && code.matches(Regex("[0-9]{4,8}"))) { "请填写手机号和短信验证码" }
                        val pending = if (phone == smsPhone && SystemClock.elapsedRealtime() < smsUntil) smsSession else ""
                        val data = JSONObject().put("type", "1").put("https", "true").put("phone", phone)
                            .put("countrycode", "86").put("captcha", code).put("remember", "true")
                        val result = api.call("/api/w/login/cellphone", data, true, false, pending)
                        require(result.optInt("code") == 200) { MusicLogin.failure(result.optInt("code")) }
                        result.put("sessionCookie", MusicLogin.merge(pending, result.optString("sessionCookie")))
                        clearSms()
                        acceptLogin(result)
                    }
                    "like" -> if (target != 0L && target == state.id && authenticated) syncHeart(target)
                    "toggle", "play", "next" -> {
                        if (!playlistReady && !authenticate()) {
                            if (action == "toggle") promptLogin()
                            login()
                            return@execute
                        }
                        if (action == "toggle" && state.playing) pause()
                        else if (action != "next" && state.id != 0L && ready) resume(epoch)
                        else { failures = 0; next(epoch) }
                    }
                }
            } catch (error: Exception) {
                if (api.cookie.isEmpty() && action !in listOf("sms", "smsLogin")) resetSession()
                if (action in listOf("toggle", "play", "next")) pause()
                if (action == "toggle") {
                    if (api.cookie.isEmpty() && !authenticated) promptLogin()
                    else main.post { if (alive) android.widget.Toast.makeText(this, "播放失败，请展开音乐面板查看详情", android.widget.Toast.LENGTH_LONG).show() }
                }
                // Only our own fixed messages, never upstream URLs/cookies/errors.
                val message = if (error is IllegalArgumentException || error is IllegalStateException) error.message?.takeIf { it.any { c -> c.code > 127 } } else null
                emit { current -> current.copy(authenticated = authenticated, message = message ?: "音乐网络请求失败，请稍后重试") }
            } finally { emit { current -> current.copy(busy = false) }; main.post { if (!state.playing) stopForeground(STOP_FOREGROUND_DETACH) } }
        }
    }
    private fun resetSession() {
        loginGeneration++; generation++; pauseEpoch++; authenticated = false; playlistReady = false; api.cookie = ""; vault.clear()
        accountId = 0L; queue.clear(); liked.clear(); seeds.clear(); ready = false
        emit { current -> State() }
        main.post { player?.release(); player = null; audio.abandonAudioFocusRequest(focus); stopForeground(STOP_FOREGROUND_REMOVE) }
    }
    private fun request(path: String, data: JSONObject = JSONObject(), web: Boolean = false) = api.call(path, data, web)
    private fun authenticate(): Boolean {
        if (api.cookie.isEmpty()) return false
        val account = request("/api/w/nuser/account/get", web = true)
        val uid = account.optJSONObject("profile")?.optLong("userId") ?: 0
        if (uid == 0L) { api.cookie = ""; vault.clear(); return false }
        authenticated = true
        playlistReady = false
        val nickname = account.optJSONObject("profile")?.optString("nickname").orEmpty()
        val saved = runCatching { vault.save(api.cookie) }.getOrDefault(false)
        emit { it.copy(authenticated = true, nickname = nickname, qr = "", message = "已登录，正在同步红心歌单…") }
        try {
            loadPlaylist(uid)
            playlistReady = true
        } catch (e: Exception) {
            if (api.cookie.isEmpty()) throw e
            error("已登录，红心歌单同步失败，请确认已收藏歌曲后点播放重试")
        }
        emit { it.copy(message = if (saved) "登录成功，点击播放开启心动模式" else "加密保存失败，仅本次登录有效") }
        return true
    }
    private fun loadPlaylist(uid: Long) {
        val lists = request("/api/user/playlist", JSONObject().put("uid", uid).put("limit", 100).put("offset", 0).put("includeVideo", true), true).optJSONArray("playlist") ?: JSONArray()
        val list = (0 until lists.length()).map { lists.getJSONObject(it) }.find { it.optInt("specialType") == 5 && it.optJSONObject("creator")?.optLong("userId") == uid }
            ?: error("没有找到红心歌单，请先在网易云喜欢几首歌曲")
        playlist = list.getLong("id")
        val tracks = request("/api/v6/playlist/detail", JSONObject().put("id", playlist).put("n", 100000).put("s", 8)).optJSONObject("playlist")?.optJSONArray("trackIds") ?: JSONArray()
        seeds.clear(); for (i in 0 until tracks.length()) seeds.add(tracks.getJSONObject(i).getLong("id"))
        check(seeds.isNotEmpty()) { "红心歌单为空，请先在网易云喜欢几首歌曲" }
        val ids = readLikes(uid)
        accountId = uid
        liked.clear(); liked.addAll(ids)
    }
    private fun readLikes(uid: Long): Set<Long> {
        val likes = request("/api/song/like/get", JSONObject().put("uid", uid))
        check(likes.optInt("code") == 200) { "读取红心状态失败，请重试" }
        val ids = checkNotNull(likes.optJSONArray("ids")) { "读取红心状态失败，请重试" }
        return buildSet { for (i in 0 until ids.length()) add(ids.getLong(i)) }
    }
    private fun syncHeart(target: Long) {
        val desired = target !in liked
        emit { it.copy(liked = desired, message = "正在同步红心…") }
        var reason = "网络或响应异常"
        val code = try {
            val data = JSONObject().put("trackId", target).put("like", desired)
            request("/api/song/like", data, true).optInt("code", -1).also { reason = "返回码 $it" }
        } catch (e: Exception) {
            if (e is IllegalArgumentException) reason = "请重新登录以补全校验信息"
            if (e is MusicHttpError) reason = "HTTP ${e.status}"
            null
        }
        var verified = false
        val ok = MusicPolicy.synced(desired, code) {
            if (api.cookie.isEmpty() || accountId == 0L) null else runCatching {
                val ids = readLikes(accountId)
                verified = true
                target in ids
            }.getOrNull()
        }
        if (api.cookie.isEmpty()) {
            main.post { android.widget.Toast.makeText(this, "登录已过期，请重新登录", android.widget.Toast.LENGTH_LONG).show() }
            error("登录已过期，请重新登录")
        }
        if (ok) {
            if (desired) liked.add(target) else liked.remove(target)
            PetService.heart(desired)
        }
        val message = when {
            ok -> ""
            verified -> "红心同步失败（$reason），收藏列表未变"
            else -> "红心同步未确认（$reason），回查失败"
        }
        emit { if (it.id == target) it.copy(liked = target in liked, message = message) else it }
        if (!ok) main.post { if (alive) android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_LONG).show() }
    }
    private fun acceptLogin(result: JSONObject) {
        if (!alive) return
        val cookie = result.optString("sessionCookie")
        check(cookie.contains("MUSIC_U=")) { "登录未返回会话，请重新登录" }
        api.cookie = cookie; loginGeneration++
        check(authenticate()) { "登录会话无效，请重试" }
    }
    private fun promptLogin() {
        main.post { if (alive && !state.authenticated) if (loginRequests.isEmpty()) android.widget.Toast.makeText(this, "请打开 OpenClaw 登录音乐账号", android.widget.Toast.LENGTH_SHORT).show() else loginRequests.forEach { it() } }
    }
    private fun login() {
        val token = ++loginGeneration
        val key = api.call("/api/login/qrcode/unikey", JSONObject().put("type", 3), authenticated = false).optString("unikey")
        check(key.isNotBlank()) { "二维码获取失败，请重试" }
        emit { current -> current.copy(qr = "https://music.163.com/login?codekey=$key", message = "使用网易云扫码；也可使用短信登录") }
        val deadline = System.currentTimeMillis() + 180000
        fun poll() {
            if (!alive || token != loginGeneration) return
            try {
                val result = api.call("/api/login/qrcode/client/login", JSONObject().put("key", key).put("type", 3), authenticated = false)
                when (result.optInt("code")) {
                    803 -> { acceptLogin(result); return }
                    800 -> { emit { current -> current.copy(qr = "", message = "二维码已过期，请刷新") }; return }
                    802 -> emit { current -> current.copy(message = "已扫码，请在网易云确认") }
                }
                if (System.currentTimeMillis() < deadline) worker.schedule({ poll() }, 2500, TimeUnit.MILLISECONDS)
                else emit { current -> current.copy(qr = "", message = "二维码已过期，请刷新") }
            } catch (_: Exception) {
                if (api.cookie.isEmpty() && authenticated) resetSession()
                emit { it.copy(message = if (authenticated) "已登录，歌单同步失败，点播放重试" else "登录检查失败，请刷新二维码") }
            }
        }
        worker.schedule({ poll() }, 2500, TimeUnit.MILLISECONDS)
    }
    private fun fill() {
        var recyclable = emptyList<JSONObject>()
        repeat(3) { attempt ->
            val seed = if (attempt == 0 && state.id != 0L) state.id else seeds[seedIndex++ % seeds.size]
            val result = request("/api/playmode/intelligence/list", JSONObject().put("songId", seed).put("type", "fromPlayOne").put("playlistId", playlist).put("startMusicId", seeds.first()).put("count", 30))
            check(result.optInt("code") == 200) { "心动推荐暂不可用，请稍后重试" }
            val list = result.optJSONArray("data") ?: JSONArray()
            recyclable = (0 until list.length()).map { list.getJSONObject(it).optJSONObject("songInfo") ?: list.getJSONObject(it) }.filter { it.optLong("id") > 0 }.distinctBy { it.getLong("id") }
            queue.addFresh(recyclable)
            if (!queue.isEmpty()) return
        }
        queue.recycle(recyclable, state.id)
        check(!queue.isEmpty()) { "暂时没有心动推荐，请稍后重试" }
    }
    private fun next(epoch: Long) {
        if (!alive || epoch != pauseEpoch) return
        val token = ++generation
        ready = false; main.post { player?.release(); player = null }
        emit { current -> if (epoch == pauseEpoch) current.copy(playing = true, message = "正在准备下一首…") else current }
        repeat(8) {
            if (!alive || epoch != pauseEpoch) return
            if (queue.isEmpty()) {
                try { fill() } catch (e: Exception) {
                    if (api.cookie.isEmpty() || seeds.isEmpty()) throw e
                    val backup = seeds.shuffled().map { JSONObject().put("id", it) }
                    queue.addFresh(backup)
                    if (queue.isEmpty()) queue.recycle(backup, state.id)
                }
            }
            val song = queue.removeFirst(); val id = song.getLong("id")
            val result = try {
                request("/api/song/enhance/player/url", JSONObject().put("ids", "[\"$id\"]").put("br", 128000)).optJSONArray("data")?.optJSONObject(0)
            } catch (e: Exception) {
                if (api.cookie.isEmpty() || it >= 2) throw e
                return@repeat
            }
            val info = if (song.optString("name").isBlank()) try {
                request("/api/v3/song/detail", JSONObject().put("c", JSONArray().put(JSONObject().put("id", id)).toString()), true).optJSONArray("songs")?.optJSONObject(0) ?: song
            } catch (e: Exception) {
                if (api.cookie.isEmpty()) throw e
                song
            } else song
            val raw = result?.optString("url").orEmpty()
            if (result == null || result.optInt("code") != 200 || !result.isNull("freeTrialInfo") || raw.isEmpty()) return@repeat
            val url = android.net.Uri.parse(raw)
            if (url.scheme !in listOf("http", "https")) return@repeat
            if (!alive || epoch != pauseEpoch) return
            val artists = info.optJSONArray("ar") ?: info.optJSONArray("artists") ?: JSONArray()
            emit { current -> if (epoch != pauseEpoch) current else current.copy(title = info.optString("name", "未知歌曲"), artist = (0 until artists.length()).joinToString(" / ") { artists.getJSONObject(it).optString("name") }, id = id, liked = id in liked, playing = true, message = "缓冲中…") }
            main.post {
                if (!alive || token != generation || epoch != pauseEpoch || !state.playing) return@post
                foreground()
                if (audio.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) { command("pause"); return@post }
                try {
                    val fresh = MediaPlayer(); player = fresh
                    fresh.setAudioAttributes(attributes); fresh.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK)
                    fresh.setOnPreparedListener { if (alive && token == generation && state.playing) { ready = true; fresh.start(); failures = 0; emit { current -> current.copy(message = "") } } }
                    fresh.setOnCompletionListener { mediaEvent(token, false) }
                    fresh.setOnErrorListener { _, _, _ -> mediaEvent(token, true); true }
                    fresh.setDataSource(url.buildUpon().scheme("https").build().toString()); fresh.prepareAsync()
                } catch (_: Exception) { mediaEvent(token, true) }
            }
            return
        }
        error("多首歌曲不可播，已暂停。点击下一首重试")
    }
    private fun mediaEvent(token: Long, failed: Boolean) {
        val epoch = pauseEpoch
        if (!alive) return
        worker.execute {
            if (!MusicPolicy.advance(alive, state.playing, token, generation, epoch, pauseEpoch)) return@execute
            try { if (failed) { failures++; check(failures < 8) { "连续歌曲播放失败，已暂停" } }; next(epoch) }
            catch (_: Exception) {
                if (api.cookie.isEmpty()) resetSession()
                pause()
                emit { it.copy(message = if (authenticated) "自动切歌失败，请点击下一首重试" else "登录已过期，请重新登录") }
            }
        }
    }
    private fun interruptPlayback() {
        pauseEpoch++
        pause()
    }
    private fun pause() {
        emit { current -> current.copy(playing = false) }
        main.post { runCatching { if (ready) player?.pause() }; audio.abandonAudioFocusRequest(focus); stopForeground(STOP_FOREGROUND_DETACH) }
    }
    private fun resume(epoch: Long) {
        emit { current -> if (epoch != pauseEpoch) current else current.copy(playing = true, message = "") }
        main.post { if (!alive || !state.playing) return@post; foreground(); if (audio.requestAudioFocus(focus) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) runCatching { player?.start() }.onFailure { command("pause") } else command("pause") }
    }
    private fun pending(action: String): PendingIntent = PendingIntent.getService(this, action.hashCode(), Intent(this, MusicService::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    private fun notification(): Notification = Notification.Builder(this, "music").setSmallIcon(android.R.drawable.ic_media_play)
        .setContentTitle(state.title).setContentText(if (state.message.isNotBlank()) state.message else state.artist)
        .setContentIntent(PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        .setVisibility(Notification.VISIBILITY_PUBLIC).setOnlyAlertOnce(true).setOngoing(state.playing)
        .addAction(Notification.Action.Builder(android.R.drawable.ic_media_pause, if (state.playing) "暂停" else "播放", pending(if (state.playing) "pause" else "play")).build())
        .addAction(Notification.Action.Builder(android.R.drawable.ic_media_next, "下一首", pending("next")).build())
        .addAction(Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "停止", pending("stop")).build())
        .setStyle(Notification.MediaStyle().setMediaSession(media.sessionToken).setShowActionsInCompactView(0, 1, 2)).build()
    private fun foreground() { if (alive) startForeground(2401, notification()) }
    // Android 13 notification-permission exemption: this is a MediaStyle notification
    // with an active MediaSession token, never an ordinary app notification.
    @android.annotation.SuppressLint("NotificationPermission")
    private fun updateMedia(value: State) {
        media.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, value.title).putString(MediaMetadata.METADATA_KEY_ARTIST, value.artist).build())
        media.setPlaybackState(PlaybackState.Builder().setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_STOP)
            .setState(if (value.playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, if (value.playing) 1f else 0f).build())
        if (value.id != 0L) getSystemService(NotificationManager::class.java).notify(2401, notification())
    }
    override fun onTaskRemoved(rootIntent: Intent?) { stopSelf() }
    override fun onDestroy() {
        alive = false; generation++; loginGeneration++; worker.shutdownNow(); player?.release(); player = null
        audio.abandonAudioFocusRequest(focus); unregisterReceiver(noisy); media.release(); stopForeground(STOP_FOREGROUND_REMOVE)
        PetService.music(false)
        state = State(); listeners.forEach { it(state) }; super.onDestroy()
    }
}
