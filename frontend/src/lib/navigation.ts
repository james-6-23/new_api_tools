import {
  LayoutDashboard,
  Ticket,
  DollarSign,
  BarChart3,
  Users,
  Activity,
  Globe,
  Monitor,
  UserPlus,
  Key,
  Server,
  CalendarCheck,
  ListChecks,
  Gauge,
  FileText,
  CreditCard,
} from 'lucide-react'

export type TabType =
  | 'dashboard'
  | 'perf-observability'
  | 'risk'
  | 'audit-logs'
  | 'ip-analysis'
  | 'redemptions'
  | 'subscriptions'
  | 'topups'
  | 'analytics'
  | 'model-status'
  | 'users'
  | 'auto-group'
  | 'tokens'
  | 'channels'
  | 'checkins'
  | 'task-logs'

export type NavGroupId = 'overview' | 'observability' | 'security' | 'identity' | 'billing'

export interface NavItem {
  id: TabType
  label: string
  description: string
  group: NavGroupId
  icon: typeof LayoutDashboard
  keywords: string[]
}

export interface NavGroup {
  id: NavGroupId
  label: string
}

export const NAV_GROUPS: NavGroup[] = [
  { id: 'overview', label: '概览' },
  { id: 'observability', label: '监控可观测' },
  { id: 'security', label: '风控安全' },
  { id: 'identity', label: '用户与令牌' },
  { id: 'billing', label: '运营计费' },
]

export const NAV_ITEMS: NavItem[] = [
  // 概览
  {
    id: 'dashboard',
    label: '仪表盘',
    description: '平台资源总览、流量额度趋势与头部模型/用户排行',
    group: 'overview',
    icon: LayoutDashboard,
    keywords: ['dashboard', 'home', 'overview', '仪表盘', '概览', '总览'],
  },
  // 监控可观测
  {
    id: 'perf-observability',
    label: '性能与节点',
    description: '首字延迟 TTFT、生成吞吐 TPS 时序监控与多节点集群心跳',
    group: 'observability',
    icon: Gauge,
    keywords: ['perf', 'ttft', 'tps', 'node', 'instance', '性能', '首字延迟', '节点心跳'],
  },
  {
    id: 'model-status',
    label: '模型监控',
    description: '模型可用性实时状态看板与公开嵌入状态页配置',
    group: 'observability',
    icon: Monitor,
    keywords: ['model', 'status', 'uptime', '模型监控', '状态页'],
  },
  {
    id: 'channels',
    label: '渠道监控',
    description: '上游渠道在线状态、能力矩阵与异常错误分析',
    group: 'observability',
    icon: Server,
    keywords: ['channel', 'upstream', '渠道监控', '上游'],
  },
  {
    id: 'analytics',
    label: '日志分析',
    description: '百万级调用日志缓存统计、请求排行与模型分布',
    group: 'observability',
    icon: BarChart3,
    keywords: ['logs', 'analytics', '日志分析', '调用统计'],
  },
  {
    id: 'task-logs',
    label: '任务日志',
    description: 'Midjourney / 视频等异步任务状态与关联日志检索',
    group: 'observability',
    icon: ListChecks,
    keywords: ['task', 'midjourney', 'async', '任务日志', '异步任务'],
  },
  // 风控安全
  {
    id: 'risk',
    label: '风控中心',
    description: '高频请求排行、异常多 IP 跳变监控与 AI 自动封禁',
    group: 'security',
    icon: Activity,
    keywords: ['risk', 'ban', 'ai', 'security', '风控中心', '封禁', '排行'],
  },
  {
    id: 'ip-analysis',
    label: 'IP 分析',
    description: '来源地理位置分布图、多账号共享 IP 与 IP 反查',
    group: 'security',
    icon: Globe,
    keywords: ['ip', 'geo', 'map', 'shared', 'IP分析', '共享IP', '反查'],
  },
  {
    id: 'audit-logs',
    label: '操作审计',
    description: '检索 NewAPI 原生后台操作审计日志与高危配置变更事件',
    group: 'security',
    icon: FileText,
    keywords: ['audit', 'security', 'admin', 'event', '操作审计', '安全日志'],
  },
  // 用户与令牌
  {
    id: 'users',
    label: '用户管理',
    description: '用户检索、封禁解封、僵尸号清理、邀请排行与面板白名单',
    group: 'identity',
    icon: Users,
    keywords: ['user', 'account', 'whitelist', 'affiliate', '用户管理', '白名单', '邀请'],
  },
  {
    id: 'tokens',
    label: '令牌管理',
    description: 'API Key 检索、多 IP 疑似泄漏检测与批量禁用恢复',
    group: 'identity',
    icon: Key,
    keywords: ['token', 'apikey', 'key', 'leak', '令牌管理', '密钥'],
  },
  {
    id: 'auto-group',
    label: '自动分组',
    description: '按充值/活跃规则自动编排与迁移用户所属分组',
    group: 'identity',
    icon: UserPlus,
    keywords: ['group', 'auto', 'rule', '自动分组', '用户组'],
  },
  // 运营计费
  {
    id: 'topups',
    label: '充值记录',
    description: '全量充值订单检索、支付渠道转化漏斗与财务审计对账',
    group: 'billing',
    icon: DollarSign,
    keywords: ['topup', 'payment', 'billing', 'audit', '充值记录', '订单', '对账'],
  },
  {
    id: 'subscriptions',
    label: '订阅与套餐',
    description: '订阅套餐目录、支付订单转化率与生效用户订阅额度池分析',
    group: 'billing',
    icon: CreditCard,
    keywords: ['subscription', 'plan', 'order', 'monthly', '订阅', '套餐', '月卡'],
  },
  {
    id: 'redemptions',
    label: '兑换码管理',
    description: '批量生成固定/随机额度兑换码、核销筛选与历史批次',
    group: 'billing',
    icon: Ticket,
    keywords: ['redemption', 'code', 'coupon', 'generator', '兑换码', '卡密'],
  },
  {
    id: 'checkins',
    label: '签到分析',
    description: '每日签到参与人数趋势、奖励额度消耗与刷签到监测',
    group: 'billing',
    icon: CalendarCheck,
    keywords: ['checkin', 'daily', 'reward', '签到分析', '签到'],
  },
]

export const VALID_TABS: TabType[] = NAV_ITEMS.map((i) => i.id)

export function getNavItem(id: TabType): NavItem | undefined {
  return NAV_ITEMS.find((i) => i.id === id)
}

export function getNavGroup(groupId: NavGroupId): NavGroup | undefined {
  return NAV_GROUPS.find((g) => g.id === groupId)
}
