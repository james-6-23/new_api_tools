import { lazy, type ComponentType } from 'react'

// 部署新版本后，旧标签页里的 index.html 仍引用旧的 chunk 文件名，
// 这些文件已不存在，切换到懒加载页面时 import() 会失败（白屏）。
// 检测到加载失败时自动刷新一次以拿到新的 index.html；
// 用 sessionStorage 记录刷新时间，短时间内再次失败就不再刷新，避免死循环。
const RELOAD_KEY = 'chunk-reload-at'
const RELOAD_WINDOW_MS = 10_000

export function reloadOnceForStaleChunk(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
    if (Date.now() - last < RELOAD_WINDOW_MS) return false
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    // sessionStorage 不可用时宁可不刷新，也不要陷入循环
    return false
  }
  window.location.reload()
  return true
}

export function lazyWithReload<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(() =>
    factory().catch((err: unknown) => {
      if (reloadOnceForStaleChunk()) {
        // 页面即将刷新，保持 Suspense 的加载态，不让错误冒泡
        return new Promise<{ default: T }>(() => {})
      }
      throw err
    })
  )
}

// Vite 预加载依赖（CSS / 共享 chunk）失败时会派发 vite:preloadError
export function installStaleChunkHandler() {
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadOnceForStaleChunk()) event.preventDefault()
  })
}
