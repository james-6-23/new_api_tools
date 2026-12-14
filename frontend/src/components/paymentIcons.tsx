import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils'

/**
 * 支付方式识别与品牌图标。
 *
 * top_ups.payment_method 是网关回传的自由字符串，常见形态：
 *   - 法币：alipay / wxpay / qqpay / stripe / creem / balance …
 *   - 加密货币：usdt、usdt.trc20、usdt.bep20、usdt.arbitrum、USDT-TRC20 …
 * 这里把它解析成 { 品牌 | 币种 + 网络 }，供列表、筛选、详情统一展示。
 */

// ---------------------------------------------------------------------------
// 图标：24×24 viewBox，统一用 className 控制尺寸
// ---------------------------------------------------------------------------

type IconProps = { className?: string }

function Tile({ bg, children, className }: { bg: string; children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('h-4 w-4 shrink-0', className)} aria-hidden="true">
      <rect width="24" height="24" rx="6" fill={bg} />
      {children}
    </svg>
  )
}

function Coin({ bg, children, className }: { bg: string; children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('h-4 w-4 shrink-0', className)} aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill={bg} />
      {children}
    </svg>
  )
}

function Glyph({ children, size = 13, y = 16.6 }: { children: string; size?: number; y?: number }) {
  return (
    <text
      x="12"
      y={y}
      textAnchor="middle"
      fontSize={size}
      fontWeight={700}
      fill="#fff"
      fontFamily="'PingFang SC','Microsoft YaHei',system-ui,sans-serif"
    >
      {children}
    </text>
  )
}

const AlipayIcon = ({ className }: IconProps) => (
  <Tile bg="#1677FF" className={className}>
    <Glyph>支</Glyph>
  </Tile>
)

const WechatPayIcon = ({ className }: IconProps) => (
  <Tile bg="#07C160" className={className}>
    <ellipse cx="9.6" cy="10" rx="5.4" ry="4.5" fill="#fff" />
    <path d="M6.6 13.4 5.9 16l2.6-1.5z" fill="#fff" />
    <ellipse cx="15.2" cy="13.8" rx="4.6" ry="3.8" fill="#fff" stroke="#07C160" strokeWidth="1.1" />
    <path d="M17.6 16.9l.6 2.1-2.2-1.2z" fill="#fff" />
    <circle cx="7.8" cy="9.1" r=".8" fill="#07C160" />
    <circle cx="11.4" cy="9.1" r=".8" fill="#07C160" />
    <circle cx="13.7" cy="13.2" r=".65" fill="#07C160" />
    <circle cx="16.7" cy="13.2" r=".65" fill="#07C160" />
  </Tile>
)

const QQPayIcon = ({ className }: IconProps) => (
  <Tile bg="#12B7F5" className={className}>
    <Glyph size={14}>Q</Glyph>
  </Tile>
)

const StripeIcon = ({ className }: IconProps) => (
  <Tile bg="#635BFF" className={className}>
    <Glyph size={15} y={17.2}>S</Glyph>
  </Tile>
)

const PaypalIcon = ({ className }: IconProps) => (
  <Tile bg="#003087" className={className}>
    <Glyph size={14}>P</Glyph>
  </Tile>
)

const CreemIcon = ({ className }: IconProps) => (
  <Tile bg="#F97316" className={className}>
    <Glyph size={14}>C</Glyph>
  </Tile>
)

const WaffoIcon = ({ className }: IconProps) => (
  <Tile bg="#2563EB" className={className}>
    <Glyph size={13}>W</Glyph>
  </Tile>
)

const EpayIcon = ({ className }: IconProps) => (
  <Tile bg="#7C3AED" className={className}>
    <Glyph size={12.5}>易</Glyph>
  </Tile>
)

