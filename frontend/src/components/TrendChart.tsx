import { useMemo } from 'react'
import ReactECharts from 'echarts-for-react/esm/core'
import * as echarts from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart3, TrendingUp } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { Skeleton } from './ui/skeleton'
import { EmptyState } from './ui/page-shell'
import { useTheme } from '../contexts/ThemeContext'

echarts.use([
  BarChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CanvasRenderer,
])

export interface DailyTrend {
  date?: string
  hour?: string
  timestamp?: number
  request_count: number
  quota_used: number
  unique_users?: number
}

interface TrendChartProps {
  data: DailyTrend[]
  period: string
  loading?: boolean
  totalRequests?: number
}

export function TrendChart({ data, period, loading, totalRequests }: TrendChartProps) {
  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === 'dark'
  const isHourlyMode = period === '24h'

  const periodText =
    period === '24h'
      ? '过去 24 小时逐小时吞吐与额度消耗双轴联动'
      : period === '3d'
        ? '过去 3 天每日调用量与额度走势'
        : period === '7d'
          ? '过去 7 天每日调用量与额度走势'
          : '过去 14 天每日调用量与额度走势'

  const seriesPoints = useMemo(() => {
    if (!data || data.length === 0) return []
    return data.map((d) => {
      let label = ''
      if (d.timestamp) {
        const dt = new Date(d.timestamp * 1000)
        label = isHourlyMode
          ? dt.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
          : dt.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
      } else if (isHourlyMode && d.hour) {
        label = d.hour.split(' ')[1] || d.hour.slice(-5)
      } else if (d.date) {
        label = d.date.slice(5)
      } else if (d.hour) {
        label = d.hour.split(' ')[1] || d.hour.slice(-5)
      }
      return {
        label,
        requests: Number(d.request_count || 0),
        quotaUsd: Number(((d.quota_used || 0) / 500000).toFixed(4)),
        uniqueUsers: d.unique_users,
      }
    })
  }, [data, isHourlyMode])

  const hasActivity = useMemo(
    () => seriesPoints.some((p) => p.requests > 0 || p.quotaUsd > 0),
    [seriesPoints]
  )

  const option = useMemo(() => {
    const labels = seriesPoints.map((p) => p.label)
    const requests = seriesPoints.map((p) => p.requests)
    const quotas = seriesPoints.map((p) => p.quotaUsd)

    const axisText = isDark ? '#94a3b8' : '#64748b'
    const splitLine = isDark ? 'rgba(148, 163, 184, 0.1)' : 'rgba(15, 23, 42, 0.06)'
    const barTop = isDark ? '#818cf8' : '#6366f1'
    const barBottom = isDark ? 'rgba(99, 102, 241, 0.25)' : 'rgba(99, 102, 241, 0.32)'
    const lineColor = isDark ? '#34d399' : '#059669'

    return {
      animationDuration: 450,
      grid: {
        top: 38,
        right: 50,
        bottom: 26,
        left: 48,
      },
      legend: {
        top: 0,
        right: 0,
        itemWidth: 10,
        itemHeight: 6,
        textStyle: {
          color: axisText,
          fontSize: 11,
        },
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: isDark ? 'rgba(15, 20, 34, 0.96)' : 'rgba(255, 255, 255, 0.98)',
        borderColor: isDark ? 'rgba(99, 102, 241, 0.3)' : 'rgba(99, 102, 241, 0.18)',
        borderWidth: 1,
        padding: [10, 14],
        textStyle: {
          color: isDark ? '#f8fafc' : '#0f172a',
          fontSize: 12,
        },
        axisPointer: {
          type: 'shadow',
          shadowStyle: {
            color: isDark ? 'rgba(99, 102, 241, 0.07)' : 'rgba(99, 102, 241, 0.05)',
          },
        },
        formatter: (params: unknown) => {
          const items = Array.isArray(params) ? params : []
          if (items.length === 0) return ''
          const idx = (items[0] as { dataIndex?: number }).dataIndex ?? 0
          const pt = seriesPoints[idx]
          if (!pt) return ''
          const usersRow =
            pt.uniqueUsers !== undefined
              ? `<div style="display:flex;justify-content:space-between;gap:18px;margin-top:5px;color:${axisText}"><span>活跃用户</span><span style="font-variant-numeric:tabular-nums;font-weight:600;color:${isDark ? '#e2e8f0' : '#0f172a'}">${pt.uniqueUsers.toLocaleString('zh-CN')}</span></div>`
              : ''
          return `
            <div style="min-width:160px;font-family:inherit">
              <div style="font-size:11px;color:${axisText};margin-bottom:7px;font-weight:600">${pt.label}</div>
              <div style="display:flex;justify-content:space-between;gap:18px">
                <span style="display:inline-flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:2px;background:${barTop}"></span>请求次数</span>
                <span style="font-variant-numeric:tabular-nums;font-weight:700">${pt.requests.toLocaleString('zh-CN')}</span>
              </div>
              <div style="display:flex;justify-content:space-between;gap:18px;margin-top:5px">
                <span style="display:inline-flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:99px;background:${lineColor}"></span>消耗额度</span>
                <span style="font-variant-numeric:tabular-nums;font-weight:700;color:${lineColor}">$${pt.quotaUsd.toFixed(2)}</span>
              </div>
              ${usersRow}
            </div>
          `
        },
      },
      xAxis: {
        type: 'category',
        data: labels,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: axisText,
          fontSize: 11,
          hideOverlap: true,
        },
      },
      yAxis: [
        {
          type: 'value',
          splitNumber: 4,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: splitLine, type: 'dashed' } },
          axisLabel: {
            color: axisText,
            fontSize: 11,
            formatter: (v: number) =>
              v >= 1_000_000
                ? `${(v / 1_000_000).toFixed(1)}M`
                : v >= 1_000
                  ? `${(v / 1_000).toFixed(0)}k`
                  : `${v}`,
          },
        },
        {
          type: 'value',
          splitNumber: 4,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: {
            color: axisText,
            fontSize: 11,
            formatter: (v: number) => `$${v >= 100 ? v.toFixed(0) : v.toFixed(1)}`,
          },
        },
      ],
      series: [
        {
          name: '请求次数',
          type: 'bar',
          yAxisIndex: 0,
          barMaxWidth: 22,
          itemStyle: {
            borderRadius: [5, 5, 0, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: barTop },
              { offset: 1, color: barBottom },
            ]),
          },
          emphasis: {
            itemStyle: {
              color: isDark ? '#a5b4fc' : '#4f46e5',
            },
          },
          data: requests,
        },
        {
          name: '消耗额度 ($)',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.35,
          symbol: 'circle',
          symbolSize: 6,
          showSymbol: seriesPoints.length <= 14,
          lineStyle: {
            width: 2.5,
            color: lineColor,
          },
          itemStyle: {
            color: lineColor,
            borderWidth: 2,
            borderColor: isDark ? '#111624' : '#ffffff',
          },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              {
                offset: 0,
                color: isDark ? 'rgba(52, 211, 153, 0.24)' : 'rgba(16, 185, 129, 0.16)',
              },
              {
                offset: 1,
                color: 'rgba(52, 211, 153, 0.0)',
              },
            ]),
          },
          data: quotas,
        },
      ],
    }
  }, [isDark, seriesPoints])

  return (
    <Card className="flex flex-col h-full overflow-hidden relative">
      <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-indigo-500/70 via-sky-500/50 to-emerald-500/70" />
      <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
            <TrendingUp className="h-4 w-4" />
          </div>
          <div>
            <CardTitle className="text-sm font-semibold">请求与额度消耗趋势</CardTitle>
            <CardDescription className="mt-0.5">{periodText}</CardDescription>
          </div>
        </div>
        {totalRequests !== undefined && (
          <div className="rounded-xl border border-border/80 bg-muted/40 px-3 py-1.5 text-right">
            <div className="text-[10px] font-medium text-muted-foreground">窗口总请求</div>
            <div className="text-sm font-bold tabular-nums text-foreground">
              {totalRequests.toLocaleString('zh-CN')}
            </div>
          </div>
        )}
      </CardHeader>

      <CardContent className="flex-1 pt-2 flex flex-col justify-center min-h-[295px]">
        {loading ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-60 w-full rounded-xl" />
          </div>
        ) : seriesPoints.length === 0 || !hasActivity ? (
          <EmptyState
            icon={BarChart3}
            title="当前时间窗口内暂无请求流量"
            description="产生模型调用日志后，此处将实时展示请求量与额度双轴曲线"
            className="h-[260px] border-none bg-muted/20"
          />
        ) : (
          <ReactECharts
            echarts={echarts}
            option={option}
            notMerge
            lazyUpdate
            style={{ height: '275px', width: '100%' }}
          />
        )}
      </CardContent>
    </Card>
  )
}
