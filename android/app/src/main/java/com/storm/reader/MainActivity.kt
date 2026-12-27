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
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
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
        private const val REQ_PICK_BOOKS = 2001
        private const val REQ_PICK_FOLDER = 2002
        private const val REQ_PICK_COVER = 2003
        private const val REQ_PICK_BACKUP = 2004
        private const val REQ_PICK_FONT = 2005

        private val BOOK_EXTENSIONS = setOf(
            "epub", "fb2", "zip", "pdf", "djvu", "djv",
            "mobi", "azw", "azw3", "prc", "docx", "odt",
            "rtf", "cbz", "cbt", "txt", "md", "html", "htm"
        )
    }

    private lateinit var webView: WebView
    private var serverPort: Int = 0
    private var sessionToken: String = ""
    private var pendingWatch: Boolean = false
    private var pendingRecursive: Boolean = true
    private var pendingCoverBookId: String = ""
    private var storagePromoted: Boolean = false
    private var lastBackMs: Long = 0L
    private var requestedPermsOnce: Boolean = false
    private var backCallback: OnBackInvokedCallback? = null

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
        } catch (_: Exception) {}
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
        val dataDir = activeDataDir()
        val endpoint = RustCore.startServer(
            dataDir.absolutePath,
            filesDir.absolutePath,
            detectOsLanguage()
        )
        val parts = endpoint.split(":", limit = 2)
        serverPort = parts.getOrNull(0)?.toIntOrNull() ?: 0
        sessionToken = parts.getOrNull(1) ?: ""

        webView = WebView(this)
        webView.setBackgroundColor(Color.parseColor("#0D0B18"))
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

        val originPrefix = "http://127.0.0.1:$serverPort/"
        webView.webChromeClient = WebChromeClient()
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                val uri = request?.url ?: return super.shouldInterceptRequest(view, request)
                val path = uri.path ?: return super.shouldInterceptRequest(view, request)
                if (path.startsWith("/sanctuary/tex/") || path.startsWith("/sanctuary/")) {
                    val file = if (path.startsWith("/sanctuary/tex/")) {
                        path.removePrefix("/sanctuary/tex/")
                    } else {
                        path.removePrefix("/sanctuary/")
                    }
                    if (file.isNotEmpty() && !file.contains("/") && !file.contains("\\") && !file.contains("..")) {
                        val stream = runCatching { assets.open("sanctuary/$file") }.getOrNull()
                        if (stream != null) {
                            val mime = when {
                                file.endsWith(".webp", true) -> "image/webp"
                                file.endsWith(".png", true) -> "image/png"
                                file.endsWith(".jpg", true) || file.endsWith(".jpeg", true) -> "image/jpeg"
                                file.endsWith(".json", true) -> "application/json"
                                else -> "application/octet-stream"
                            }
                            val headers = mapOf(
                                "Cache-Control" to "public, max-age=86400",
                                "Access-Control-Allow-Origin" to "*"
                            )
                            return WebResourceResponse(mime, if (mime == "application/json") "utf-8" else null, 200, "OK", headers, stream)
                        }
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val u = request?.url?.toString() ?: return false
                if (u.startsWith(originPrefix) || u == "about:blank") return false
                if (u.startsWith("https://") || u.startsWith("http://")) {
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u))) }
                }
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pushSafeInsets()
            }
        }
        webView.addJavascriptInterface(AndroidBridge(), "StormAndroid")
        setContentView(webView)
        applyImmersiveFullscreen()
        window.decorView.post { if (!isFinishing && !isDestroyed) applyImmersiveFullscreen() }

        webView.setOnApplyWindowInsetsListener { _, insets ->
            pushSafeInsets(insets)
            insets
        }

        if (serverPort > 0) {
            webView.loadUrl("http://127.0.0.1:$serverPort/?token=$sessionToken")
        }

        if (!requestedPermsOnce) {
            requestedPermsOnce = true
            ensurePermissionsOnStart()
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

    override fun onResume() {
        super.onResume()
        window.decorView.post { if (!isFinishing && !isDestroyed && !isKeyboardVisible()) applyImmersiveFullscreen() }
        if (!storagePromoted && hasAllFilesAccess()) {
            storagePromoted = true
            ensureSubdirs(stormRoot)
            RustCore.onStorageReady(stormRoot.absolutePath)
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && !isKeyboardVisible()) {
            applyImmersiveFullscreen()
        }
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= TRIM_MEMORY_RUNNING_LOW && ::webView.isInitialized) {
            runOnUiThread { runCatching { webView.clearCache(false) } }
        }
    }

    override fun onDestroy() {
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

    private fun applyImmersiveFullscreen() {
        val decor = window.peekDecorView() ?: return
        @Suppress("DEPRECATION")
        run {
            window.statusBarColor = Color.TRANSPARENT
            window.navigationBarColor = Color.TRANSPARENT
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
            window.isStatusBarContrastEnforced = false
        }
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
                    ctrl.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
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
    }

    private fun pushSafeInsets(insets: WindowInsets? = null) {
        if (!::webView.isInitialized) return
        val density = resources.displayMetrics.density.coerceAtLeast(1f)
        val wi = insets ?: webView.rootWindowInsets ?: return
        var topPx = 0
        var botPx = 0
        var leftPx = 0
        var rightPx = 0
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val cutout = wi.getInsets(WindowInsets.Type.displayCutout())
            val sbVis = wi.isVisible(WindowInsets.Type.statusBars())
            val navVis = wi.isVisible(WindowInsets.Type.navigationBars())
            val imeVis = wi.isVisible(WindowInsets.Type.ime())
            val sbTop = if (sbVis) wi.getInsets(WindowInsets.Type.statusBars()).top else 0
            val navBot = if (navVis) wi.getInsets(WindowInsets.Type.navigationBars()).bottom else 0
            val imeBot = if (imeVis) wi.getInsets(WindowInsets.Type.ime()).bottom else 0
            topPx = maxOf(cutout.top, sbTop)
            botPx = maxOf(cutout.bottom, if (imeVis) imeBot else navBot)
            leftPx = maxOf(cutout.left, if (navVis) wi.getInsets(WindowInsets.Type.navigationBars()).left else 0)
            rightPx = maxOf(cutout.right, if (navVis) wi.getInsets(WindowInsets.Type.navigationBars()).right else 0)
        } else {
            val cutoutTop = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) wi.displayCutout?.safeInsetTop ?: 0 else 0
            val cutoutLeft = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) wi.displayCutout?.safeInsetLeft ?: 0 else 0
            val cutoutRight = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) wi.displayCutout?.safeInsetRight ?: 0 else 0
            val kb = isKeyboardVisible(wi)
            topPx = cutoutTop
            @Suppress("DEPRECATION")
            botPx = if (kb) wi.systemWindowInsetBottom else 0
            leftPx = cutoutLeft
            rightPx = cutoutRight
        }
        val t = (topPx / density).toInt()
        val b = (botPx / density).toInt()
        val l = (leftPx / density).toInt()
        val r = (rightPx / density).toInt()
        webView.post {
            webView.evaluateJavascript("window.__stormSafeInsets && window.__stormSafeInsets($t,$b,$l,$r);", null)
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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIFY)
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

    private fun handleIncomingIntent(intent: Intent) {
        if (intent.action != Intent.ACTION_VIEW) return
        val uri = intent.data ?: return
        thread {
            val local = copyUriToBooksDir(uri)
            if (local != null) {
                RustCore.importFile(local.absolutePath, true)
            }
        }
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
        return name.replace(Regex("[\\\\/:*?\"<>|\\x00-\\x1f]"), "_").trim().ifBlank { "book.epub" }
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
        val queue = ArrayDeque<String>()
        queue.add(rootDocId)
        val visited = HashSet<String>()
        var importedCount = 0
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE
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
                    while (c.moveToNext()) {
                        val childId = if (idIdx >= 0) c.getString(idIdx) else continue
                        val name = if (nameIdx >= 0) (c.getString(nameIdx) ?: "") else ""
                        val mime = if (mimeIdx >= 0) (c.getString(mimeIdx) ?: "") else ""
                        if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                            if (recursive) queue.add(childId)
                        } else {
                            val ext = name.substringAfterLast('.', "").lowercase(Locale.ROOT)
                            if (ext in BOOK_EXTENSIONS) {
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
                val realPath = resolveTreePath(treeUri)
                if (realPath != null && hasAllFilesAccess()) {
                    RustCore.importFolder(realPath, pendingRecursive, pendingWatch)
                } else if (!pendingWatch || hasAllFilesAccess()) {
                    val rec = pendingRecursive
                    thread { importSafTree(treeUri, rec) }
                } else {
                    openAllFilesSettings()
                    if (::webView.isInitialized) {
                        webView.post {
                            webView.evaluateJavascript(
                                "window.__stormToastKey && window.__stormToastKey('info', 'mobile_storage_missing', '');",
                                null
                            )
                        }
                    }
                }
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

    inner class AndroidBridge {
        @JavascriptInterface
        fun pickBooks() {
            runOnUiThread {
                val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
                startActivityForResult(i, REQ_PICK_BOOKS)
            }
        }

        @JavascriptInterface
        fun pickFolder(watch: Boolean, recursive: Boolean) {
            pendingWatch = watch
            pendingRecursive = recursive
            runOnUiThread {
                val i = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                startActivityForResult(i, REQ_PICK_FOLDER)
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
                startActivityForResult(i, REQ_PICK_COVER)
            }
        }

        @JavascriptInterface
        fun pickBackup() {
            runOnUiThread {
                val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "application/zip"
                }
                startActivityForResult(i, REQ_PICK_BACKUP)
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
                startActivityForResult(i, REQ_PICK_FONT)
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
        fun setImmersive(@Suppress("UNUSED_PARAMETER") on: Boolean) {
            runOnUiThread {
                applyImmersiveFullscreen()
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
