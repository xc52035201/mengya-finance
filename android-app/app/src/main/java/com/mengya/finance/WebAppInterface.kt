package com.mengya.finance

import android.content.Context
import android.webkit.JavascriptInterface
import android.widget.Toast

/**
 * JavaScript 接口
 * 通过 @JavascriptInterface 注解暴露给 WebView 中的 JavaScript
 * 使用方式: window.Android.showToast("消息")
 */
class WebAppInterface(private val context: Context) {

    @JavascriptInterface
    fun showToast(message: String) {
        Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
    }

    @JavascriptInterface
    fun getAppVersion(): String {
        return "1.0.0"
    }

    @JavascriptInterface
    fun getPlatform(): String {
        return "Android"
    }

    @JavascriptInterface
    fun closeApp() {
        if (context is MainActivity) {
            context.finish()
        }
    }
}
