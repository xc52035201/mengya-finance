// pages/index/index.js - 首页
const app = getApp()
const util = require('../../utils/util')

Page({
  data: {
    // 大盘行情
    marketData: [],
    marketLoading: true,
    // 统计卡片
    statsOverview: null,
    statsToday: null,
    statsLoading: true,
    // 快速入口
    quickEntries: [
      { icon: '📺', name: 'B站观点', url: '/pages/opinion/opinion' },
      { icon: '🤖', name: 'AI分析', url: '/pages/ai/ai' },
      { icon: '📝', name: '写复盘', url: '/pages/review/review' },
      { icon: '💡', name: '今日心得', url: '/pages/review-thoughts/review-thoughts' },
      { icon: '📋', name: '今日复盘', url: '/pages/review-daily/review-daily' },
    ]
  },

  onLoad() {
    this.fetchMarketData()
    this.fetchStats()
  },

  onPullDownRefresh() {
    Promise.all([this.fetchMarketData(), this.fetchStats()])
      .finally(() => wx.stopPullDownRefresh())
  },

  // 获取大盘行情 - 适配实际API格式
  fetchMarketData() {
    this.setData({ marketLoading: true })
    return app.get('/api/market')
      .then(res => {
        // 实际API返回: {data: [{code, name, price, change, changePct}, ...]}
        const list = (res && res.data) || []
        this.setData({ marketData: list, marketLoading: false })
      })
      .catch(err => {
        console.error('获取大盘行情失败:', err)
        this.setData({ marketLoading: false })
      })
  },

  // 获取统计 - 适配实际API格式
  fetchStats() {
    this.setData({ statsLoading: true })
    return app.get('/api/stats')
      .then(res => {
        // 实际API返回: {overview: {total_trades, ...}, stock_performance: [...], today_operations: {...}}
        this.setData({
          statsOverview: res ? res.overview || null : null,
          statsToday: res ? res.today_operations || null : null,
          statsLoading: false
        })
      })
      .catch(err => {
        console.error('获取统计数据失败:', err)
        this.setData({ statsLoading: false })
      })
  },

  // 获取涨跌色
  getColor(changePct) {
    if (!changePct) return '#9aa0a6'
    const v = parseFloat(changePct)
    return v > 0 ? '#e74c3c' : v < 0 ? '#2ecc71' : '#9aa0a6'
  },

  // 点击快速入口
  onEntryTap(e) {
    const { url } = e.currentTarget.dataset
    wx.navigateTo({ url })
  },

  // 刷新
  onRefresh() {
    wx.startPullDownRefresh()
  }
})
