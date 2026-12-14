import type { CSSProperties, ReactNode } from 'react'
import { cn } from '../lib/utils'

/**
 * 模型品牌图标（LobeHub Icons，MIT，https://github.com/lobehub/lobe-icons）。
 *
 * 使用 @lobehub/icons-static-svg 的静态 SVG（?raw 打包进产物，离线可用），
 * 不引入 @lobehub/icons —— 后者 peer 依赖 @lobehub/ui + antd，体积过大。
 *
 * - 彩色图标（*-color.svg）：<img> 渲染，自带配色。
 * - 单色图标：CSS mask + currentColor 渲染，自动跟随文字颜色 / 深浅主题。
 * - 未识别的模型：首字母小方块兜底，保证所有模型前都有图标、列对齐。
 */

import ai21 from '@lobehub/icons-static-svg/icons/ai21.svg?raw'
import baichuan from '@lobehub/icons-static-svg/icons/baichuan-color.svg?raw'
import bytedance from '@lobehub/icons-static-svg/icons/bytedance-color.svg?raw'
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg?raw'
import cohere from '@lobehub/icons-static-svg/icons/cohere-color.svg?raw'
import deepseek from '@lobehub/icons-static-svg/icons/deepseek-color.svg?raw'
import doubao from '@lobehub/icons-static-svg/icons/doubao-color.svg?raw'
import flux from '@lobehub/icons-static-svg/icons/flux.svg?raw'
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg?raw'
import gemma from '@lobehub/icons-static-svg/icons/gemma-color.svg?raw'
import google from '@lobehub/icons-static-svg/icons/google-color.svg?raw'
import grok from '@lobehub/icons-static-svg/icons/grok.svg?raw'
import hailuo from '@lobehub/icons-static-svg/icons/hailuo-color.svg?raw'
import hunyuan from '@lobehub/icons-static-svg/icons/hunyuan-color.svg?raw'
import internlm from '@lobehub/icons-static-svg/icons/internlm-color.svg?raw'
import jimeng from '@lobehub/icons-static-svg/icons/jimeng-color.svg?raw'
import kimi from '@lobehub/icons-static-svg/icons/kimi-color.svg?raw'
import kling from '@lobehub/icons-static-svg/icons/kling-color.svg?raw'
import luma from '@lobehub/icons-static-svg/icons/luma-color.svg?raw'
import meta from '@lobehub/icons-static-svg/icons/meta-color.svg?raw'
import microsoft from '@lobehub/icons-static-svg/icons/microsoft-color.svg?raw'
import midjourney from '@lobehub/icons-static-svg/icons/midjourney.svg?raw'
import minimax from '@lobehub/icons-static-svg/icons/minimax-color.svg?raw'
import mistral from '@lobehub/icons-static-svg/icons/mistral-color.svg?raw'
import moonshot from '@lobehub/icons-static-svg/icons/moonshot.svg?raw'
import nova from '@lobehub/icons-static-svg/icons/nova-color.svg?raw'
import nvidia from '@lobehub/icons-static-svg/icons/nvidia-color.svg?raw'
import openai from '@lobehub/icons-static-svg/icons/openai.svg?raw'
import perplexity from '@lobehub/icons-static-svg/icons/perplexity-color.svg?raw'
import qwen from '@lobehub/icons-static-svg/icons/qwen-color.svg?raw'
import runway from '@lobehub/icons-static-svg/icons/runway.svg?raw'
import sora from '@lobehub/icons-static-svg/icons/sora-color.svg?raw'
import spark from '@lobehub/icons-static-svg/icons/spark-color.svg?raw'
import stability from '@lobehub/icons-static-svg/icons/stability-color.svg?raw'
import stepfun from '@lobehub/icons-static-svg/icons/stepfun-color.svg?raw'
import suno from '@lobehub/icons-static-svg/icons/suno.svg?raw'
import vidu from '@lobehub/icons-static-svg/icons/vidu-color.svg?raw'
import wenxin from '@lobehub/icons-static-svg/icons/wenxin-color.svg?raw'
import yi from '@lobehub/icons-static-svg/icons/yi-color.svg?raw'
import zhipu from '@lobehub/icons-static-svg/icons/zhipu-color.svg?raw'

export interface ModelBrand {
  key: string
  label: string
  svg: string
  /** 单色图标（fill=currentColor），需按主题着色 */
  mono: boolean
}

function brand(key: string, label: string, svg: string): ModelBrand {
  return { key, label, svg, mono: svg.includes('currentColor') }
}

