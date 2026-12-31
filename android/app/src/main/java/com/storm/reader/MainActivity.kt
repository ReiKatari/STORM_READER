package com.storm.reader

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.ActivityManager
import android.app.GameManager
import android.app.GameState
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale
import kotlin.concurrent.thread

class MainActivity : Activity() {

    companion object {
        private const val REQ_STORAGE = 1001
        private const val REQ_NOTIFY = 1002
        private const val REQ_RECORD_AUDIO = 1003
        private const val REQ_PICK_BOOKS = 2001
        private const val REQ_PICK_FOLDER = 2002
        private const val REQ_PICK_COVER = 2003
        private const val REQ_PICK_BACKUP = 2004
        private const val REQ_PICK_FONT = 2005
        private const val PREF_SAF_FOLDERS = "storm_saf_folders"
        private const val KEY_SAF_LIST = "folders"
        private const val DEFAULT_DAY_BG_HEX = "#F8FAFD"
        private const val MONOLITH_PREFS = "storm_monolith_prefs"
        private const val PREF_THEME = "theme_id"
        private const val PREF_ACCENT = "accent_hex"
        private const val PREF_LANG = "lang_code"

        fun normalizeMonolithTheme(raw: String?): String {
            val k = (raw ?: "midnight").trim().lowercase(Locale.ROOT).replace("-", "_")
            return when (k) {
                "day", "t01", "storm_day" -> "day"
                "night", "t02", "storm_night" -> "night"
                "midnight", "t03", "storm_midnight" -> "midnight"
                "dream", "t04", "storm_dream" -> "dream"
                "elements", "t05", "storm_elements" -> "elements"
                "gothic", "t06", "storm_gothic" -> "gothic"
                "energy", "t07", "storm_energy" -> "energy"
                "blade", "t08", "storm_blade" -> "blade"
                "electro", "t09", "storm_electro" -> "electro"
                "fantasy", "t10", "storm_fantasy" -> "fantasy"
                "cyberpunk_2077", "cyberpunk", "t11", "storm_cyberpunk_2077" -> "cyberpunk_2077"
                "warhammer_40k", "warhammer", "t12", "storm_warhammer_40k" -> "warhammer_40k"
                "city", "t13", "storm_city" -> "city"
                else -> "midnight"
            }
        }

        fun resolveMonolithBgColor(themeId: String): Int {
            return when (normalizeMonolithTheme(themeId)) {
                "day" -> Color.parseColor("#F8FAFD")
                "night" -> Color.parseColor("#06070A")
                "midnight" -> Color.parseColor("#0A091C")
                "dream" -> Color.parseColor("#E4D2FC")
                "elements" -> Color.parseColor("#EFEDE4")
                "gothic" -> Color.parseColor("#100B14")
                "energy" -> Color.parseColor("#09121E")
                "blade" -> Color.parseColor("#0F1216")
                "electro" -> Color.parseColor("#061522")
                "fantasy" -> Color.parseColor("#130E24")
                "cyberpunk_2077" -> Color.parseColor("#08070C")
                "warhammer_40k" -> Color.parseColor("#0B0908")
                "city" -> Color.parseColor("#B9C3D1")
                else -> Color.parseColor("#F8FAFD")
            }
        }

        private val BOOK_EXTENSIONS = setOf(
            "epub", "fb2", "zip", "pdf", "djvu", "djv",
            "mobi", "azw", "azw3", "prc", "docx", "odt",
            "rtf", "cbz", "cbt", "txt", "md", "html", "htm"
        )
    }

    private data class SafFolderEntry(
        val uri: String,
        val label: String,
        val recursive: Boolean
    )

    private var currentThemeId: String = "midnight"
    private var currentAccentHex: String = "#8B5CF6"
    private var currentLangCode: String = "en"
    private lateinit var webView: WebView
    @Volatile private var serverPort: Int = 0
    @Volatile private var sessionToken: String = ""
    private var pendingWatch: Boolean = false
    private var pendingRecursive: Boolean = true
    private var pendingCoverBookId: String = ""
    private var pendingWebPermReq: PermissionRequest? = null
    private var awaitingAudioPermResult: Boolean = false
    private var storagePromoted: Boolean = false
    private var lastBackMs: Long = 0L
    private var requestedPermsOnce: Boolean = false
    private var backCallback: OnBackInvokedCallback? = null
    @Volatile private var uiReady: Boolean = false
    private val pendingIntentUris = mutableListOf<Uri>()
    private var lastNonImeBotPx: Int = 0
    private var systemBarColor: Int = Color.TRANSPARENT
    private var systemBarIsLight: Boolean = true
    private var hasCustomSystemBarTheme: Boolean = false
    @Volatile private var isImmersiveFullscreen: Boolean = true

    private val stormRoot: File
        get() = File(Environment.getExternalStorageDirectory(), "STORM READER")

