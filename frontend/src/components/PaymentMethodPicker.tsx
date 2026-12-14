import { useMemo, type ReactNode } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Check, ChevronDown, CreditCard, X } from 'lucide-react'
import { cn } from '../lib/utils'
import {
  CryptoGroupIcon,
  NetworkTag,
  PaymentIcon,
  cryptoAssetMeta,
  parsePaymentMethod,
  type PaymentMethodInfo,
} from './paymentIcons'

/**
 * 带品牌图标的支付方式筛选器。
 *
 * value 为逗号分隔的原始 payment_method 列表（后端按 IN 查询）。
 * 加密货币按币种分组，可一键选「全部 USDT」「全部加密货币」。
 */

interface PickerOption {
  id: string
  methods: string[]
  /** 触发器与筛选标签上显示的名称 */
  label: string
  /** 下拉项内显示的名称（缺省同 label） */
  menuLabel?: string
  icon: ReactNode
  /** 下拉项右侧附加内容（网络标签、原始值等） */
  extra?: ReactNode
  indent?: boolean
}

interface PickerSection {
  title: string
  options: PickerOption[]
}

const sameSet = (a: string[], b: string[]) => {
  if (a.length !== b.length) return false
  const s = new Set(a)
  return b.every((x) => s.has(x))
}

