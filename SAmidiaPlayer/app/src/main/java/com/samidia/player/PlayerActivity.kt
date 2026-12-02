package com.samidia.player

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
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

    private var latestClima: JSONObject? = null
    private var latestNoticias = JSONArray()
    private var newsCursor = 0
    private var adsPlayedSinceWidget = 0
    @Volatile private var cachedPlayerCss: String = ""
    @Volatile private var cachedDynamicJs: String = ""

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
            fetchNoticias()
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

        webView.setBackgroundColor(Color.BLACK)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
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
        prefetchWebAssets()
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
                    fetchNoticias()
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
        val hasFooter = showClock || showWeather
        footerBar.visibility = if (hasFooter) View.VISIBLE else View.GONE

        // Evita que WebView (Telas Dinâmicas, Clima, Notícias) fique atrás do rodapé
        val footerPx = if (hasFooter) (44 * resources.displayMetrics.density).toInt() else 0
        (webView.layoutParams as? FrameLayout.LayoutParams)?.let { wlp ->
            if (wlp.bottomMargin != footerPx) {
                wlp.bottomMargin = footerPx
                webView.layoutParams = wlp
            }
        }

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

        // Intercalação de Notícias (G1/UOL/Terra) e Clima Broadcast igual ao Player Web
        val showNews = activeConfig.optBoolean("exibir_noticias", true)
        val showWeather = activeConfig.optBoolean("exibir_clima", true)
        val nFreq = activeConfig.optInt("noticias_frequencia", 2)
        val cFreq = activeConfig.optInt("clima_frequencia", 4)

        if (showNews && nFreq > 0 && adsPlayedSinceWidget == nFreq && latestNoticias.length() > 0) {
            adsPlayedSinceWidget++
            if (!showWeather || cFreq <= 0 || adsPlayedSinceWidget > maxOf(nFreq, cFreq)) {
                adsPlayedSinceWidget = 0
            }
            renderNoticia()
            return
        }

        if (showWeather && cFreq > 0 && adsPlayedSinceWidget >= cFreq && latestClima != null) {
            adsPlayedSinceWidget = 0
            renderClima()
            return
        }

        if (adsPlayedSinceWidget > maxOf(nFreq, cFreq) && (nFreq > 0 || cFreq > 0)) {
            adsPlayedSinceWidget = 0
        }

        val aleatorio = activeConfig.optBoolean("aleatorio", false)
        val idx = if (aleatorio && activePlaylist.length() > 1) {
            (0 until activePlaylist.length()).random()
        } else {
            val i = currentIndex % activePlaylist.length()
            currentIndex = (i + 1) % activePlaylist.length()
            i
        }

        adsPlayedSinceWidget++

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
                val cssBlock = if (cachedPlayerCss.isNotEmpty()) "<style>$cachedPlayerCss</style>" else "<link rel=\"stylesheet\" href=\"$serverUrl/player.css?v=3.2.6\"/>"
                val jsBlock = if (cachedDynamicJs.isNotEmpty()) "<script>$cachedDynamicJs</script>" else "<script src=\"$serverUrl/dynamic-renderer.js?v=3.2.0\"></script>"
                val ctxJson = JSONObject().apply {
                    if (latestClima != null) put("clima", latestClima)
                    put("config", activeConfig)
                }.toString()
                val dynHtml = """
                    <!DOCTYPE html><html><head><meta charset="UTF-8"/>
                    <meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no"/>
                    $cssBlock
                    $jsBlock
                    </head><body style="margin:0;background:#000;overflow:hidden;">
                    <div id="root" style="position:fixed;top:0;left:0;right:0;bottom:0;"></div>
                    <script>
                    window.onload = function(){
                      if (window.SAmidiaDynamicRenderer) {
                        window.SAmidiaDynamicRenderer.renderInto(document.getElementById('root'), ${dynObj.toString()}, $ctxJson);
                      }
                    };
                    </script></body></html>
                """.trimIndent()
                webView.alpha = 0f
                webView.visibility = View.VISIBLE
                webView.loadDataWithBaseURL(serverUrl, dynHtml, "text/html", "UTF-8", null)
                webView.animate().alpha(1f).setDuration(450L).start()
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

    private fun escapeHtml(raw: String?): String {
        if (raw.isNullOrEmpty()) return ""
        return raw
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&#39;")
    }

    private fun prefetchWebAssets() {
        thread {
            try {
                val cssConn = URL("$serverUrl/player.css?v=3.2.6").openConnection() as HttpURLConnection
                cssConn.connectTimeout = 8000
                cssConn.readTimeout = 8000
                if (cssConn.responseCode == 200) {
                    cachedPlayerCss = cssConn.inputStream.bufferedReader().use { it.readText() }
                }
            } catch (_: Exception) {}
            try {
                val jsConn = URL("$serverUrl/dynamic-renderer.js?v=3.2.0").openConnection() as HttpURLConnection
                jsConn.connectTimeout = 8000
                jsConn.readTimeout = 8000
                if (jsConn.responseCode == 200) {
                    cachedDynamicJs = jsConn.inputStream.bufferedReader().use { it.readText() }
                }
            } catch (_: Exception) {}
        }
    }

    private fun fetchNoticias() {
        if (!activeConfig.optBoolean("exibir_noticias", true)) return
        thread {
            try {
                val conn = URL("$serverUrl/api/noticias/$tvId").openConnection() as HttpURLConnection
                conn.connectTimeout = 10000
                conn.readTimeout = 10000
                if (conn.responseCode == 200) {
                    val body = conn.inputStream.bufferedReader().use { it.readText() }
                    val arr = JSONArray(body)
                    if (arr.length() > 0) {
                        runOnUiThread {
                            latestNoticias = arr
                            if (newsCursor >= arr.length()) newsCursor = 0
                        }
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun fetchWeather() {
        if (!activeConfig.optBoolean("exibir_clima", true)) {
            tvWeather.text = ""
            return
        }
        thread {
            try {
                val conn = URL("$serverUrl/api/clima/$tvId").openConnection() as HttpURLConnection
                conn.connectTimeout = 10000
                conn.readTimeout = 10000
                if (conn.responseCode == 200) {
                    val c = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                    val cidade = c.optString("cidade", "")
                    val uf = c.optString("estado", "")
                    if (cidade.isNotEmpty()) {
                        val temp = c.optInt("temperatura")
                        val umid = if (!c.isNull("umidade")) c.optInt("umidade", -1) else -1
                        val local = if (uf.isNotEmpty()) "$cidade/$uf" else cidade
                        val extra = if (umid >= 0) " • 💧 $umid%" else ""
                        runOnUiThread {
                            latestClima = c
                            tvWeather.text = "$local ${temp}°C$extra"
                        }
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun renderNoticia() {
        if (latestNoticias.length() == 0) {
            playNext()
            return
        }
        val n = latestNoticias.getJSONObject(newsCursor % latestNoticias.length())
        newsCursor = (newsCursor + 1) % latestNoticias.length()

        val titulo = n.optString("titulo", "")
        val resumo = n.optString("resumo", "")
        val fonte = n.optString("fonte", "Últimas Notícias")
        val regiaoLbl = n.optString("regiao_label", "")
        val badge = if (regiaoLbl.isNotEmpty() && !fonte.lowercase(Locale.ROOT).contains(regiaoLbl.lowercase(Locale.ROOT))) {
            "$fonte • $regiaoLbl"
        } else {
            fonte
        }
        val imagem = n.optString("imagem", "")
        val hasPhoto = imagem.startsWith("http") && !imagem.contains("fallback.jpg")

        currentMediaName = "Notícia: $titulo"
        statusPlayer = "reproduzindo"

        val html = """
            <!DOCTYPE html><html><head><meta charset="UTF-8"/>
            <meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no"/>
            <style>
              * { margin:0; padding:0; box-sizing:border-box; }
              html, body { width:100%; height:100%; overflow:hidden; background:#0b1220; font-family:Roboto,Arial,sans-serif; color:#fff; }
              .wrap { position:fixed; top:0; left:0; right:0; bottom:0; background:linear-gradient(135deg,#0f172a 0%,#1e293b 55%,#0c4a6e 100%); }
              .photo { position:absolute; top:0; left:0; width:100%; height:100%; object-fit:cover; opacity:0.9; }
              .overlay { position:absolute; left:0; right:0; bottom:0; padding:18px 24px 20px 24px; background:rgba(2,6,23,0.86); border-top:3px solid #dc2626; }
              .badge { display:inline-block; background:#dc2626; color:#fff; font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.8px; padding:4px 10px; border-radius:4px; margin-bottom:8px; }
              .title { font-size:24px; font-weight:700; line-height:1.22; color:#fff; margin-bottom:6px; }
              .resumo { font-size:14px; color:#cbd5e1; line-height:1.32; }
            </style>
            </head><body>
            <div class="wrap">
              ${if (hasPhoto) "<img class=\"photo\" src=\"${escapeHtml(imagem)}\" alt=\"\"/>" else ""}
              <div class="overlay">
                <div class="badge">${escapeHtml(badge)}</div>
                <div class="title">${escapeHtml(titulo)}</div>
                ${if (resumo.isNotEmpty()) "<div class=\"resumo\">${escapeHtml(resumo)}</div>" else ""}
              </div>
            </div>
            </body></html>
        """.trimIndent()

        webView.alpha = 0f
        webView.visibility = View.VISIBLE
        webView.loadDataWithBaseURL(serverUrl, html, "text/html", "UTF-8", null)
        webView.animate().alpha(1f).setDuration(450L).start()

        val durSec = activeConfig.optInt("noticias_duracao", 10).coerceAtLeast(5)
        armWatchdog(durSec * 1000L) { playNext() }
    }

    private fun getClimaSvg(cond: String, size: Int, isDay: Int): String {
        val d = cond.lowercase(Locale.ROOT)
        return when {
            d.contains("thunder") || d.contains("tempest") ->
                "<svg width=\"$size\" height=\"$size\" viewBox=\"0 0 64 64\"><path d=\"M18 42h29a10 10 0 0 0 2-19.8A15 15 0 0 0 20 18a11 11 0 0 0-2 24z\" fill=\"#94a3b8\"/><polygon points=\"34,36 26,50 32,50 28,60 40,45 34,45\" fill=\"#fbbf24\"/></svg>"
            d.contains("rain") || d.contains("chuva") || d.contains("garoa") ->
                "<svg width=\"$size\" height=\"$size\" viewBox=\"0 0 64 64\"><path d=\"M18 39h29a10 10 0 0 0 2-19.8A15 15 0 0 0 20 15a11 11 0 0 0-2 24z\" fill=\"#cbd5e1\"/><line x1=\"23\" y1=\"45\" x2=\"20\" y2=\"55\" stroke=\"#38bdf8\" stroke-width=\"3\" stroke-linecap=\"round\"/><line x1=\"33\" y1=\"45\" x2=\"30\" y2=\"55\" stroke=\"#38bdf8\" stroke-width=\"3\" stroke-linecap=\"round\"/><line x1=\"43\" y1=\"45\" x2=\"40\" y2=\"55\" stroke=\"#38bdf8\" stroke-width=\"3\" stroke-linecap=\"round\"/></svg>"
            d.contains("clear") || d.contains("limpo") || d.contains("sol") ->
                if (isDay == 0) "<svg width=\"$size\" height=\"$size\" viewBox=\"0 0 64 64\"><path d=\"M40 14a18 18 0 1 0 10 32 15 15 0 0 1-10-32z\" fill=\"#fde68a\"/><circle cx=\"46\" cy=\"18\" r=\"2\" fill=\"#fff\"/></svg>"
                else "<svg width=\"$size\" height=\"$size\" viewBox=\"0 0 64 64\"><circle cx=\"32\" cy=\"32\" r=\"14\" fill=\"#fbbf24\"/><g stroke=\"#fde047\" stroke-width=\"3.5\" stroke-linecap=\"round\"><line x1=\"32\" y1=\"6\" x2=\"32\" y2=\"12\"/><line x1=\"32\" y1=\"52\" x2=\"32\" y2=\"58\"/><line x1=\"6\" y1=\"32\" x2=\"12\" y2=\"32\"/><line x1=\"52\" y1=\"32\" x2=\"58\" y2=\"32\"/><line x1=\"14\" y1=\"14\" x2=\"18\" y2=\"18\"/><line x1=\"46\" y1=\"46\" x2=\"50\" y2=\"50\"/><line x1=\"14\" y1=\"50\" x2=\"18\" y2=\"46\"/><line x1=\"46\" y1=\"18\" x2=\"50\" y2=\"14\"/></g></svg>"
            d.contains("partly") || d.contains("parcial") ->
                "<svg width=\"$size\" height=\"$size\" viewBox=\"0 0 64 64\"><circle cx=\"24\" cy=\"24\" r=\"10\" fill=\"#fbbf24\"/><path d=\"M22 48h25a9 9 0 0 0 1.5-17.8A13 13 0 0 0 24 27a9.5 9.5 0 0 0-2 21z\" fill=\"#e2e8f0\"/></svg>"
            else ->
                "<svg width=\"$size\" height=\"$size\" viewBox=\"0 0 64 64\"><path d=\"M16 46h32a11 11 0 0 0 2-21.8A16 16 0 0 0 19 20a12 12 0 0 0-3 26z\" fill=\"#cbd5e1\"/></svg>"
        }
    }

    private fun renderClima() {
        val c = latestClima
        if (c == null || c.optString("cidade", "").isEmpty()) {
            playNext()
            return
        }

        val cidade = c.optString("cidade", "")
        val uf = c.optString("estado", "")
        val regiao = c.optString("regiao", "")
        val temp = c.optInt("temperatura")
        val sensacao = c.optInt("sensacao", temp)
        val minHoje = c.optInt("min_hoje", temp)
        val maxHoje = c.optInt("max_hoje", temp)
        val umidade = if (!c.isNull("umidade")) "${c.optInt("umidade")}%" else "--"
        val vento = if (!c.isNull("vento_kmh")) "${c.optInt("vento_kmh")} km/h" else "--"
        val chuva = "${c.optInt("chance_chuva", 0)}%"
        val uv = if (!c.isNull("uv_max")) "${c.optInt("uv_max")}" else "--"
        val uvNivel = c.optString("uv_nivel", "Radiação solar")
        val nascer = c.optString("nascer_sol", "")
        val por = c.optString("por_sol", "")
        val isDay = c.optInt("is_day", 1)
        val desc = c.optString("descricao", "")
        val cond = c.optString("condicao", desc)

        val bg = when {
            isDay == 0 -> "linear-gradient(135deg,#020617 0%,#0f172a 55%,#1e1b4b 100%)"
            cond.lowercase(Locale.ROOT).contains("rain") || desc.lowercase(Locale.ROOT).contains("chuva") -> "linear-gradient(135deg,#090d16 0%,#172554 55%,#1e293b 100%)"
            cond.lowercase(Locale.ROOT).contains("clear") || desc.lowercase(Locale.ROOT).contains("limpo") -> "linear-gradient(135deg,#0c4a6e 0%,#0369a1 45%,#0284c7 80%,#f59e0b 145%)"
            else -> "linear-gradient(135deg,#0f172a 0%,#1e3a5f 55%,#334155 100%)"
        }

        val isPortrait = stageContainer.height > stageContainer.width
        val prevArr = c.optJSONArray("previsao") ?: JSONArray()
        val prevBuilder = StringBuilder()
        for (i in 0 until minOf(prevArr.length(), 4)) {
            val d = prevArr.getJSONObject(i)
            val dCond = d.optString("condicao", d.optString("descricao", ""))
            prevBuilder.append(
                "<div class=\"pcol\">" +
                "<div class=\"pdia\">${escapeHtml(d.optString("dia", ""))} <span class=\"pdata\">${escapeHtml(d.optString("data_curta", ""))}</span></div>" +
                "<div class=\"pico\">${getClimaSvg(dCond, if (isPortrait) 34 else 38, 1)}</div>" +
                "<div class=\"ptemp\"><b>${d.optInt("max")}°</b> <span>${d.optInt("min")}°</span></div>" +
                "<div class=\"prain\">☔ ${d.optInt("chance_chuva", 0)}%</div>" +
                "</div>"
            )
        }

        currentMediaName = "Clima: $cidade ${temp}°C"
        statusPlayer = "reproduzindo"

        val html = """
            <!DOCTYPE html><html><head><meta charset="UTF-8"/>
            <meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no"/>
            <style>
              * { margin:0; padding:0; box-sizing:border-box; }
              html, body { width:100%; height:100%; overflow:hidden; font-family:Roboto,Arial,sans-serif; color:#fff; background:$bg; }
              .outer { display:table; width:100%; height:100%; }
              .cell { display:table-cell; vertical-align:middle; text-align:center; padding:${if (isPortrait) "16px 14px" else "14px 22px"}; }
              .card { display:inline-block; width:100%; max-width:${if (isPortrait) "560px" else "980px"}; background:rgba(15,23,42,0.76); border:1px solid rgba(148,163,184,0.28); border-radius:18px; padding:${if (isPortrait) "18px 16px" else "18px 26px"}; text-align:left; }
              .hdr { display:table; width:100%; margin-bottom:12px; }
              .hdr-l { display:table-cell; vertical-align:middle; }
              .hdr-r { display:table-cell; vertical-align:middle; text-align:right; font-size:12px; color:#cbd5e1; }
              .badge { display:inline-block; background:rgba(59,130,246,0.25); border:1px solid rgba(96,165,250,0.45); color:#bae6fd; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:1px; padding:4px 10px; border-radius:999px; }
              .hero { display:table; width:100%; padding-bottom:12px; margin-bottom:12px; border-bottom:1px solid rgba(148,163,184,0.22); }
              .hero-ico { display:table-cell; vertical-align:middle; width:${if (isPortrait) "86px" else "110px"}; text-align:center; }
              .hero-temp { display:table-cell; vertical-align:middle; width:${if (isPortrait) "130px" else "170px"}; padding-right:12px; border-right:1px solid rgba(148,163,184,0.22); }
              .temp { font-size:${if (isPortrait) "56px" else "72px"}; font-weight:700; line-height:0.95; }
              .minmax { margin-top:6px; font-size:14px; font-weight:600; }
              .cmax { color:#fbbf24; margin-right:8px; }
              .cmin { color:#7dd3fc; }
              .hero-info { display:table-cell; vertical-align:middle; padding-left:14px; }
              .cidade { font-size:${if (isPortrait) "22px" else "30px"}; font-weight:700; line-height:1.1; }
              .uf { color:#60a5fa; }
              .desc { font-size:${if (isPortrait) "15px" else "18px"}; color:#bae6fd; margin-top:4px; text-transform:capitalize; }
              .sens { font-size:13px; color:#cbd5e1; margin-top:4px; }
              .metrics { display:table; width:100%; table-layout:fixed; border-collapse:separate; border-spacing:6px; margin-bottom:10px; }
              .mrow { display:table-row; }
              .mbox { display:table-cell; background:rgba(30,41,59,0.78); border:1px solid rgba(148,163,184,0.18); border-radius:12px; padding:9px 8px; text-align:center; }
              .mlbl { font-size:11px; text-transform:uppercase; color:#94a3b8; }
              .mval { font-size:${if (isPortrait) "18px" else "20px"}; font-weight:700; margin-top:3px; }
              .msub { font-size:11px; color:#7dd3fc; }
              .ptitle { font-size:11px; text-transform:uppercase; letter-spacing:1px; color:#94a3b8; font-weight:700; margin-bottom:6px; }
              .ptbl { display:table; width:100%; table-layout:fixed; border-collapse:separate; border-spacing:6px 0; }
              .pcol { display:table-cell; background:rgba(15,23,42,0.65); border:1px solid rgba(148,163,184,0.16); border-radius:12px; text-align:center; padding:8px 4px; }
              .pdia { font-size:12px; font-weight:700; color:#e2e8f0; }
              .pdata { font-size:10px; color:#94a3b8; font-weight:400; display:block; }
              .pico { margin:4px 0; }
              .ptemp { font-size:15px; }
              .ptemp span { color:#94a3b8; font-size:13px; }
              .prain { font-size:11px; color:#7dd3fc; margin-top:2px; }
            </style>
            </head><body>
            <div class="outer"><div class="cell"><div class="card">
              <div class="hdr">
                <div class="hdr-l"><span class="badge">Previsão do Tempo${if (regiao.isNotEmpty()) " • ${escapeHtml(regiao)}" else ""}</span></div>
                <div class="hdr-r">${if (nascer.isNotEmpty() && por.isNotEmpty()) "🌅 ${escapeHtml(nascer)} • 🌇 ${escapeHtml(por)}" else ""}</div>
              </div>
              <div class="hero">
                <div class="hero-ico">${getClimaSvg(cond, if (isPortrait) 76 else 96, isDay)}</div>
                <div class="hero-temp">
                  <div class="temp">${temp}°</div>
                  <div class="minmax"><span class="cmax">↑ ${maxHoje}°</span><span class="cmin">↓ ${minHoje}°</span></div>
                </div>
                <div class="hero-info">
                  <div class="cidade">${escapeHtml(cidade)}${if (uf.isNotEmpty()) " <span class=\"uf\">${escapeHtml(uf)}</span>" else ""}</div>
                  <div class="desc">${escapeHtml(desc)}</div>
                  <div class="sens">Sensação térmica: <b>${sensacao}°C</b></div>
                </div>
              </div>
              <div class="metrics">
                ${if (isPortrait) """
                  <div class="mrow">
                    <div class="mbox"><div class="mlbl">💧 Umidade</div><div class="mval">$umidade</div><div class="msub">Ar relativo</div></div>
                    <div class="mbox"><div class="mlbl">💨 Vento</div><div class="mval">$vento</div><div class="msub">Velocidade</div></div>
                  </div>
                  <div class="mrow">
                    <div class="mbox"><div class="mlbl">☔ Chuva Hoje</div><div class="mval">$chuva</div><div class="msub">Probabilidade</div></div>
                    <div class="mbox"><div class="mlbl">☀️ Índice UV</div><div class="mval">$uv</div><div class="msub">${escapeHtml(uvNivel)}</div></div>
                  </div>
                """ else """
                  <div class="mrow">
                    <div class="mbox"><div class="mlbl">💧 Umidade</div><div class="mval">$umidade</div><div class="msub">Ar relativo</div></div>
                    <div class="mbox"><div class="mlbl">💨 Vento</div><div class="mval">$vento</div><div class="msub">Velocidade</div></div>
                    <div class="mbox"><div class="mlbl">☔ Chuva Hoje</div><div class="mval">$chuva</div><div class="msub">Probabilidade</div></div>
                    <div class="mbox"><div class="mlbl">☀️ Índice UV</div><div class="mval">$uv</div><div class="msub">${escapeHtml(uvNivel)}</div></div>
                  </div>
                """}
              </div>
              <div class="ptitle">Próximos Dias</div>
              <div class="ptbl">$prevBuilder</div>
            </div></div></div>
            </body></html>
        """.trimIndent()

        webView.alpha = 0f
        webView.visibility = View.VISIBLE
        webView.loadDataWithBaseURL(serverUrl, html, "text/html", "UTF-8", null)
        webView.animate().alpha(1f).setDuration(450L).start()

        val durSec = activeConfig.optInt("clima_duracao", 10).coerceAtLeast(5)
        armWatchdog(durSec * 1000L) { playNext() }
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
                    put("versao_player", "3.2.9-android-${BuildConfig.PLAYER_TIER}")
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
