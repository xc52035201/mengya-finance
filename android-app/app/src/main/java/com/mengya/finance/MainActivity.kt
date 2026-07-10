package com.mengya.finance

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.view.KeyEvent
import android.view.ViewGroup
import android.webkit.*
import android.widget.FrameLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.LinearLayout
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import androidx.core.content.FileProvider
import java.io.File
import java.io.IOException

class MainActivity : AppCompatActivity() {

    companion object {
        private const val HOME_URL = "http://192.168.10.33:8000"
    }

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var progressBar: ProgressBar
    private lateinit var errorLayout: LinearLayout
    private lateinit var rootLayout: FrameLayout

    // 文件上传相关
    private var uploadMessage: ValueCallback<Uri>? = null
    private var uploadMessageArray: ValueCallback<Array<Uri>>? = null
    private var cameraPhotoPath: String? = null

    // 相机拍照回调
    private val takePhotoLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (uploadMessageArray != null) {
            val results = if (result.resultCode == RESULT_OK) {
                cameraPhotoPath?.let {
                    arrayOf(Uri.parse(it))
                }
            } else null
            uploadMessageArray?.onReceiveValue(results)
            uploadMessageArray = null
        } else if (uploadMessage != null) {
            val resultUri = if (result.resultCode == RESULT_OK) {
                cameraPhotoPath?.let { Uri.parse(it) }
            } else null
            uploadMessage?.onReceiveValue(resultUri)
            uploadMessage = null
        }
    }

    // 文件选择回调
    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (uploadMessageArray != null) {
            val results = if (result.resultCode == RESULT_OK) {
                result.data?.clipData?.let { clipData ->
                    (0 until clipData.itemCount).map { clipData.getItemAt(it).uri }.toTypedArray()
                } ?: result.data?.data?.let { arrayOf(it) }
            } else null
            uploadMessageArray?.onReceiveValue(results)
            uploadMessageArray = null
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // 创建根布局
        rootLayout = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        // 创建 SwipeRefreshLayout（下拉刷新/重试）
        swipeRefresh = SwipeRefreshLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setOnRefreshListener { reloadWebView() }
        }

        // 创建进度条
        progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                6.dpToPx()
            )
            max = 100
            progressDrawable = resources.getDrawable(
                if (isDarkTheme()) R.drawable.progress_bar_dark
                else R.drawable.progress_bar_light,
                theme
            )
        }

        // 创建 WebView
        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )

            settings.apply {
                javaScriptEnabled = true
                javaScriptCanOpenWindowsAutomatically = true
                domStorageEnabled = true
                databaseEnabled = true
                cacheMode = WebSettings.LOAD_DEFAULT
                loadsImagesAutomatically = true
                loadWithOverviewMode = true
                useWideViewPort = true
                builtInZoomControls = false
                displayZoomControls = false
                setSupportZoom(true)
                allowFileAccess = true
                allowContentAccess = true
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW

                // 定位支持
                setGeolocationEnabled(true)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    setGeolocationDatabasePath(getDatabasePath("geolocation").absolutePath)
                }

                // 文件访问
                allowFileAccessFromFileURLs = true
                allowUniversalAccessFromFileURLs = true

                // User Agent
                userAgentString = userAgentString + " MengYaFinance/1.0"
            }

            webViewClient = WebAppClient(
                onPageStarted = { progressBar.visibility = WebView.VISIBLE },
                onPageFinished = {
                    progressBar.visibility = WebView.GONE
                    swipeRefresh.isRefreshing = false
                },
                onError = { showErrorView() }
            )

            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView, newProgress: Int) {
                    progressBar.progress = newProgress
                    if (newProgress == 100) {
                        progressBar.visibility = WebView.GONE
                    }
                }

                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    uploadMessageArray = filePathCallback
                    if (fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        val intent = fileChooserParams.createIntent().apply {
                            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                        }
                        fileChooserLauncher.launch(intent)
                    } else {
                        val intent = fileChooserParams?.createIntent()
                        if (intent?.resolveActivity(packageManager) != null) {
                            val chooserIntent = Intent.createChooser(intent, "选择文件")
                            // 添加相机选项
                            val takePhotoIntent = createTakePhotoIntent()
                            if (takePhotoIntent != null) {
                                chooserIntent.putExtra(
                                    Intent.EXTRA_INITIAL_INTENTS,
                                    arrayOf(takePhotoIntent)
                                )
                            }
                            fileChooserLauncher.launch(chooserIntent)
                        } else {
                            // 直接尝试拍照
                            val takePhotoIntent = createTakePhotoIntent()
                            if (takePhotoIntent != null) {
                                takePhotoLauncher.launch(takePhotoIntent)
                            }
                        }
                    }
                    return true
                }

                override fun onGeolocationPermissionsShowPrompt(
                    origin: String?,
                    callback: GeolocationPermissions.Callback?
                ) {
                    // 自动允许定位权限
                    callback?.invoke(origin, true, false)
                }
            }

            addJavascriptInterface(WebAppInterface(this@MainActivity), "Android")

            loadUrl(HOME_URL)
        }

        // 创建错误页面
        errorLayout = createErrorView()

        // 组装布局
        swipeRefresh.addView(webView)
        rootLayout.addView(swipeRefresh)
        rootLayout.addView(progressBar)
        rootLayout.addView(errorLayout)
        setContentView(rootLayout)
    }

    private fun createErrorView(): LinearLayout {
        return LinearLayout(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            orientation = LinearLayout.VERTICAL
            gravity = android.view.Gravity.CENTER
            visibility = android.view.View.GONE
            setBackgroundColor(if (isDarkTheme()) 0xFF1E1E1E.toInt() else 0xFFFAFAFA.toInt())

            addView(TextView(context).apply {
                text = "😵 网络连接失败"
                textSize = 24f
                setTextColor(if (isDarkTheme()) 0xFFFFFFFF.toInt() else 0xFF212121.toInt())
                gravity = android.view.Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { setMargins(0, 0, 0, 16.dpToPx()) }
            })

            addView(TextView(context).apply {
                text = "请检查网络连接后重试"
                textSize = 16f
                setTextColor(if (isDarkTheme()) 0xFFBDBDBD.toInt() else 0xFF757575.toInt())
                gravity = android.view.Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { setMargins(0, 0, 0, 32.dpToPx()) }
            })

            addView(TextView(context).apply {
                text = "重新加载"
                textSize = 16f
                gravity = android.view.Gravity.CENTER
                setPadding(
                    32.dpToPx(), 12.dpToPx(),
                    32.dpToPx(), 12.dpToPx()
                )
                setTextColor(0xFFFFFFFF.toInt())
                setBackgroundResource(R.drawable.retry_button_bg)
                setOnClickListener { reloadWebView() }
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            })
        }
    }

    private fun showErrorView() {
        errorLayout.visibility = android.view.View.VISIBLE
        webView.visibility = android.view.View.GONE
        progressBar.visibility = android.view.View.GONE
    }

    private fun hideErrorView() {
        errorLayout.visibility = android.view.View.GONE
        webView.visibility = android.view.View.VISIBLE
    }

    private fun reloadWebView() {
        hideErrorView()
        progressBar.visibility = android.view.View.VISIBLE
        progressBar.progress = 0
        webView.reload()
    }

    /**
     * 创建拍照 Intent
     */
    private fun createTakePhotoIntent(): Intent? {
        return try {
            val photoFile = createImageFile()
            cameraPhotoPath = "file:${photoFile.absolutePath}"
            val photoUri = FileProvider.getUriForFile(
                this,
                "${packageName}.fileprovider",
                photoFile
            )
            Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, photoUri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
        } catch (e: IOException) {
            null
        }
    }

    /**
     * 创建临时图片文件
     */
    @Suppress("DEPRECATION")
    private fun createImageFile(): File {
        val timeStamp = System.currentTimeMillis().toString()
        val imageFileName = "JPEG_${timeStamp}_"
        val storageDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES)
        return File.createTempFile(imageFileName, ".jpg", storageDir)
    }

    /**
     * 回退键导航
     */
    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK && webView.canGoBack()) {
            webView.goBack()
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onRestoreInstanceState(savedInstanceState: Bundle) {
        super.onRestoreInstanceState(savedInstanceState)
        webView.restoreState(savedInstanceState)
    }

    override fun onResume() {
        super.onResume()
        webView.resumeTimers()
    }

    override fun onPause() {
        super.onPause()
        webView.pauseTimers()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    private fun isDarkTheme(): Boolean {
        return when (resources.configuration.uiMode and
            android.content.res.Configuration.UI_MODE_NIGHT_MASK) {
            android.content.res.Configuration.UI_MODE_NIGHT_YES -> true
            else -> false
        }
    }

    private fun Int.dpToPx(): Int {
        return (this * resources.displayMetrics.density).toInt()
    }
}
