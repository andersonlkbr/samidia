package com.samidia.player

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.SurfaceTexture
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.view.WindowManager
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

class PlayerActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var stageContainer: FrameLayout
    private lateinit var videoTexture: TextureView
    private var mediaPlayer: MediaPlayer? = null
    private var videoSurface: Surface? = null
    private lateinit var imageView: ImageView
    private lateinit var textContainer: LinearLayout
    private lateinit var textTitle: TextView
    private lateinit var textBody: TextView
    private lateinit var webView: WebView
    private lateinit var footerBar: LinearLayout
    private lateinit var tvClock: TextView
    private lateinit var tvWeather: TextView
    private lateinit var cacheManager: MediaCacheManager

    private val handler = Handler(Looper.getMainLooper())
    private val startTimeMs = System.currentTimeMillis()

    private var serverUrl = ""
    private var tvId = ""
    private var deviceToken = ""

    private var activePlaylist = JSONArray()
    private var activeConfig = JSONObject()
    private var activeVersion = "local"
    private var lastEtag: String? = null
    private var currentIndex = 0
    private var currentBitmap: Bitmap? = null
    private var currentMediaName = ""
    private var statusPlayer = "aguardando"
    private var syncProgress = 100
    private var lastError: String? = null
    private var consecutiveFailures = 0

    private var tapCount = 0
    private var lastTapTime = 0L
    private var dpadOkCount = 0
    private var lastDpadTime = 0L

    private var watchdogRunnable: Runnable? = null
    private val clockRunnable = object : Runnable {
        override fun run() {
            updateClock()
            handler.postDelayed(this, 1000)
        }
    }
    private val heartbeatRunnable = object : Runnable {
        override fun run() {
            sendHeartbeat()
            val sec = activeConfig.optInt("heartbeat_interval", 30).coerceAtLeast(10)
            handler.postDelayed(this, sec * 1000L)
        }
    }
    private val syncRunnable = object : Runnable {
        override fun run() {
            syncPlaylistFromServer(false)
            val sec = activeConfig.optInt("sync_interval", 120).coerceAtLeast(30)
            handler.postDelayed(this, sec * 1000L)
        }
    }
    private val weatherRunnable = object : Runnable {
        override fun run() {
            fetchWeather()
            handler.postDelayed(this, 10 * 60 * 1000L)
        }
    }

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        TlsTrustHelper.installIfNeeded(applicationContext)

        // Mantém tela sempre ligada de forma nativa e segura
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(R.layout.activity_player)
        hideSystemUI()

        cacheManager = MediaCacheManager(this)
        rootContainer = findViewById(R.id.rootContainer)
        stageContainer = findViewById(R.id.stageContainer)
        videoTexture = findViewById(R.id.nativeVideoTexture)
        imageView = findViewById(R.id.nativeImageView)
        textContainer = findViewById(R.id.nativeTextContainer)
        textTitle = findViewById(R.id.nativeTextTitle)
        textBody = findViewById(R.id.nativeTextBody)
        webView = findViewById(R.id.webView)
        footerBar = findViewById(R.id.footerBar)
        tvClock = findViewById(R.id.tvClock)
        tvWeather = findViewById(R.id.tvWeather)

        rootContainer.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, or, ob ->
            if ((r - l) != (or - ol) || (b - t) != (ob - ot)) {
                applyStageRotation()
            }
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        webView.webViewClient = WebViewClient()

        val prefs = getSharedPreferences("SAmidiaPrefs", Context.MODE_PRIVATE)
        serverUrl = prefs.getString("serverUrl", "") ?: ""
        tvId = prefs.getString("tvId", "") ?: ""
        deviceToken = prefs.getString("deviceToken", "") ?: ""

        if (serverUrl.isEmpty() || tvId.isEmpty()) {
            goBackToSetup()
            return
        }

        // Toque secreto (5 toques canto superior direito)
        val root = findViewById<View>(R.id.rootContainer)
        root.setOnTouchListener { v, event ->
            if (event.action == MotionEvent.ACTION_DOWN) {
                if (event.x > v.width - 150 && event.y < 150) {
                    val now = System.currentTimeMillis()
                    tapCount = if (now - lastTapTime > 3000) 1 else tapCount + 1
                    lastTapTime = now
                    if (tapCount >= 5) {
                        tapCount = 0
                        showQuickMenu()
                    }
                } else {
                    tapCount = 0
                }
            }
            false
        }

        // Offline-first: carrega imediatamente última playlist salva no disco
        val cached = cacheManager.loadActiveManifest()
        if (cached != null && cached.optJSONArray("playlist")?.length() ?: 0 > 0) {
            activePlaylist = cached.getJSONArray("playlist")
            activeConfig = cached.optJSONObject("config") ?: JSONObject()
            activeVersion = cached.optString("version", "cached")
            applyConfig()
            playNext()
        } else {
            showContingency("Sincronizando conteúdos com o servidor...")
        }

        handler.post(clockRunnable)
        handler.post(weatherRunnable)
        handler.post(heartbeatRunnable)
        syncPlaylistFromServer(cached == null)
        handler.postDelayed(syncRunnable, 120_000L)
    }

    private fun resolveFullUrl(rawUrl: String): String {
        return if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) rawUrl
        else "$serverUrl${if (rawUrl.startsWith("/")) rawUrl else "/$rawUrl"}"
    }

    private fun syncPlaylistFromServer(forceRestart: Boolean) {
        thread {
            try {
                val perfil = activeConfig.optString("perfil_video", BuildConfig.PLAYER_PROFILE)
                val conn = URL("$serverUrl/api/playlist/$tvId?perfil=$perfil").openConnection() as HttpURLConnection
                conn.connectTimeout = 15000
                conn.readTimeout = 15000
                if (deviceToken.isNotEmpty()) conn.setRequestProperty("X-Device-Token", deviceToken)
                if (!lastEtag.isNullOrEmpty()) conn.setRequestProperty("If-None-Match", lastEtag)

                val code = conn.responseCode
                if (code == 401) {
                    val errText = conn.errorStream?.bufferedReader()?.use { it.readText() } ?: ""
                    if (errText.contains("revogado")) {
                        runOnUiThread { goBackToSetup() }
                    }
                    return@thread
                }
                if (code == 304) return@thread
                if (code != 200) return@thread

                val newEtag = conn.getHeaderField("ETag")
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(body)
                val newPlaylist = json.optJSONArray("playlist") ?: return@thread
                if (newPlaylist.length() == 0) return@thread

                // Download em segundo plano SEM interromper a playlist atual (ativação atômica)
                statusPlayer = "sincronizando"
                syncProgress = 0
                val urlsToKeep = mutableSetOf<String>()
                var totalDownloads = 0
                var failedDownloads = 0

                for (i in 0 until newPlaylist.length()) {
                    val item = newPlaylist.getJSONObject(i)
                    val tipo = item.optString("tipo")
                    val rawUrl = item.optString("url", "")
                    if ((tipo == "imagem" || tipo == "video") && rawUrl.isNotEmpty()) {
                        totalDownloads++
                        val full = resolveFullUrl(rawUrl)
                        urlsToKeep.add(full)
                        val sha = item.optString("sha256", "")
                        val file = cacheManager.downloadIfNeeded(full, sha.ifEmpty { null })
                        if (file == null) failedDownloads++
                        syncProgress = ((i + 1) * 100) / newPlaylist.length()
                    }
                }

                // Não substitui playlist funcional por playlist completamente falha
                if (activePlaylist.length() > 0 && totalDownloads > 0 && failedDownloads == totalDownloads) {
                    statusPlayer = "reproduzindo"
                    syncProgress = 100
                    lastError = "Falha ao baixar novas mídias; mantendo playlist anterior."
                    return@thread
                }

                cacheManager.saveActiveManifest(body)
                cacheManager.cleanupOrphans(urlsToKeep)
                lastEtag = newEtag

                runOnUiThread {
                    val wasEmpty = activePlaylist.length() == 0
                    activePlaylist = newPlaylist
                    activeConfig = json.optJSONObject("config") ?: JSONObject()
                    activeVersion = json.optString("version", "v3")
                    syncProgress = 100
                    lastError = null
                    applyConfig()
                    fetchWeather()
                    if (wasEmpty || forceRestart) {
                        currentIndex = 0
                        playNext()
                    }
                }
            } catch (_: Exception) {
                // Offline: continua exibindo playlist local
            }
        }
    }

    private fun applyConfig() {
        val orient = activeConfig.optString("orientacao", "horizontal")
        val rot = activeConfig.optInt("rotacao", 0)

        // Quando há rotação por software (90°/180°/270°), mantém landscape físico e gira o palco via software
        // (funciona em 100% das TV Boxes / MediaBoxes HDMI que ignoram SCREEN_ORIENTATION_PORTRAIT)
        requestedOrientation = if (rot == 90 || rot == 180 || rot == 270) {
            ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        } else if (orient == "vertical") {
            ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        } else {
            ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        }

        val showClock = activeConfig.optBoolean("exibir_relogio", true)
        val showWeather = activeConfig.optBoolean("exibir_clima", true)
        footerBar.visibility = if (!showClock && !showWeather) View.GONE else View.VISIBLE

        val fit = activeConfig.optString("modo_exibicao", "cover")
        imageView.scaleType = when (fit) {
            "contain" -> ImageView.ScaleType.FIT_CENTER
            "fill" -> ImageView.ScaleType.FIT_XY
            "center" -> ImageView.ScaleType.CENTER_INSIDE
            else -> ImageView.ScaleType.CENTER_CROP
        }

        rootContainer.post { applyStageRotation() }
    }

    private fun applyStageRotation() {
        val rootW = rootContainer.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels
        val rootH = rootContainer.height.takeIf { it > 0 } ?: resources.displayMetrics.heightPixels
        if (rootW <= 0 || rootH <= 0) return

        val orient = activeConfig.optString("orientacao", "horizontal")
        val cfgRot = activeConfig.optInt("rotacao", 0)
        // Se configurado como vertical e a TV Box manteve HDMI em paisagem (rootW > rootH), aplica 90° automático
        val effectiveRot = when {
            cfgRot == 90 || cfgRot == 180 || cfgRot == 270 -> cfgRot
            orient == "vertical" && rootW > rootH -> 90
            else -> 0
        }

        val overscanPct = activeConfig.optInt("margem_overscan", 0).coerceIn(0, 12)
        val safeW = (rootW * (100 - overscanPct * 2) / 100f).toInt().coerceAtLeast(100)
        val safeH = (rootH * (100 - overscanPct * 2) / 100f).toInt().coerceAtLeast(100)

        val swapped = (effectiveRot == 90 || effectiveRot == 270)
        val targetW = if (swapped) safeH else safeW
        val targetH = if (swapped) safeW else safeH

        val lp = (stageContainer.layoutParams as? FrameLayout.LayoutParams)
            ?: FrameLayout.LayoutParams(targetW, targetH, Gravity.CENTER)
        lp.width = targetW
        lp.height = targetH
        lp.gravity = Gravity.CENTER
        stageContainer.layoutParams = lp
        stageContainer.pivotX = targetW / 2f
        stageContainer.pivotY = targetH / 2f
        stageContainer.rotation = effectiveRot.toFloat()
    }

    private fun releaseVideoPlayer() {
        try {
            mediaPlayer?.setOnPreparedListener(null)
            mediaPlayer?.setOnCompletionListener(null)
            mediaPlayer?.setOnErrorListener(null)
            mediaPlayer?.stop()
        } catch (_: Exception) {}
        try { mediaPlayer?.release() } catch (_: Exception) {}
        mediaPlayer = null
        try { videoSurface?.release() } catch (_: Exception) {}
        videoSurface = null
        videoTexture.surfaceTextureListener = null
        videoTexture.visibility = View.GONE
    }

    private fun clearActiveViews() {
        watchdogRunnable?.let { handler.removeCallbacks(it) }
        watchdogRunnable = null

        releaseVideoPlayer()

        imageView.setImageDrawable(null)
        currentBitmap?.let { if (!it.isRecycled) it.recycle() }
        currentBitmap = null
        imageView.visibility = View.GONE

        textContainer.visibility = View.GONE
        webView.loadUrl("about:blank")
        webView.visibility = View.GONE
    }

    private fun armWatchdog(ms: Long, action: () -> Unit) {
        watchdogRunnable?.let { handler.removeCallbacks(it) }
        val r = Runnable { action() }
        watchdogRunnable = r
        handler.postDelayed(r, ms)
    }

    private fun playNext() {
        clearActiveViews()
        if (activePlaylist.length() == 0) {
            showContingency("Aguardando conteúdo do painel...")
            return
        }

        val aleatorio = activeConfig.optBoolean("aleatorio", false)
        val idx = if (aleatorio && activePlaylist.length() > 1) {
            (0 until activePlaylist.length()).random()
        } else {
            val i = currentIndex % activePlaylist.length()
            currentIndex = (i + 1) % activePlaylist.length()
            i
        }

        val item = activePlaylist.getJSONObject(idx)
        val id = item.optString("id", "")
        val campanhaId = item.optString("campanha_id", "")
        val tipo = item.optString("tipo", "imagem")
        val nome = item.optString("nome", id)
        val rawUrl = item.optString("url", "")
        val durSec = item.optInt("duracao", if (tipo == "video") 20 else 10).coerceAtLeast(3)
        val inicioMs = System.currentTimeMillis()

        currentMediaName = nome
        statusPlayer = "reproduzindo"

        fun reportEnd(ok: Boolean, err: String? = null) {
            if (ok) {
                consecutiveFailures = 0
                lastError = null
            } else {
                consecutiveFailures++
                lastError = err
            }
            if (id != "fallback") {
                val fimMs = System.currentTimeMillis()
                cacheManager.enqueuePoP(JSONObject().apply {
                    put("evento_id", "and_${inicioMs}_${(1000..999999).random()}")
                    put("tv_id", tvId)
                    if (campanhaId.isNotEmpty()) put("campanha_id", campanhaId)
                    put("midia_id", id)
                    put("tipo", tipo)
                    put("inicio", inicioMs)
                    put("fim", fimMs)
                    put("duracao", ((fimMs - inicioMs) / 1000L).toInt())
                    put("concluida", ok)
                    if (!err.isNullOrEmpty()) put("erro", err)
                })
            }
            if (!ok && consecutiveFailures >= maxOf(activePlaylist.length(), 3)) {
                showContingency("Aguardando mídias válidas...")
            } else {
                playNext()
            }
        }

        when (tipo) {
            "texto" -> {
                textTitle.text = nome
                textBody.text = item.optString("conteudo_texto", "")
                textContainer.visibility = View.VISIBLE
                armWatchdog(durSec * 1000L) { reportEnd(true) }
            }
            "html" -> {
                webView.visibility = View.VISIBLE
                webView.loadDataWithBaseURL(serverUrl, item.optString("conteudo_texto", ""), "text/html", "UTF-8", null)
                armWatchdog(durSec * 1000L) { reportEnd(true) }
            }
            "dynamic_screen" -> {
                val dynObj = item.optJSONObject("dynamic_screen")
                if (dynObj == null) {
                    reportEnd(false, "Dados de tela dinâmica ausentes")
                    return
                }
                val dynHtml = """
                    <!DOCTYPE html><html><head><meta charset="UTF-8"/>
                    <link rel="stylesheet" href="$serverUrl/player.css?v=3.2.6"/>
                    <script src="$serverUrl/dynamic-renderer.js?v=3.2.0"></script>
                    </head><body style="margin:0;background:#000;overflow:hidden;">
                    <div id="root" style="position:fixed;top:0;left:0;right:0;bottom:0;"></div>
                    <script>
                    window.onload = function(){
                      if (window.SAmidiaDynamicRenderer) {
                        window.SAmidiaDynamicRenderer.renderInto(document.getElementById('root'), ${dynObj.toString()}, {});
                      }
                    };
                    </script></body></html>
                """.trimIndent()
                webView.visibility = View.VISIBLE
                webView.loadDataWithBaseURL(serverUrl, dynHtml, "text/html", "UTF-8", null)
                armWatchdog(durSec * 1000L) { reportEnd(true) }
            }
            "imagem" -> {
                val fullUrl = resolveFullUrl(rawUrl)
                val localFile = cacheManager.getLocalFileForUrl(fullUrl)
                if (!localFile.exists()) {
                    reportEnd(false, "Imagem ainda não disponível no cache local")
                    return
                }
                val bmp = decodeSampledBitmap(localFile, resources.displayMetrics.widthPixels, resources.displayMetrics.heightPixels)
                if (bmp == null) {
                    reportEnd(false, "Falha ao decodificar imagem")
                    return
                }
                currentBitmap = bmp
                imageView.alpha = 0f
                imageView.setImageBitmap(bmp)
                imageView.visibility = View.VISIBLE
                imageView.animate().alpha(1f).setDuration(650L).start()
                armWatchdog(durSec * 1000L) { reportEnd(true) }
            }
            "video" -> {
                val fullUrl = resolveFullUrl(rawUrl)
                val localFile = cacheManager.getLocalFileForUrl(fullUrl)
                val uri = if (localFile.exists()) Uri.fromFile(localFile) else Uri.parse(fullUrl)
                videoTexture.visibility = View.VISIBLE

                fun startMediaOnSurface(st: SurfaceTexture) {
                    try {
                        val surf = Surface(st)
                        videoSurface = surf
                        val mp = MediaPlayer()
                        mediaPlayer = mp
                        mp.setDataSource(this@PlayerActivity, uri)
                        mp.setSurface(surf)
                        mp.setOnPreparedListener { player ->
                            val vol = activeConfig.optInt("volume", 0).coerceIn(0, 100) / 100f
                            player.setVolume(vol, vol)
                            player.start()
                        }
                        mp.setOnCompletionListener { reportEnd(true) }
                        mp.setOnErrorListener { _, what, extra ->
                            reportEnd(false, "Erro MediaPlayer ($what/$extra)")
                            true
                        }
                        mp.prepareAsync()
                    } catch (e: Exception) {
                        reportEnd(false, "Erro ao iniciar vídeo: ${e.message}")
                    }
                }

                if (videoTexture.isAvailable && videoTexture.surfaceTexture != null) {
                    startMediaOnSurface(videoTexture.surfaceTexture!!)
                } else {
                    videoTexture.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                        override fun onSurfaceTextureAvailable(st: SurfaceTexture, w: Int, h: Int) {
                            videoTexture.surfaceTextureListener = null
                            startMediaOnSurface(st)
                        }
                        override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, w: Int, h: Int) {}
                        override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean = true
                        override fun onSurfaceTextureUpdated(st: SurfaceTexture) {}
                    }
                }
                armWatchdog((durSec + 15) * 1000L) { reportEnd(true) }
            }
            else -> reportEnd(false, "Tipo não suportado: $tipo")
        }
    }

    private fun decodeSampledBitmap(file: File, reqW: Int, reqH: Int): Bitmap? {
        return try {
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(file.absolutePath, opts)
            var inSample = 1
            if (opts.outHeight > reqH || opts.outWidth > reqW) {
                val halfH = opts.outHeight / 2
                val halfW = opts.outWidth / 2
                while ((halfH / inSample) >= reqH && (halfW / inSample) >= reqW) inSample *= 2
            }
            BitmapFactory.decodeFile(file.absolutePath, BitmapFactory.Options().apply { inSampleSize = inSample })
        } catch (_: Throwable) {
            null
        }
    }

    private fun showContingency(subtitle: String) {
        clearActiveViews()
        statusPlayer = "erro"
        textTitle.text = activeConfig.optString("tela_contingencia_texto", "SAmídia Digital Signage")
        textBody.text = subtitle
        textContainer.visibility = View.VISIBLE
        armWatchdog(15_000L) {
            consecutiveFailures = 0
            syncPlaylistFromServer(true)
            if (activePlaylist.length() > 0) playNext() else showContingency(subtitle)
        }
    }

    private fun updateClock() {
        val fmt = SimpleDateFormat("EEEE - dd/MM/yyyy - HH:mm", Locale("pt", "BR"))
        val txt = fmt.format(Date())
        tvClock.text = txt.replaceFirstChar { it.uppercase() }
    }

    private fun fetchWeather() {
        if (!activeConfig.optBoolean("exibir_clima", true)) {
            tvWeather.text = ""
            return
        }
        thread {
            try {
                val conn = URL("$serverUrl/api/clima/$tvId").openConnection() as HttpURLConnection
                conn.connectTimeout = 8000
                conn.readTimeout = 8000
                if (conn.responseCode == 200) {
                    val c = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                    val cidade = c.optString("cidade", "")
                    val uf = c.optString("estado", "")
                    if (cidade.isNotEmpty()) {
                        val temp = c.optInt("temperatura")
                        val local = if (uf.isNotEmpty()) "$cidade/$uf" else cidade
                        runOnUiThread { tvWeather.text = "$local ${temp}°C" }
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun sendHeartbeat() {
        thread {
            try {
                val conn = URL("$serverUrl/api/ping/$tvId").openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.connectTimeout = 10000
                conn.readTimeout = 10000
                conn.setRequestProperty("Content-Type", "application/json")
                if (deviceToken.isNotEmpty()) conn.setRequestProperty("X-Device-Token", deviceToken)
                conn.doOutput = true

                val body = JSONObject().apply {
                    put("status_player", statusPlayer)
                    put("versao_android", "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
                    put("versao_player", "3.2.8-android-${BuildConfig.PLAYER_TIER}")
                    put("navegador", "Native TextureView (${Build.MODEL})")
                    put("resolucao", "${resources.displayMetrics.widthPixels}x${resources.displayMetrics.heightPixels}")
                    put("armazenamento_livre", cacheManager.getAvailableBytes())
                    put("armazenamento_total", cacheManager.getTotalBytes())
                    put("playlist_ativa", activeVersion)
                    put("midia_atual", currentMediaName)
                    put("progresso_sync", syncProgress)
                    if (!lastError.isNullOrEmpty()) put("ultimo_erro", lastError)
                    put("uptime_segundos", (System.currentTimeMillis() - startTimeMs) / 1000L)
                }
                OutputStreamWriter(conn.outputStream).use { it.write(body.toString()) }

                if (conn.responseCode == 401) {
                    val err = conn.errorStream?.bufferedReader()?.use { it.readText() } ?: ""
                    if (err.contains("revogado")) runOnUiThread { goBackToSetup() }
                    return@thread
                }

                if (conn.responseCode == 200) {
                    val resp = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                    val cmds = resp.optJSONArray("comandos")
                    if (cmds != null) {
                        for (i in 0 until cmds.length()) {
                            handleRemoteCommand(cmds.getJSONObject(i))
                        }
                    }
                    flushPoPQueue()
                }
            } catch (_: Exception) {}
        }
    }

    private fun flushPoPQueue() {
        val queue = cacheManager.loadPoPQueue()
        if (queue.length() == 0) return
        val batch = JSONArray()
        val count = minOf(queue.length(), 40)
        for (i in 0 until count) batch.put(queue.get(i))

        try {
            val conn = URL("$serverUrl/api/relatorio").openConnection() as HttpURLConnection
            conn.requestMethod = "POST"
            conn.connectTimeout = 10000
            conn.readTimeout = 10000
            conn.setRequestProperty("Content-Type", "application/json")
            if (deviceToken.isNotEmpty()) conn.setRequestProperty("X-Device-Token", deviceToken)
            conn.doOutput = true
            OutputStreamWriter(conn.outputStream).use {
                it.write(JSONObject().put("tv_id", tvId).put("eventos", batch).toString())
            }
            if (conn.responseCode in 200..299) {
                cacheManager.removePoPPrefix(count)
            }
        } catch (_: Exception) {}
    }

    private fun ackCommand(cmdId: String, status: String, result: JSONObject? = null) {
        thread {
            try {
                val conn = URL("$serverUrl/api/tv/$tvId/comando/$cmdId/ack").openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.setRequestProperty("Content-Type", "application/json")
                if (deviceToken.isNotEmpty()) conn.setRequestProperty("X-Device-Token", deviceToken)
                conn.doOutput = true
                val body = JSONObject().put("status", status)
                if (result != null) body.put("resultado", result)
                OutputStreamWriter(conn.outputStream).use { it.write(body.toString()) }
                conn.responseCode
            } catch (_: Exception) {}
        }
    }

    private fun handleRemoteCommand(cmd: JSONObject) {
        val id = cmd.optString("id")
        val tipo = cmd.optString("tipo")
        val payload = cmd.optJSONObject("payload")

        when (tipo) {
            "atualizar_playlist", "sincronizar" -> {
                lastEtag = null
                syncPlaylistFromServer(true)
                ackCommand(id, "executado")
            }
            "reiniciar_reproducao" -> {
                runOnUiThread { currentIndex = 0; playNext() }
                ackCommand(id, "executado")
            }
            "recarregar_player" -> {
                ackCommand(id, "executado")
                runOnUiThread { recreate() }
            }
            "limpar_cache" -> {
                cacheManager.clearAllMedia()
                lastEtag = null
                syncPlaylistFromServer(true)
                ackCommand(id, "executado")
            }
            "alterar_orientacao" -> {
                if (payload != null) {
                    if (payload.has("orientacao")) activeConfig.put("orientacao", payload.optString("orientacao", "horizontal"))
                    if (payload.has("rotacao")) activeConfig.put("rotacao", payload.optInt("rotacao", 0))
                    runOnUiThread { applyConfig() }
                }
                ackCommand(id, "executado")
            }
            "alterar_volume" -> {
                val vol = payload?.optInt("volume", 0) ?: 0
                activeConfig.put("volume", vol)
                val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
                val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
                am.setStreamVolume(AudioManager.STREAM_MUSIC, (max * vol) / 100, 0)
                ackCommand(id, "executado")
            }
            "diagnostico" -> {
                val info = JSONObject().apply {
                    put("tier", BuildConfig.PLAYER_TIER)
                    put("android", Build.VERSION.RELEASE)
                    put("api", Build.VERSION.SDK_INT)
                    put("modelo", Build.MODEL)
                    put("free_bytes", cacheManager.getAvailableBytes())
                }
                ackCommand(id, "executado", info)
            }
            else -> ackCommand(id, "nao_suportado", JSONObject().put("motivo", "Comando não suportado nesta variante Android"))
        }
    }

    private fun showQuickMenu() {
        AlertDialog.Builder(this)
            .setTitle("SAmídia Player (${BuildConfig.PLAYER_TIER})")
            .setItems(arrayOf("Forçar Sincronização", "Limpar Cache Local", "Desvincular Dispositivo")) { _, which ->
                when (which) {
                    0 -> { lastEtag = null; syncPlaylistFromServer(true) }
                    1 -> { cacheManager.clearAllMedia(); lastEtag = null; syncPlaylistFromServer(true) }
                    2 -> goBackToSetup()
                }
            }
            .setNegativeButton("Fechar", null)
            .show()
    }

    private fun hideSystemUI() {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_FULLSCREEN
            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemUI()
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK) return true
        if (keyCode == KeyEvent.KEYCODE_MENU) {
            showQuickMenu()
            return true
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER) {
            val now = System.currentTimeMillis()
            dpadOkCount = if (now - lastDpadTime > 3000) 1 else dpadOkCount + 1
            lastDpadTime = now
            if (dpadOkCount >= 5) {
                dpadOkCount = 0
                showQuickMenu()
            }
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    private fun goBackToSetup() {
        getSharedPreferences("SAmidiaPrefs", Context.MODE_PRIVATE).edit().clear().apply()
        startActivity(Intent(this, SetupActivity::class.java))
        finish()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        clearActiveViews()
        super.onDestroy()
    }
}
