import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RegisterPage from '../pages/RegisterPage'
import LoginPage from '../pages/LoginPage'

const { register } = vi.hoisted(() => ({ register: vi.fn() }))

vi.mock('../auth', () => ({
  useAuth: () => ({ register }),
}))

describe('RegisterPage', () => {
  beforeEach(() => {
    register.mockReset()
  })
  afterEach(() => {
    cleanup()
  })

  it('explains duplicate-email registration errors', async () => {
    register.mockRejectedValue({
      isAxiosError: true,
      response: { status: 409 },
    })
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Test User' } })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'exists@example.test' } })
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'valid-test-password' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'valid-test-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/already exists/)
    })
  })

  it('confirms successful registration after redirecting to sign in', async () => {
    register.mockResolvedValue(undefined)
    render(
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Test User' } })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'new@example.com' } })
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'valid-test-password' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'valid-test-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Account created/)
    })
  })

  it('rejects mismatched password confirmation without calling the API', async () => {
    render(<MemoryRouter><RegisterPage /></MemoryRouter>)

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Test User' } })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'new@example.com' } })
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'valid-test-password' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/passwords don’t match/i)
    expect(register).not.toHaveBeenCalled()
  })

  it('lets the user reveal and hide the password field', () => {
    render(<MemoryRouter><RegisterPage /></MemoryRouter>)
    const password = screen.getByLabelText(/^Password/)

    expect(password).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(screen.getByLabelText(/^Password/)).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(screen.getByLabelText(/^Password/)).toHaveAttribute('type', 'password')
  })
})
