import React, { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { UserAnalysisDialog } from '../components/UserAnalysisDialog'
import { TokenAnalysisDialog } from '../components/TokenAnalysisDialog'
import { IPQuickPeekSheet } from '../components/IPQuickPeekSheet'

interface InspectorContextValue {
  inspectUser: (userId: number, username?: string) => void
  inspectToken: (tokenId: number, tokenName?: string) => void
  inspectIP: (ip: string) => void
  closeAllInspectors: () => void
}

const InspectorContext = createContext<InspectorContextValue | undefined>(undefined)

export function InspectorProvider({ children }: { children: React.ReactNode }) {
  const [userTarget, setUserTarget] = useState<{ open: boolean; userId: number; username: string }>({
    open: false,
    userId: 0,
    username: '',
  })
  const [tokenTarget, setTokenTarget] = useState<{ open: boolean; tokenId: number; tokenName: string }>({
    open: false,
    tokenId: 0,
    tokenName: '',
  })
  const [ipTarget, setIpTarget] = useState<{ open: boolean; ip: string }>({
    open: false,
    ip: '',
  })

  const inspectUser = useCallback((userId: number, username?: string) => {
    if (!userId || userId <= 0) return
    setTokenTarget((prev) => (prev.open ? { ...prev, open: false } : prev))
    setIpTarget((prev) => (prev.open ? { ...prev, open: false } : prev))
    setUserTarget({
      open: true,
      userId,
      username: username || `用户 #${userId}`,
    })
  }, [])

  const inspectToken = useCallback((tokenId: number, tokenName?: string) => {
    if (!tokenId || tokenId <= 0) return
    setUserTarget((prev) => (prev.open ? { ...prev, open: false } : prev))
    setIpTarget((prev) => (prev.open ? { ...prev, open: false } : prev))
    setTokenTarget({
      open: true,
      tokenId,
      tokenName: tokenName || `#${tokenId}`,
    })
  }, [])

  const inspectIP = useCallback((ip: string) => {
    const trimmed = ip.trim()
    if (!trimmed) return
    setUserTarget((prev) => (prev.open ? { ...prev, open: false } : prev))
    setTokenTarget((prev) => (prev.open ? { ...prev, open: false } : prev))
    setIpTarget({
      open: true,
      ip: trimmed,
    })
  }, [])

  const closeAllInspectors = useCallback(() => {
    setUserTarget((prev) => ({ ...prev, open: false }))
    setTokenTarget((prev) => ({ ...prev, open: false }))
    setIpTarget((prev) => ({ ...prev, open: false }))
  }, [])

  const value = useMemo<InspectorContextValue>(
    () => ({
      inspectUser,
      inspectToken,
      inspectIP,
      closeAllInspectors,
    }),
    [inspectUser, inspectToken, inspectIP, closeAllInspectors]
  )

  return (
    <InspectorContext.Provider value={value}>
      {children}

      {userTarget.userId > 0 && (
        <UserAnalysisDialog
          open={userTarget.open}
          onOpenChange={(open) => setUserTarget((prev) => ({ ...prev, open }))}
          userId={userTarget.userId}
          username={userTarget.username}
          source="user_management"
          initialWindow="24h"
          showRecentLogs
        />
      )}

      {tokenTarget.tokenId > 0 && (
        <TokenAnalysisDialog
          open={tokenTarget.open}
          onOpenChange={(open) => setTokenTarget((prev) => ({ ...prev, open }))}
          tokenId={tokenTarget.tokenId}
          tokenName={tokenTarget.tokenName}
          onOpenUser={(uid, uname) => inspectUser(uid, uname)}
        />
      )}

      {ipTarget.ip && (
        <IPQuickPeekSheet
          open={ipTarget.open}
          onOpenChange={(open) => setIpTarget((prev) => ({ ...prev, open }))}
          ip={ipTarget.ip}
          onOpenUser={(uid, uname) => inspectUser(uid, uname)}
          onOpenToken={(tid, tname) => inspectToken(tid, tname)}
        />
      )}
    </InspectorContext.Provider>
  )
}

export function useInspector() {
  const ctx = useContext(InspectorContext)
  if (!ctx) throw new Error('useInspector must be used within an InspectorProvider')
  return ctx
}