export function splitMethods(value: string) {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

function buildSections(methods: string[], groupCrypto: boolean): PickerSection[] {
  const infos = methods.filter(Boolean).map((m) => parsePaymentMethod(m))
  const fiat = infos.filter((i) => i.kind !== 'crypto').sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'))
  const crypto = infos.filter((i) => i.kind === 'crypto')

  const rawTag = (info: PaymentMethodInfo) =>
    info.label.toLowerCase() !== info.raw.toLowerCase() ? (
      <span className="ml-auto pl-3 font-mono text-[10px] text-muted-foreground/70">{info.raw}</span>
    ) : null

  const sections: PickerSection[] = []
  if (fiat.length > 0) {
    sections.push({
      title: groupCrypto && crypto.length > 0 ? '法币支付' : '',
      options: fiat.map((info) => ({
        id: `m:${info.raw}`,
        methods: [info.raw],
        label: info.label,
        icon: <PaymentIcon method={info.raw} className="h-4 w-4" />,
        extra: rawTag(info),
      })),
    })
  }

  if (crypto.length > 0) {
    const groups = new Map<string, PaymentMethodInfo[]>()
    for (const info of crypto) {
      const list = groups.get(info.groupKey) || []
      list.push(info)
      groups.set(info.groupKey, list)
    }
    const options: PickerOption[] = []
    if (groupCrypto && groups.size > 1) {
      options.push({
        id: 'g:crypto',
        methods: crypto.map((i) => i.raw),
        label: '全部加密货币',
        icon: <CryptoGroupIcon className="h-4 w-4" />,
        extra: <span className="ml-auto pl-3 text-[10px] text-muted-foreground">{crypto.length} 种</span>,
      })
    }
    for (const [key, list] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const meta = cryptoAssetMeta(key)
      const sorted = list.sort((a, b) => (a.network?.label || '').localeCompare(b.network?.label || ''))
      if (groupCrypto && sorted.length > 1 && meta) {
        options.push({
          id: `g:${key}`,
          methods: sorted.map((i) => i.raw),
          label: `全部 ${meta.symbol}`,
          icon: <meta.Icon className="h-4 w-4" />,
          extra: <span className="ml-auto pl-3 text-[10px] text-muted-foreground">{sorted.length} 个网络</span>,
        })
      }
      for (const info of sorted) {
        options.push({
          id: `m:${info.raw}`,
          methods: [info.raw],
          label: info.description,
          menuLabel: info.label,
          icon: <PaymentIcon method={info.raw} className="h-4 w-4" />,
          extra: (
            <span className="ml-auto flex items-center gap-1.5 pl-3">
              {info.network ? (
                <NetworkTag network={info.network} />
              ) : (
                <span className="text-[10px] text-muted-foreground">未标注网络</span>
              )}
            </span>
          ),
          indent: groupCrypto && sorted.length > 1,
        })
      }
    }
    sections.push({ title: groupCrypto && fiat.length > 0 ? '加密货币' : '', options })
  }
  return sections
}

/** 根据当前 value 求展示名（筛选标签用） */
export function describeMethodFilter(value: string, methods: string[], groupCrypto = true) {
  const selected = splitMethods(value)
  if (selected.length === 0) return ''
  for (const section of buildSections(methods, groupCrypto)) {
    for (const opt of section.options) {
      if (sameSet(opt.methods, selected)) return opt.label
    }
  }
  if (selected.length === 1) return parsePaymentMethod(selected[0]).description
  return `${selected.length} 种支付方式`
}

export function PaymentMethodPicker({
  value,
  onChange,
  options,
  placeholder,
  groupCrypto = true,
  className,
}: {
  value: string
  onChange: (value: string) => void
  options: string[]
  placeholder: string
  /** 加密货币按币种分组并提供组选项（payment_provider 不支持多值时关闭） */
  groupCrypto?: boolean
  className?: string
}) {
  const sections = useMemo(() => buildSections(options, groupCrypto), [options, groupCrypto])
  const selected = useMemo(() => splitMethods(value), [value])
  const current = useMemo(() => {
    if (selected.length === 0) return null
    for (const s of sections) for (const o of s.options) if (sameSet(o.methods, selected)) return o
    return null
  }, [sections, selected])

  const triggerLabel = current
    ? current.label
    : selected.length === 1
      ? parsePaymentMethod(selected[0]).description
      : selected.length > 1
        ? `${selected.length} 种支付方式`
        : placeholder
  const triggerIcon = current ? (
    current.icon
  ) : selected.length === 1 ? (
    <PaymentIcon method={selected[0]} className="h-4 w-4" />
  ) : (
    <CreditCard className="h-3.5 w-3.5 text-muted-foreground" />
  )

  return (
    <DropdownMenu.Root modal={false}>
      <div className={cn('relative inline-flex', className)}>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className={cn(
              'group inline-flex h-8 w-full items-center gap-1.5 rounded-md border border-input bg-background pl-2 pr-7 text-xs shadow-sm transition-colors',
              'hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring data-[state=open]:border-primary/50',
              selected.length > 0 && 'border-primary/40 bg-primary/[0.04]'
            )}
          >
            <span className="flex h-4 w-4 items-center justify-center shrink-0">{triggerIcon}</span>
            <span className={cn('truncate', selected.length === 0 && 'text-muted-foreground')}>{triggerLabel}</span>
          </button>
        </DropdownMenu.Trigger>
        {selected.length > 0 ? (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="清除支付方式筛选"
            title="清除"
          >
            <X className="h-3 w-3" />
          </button>
        ) : (
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        )}
      </div>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          className="z-[9999] min-w-[var(--radix-dropdown-menu-trigger-width)] w-max max-w-[320px] max-h-[min(420px,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg animate-in fade-in-0 zoom-in-95"
        >
          <PickerItem
            active={selected.length === 0}
            onSelect={() => onChange('')}
            icon={<CreditCard className="h-3.5 w-3.5 text-muted-foreground" />}
          >
            {placeholder}
          </PickerItem>
          {sections.map((section, idx) => (
            <div key={section.title || idx}>
              <DropdownMenu.Separator className="my-1 h-px bg-border" />
              {section.title && (
                <DropdownMenu.Label className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                  {section.title}
                </DropdownMenu.Label>
              )}
              {section.options.map((opt) => (
                <PickerItem
                  key={opt.id}
                  active={current?.id === opt.id}
                  onSelect={() => onChange(opt.methods.join(','))}
                  icon={opt.icon}
                  indent={opt.indent}
                  extra={opt.extra}
                >
                  {opt.menuLabel ?? opt.label}
                </PickerItem>
              ))}
            </div>
          ))}
          {options.length === 0 && (
            <div className="px-2 py-3 text-center text-xs text-muted-foreground">暂无可选项</div>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

function PickerItem({
  active,
  onSelect,
  icon,
  extra,
  indent,
  children,
}: {
  active: boolean
  onSelect: () => void
  icon: ReactNode
  extra?: ReactNode
  indent?: boolean
  children: ReactNode
}) {
  return (
    <DropdownMenu.Item
      onSelect={onSelect}
      className={cn(
        'relative flex cursor-pointer select-none items-center gap-2 rounded-md py-1.5 pr-7 text-xs outline-none transition-colors',
        'data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground',
        indent ? 'pl-7' : 'pl-2',
        active && 'bg-primary/[0.07] font-medium text-foreground'
      )}
    >
      <span className="flex h-4 w-4 items-center justify-center shrink-0">{icon}</span>
      <span className="whitespace-nowrap">{children}</span>
      {extra}
      {active && <Check className="absolute right-2 h-3.5 w-3.5 text-primary" />}
    </DropdownMenu.Item>
  )
}
