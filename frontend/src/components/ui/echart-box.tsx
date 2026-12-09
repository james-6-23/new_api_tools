import { useMemo } from 'react'
import ReactECharts from 'echarts-for-react/esm/core'
import * as echarts from 'echarts/core'
import { BarChart, LineChart, PieChart } from 'echarts/charts'
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { useTheme } from '../../contexts/ThemeContext'

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CanvasRenderer,
])

export interface ChartThemeTokens {
  isDark: boolean
  axisText: string
  splitLine: string
  tooltipBg: string
  tooltipBorder: string
  tooltipText: string
  primary: string
  emerald: string
  amber: string
  rose: string
  violet: string
  cyan: string
  palette: string[]
}

export function getChartThemeTokens(isDark: boolean): ChartThemeTokens {
  return {
    isDark,
    axisText: isDark ? '#94a3b8' : '#64748b',
    splitLine: isDark ? 'rgba(148, 163, 184, 0.1)' : 'rgba(15, 23, 42, 0.06)',
    tooltipBg: isDark ? 'rgba(15, 20, 34, 0.96)' : 'rgba(255, 255, 255, 0.97)',
    tooltipBorder: isDark ? 'rgba(99, 102, 241, 0.28)' : 'rgba(99, 102, 241, 0.18)',
    tooltipText: isDark ? '#f8fafc' : '#0f172a',
    primary: isDark ? '#818cf8' : '#5850ec',
    emerald: isDark ? '#34d399' : '#059669',
    amber: isDark ? '#fbbf24' : '#d97706',
    rose: isDark ? '#fb7185' : '#e11d48',
    violet: isDark ? '#c084fc' : '#7c3aed',
    cyan: isDark ? '#38bdf8' : '#0284c7',
    palette: isDark
      ? ['#818cf8', '#38bdf8', '#34d399', '#c084fc', '#fbbf24', '#fb7185', '#94a3b8']
      : ['#5850ec', '#0284c7', '#059669', '#7c3aed', '#d97706', '#e11d48', '#64748b'],
  }
}

interface ThemedEChartProps {
  buildOption: (tokens: ChartThemeTokens, ec: typeof echarts) => Record<string, unknown>
  height?: number | string
  className?: string
}

export function ThemedEChart({ buildOption, height = 260, className }: ThemedEChartProps) {
  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === 'dark'

  const option = useMemo(() => {
    const tokens = getChartThemeTokens(isDark)
    return buildOption(tokens, echarts)
  }, [buildOption, isDark])

  return (
    <ReactECharts
      echarts={echarts}
      option={option}
      notMerge
      lazyUpdate
      className={className}
      style={{ height: typeof height === 'number' ? `${height}px` : height, width: '100%' }}
    />
  )
}

export { echarts }
