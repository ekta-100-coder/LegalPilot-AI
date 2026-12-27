import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError, AxiosHeaders, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '../auth'
import { api, setAccessToken } from '../api'
import LoginPage from '../pages/LoginPage'

type RequestRecord = {
  url: string
  method: string
  data: unknown
  authorization: string | undefined
}

function makeResponse(
  config: InternalAxiosRequestConfig,
  data: unknown,
  status = 200,
): AxiosResponse {
  return {
    data,
    status,
    statusText: status === 200 ? 'OK' : 'Unauthorized',
    headers: new AxiosHeaders(),
    config,
  }
}

function AuthProbe() {
  const { login, user, isLoading } = useAuth()
  return (
    <>
      <p>{isLoading ? 'Loading session' : 'Ready'}</p>
      <button type="button" onClick={() => void login('user@example.test', 'valid-password').catch(() => undefined)}>
        Sign in
      </button>
      <output>{user?.email || 'Signed out'}</output>
    </>
  )
}

describe('AuthProvider login contract', () => {
  const originalAdapter = api.defaults.adapter
  let requests: RequestRecord[]
  let loginMode: 'success' | 'unauthorized' | 'network' | 'server-error' | 'invalid-response'
  const queryClients: QueryClient[] = []

  beforeEach(() => {
    requests = []
    loginMode = 'success'
    setAccessToken(null)
    const adapter: AxiosAdapter = async (config) => {
      const data = typeof config.data === 'string' ? JSON.parse(config.data) : config.data
      requests.push({
        url: config.url || '',
        method: (config.method || '').toLowerCase(),
        data,
        authorization: config.headers.get('Authorization')?.toString(),
      })

      if (config.url === '/auth/capabilities') {
        return makeResponse(config, {
          google_sign_in_enabled: false,
          google_client_id: null,
          email_verification_enabled: false,
          password_reset_enabled: false,
        })
      }
      if (config.url === '/auth/refresh') {
        throw new AxiosError(
          'Refresh session missing',
          'ERR_BAD_REQUEST',
          config,
          undefined,
          makeResponse(config, { detail: 'Refresh session missing' }, 401),
        )
      }
      if (config.url === '/auth/login') {
        if (loginMode === 'unauthorized') {
          throw new AxiosError(
            'Request failed with status code 401',
            'ERR_BAD_REQUEST',
            config,
            undefined,
            makeResponse(config, { detail: 'database connection detail' }, 401),
          )
        }
        if (loginMode === 'network') {
          throw new AxiosError('Network Error', 'ERR_NETWORK', config)
        }
        if (loginMode === 'server-error') {
          throw new AxiosError(
            'Request failed with status code 500',
            'ERR_BAD_RESPONSE',
            config,
            undefined,
            makeResponse(config, { detail: 'sensitive database error' }, 500),
          )
        }
        if (loginMode === 'invalid-response') {
          return makeResponse(config, {})
        }
        return makeResponse(config, { access_token: 'test-access-token' })
      }
      if (config.url === '/auth/me') {
        return makeResponse(config, {
          id: 'user-id',
          email: 'user@example.test',
          full_name: 'Test User',
          role: 'user',
          is_active: true,
          email_verified: true,
          created_at: '2026-01-01T00:00:00Z',
        })
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`)
    }
    api.defaults.adapter = adapter
  })

  afterEach(() => {
    cleanup()
    queryClients.splice(0).forEach((queryClient) => queryClient.clear())
    api.defaults.adapter = originalAdapter
    setAccessToken(null)
  })

  function renderLoginPage() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    queryClients.push(queryClient)
    return render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/login']}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/dashboard" element={<h1>Workspace</h1>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )
  }

  function submitLogin() {
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'user@example.test' } })
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'valid-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  }

  it('sends POST /auth/login with the backend schema and uses the returned token', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider><AuthProbe /></AuthProvider>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Ready')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('user@example.test')).toBeInTheDocument()
    const loginRequest = requests.find((request) => request.url === '/auth/login')
    expect(loginRequest).toEqual({
      url: '/auth/login',
      method: 'post',
      data: { email: 'user@example.test', password: 'valid-password' },
      authorization: undefined,
    })
    expect(requests.find((request) => request.url === '/auth/me')?.authorization).toBe('Bearer test-access-token')
    queryClient.clear()
  })

  it('shows a safe message for incorrect credentials', async () => {
    loginMode = 'unauthorized'
    renderLoginPage()
    await screen.findByRole('button', { name: 'Sign in' })
    submitLogin()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/couldn’t sign you in/i)
    expect(alert).not.toHaveTextContent('database connection detail')
  })

  it('shows a connection message when the backend cannot be reached', async () => {
    loginMode = 'network'
    renderLoginPage()
    await screen.findByRole('button', { name: 'Sign in' })
    submitLogin()

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn’t connect/i)
  })

  it('shows a service error for backend 500 responses', async () => {
    loginMode = 'server-error'
    renderLoginPage()
    await screen.findByRole('button', { name: 'Sign in' })
    submitLogin()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/temporarily unavailable/i)
    expect(alert).not.toHaveTextContent('sensitive database error')
  })

  it('rejects a malformed login response without requesting the user profile', async () => {
    loginMode = 'invalid-response'
    renderLoginPage()
    await screen.findByRole('button', { name: 'Sign in' })
    submitLogin()

    expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable/i)
    expect(requests.some((request) => request.url === '/auth/me')).toBe(false)
  })
})
