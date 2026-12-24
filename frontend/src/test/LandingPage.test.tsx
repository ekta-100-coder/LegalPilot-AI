import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('../api', () => ({ api: { get, post }, setAccessToken: vi.fn() }))

function renderApp() {
  const queryClient = new QueryClient()
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}><App /></MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('landing page navigation', () => {
  beforeEach(() => {
    localStorage.clear()
    get.mockResolvedValue({ data: {
      google_sign_in_enabled: false,
      google_client_id: null,
      email_verification_enabled: false,
      password_reset_enabled: false,
    } })
    post.mockRejectedValue(new Error('No refresh session'))
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
  })

  it('opens the existing registration page from Get Started', async () => {
    renderApp()

    fireEvent.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Get Started' }))

    expect(await screen.findByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
  })

  it('opens the existing login page from Sign In', async () => {
    renderApp()

    fireEvent.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Sign In' }))

    expect(await screen.findByRole('heading', { name: 'Sign in to your workspace' })).toBeInTheDocument()
  })
})
