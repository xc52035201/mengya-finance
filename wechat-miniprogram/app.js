// app.js
App({
  globalData: {
    baseUrl: 'http://192.168.10.33:8000',
    userInfo: null
  },

  onLaunch() {
    // 检查登录态等初始化
    const logs = wx.getStorageSync('logs') || []
    logs.unshift(Date.now())
    wx.setStorageSync('logs', logs)
  },

  // 统一请求封装
  request(options) {
    const baseUrl = this.globalData.baseUrl
    const url = options.url.startsWith('http') ? options.url : baseUrl + options.url
    const method = options.method || 'GET'
    const data = options.data || {}
    const timeout = options.timeout || 15000

    return new Promise((resolve, reject) => {
      wx.request({
        url,
        method,
        data,
        timeout,
        header: {
          'Content-Type': 'application/json',
          ...(options.header || {})
        },
        success: (res) => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(res.data)
          } else if (res.statusCode === 401) {
            wx.showToast({ title: '登录已过期', icon: 'none' })
            reject(new Error('Unauthorized'))
          } else {
            wx.showToast({ title: `请求错误 ${res.statusCode}`, icon: 'none' })
            reject(new Error(`HTTP ${res.statusCode}: ${JSON.stringify(res.data)}`))
          }
        },
        fail: (err) => {
          if (err.errno === 600000 || err.errMsg.includes('timeout')) {
            wx.showToast({ title: '请求超时，请重试', icon: 'none' })
          } else if (err.errMsg.includes('fail')) {
            wx.showToast({ title: '网络异常，请检查连接', icon: 'none' })
          } else {
            wx.showToast({ title: '请求失败', icon: 'none' })
          }
          reject(err)
        },
        complete: () => {
          wx.hideLoading()
        }
      })
    })
  },

  // GET 请求
  get(url, data = {}, options = {}) {
    return this.request({ url, data, method: 'GET', ...options })
  },

  // POST 请求
  post(url, data = {}, options = {}) {
    return this.request({ url, data, method: 'POST', ...options })
  },

  // PUT 请求
  put(url, data = {}, options = {}) {
    return this.request({ url, data, method: 'PUT', ...options })
  },

  // DELETE 请求
  del(url, data = {}, options = {}) {
    return this.request({ url, data, method: 'DELETE', ...options })
  },

  // 显示加载中
  showLoading(title = '加载中...') {
    wx.showLoading({ title, mask: true })
  },

  // 显示提示
  showToast(title, icon = 'none') {
    wx.showToast({ title, icon, duration: 2000 })
  }
})
