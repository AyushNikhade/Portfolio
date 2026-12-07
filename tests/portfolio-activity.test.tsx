// @vitest-environment jsdom
import { StrictMode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Footer from '../src/components/Footer'
import { usePortfolioActivity } from '../src/hooks/usePortfolioActivity'

function View({ projectId = null }: { projectId?: string | null }) {
  return <Footer activity={usePortfolioActivity(projectId)} />
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
const counts = { visitorId: 42, visitors: 52, approved: false, likes: 9 }
it('registers once in StrictMode, records the project, and confirms the heart before animating', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ confirm: true }))
    .mockResolvedValueOnce(Response.json(counts))
    .mockResolvedValueOnce(Response.json({ ...counts, likes: 10, approved: true, newlyApproved: true }))
  vi.stubGlobal('fetch', fetch)
  render(<StrictMode><View projectId="6" /></StrictMode>)
  await screen.findByText('You are visitor #42.')
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({ projectId: '6', confirm: true })
  fireEvent.click(screen.getByRole('button', { name: /Approve Vibe/ }))
  await screen.findByText('10 LIKES')
  expect(screen.getByText('+1')).toBeTruthy()
  expect(screen.getByRole('button', { name: /Vibe Approved/ }).hasAttribute('disabled')).toBe(true)
})
it('waits for a visible page and allows retry after service failure', async () => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  const fetch = vi.fn().mockRejectedValueOnce(Error()).mockResolvedValueOnce(Response.json(counts))
  vi.stubGlobal('fetch', fetch)
  render(<View />)
  await Promise.resolve()
  expect(fetch).not.toHaveBeenCalled()
  visibility.mockReturnValue('visible')
  fireEvent(document, new Event('visibilitychange'))
  fireEvent.click(await screen.findByRole('button', { name: /Retry visitor check/ }))
  await waitFor(() => expect(screen.getByText('9 LIKES')).toBeTruthy())
})
it('keeps an unsuccessful approval retryable without a false increment', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(counts))
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(Response.json(counts))
  vi.stubGlobal('fetch', fetch)
  render(<View />)
  fireEvent.click(await screen.findByRole('button', { name: /Approve Vibe 9 LIKES/ }))
  await screen.findByRole('button', { name: /Retry approval/ })
  expect(screen.queryByText('+1')).toBeNull()
})
