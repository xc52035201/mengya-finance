// pages/review-daily/review-daily.js - 今日操作复盘
const app = getApp()
const util = require('../../utils/util')

Page({
  data: {
    // 今日日期
    today: '',
    // 今日操作列表
    operations: [],
    loading: false,
    // 添加操作
    showAddPanel: false,
    addForm: {
      stock_name: '',
      stock_code: '',
      type: 'buy',
      price: '',
      quantity: '',
      reason: ''
    },
    submitting: false,
    // 今日统计
    todayStats: {
      trades: 0,
      profit: 0,
      buyCount: 0,
      sellCount: 0
    }
  },

  onLoad() {
    const today = this.getToday()
    this.setData({ today })
    this.fetchTodayOperations()
  },

  onPullDownRefresh() {
    this.fetchTodayOperations().finally(() => wx.stopPullDownRefresh())
  },

  getToday() {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  },

  // 获取今日操作
  fetchTodayOperations() {
    this.setData({ loading: true })
    return app.get('/api/reviews/daily', { date: this.data.today })
      .then(res => {
        const list = res.data || res.items || res.operations || res.results || []
        const stats = res.stats || this.calcStats(list)
        this.setData({
          operations: list,
          todayStats: stats,
          loading: false
        })
      })
      .catch(err => {
        console.error('获取今日操作失败:', err)
        this.setData({ loading: false })
      })
  },

  // 本地计算统计
  calcStats(list) {
    let profit = 0, buyCount = 0, sellCount = 0
    list.forEach(item => {
      if (item.type === 'buy') buyCount++
      else if (item.type === 'sell') sellCount++
      if (item.profit) profit += parseFloat(item.profit)
    })
    return {
      trades: list.length,
      profit,
      buyCount,
      sellCount
    }
  },

  // 打开添加面板
  onOpenAdd() {
    this.setData({
      showAddPanel: true,
      addForm: {
        stock_name: '',
        stock_code: '',
        type: 'buy',
        price: '',
        quantity: '',
        reason: ''
      }
    })
  },

  onCloseAdd() {
    this.setData({ showAddPanel: false })
  },

  // 表单输入
  onStockNameInput(e) { this.setData({ 'addForm.stock_name': e.detail.value }) },
  onStockCodeInput(e) { this.setData({ 'addForm.stock_code': e.detail.value }) },
  onPriceInput(e) { this.setData({ 'addForm.price': e.detail.value }) },
  onQuantityInput(e) { this.setData({ 'addForm.quantity': e.detail.value }) },
  onReasonInput(e) { this.setData({ 'addForm.reason': e.detail.value }) },

  onTypeChange(e) {
    this.setData({ 'addForm.type': e.detail.value })
  },

  // 提交今日操作
  onSubmitOperation() {
    const { addForm, submitting } = this.data
    if (!addForm.stock_name.trim()) {
      wx.showToast({ title: '请输入股票名称', icon: 'none' })
      return
    }
    if (!addForm.price) {
      wx.showToast({ title: '请输入价格', icon: 'none' })
      return
    }
    if (submitting) return

    this.setData({ submitting: true })
    app.showLoading('提交中...')

    app.post('/api/reviews/daily', {
      date: this.data.today,
      stock_name: addForm.stock_name,
      stock_code: addForm.stock_code,
      type: addForm.type,
      price: parseFloat(addForm.price),
      quantity: addForm.quantity ? parseInt(addForm.quantity) : undefined,
      reason: addForm.reason
    })
      .then(res => {
        wx.hideLoading()
        wx.showToast({ title: '操作已记录', icon: 'success' })
        this.setData({
          showAddPanel: false,
          submitting: false
        })
        this.fetchTodayOperations()
      })
      .catch(err => {
        wx.hideLoading()
        this.setData({ submitting: false })
        wx.showToast({ title: '提交失败', icon: 'none' })
      })
  },

  // 删除操作
  onDeleteOperation(e) {
    const { id } = e.currentTarget.dataset
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这条操作记录吗？',
      success: (res) => {
        if (res.confirm) {
          app.del(`/api/reviews/daily/${id}`)
            .then(() => {
              wx.showToast({ title: '已删除', icon: 'success' })
              this.fetchTodayOperations()
            })
            .catch(() => {
              wx.showToast({ title: '删除失败', icon: 'none' })
            })
        }
      }
    })
  }
})