const B = {
  openai: brand('openai', 'OpenAI', openai),
  sora: brand('sora', 'Sora', sora),
  claude: brand('claude', 'Claude', claude),
  gemini: brand('gemini', 'Gemini', gemini),
  gemma: brand('gemma', 'Gemma', gemma),
  google: brand('google', 'Google', google),
  deepseek: brand('deepseek', 'DeepSeek', deepseek),
  qwen: brand('qwen', 'Qwen', qwen),
  zhipu: brand('zhipu', '智谱', zhipu),
  kimi: brand('kimi', 'Kimi', kimi),
  moonshot: brand('moonshot', 'Moonshot', moonshot),
  doubao: brand('doubao', '豆包', doubao),
  bytedance: brand('bytedance', 'ByteDance', bytedance),
  jimeng: brand('jimeng', '即梦', jimeng),
  grok: brand('grok', 'Grok', grok),
  meta: brand('meta', 'Meta', meta),
  mistral: brand('mistral', 'Mistral', mistral),
  yi: brand('yi', '零一万物', yi),
  minimax: brand('minimax', 'MiniMax', minimax),
  hailuo: brand('hailuo', '海螺', hailuo),
  hunyuan: brand('hunyuan', '混元', hunyuan),
  wenxin: brand('wenxin', '文心', wenxin),
  spark: brand('spark', '星火', spark),
  baichuan: brand('baichuan', '百川', baichuan),
  stepfun: brand('stepfun', '阶跃星辰', stepfun),
  internlm: brand('internlm', 'InternLM', internlm),
  cohere: brand('cohere', 'Cohere', cohere),
  perplexity: brand('perplexity', 'Perplexity', perplexity),
  microsoft: brand('microsoft', 'Microsoft', microsoft),
  nova: brand('nova', 'Amazon Nova', nova),
  nvidia: brand('nvidia', 'NVIDIA', nvidia),
  ai21: brand('ai21', 'AI21', ai21),
  midjourney: brand('midjourney', 'Midjourney', midjourney),
  suno: brand('suno', 'Suno', suno),
  flux: brand('flux', 'FLUX', flux),
  stability: brand('stability', 'Stability', stability),
  kling: brand('kling', '可灵', kling),
  luma: brand('luma', 'Luma', luma),
  runway: brand('runway', 'Runway', runway),
  vidu: brand('vidu', 'Vidu', vidu),
} as const

// 顺序敏感：更具体的规则放前面（如 sora 在 openai 前、gemma 在 google 前）。
const RULES: Array<[RegExp, ModelBrand]> = [
  [/claude|anthropic/, B.claude],
  [/^sora/, B.sora],
  [/gpt|chatgpt|^o\d(\b|-|$)|dall-?e|whisper|^tts-|text-embedding|davinci|babbage|codex|moderation|openai/, B.openai],
  [/gemini/, B.gemini],
  [/gemma/, B.gemma],
  [/imagen|^veo|palm|learnlm|google/, B.google],
  [/deepseek/, B.deepseek],
  [/qwen|qwq|qvq|tongyi|wanx|^wan\d/, B.qwen],
  [/glm|cogview|cogvideo|codegeex|zhipu|charglm/, B.zhipu],
  [/kimi/, B.kimi],
  [/moonshot/, B.moonshot],
  [/doubao/, B.doubao],
  [/jimeng/, B.jimeng],
  [/seedream|seedance|seededit|^seed-|bytedance/, B.bytedance],
  [/grok|xai/, B.grok],
  [/llama|^meta-/, B.meta],
  [/mistral|mixtral|codestral|magistral|devstral|pixtral|ministral/, B.mistral],
  [/^yi-|01-ai/, B.yi],
  [/hailuo/, B.hailuo],
  [/minimax|abab/, B.minimax],
  [/hunyuan/, B.hunyuan],
  [/ernie|wenxin/, B.wenxin],
  [/spark|^generalv/, B.spark],
  [/baichuan/, B.baichuan],
  [/^step-|stepfun/, B.stepfun],
  [/internlm|intern-s/, B.internlm],
  [/^command|cohere|^aya|^embed-(english|multilingual)|^rerank-/, B.cohere],
  [/sonar|perplexity|pplx/, B.perplexity],
  [/^phi-|wizardlm|microsoft/, B.microsoft],
  [/^nova-|amazon/, B.nova],
  [/nemotron|nvidia/, B.nvidia],
  [/jamba|ai21/, B.ai21],
  [/midjourney|^mj[_-]|niji/, B.midjourney],
  [/suno|chirp/, B.suno],
  [/flux/, B.flux],
  [/stable-?diffusion|sdxl|^sd3|stability/, B.stability],
  [/kling/, B.kling],
  [/luma|^ray-/, B.luma],
  [/runway|^gen-?[34]/, B.runway],
  [/vidu/, B.vidu],
]