const BalanceIcon = ({ className }: IconProps) => (
  <Tile bg="#475569" className={className}>
    <rect x="5" y="7.5" width="14" height="10" rx="2" fill="none" stroke="#fff" strokeWidth="1.6" />
    <path d="M14.5 11.2h4.5v3h-4.5a1.5 1.5 0 010-3z" fill="#fff" />
    <path d="M7 7.5l7-2.5 1 2.5" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
  </Tile>
)

const CardIcon = ({ className }: IconProps) => (
  <Tile bg="#71717A" className={className}>
    <rect x="5" y="7" width="14" height="10" rx="1.8" fill="none" stroke="#fff" strokeWidth="1.5" />
    <path d="M5 10.4h14" stroke="#fff" strokeWidth="1.8" />
    <path d="M7.5 14.3h3" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
  </Tile>
)

const UsdtIcon = ({ className }: IconProps) => (
  <Coin bg="#26A17B" className={className}>
    <path d="M6.6 6.4h10.8v2.7h-4v8.6h-2.8V9.1h-4z" fill="#fff" />
    <ellipse cx="12" cy="11.4" rx="5.6" ry="1.75" fill="none" stroke="#fff" strokeWidth="1.1" />
  </Coin>
)

const UsdcIcon = ({ className }: IconProps) => (
  <Coin bg="#2775CA" className={className}>
    <path d="M8.6 5.9a7 7 0 000 12.2M15.4 5.9a7 7 0 010 12.2" fill="none" stroke="#fff" strokeWidth="1.3" />
    <Glyph size={10.5} y={15.7}>$</Glyph>
  </Coin>
)

const BtcIcon = ({ className }: IconProps) => (
  <Coin bg="#F7931A" className={className}>
    <g transform="rotate(14 12 12)">
      <Glyph size={14} y={17}>₿</Glyph>
    </g>
  </Coin>
)

const EthIcon = ({ className }: IconProps) => (
  <Coin bg="#627EEA" className={className}>
    <path d="M12 4.2 7.4 12 12 14.7 16.6 12z" fill="#fff" />
    <path d="M12 4.2V14.7L16.6 12z" fill="#fff" fillOpacity=".6" />
    <path d="M12 15.6 7.4 12.9 12 19.6l4.6-6.7z" fill="#fff" />
  </Coin>
)

const TrxIcon = ({ className }: IconProps) => (
  <Coin bg="#EF0027" className={className}>
    <path d="M6.2 6.6 18.2 9 12.4 18.6z" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M6.2 6.6 12.4 18.6M10.5 11.2 18.2 9" stroke="#fff" strokeWidth="1.1" />
  </Coin>
)

const BnbIcon = ({ className }: IconProps) => (
  <Coin bg="#F3BA2F" className={className}>
    <g fill="#fff">
      <path d="M12 9.4 14.6 12 12 14.6 9.4 12z" />
      <path d="M12 4.8 16.3 9.1 15 10.4 12 7.4 9 10.4 7.7 9.1z" />
      <path d="M12 19.2 7.7 14.9 9 13.6 12 16.6 15 13.6 16.3 14.9z" />
      <path d="M5.2 12 6.5 10.7 7.8 12 6.5 13.3zM18.8 12 17.5 13.3 16.2 12 17.5 10.7z" />
    </g>
  </Coin>
)

const SolIcon = ({ className }: IconProps) => (
  <Coin bg="#14102B" className={className}>
    <g fill="#14F195">
      <path d="M8.2 7.2h9.6l-2 2H6.2z" />
      <path d="M8.2 14.8h9.6l-2 2H6.2z" />
    </g>
    <path d="M6.2 11h9.6l2 2H8.2z" fill="#9945FF" />
  </Coin>
)

const TonIcon = ({ className }: IconProps) => (
  <Coin bg="#0098EA" className={className}>
    <path d="M7 7.6h10l-5 9.6z" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M12 7.6v9.6" stroke="#fff" strokeWidth="1.3" />
  </Coin>
)

const DaiIcon = ({ className }: IconProps) => (
  <Coin bg="#F5AC37" className={className}>
    <Glyph size={12.5} y={16.4}>D</Glyph>
  </Coin>
)

