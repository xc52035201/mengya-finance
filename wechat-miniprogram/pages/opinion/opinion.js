// pages/opinion/opinion.js - 观点页面
const app = getApp()

Page({
  data: {
    currentTab: 0,
    tabs: [
      { id: 'bilibili', name: 'B站', icon: '📺' },
      { id: 'douyin', name: '抖音', icon: '🎵' },
      { id: 'gongzhonghao', name: '公众号', icon: '📰' }
    ],
    // 内容列表
    opinionList: [],
    loading: false,
    page: 1,
    hasMore: true,
    // AI分析弹窗
    showAIPanel: false,
    aiResult: '',
    aiLoading: false,
    // 粘贴输入
    pasteContent: '',
    showInputPanel: false,
    inputLabel: ''
  },

  onLoad() {
    this.fetchOpinions()
  },

  // 切换Tab
  onTabChange(e) {
    const index = e.currentTarget.dataset.index
    if (index === this.data.currentTab) return
    this.setData({
      currentTab: index,
      opinionList: [],
      page: 1,
      hasMore: true
    })
    this.fetchOpinions()
  },

  // 获取观点列表
  fetchOpinions() {
    const { currentTab, tabs, page } = this.data
    const platform = tabs[currentTab].id
    this.setData({ loading: true })

    app.get('/api/opinions', { platform, page, page_size: 20 })
      .then(res => {
        const list = res.data || res.items || res.results || []
        this.setData({
          opinionList: page === 1 ? list : this.data.opinionList.concat(list),
          hasMore: list.length >= 20,
          loading: false
        })
      })
      .catch(err => {
        console.error('获取观点失败:', err)
        this.setData({ loading: false })
      })
  },

  // 上拉加载更多
  onReachBottom() {
    if (this.data.loading || !this.data.hasMore) return
    this.setData({ page: this.data.page + 1 })
    this.fetchOpinions()
  },

  // 点击卡片 -> AI分析
  onOpinionTap(e) {
    const { id, content } = e.currentTarget.dataset
    this.setData({
      showAIPanel: true,
      aiResult: '',
      aiLoading: true
    })
    app.post('/api/ai/analyze-opinion', { opinion_id: id, content })
      .then(res => {
        this.setData({
          aiResult: res.analysis || res.result || JSON.stringify(res),
          aiLoading: false
        })
      })
      .catch(err => {
        this.setData({
          aiResult: 'AI分析请求失败，请重试',
          aiLoading: false
        })
      })
  },

  // 关闭AI分析面板
  onCloseAI() {
    this.setData({ showAIPanel: false, aiResult: '', pasteContent: '' })
  },

  // 打开粘贴输入面板
  onShowInput() {
    this.setData({
      showInputPanel: true,
      pasteContent: '',
      inputLabel: `粘贴${this.data.tabs[this.data.currentTab].name}内容`
    })
  },

  // 关闭输入面板
  onCloseInput() {
    this.setData({ showInputPanel: false, pasteContent: '' })
  },

  // 输入框变化
  onInputChange(e) {
    this.setData({ pasteContent: e.detail.value })
  },

  // 提交粘贴内容进行AI分析
  onSubmitPaste() {
    const { pasteContent, tabs, currentTab } = this.data
    if (!pasteContent.trim()) {
      wx.showToast({ title: '请输入内容', icon: 'none' })
      return
    }
    this.setData({
      showInputPanel: false,
      showAIPanel: true,
      aiResult: '',
      aiLoading: true
    })
    app.post('/api/ai/analyze-opinion', {
      platform: tabs[currentTab].id,
      content: pasteContent
    })
      .then(res => {
        this.setData({
          aiResult: res.analysis || res.result || JSON.stringify(res),
          aiLoading: false
        })
      })
      .catch(err => {
        this.setData({
          aiResult: 'AI分析请求失败，请重试',
          aiLoading: false
        })
      })
  }
})
