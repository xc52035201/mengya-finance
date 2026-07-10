// pages/review-thoughts/review-thoughts.js - 今日心得
const app = getApp()

Page({
  data: {
    // 名言警句
    quote: '',
    quoteAuthor: '',
    // 心得列表
    thoughts: [],
    loading: false,
    // 写心得
    showEditor: false,
    editorContent: '',
    editorTags: [],
    submitting: false,
    tagOptions: [
      '感悟', '教训', '策略', '心态', '纪律', '风险', '机会'
    ],
    selectedTags: []
  },

  onLoad() {
    this.fetchDailyQuote()
    this.fetchThoughts()
  },

  onPullDownRefresh() {
    Promise.all([
      this.fetchDailyQuote(),
      this.fetchThoughts()
    ]).finally(() => wx.stopPullDownRefresh())
  },

  // 获取每日名言
  fetchDailyQuote() {
    app.get('/api/quotes/daily')
      .then(res => {
        this.setData({
          quote: res.quote || res.content || '在别人贪婪时恐惧，在别人恐惧时贪婪。',
          quoteAuthor: res.author || res.source || '巴菲特'
        })
      })
      .catch(() => {
        // 默认名言
        this.setData({
          quote: '在别人贪婪时恐惧，在别人恐惧时贪婪。',
          quoteAuthor: '巴菲特'
        })
      })
  },

  // 获取心得列表
  fetchThoughts() {
    this.setData({ loading: true })
    app.get('/api/thoughts', { page_size: 20 })
      .then(res => {
        const list = res.data || res.items || res.results || []
        this.setData({
          thoughts: list,
          loading: false
        })
      })
      .catch(err => {
        console.error('获取心得失败:', err)
        this.setData({ loading: false })
      })
  },

  // 写心得
  onOpenEditor() {
    this.setData({
      showEditor: true,
      editorContent: '',
      selectedTags: []
    })
  },

  onCloseEditor() {
    this.setData({ showEditor: false })
  },

  onThoughtInput(e) {
    this.setData({ editorContent: e.detail.value })
  },

  // 选择标签
  onTagTap(e) {
    const { tag } = e.currentTarget.dataset
    const { selectedTags } = this.data
    const idx = selectedTags.indexOf(tag)
    if (idx > -1) {
      selectedTags.splice(idx, 1)
    } else {
      selectedTags.push(tag)
    }
    this.setData({ selectedTags })
  },

  // 提交心得
  onSubmitThought() {
    const { editorContent, selectedTags, submitting } = this.data
    if (!editorContent.trim()) {
      wx.showToast({ title: '请输入心得内容', icon: 'none' })
      return
    }
    if (submitting) return

    this.setData({ submitting: true })
    app.showLoading('发表中...')

    app.post('/api/thoughts', {
      content: editorContent,
      tags: selectedTags
    })
      .then(res => {
        wx.hideLoading()
        wx.showToast({ title: '发表成功', icon: 'success' })
        this.setData({
          showEditor: false,
          submitting: false
        })
        this.fetchThoughts()
      })
      .catch(err => {
        wx.hideLoading()
        this.setData({ submitting: false })
        wx.showToast({ title: '发表失败', icon: 'none' })
      })
  },

  // 删除心得
  onDeleteThought(e) {
    const { id } = e.currentTarget.dataset
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这条心得吗？',
      success: (res) => {
        if (res.confirm) {
          app.del(`/api/thoughts/${id}`)
            .then(() => {
              wx.showToast({ title: '已删除', icon: 'success' })
              this.fetchThoughts()
            })
            .catch(() => wx.showToast({ title: '删除失败', icon: 'none' }))
        }
      }
    })
  }
})
