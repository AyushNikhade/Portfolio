import { useEffect, useState } from 'react'

interface Counts {
  visitorId: number
  visitors: number
  likes: number
  approved: boolean
}

async function post(action: string, data: object) {
  const response = await fetch('/api/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(data),
  })
  if (!response.ok) throw new Error('Activity unavailable')
  return response.json()
}

async function visit(projectId: string | null): Promise<Counts> {
  const referrerDomain = document.referrer ? new URL(document.referrer).hostname : null
  const data = { projectId, referrerDomain }
  const register = async () => {
    const first = await post('visit', data)
    return first.confirm ? post('visit', { ...data, confirm: true }) : first
  }
  // Two freshly opened tabs must finish the first cookie handshake in order.
  return navigator.locks ? navigator.locks.request('portfolio-visit', register) : register()
}

export function usePortfolioActivity(projectId: string | null) {
  const [counts, setCounts] = useState<Counts | null>(null)
  const [visitFailed, setVisitFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [approvalState, setApprovalState] = useState<'idle' | 'saving' | 'failed'>('idle')

  useEffect(() => {
    let active = true
    let started = false
    const record = async () => {
      if (!active || started || document.visibilityState !== 'visible') return
      started = true
      setVisitFailed(false)
      try {
        const next = await visit(projectId)
        if (active) setCounts(previous => previous?.visitorId === next.visitorId
          ? { ...next, approved: previous.approved || next.approved, likes: Math.max(previous.likes, next.likes) }
          : next)
      } catch {
        if (active) setVisitFailed(true)
      }
    }
    // StrictMode's first effect is cleaned up before this microtask.
    queueMicrotask(record)
    document.addEventListener('visibilitychange', record)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', record)
    }
  }, [projectId, attempt])

  const approve = async () => {
    if (!counts || counts.approved || approvalState === 'saving') return false
    setApprovalState('saving')
    try {
      const next = await post('approve', {})
      setCounts(next)
      setApprovalState('idle')
      return next.newlyApproved === true
    } catch {
      setApprovalState('failed')
      setAttempt(value => value + 1)
      return false
    }
  }
  return { counts, visitFailed, retry: () => setAttempt(value => value + 1), approvalState, approve }
}