const brandCache = new Map<string, ModelBrand | null>()

function matchSegment(seg: string): ModelBrand | null {
  for (const [re, b] of RULES) if (re.test(seg)) return b
  return null
}

/** 按模型名识别品牌；支持 `vendor/model`、`[前缀]model` 等常见写法。 */
export function resolveModelBrand(model: string | null | undefined): ModelBrand | null {
  const raw = (model || '').trim().toLowerCase()
  if (!raw) return null
  const cached = brandCache.get(raw)
  if (cached !== undefined) return cached
  // 优先匹配最后一段（openrouter/anthropic/claude-x → claude-x），再回退整串匹配
  const last = raw.split('/').pop()!.replace(/^\[[^\]]*\]\s*/, '')
  const result = matchSegment(last) ?? matchSegment(raw)
  brandCache.set(raw, result)
  return result
}

const dataUrlCache = new Map<string, string>()

function svgDataUrl(svg: string, tint?: string): string {
  const key = tint ? `${tint}|${svg}` : svg
  let url = dataUrlCache.get(key)
  if (!url) {
    const body = tint ? svg.replace(/currentColor/g, tint) : svg
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(body)}`
    dataUrlCache.set(key, url)
  }
  return url
}

/**
 * 给 ECharts 等无法使用 currentColor 的场景提供图片地址。
 * 单色图标会被染成 `monoColor`；未识别模型返回 null。
 */
export function getModelIconUrl(model: string | null | undefined, monoColor = '#64748b'): string | null {
  const b = resolveModelBrand(model)
  if (!b) return null
  return svgDataUrl(b.svg, b.mono ? monoColor : undefined)
}

interface ModelIconProps {
  model: string | null | undefined
  className?: string
}

/** 模型品牌图标，默认 16px；尺寸用 className 的 h-/w- 控制。 */
export function ModelIcon({ model, className }: ModelIconProps) {
  const b = resolveModelBrand(model)
  const base = 'inline-block h-4 w-4 shrink-0 align-middle'

  if (!b) {
    const ch = (model || '?').trim().replace(/^.*\//, '').charAt(0).toUpperCase() || '?'
    return (
      <span
        aria-hidden="true"
        className={cn(
          base,
          'rounded-[4px] bg-muted text-muted-foreground text-[9px] font-semibold leading-4 text-center select-none',
          className
        )}
      >
        {ch}
      </span>
    )
  }

  if (b.mono) {
    const url = `url("${svgDataUrl(b.svg)}")`
    const style: CSSProperties = {
      backgroundColor: 'currentColor',
      maskImage: url,
      WebkitMaskImage: url,
      maskSize: 'contain',
      WebkitMaskSize: 'contain',
      maskRepeat: 'no-repeat',
      WebkitMaskRepeat: 'no-repeat',
      maskPosition: 'center',
      WebkitMaskPosition: 'center',
    }
    return (
      <span
        role="img"
        aria-label={b.label}
        title={b.label}
        className={cn(base, 'text-foreground/85', className)}
        style={style}
      />
    )
  }

  return (
    <img
      src={svgDataUrl(b.svg)}
      alt={b.label}
      title={b.label}
      draggable={false}
      className={cn(base, 'object-contain', className)}
    />
  )
}

interface ModelNameProps {
  model: string | null | undefined
  className?: string
  iconClassName?: string
  textClassName?: string
  /** 模型名为空时显示的文本 */
  fallback?: ReactNode
  title?: string
}

/** 图标 + 模型名（自动截断），用于表格、列表、徽标等所有展示模型名的地方。 */
export function ModelName({
  model,
  className,
  iconClassName,
  textClassName,
  fallback = '-',
  title,
}: ModelNameProps) {
  if (!model) return <span className={className}>{fallback}</span>
  return (
    <span className={cn('inline-flex items-center gap-1.5 min-w-0 max-w-full', className)} title={title ?? model}>
      <ModelIcon model={model} className={iconClassName} />
      <span className={cn('truncate', textClassName)}>{model}</span>
    </span>
  )
}
