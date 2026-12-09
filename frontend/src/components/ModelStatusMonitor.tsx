import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from './Toast'
import { cn } from '../lib/utils'
import {
  RefreshCw,
  Timer,
  ChevronDown,
  Settings2,
  Check,
  Palette,
  Moon,
  Sun,
  Minimize2,
  Maximize2,
  Zap,
  Terminal,
  Leaf,
  Droplets,
  HelpCircle,
  Copy,
  X,
  Command,
  LayoutGrid,
  Bot,
  MessageSquareQuote,
  Triangle,
  Sparkles,
  CreditCard,
  GitBranch,
  Gamepad2,
  Rocket,
  Brain,
  ArrowUpDown,
  GripVertical,
  Search,
  Layers,
  Plus,
  Pencil,
  Trash2,
  FolderPlus,
  Tag,
  KeyRound,
  Box,
  ExternalLink,
} from 'lucide-react'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Card } from './ui/card'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Input } from './ui/input'
import { Skeleton } from './ui/skeleton'
import { PageHeader, EmptyState } from './ui/page-shell'
import { useClickOutside } from '../hooks/useClickOutside'
import {
  OpenAI,
  Gemini,
  DeepSeek,
  SiliconCloud,
  Groq,
  Ollama,
  Claude,
  Mistral,
  Minimax,
  Baichuan,
  Moonshot,
  Spark,
  Qwen,
  Yi,
  Hunyuan,
  Stepfun,
  ZeroOne,
  Zhipu,
  ChatGLM,
  Cohere,
  Perplexity,
  Together,
  OpenRouter,
  Fireworks,
  Ai360,
  Doubao,
  Wenxin,
  Meta,
  Coze,
  Cerebras,
  Kimi,
  NewAPI,
  ZAI,
  ModelScope,
} from '@lobehub/icons'

interface SlotStatus {
  slot: number
  start_time: number
  end_time: number
  total_requests: number
  success_count: number
  success_rate: number
  status: 'green' | 'yellow' | 'red'
}

interface ModelStatus {
  model_name: string
  display_name: string
  time_window: string
  total_requests: number
  success_count: number
  success_rate: number
  current_status: 'green' | 'yellow' | 'red'
  slot_data: SlotStatus[]
}

interface ModelStatusMonitorProps {
  isEmbed?: boolean
}

