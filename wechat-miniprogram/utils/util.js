/**
 * 工具函数
 */
const formatTime = (date) => {
  const d = new Date(date)
  const year = d.getFullYear()
  const month = padZero(d.getMonth() + 1)
  const day = padZero(d.getDate())
  const hour = padZero(d.getHours())
  const minute = padZero(d.getMinutes())
  const second = padZero(d.getSeconds())
  return `${year}-${month}-${day} ${hour}:${minute}:${second}`
}

const formatDate = (date) => {
  const d = new Date(date)
  const year = d.getFullYear()
  const month = padZero(d.getMonth() + 1)
  const day = padZero(d.getDate())
  return `${year}-${month}-${day}`
}

const padZero = (n) => {
  return n < 10 ? '0' + n : '' + n
}

/**
 * 价格格式化
 */
const formatPrice = (price) => {
  const num = parseFloat(price)
  if (isNaN(num)) return '--'
  return num.toFixed(2)
}

/**
 * 涨跌幅格式化
 */
const formatPercent = (val) => {
  const num = parseFloat(val)
  if (isNaN(num)) return '--'
  const prefix = num > 0 ? '+' : ''
  return `${prefix}${num.toFixed(2)}%`
}

/**
 * 金额格式化（万/亿）
 */
const formatMoney = (val) => {
  const num = parseFloat(val)
  if (isNaN(num)) return '--'
  if (Math.abs(num) >= 100000000) {
    return (num / 100000000).toFixed(2) + '亿'
  }
  if (Math.abs(num) >= 10000) {
    return (num / 10000).toFixed(2) + '万'
  }
  return num.toFixed(2)
}

/**
 * 判断涨跌颜色
 */
const getColorByChange = (val) => {
  const num = parseFloat(val)
  if (isNaN(num) || num === 0) return '#9aa0a6'
  return num > 0 ? '#e74c3c' : '#2ecc71'
}

/**
 * 获取股票涨跌图标
 */
const getChangeIcon = (val) => {
  const num = parseFloat(val)
  if (isNaN(num) || num === 0) return '—'
  return num > 0 ? '↑' : '↓'
}

module.exports = {
  formatTime,
  formatDate,
  formatPrice,
  formatPercent,
  formatMoney,
  getColorByChange,
  getChangeIcon
}
