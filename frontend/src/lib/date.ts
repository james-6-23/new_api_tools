export const DATE_MIN = '1970-01-01'
export const DATE_MAX = '2099-12-31'

export const DATETIME_MIN = '1970-01-01T00:00'
export const DATETIME_MAX = '2099-12-31T23:59'

/**
 * 兜底截断超出 4 位的年份（如未受限粘贴产生的 "202611-11-20" 或 "+202611-11-20" → "2026-11-20"）
 */
export function sanitizeDateInput(raw: string): string {
  if (!raw) return ''
  return raw.trim().replace(/^\+?(\d{4})\d+(-\d{2}-\d{2}(?:T.*)?)$/, '$1$2')
}

export function validateSingleDate(dateStr: string, label = '日期'): string | null {
  if (!dateStr) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr)
  if (!match) {
    return `${label}格式无效，年份需为 4 位数字`
  }
  const year = Number(match[1])
  if (year < 1970 || year > 2099) {
    return `${label}年份需在 1970–2099 之间`
  }
  return null
}

export function validateDateRange(startDate: string, endDate: string): string | null {
  const startErr = validateSingleDate(startDate, '开始日期')
  if (startErr) return startErr
  const endErr = validateSingleDate(endDate, '结束日期')
  if (endErr) return endErr
  if (startDate && endDate && startDate > endDate) {
    return '开始日期不能晚于结束日期'
  }
  return null
}

export function validateDateTimeInput(dtStr: string): string | null {
  if (!dtStr) return '请选择过期日期'
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(dtStr)
  if (!match) {
    return '日期时间格式无效，年份需为 4 位数字'
  }
  const year = Number(match[1])
  if (year < 1970 || year > 2099) {
    return '年份需在 1970–2099 之间'
  }
  return null
}
