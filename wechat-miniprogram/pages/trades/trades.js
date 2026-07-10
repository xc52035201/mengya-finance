// pages/trades/trades.js - 交易记录页面
const app = getApp()
const util = require('../../utils/util')

Page({
  data: {
    tradeList: [],
    loading: false,
    page: 1,
    hasMore: true,
    // 筛选
    filterType: 'all', // all | buy | sell
    filterDate: '',
    // 统计
    stats: {
      totalTrades: 0,
      totalProfit: 0,
      winRate: 0
    }
  },

  onLoad() {
    this.fetchTrades()
  },

  onPullDownRefresh() {
    this.setData({ page: 1, tradeList: [], hasMore: true })
    this.fetchTrades().finally(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    if (this.data.loading || !this.data.hasMore) return
    this.setData({ page: this.data.page + 1 })
    this.fetchTrades()
  },

  // 获取交易记录
  fetchTrades() {
    const { page, filterType, filterDate } = this.data
    this.setData({ loading: true })

    return app.get('/api/trades', {
      page,
      page_size: 30,
      type: filterType !== 'all' ? filterType : undefined,
      date: filterDate || undefined
    })
      .then(res => {
        const list = res.data || res.items || res.results || []
        const stats = res.stats || this.data.stats
        this.setData({
          tradeList: page === 1 ? list : this.data.tradeList.concat(list),
          hasMore: list.length >= 30,
          stats,
          loading: false
        })
      })
      .catch(err => {
        console.error('获取交易记录失败:', err)
        this.setData({ loading: false })
      })
  },

  // 筛选买入/卖出
  onFilterType(e) {
    const value = e.currentTarget.dataset.value
    if (value === this.data.filterType) return
    this.setData({
      filterType: value,
      page: 1,
      tradeList: [],
      hasMore: true
    })
    this.fetchTrades()
  },

  // 点击交易项
  onTradeTap(e) {
    const { id } = e.currentTarget.dataset
    wx.showModal({
      title: '交易详情',
      content: '查看完整交易信息',
      confirmText: '查看',
      success: (res) => {
        if (res.confirm) {
          wx.showToast({ title: '详情页开发中', icon: 'none' })
        }
      }
    })
  }
})
