import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { useToast } from './Toast'
import ReactECharts from 'echarts-for-react/esm/core'
import * as echarts from 'echarts/core'
import { MapChart } from 'echarts/charts'
import { TooltipComponent, VisualMapComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import {
  Globe,
  MapPin,
  RefreshCw,
  Loader2,
  TrendingUp,
  AlertTriangle,
  Activity,
  ChevronDown,
  Timer,
  Map as MapIcon,
  Database,
  CheckCircle2,
} from 'lucide-react'
import { IPLookup } from './IPLookup'
import { StatCard } from './StatCard'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { PageHeader, EmptyState } from './ui/page-shell'
import { getChartThemeTokens } from './ui/echart-box'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table'
import { cn } from '../lib/utils'

echarts.use([MapChart, TooltipComponent, VisualMapComponent, CanvasRenderer])

interface RegionStats {
  country: string
  country_code: string
  region?: string
  city?: string
  ip_count: number
  request_count: number
  user_count: number
  percentage: number
}

interface IPDistributionData {
  total_ips: number
  total_requests: number
  sampled_ip_limit: number
  sampled_ips: number
  sampled_requests: number
  coverage_percentage: number
  geo_available: boolean
  domestic_percentage: number
  overseas_percentage: number
  by_country: RegionStats[]
  by_province: RegionStats[]
  top_cities: RegionStats[]
  snapshot_time: number
}

type TimeWindow = '1h' | '6h' | '24h' | '7d'
type MapType = 'world' | 'china'

// 省份名称映射（GeoIP 返回英文名，ECharts 中国地图使用中文名）
const provinceNameMap: Record<string, string> = {
  Beijing: '北京',
  Tianjin: '天津',
  Hebei: '河北',
  Shanxi: '山西',
  'Inner Mongolia': '内蒙古',
  'Nei Mongol': '内蒙古',
  Liaoning: '辽宁',
  Jilin: '吉林',
  Heilongjiang: '黑龙江',
  Shanghai: '上海',
  Jiangsu: '江苏',
  Zhejiang: '浙江',
  Anhui: '安徽',
  Fujian: '福建',
  Jiangxi: '江西',
  Shandong: '山东',
  Henan: '河南',
  Hubei: '湖北',
  Hunan: '湖南',
  Guangdong: '广东',
  Guangxi: '广西',
  'Guangxi Zhuang': '广西',
  Hainan: '海南',
  Chongqing: '重庆',
  Sichuan: '四川',
  Guizhou: '贵州',
  Yunnan: '云南',
  Tibet: '西藏',
  Xizang: '西藏',
  Shaanxi: '陕西',
  Gansu: '甘肃',
  Qinghai: '青海',
  Ningxia: '宁夏',
  'Ningxia Hui': '宁夏',
  Xinjiang: '新疆',
  'Xinjiang Uyghur': '新疆',
  Taiwan: '台湾',
  'Hong Kong': '香港',
  Macau: '澳门',
  Macao: '澳门',
  北京: '北京',
  天津: '天津',
  河北: '河北',
  山西: '山西',
  内蒙古: '内蒙古',
  辽宁: '辽宁',
  吉林: '吉林',
  黑龙江: '黑龙江',
  上海: '上海',
  江苏: '江苏',
  浙江: '浙江',
  安徽: '安徽',
  福建: '福建',
  江西: '江西',
  山东: '山东',
  河南: '河南',
  湖北: '湖北',
  湖南: '湖南',
  广东: '广东',
  广西: '广西',
  海南: '海南',
  重庆: '重庆',
  四川: '四川',
  贵州: '贵州',
  云南: '云南',
  西藏: '西藏',
  陕西: '陕西',
  甘肃: '甘肃',
  青海: '青海',
  宁夏: '宁夏',
  新疆: '新疆',
  台湾: '台湾',
  香港: '香港',
  澳门: '澳门',
}

// 国家代码到英文名称映射（ECharts 世界地图使用英文名）
const countryCodeToName: Record<string, string> = {
  CN: 'China',
  US: 'United States',
  JP: 'Japan',
  KR: 'South Korea',
  DE: 'Germany',
  FR: 'France',
  GB: 'United Kingdom',
  RU: 'Russia',
  CA: 'Canada',
  AU: 'Australia',
  BR: 'Brazil',
  IN: 'India',
  SG: 'Singapore',
  HK: 'Hong Kong',
  TW: 'Taiwan',
  NL: 'Netherlands',
  SE: 'Sweden',
  CH: 'Switzerland',
  IT: 'Italy',
  ES: 'Spain',
  PL: 'Poland',
  UA: 'Ukraine',
  TH: 'Thailand',
  VN: 'Vietnam',
  MY: 'Malaysia',
  ID: 'Indonesia',
  PH: 'Philippines',
  MX: 'Mexico',
  AR: 'Argentina',
  ZA: 'South Africa',
  AE: 'United Arab Emirates',
  SA: 'Saudi Arabia',
  TR: 'Turkey',
  IE: 'Ireland',
  FI: 'Finland',
  NO: 'Norway',
  DK: 'Denmark',
  AT: 'Austria',
  BE: 'Belgium',
  CZ: 'Czechia',
  PT: 'Portugal',
  NZ: 'New Zealand',
  IL: 'Israel',
  EG: 'Egypt',
  CL: 'Chile',
  CO: 'Colombia',
  PE: 'Peru',
  RO: 'Romania',
  HU: 'Hungary',
  GR: 'Greece',
  BD: 'Bangladesh',
  PK: 'Pakistan',
}

function formatCountdown(seconds: number) {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}:${secs.toString().padStart(2, '0')}` : `${secs}s`
}

const getIntervalLabel = (interval: number) => {
  switch (interval) {
    case 0:
      return '关闭'
    case 30:
      return '30 秒'
    case 60:
      return '1 分钟'
    case 120:
      return '2 分钟'
    case 300:
      return '5 分钟'
    case 600:
      return '10 分钟'
    default:
      return '关闭'
  }
}

export function IPAnalysis() {
  const { token } = useAuth()
  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === 'dark'
  const { showToast } = useToast()

  const [data, setData] = useState<IPDistributionData | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('24h')
  const [mapLoaded, setMapLoaded] = useState(false)
  const [chinaMapLoaded, setChinaMapLoaded] = useState(false)
  const [mapType, setMapType] = useState<MapType>('world')
  const mapLoadedRef = useRef(false)
  const chinaMapLoadedRef = useRef(false)

  const [showIntervalDropdown, setShowIntervalDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowIntervalDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const IP_REFRESH_KEY = 'ip_analysis_refresh_interval'
  const [refreshInterval, setRefreshInterval] = useState<number>(() => {
    const saved = localStorage.getItem(IP_REFRESH_KEY)
    return saved ? parseInt(saved, 10) : 0
  })
  const [countdown, setCountdown] = useState(refreshInterval)
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const refreshIntervalRef = useRef(refreshInterval)
  const [systemScale, setSystemScale] = useState<string>('')

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const [mapError, setMapError] = useState(false)
  const [chinaMapError, setChinaMapError] = useState(false)

  // 加载世界地图 - 多源备用 + 超时处理
  useEffect(() => {
    if (mapLoadedRef.current) return
    mapLoadedRef.current = true

    const MAP_SOURCES = [
      '/world.json',
      'https://cdn.jsdelivr.net/gh/mouday/echarts-map@master/echarts-4.2.1-rc1-map/json/world.json',
      'https://fastly.jsdelivr.net/gh/mouday/echarts-map@master/echarts-4.2.1-rc1-map/json/world.json',
      'https://gcore.jsdelivr.net/gh/mouday/echarts-map@master/echarts-4.2.1-rc1-map/json/world.json',
    ]

    const fetchWithTimeout = (url: string, timeout = 8000): Promise<Response> =>
      Promise.race([
        fetch(url),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout')), timeout)),
      ])

    const tryLoadMap = async () => {
      for (const url of MAP_SOURCES) {
        try {
          const res = await fetchWithTimeout(url)
          if (!res.ok) continue
          const worldJson = await res.json()
          echarts.registerMap('world', worldJson)
          setMapLoaded(true)
          return
        } catch (err) {
          console.warn(`[Map] Failed: ${url}`, err)
        }
      }
      setMapError(true)
    }

    void tryLoadMap()
  }, [])

  // 加载中国地图（按需加载）
  useEffect(() => {
    if (mapType !== 'china' || chinaMapLoadedRef.current) return
    chinaMapLoadedRef.current = true

    const CHINA_MAP_SOURCES = [
      '/china.json',
      'https://cdn.jsdelivr.net/gh/mouday/echarts-map@master/echarts-4.2.1-rc1-map/json/china.json',
      'https://fastly.jsdelivr.net/gh/mouday/echarts-map@master/echarts-4.2.1-rc1-map/json/china.json',
    ]

    const fetchWithTimeout = (url: string, timeout = 8000): Promise<Response> =>
      Promise.race([
        fetch(url),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout')), timeout)),
      ])

    const tryLoadChinaMap = async () => {
      for (const url of CHINA_MAP_SOURCES) {
        try {
          const res = await fetchWithTimeout(url)
          if (!res.ok) continue
          const chinaJson = await res.json()
          echarts.registerMap('china', chinaJson)
          setChinaMapLoaded(true)
          return
        } catch (err) {
          console.warn(`[ChinaMap] Failed: ${url}`, err)
        }
      }
      setChinaMapError(true)
    }

    void tryLoadChinaMap()
  }, [mapType])

  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchSystemScale = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/system/scale`, { headers: getAuthHeaders() })
      const res = await response.json()
      if (res.success && res.data?.settings) {
        const settings = res.data.settings
        const interval = settings.frontend_refresh_interval || 60
        setSystemScale(settings.description || '')

        const saved = localStorage.getItem(IP_REFRESH_KEY)
        if (!saved) {
          setRefreshInterval(interval)
          setCountdown(interval)
          refreshIntervalRef.current = interval
        }
      }
    } catch (error) {
      console.error('Failed to fetch system scale:', error)
    }
  }, [apiUrl, getAuthHeaders])

  useEffect(() => {
    void fetchSystemScale()
  }, [fetchSystemScale])

  const fetchData = useCallback(
    async (noCache = false) => {
      try {
        const cacheParam = noCache ? '&no_cache=true' : ''
        const response = await fetch(
          `${apiUrl}/api/dashboard/ip-distribution?window=${timeWindow}${cacheParam}`,
          { headers: getAuthHeaders() }
        )
        const result = await response.json()
        if (result.success) {
          setData(result.data)
        }
      } catch (error) {
        console.error('Failed to fetch IP distribution:', error)
        showToast('error', '获取 IP 分布数据失败')
      }
    },
    [apiUrl, getAuthHeaders, timeWindow, showToast]
  )

  useEffect(() => {
    const loadData = async () => {
      setLoading(true)
      await fetchData()
      setLoading(false)
    }
    void loadData()
  }, [fetchData])

  const handleRefresh = async () => {
    setRefreshing(true)
    await fetchData(true)
    setRefreshing(false)
    if (refreshInterval > 0) {
      setCountdown(refreshInterval)
    }
    showToast('success', '数据已刷新')
  }

  useEffect(() => {
    refreshIntervalRef.current = refreshInterval
  }, [refreshInterval])

  const handleRefreshIntervalChange = useCallback(
    (val: number) => {
      setRefreshInterval(val)
      setCountdown(val)
      refreshIntervalRef.current = val
      if (val > 0) {
        localStorage.setItem(IP_REFRESH_KEY, val.toString())
        const label = val >= 60 ? `${val / 60} 分钟` : `${val} 秒`
        showToast('success', `IP 分析自动刷新已设置为 ${label}`)
      } else {
        localStorage.removeItem(IP_REFRESH_KEY)
        showToast('info', 'IP 分析自动刷新已关闭')
      }
    },
    [showToast]
  )

  useEffect(() => {
    if (refreshInterval <= 0) {
      if (countdownRef.current) {
        clearInterval(countdownRef.current)
        countdownRef.current = null
      }
      return
    }

    setCountdown(refreshIntervalRef.current)

    const doAutoRefresh = async () => {
      await fetchData(true)
    }

    countdownRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          void doAutoRefresh()
          return refreshIntervalRef.current
        }
        return prev - 1
      })
    }, 1000)

    return () => {
      if (countdownRef.current) {
        clearInterval(countdownRef.current)
      }
    }
  }, [refreshInterval, fetchData])

  const formatNumber = (num: number) => {
    if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`
    if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`
    return num.toLocaleString('zh-CN')
  }

  const getTimeWindowLabel = (window: TimeWindow) => {
    const labels: Record<TimeWindow, string> = {
      '1h': '1小时',
      '6h': '6小时',
      '24h': '24小时',
      '7d': '7天',
    }
    return labels[window]
  }

  const buildGeoMapOption = useCallback(
    (kind: MapType) => {
      if (!data) return {}
      if (kind === 'world' && !mapLoaded) return {}
      if (kind === 'china' && !chinaMapLoaded) return {}

      const tokens = getChartThemeTokens(isDark)
      const list = kind === 'world' ? data.by_country : data.by_province
      const maxValue = Math.max(list[0]?.request_count || 100, 1)
      const totalRequests =
        kind === 'world'
          ? Math.max(data.total_requests || 1, 1)
          : Math.max(
              data.by_province.reduce((sum, item) => sum + item.request_count, 0),
              1
            )

      const dataMap = new Map(
        list.map((item) => [
          kind === 'world'
            ? countryCodeToName[item.country_code] || item.country
            : provinceNameMap[item.region || ''] || item.region || '',
          item,
        ])
      )

      const mapData = list.map((item) => ({
        name:
          kind === 'world'
            ? countryCodeToName[item.country_code] || item.country
            : provinceNameMap[item.region || ''] || item.region || '',
        value: item.request_count,
      }))

      const mapCanvasBg = isDark ? '#111114' : '#fafafa'
      const landFill = isDark ? '#1c1c22' : '#f1f5f9'
      const landBorder = isDark ? '#32323c' : '#cbd5e1'
      const gradientColors =
        kind === 'world'
          ? isDark
            ? ['#1e2436', '#283266', '#3b499e', '#5b6ce2', '#818cf8']
            : ['#eef2ff', '#c7d2fe', '#818cf8', '#4f46e5', '#3730a3']
          : isDark
            ? ['#172b2a', '#134e4a', '#0f766e', '#14b8a6', '#34d399']
            : ['#ecfdf5', '#a7f3d0', '#34d399', '#059669', '#047857']

      return {
        backgroundColor: mapCanvasBg,
        tooltip: {
          trigger: 'item',
          backgroundColor: tokens.tooltipBg,
          borderColor: tokens.tooltipBorder,
          borderWidth: 1,
          padding: [10, 14],
          textStyle: {
            color: tokens.tooltipText,
            fontSize: 12,
          },
          formatter: (params: { seriesType?: string; name?: string }) => {
            if (params.seriesType === 'effectScatter') return ''
            const regionName = params.name || '-'
            const itemData = dataMap.get(regionName)
            if (itemData) {
              const pct = ((itemData.request_count / totalRequests) * 100).toFixed(2)
              return `
                <div style="font-weight:600;font-size:13px;margin-bottom:6px;padding-bottom:6px;border-bottom:1px solid ${tokens.tooltipBorder}">
                  ${regionName}
                </div>
                <div style="display:grid;grid-template-columns:auto auto;gap:3px 16px;font-size:12px;font-variant-numeric:tabular-nums;">
                  <span style="color:${tokens.axisText}">请求流量</span>
                  <span style="font-weight:600;text-align:right;">${itemData.request_count.toLocaleString('zh-CN')}</span>
                  <span style="color:${tokens.axisText}">流量占比</span>
                  <span style="font-weight:500;text-align:right;">${pct}%</span>
                  <span style="color:${tokens.axisText}">独立 IP</span>
                  <span style="font-weight:500;text-align:right;">${itemData.ip_count.toLocaleString('zh-CN')}</span>
                  <span style="color:${tokens.axisText}">关联用户</span>
                  <span style="font-weight:500;text-align:right;">${itemData.user_count.toLocaleString('zh-CN')}</span>
                </div>
              `
            }
            return `<div style="font-weight:500;font-size:12px">${regionName}</div><div style="color:${tokens.axisText};font-size:11px;margin-top:2px;">当前窗口无采样请求</div>`
          },
        },
        visualMap: {
          min: 0,
          max: maxValue,
          text: ['高', '低'],
          realtime: false,
          calculable: true,
          inRange: {
            color: gradientColors,
          },
          textStyle: {
            color: tokens.axisText,
            fontSize: 11,
          },
          left: 16,
          bottom: 16,
          itemWidth: 10,
          itemHeight: 110,
        },
        series: [
          {
            name: '流量分布',
            type: 'map',
            map: kind,
            roam: true,
            scaleLimit: { min: 1, max: 10 },
            zoom: 1.18,
            emphasis: {
              label: {
                show: true,
                color: tokens.tooltipText,
                fontSize: 11,
                fontWeight: 600,
              },
              itemStyle: {
                areaColor: tokens.amber,
                borderColor: isDark ? '#fbbf24' : '#d97706',
                borderWidth: 1,
              },
            },
            select: { disabled: true },
            itemStyle: {
              areaColor: landFill,
              borderColor: landBorder,
              borderWidth: 0.6,
            },
            label: { show: false },
            data: mapData,
          },
        ],
      }
    },
    [data, mapLoaded, chinaMapLoaded, isDark]
  )

  const currentMapOption = useMemo(() => buildGeoMapOption(mapType), [buildGeoMapOption, mapType])
  const isCurrentMapLoaded = mapType === 'world' ? mapLoaded : chinaMapLoaded
  const isCurrentMapError = mapType === 'world' ? mapError : chinaMapError

  const maxCountryRequests = useMemo(
    () => Math.max(...(data?.by_country.slice(0, 10).map((c) => c.request_count) || [1]), 1),
    [data]
  )
  const maxProvinceRequests = useMemo(
    () => Math.max(...(data?.by_province.slice(0, 10).map((p) => p.request_count) || [1]), 1),
    [data]
  )

  return (
    <div className="space-y-6">
      {/* ── Page Header ── */}
      <PageHeader
        title="IP 地区分析"
        description="追踪全球与中国各省访问来源分布、样本覆盖率及单 IP 用户溯源"
        badge={
          systemScale ? (
            <Badge variant="secondary" className="text-[11px] font-normal">
              {systemScale}
            </Badge>
          ) : undefined
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {/* Segmented Time Window */}
            <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
              {(['1h', '6h', '24h', '7d'] as TimeWindow[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setTimeWindow(w)}
                  className={cn(
                    'px-2.5 h-7 text-xs font-medium rounded transition-colors',
                    timeWindow === w
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {w === '1h' ? '1h' : w === '6h' ? '6h' : w === '24h' ? '24h' : '7天'}
                </button>
              ))}
            </div>

            {/* Auto-Refresh Dropdown */}
            <div className="relative" ref={dropdownRef}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowIntervalDropdown((v) => !v)}
                className="h-8 gap-1.5 text-xs"
                title={systemScale ? `当前系统规模: ${systemScale}` : undefined}
              >
                <Timer className="h-3.5 w-3.5 text-muted-foreground" />
                {refreshInterval > 0 ? (
                  <span className="font-mono tabular-nums text-foreground">
                    {formatCountdown(countdown)}
                  </span>
                ) : (
                  <span className="text-muted-foreground">自动刷新</span>
                )}
                <ChevronDown className="h-3 w-3 text-muted-foreground" />
              </Button>

              {showIntervalDropdown && (
                <div className="absolute right-0 mt-1.5 w-44 rounded-lg border border-border bg-popover shadow-lg z-40 py-1">
                  <div className="px-2.5 py-1 text-[11px] text-muted-foreground border-b border-border">
                    定时刷新频率
                  </div>
                  {[0, 30, 60, 120, 300, 600].map((interval) => (
                    <button
                      key={interval}
                      type="button"
                      onClick={() => {
                        handleRefreshIntervalChange(interval)
                        setShowIntervalDropdown(false)
                      }}
                      className={cn(
                        'w-full text-left px-2.5 py-1.5 text-xs hover:bg-accent transition-colors flex items-center justify-between',
                        refreshInterval === interval && 'font-semibold text-foreground bg-accent/60'
                      )}
                    >
                      <span>{getIntervalLabel(interval)}</span>
                      {refreshInterval === interval && (
                        <span className="h-1.5 w-1.5 rounded-full bg-foreground" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Manual Refresh */}
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing || loading}
              className="h-8 gap-1.5 text-xs"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
              刷新
            </Button>
          </div>
        }
      />

      {/* ── Anomaly Warning Strip ── */}
      {data && (data.overseas_percentage > 30 || data.by_country.length > 20) && (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs text-amber-800 dark:text-amber-300">
            <div className="font-medium">流量地域异常提醒</div>
            {data.overseas_percentage > 30 && (
              <p className="tabular-nums">
                海外访问占比较高（{data.overseas_percentage.toFixed(1)}%），建议结合风控排行核查跨境代理或共享密钥行为。
              </p>
            )}
            {data.by_country.length > 20 && (
              <p className="tabular-nums">
                当前窗口访问来源覆盖 {data.by_country.length} 个国家/地区，建议排查潜在分布式代理池调用。
              </p>
            )}
          </div>
        </div>
      )}

      {/* ── KPI Cards (6 Metrics) ── */}
      {loading && !data ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <StatCard
            title="独立 IP 数"
            value={formatNumber(data?.total_ips || 0)}
            rawValue={data?.total_ips || 0}
            subValue={`样本 ${formatNumber(data?.sampled_ips || 0)} IP`}
            icon={MapPin}
          />
          <StatCard
            title="窗口总流量"
            value={formatNumber(data?.total_requests || 0)}
            rawValue={data?.total_requests || 0}
            subValue={`过去 ${getTimeWindowLabel(timeWindow)}`}
            icon={Activity}
            color="emerald"
          />
          <StatCard
            title="国内占比 (样本)"
            value={`${(data?.domestic_percentage || 0).toFixed(1)}%`}
            subValue={`${data?.by_province?.length || 0} 个省级行政区`}
            icon={TrendingUp}
          />
          <StatCard
            title="海外占比 (样本)"
            value={`${(data?.overseas_percentage || 0).toFixed(1)}%`}
            subValue={`${data?.by_country?.length || 0} 个国家/地区`}
            icon={Globe}
            color={(data?.overseas_percentage || 0) > 30 ? 'amber' : 'gray'}
          />
          <StatCard
            title="样本流量覆盖"
            value={`${(data?.coverage_percentage || 0).toFixed(1)}%`}
            rawValue={data?.sampled_requests || 0}
            subValue={`Top ${formatNumber(data?.sampled_ip_limit || 3000)} IP`}
            icon={Database}
          />
          <StatCard
            title="GeoIP 引擎"
            value={data?.geo_available ? '已就绪' : '未就绪'}
            subValue={data?.geo_available ? '支持省市级归属解析' : '离线库未挂载'}
            icon={CheckCircle2}
            color={data?.geo_available ? 'emerald' : 'amber'}
          />
        </div>
      )}

      {/* ── Single IP Reverse Lookup ── */}
      <IPLookup />

      {/* ── Interactive Choropleth Map (Theme-Aware World / China) ── */}
      <Card className="overflow-hidden">
        <CardHeader className="pb-3 flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0 border-b border-border/60">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              {mapType === 'world' ? (
                <Globe className="w-4 h-4 text-muted-foreground" />
              ) : (
                <MapIcon className="w-4 h-4 text-muted-foreground" />
              )}
              地域流量热力图（按{mapType === 'world' ? '国家/地区' : '中国省份'}）
            </CardTitle>
            <CardDescription className="mt-1 tabular-nums">
              过去 {getTimeWindowLabel(timeWindow)} · Top {formatNumber(data?.sampled_ip_limit || 3000)} IP 地理样本
              {data ? ` · 覆盖 ${data.coverage_percentage.toFixed(1)}% 请求流量（支持滚轮缩放与拖拽）` : ''}
            </CardDescription>
          </div>

          {/* Segmented Map Switch */}
          <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setMapType('world')}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 h-7 text-xs font-medium rounded transition-colors',
                mapType === 'world'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Globe className="h-3.5 w-3.5" />
              世界地图
            </button>
            <button
              type="button"
              onClick={() => setMapType('china')}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 h-7 text-xs font-medium rounded transition-colors',
                mapType === 'china'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <MapIcon className="h-3.5 w-3.5" />
              中国地图
            </button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {isCurrentMapError ? (
            <EmptyState
              icon={AlertTriangle}
              title="地图底图加载失败"
              description="无法获取 GeoJSON 矢量地图资源，请检查网络或刷新重试"
              className="h-[440px] rounded-none border-none"
              action={
                <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
                  刷新页面
                </Button>
              }
            />
          ) : loading || !isCurrentMapLoaded ? (
            <div className="h-[440px] flex flex-col items-center justify-center gap-2 bg-muted/15 text-muted-foreground text-xs">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>正在渲染{mapType === 'world' ? '全球' : '中国省级'}地理矢量图层...</span>
            </div>
          ) : data && (mapType === 'world' ? data.by_country.length > 0 : data.by_province.length > 0) ? (
            <div className="relative overflow-hidden">
              <ReactECharts
                key={`${mapType}-${isDark ? 'dark' : 'light'}`}
                echarts={echarts}
                option={currentMapOption}
                notMerge
                lazyUpdate
                style={{ height: '440px', width: '100%' }}
                opts={{ renderer: 'canvas' }}
              />
            </div>
          ) : (
            <EmptyState
              icon={Globe}
              title="当前窗口暂无地域样本数据"
              description="所选时间范围内未采集到可解析的公网 IP 请求记录"
              className="h-[440px] rounded-none border-none"
            />
          )}
        </CardContent>
      </Card>

      {/* ── Country & China Province Breakdown Tables ── */}
      {loading && !data ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <TableSkeleton rows={6} columns={4} />
          <TableSkeleton rows={6} columns={4} />
        </div>
      ) : (
        <div
          className={cn(
            'grid grid-cols-1 gap-4',
            data && data.by_province.length > 0 ? 'lg:grid-cols-2' : ''
          )}
        >
          {/* Country Ranking */}
          <Card className="flex flex-col">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">国家 / 地区流量排行 (Top 10)</CardTitle>
              <CardDescription className="mt-1 tabular-nums">
                过去 {getTimeWindowLabel(timeWindow)}
                {data
                  ? ` · 采样 ${data.sampled_ips.toLocaleString('zh-CN')} IP / ${data.sampled_requests.toLocaleString('zh-CN')} 请求`
                  : ''}
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0 flex-1">
              {data && data.by_country.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>国家 / 地区</TableHead>
                      <TableHead className="text-right">独立 IP</TableHead>
                      <TableHead className="text-right">请求流量</TableHead>
                      <TableHead className="text-right w-24">占比</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.by_country.slice(0, 10).map((item, index) => {
                      const pct =
                        data.total_requests > 0
                          ? (item.request_count / data.total_requests) * 100
                          : item.percentage || 0
                      const barPct = (item.request_count / maxCountryRequests) * 100
                      return (
                        <TableRow key={`${item.country_code}-${index}`}>
                          <TableCell>
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-mono text-muted-foreground tabular-nums w-4">
                                {index + 1}
                              </span>
                              <span className="font-medium text-foreground truncate">
                                {item.country || '未知'}
                              </span>
                              {item.country_code && (
                                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-mono">
                                  {item.country_code}
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground text-xs">
                            {item.ip_count.toLocaleString('zh-CN')}
                          </TableCell>
                          <TableCell className="text-right tabular-nums font-medium">
                            <div className="space-y-1">
                              <div>{item.request_count.toLocaleString('zh-CN')}</div>
                              <div className="h-1 w-20 ml-auto rounded-full bg-muted overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-primary/80"
                                  style={{ width: `${Math.max(barPct, 3)}%` }}
                                />
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground text-xs">
                            {pct.toFixed(1)}%
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              ) : (
                <EmptyState
                  icon={Globe}
                  title="暂无国家/地区统计"
                  description="当前采样周期内没有地区聚合记录"
                  className="py-10"
                />
              )}
            </CardContent>
          </Card>

          {/* China Province Ranking */}
          {data && data.by_province.length > 0 && (
            <Card className="flex flex-col">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">中国省份流量排行 (Top 10)</CardTitle>
                <CardDescription className="mt-1 tabular-nums">
                  过去 {getTimeWindowLabel(timeWindow)} · 基于境内 Top IP 地理样本
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0 flex-1">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>省份 / 地区</TableHead>
                      <TableHead className="text-right">独立 IP</TableHead>
                      <TableHead className="text-right">请求流量</TableHead>
                      <TableHead className="text-right w-24">占比</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.by_province.slice(0, 10).map((item, index) => {
                      const barPct = (item.request_count / maxProvinceRequests) * 100
                      const displayRegion =
                        provinceNameMap[item.region || ''] || item.region || '未知'
                      return (
                        <TableRow key={`${item.region}-${index}`}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-mono text-muted-foreground tabular-nums w-4">
                                {index + 1}
                              </span>
                              <span className="font-medium text-foreground">{displayRegion}</span>
                            </div>
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground text-xs">
                            {item.ip_count.toLocaleString('zh-CN')}
                          </TableCell>
                          <TableCell className="text-right tabular-nums font-medium">
                            <div className="space-y-1">
                              <div>{item.request_count.toLocaleString('zh-CN')}</div>
                              <div className="h-1 w-20 ml-auto rounded-full bg-muted overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-500/80"
                                  style={{ width: `${Math.max(barPct, 3)}%` }}
                                />
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground text-xs">
                            {item.percentage.toFixed(1)}%
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}
