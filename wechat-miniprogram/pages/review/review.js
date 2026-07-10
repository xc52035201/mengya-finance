// pages/review/review.js - 复盘页面
const app = getApp()

Page({
  data: {
    reviewList: [],
    loading: false,
    page: 1,
    hasMore: true,
    // 写复盘弹窗
    showEditor: false,
    editorDate: '',
    editorTitle: '',
    editorContent: '',
    editorMarketFeeling: '',
    editorOperation: '',
    editorPlan: '',
    submitting: false
  },

  onLoad() {
    this.setData({
      editorDate: this.getToday()
    })
    this.fetchReviews()
  },

  onPullDownRefresh() {
    this.setData({ page: 1, reviewList: [], hasMore: true })
    this.fetchReviews().finally(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    if (this.data.loading || !this.data.hasMore) return
    this.setData({ page: this.data.page + 1 })
    this.fetchReviews()
  },

  getToday() {
    const d = new Date()
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  },

  // 获取复盘列表
  fetchReviews() {
    const { page } = this.data
    this.setData({ loading: true })

    return app.get('/api/reviews', { page, page_size: 20 })
      .then(res => {
        const list = res.data || res.items || res.results || []
        this.setData({
          reviewList: page === 1 ? list : this.data.reviewList.concat(list),
          hasMore: list.length >= 20,
          loading: false
        })
      })
      .catch(err => {
        console.error('获取复盘列表失败:', err)
        this.setData({ loading: false })
      })
  },

  // 点击复盘项
  onReviewTap(e) {
    const { id } = e.currentTarget.dataset
    wx.showModal({
      title: '复盘详情',
      content: '查看完整复盘内容',
      confirmText: '查看',
      success: (res) => {
        if (res.confirm) {
          wx.showToast({ title: '详情页开发中', icon: 'none' })
        }
      }
    })
  },

  // 打开写复盘弹窗
  onOpenEditor() {
    this.setData({
      showEditor: true,
      editorTitle: '',
      editorContent: '',
      editorMarketFeeling: '',
      editorOperation: '',
      editorPlan: '',
      editorDate: this.getToday()
    })
  },

  // 关闭编辑弹窗
  onCloseEditor() {
    this.setData({ showEditor: false })
  },

  // 输入事件
  onTitleInput(e) { this.setData({ editorTitle: e.detail.value }) },
  onContentInput(e) { this.setData({ editorContent: e.detail.value }) },
  onFeelingInput(e) { this.setData({ editorMarketFeeling: e.detail.value }) },
  onOperationInput(e) { this.setData({ editorOperation: e.detail.value }) },
  onPlanInput(e) { this.setData({ editorPlan: e.detail.value }) },
  onDateChange(e) { this.setData({ editorDate: e.detail.value }) },

  // 提交复盘
  onSubmitReview() {
    const { editorTitle, editorContent, editorDate, submitting } = this.data
    if (!editorTitle.trim()) {
      wx.showToast({ title: '请输入复盘标题', icon: 'none' })
      return
    }
    if (!editorContent.trim()) {
      wx.showToast({ title: '请输入复盘内容', icon: 'none' })
      return
    }
    if (submitting) return

    this.setData({ submitting: true })
    app.showLoading('提交中...')

    app.post('/api/reviews', {
      title: editorTitle,
      content: editorContent,
      date: editorDate,
      market_feeling: this.data.editorMarketFeeling,
      operation: this.data.editorOperation,
      plan: this.data.editorPlan
    })
      .then(res => {
        wx.hideLoading()
        wx.showToast({ title: '复盘提交成功', icon: 'success' })
        this.setData({
          showEditor: false,
          submitting: false,
          page: 1,
          reviewList: []
        })
        this.fetchReviews()
      })
      .catch(err => {
        wx.hideLoading()
        this.setData({ submitting: false })
        wx.showToast({ title: '提交失败，请重试', icon: 'none' })
      })
  }
})