const LtcIcon = ({ className }: IconProps) => (
  <Coin bg="#345D9D" className={className}>
    <Glyph size={13} y={16.6}>Ł</Glyph>
  </Coin>
)

const DogeIcon = ({ className }: IconProps) => (
  <Coin bg="#C2A633" className={className}>
    <Glyph size={13} y={16.6}>Ð</Glyph>
  </Coin>
)

const GenericCoinIcon = ({ className }: IconProps) => (
  <Coin bg="#A16207" className={className}>
    <circle cx="12" cy="12" r="5.6" fill="none" stroke="#fff" strokeWidth="1.5" />
    <path d="M12 9.2v5.6M10 12h4" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
  </Coin>
)

// ---------------------------------------------------------------------------
// 品牌 / 币种 / 网络元数据
// ---------------------------------------------------------------------------

interface BrandMeta {
  label: string
  Icon: (p: IconProps) => ReactElement
  /** 品牌主色，用于圆点、趋势图等 */
  color: string
  /** 徽章底色/边框/文字（需同时适配亮暗主题） */
  chip: string
}

const BRANDS: Record<string, BrandMeta> = {
  alipay: {
    label: '支付宝',
    Icon: AlipayIcon,
    color: '#1677FF',
    chip: 'border-[#1677FF]/25 bg-[#1677FF]/[0.08] text-[#0958d9] dark:text-[#69b1ff]',
  },
  wxpay: {
    label: '微信支付',
    Icon: WechatPayIcon,
    color: '#07C160',
    chip: 'border-[#07C160]/25 bg-[#07C160]/[0.08] text-[#058a45] dark:text-[#4ade80]',
  },
  qqpay: {
    label: 'QQ 钱包',
    Icon: QQPayIcon,
    color: '#12B7F5',
    chip: 'border-[#12B7F5]/25 bg-[#12B7F5]/[0.08] text-[#0284c7] dark:text-[#67d4fb]',
  },
  stripe: {
    label: 'Stripe',
    Icon: StripeIcon,
    color: '#635BFF',
    chip: 'border-[#635BFF]/25 bg-[#635BFF]/[0.08] text-[#4f46e5] dark:text-[#a5a1ff]',
  },
  paypal: {
    label: 'PayPal',
    Icon: PaypalIcon,
    color: '#003087',
    chip: 'border-[#0070E0]/25 bg-[#0070E0]/[0.08] text-[#003087] dark:text-[#7fb8ff]',
  },
  creem: {
    label: 'Creem',
    Icon: CreemIcon,
    color: '#F97316',
    chip: 'border-orange-500/25 bg-orange-500/[0.08] text-orange-700 dark:text-orange-300',
  },
  waffo: {
    label: 'Waffo',
    Icon: WaffoIcon,
    color: '#2563EB',
    chip: 'border-blue-500/25 bg-blue-500/[0.08] text-blue-700 dark:text-blue-300',
  },
  waffo_pancake: {
    label: 'Waffo Pancake',
    Icon: WaffoIcon,
    color: '#2563EB',
    chip: 'border-blue-500/25 bg-blue-500/[0.08] text-blue-700 dark:text-blue-300',
  },
  epay: {
    label: '易支付',
    Icon: EpayIcon,
    color: '#7C3AED',
    chip: 'border-violet-500/25 bg-violet-500/[0.08] text-violet-700 dark:text-violet-300',
  },
  balance: {
    label: '余额',
    Icon: BalanceIcon,
    color: '#475569',
    chip: 'border-slate-500/25 bg-slate-500/[0.08] text-slate-700 dark:text-slate-300',
  },
}

const BRAND_ALIASES: Record<string, string> = {
  wechat: 'wxpay',
  wechatpay: 'wxpay',
  wechat_pay: 'wxpay',
  weixin: 'wxpay',
  wx: 'wxpay',
  ali: 'alipay',
  alipay_web: 'alipay',
  qq: 'qqpay',
}