    private fun hasAllFilesAccess(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Environment.isExternalStorageManager()
        } else {
            checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun activeDataDir(): File {
        return if (hasAllFilesAccess()) {
            stormRoot.also { ensureSubdirs(it) }
        } else {
            File(filesDir, "storm_reader_fallback").also { ensureSubdirs(it) }
        }
    }

    private fun ensureSubdirs(root: File) {
        try {
            root.mkdirs()
            for (sub in listOf("settings", "books", "covers", "backups", "updates", "exports", "logs")) {
                File(root, sub).mkdirs()
            }
        } catch (e: Exception) {
            android.util.Log.d("StormReader", "Ignored non-fatal error: ${e.message}")
        }
    }

    private fun detectOsLanguage(): String {
        val loc = Locale.getDefault()
        return when (loc.language.lowercase(Locale.ROOT)) {
            "de" -> "de"
            "en" -> "en"
            "es" -> "es"
            "fr" -> "fr"
            "it" -> "it"
            "pt" -> "pt-BR"
            "vi" -> "vi"
            "be" -> "be"
            "ru" -> "ru"
            "uk" -> "uk"
            "ur" -> "ur"
            "ar" -> "ar"
            "hi" -> "hi"
            "bn" -> "bn"
            "ja" -> "ja"
            "zh" -> "zh"
            else -> "en"
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
            window.isStatusBarContrastEnforced = false
        }
        enablePhoneGameBoosterIntegration()

        storagePromoted = hasAllFilesAccess()
        val dataDirSnapshot = activeDataDir()
        val filesDirPath = filesDir.absolutePath
        val langCode = detectOsLanguage()

        val prefs = getSharedPreferences(MONOLITH_PREFS, Context.MODE_PRIVATE)
        currentThemeId = normalizeMonolithTheme(prefs.getString(PREF_THEME, "midnight"))
        currentAccentHex = prefs.getString(PREF_ACCENT, "#8B5CF6") ?: "#8B5CF6"
        currentLangCode = prefs.getString(PREF_LANG, detectOsLanguage()) ?: detectOsLanguage()

        webView = WebView(this)
        webView.setBackgroundColor(resolveMonolithBgColor(currentThemeId))
        val ws = webView.settings
        ws.javaScriptEnabled = true
        ws.domStorageEnabled = true
        ws.databaseEnabled = true
        ws.allowFileAccess = false
        ws.allowContentAccess = false
        ws.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        ws.cacheMode = WebSettings.LOAD_DEFAULT
        ws.setSupportZoom(false)
        ws.builtInZoomControls = false
        ws.displayZoomControls = false
        ws.useWideViewPort = true
        ws.loadWithOverviewMode = true
        ws.mediaPlaybackRequiresUserGesture = false

        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        cm.setAcceptThirdPartyCookies(webView, false)

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val origin = request.origin
                val port = serverPort
                val originOk = port > 0 &&
                    origin != null &&
                    origin.scheme == "http" &&
                    origin.host == "127.0.0.1" &&
                    origin.port == port
                val res = request.resources
                val audioOnly = res != null &&
                    res.isNotEmpty() &&
                    res.all { it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }
                if (!originOk || !audioOnly) {
                    runCatching { request.deny() }
                    return
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    runOnUiThread {
                        runCatching {
                            request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                        }
                    }
                    return
                }
                runOnUiThread {
                    pendingWebPermReq?.let { stale ->
                        runCatching { stale.deny() }
                    }
                    pendingWebPermReq = request
                    awaitingAudioPermResult = true
                    requestPermissions(
                        arrayOf(Manifest.permission.RECORD_AUDIO),
                        REQ_RECORD_AUDIO
                    )
                }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest?) {
                runOnUiThread {
                    if (request != null && pendingWebPermReq === request) {
                        pendingWebPermReq = null
                        awaitingAudioPermResult = false
                    }
                }
            }
        }
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                val uri = request?.url ?: return super.shouldInterceptRequest(view, request)
                val path = uri.path ?: return super.shouldInterceptRequest(view, request)
                if (path.startsWith("/sanctuary/tex/") || path.startsWith("/sanctuary/")) {
                    val rawEncoded = uri.encodedPath ?: ""
                    val file = if (path.startsWith("/sanctuary/tex/")) {
                        path.removePrefix("/sanctuary/tex/")
                    } else {
                        path.removePrefix("/sanctuary/")
                    }
                    val rawSafe = !rawEncoded.contains("..") &&
                        !rawEncoded.contains("%2e", ignoreCase = true) &&
                        !rawEncoded.contains("%5c", ignoreCase = true)
                    if (rawSafe && isSafeNestedAssetPath(file)) {
                        val stream = runCatching { assets.open("sanctuary/$file") }.getOrNull()
                        if (stream != null) {
                            val mime = when {
                                file.endsWith(".webp", true) -> "image/webp"
                                file.endsWith(".png", true) -> "image/png"
                                file.endsWith(".jpg", true) || file.endsWith(".jpeg", true) -> "image/jpeg"
                                file.endsWith(".svg", true) -> "image/svg+xml"
                                file.endsWith(".json", true) -> "application/json"
                                file.endsWith(".glb", true) -> "model/gltf-binary"
                                file.endsWith(".gltf", true) -> "model/gltf+json"
                                file.endsWith(".ogg", true) -> "audio/ogg"
                                file.endsWith(".mp3", true) -> "audio/mpeg"
                                file.endsWith(".wav", true) -> "audio/wav"
                                else -> "application/octet-stream"
                            }
                            val port = serverPort
                            val headers = mutableMapOf(
                                "Cache-Control" to "public, max-age=86400",
                                "X-Content-Type-Options" to "nosniff"
                            )
                            if (port > 0) {
                                headers["Access-Control-Allow-Origin"] = "http://127.0.0.1:$port"
                            }
                            return WebResourceResponse(
                                mime,
                                if (mime == "application/json" || mime == "image/svg+xml") "utf-8" else null,
                                200,
                                "OK",
                                headers,
                                stream
                            )
                        }
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val u = request?.url?.toString() ?: return false
                val port = serverPort
                if (u == "about:blank" || (port > 0 && u.startsWith("http://127.0.0.1:$port/"))) return false
                if (u.startsWith("https://") || u.startsWith("http://")) {
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u))) }
                }
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pushSafeInsets()
                scheduleUiReadyCheck()
            }
        }
        webView.addJavascriptInterface(AndroidBridge(), "StormAndroid")
        setContentView(webView)
        webView.isFocusable = true
        webView.isFocusableInTouchMode = true
        webView.requestFocus()
        applyImmersiveFullscreen()
        window.decorView.post {
            if (!isFinishing && !isDestroyed) {
                if (isImmersiveFullscreen) {
                    applyImmersiveFullscreen()
                }
                if (!requestedPermsOnce) {
                    requestedPermsOnce = true
                    ensurePermissionsOnStart()
                }
            }
        }

        webView.setOnApplyWindowInsetsListener { _, insets ->
            pushSafeInsets(insets)
            insets
        }

        thread(name = "storm-server-boot") {
            val endpoint = RustCore.startServer(
                dataDirSnapshot.absolutePath,
                filesDirPath,
                langCode
            )
            val parts = endpoint.split(":", limit = 2)
            val port = parts.getOrNull(0)?.toIntOrNull() ?: 0
            val token = parts.getOrNull(1) ?: ""
            runOnUiThread {
                serverPort = port
                sessionToken = token
                if (!isFinishing && !isDestroyed && port > 0) {
                    webView.loadUrl("http://127.0.0.1:$port/?token=$token")
                }
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val cb = OnBackInvokedCallback { dispatchBackToWebView() }
            backCallback = cb
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                cb
            )
        }
        handleIncomingIntent(intent)
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        if (intent != null) handleIncomingIntent(intent)
    }

    override fun onPause() {
        if (!awaitingAudioPermResult) {
            pendingWebPermReq?.let { req ->
                runCatching { req.deny() }
                pendingWebPermReq = null
            }
        }
        if (::webView.isInitialized) {
            runCatching {
                webView.evaluateJavascript("window.__stormOnAppPause && window.__stormOnAppPause();", null)
                webView.onPause()
                webView.pauseTimers()
            }
        }
        super.onPause()
    }

    override fun onStop() {
        awaitingAudioPermResult = false
        pendingWebPermReq?.let { req ->
            runCatching { req.deny() }
            pendingWebPermReq = null
        }
        super.onStop()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_RECORD_AUDIO) {
            awaitingAudioPermResult = false
            val granted = grantResults.isNotEmpty() &&
                grantResults[0] == PackageManager.PERMISSION_GRANTED
            val req = pendingWebPermReq
            pendingWebPermReq = null
            if (req != null) {
                runCatching {
                    if (granted) {
                        req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                    } else {
                        req.deny()
                    }
                }
            }
            if (::webView.isInitialized) {
                val jsVal = if (granted) "true" else "false"
                webView.post {
                    if (!isFinishing && !isDestroyed) {
                        runCatching {
                            webView.evaluateJavascript(
                                "window.__stormOnAudioPermResult && window.__stormOnAudioPermResult($jsVal);",
                                null
                            )
                        }
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) {
            runCatching {
                webView.onResume()
                webView.resumeTimers()
                webView.evaluateJavascript("window.__stormOnAppResume && window.__stormOnAppResume();", null)
            }
        }
        window.decorView.post {
            if (!isFinishing && !isDestroyed && !isKeyboardVisible()) {
                if (isImmersiveFullscreen) applyImmersiveFullscreen() else exitImmersiveFullscreen()
            }
        }
        if (!storagePromoted && serverPort > 0 && hasAllFilesAccess()) {
            storagePromoted = true
            thread(name = "storm-storage-promote") {
                ensureSubdirs(stormRoot)
                RustCore.onStorageReady(stormRoot.absolutePath)
            }
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && !isKeyboardVisible()) {
            if (isImmersiveFullscreen) applyImmersiveFullscreen() else applySystemBarAppearance()
        }
    }

    @Suppress("DEPRECATION")
    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (::webView.isInitialized) {
            if (level >= TRIM_MEMORY_RUNNING_MODERATE) {
                runOnUiThread {
                    runCatching {
                        webView.evaluateJavascript(
                            "window.__stormOnTrimMemory && window.__stormOnTrimMemory($level);",
                            null
                        )
                    }
                }
            }
            if (level >= TRIM_MEMORY_RUNNING_LOW) {
                runOnUiThread { runCatching { webView.clearCache(false) } }
            }
        }
    }

    override fun onDestroy() {
        awaitingAudioPermResult = false
        pendingWebPermReq?.let { req ->
            runCatching { req.deny() }
            pendingWebPermReq = null
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backCallback?.let { cb ->
                runCatching { onBackInvokedDispatcher.unregisterOnBackInvokedCallback(cb) }
            }
            backCallback = null
        }
        super.onDestroy()
    }

    private fun isKeyboardVisible(insets: WindowInsets? = null): Boolean {
        val wi = (insets ?: if (::webView.isInitialized) webView.rootWindowInsets else null) ?: return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            wi.isVisible(WindowInsets.Type.ime())
        } else {
            @Suppress("DEPRECATION")
            wi.systemWindowInsetBottom > (resources.displayMetrics.heightPixels * 0.15f)
        }
    }

    private fun applySystemBarAppearance() {
        val decor = window.peekDecorView() ?: return
        @Suppress("DEPRECATION")
        run {
            window.statusBarColor = if (hasCustomSystemBarTheme) systemBarColor else Color.TRANSPARENT
            window.navigationBarColor = if (hasCustomSystemBarTheme) systemBarColor else Color.TRANSPARENT
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
            window.isStatusBarContrastEnforced = false
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            runCatching {
                val ctrl = decor.windowInsetsController ?: window.insetsController
                val mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
                    WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                val appearance = if (systemBarIsLight) mask else 0
                ctrl?.setSystemBarsAppearance(appearance, mask)
            }
        } else {
            @Suppress("DEPRECATION")
            run {
                var flags = decor.systemUiVisibility
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    flags = if (systemBarIsLight) {
                        flags or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                    } else {
                        flags and View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.inv()
                    }
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    flags = if (systemBarIsLight) {
                        flags or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
                    } else {
                        flags and View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR.inv()
                    }
                }
                decor.systemUiVisibility = flags
            }
        }
    }

    private fun isSafeNestedAssetPath(rel: String): Boolean {
        if (rel.isEmpty() || rel.startsWith("/") || rel.endsWith("/")) return false
        if (rel.contains("\\") || rel.contains("..") || rel.contains(":") || rel.contains('\u0000')) {
            return false
        }
        val segments = rel.split("/")
        if (segments.isEmpty()) return false
        for (seg in segments) {
            if (seg.isEmpty() || seg == "." || seg == "..") return false
        }
        return true
    }

    private fun applyImmersiveFullscreen() {
        val decor = window.peekDecorView() ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                } else {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                }
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            runCatching {
                window.setDecorFitsSystemWindows(false)
                (decor.windowInsetsController ?: window.insetsController)?.let { ctrl ->
                    ctrl.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    ctrl.hide(WindowInsets.Type.systemBars())
                }
            }
        } else {
            @Suppress("DEPRECATION")
            decor.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                    View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                    View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                    View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                    View.SYSTEM_UI_FLAG_FULLSCREEN
            )
        }
        applySystemBarAppearance()
    }

    private fun exitImmersiveFullscreen() {
        val decor = window.peekDecorView() ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            runCatching {
                window.setDecorFitsSystemWindows(true)
                (decor.windowInsetsController ?: window.insetsController)?.let { ctrl ->
                    ctrl.show(WindowInsets.Type.systemBars())
                }
            }
        } else {
            @Suppress("DEPRECATION")
            run {
                var flags = decor.systemUiVisibility
                flags = flags and (
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                        View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                        View.SYSTEM_UI_FLAG_FULLSCREEN or
                        View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                        View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    ).inv()
                flags = flags or View.SYSTEM_UI_FLAG_VISIBLE
                decor.systemUiVisibility = flags
            }
        }
        applySystemBarAppearance()
    }

    private fun setImmersiveFullscreen(on: Boolean, notifyJs: Boolean = true) {
        isImmersiveFullscreen = on
        if (on) {
            applyImmersiveFullscreen()
        } else {
            exitImmersiveFullscreen()
        }
        pushSafeInsets()
        if (notifyJs && ::webView.isInitialized) {
            val stateStr = if (on) "true" else "false"
            webView.post {
                if (!isFinishing && !isDestroyed) {
                    webView.evaluateJavascript(
                        "window.__stormOnFullscreenState && window.__stormOnFullscreenState($stateStr);",
                        null
                    )
                }
            }
        }
    }

    private fun pushSafeInsets(insets: WindowInsets? = null) {
        if (!::webView.isInitialized) return
        val density = resources.displayMetrics.density.coerceAtLeast(1f)
        val wi = insets ?: webView.rootWindowInsets ?: return
        val topPx: Int
        val botPx: Int
        val leftPx: Int
        val rightPx: Int
        val imePx: Int
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val cutout = wi.getInsets(WindowInsets.Type.displayCutout())
            val sysBars = wi.getInsets(WindowInsets.Type.systemBars())
            imePx = if (wi.isVisible(WindowInsets.Type.ime())) wi.getInsets(WindowInsets.Type.ime()).bottom else 0
            topPx = maxOf(cutout.top, sysBars.top)
            botPx = maxOf(cutout.bottom, sysBars.bottom)
            leftPx = maxOf(cutout.left, sysBars.left)
            rightPx = maxOf(cutout.right, sysBars.right)
        } else {
            val cutoutTop = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) wi.displayCutout?.safeInsetTop ?: 0 else 0
            val cutoutBot = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) wi.displayCutout?.safeInsetBottom ?: 0 else 0
            val cutoutLeft = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) wi.displayCutout?.safeInsetLeft ?: 0 else 0
            val cutoutRight = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) wi.displayCutout?.safeInsetRight ?: 0 else 0
            val kb = isKeyboardVisible(wi)
            @Suppress("DEPRECATION")
            val sysBot = wi.systemWindowInsetBottom
            if (!kb) {
                lastNonImeBotPx = maxOf(cutoutBot, sysBot)
            }
            topPx = cutoutTop
            botPx = if (kb) maxOf(cutoutBot, lastNonImeBotPx) else maxOf(cutoutBot, sysBot)
            leftPx = cutoutLeft
            rightPx = cutoutRight
            imePx = if (kb) sysBot else 0
        }
        val t = (topPx / density).toInt()
        val b = (botPx / density).toInt()
        val l = (leftPx / density).toInt()
        val r = (rightPx / density).toInt()
        val imeDp = (imePx / density).toInt()
        webView.post {
            webView.evaluateJavascript(
                "document.documentElement.style.setProperty('--ime-height','${imeDp}px');window.__stormSafeInsets && window.__stormSafeInsets($t,$b,$l,$r);",
                null
            )
        }
    }

    private fun isLowRamDevice(): Boolean {
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        return am?.isLowRamDevice == true
    }

    private fun enablePhoneGameBoosterIntegration() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !isLowRamDevice()) {
            runCatching {
                display?.supportedModes?.maxByOrNull { it.refreshRate }?.let { maxMode ->
                    window.attributes = window.attributes.apply {
                        preferredDisplayModeId = maxMode.modeId
                    }
                }
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            runCatching {
                val gm = getSystemService(GameManager::class.java)
                gm?.setGameState(GameState(false, GameState.MODE_GAMEPLAY_UNINTERRUPTIBLE))
            }
        }
    }

    private fun ensurePermissionsOnStart() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            if (!Environment.isExternalStorageManager()) {
                openAllFilesSettings()
            }
        } else {
            if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(
                    arrayOf(
                        Manifest.permission.READ_EXTERNAL_STORAGE,
                        Manifest.permission.WRITE_EXTERNAL_STORAGE
                    ),
                    REQ_STORAGE
                )
            }
        }
    }

    private fun openAllFilesSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val intent = Intent(
                Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                Uri.parse("package:$packageName")
            )
            if (runCatching { startActivity(intent) }.isFailure) {
                runCatching { startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)) }
            }
        } else {
            ensurePermissionsOnStart()
        }
    }

    private fun extractUrisFromIntent(intent: Intent?): List<Uri> {
        if (intent == null) return emptyList()
        val uris = mutableListOf<Uri>()
        when (intent.action) {
            Intent.ACTION_VIEW -> {
                intent.data?.let { uris.add(it) }
            }
            Intent.ACTION_SEND -> {
                val streamUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
                }
                if (streamUri != null) {
                    uris.add(streamUri)
                } else {
                    intent.data?.let { uris.add(it) }
                }
                if (uris.isEmpty()) {
                    intent.clipData?.let { cd ->
                        for (i in 0 until cd.itemCount) {
                            cd.getItemAt(i)?.uri?.let { uris.add(it) }
                        }
                    }
                }
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                val list = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)
                }
                if (list != null) uris.addAll(list)
                if (uris.isEmpty()) {
                    intent.clipData?.let { cd ->
                        for (i in 0 until cd.itemCount) {
                            cd.getItemAt(i)?.uri?.let { uris.add(it) }
                        }
                    }
                }
            }
        }
        return uris
    }

    private fun handleIncomingIntent(intent: Intent?) {
        val uris = extractUrisFromIntent(intent)
        if (uris.isEmpty()) return
        synchronized(pendingIntentUris) {
            if (!uiReady) {
                pendingIntentUris.addAll(uris)
                return
            }
        }
        dispatchImportUris(uris)
    }

    private fun markUiReadyAndFlush() {
        uiReady = true
        val toProcess: List<Uri>
        synchronized(pendingIntentUris) {
            if (pendingIntentUris.isEmpty()) return
            toProcess = pendingIntentUris.toList()
            pendingIntentUris.clear()
        }
        dispatchImportUris(toProcess)
    }

    private fun scheduleUiReadyCheck() {
        if (uiReady || !::webView.isInitialized) return
        val delays = longArrayOf(150L, 500L, 1200L, 3500L)
        for ((idx, delay) in delays.withIndex()) {
            webView.postDelayed({
                if (uiReady || isFinishing || isDestroyed) return@postDelayed
                if (idx == delays.lastIndex) {
                    if (serverPort > 0) markUiReadyAndFlush()
                    return@postDelayed
                }
                webView.evaluateJavascript("Boolean(window.__stormAndroidReady)") { res ->
                    if (res == "true" && serverPort > 0) {
                        markUiReadyAndFlush()
                    }
                }
            }, delay)
        }
    }

    private fun dispatchImportUris(uris: List<Uri>) {
        if (uris.isEmpty()) return
        thread(name = "storm-intent-import") {
            for ((idx, uri) in uris.withIndex()) {
                val local = copyUriToBooksDir(uri)
                if (local != null) {
                    RustCore.importFile(local.absolutePath, idx == 0)
                }
            }
        }
    }

    private fun sanitizeFileName(raw: String): String {
        return raw.replace(Regex("[\\\\/:*?\"<>|\\x00-\\x1f]"), "_").trim().ifBlank { "book.epub" }
    }

    private fun queryDisplayName(uri: Uri): String {
        var name = ""
        runCatching {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) name = c.getString(idx) ?: ""
                }
            }
        }
        if (name.isBlank()) {
            name = uri.lastPathSegment?.substringAfterLast('/') ?: "book.epub"
        }
        return sanitizeFileName(name)
    }

    private fun loadSafFolders(): MutableList<SafFolderEntry> {
        val prefs = getSharedPreferences(PREF_SAF_FOLDERS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SAF_LIST, "[]") ?: "[]"
        val out = mutableListOf<SafFolderEntry>()
        runCatching {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val u = obj.optString("uri", "").trim()
                if (u.isEmpty()) continue
                val lbl = obj.optString("label", "").ifBlank { u }
                val rec = obj.optBoolean("recursive", true)
                out.add(SafFolderEntry(u, lbl, rec))
            }
        }
        return out
    }

    private fun saveSafFolders(list: List<SafFolderEntry>) {
        val arr = JSONArray()
        for (item in list) {
            val obj = JSONObject()
            obj.put("uri", item.uri)
            obj.put("label", item.label)
            obj.put("recursive", item.recursive)
            arr.put(obj)
        }
        getSharedPreferences(PREF_SAF_FOLDERS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SAF_LIST, arr.toString())
            .apply()
    }

    private fun deriveTreeLabel(treeUri: Uri): String {
        val real = resolveTreePath(treeUri)
        if (!real.isNullOrBlank()) {
            val f = File(real)
            if (f.name.isNotBlank()) return f.name
            return real
        }
        val docId = runCatching { DocumentsContract.getTreeDocumentId(treeUri) }.getOrNull().orEmpty()
        runCatching {
            if (docId.isNotEmpty()) {
                val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                contentResolver.query(
                    docUri,
                    arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
                    null,
                    null,
                    null
                )?.use { c ->
                    if (c.moveToFirst()) {
                        val idx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                        if (idx >= 0) {
                            val dn = c.getString(idx)
                            if (!dn.isNullOrBlank()) return dn
                        }
                    }
                }
            }
        }
        val afterColon = docId.substringAfterLast(':', docId).trim('/')
        return afterColon.ifBlank { treeUri.lastPathSegment ?: "SAF Folder" }
    }

    private fun upsertSafFolder(treeUri: Uri, recursive: Boolean) {
        val uriStr = treeUri.toString()
        val label = deriveTreeLabel(treeUri)
        val list = loadSafFolders()
        val idx = list.indexOfFirst { it.uri == uriStr }
        val entry = SafFolderEntry(uriStr, label, recursive)
        if (idx >= 0) list[idx] = entry else list.add(entry)
        saveSafFolders(list)
    }

    private fun syncTreeUri(treeUri: Uri, recursive: Boolean, addWatch: Boolean) {
        val realPath = resolveTreePath(treeUri)
        if (realPath != null && hasAllFilesAccess()) {
            RustCore.importFolder(realPath, recursive, addWatch)
        } else {
            thread(name = "storm-saf-sync") {
                importSafTree(treeUri, recursive)
                RustCore.pushStateNow()
            }
        }
    }

    private fun copyUriToBooksDir(uri: Uri): File? {
        return try {
            val booksDir = File(activeDataDir(), "books").also { it.mkdirs() }
            val name = queryDisplayName(uri)
            var out = File(booksDir, name)
            if (out.exists()) {
                val base = name.substringBeforeLast('.', name)
                val ext = if (name.contains('.')) "." + name.substringAfterLast('.') else ""
                out = File(booksDir, "${base}_${System.currentTimeMillis() % 100000}$ext")
            }
            contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(out).use { output ->
                    input.copyTo(output, 64 * 1024)
                }
            } ?: return null
            out
        } catch (_: Exception) {
            null
        }
    }

    private fun resolveTreePath(treeUri: Uri): String? {
        return try {
            val docId = DocumentsContract.getTreeDocumentId(treeUri)
            when {
                docId.startsWith("primary:") -> {
                    val rel = docId.removePrefix("primary:").trimStart('/')
                    val f = if (rel.isEmpty()) Environment.getExternalStorageDirectory()
                    else File(Environment.getExternalStorageDirectory(), rel)
                    if (f.isDirectory && f.canRead()) f.absolutePath else null
                }
                docId.startsWith("raw:") -> {
                    val f = File(docId.removePrefix("raw:"))
                    if (f.isDirectory && f.canRead()) f.absolutePath else null
                }
                docId.contains(":") -> {
                    val splitIdx = docId.indexOf(':')
                    val vol = docId.substring(0, splitIdx)
                    val rel = docId.substring(splitIdx + 1).trimStart('/')
                    if (vol.isNotBlank() && !vol.contains('/') && !vol.contains("..")) {
                        val base = File("/storage", vol)
                        val f = if (rel.isEmpty()) base else File(base, rel)
                        if (f.isDirectory && f.canRead()) f.absolutePath else null
                    } else null
                }
                else -> null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun importSafTree(treeUri: Uri, recursive: Boolean) {
        val rootDocId = runCatching { DocumentsContract.getTreeDocumentId(treeUri) }.getOrNull() ?: return
        val booksDir = File(activeDataDir(), "books").also { it.mkdirs() }
        val queue = ArrayDeque<String>()
        queue.add(rootDocId)
        val visited = HashSet<String>()
        var importedCount = 0
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE
        )
        while (queue.isNotEmpty() && importedCount < 2000) {
            val docId = queue.removeFirst()
            if (!visited.add(docId)) continue
            val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, docId)
            runCatching {
                contentResolver.query(childrenUri, projection, null, null, null)?.use { c ->
                    val idIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                    val nameIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                    val mimeIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                    val sizeIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
                    while (c.moveToNext()) {
                        val childId = if (idIdx >= 0) c.getString(idIdx) else continue
                        val name = if (nameIdx >= 0) (c.getString(nameIdx) ?: "") else ""
                        val mime = if (mimeIdx >= 0) (c.getString(mimeIdx) ?: "") else ""
                        val docSize = if (sizeIdx >= 0 && !c.isNull(sizeIdx)) c.getLong(sizeIdx) else -1L
                        if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                            if (recursive) queue.add(childId)
                        } else {
                            val ext = name.substringAfterLast('.', "").lowercase(Locale.ROOT)
                            if (ext in BOOK_EXTENSIONS) {
                                val existing = File(booksDir, sanitizeFileName(name))
                                if (existing.exists() && docSize > 0L && existing.length() == docSize) {
                                    continue
                                }
                                val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childId)
                                val copied = copyUriToBooksDir(docUri)
                                if (copied != null) {
                                    RustCore.importFile(copied.absolutePath, false)
                                    importedCount++
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    @Deprecated("Legacy activity result API without AndroidX")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (resultCode != RESULT_OK || data == null) return

        when (requestCode) {
            REQ_PICK_BOOKS -> {
                val uris = mutableListOf<Uri>()
                data.clipData?.let { cd ->
                    for (i in 0 until cd.itemCount) {
                        cd.getItemAt(i)?.uri?.let { uris.add(it) }
                    }
                }
                if (uris.isEmpty()) data.data?.let { uris.add(it) }
                if (uris.isNotEmpty()) {
                    thread {
                        for ((idx, u) in uris.withIndex()) {
                            val copied = copyUriToBooksDir(u)
                            if (copied != null) {
                                RustCore.importFile(copied.absolutePath, uris.size == 1 && idx == 0)
                            }
                        }
                    }
                }
            }
            REQ_PICK_FOLDER -> {
                val treeUri = data.data ?: return
                runCatching {
                    contentResolver.takePersistableUriPermission(
                        treeUri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION
                    )
                }
                if (pendingWatch) {
                    upsertSafFolder(treeUri, pendingRecursive)
                }
                syncTreeUri(treeUri, pendingRecursive, pendingWatch)
            }
            REQ_PICK_COVER -> {
                val uri = data.data ?: return
                val bid = pendingCoverBookId
                if (bid.isBlank()) return
                thread {
                    runCatching {
                        val tmp = File(cacheDir, "cover_${System.currentTimeMillis()}.img")
                        contentResolver.openInputStream(uri)?.use { inp ->
                            FileOutputStream(tmp).use { out -> inp.copyTo(out) }
                        }
                        if (tmp.exists() && tmp.length() > 0) {
                            RustCore.setBookCover(bid, tmp.absolutePath)
                        }
                    }
                }
            }
            REQ_PICK_BACKUP -> {
                val uri = data.data ?: return
                thread {
                    runCatching {
                        val url = URL("http://127.0.0.1:$serverPort/api/backup-upload")
                        val conn = url.openConnection() as HttpURLConnection
                        conn.requestMethod = "POST"
                        conn.doOutput = true
                        conn.setRequestProperty("X-Storm-Token", sessionToken)
                        conn.setRequestProperty("Content-Type", "application/zip")
                        contentResolver.openInputStream(uri)?.use { inp ->
                            conn.outputStream.use { out -> inp.copyTo(out, 64 * 1024) }
                        }
                        conn.responseCode
                        conn.disconnect()
                    }
                }
            }
            REQ_PICK_FONT -> {
                val uri = data.data ?: return
                thread {
                    runCatching {
                        val rawName = queryDisplayName(uri)
                        val ext = rawName.substringAfterLast('.', "").lowercase(Locale.ROOT)
                        val safeName = if (ext in setOf("ttf", "otf", "woff2", "woff")) rawName else "${rawName}.ttf"
                        val encName = URLEncoder.encode(safeName, "UTF-8")
                        val url = URL("http://127.0.0.1:$serverPort/api/fonts/upload?name=$encName")
                        val conn = url.openConnection() as HttpURLConnection
                        conn.requestMethod = "POST"
                        conn.doOutput = true
                        conn.setRequestProperty("X-Storm-Token", sessionToken)
                        conn.setRequestProperty("Content-Type", "application/octet-stream")
                        contentResolver.openInputStream(uri)?.use { inp ->
                            conn.outputStream.use { out -> inp.copyTo(out, 64 * 1024) }
                        }
                        conn.responseCode
                        conn.disconnect()
                    }
                }
            }
        }
    }

    @Volatile
    private var isReaderOpenHeuristic: Boolean = false

    @Volatile
    private var volumeKeysTurnEnabled: Boolean = true

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_F11) {
            if (event == null || event.repeatCount == 0) {
                setImmersiveFullscreen(!isImmersiveFullscreen, notifyJs = true)
            }
            return true
        }
        if (keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
            if (::webView.isInitialized && isReaderOpenHeuristic && volumeKeysTurnEnabled) {
                val dir = if (keyCode == KeyEvent.KEYCODE_VOLUME_UP) "up" else "down"
                webView.evaluateJavascript("window.__stormVolumeKey && window.__stormVolumeKey('$dir');", null)
                return true
            }
            return super.onKeyDown(keyCode, event)
        }
        return super.onKeyDown(keyCode, event)
    }

    private fun dispatchBackToWebView() {
        if (!::webView.isInitialized) {
            finish()
            return
        }
        webView.evaluateJavascript("window.__stormHandleBack ? window.__stormHandleBack() : false") { res ->
            if (res != "true") {
                runOnUiThread { finish() }
            }
        }
    }

    @Deprecated("Back press")
    override fun onBackPressed() {
        dispatchBackToWebView()
    }

    private fun safeStartActivityForResult(intent: Intent, reqCode: Int) {
        try {
            @Suppress("DEPRECATION")
            startActivityForResult(intent, reqCode)
        } catch (_e: Exception) {
            // Law 67: No-SAF device fallback without unhandled ActivityNotFoundException crash
            runCatching {
                android.widget.Toast.makeText(
                    this,
                    "File picker is not available on this device",
                    android.widget.Toast.LENGTH_SHORT
                ).show()
            }
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun pickBooks() {
            runOnUiThread {
                val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
                safeStartActivityForResult(i, REQ_PICK_BOOKS)
            }
        }

        @JavascriptInterface
        fun pickFolder(watch: Boolean, recursive: Boolean) {
            pendingWatch = watch
            pendingRecursive = recursive
            runOnUiThread {
                val i = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                    addFlags(
                        Intent.FLAG_GRANT_READ_URI_PERMISSION or
                            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
                            Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                    )
                }
                safeStartActivityForResult(i, REQ_PICK_FOLDER)
            }
        }

        @JavascriptInterface
        fun markUiReady() {
            markUiReadyAndFlush()
        }

        @JavascriptInterface
        fun getSafFoldersJson(): String {
            val list = loadSafFolders()
            val arr = JSONArray()
            for (item in list) {
                val obj = JSONObject()
                obj.put("uri", item.uri)
                obj.put("label", item.label)
                obj.put("recursive", item.recursive)
                arr.put(obj)
            }
            return arr.toString()
        }

        @JavascriptInterface
        fun syncSafFolder(uri: String) {
            if (uri.isBlank()) return
            val entry = loadSafFolders().firstOrNull { it.uri == uri }
            val rec = entry?.recursive ?: true
            val treeUri = runCatching { Uri.parse(uri) }.getOrNull() ?: return
            syncTreeUri(treeUri, rec, false)
        }

        @JavascriptInterface
        fun syncAllSafFolders() {
            val list = loadSafFolders()
            if (list.isEmpty()) return
            thread(name = "storm-saf-sync-all") {
                for (entry in list) {
                    val treeUri = runCatching { Uri.parse(entry.uri) }.getOrNull() ?: continue
                    val realPath = resolveTreePath(treeUri)
                    if (realPath != null && hasAllFilesAccess()) {
                        RustCore.importFolder(realPath, entry.recursive, false)
                    } else {
                        importSafTree(treeUri, entry.recursive)
                    }
                }
                RustCore.pushStateNow()
            }
        }

        @JavascriptInterface
        fun removeSafFolder(uri: String) {
            if (uri.isBlank()) return
            runCatching {
                contentResolver.releasePersistableUriPermission(
                    Uri.parse(uri),
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            }
            val list = loadSafFolders().filterNot { it.uri == uri }
            saveSafFolders(list)
        }

        @JavascriptInterface
        fun syncTheme(theme: String, accent: String, lang: String) {
            val normTheme = normalizeMonolithTheme(theme)
            val normAccent = if (Regex("^#[0-9a-fA-F]{6}$").matches(accent.trim())) accent.trim() else "#8B5CF6"
            val normLang = lang.trim().ifBlank { detectOsLanguage() }
            currentThemeId = normTheme
            currentAccentHex = normAccent
            currentLangCode = normLang
            getSharedPreferences(MONOLITH_PREFS, Context.MODE_PRIVATE).edit()
                .putString(PREF_THEME, normTheme)
                .putString(PREF_ACCENT, normAccent)
                .putString(PREF_LANG, normLang)
                .apply()
            runOnUiThread {
                if (::webView.isInitialized) {
                    webView.setBackgroundColor(resolveMonolithBgColor(normTheme))
                }
            }
        }

        @JavascriptInterface
        fun setSystemBarTheme(bgHex: String, isLight: Boolean) {
            val parsed = runCatching { Color.parseColor(bgHex.trim()) }.getOrElse {
                if (isLight) Color.parseColor(DEFAULT_DAY_BG_HEX) else Color.parseColor("#0D0B18")
            }
            runOnUiThread {
                systemBarColor = parsed
                systemBarIsLight = isLight
                hasCustomSystemBarTheme = true
                if (::webView.isInitialized) {
                    webView.setBackgroundColor(parsed)
                }
                applySystemBarAppearance()
            }
        }

        @JavascriptInterface
        fun pickCover(bookId: String) {
            pendingCoverBookId = bookId
            runOnUiThread {
                val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                }
                safeStartActivityForResult(i, REQ_PICK_COVER)
            }
        }

        @JavascriptInterface
        fun pickBackup() {
            runOnUiThread {
                val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "application/zip"
                }
                safeStartActivityForResult(i, REQ_PICK_BACKUP)
            }
        }

        @JavascriptInterface
        fun pickFont() {
            runOnUiThread {
                val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(
                        Intent.EXTRA_MIME_TYPES,
                        arrayOf(
                            "font/ttf",
                            "font/otf",
                            "font/woff2",
                            "font/woff",
                            "application/x-font-ttf",
                            "application/x-font-opentype",
                            "application/font-woff",
                            "application/octet-stream"
                        )
                    )
                }
                safeStartActivityForResult(i, REQ_PICK_FONT)
            }
        }

        @JavascriptInterface
        fun hasStoragePermission(): Boolean = hasAllFilesAccess()

        @JavascriptInterface
        fun requestStoragePermission() {
            runOnUiThread { openAllFilesSettings() }
        }

        @JavascriptInterface
        fun openUrl(url: String) {
            if (!url.startsWith("https://") && !url.startsWith("http://")) return
            runOnUiThread {
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
            }
        }

        @JavascriptInterface
        fun copyText(text: String) {
            runOnUiThread {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                cm?.setPrimaryClip(ClipData.newPlainText("STORM READER", text))
            }
        }

        @JavascriptInterface
        fun haptic() {
            runOnUiThread {
                webView.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
            }
        }

        @JavascriptInterface
        fun exitApp() {
            runOnUiThread { finishAffinity() }
        }

        @JavascriptInterface
        fun setImmersive(on: Boolean) {
            runOnUiThread {
                setImmersiveFullscreen(on, notifyJs = true)
            }
        }

        @JavascriptInterface
        fun toggleImmersive() {
            runOnUiThread {
                setImmersiveFullscreen(!isImmersiveFullscreen, notifyJs = true)
            }
        }

        @JavascriptInterface
        fun setKeepScreenOn(on: Boolean) {
            isReaderOpenHeuristic = on
            runOnUiThread {
                if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }

        @JavascriptInterface
        fun setVolumeKeysEnabled(on: Boolean) {
            volumeKeysTurnEnabled = on
        }

        @JavascriptInterface
        fun setBrightness(ratio: Float) {
            val clamped = ratio.coerceIn(0.05f, 1.0f)
            runOnUiThread {
                window.attributes = window.attributes.apply {
                    screenBrightness = clamped
                }
            }
        }

        @JavascriptInterface
        fun shareFile(path: String, mime: String) {
            runOnUiThread {
                val f = File(path)
                if (!f.exists()) return@runOnUiThread
                val uri = StormReaderFileProvider.getUriForFile(this@MainActivity, f)
                val share = Intent(Intent.ACTION_SEND).apply {
                    type = mime.ifBlank { "*/*" }
                    putExtra(Intent.EXTRA_STREAM, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                runCatching { startActivity(Intent.createChooser(share, "STORM READER")) }
            }
        }

        @JavascriptInterface
        fun installApk(path: String) {
            runOnUiThread {
                val f = File(path)
                if (!f.exists()) return@runOnUiThread
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
                    val perm = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))
                    runCatching { startActivity(perm) }
                    return@runOnUiThread
                }
                val uri = StormReaderFileProvider.getUriForFile(this@MainActivity, f)
                val install = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                runCatching { startActivity(install) }
            }
        }
    }
}
