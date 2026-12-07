// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../src/App'

vi.mock('../src/components/Navbar', () => ({ default: () => null }))
vi.mock('../src/components/SiteLoader', () => ({ default: () => null }))
vi.mock('../src/pages/Hero', () => ({ default: () => null }))
vi.mock('../src/pages/Skillsection', () => ({ default: () => null }))
vi.mock('../src/pages/Contact', () => ({ default: () => null }))
vi.mock('../src/pages/AboutUs', () => ({ default: () => null }))
vi.mock('../src/pages/Experience', () => ({ default: () => null }))
vi.mock('../src/pages/Projects', () => ({ default: () => null }))
vi.mock('../src/pages/ProjectDetails', () => ({ default: () => null }))

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
it.each(['/project/6', '/#/project/6'])('tracks direct entry at %s before the footer mounts', async entry => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const projects: (string | null)[] = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    projects.push(JSON.parse(String(init.body)).projectId)
    return Response.json({ visitorId: 1, visitors: 1, likes: 0, approved: false })
  })
  history.replaceState(null, '', entry)
  render(<App />)
  await waitFor(() => expect(projects).toEqual(['6']))
  history.pushState(null, '', '/#projects')
  fireEvent(window, new Event('popstate'))
  await waitFor(() => expect(projects).toEqual(['6', null]))
})