interface AssetMeta {
  symbol: string
  name: string
  Icon: (p: IconProps) => ReactElement
  color: string
  chip: string
}

const ASSETS: Record<string, AssetMeta> = {
  usdt: {
    symbol: 'USDT',
    name: 'Tether',
    Icon: UsdtIcon,
    color: '#26A17B',
    chip: 'border-[#26A17B]/30 bg-[#26A17B]/[0.08] text-[#1a7a5c] dark:text-[#5fd3ad]',
  },
  usdc: {
    symbol: 'USDC',
    name: 'USD Coin',
    Icon: UsdcIcon,
    color: '#2775CA',
    chip: 'border-[#2775CA]/30 bg-[#2775CA]/[0.08] text-[#1f5fa6] dark:text-[#7fb2ec]',
  },
  btc: {
    symbol: 'BTC',
    name: 'Bitcoin',
    Icon: BtcIcon,
    color: '#F7931A',
    chip: 'border-[#F7931A]/30 bg-[#F7931A]/[0.08] text-[#b86a06] dark:text-[#fbb35f]',
  },
  eth: {
    symbol: 'ETH',
    name: 'Ethereum',
    Icon: EthIcon,
    color: '#627EEA',
    chip: 'border-[#627EEA]/30 bg-[#627EEA]/[0.08] text-[#4b63c9] dark:text-[#a3b3f5]',
  },
  trx: {
    symbol: 'TRX',
    name: 'TRON',
    Icon: TrxIcon,
    color: '#EF0027',
    chip: 'border-[#EF0027]/25 bg-[#EF0027]/[0.07] text-[#c4001f] dark:text-[#ff7088]',
  },
  bnb: {
    symbol: 'BNB',
    name: 'BNB',
    Icon: BnbIcon,
    color: '#F3BA2F',
    chip: 'border-[#F3BA2F]/35 bg-[#F3BA2F]/[0.1] text-[#9a6b00] dark:text-[#f6cd63]',
  },
  sol: {
    symbol: 'SOL',
    name: 'Solana',
    Icon: SolIcon,
    color: '#9945FF',
    chip: 'border-[#9945FF]/25 bg-[#9945FF]/[0.08] text-[#7a2ee0] dark:text-[#c39bff]',
  },
  ton: {
    symbol: 'TON',
    name: 'Toncoin',
    Icon: TonIcon,
    color: '#0098EA',
    chip: 'border-[#0098EA]/25 bg-[#0098EA]/[0.08] text-[#0077b8] dark:text-[#6cc8f5]',
  },
  dai: {
    symbol: 'DAI',
    name: 'Dai',
    Icon: DaiIcon,
    color: '#F5AC37',
    chip: 'border-[#F5AC37]/30 bg-[#F5AC37]/[0.1] text-[#a86b07] dark:text-[#f8c573]',
  },
  ltc: {
    symbol: 'LTC',
    name: 'Litecoin',
    Icon: LtcIcon,
    color: '#345D9D',
    chip: 'border-[#345D9D]/30 bg-[#345D9D]/[0.08] text-[#2b4f86] dark:text-[#8eaee0]',
  },
  doge: {
    symbol: 'DOGE',
    name: 'Dogecoin',
    Icon: DogeIcon,
    color: '#C2A633',
    chip: 'border-[#C2A633]/30 bg-[#C2A633]/[0.1] text-[#8a7417] dark:text-[#dcc66a]',
  },
}

const ASSET_ALIASES: Record<string, string> = {
  tether: 'usdt',
  bitcoin: 'btc',
  ethereum: 'eth',
  tron: 'trx',
  litecoin: 'ltc',
  dogecoin: 'doge',
  toncoin: 'ton',
  solana: 'sol',
}

export interface NetworkMeta {
  id: string
  label: string
  color: string
  chip: string
}

