import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('../api', () => ({ api: { get, post }, setAccessToken: vi.fn() }))

describe('protected routes', () => {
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

  it('redirects an unauthenticated user from documents to sign in', async () => {
    const queryClient = new QueryClient()
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/documents']}><App /></MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByRole('heading', { name: 'Sign in to your workspace' })).toBeInTheDocument()
  })
})
