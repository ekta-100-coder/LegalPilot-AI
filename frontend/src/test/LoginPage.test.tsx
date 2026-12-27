import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginPage from '../pages/LoginPage'

const { login, loginWithGoogle } = vi.hoisted(() => ({ login: vi.fn(), loginWithGoogle: vi.fn() }))

vi.mock('../auth', () => ({
  useAuth: () => ({
    login,
    loginWithGoogle,
    user: null,
    isLoading: false,
    capabilities: {
      google_sign_in_enabled: false,
      google_client_id: null,
      email_verification_enabled: false,
      password_reset_enabled: false,
    },
  }),
}))

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<h1>Workspace</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('LoginPage', () => {
  beforeEach(() => login.mockReset())
  afterEach(cleanup)

  it('submits credentials and continues to the workspace', async () => {
    login.mockResolvedValue(undefined)
    renderLogin()

    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'lawyer@example.test' } })
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'valid-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('heading', { name: 'Workspace' })).toBeInTheDocument()
    expect(login).toHaveBeenCalledWith('lawyer@example.test', 'valid-password')
  })

  it('shows a loading state while authentication is pending', async () => {
    let resolveLogin!: () => void
    login.mockReturnValue(new Promise<void>((resolve) => { resolveLogin = resolve }))
    renderLogin()

    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'lawyer@example.test' } })
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'valid-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(screen.getByRole('button', { name: 'Signing in…' })).toBeDisabled()
    await act(async () => { resolveLogin() })
    expect(await screen.findByRole('heading', { name: 'Workspace' })).toBeInTheDocument()
  })

  it('clearly marks Google sign-in unavailable when the backend has no OAuth client configured', () => {
    renderLogin()

    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeDisabled()
    expect(screen.getByText(/Google sign-in isn’t configured/)).toBeInTheDocument()
  })
})