const STATUS_COLORS = {
  green: 'bg-emerald-500',
  yellow: 'bg-amber-500',
  red: 'bg-red-500',
  empty: 'bg-muted',
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type IconComponent = React.ComponentType<any>

const MODEL_LOGO_MAP: Record<string, IconComponent> = {
  gpt: OpenAI,
  openai: OpenAI,
  o1: OpenAI,
  o3: OpenAI,
  chatgpt: OpenAI,
  'dall-e': OpenAI,
  whisper: OpenAI,
  tts: OpenAI,

  gemini: Gemini,
  gemma: Gemini,
  palm: Gemini,
  bard: Gemini,

  claude: Claude,
  anthropic: Claude,

  deepseek: DeepSeek,

  llama: Meta,
  meta: Meta,

  mistral: Mistral,
  mixtral: Mistral,
  codestral: Mistral,
  pixtral: Mistral,

  qwen: Qwen,
  tongyi: Qwen,
  yi: Yi,
  '01-ai': Yi,
  baichuan: Baichuan,
  glm: ChatGLM,
  chatglm: ChatGLM,
  zhipu: Zhipu,
  moonshot: Moonshot,
  kimi: Kimi,
  spark: Spark,
  xunfei: Spark,
  hunyuan: Hunyuan,
  tencent: Hunyuan,
  doubao: Doubao,
  bytedance: Doubao,
  wenxin: Wenxin,
  ernie: Wenxin,
  baidu: Wenxin,
  minimax: Minimax,
  abab: Minimax,
  stepfun: Stepfun,
  step: Stepfun,
  zeroone: ZeroOne,
  '01': ZeroOne,
  '360': Ai360,
  modelscope: ModelScope,

  groq: Groq,
  ollama: Ollama,
  cohere: Cohere,
  command: Cohere,
  perplexity: Perplexity,
  pplx: Perplexity,
  together: Together,
  openrouter: OpenRouter,
  fireworks: Fireworks,
  siliconcloud: SiliconCloud,
  silicon: SiliconCloud,
  cerebras: Cerebras,
  coze: Coze,
  newapi: NewAPI,
  zai: ZAI,
}

interface TokenGroup {
  group_name: string
  model_count: number
  models: string[]
}

interface CustomModelGroup {
  id: string
  name: string
  icon?: string
  models: string[]
}

const VENDOR_KEYWORDS: Record<string, string[]> = {
  openai: ['gpt', 'openai', 'o1', 'o3', 'chatgpt', 'dall-e', 'whisper', 'tts'],
  claude: ['claude', 'anthropic'],
  gemini: ['gemini', 'gemma', 'bard'],
  deepseek: ['deepseek'],
  meta: ['llama', 'meta'],
  mistral: ['mistral', 'mixtral', 'codestral', 'pixtral'],
  qwen: ['qwen', 'tongyi'],
  zhipu: ['glm', 'chatglm', 'zhipu'],
  moonshot: ['moonshot', 'kimi'],
  kimi: ['kimi', 'moonshot'],
  doubao: ['doubao', 'bytedance'],
  minimax: ['minimax', 'abab'],
  baichuan: ['baichuan'],
  yi: ['yi-', '01-ai', 'zero-one'],
  spark: ['spark', 'xunfei'],
  hunyuan: ['hunyuan', 'tencent'],
  stepfun: ['stepfun', 'step-'],
  wenxin: ['wenxin', 'ernie', 'baidu'],
  cohere: ['cohere', 'command'],
  perplexity: ['perplexity', 'pplx', 'sonar'],
  groq: ['groq'],
  ollama: ['ollama'],
  together: ['together'],
  openrouter: ['openrouter'],
  siliconcloud: ['siliconcloud', 'silicon'],
  coze: ['coze'],
  cerebras: ['cerebras'],
}

function modelMatchesGroup(modelName: string, group: CustomModelGroup): boolean {
  if (group.models.includes(modelName)) return true
  if (!group.icon) return false
  const keywords = VENDOR_KEYWORDS[group.icon]
  if (!keywords) return false
  const lower = modelName.toLowerCase()
  return keywords.some((k) => lower.includes(k))
}

const GROUP_ICON_OPTIONS: { key: string; label: string; component: IconComponent }[] = [
  { key: 'openai', label: 'OpenAI', component: OpenAI },
  { key: 'claude', label: 'Claude', component: Claude },
  { key: 'gemini', label: 'Gemini', component: Gemini },
  { key: 'deepseek', label: 'DeepSeek', component: DeepSeek },
  { key: 'meta', label: 'Meta', component: Meta },
  { key: 'mistral', label: 'Mistral', component: Mistral },
  { key: 'qwen', label: 'Qwen', component: Qwen },
  { key: 'zhipu', label: 'Zhipu', component: Zhipu },
  { key: 'moonshot', label: 'Moonshot', component: Moonshot },
  { key: 'kimi', label: 'Kimi', component: Kimi },
  { key: 'doubao', label: 'Doubao', component: Doubao },
  { key: 'minimax', label: 'Minimax', component: Minimax },
  { key: 'baichuan', label: 'Baichuan', component: Baichuan },
  { key: 'yi', label: 'Yi', component: Yi },
  { key: 'spark', label: 'Spark', component: Spark },
  { key: 'hunyuan', label: 'Hunyuan', component: Hunyuan },
  { key: 'stepfun', label: 'Stepfun', component: Stepfun },
  { key: 'wenxin', label: 'Wenxin', component: Wenxin },
  { key: 'cohere', label: 'Cohere', component: Cohere },
  { key: 'perplexity', label: 'Perplexity', component: Perplexity },
  { key: 'groq', label: 'Groq', component: Groq },
  { key: 'ollama', label: 'Ollama', component: Ollama },
  { key: 'together', label: 'Together', component: Together },
  { key: 'openrouter', label: 'OpenRouter', component: OpenRouter },
  { key: 'siliconcloud', label: 'SiliconCloud', component: SiliconCloud },
  { key: 'coze', label: 'Coze', component: Coze },
  { key: 'cerebras', label: 'Cerebras', component: Cerebras },
]

const GROUP_PRESETS: { name: string; icon: string; keywords: string[] }[] = [
  {
    name: 'OpenAI',
    icon: 'openai',
    keywords: ['gpt', 'o1', 'o3', 'o4', 'chatgpt', 'openai', 'codex', 'dall-e', 'whisper', 'tts'],
  },
  { name: 'Claude', icon: 'claude', keywords: ['claude', 'anthropic'] },
  { name: 'Gemini', icon: 'gemini', keywords: ['gemini', 'gemma'] },
  { name: 'DeepSeek', icon: 'deepseek', keywords: ['deepseek'] },
  { name: 'Meta/Llama', icon: 'meta', keywords: ['llama', 'meta'] },
  { name: 'Mistral', icon: 'mistral', keywords: ['mistral', 'mixtral', 'codestral', 'pixtral'] },
  {
    name: '国产模型',
    icon: 'qwen',
    keywords: [
      'qwen',
      'tongyi',
      'yi',
      'baichuan',
      'glm',
      'chatglm',
      'zhipu',
      'moonshot',
      'kimi',
      'spark',
      'xunfei',
      'hunyuan',
      'tencent',
      'doubao',
      'bytedance',
      'wenxin',
      'ernie',
      'baidu',
      'minimax',
      'abab',
      'stepfun',
      'step',
      'zeroone',
      '360',
      'modelscope',
    ],
  },
]

const MODEL_GROUP_KEY = 'model_status_group_filter'

function getModelLogo(modelName: string): IconComponent | null {
  const lowerName = modelName.toLowerCase()
  for (const [pattern, Logo] of Object.entries(MODEL_LOGO_MAP)) {
    if (lowerName.includes(pattern)) {
      return Logo
    }
  }
  return null
}

interface ModelLogoProps {
  modelName: string
  size?: number
  className?: string
}

function ModelLogo({ modelName, size = 18, className }: ModelLogoProps) {
  const Logo = useMemo(() => getModelLogo(modelName), [modelName])
  if (Logo) {
    return <Logo size={size} className={className} />
  }
  return <Brain size={size} className={cn('text-muted-foreground', className)} />
}

const STATUS_LABELS = {
  green: '正常',
  yellow: '警告',
  red: '异常',
}

const TIME_WINDOWS = [
  { value: '1h', label: '1小时', shortLabel: '1h', slots: 60 },
  { value: '6h', label: '6小时', shortLabel: '6h', slots: 24 },
  { value: '12h', label: '12小时', shortLabel: '12h', slots: 24 },
  { value: '24h', label: '24小时', shortLabel: '24h', slots: 24 },
]

// 17 public embed themes (preserved 100% for backend sync with ModelStatusEmbed)
const THEMES = [
  { id: 'daylight', name: '日光', nameEn: 'Daylight', icon: Sun, description: '明亮清新的浅色', preview: 'bg-slate-100' },
  { id: 'obsidian', name: '黑曜石', nameEn: 'Obsidian', icon: Moon, description: '经典深色，专业稳重', preview: 'bg-[#0d1117]' },
  { id: 'minimal', name: '极简', nameEn: 'Minimal', icon: Minimize2, description: '极度精简，适合嵌入', preview: 'bg-white' },
  { id: 'neon', name: '霓虹', nameEn: 'Neon', icon: Zap, description: '赛博朋克，科技感', preview: 'bg-black' },
  { id: 'forest', name: '森林', nameEn: 'Forest', icon: Leaf, description: '深邃自然的森林色调', preview: 'bg-[#022c22]' },
  { id: 'ocean', name: '海洋', nameEn: 'Ocean', icon: Droplets, description: '宁静深邃的海洋蓝', preview: 'bg-[#0b1121]' },
  { id: 'terminal', name: '终端', nameEn: 'Terminal', icon: Terminal, description: '复古极客风格', preview: 'bg-black border border-emerald-500' },
  { id: 'cupertino', name: 'Apple', nameEn: 'Apple', icon: Command, description: '致敬 Apple 设计风格', preview: 'bg-[#f5f5f7]' },
  { id: 'material', name: 'Google', nameEn: 'Google', icon: LayoutGrid, description: '致敬 Google Material', preview: 'bg-[#f0f4f8]' },
  { id: 'openai', name: 'OpenAI', nameEn: 'OpenAI', icon: Bot, description: '致敬 OpenAI 设计风格', preview: 'bg-[#343541]' },
  { id: 'anthropic', name: 'Claude', nameEn: 'Claude', icon: MessageSquareQuote, description: '致敬 Claude 设计风格', preview: 'bg-[#f4f1ea]' },
  { id: 'vercel', name: 'Vercel', nameEn: 'Vercel', icon: Triangle, description: 'Geist 风格，极致黑白', preview: 'bg-black' },
  { id: 'linear', name: 'Linear', nameEn: 'Linear', icon: Sparkles, description: '流光风格，深色质感', preview: 'bg-[#0f1015]' },
  { id: 'stripe', name: 'Stripe', nameEn: 'Stripe', icon: CreditCard, description: '现代支付美学', preview: 'bg-white' },
  { id: 'github', name: 'GitHub', nameEn: 'GitHub', icon: GitBranch, description: '开发者之魂', preview: 'bg-[#0d1117]' },
  { id: 'discord', name: 'Discord', nameEn: 'Discord', icon: Gamepad2, description: '游戏社区风格', preview: 'bg-[#313338]' },
  { id: 'tesla', name: 'Tesla', nameEn: 'Tesla', icon: Rocket, description: '工业未来风', preview: 'bg-black' },
]

function formatTime(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDateTime(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}:${secs.toString().padStart(2, '0')}` : `${secs}s`
}

const REFRESH_INTERVALS = [
  { value: 0, label: '关闭' },
  { value: 30, label: '30 秒' },
  { value: 60, label: '1 分钟' },
  { value: 120, label: '2 分钟' },
  { value: 300, label: '5 分钟' },
]

interface ModelWithStats {
  model_name: string
  request_count_24h: number
}

const SELECTED_MODELS_KEY = 'model_status_selected_models'
const REFRESH_INTERVAL_KEY = 'model_status_refresh_interval'
const TIME_WINDOW_KEY = 'model_status_time_window'
const THEME_KEY = 'model_status_theme'
const SORT_MODE_KEY = 'model_status_sort_mode'
const CUSTOM_ORDER_KEY = 'model_status_custom_order'

type SortMode = 'default' | 'availability' | 'custom'
type StatusFilter = 'all' | 'green' | 'yellow' | 'red'

export function ModelStatusMonitor({ isEmbed = false }: ModelStatusMonitorProps) {
  const { token } = useAuth()
  const { showToast } = useToast()

  const [availableModels, setAvailableModels] = useState<ModelWithStats[]>([])
  const [selectedModels, setSelectedModels] = useState<string[]>([])
  const [modelStatuses, setModelStatuses] = useState<ModelStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [initialLoading, setInitialLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const [timeWindow, setTimeWindow] = useState(() => {
    const saved = localStorage.getItem(TIME_WINDOW_KEY)
    return saved || '24h'
  })

  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved && THEMES.find((t) => t.id === saved)) return saved
    return 'daylight'
  })

  const [refreshInterval, setRefreshInterval] = useState(() => {
    const saved = localStorage.getItem(REFRESH_INTERVAL_KEY)
    return saved ? parseInt(saved, 10) : 60
  })
  const [countdown, setCountdown] = useState(refreshInterval)
  const refreshIntervalRef = useRef(refreshInterval)

  const [sortMode, setSortMode] = useState<SortMode>(() => {
    const saved = localStorage.getItem(SORT_MODE_KEY)
    return (saved as SortMode) || 'default'
  })
  const [customOrder, setCustomOrder] = useState<string[]>(() => {
    const saved = localStorage.getItem(CUSTOM_ORDER_KEY)
    return saved ? JSON.parse(saved) : []
  })

  const [showModelSelector, setShowModelSelector] = useState(false)
  const [showIntervalDropdown, setShowIntervalDropdown] = useState(false)
  const [showThemeDropdown, setShowThemeDropdown] = useState(false)
  const [showEmbedHelp, setShowEmbedHelp] = useState(false)
  const [modelSearchQuery, setModelSearchQuery] = useState('')
  const [cardSearchQuery, setCardSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [groupFilter, setGroupFilter] = useState(() => {
    const saved = localStorage.getItem(MODEL_GROUP_KEY)
    return saved || 'all'
  })
  const [customGroups, setCustomGroups] = useState<CustomModelGroup[]>([])
  const [tokenGroups, setTokenGroups] = useState<TokenGroup[]>([])
  const [showGroupManager, setShowGroupManager] = useState(false)
  const [siteTitle, setSiteTitle] = useState('')
  const [showSiteTitleInput, setShowSiteTitleInput] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [lastUpdatedTime, setLastUpdatedTime] = useState<Date>(new Date())

  const modelSelectorRef = useRef<HTMLDivElement>(null)
  const intervalDropdownRef = useRef<HTMLDivElement>(null)
  const themeDropdownRef = useRef<HTMLDivElement>(null)
  const siteTitleRef = useRef<HTMLDivElement>(null)

  const apiUrl = import.meta.env.VITE_API_URL || ''

  const getAuthHeaders = useCallback((): Record<string, string> => {
    if (isEmbed) {
      return { 'Content-Type': 'application/json' }
    }
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }
  }, [token, isEmbed])

  const getApiPrefix = useCallback(() => {
    return isEmbed ? '/api/model-status/embed' : '/api/model-status'
  }, [isEmbed])

  useClickOutside(modelSelectorRef, () => setShowModelSelector(false), showModelSelector)
  useClickOutside(intervalDropdownRef, () => setShowIntervalDropdown(false), showIntervalDropdown)
  useClickOutside(themeDropdownRef, () => setShowThemeDropdown(false), showThemeDropdown)
  useClickOutside(siteTitleRef, () => setShowSiteTitleInput(false), showSiteTitleInput)

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(console.error)
    } else {
      document.exitFullscreen().catch(console.error)
    }
  }, [])

  const saveTimeWindowToBackend = useCallback(
    async (window: string) => {
      try {
        await fetch(`${apiUrl}/api/model-status/config/window`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({ time_window: window }),
        })
        localStorage.setItem(TIME_WINDOW_KEY, window)
      } catch (error) {
        console.error('Failed to save time window:', error)
      }
    },
    [apiUrl, getAuthHeaders]
  )

  const saveThemeToBackend = useCallback(
    async (newTheme: string) => {
      try {
        await fetch(`${apiUrl}/api/model-status/config/theme`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({ theme: newTheme }),
        })
        localStorage.setItem(THEME_KEY, newTheme)
        showToast(
          'success',
          `嵌入页主题已切换为 ${THEMES.find((t) => t.id === newTheme)?.name || newTheme}`
        )
      } catch (error) {
        console.error('Failed to save theme:', error)
      }
    },
    [apiUrl, getAuthHeaders, showToast]
  )

  const saveRefreshIntervalToBackend = useCallback(
    async (interval: number) => {
      try {
        await fetch(`${apiUrl}/api/model-status/config/refresh`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({ refresh_interval: interval }),
        })
        localStorage.setItem(REFRESH_INTERVAL_KEY, interval.toString())
      } catch (error) {
        console.error('Failed to save refresh interval:', error)
      }
    },
    [apiUrl, getAuthHeaders]
  )

  const saveSelectedModelsToBackend = useCallback(
    async (models: string[]) => {
      try {
        await fetch(`${apiUrl}/api/model-status/config/selected`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({ models }),
        })
        localStorage.setItem(SELECTED_MODELS_KEY, JSON.stringify(models))
      } catch (error) {
        console.error('Failed to save selected models:', error)
      }
    },
    [apiUrl, getAuthHeaders]
  )

  const saveSortConfigToBackend = useCallback(
    async (mode: SortMode, order?: string[]) => {
      try {
        await fetch(`${apiUrl}/api/model-status/config/sort`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({ sort_mode: mode, custom_order: order }),
        })
        localStorage.setItem(SORT_MODE_KEY, mode)
        if (order) {
          localStorage.setItem(CUSTOM_ORDER_KEY, JSON.stringify(order))
        }
      } catch (error) {
        console.error('Failed to save sort config:', error)
      }
    },
    [apiUrl, getAuthHeaders]
  )

  const loadConfigFromBackend = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/model-status/config/selected`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        if (Array.isArray(data.data) && data.data.length > 0) {
          setSelectedModels(data.data)
          localStorage.setItem(SELECTED_MODELS_KEY, JSON.stringify(data.data))
        }
        if (data.time_window) {
          setTimeWindow(data.time_window)
          localStorage.setItem(TIME_WINDOW_KEY, data.time_window)
        }
        if (data.theme) {
          const validTheme = THEMES.find((t) => t.id === data.theme) ? data.theme : 'daylight'
          setTheme(validTheme)
          localStorage.setItem(THEME_KEY, validTheme)
        }
        if (data.refresh_interval !== undefined && data.refresh_interval !== null) {
          setRefreshInterval(data.refresh_interval)
          setCountdown(data.refresh_interval)
          localStorage.setItem(REFRESH_INTERVAL_KEY, data.refresh_interval.toString())
        }
        if (data.sort_mode) {
          setSortMode(data.sort_mode as SortMode)
          localStorage.setItem(SORT_MODE_KEY, data.sort_mode)
        }
        if (data.custom_order && data.custom_order.length > 0) {
          setCustomOrder(data.custom_order)
          localStorage.setItem(CUSTOM_ORDER_KEY, JSON.stringify(data.custom_order))
        }
        if (data.custom_groups && Array.isArray(data.custom_groups)) {
          setCustomGroups(data.custom_groups as CustomModelGroup[])
        }
        if (data.site_title !== undefined) {
          setSiteTitle(data.site_title || '')
        }
        return data.data || []
      }
    } catch (error) {
      console.error('Failed to load config from backend:', error)
    }
    const saved = localStorage.getItem(SELECTED_MODELS_KEY)
    if (saved) {
      const models = JSON.parse(saved)
      setSelectedModels(models)
      return models
    }
    return []
  }, [apiUrl, getAuthHeaders])

  const fetchTokenGroups = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}${getApiPrefix()}/token-groups`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success && Array.isArray(data.data)) {
        setTokenGroups(data.data)
      }
    } catch (error) {
      console.error('Failed to fetch token groups:', error)
    }
  }, [apiUrl, getApiPrefix, getAuthHeaders])

  useEffect(() => {
    refreshIntervalRef.current = refreshInterval
    localStorage.setItem(REFRESH_INTERVAL_KEY, refreshInterval.toString())
  }, [refreshInterval])

  const fetchAvailableModels = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}${getApiPrefix()}/models`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        const models: ModelWithStats[] = Array.isArray(data.data) ? data.data : []
        setAvailableModels(models)
        const savedModels = await loadConfigFromBackend()
        if (savedModels.length === 0 && models.length > 0) {
          const activeModels = models
            .filter((m: ModelWithStats) => m.request_count_24h > 0)
            .map((m: ModelWithStats) => m.model_name)
          const defaultModels =
            activeModels.length > 0
              ? activeModels
              : models.slice(0, 5).map((m: ModelWithStats) => m.model_name)
          setSelectedModels(defaultModels)
          saveSelectedModelsToBackend(defaultModels)
        }
        if (models.length === 0) {
          setLoading(false)
          setInitialLoading(false)
        }
      }
      fetchTokenGroups()
    } catch (error) {
      console.error('Failed to fetch available models:', error)
      setLoading(false)
      setInitialLoading(false)
    }
  }, [
    apiUrl,
    getApiPrefix,
    getAuthHeaders,
    loadConfigFromBackend,
    saveSelectedModelsToBackend,
    fetchTokenGroups,
  ])

  const fetchModelStatuses = useCallback(
    async (forceRefresh = false) => {
      const tokenGroupModels = (() => {
        if (!groupFilter.startsWith('token:')) return [] as string[]
        const name = groupFilter.slice(6)
        const tg = tokenGroups.find((g) => g.group_name === name)
        return tg ? tg.models : []
      })()
      const fetchSet = Array.from(new Set([...selectedModels, ...tokenGroupModels]))

      if (fetchSet.length === 0) {
        setModelStatuses([])
        setLoading(false)
        if (availableModels.length > 0) {
          setInitialLoading(false)
        }
        return
      }

      if (forceRefresh) {
        setRefreshing(true)
      }

      try {
        const cacheParam = forceRefresh ? '&no_cache=true' : ''
        const response = await fetch(
          `${apiUrl}${getApiPrefix()}/status/batch?window=${timeWindow}${cacheParam}`,
          {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(fetchSet),
          }
        )
        const data = await response.json()
        if (data.success) {
          setModelStatuses(data.data ?? [])
          setLastUpdatedTime(new Date())
          setInitialLoading(false)
        }
      } catch (error) {
        console.error('Failed to fetch model statuses:', error)
        if (!isEmbed) {
          showToast('error', '获取模型状态失败')
        }
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [
      apiUrl,
      getApiPrefix,
      getAuthHeaders,
      selectedModels,
      timeWindow,
      isEmbed,
      showToast,
      groupFilter,
      tokenGroups,
      availableModels.length,
    ]
  )

  useEffect(() => {
    fetchAvailableModels()
  }, [fetchAvailableModels])

  const isInitialMount = useRef(true)
  const prevSelectedModels = useRef<string[]>([])
  const prevTimeWindow = useRef<string>(timeWindow)
  const prevGroupFilter = useRef<string>(groupFilter)

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false
      prevSelectedModels.current = selectedModels
      prevTimeWindow.current = timeWindow
      prevGroupFilter.current = groupFilter
      fetchModelStatuses(false)
      return
    }

    const modelsChanged =
      selectedModels.length !== prevSelectedModels.current.length ||
      selectedModels.some((m) => !prevSelectedModels.current.includes(m))
    const windowChanged = timeWindow !== prevTimeWindow.current
    const groupFilterChanged = groupFilter !== prevGroupFilter.current
    const tokenGroupSwitched =
      groupFilterChanged &&
      (groupFilter.startsWith('token:') || prevGroupFilter.current.startsWith('token:'))

    prevSelectedModels.current = selectedModels
    prevTimeWindow.current = timeWindow
    prevGroupFilter.current = groupFilter

    if (modelsChanged || tokenGroupSwitched) {
      fetchModelStatuses(true)
    } else if (windowChanged) {
      fetchModelStatuses(false)
    }
  }, [selectedModels, timeWindow, groupFilter, fetchModelStatuses])

  useEffect(() => {
    if (refreshInterval === 0) return

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          fetchModelStatuses(true)
          return refreshIntervalRef.current
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [refreshInterval, fetchModelStatuses])

  useEffect(() => {
    setCountdown(refreshInterval)
  }, [refreshInterval])

  const handleRefresh = () => {
    setCountdown(refreshIntervalRef.current)
    fetchModelStatuses(true)
  }

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const activeModelsWithRequests = useMemo(
    () => modelStatuses.filter((m) => m.total_requests > 0),
    [modelStatuses]
  )

  const statusCounts = useMemo(() => {
    const counts = { green: 0, yellow: 0, red: 0 }
    activeModelsWithRequests.forEach((m) => {
      counts[m.current_status]++
    })
    return counts
  }, [activeModelsWithRequests])

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 }
    customGroups.forEach((g) => {
      counts[g.id] = 0
    })
    tokenGroups.forEach((g) => {
      counts[`token:${g.group_name}`] = 0
    })
    counts.all = activeModelsWithRequests.length
    activeModelsWithRequests.forEach((m) => {
      customGroups.forEach((g) => {
        if (modelMatchesGroup(m.model_name, g)) {
          counts[g.id] = (counts[g.id] || 0) + 1
        }
      })
      tokenGroups.forEach((g) => {
        if (g.models.includes(m.model_name)) {
          counts[`token:${g.group_name}`] = (counts[`token:${g.group_name}`] || 0) + 1
        }
      })
    })
    return counts
  }, [activeModelsWithRequests, customGroups, tokenGroups])

  const avgSuccessRate = useMemo(() => {
    if (activeModelsWithRequests.length === 0) return 0
    return +(
      activeModelsWithRequests.reduce((sum, m) => sum + m.success_rate, 0) /
      activeModelsWithRequests.length
    ).toFixed(1)
  }, [activeModelsWithRequests])

  const totalWindowRequests = useMemo(
    () => modelStatuses.reduce((sum, m) => sum + m.total_requests, 0),
    [modelStatuses]
  )

  const handleGroupFilterChange = useCallback((gid: string) => {
    setGroupFilter(gid)
    localStorage.setItem(MODEL_GROUP_KEY, gid)
  }, [])

  const saveCustomGroups = useCallback(
    async (groups: CustomModelGroup[]) => {
      setCustomGroups(groups)
      try {
        await fetch(`${apiUrl}/api/model-status/config/groups`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({ groups }),
        })
      } catch (error) {
        console.error('Failed to save custom groups:', error)
      }
    },
    [apiUrl, getAuthHeaders]
  )

  const saveSiteTitleToBackend = useCallback(
    async (title: string) => {
      setSiteTitle(title)
      try {
        await fetch(`${apiUrl}/api/model-status/config/site-title`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({ site_title: title }),
        })
      } catch (error) {
        console.error('Failed to save site title:', error)
      }
    },
    [apiUrl, getAuthHeaders]
  )

  const selectGroupModels = useCallback(
    (group: CustomModelGroup) => {
      const newModels = [
        ...new Set([
          ...selectedModels,
          ...group.models.filter((m) => availableModels.some((a) => a.model_name === m)),
        ]),
      ]
      setSelectedModels(newModels)
      saveSelectedModelsToBackend(newModels)
    },
    [selectedModels, availableModels, saveSelectedModelsToBackend]
  )

  const sortedModelStatuses = useMemo(() => {
    if (modelStatuses.length === 0) return []

    let result: ModelStatus[]
    switch (sortMode) {
      case 'availability':
        result = [...modelStatuses].sort((a, b) => b.success_rate - a.success_rate)
        break
      case 'custom':
        if (customOrder.length === 0) {
          result = modelStatuses
        } else {
          result = [...modelStatuses].sort((a, b) => {
            const indexA = customOrder.indexOf(a.model_name)
            const indexB = customOrder.indexOf(b.model_name)
            if (indexA === -1 && indexB === -1) return 0
            if (indexA === -1) return 1
            if (indexB === -1) return -1
            return indexA - indexB
          })
        }
        break
      default:
        result = modelStatuses
    }

    // Hide models with 0 requests
    result = result.filter((m) => m.total_requests > 0)

    // Group filter
    if (groupFilter !== 'all') {
      if (groupFilter.startsWith('token:')) {
        const tokenGroupName = groupFilter.slice(6)
        const tg = tokenGroups.find((g) => g.group_name === tokenGroupName)
        if (tg) {
          result = result.filter((m) => tg.models.includes(m.model_name))
        }
      } else {
        const group = customGroups.find((g) => g.id === groupFilter)
        if (group) {
          result = result.filter((m) => modelMatchesGroup(m.model_name, group))
        }
      }
    }

    // Status filter
    if (statusFilter !== 'all') {
      result = result.filter((m) => m.current_status === statusFilter)
    }

    // Quick card name search
    if (cardSearchQuery.trim()) {
      const q = cardSearchQuery.trim().toLowerCase()
      result = result.filter((m) => m.model_name.toLowerCase().includes(q))
    }

    return result
  }, [
    modelStatuses,
    sortMode,
    customOrder,
    statusFilter,
    groupFilter,
    customGroups,
    tokenGroups,
    cardSearchQuery,
  ])

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event

    if (over && active.id !== over.id) {
      const oldIndex = sortedModelStatuses.findIndex((m) => m.model_name === active.id)
      const newIndex = sortedModelStatuses.findIndex((m) => m.model_name === over.id)

      if (oldIndex !== -1 && newIndex !== -1) {
        const newOrder = sortedModelStatuses.map((m) => m.model_name)
        const [movedItem] = newOrder.splice(oldIndex, 1)
        newOrder.splice(newIndex, 0, movedItem)

        setCustomOrder(newOrder)
        setSortMode('custom')
        saveSortConfigToBackend('custom', newOrder)
        showToast('success', '已保存自定义拖拽顺序')
      }
    }
  }

  const handleAvailabilitySort = () => {
    const nextMode: SortMode = sortMode === 'availability' ? 'default' : 'availability'
    setSortMode(nextMode)
    saveSortConfigToBackend(nextMode)
    showToast('success', nextMode === 'availability' ? '已按成功率高可用排序' : '已恢复默认排序')
  }

  const toggleModelSelection = (model: string) => {
    const newModels = selectedModels.includes(model)
      ? selectedModels.filter((m) => m !== model)
      : [...selectedModels, model]
    setSelectedModels(newModels)
    saveSelectedModelsToBackend(newModels)
  }

  const selectAllModels = () => {
    const allModelNames = availableModels.map((m) => m.model_name)
    setSelectedModels(allModelNames)
    saveSelectedModelsToBackend(allModelNames)
  }

  const clearAllModels = () => {
    setSelectedModels([])
    saveSelectedModelsToBackend([])
  }

  if (loading && modelStatuses.length === 0) {
    return (
      <div className={cn('space-y-6', isEmbed && 'p-4')}>
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-36" />
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-8 w-20" />
          </div>
        </div>
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-12 w-full" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      </div>
    )
  }

  const currentWindowLabel =
    TIME_WINDOWS.find((w) => w.value === timeWindow)?.label || '24小时'

  return (
    <div className={cn('space-y-5', isEmbed && 'p-4')}>
      {/* ── Page Header ── */}
      <PageHeader
        title="模型状态监控"
        description="实时追踪模型时间槽可用率、拖拽编排展示顺序，并同步配置公开嵌入状态页"
        badge={
          <Badge variant="outline" className="text-[11px] font-normal tabular-nums">
            {currentWindowLabel} 滑动窗口
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {/* Time Window Segmented Switch */}
            <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
              {TIME_WINDOWS.map(({ value, shortLabel }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setTimeWindow(value)
                    saveTimeWindowToBackend(value)
                  }}
                  className={cn(
                    'px-2.5 h-7 text-xs font-medium rounded transition-colors',
                    timeWindow === value
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {shortLabel}
                </button>
              ))}
            </div>

            {/* Refresh Interval */}
            <div className="relative" ref={intervalDropdownRef}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowIntervalDropdown((v) => !v)}
                className="h-8 gap-1.5 text-xs"
              >
                <Timer className="h-3.5 w-3.5 text-muted-foreground" />
                {refreshInterval > 0 && countdown > 0 ? (
                  <span className="font-mono tabular-nums text-foreground">
                    {formatCountdown(countdown)}
                  </span>
                ) : (
                  <span className="text-muted-foreground">自动刷新</span>
                )}
                <ChevronDown className="h-3 w-3 text-muted-foreground" />
              </Button>

              {showIntervalDropdown && (
                <div className="absolute right-0 mt-1.5 w-40 rounded-lg border border-border bg-popover shadow-lg z-40 py-1">
                  <div className="px-2.5 py-1 text-[11px] text-muted-foreground border-b border-border">
                    定时刷新频率
                  </div>
                  {REFRESH_INTERVALS.map(({ value, label }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        setRefreshInterval(value)
                        saveRefreshIntervalToBackend(value)
                        setShowIntervalDropdown(false)
                      }}
                      className={cn(
                        'w-full text-left px-2.5 py-1.5 text-xs hover:bg-accent transition-colors flex items-center justify-between',
                        refreshInterval === value && 'font-semibold text-foreground bg-accent/60'
                      )}
                    >
                      <span>{label}</span>
                      {refreshInterval === value && (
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
              disabled={refreshing}
              className="h-8 gap-1.5 text-xs"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
              刷新
            </Button>

            {/* Fullscreen */}
            <Button
              variant="outline"
              size="sm"
              onClick={toggleFullscreen}
              title={isFullscreen ? '退出全屏' : '全屏模式'}
              className="h-8 w-8 p-0"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </Button>

            {/* Embed Help */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowEmbedHelp(true)}
              className="h-8 gap-1.5 text-xs"
            >
              <HelpCircle className="h-3.5 w-3.5 text-muted-foreground" />
              嵌入代码
            </Button>
          </div>
        }
      />

      {/* ── Telemetry Summary Strip ── */}
      <Card className="overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border">
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-muted-foreground">
              已选模型 / 活跃有请求
            </div>
            <div className="mt-1 text-lg sm:text-xl font-semibold tracking-tight tabular-nums text-foreground">
              {selectedModels.length}
              <span className="text-xs font-normal text-muted-foreground ml-1.5">
                ({activeModelsWithRequests.length} 活跃)
              </span>
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-muted-foreground">
              窗口请求总量 ({currentWindowLabel})
            </div>
            <div className="mt-1 text-lg sm:text-xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalWindowRequests.toLocaleString('zh-CN')}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-muted-foreground">平均可用率</div>
            <div
              className={cn(
                'mt-1 text-lg sm:text-xl font-semibold tracking-tight tabular-nums',
                activeModelsWithRequests.length === 0
                  ? 'text-muted-foreground'
                  : avgSuccessRate >= 95
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : avgSuccessRate >= 80
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400'
              )}
            >
              {activeModelsWithRequests.length === 0 ? '-' : `${avgSuccessRate}%`}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-muted-foreground">状态健康分布</div>
            <div className="mt-1.5 flex items-center gap-3 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="font-semibold text-foreground">{statusCounts.green}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                <span className="font-semibold text-foreground">{statusCounts.yellow}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                <span className="font-semibold text-foreground">{statusCounts.red}</span>
              </span>
            </div>
          </div>
        </div>
      </Card>

      {/* ── Control & Filter Console Bar ── */}
      <div className="rounded-lg border border-border bg-card divide-y divide-border">
        {/* Row 1: Status Filter + Search + Embed/Model Configuration Actions */}
        <div className="px-3 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Status Segmented Tabs */}
            <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
              {[
                { value: 'all' as StatusFilter, label: '全部', count: activeModelsWithRequests.length },
                {
                  value: 'green' as StatusFilter,
                  label: '正常',
                  count: statusCounts.green,
                  dot: 'bg-emerald-500',
                },
                {
                  value: 'yellow' as StatusFilter,
                  label: '警告',
                  count: statusCounts.yellow,
                  dot: 'bg-amber-500',
                },
                {
                  value: 'red' as StatusFilter,
                  label: '异常',
                  count: statusCounts.red,
                  dot: 'bg-red-500',
                },
              ].map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setStatusFilter(tab.value)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 h-7 text-xs font-medium rounded transition-colors tabular-nums',
                    statusFilter === tab.value
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab.dot && <span className={cn('h-1.5 w-1.5 rounded-full', tab.dot)} />}
                  <span>{tab.label}</span>
                  <span className="text-[11px] opacity-75">{tab.count}</span>
                </button>
              ))}
            </div>

            {/* Quick Card Filter Input */}
            <div className="relative w-full sm:w-48">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                type="text"
                placeholder="筛选监控卡片..."
                value={cardSearchQuery}
                onChange={(e) => setCardSearchQuery(e.target.value)}
                className="h-8 pl-8 pr-7 text-xs font-mono"
              />
              {cardSearchQuery && (
                <button
                  type="button"
                  onClick={() => setCardSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right Configuration Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Model Selector Popover */}
            <div className="relative" ref={modelSelectorRef}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowModelSelector((v) => !v)}
                className="h-8 gap-1.5 text-xs"
              >
                <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
                选择模型
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  ({selectedModels.length})
                </span>
                <ChevronDown className="h-3 w-3 text-muted-foreground" />
              </Button>

              {showModelSelector && (
                <div className="absolute right-0 mt-1.5 w-80 bg-popover border border-border rounded-lg shadow-xl z-40 max-h-[500px] flex flex-col overflow-hidden">
                  <div className="px-3 py-2 border-b border-border flex justify-between items-center">
                    <span className="text-xs font-medium text-foreground">配置监控模型</span>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs"
                        onClick={selectAllModels}
                      >
                        全选
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs"
                        onClick={() => {
                          const activeModels = availableModels
                            .filter((m) => m.request_count_24h > 0)
                            .map((m) => m.model_name)
                          setSelectedModels(activeModels)
                          saveSelectedModelsToBackend(activeModels)
                        }}
                      >
                        有记录
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs text-muted-foreground"
                        onClick={clearAllModels}
                      >
                        清空
                      </Button>
                    </div>
                  </div>

                  {customGroups.length > 0 && (
                    <div className="px-3 py-2 border-b border-border bg-muted/20">
                      <p className="text-[11px] text-muted-foreground mb-1.5">按自定义分组勾选</p>
                      <div className="flex flex-wrap gap-1">
                        {customGroups.map((group) => {
                          const groupModelCount = group.models.filter((m) =>
                            availableModels.some((a) => a.model_name === m)
                          ).length
                          const selectedInGroup = group.models.filter((m) =>
                            selectedModels.includes(m)
                          ).length
                          const allSelected =
                            selectedInGroup === groupModelCount && groupModelCount > 0
                          return (
                            <button
                              key={group.id}
                              type="button"
                              onClick={() => {
                                if (allSelected) {
                                  const newModels = selectedModels.filter(
                                    (m) => !group.models.includes(m)
                                  )
                                  setSelectedModels(newModels)
                                  saveSelectedModelsToBackend(newModels)
                                } else {
                                  selectGroupModels(group)
                                }
                              }}
                              className={cn(
                                'inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border transition-colors tabular-nums',
                                allSelected
                                  ? 'bg-foreground text-background border-foreground font-medium'
                                  : selectedInGroup > 0
                                    ? 'bg-accent border-border text-foreground'
                                    : 'bg-card border-border text-muted-foreground hover:text-foreground'
                              )}
                            >
                              <Layers className="h-3 w-3" />
                              {group.name}
                              <span className="opacity-70">
                                {selectedInGroup}/{groupModelCount}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  <div className="p-2 border-b border-border">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        type="text"
                        placeholder="搜索模型名称..."
                        value={modelSearchQuery}
                        onChange={(e) => setModelSearchQuery(e.target.value)}
                        className="h-8 pl-8 text-xs font-mono"
                        autoFocus
                      />
                    </div>
                  </div>

                  <div className="p-1 flex-1 min-h-0 overflow-y-auto custom-scrollbar">
                    {availableModels
                      .filter(
                        (model) =>
                          !modelSearchQuery ||
                          model.model_name.toLowerCase().includes(modelSearchQuery.toLowerCase())
                      )
                      .map((model) => {
                        const checked = selectedModels.includes(model.model_name)
                        return (
                          <button
                            key={model.model_name}
                            type="button"
                            onClick={() => toggleModelSelection(model.model_name)}
                            className={cn(
                              'w-full text-left px-2.5 py-1.5 text-xs rounded hover:bg-accent transition-colors flex items-center justify-between gap-2',
                              checked && 'bg-accent/70'
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="shrink-0 w-4 h-4 flex items-center justify-center">
                                <ModelLogo modelName={model.model_name} size={14} />
                              </div>
                              <span
                                className={cn(
                                  'font-mono truncate',
                                  model.request_count_24h === 0 && 'text-muted-foreground'
                                )}
                              >
                                {model.model_name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 tabular-nums">
                              {model.request_count_24h > 0 ? (
                                <span className="text-[11px] font-mono text-muted-foreground">
                                  {model.request_count_24h.toLocaleString('zh-CN')}
                                </span>
                              ) : (
                                <span className="text-[11px] text-amber-600 dark:text-amber-400">
                                  0 req
                                </span>
                              )}
                              {checked && <Check className="h-3.5 w-3.5 text-foreground" />}
                            </div>
                          </button>
                        )
                      })}
                    {availableModels.filter(
                      (m) =>
                        !modelSearchQuery ||
                        m.model_name.toLowerCase().includes(modelSearchQuery.toLowerCase())
                    ).length === 0 && (
                      <p className="text-xs text-muted-foreground text-center py-6">
                        {modelSearchQuery ? '未找到匹配的模型' : '暂无可用模型'}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Availability Sort Button */}
            <Button
              variant={sortMode === 'availability' ? 'default' : 'outline'}
              size="sm"
              onClick={handleAvailabilitySort}
              className="h-8 gap-1.5 text-xs"
              title="按成功率从高到低排序（拖拽卡片可切回自定义顺序）"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              高可用排序
            </Button>

            {/* Embed Theme Selector */}
            <div className="relative" ref={themeDropdownRef}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowThemeDropdown((v) => !v)}
                className="h-8 gap-1.5 text-xs"
                title="设置公开嵌入页面 (/embed.html) 的视觉主题"
              >
                <Palette className="h-3.5 w-3.5 text-muted-foreground" />
                <span>嵌入主题: {THEMES.find((t) => t.id === theme)?.name || '日光'}</span>
                <ChevronDown className="h-3 w-3 text-muted-foreground" />
              </Button>

              {showThemeDropdown && (
                <div className="absolute right-0 mt-1.5 w-60 bg-popover border border-border rounded-lg shadow-xl z-40 overflow-hidden">
                  <div className="px-3 py-2 border-b border-border">
                    <p className="text-[11px] text-muted-foreground">
                      公开嵌入页主题（共 {THEMES.length} 款，自动同步）
                    </p>
                  </div>
                  <div className="p-1 max-h-80 overflow-y-auto custom-scrollbar">
                    {THEMES.map((t) => {
                      const ThemeIcon = t.icon
                      const isCurrent = theme === t.id
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setTheme(t.id)
                            saveThemeToBackend(t.id)
                            setShowThemeDropdown(false)
                          }}
                          className={cn(
                            'w-full text-left px-2.5 py-1.5 text-xs rounded hover:bg-accent transition-colors flex items-center gap-2.5',
                            isCurrent && 'bg-accent/70 font-medium'
                          )}
                        >
                          <div
                            className={cn(
                              'w-5 h-5 rounded border border-border/60 flex items-center justify-center shrink-0',
                              t.preview
                            )}
                          >
                            <ThemeIcon className="h-3 w-3 text-white mix-blend-difference" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-foreground truncate">{t.name}</div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {t.description}
                            </div>
                          </div>
                          {isCurrent && <Check className="h-3.5 w-3.5 text-foreground shrink-0" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Site Title Setting */}
            <div className="relative" ref={siteTitleRef}>
              <Button
                variant={showSiteTitleInput ? 'default' : 'outline'}
                size="sm"
                onClick={() => setShowSiteTitleInput((v) => !v)}
                title="设置嵌入页面显示的自定义站点标题"
                className="h-8 gap-1.5 text-xs"
              >
                <Pencil className="h-3.5 w-3.5" />
                站点标题
              </Button>
              {showSiteTitleInput && (
                <div className="absolute right-0 mt-1.5 w-72 bg-popover border border-border rounded-lg shadow-xl z-50 p-3 space-y-2">
                  <p className="text-xs text-muted-foreground">
                    公开嵌入页面显示的标题（留空使用默认）
                  </p>
                  <Input
                    type="text"
                    placeholder="例如：API 模型状态监控"
                    value={siteTitle}
                    onChange={(e) => setSiteTitle(e.target.value)}
                    onBlur={() => saveSiteTitleToBackend(siteTitle)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        saveSiteTitleToBackend(siteTitle)
                        setShowSiteTitleInput(false)
                      }
                      if (e.key === 'Escape') {
                        setShowSiteTitleInput(false)
                      }
                    }}
                    className="h-8 text-xs"
                    autoFocus
                  />
                  {siteTitle && (
                    <p className="text-[11px] text-muted-foreground truncate">
                      当前预览: <span className="font-medium text-foreground">{siteTitle}</span>
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Custom Vendor Groups + Token Groups Strip */}
        <div className="px-3 py-2 flex items-center gap-1.5 overflow-x-auto custom-scrollbar bg-muted/15">
          <Tag className="h-3.5 w-3.5 text-muted-foreground shrink-0 mr-1" />

          <button
            type="button"
            onClick={() => handleGroupFilterChange('all')}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 tabular-nums',
              groupFilter === 'all'
                ? 'bg-foreground text-background border-foreground font-medium'
                : 'bg-card hover:bg-accent border-border text-muted-foreground hover:text-foreground'
            )}
          >
            <span>全部模型</span>
            <span className="opacity-75">{groupCounts.all}</span>
          </button>

          {customGroups.map((group) => {
            const isActive = groupFilter === group.id
            const count = groupCounts[group.id] || 0
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => handleGroupFilterChange(group.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 tabular-nums',
                  isActive
                    ? 'bg-foreground text-background border-foreground font-medium'
                    : 'bg-card hover:bg-accent border-border text-muted-foreground hover:text-foreground'
                )}
              >
                {(() => {
                  if (group.icon) {
                    const iconOpt = GROUP_ICON_OPTIONS.find((o) => o.key === group.icon)
                    if (iconOpt) {
                      const IconComp = iconOpt.component
                      return <IconComp size={13} className="shrink-0" />
                    }
                  }
                  return <Layers size={12} className="shrink-0" />
                })()}
                <span>{group.name}</span>
                <span className="opacity-75">{count}</span>
              </button>
            )
          })}

          {tokenGroups.length > 0 && (
            <div className="w-px h-4 bg-border shrink-0 mx-1" />
          )}

          {tokenGroups.map((tg) => {
            const filterId = `token:${tg.group_name}`
            const isActive = groupFilter === filterId
            const count = groupCounts[filterId] || 0
            return (
              <button
                key={filterId}
                type="button"
                onClick={() => handleGroupFilterChange(filterId)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 tabular-nums',
                  isActive
                    ? 'bg-foreground text-background border-foreground font-medium'
                    : 'bg-card hover:bg-accent border-border text-muted-foreground hover:text-foreground'
                )}
                title={`系统令牌分组: ${tg.group_name}`}
              >
                <KeyRound size={12} className="shrink-0" />
                <span>{tg.group_name}</span>
                <span className="opacity-75">{count}</span>
              </button>
            )
          })}

          <button
            type="button"
            onClick={() => setShowGroupManager(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-dashed border-border text-muted-foreground hover:text-foreground hover:border-foreground/40 hover:bg-accent/50 transition-colors whitespace-nowrap shrink-0 ml-1"
          >
            <Settings2 size={12} />
            管理分组
          </button>
        </div>
      </div>

      {/* ── Embed Help Modal ── */}
      {showEmbedHelp && <EmbedHelpModal onClose={() => setShowEmbedHelp(false)} />}

      {/* ── Group Manager Modal ── */}
      {showGroupManager && (
        <GroupManagerModal
          groups={customGroups}
          allModels={activeModelsWithRequests.map((m) => m.model_name)}
          onSave={(groups) => {
            saveCustomGroups(groups)
            if (
              groupFilter !== 'all' &&
              !groupFilter.startsWith('token:') &&
              !groups.find((g) => g.id === groupFilter)
            ) {
              handleGroupFilterChange('all')
            }
          }}
          onClose={() => setShowGroupManager(false)}
        />
      )}

      {/* ── Model Status Cards Grid (Sortable DnD) ── */}
      {sortedModelStatuses.length > 0 ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={sortedModelStatuses.map((m) => m.model_name)}
            strategy={rectSortingStrategy}
          >
            <div key={statusFilter} className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {sortedModelStatuses.map((model) => (
                <SortableModelCard key={model.model_name} model={model} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      ) : initialLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Box}
          title={
            availableModels.length === 0
              ? '暂无模型调用记录'
              : selectedModels.length === 0 && !groupFilter.startsWith('token:')
                ? '尚未选择监控模型'
                : '当前筛选条件下无活跃模型'
          }
          description={
            availableModels.length === 0
              ? 'NewAPI 产生模型请求日志后将自动出现在可选列表中'
              : selectedModels.length === 0 && !groupFilter.startsWith('token:')
                ? '点击上方「选择模型」勾选需要实时追踪槽位健康度的模型'
                : '尝试切换分组、状态标签或清除搜索关键字（无请求的模型已自动隐藏）'
          }
          action={
            selectedModels.length === 0 && availableModels.length > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowModelSelector(true)}
              >
                选择监控模型
              </Button>
            ) : statusFilter !== 'all' || groupFilter !== 'all' || cardSearchQuery ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setStatusFilter('all')
                  handleGroupFilterChange('all')
                  setCardSearchQuery('')
                }}
              >
                重置所有筛选
              </Button>
            ) : undefined
          }
        />
      )}

      {/* ── Footer Legend Strip ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <span className="font-medium text-foreground">槽位图例</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
            <span>成功率 ≥ 95%</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
            <span>成功率 80-95%</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
            <span>成功率 &lt; 80%</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-muted border border-border" />
            <span>无请求</span>
          </span>
        </div>
        <div className="text-[11px] text-muted-foreground tabular-nums">
          同步于{' '}
          {lastUpdatedTime.toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// Group Manager Modal
// ============================================================================

interface GroupManagerModalProps {
  groups: CustomModelGroup[]
  allModels: string[]
  onSave: (groups: CustomModelGroup[]) => void
  onClose: () => void
}

function GroupManagerModal({ groups, allModels, onSave, onClose }: GroupManagerModalProps) {
  const [localGroups, setLocalGroups] = useState<CustomModelGroup[]>([...groups])
  const [editingGroup, setEditingGroup] = useState<CustomModelGroup | null>(null)
  const [editingName, setEditingName] = useState('')
  const [editingModels, setEditingModels] = useState<string[]>([])
  const [editingSearch, setEditingSearch] = useState('')
  const [editingIcon, setEditingIcon] = useState('')
  const [isCreating, setIsCreating] = useState(false)

  const renderGroupIcon = (iconKey: string | undefined, size = 15) => {
    if (iconKey) {
      const iconOpt = GROUP_ICON_OPTIONS.find((o) => o.key === iconKey)
      if (iconOpt) {
        const IconComp = iconOpt.component
        return <IconComp size={size} />
      }
    }
    return <Layers size={size} />
  }

  const handleCreateNew = () => {
    setEditingGroup(null)
    setEditingName('')
    setEditingIcon('')
    setEditingModels([])
    setEditingSearch('')
    setIsCreating(true)
  }

  const handleEditGroup = (group: CustomModelGroup) => {
    setEditingGroup(group)
    setEditingName(group.name)
    setEditingIcon(group.icon || '')
    setEditingModels([...group.models])
    setEditingSearch('')
    setIsCreating(true)
  }

  const handleDeleteGroup = (groupId: string) => {
    const newGroups = localGroups.filter((g) => g.id !== groupId)
    setLocalGroups(newGroups)
    onSave(newGroups)
  }

  const handleSaveEdit = () => {
    if (!editingName.trim()) return

    let newGroups: CustomModelGroup[]
    if (editingGroup) {
      newGroups = localGroups.map((g) =>
        g.id === editingGroup.id
          ? {
              ...g,
              name: editingName.trim(),
              icon: editingIcon || undefined,
              models: editingModels,
            }
          : g
      )
    } else {
      const newGroup: CustomModelGroup = {
        id: `group_${Date.now()}`,
        name: editingName.trim(),
        icon: editingIcon || undefined,
        models: editingModels,
      }
      newGroups = [...localGroups, newGroup]
    }

    setLocalGroups(newGroups)
    onSave(newGroups)
    setIsCreating(false)
    setEditingGroup(null)
  }

  const handlePresetCreate = (preset: { name: string; icon?: string; keywords: string[] }) => {
    const matchedModels = allModels.filter((m) => {
      const lower = m.toLowerCase()
      return preset.keywords.some((k) => lower.includes(k))
    })

    const existingGroup = localGroups.find((g) => g.name === preset.name)
    if (existingGroup) {
      handleEditGroup({ ...existingGroup, models: matchedModels })
      return
    }

    setEditingGroup(null)
    setEditingName(preset.name)
    setEditingIcon(preset.icon || '')
    setEditingModels(matchedModels)
    setEditingSearch('')
    setIsCreating(true)
  }

  const toggleModelInEdit = (modelName: string) => {
    setEditingModels((prev) =>
      prev.includes(modelName)
        ? prev.filter((m) => m !== modelName)
        : [...prev, modelName]
    )
  }

  const filteredModels = allModels.filter(
    (m) => !editingSearch || m.toLowerCase().includes(editingSearch.toLowerCase())
  )

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-[1.5px] flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl max-w-2xl w-full max-h-[85vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md border border-border bg-muted/60 flex items-center justify-center">
              <FolderPlus className="h-4 w-4 text-foreground" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-foreground">管理自定义模型分组</h2>
              <p className="text-xs text-muted-foreground">
                创建厂商或业务分组，同步生效于管理端与公开嵌入状态页
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="h-7 w-7">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {isCreating ? (
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  ← 返回列表
                </button>
                <span className="text-muted-foreground/40">/</span>
                <span className="text-xs font-semibold text-foreground">
                  {editingGroup ? '编辑分组' : '新建分组'}
                </span>
              </div>

              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">
                  分组名称
                </label>
                <Input
                  type="text"
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  placeholder="例如: Claude 系列"
                  className="h-8 text-xs"
                  autoFocus
                />
              </div>

              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">
                  厂商图标{' '}
                  <span className="font-normal text-muted-foreground">
                    (选择厂商图标后还将自动匹配同厂商新增模型)
                  </span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingIcon('')}
                    className={cn(
                      'w-8 h-8 rounded-md border flex items-center justify-center transition-colors',
                      !editingIcon
                        ? 'border-foreground bg-accent text-foreground'
                        : 'border-border hover:border-foreground/40 text-muted-foreground'
                    )}
                    title="默认图标"
                  >
                    <Layers size={15} />
                  </button>
                  {GROUP_ICON_OPTIONS.map((opt) => {
                    const IconComp = opt.component
                    const selected = editingIcon === opt.key
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setEditingIcon(opt.key)}
                        className={cn(
                          'w-8 h-8 rounded-md border flex items-center justify-center transition-colors',
                          selected
                            ? 'border-foreground bg-accent'
                            : 'border-border hover:border-foreground/40 hover:bg-muted/50'
                        )}
                        title={opt.label}
                      >
                        <IconComp size={16} />
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-foreground tabular-nums">
                    包含模型{' '}
                    <span className="font-normal text-muted-foreground">
                      (已选 {editingModels.length} 个)
                    </span>
                  </label>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      onClick={() => setEditingModels([...allModels])}
                    >
                      全选
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs text-muted-foreground"
                      onClick={() => setEditingModels([])}
                    >
                      清空
                    </Button>
                  </div>
                </div>

                <div className="relative mb-2">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder="过滤模型..."
                    value={editingSearch}
                    onChange={(e) => setEditingSearch(e.target.value)}
                    className="h-8 pl-8 text-xs font-mono"
                  />
                </div>

                <div className="border border-border rounded-lg max-h-56 overflow-y-auto custom-scrollbar divide-y divide-border/60">
                  {filteredModels.map((model) => {
                    const checked = editingModels.includes(model)
                    return (
                      <button
                        key={model}
                        type="button"
                        onClick={() => toggleModelInEdit(model)}
                        className={cn(
                          'w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-accent/50 transition-colors',
                          checked && 'bg-accent/60'
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="shrink-0 w-4 h-4 flex items-center justify-center">
                            <ModelLogo modelName={model} size={13} />
                          </div>
                          <span className="font-mono truncate">{model}</span>
                        </div>
                        {checked && <Check className="h-3.5 w-3.5 text-foreground shrink-0" />}
                      </button>
                    )
                  })}
                  {filteredModels.length === 0 && (
                    <p className="text-xs text-muted-foreground text-center py-6">
                      未找到匹配的模型
                    </p>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => setIsCreating(false)}>
                  取消
                </Button>
                <Button size="sm" onClick={handleSaveEdit} disabled={!editingName.trim()}>
                  {editingGroup ? '保存修改' : '创建分组'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="p-5 space-y-5">
              {localGroups.length > 0 && (
                <div>
                  <h3 className="text-xs font-medium text-muted-foreground mb-2">
                    已创建的分组 ({localGroups.length})
                  </h3>
                  <div className="space-y-2">
                    {localGroups.map((group) => (
                      <div
                        key={group.id}
                        className="flex items-center justify-between p-3 border border-border rounded-lg bg-background/40 hover:bg-accent/30 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-md border border-border bg-card flex items-center justify-center shrink-0">
                            {renderGroupIcon(group.icon, 16)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-xs sm:text-sm text-foreground">
                              {group.name}
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate tabular-nums">
                              {group.models.length} 个显式模型
                              {group.models.length > 0 && (
                                <span className="ml-1 font-mono">
                                  · {group.models.slice(0, 3).join(', ')}
                                  {group.models.length > 3 ? ' 等' : ''}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => handleEditGroup(group)}
                            title="编辑"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-red-600 dark:text-red-400 hover:text-red-600 hover:bg-red-500/10"
                            onClick={() => handleDeleteGroup(group.id)}
                            title="删除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <button
                  type="button"
                  onClick={handleCreateNew}
                  className="w-full flex items-center justify-center gap-1.5 p-2.5 border border-dashed border-border rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:border-foreground/40 hover:bg-accent/40 transition-colors"
                >
                  <Plus size={14} />
                  新建空白分组
                </button>
              </div>

              <div>
                <h3 className="text-xs font-medium text-muted-foreground mb-2">
                  一键预设模板（按厂商关键字自动归类）
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {GROUP_PRESETS.map((preset) => {
                    const exists = localGroups.some((g) => g.name === preset.name)
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => handlePresetCreate(preset)}
                        className={cn(
                          'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border transition-colors',
                          exists
                            ? 'bg-muted/60 text-muted-foreground border-border'
                            : 'bg-card hover:bg-accent border-border text-foreground'
                        )}
                      >
                        <Tag size={11} />
                        {preset.name}
                        {exists && (
                          <Check size={11} className="text-emerald-600 dark:text-emerald-400" />
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end px-5 py-3 border-t border-border bg-card">
          <Button variant="outline" size="sm" onClick={onClose}>
            完成
          </Button>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// Sortable Card & Model Status Card
// ============================================================================

interface ModelStatusCardProps {
  model: ModelStatus
  dragHandleProps?: React.HTMLAttributes<HTMLDivElement>
}

function SortableModelCard({ model }: { model: ModelStatus }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: model.model_name })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
    zIndex: isDragging ? 1000 : 'auto',
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes}>
      <ModelStatusCard model={model} dragHandleProps={listeners} />
    </div>
  )
}

function ModelStatusCard({ model, dragHandleProps }: ModelStatusCardProps) {
  const [hoveredSlot, setHoveredSlot] = useState<SlotStatus | null>(null)
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0 })
  const [tooltipFlipped, setTooltipFlipped] = useState(false)

  const handleMouseEnter = (slot: SlotStatus, event: React.MouseEvent) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const shouldFlip = rect.top < 110
    const clampedX = Math.max(120, Math.min(rect.left + rect.width / 2, viewportWidth - 120))
    setTooltipPosition({
      x: clampedX,
      y: shouldFlip ? rect.bottom + 8 : rect.top - 8,
    })
    setTooltipFlipped(shouldFlip)
    setHoveredSlot(slot)
  }

  const getTimeLabels = () => {
    switch (model.time_window) {
      case '1h':
        return ['60m前', '30m前', '现在']
      case '6h':
        return ['6h前', '3h前', '现在']
      case '12h':
        return ['12h前', '6h前', '现在']
      default:
        return ['24h前', '12h前', '现在']
    }
  }

  const timeLabels = getTimeLabels()

  const rateColorClass =
    model.current_status === 'green'
      ? 'text-emerald-600 dark:text-emerald-400'
      : model.current_status === 'yellow'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-red-600 dark:text-red-400'

  return (
    <Card className="overflow-hidden transition-colors duration-150 hover:border-foreground/25">
      <div className="px-4 py-3">
        {/* Header row */}
        <div className="flex items-center gap-2 mb-2.5">
          {dragHandleProps && (
            <div
              {...dragHandleProps}
              className="flex items-center justify-center w-4 h-5 cursor-grab active:cursor-grabbing text-muted-foreground/50 hover:text-foreground transition-colors shrink-0"
              title="拖拽调整排序"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </div>
          )}
          <div className="flex items-center justify-center w-6 h-6 rounded-md border border-border/80 bg-muted/40 shrink-0">
            <ModelLogo modelName={model.model_name} size={14} />
          </div>
          <span
            className="text-xs sm:text-sm font-mono font-medium text-foreground truncate"
            title={model.model_name}
          >
            {model.model_name}
          </span>
          <Badge
            variant={
              model.current_status === 'green'
                ? 'success'
                : model.current_status === 'yellow'
                  ? 'warning'
                  : 'destructive'
            }
            className="text-[10px] px-1.5 py-0 h-5 shrink-0"
          >
            {STATUS_LABELS[model.current_status]}
          </Badge>
          <div className="ml-auto text-xs text-muted-foreground shrink-0 tabular-nums font-mono">
            <span className={cn('font-semibold', rateColorClass)}>{model.success_rate}%</span>
            <span className="mx-1.5 text-border">|</span>
            <span>{model.total_requests.toLocaleString('zh-CN')}</span>
          </div>
        </div>

        {/* Time Slots Strip */}
        <div className="relative">
          <div className="flex gap-[2.5px]">
            {model.slot_data.map((slot, index) => (
              <div
                key={index}
                className={cn(
                  'flex-1 h-5 cursor-pointer transition-opacity hover:opacity-80',
                  index === 0
                    ? 'rounded-l-[4px] rounded-r-[1.5px]'
                    : index === model.slot_data.length - 1
                      ? 'rounded-r-[4px] rounded-l-[1.5px]'
                      : 'rounded-[1.5px]',
                  slot.total_requests === 0 ? STATUS_COLORS.empty : STATUS_COLORS[slot.status]
                )}
                onMouseEnter={(e) => handleMouseEnter(slot, e)}
                onMouseLeave={() => setHoveredSlot(null)}
              />
            ))}
          </div>

          <div className="flex justify-between mt-1.5 text-[10px] text-muted-foreground/70 tabular-nums">
            <span>{timeLabels[0]}</span>
            <span>{timeLabels[1]}</span>
            <span>{timeLabels[2]}</span>
          </div>

          {hoveredSlot && (
            <div
              className="fixed z-[9999] bg-popover border border-border rounded-lg shadow-xl px-3 py-2 text-xs pointer-events-none"
              style={{
                left: tooltipPosition.x,
                top: tooltipPosition.y,
                transform: tooltipFlipped ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
              }}
            >
              <div className="font-mono font-medium text-foreground mb-1 tabular-nums">
                {formatDateTime(hoveredSlot.start_time)} - {formatTime(hoveredSlot.end_time)}
              </div>
              <div className="space-y-0.5 text-muted-foreground tabular-nums">
                <div className="flex justify-between gap-5">
                  <span>请求数</span>
                  <span className="font-mono font-medium text-foreground">
                    {hoveredSlot.total_requests.toLocaleString('zh-CN')}
                  </span>
                </div>
                <div className="flex justify-between gap-5">
                  <span>成功数</span>
                  <span className="font-mono font-medium text-emerald-600 dark:text-emerald-400">
                    {hoveredSlot.success_count.toLocaleString('zh-CN')}
                  </span>
                </div>
                <div className="flex justify-between gap-5">
                  <span>成功率</span>
                  <span
                    className={cn(
                      'font-mono font-semibold',
                      hoveredSlot.total_requests === 0
                        ? 'text-muted-foreground'
                        : hoveredSlot.status === 'green'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : hoveredSlot.status === 'yellow'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-red-600 dark:text-red-400'
                    )}
                  >
                    {hoveredSlot.total_requests === 0 ? '-' : `${hoveredSlot.success_rate}%`}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}

// ============================================================================
// Embed Help Modal
// ============================================================================

function EmbedHelpModal({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null)

  const currentOrigin = window.location.origin
  const embedPath = '/embed.html'
  const embedUrl = `${currentOrigin}${embedPath}`

  const isIpAddress = /^https?:\/\/(\d{1,3}\.){3}\d{1,3}/.test(currentOrigin)
  const isHttps = currentOrigin.startsWith('https://')

  const codeExamples = {
    basic: `<iframe 
  src="${embedUrl}" 
  width="100%" 
  height="600" 
  frameborder="0"
  style="border-radius: 8px;"
></iframe>`,
    responsive: `<div style="position: relative; width: 100%; padding-bottom: 56.25%;">
  <iframe 
    src="${embedUrl}" 
    style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: none; border-radius: 8px;"
  ></iframe>
</div>`,
    fullpage: `<!DOCTYPE html>
<html>
<head>
  <title>模型状态监控</title>
  <style>
    body { margin: 0; padding: 0; }
    iframe { width: 100vw; height: 100vh; border: none; }
  </style>
</head>
<body>
  <iframe src="${embedUrl}"></iframe>
</body>
</html>`,
  }

  const copyToClipboard = async (code: string, key: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(code)
      } else {
        const textArea = document.createElement('textarea')
        textArea.value = code
        textArea.style.position = 'fixed'
        textArea.style.left = '-999999px'
        textArea.style.top = '-999999px'
        document.body.appendChild(textArea)
        textArea.focus()
        textArea.select()
        document.execCommand('copy')
        document.body.removeChild(textArea)
      }
      setCopied(key)
      setTimeout(() => setCopied(null), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-[1.5px] flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl max-w-2xl w-full max-h-[88vh] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-sm font-semibold text-foreground">公开嵌入状态页集成指南</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              免登录公开状态页会自动同步当前勾选模型、排序、分组、标题与 17 款主题配置
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="h-7 w-7">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto custom-scrollbar flex-1">
          {(isIpAddress || !isHttps) && (
            <div className="bg-amber-500/5 border border-amber-500/25 rounded-lg p-3.5 text-xs space-y-1">
              <div className="font-semibold text-amber-600 dark:text-amber-400">
                部署与跨域安全建议
              </div>
              <ul className="text-muted-foreground space-y-0.5 list-disc list-inside">
                {isIpAddress && <li>当前通过 IP 访问，建议绑定正式域名以提升兼容性</li>}
                {!isHttps && (
                  <li>
                    当前为 HTTP 协议，HTTPS 宿主站点会拦截 HTTP iframe，请启用 HTTPS
                  </li>
                )}
              </ul>
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-foreground mb-1.5 block">
              公开状态页地址
            </label>
            <div className="flex items-center gap-2">
              <code className="flex-1 bg-muted/60 border border-border px-3 py-1.5 rounded-md text-xs font-mono break-all">
                {embedUrl}
              </code>
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs shrink-0"
                onClick={() => copyToClipboard(embedUrl, 'url')}
              >
                {copied === 'url' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </Button>
            </div>
          </div>

          {[
            { key: 'basic', title: '基础固定高度嵌入', code: codeExamples.basic },
            { key: 'responsive', title: '响应式 16:9 容器嵌入', code: codeExamples.responsive },
            { key: 'fullpage', title: '独立全屏 HTML 页面', code: codeExamples.fullpage },
          ].map((block) => (
            <div key={block.key}>
              <div className="flex items-center justify-between mb-1.5">
                <h3 className="text-xs font-medium text-foreground">{block.title}</h3>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs"
                  onClick={() => copyToClipboard(block.code, block.key)}
                >
                  {copied === block.key ? (
                    <Check className="h-3 w-3 mr-1 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3 mr-1" />
                  )}
                  复制代码
                </Button>
              </div>
              <pre className="bg-muted/50 border border-border p-3 rounded-lg text-xs font-mono overflow-x-auto custom-scrollbar">
                <code>{block.code}</code>
              </pre>
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-border bg-card">
          <Button variant="outline" size="sm" onClick={onClose}>
            关闭
          </Button>
          <Button
            size="sm"
            onClick={() => window.open(`${currentOrigin}${embedPath}`, '_blank')}
            className="gap-1.5"
          >
            新窗口预览
            <ExternalLink className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  )
}

export default ModelStatusMonitor
