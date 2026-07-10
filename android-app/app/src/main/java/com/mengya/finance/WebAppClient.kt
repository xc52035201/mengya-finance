package com.mengya.finance

import android.graphics.Bitmap
import android.net.http.SslError
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * 自定义 WebViewClient
 * 处理页面加载状态、SSL 错误、页面跳转等
 */
class WebAppClient(
    private val onPageStarted: () -> Unit = {},
    private val onPageFinished: () -> Unit = {},
    private val onError: () -> Unit = {}
) : WebViewClient() {

    override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
        super.onPageStarted(view, url, favicon)
        onPageStarted()
    }

    override fun onPageFinished(view: WebView?, url: String?) {
        super.onPageFinished(view, url)
        onPageFinished()
    }

    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
        val url = request?.url.toString()

        // 处理 tel: 协议 - 打开拨号盘
        if (url.startsWith("tel:")) {
            val intent = android.content.Intent(android.content.Intent.ACTION_DIAL).apply {
                data = android.net.Uri.parse(url)
            }
            view?.context?.startActivity(intent)
            return true
        }

        // 处理 mailto: 协议 - 打开邮件客户端
        if (url.startsWith("mailto:")) {
            val intent = android.content.Intent(android.content.Intent.ACTION_SENDTO).apply {
                data = android.net.Uri.parse(url)
            }
            view?.context?.startActivity(intent)
            return true
        }

        // 处理 sms: 协议
        if (url.startsWith("sms:")) {
            val intent = android.content.Intent(android.content.Intent.ACTION_SENDTO).apply {
                data = android.net.Uri.parse(url)
            }
            view?.context?.startActivity(intent)
            return true
        }

        // 处理外部链接（非 http/https 协议）
        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            try {
                val intent = android.content.Intent(android.content.Intent.ACTION_VIEW).apply {
                    data = android.net.Uri.parse(url)
                    addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                view?.context?.startActivity(intent)
                return true
            } catch (e: Exception) {
                // 如果没有能处理该 Intent 的应用，就在 WebView 中继续加载
                return false
            }
        }

        // 同域请求在 WebView 内部加载
        return false
    }

    override fun onReceivedSslError(
        view: WebView?,
        handler: SslErrorHandler?,
        error: SslError?
    ) {
        // 开发环境允许所有 SSL 证书（生产环境应移除）
        handler?.proceed()
    }

    override fun onReceivedError(
        view: WebView?,
        request: WebResourceRequest?,
        error: WebResourceError?,
    ) {
        super.onReceivedError(view, request, error)

        // 只在主页面加载失败时显示错误页
        if (request?.isForMainFrame == true) {
            onError()
        }
    }

    override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
        super.doUpdateVisitedHistory(view, url, isReload)
    }
}