const NETWORKS: Record<string, Omit<NetworkMeta, 'id'>> = {
  trc20: { label: 'TRC20', color: '#EF0027', chip: 'bg-[#EF0027]/10 text-[#c4001f] dark:text-[#ff7088]' },
  erc20: { label: 'ERC20', color: '#627EEA', chip: 'bg-[#627EEA]/12 text-[#4b63c9] dark:text-[#a3b3f5]' },
  bep20: { label: 'BEP20', color: '#F3BA2F', chip: 'bg-[#F3BA2F]/15 text-[#9a6b00] dark:text-[#f6cd63]' },
  arbitrum: { label: 'Arbitrum', color: '#28A0F0', chip: 'bg-[#28A0F0]/12 text-[#1677b8] dark:text-[#7cc6f7]' },
  polygon: { label: 'Polygon', color: '#8247E5', chip: 'bg-[#8247E5]/12 text-[#6a31c8] dark:text-[#b892f2]' },
  solana: { label: 'Solana', color: '#9945FF', chip: 'bg-[#9945FF]/12 text-[#7a2ee0] dark:text-[#c39bff]' },
  optimism: { label: 'Optimism', color: '#FF0420', chip: 'bg-[#FF0420]/10 text-[#d10019] dark:text-[#ff7685]' },
  base: { label: 'Base', color: '#0052FF', chip: 'bg-[#0052FF]/10 text-[#0042cc] dark:text-[#7aa2ff]' },
  ton: { label: 'TON', color: '#0098EA', chip: 'bg-[#0098EA]/12 text-[#0077b8] dark:text-[#6cc8f5]' },
  avalanche: { label: 'Avalanche', color: '#E84142', chip: 'bg-[#E84142]/10 text-[#c12e2f] dark:text-[#f28a8b]' },
  bitcoin: { label: 'Bitcoin', color: '#F7931A', chip: 'bg-[#F7931A]/12 text-[#b86a06] dark:text-[#fbb35f]' },
  lightning: { label: 'Lightning', color: '#792EE5', chip: 'bg-[#792EE5]/12 text-[#6122c0] dark:text-[#b78cf2]' },
}

const NETWORK_ALIASES: Record<string, string> = {
  tron: 'trc20',
  trx: 'trc20',
  trc: 'trc20',
  erc: 'erc20',
  eth: 'erc20',
  ethereum: 'erc20',
  mainnet: 'erc20',
  bep: 'bep20',
  bsc: 'bep20',
  bnb: 'bep20',
  bep2: 'bep20',
  arb: 'arbitrum',
  arbitrum_one: 'arbitrum',
  arbitrumone: 'arbitrum',
  matic: 'polygon',
  pol: 'polygon',
  sol: 'solana',
  spl: 'solana',
  op: 'optimism',
  avax: 'avalanche',
  avaxc: 'avalanche',
  'avax-c': 'avalanche',
  btc: 'bitcoin',
  ln: 'lightning',
}

function resolveNetwork(raw: string): NetworkMeta {
  const k = raw.toLowerCase()
  const id = NETWORKS[k] ? k : NETWORK_ALIASES[k] || k
  const meta = NETWORKS[id]
  if (meta) return { id, ...meta }
  return { id, label: raw.toUpperCase(), color: '#71717A', chip: 'bg-muted text-muted-foreground' }
}

function resolveAsset(raw: string): string | null {
  const k = raw.toLowerCase()
  if (ASSETS[k]) return k
  return ASSET_ALIASES[k] || null
}

// ---------------------------------------------------------------------------
// 解析
// ---------------------------------------------------------------------------

export type PaymentKind = 'fiat' | 'crypto' | 'unknown'

export interface PaymentMethodInfo {
  /** 原始值（未改大小写） */
  raw: string
  kind: PaymentKind
  /** 展示名：支付宝 / USDT / 原始值 */
  label: string
  /** 法币品牌 key 或加密币种 key（usdt / btc …），用于分组 */
  groupKey: string
  /** 加密货币所在网络 */
  network?: NetworkMeta
  /** 完整中文描述，用于 title / 下拉选项 */
  description: string
  color: string
  chip: string
  Icon: (p: IconProps) => ReactElement
}

