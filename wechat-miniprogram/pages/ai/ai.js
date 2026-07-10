// pages/ai/ai.js - AI分析页面
const app = getApp()

Page({
  data: {
    currentTab: 0,
    tabs: [
      { id: 'review', name: '复盘分析', icon: '📊' },
      { id: 'trade-slip', name: 'AI交割单', icon: '📋' },
      { id: 'guide', name: 'AI指南', icon: '🧭' },
      { id: 'progress', name: 'AI进步总结', icon: '📈' }
    ],
    // 输入内容
    inputContent: '',
    inputPlaceholder: '请输入复盘内容或粘贴交割单...',
    // AI结果
    aiResult: '',
    aiLoading: false,
    // 历史记录
    historyList: [],
    historyLoading: false
  },

  onLoad() {
    this.fetchHistory()
  },

  // 切换Tab
  onTabChange(e) {
    const index = e.currentTarget.dataset.index
    if (index === this.data.currentTab) return
    this.setData({
      currentTab: index,
      inputContent: '',
      aiResult: '',
      inputPlaceholder: this.getPlaceholder(index)
    })
    this.fetchHistory()
  },

  getPlaceholder(index) {
    const placeholders = [
      '请输入今日复盘内容，如：今日买入XXX，卖出XXX...',
      '请粘贴交割单内容或输入交易记录...',
      '输入你想了解的股票操作问题...',
      '输入时间段或复盘内容，生成进步总结...'
    ]
    return placeholders[index] || '请输入内容...'
  },

  // 输入变化
  onInputChange(e) {
    this.setData({ inputContent: e.detail.value })
  },

  // 提交AI分析
  onSubmit() {
    const { currentTab, tabs, inputContent } = this.data
    if (!inputContent.trim()) {
      wx.showToast({ title: '请输入内容', icon: 'none' })
      return
    }

    this.setData({ aiLoading: true, aiResult: '' })
    const apiPaths = [
      '/api/ai/review-analysis',
      '/api/ai/trade-slip',
      '/api/ai/guide',
      '/api/ai/progress-summary'
    ]
    const apiPath = apiPaths[currentTab]

    app.post(apiPath, {
      type: tabs[currentTab].id,
      content: inputContent
    })
      .then(res => {
        this.setData({
          aiResult: res.analysis || res.result || res.guide || res.summary || JSON.stringify(res),
          aiLoading: false,
          inputContent: ''
        })
        this.fetchHistory()
      })
      .catch(err => {
        this.setData({
          aiResult: 'AI分析请求失败，请检查网络后重试',
          aiLoading: false
        })
      })
  },

  // 获取历史记录
  fetchHistory() {
    const { currentTab, tabs } = this.data
    this.setData({ historyLoading: true })

    app.get('/api/ai/history', { type: tabs[currentTab].id, page_size: 20 })
      .then(res => {
        const list = res.data || res.items || res.results || []
        this.setData({
          historyList: list,
          historyLoading: false
        })
      })
      .catch(err => {
        console.error('获取历史记录失败:', err)
        this.setData({ historyLoading: false })
      })
  },

  // 点击历史记录
  onHistoryTap(e) {
    const { result, content } = e.currentTarget.dataset
    this.setData({
      aiResult: result || content || '无内容',
      inputContent: content || ''
    })
  },

  // 复制结果
  onCopyResult() {
    const { aiResult } = this.data
    if (!aiResult) return
    wx.setClipboardData({
      data: aiResult,
      success: () => wx.showToast({ title: '已复制', icon: 'success' })
    })
  }
})
