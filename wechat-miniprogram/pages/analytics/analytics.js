// pages/analytics/analytics.js - 分析页面（股票盈亏排名）
const app = getApp()
const util = require('../../utils/util')

Page({
  data: {
    // 排名数据
    rankList: [],
    loading: false,
    // 排序方式
    sortBy: 'profit', // profit | profitRate | times
    sortOrder: 'desc', // desc | asc
    // 筛选
    dateRange: 'all', // all | today | week | month
    // 统计摘要
    summary: {
      totalProfit: 0,
      winCount: 0,
      loseCount: 0,
      winRate: 0
    },
    // 排序选项
    sortOptions: [
      { value: 'profit', label: '盈亏金额' },
      { value: 'profitRate', label: '盈亏比例' },
      { value: 'times', label: '交易次数' }
    ],
    dateOptions: [
      { value: 'all', label: '全部' },
      { value: 'today', label: '今日' },
      { value: 'week', label: '本周' },
      { value: 'month', label: '本月' }
    ]
  },

  onLoad() {
    this.fetchRankings()
  },

  onPullDownRefresh() {
    this.fetchRankings().finally(() => wx.stopPullDownRefresh())
  },

  // 获取股票排名数据
  fetchRankings() {
    const { sortBy, sortOrder, dateRange } = this.data
    this.setData({ loading: true })

    return app.get('/api/analytics/stock-rankings', {
      sort_by: sortBy,
      sort_order: sortOrder,
      date_range: dateRange
    })
      .then(res => {
        const list = res.data || res.items || res.results || []
        const summary = res.summary || this.calcSummary(list)
        this.setData({
          rankList: list,
          summary,
          loading: false
        })
      })
      .catch(err => {
        console.error('获取排名数据失败:', err)
        this.setData({ loading: false })
      })
  },

  // 本地计算摘要
  calcSummary(list) {
    let totalProfit = 0, winCount = 0, loseCount = 0
    list.forEach(item => {
      const profit = parseFloat(item.total_profit || item.profit || 0)
      totalProfit += profit
      if (profit > 0) winCount++
      else if (profit < 0) loseCount++
    })
    const total = winCount + loseCount
    return {
      totalProfit,
      winCount,
      loseCount,
      winRate: total > 0 ? ((winCount / total) * 100).toFixed(1) : 0
    }
  },

  // 切换排序方式
  onSortChange(e) {
    const value = e.currentTarget.dataset.value
    const { sortBy, sortOrder } = this.data
    if (sortBy === value) {
      // 切换升降序
      this.setData({
        sortOrder: sortOrder === 'desc' ? 'asc' : 'desc'
      })
    } else {
      this.setData({
        sortBy: value,
        sortOrder: 'desc'
      })
    }
    this.fetchRankings()
  },

  // 切换日期范围
  onDateChange(e) {
    const value = e.currentTarget.dataset.value
    if (value === this.data.dateRange) return
    this.setData({ dateRange: value })
    this.fetchRankings()
  },

  // 查看股票详情
  onStockTap(e) {
    const { code, name } = e.currentTarget.dataset
    wx.showModal({
      title: name,
      content: `股票代码: ${code}\n查看详细分析?`,
      confirmText: '查看',
      success: (res) => {
        if (res.confirm) {
          wx.showToast({ title: '详情页开发中', icon: 'none' })
        }
      }
    })
  }
})