const parseCache = new Map<string, PaymentMethodInfo>()

export function parsePaymentMethod(method: string | null | undefined): PaymentMethodInfo {
  const raw = (method || '').trim()
  const cached = parseCache.get(raw)
  if (cached) return cached
  const info = parseUncached(raw)
  parseCache.set(raw, info)
  return info
}

function parseUncached(raw: string): PaymentMethodInfo {
  const lower = raw.toLowerCase()
  if (!raw) {
    return {
      raw,
      kind: 'unknown',
      label: '未记录',
      groupKey: '',
      description: '未记录支付方式',
      color: '#71717A',
      chip: 'border-border bg-muted/40 text-muted-foreground',
      Icon: CardIcon,
    }
  }

  const brandKey = BRANDS[lower] ? lower : BRAND_ALIASES[lower]
  if (brandKey) {
    const b = BRANDS[brandKey]
    return { raw, kind: 'fiat', label: b.label, groupKey: brandKey, description: b.label, color: b.color, chip: b.chip, Icon: b.Icon }
  }

  // 加密货币：asset[.|-|_|:|/|空格]network，也兼容 network-asset 倒序
  const parts = lower.split(/[.\-_:/\s]+/).filter(Boolean)
  let assetKey = parts.length > 0 ? resolveAsset(parts[0]) : null
  let networkRaw = parts.length > 1 ? parts.slice(1).join('-') : ''
  if (!assetKey && parts.length > 1) {
    const tail = resolveAsset(parts[parts.length - 1])
    if (tail) {
      assetKey = tail
      networkRaw = parts.slice(0, -1).join('-')
    }
  }
  if (assetKey) {
    const a = ASSETS[assetKey]
    const network = networkRaw ? resolveNetwork(networkRaw) : undefined
    return {
      raw,
      kind: 'crypto',
      label: a.symbol,
      groupKey: assetKey,
      network,
      description: network ? `${a.symbol} · ${network.label}` : `${a.symbol}（${a.name}）`,
      color: a.color,
      chip: a.chip,
      Icon: a.Icon,
    }
  }

  return {
    raw,
    kind: 'unknown',
    label: raw,
    groupKey: lower,
    description: raw,
    color: '#71717A',
    chip: 'border-border bg-muted/40 text-foreground/80',
    Icon: CardIcon,
  }
}

/** 加密货币币种元数据（分组标题用） */
export function cryptoAssetMeta(groupKey: string) {
  const a = ASSETS[groupKey]
  return a ? { symbol: a.symbol, name: a.name, Icon: a.Icon, color: a.color } : null
}

/** 加密货币通用图标（「全部加密货币」等分组用） */
export const CryptoGroupIcon = GenericCoinIcon

// ---------------------------------------------------------------------------
// 展示组件
// ---------------------------------------------------------------------------

/** 单独的支付方式图标（支付宝 / 微信 / USDT …），加密货币带网络角标 */
export function PaymentIcon({ method, className }: { method: string; className?: string }) {
  const info = parsePaymentMethod(method)
  if (info.kind === 'crypto' && info.network) {
    return (
      <span className={cn('relative inline-flex shrink-0', className)}>
        <info.Icon className="h-full w-full" />
        <span
          className="absolute -bottom-0.5 -right-0.5 h-[42%] w-[42%] rounded-full ring-[1.5px] ring-card"
          style={{ backgroundColor: info.network.color }}
        />
      </span>
    )
  }
  return <info.Icon className={className} />
}

/** 网络标签：TRC20 / BEP20 / Arbitrum … */
export function NetworkTag({ network, className }: { network: NetworkMeta; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded px-1 py-px text-[10px] font-semibold leading-4 tracking-wide whitespace-nowrap',
        network.chip,
        className
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: network.color }} />
      {network.label}
    </span>
  )
}
