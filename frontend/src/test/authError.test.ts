import { describe, expect, it } from 'vitest'
import { presentLoginError } from '../authError'
import { InvalidAuthenticationResponseError } from '../authResponse'

describe('presentLoginError', () => {
  it('shows a credentials-safe message for rejected credentials without exposing server details', () => {
    const failure = presentLoginError({
      isAxiosError: true,
      response: { status: 401, data: { detail: 'database connection detail' } },
    })

    expect(failure.message).toMatch(/couldn’t sign you in/i)
    expect(failure.message).not.toContain('database connection detail')
    expect(failure.requiresVerification).toBe(false)
  })

  it('shows a connection message when no HTTP response was received', () => {
    const failure = presentLoginError({ isAxiosError: true })

    expect(failure.message).toMatch(/couldn’t connect/i)
  })

  it('reports backend failures without mislabeling them as invalid credentials', () => {
    const failure = presentLoginError({
      isAxiosError: true,
      response: { status: 500, data: { detail: 'sensitive database error' } },
    })

    expect(failure.message).toMatch(/temporarily unavailable/i)
    expect(failure.message).not.toContain('sensitive database error')
  })

  it('requires verification only for the backend verification response', () => {
    const failure = presentLoginError({
      isAxiosError: true,
      response: { status: 403, data: { detail: 'Email verification required' } },
    })

    expect(failure.requiresVerification).toBe(true)
    expect(failure.message).toMatch(/verify your email/i)
  })

  it('does not expose unexpected response or parsing errors', () => {
    const failure = presentLoginError(new InvalidAuthenticationResponseError())

    expect(failure.message).toMatch(/temporarily unavailable/i)
    expect(failure.message).not.toContain('Authentication service returned an invalid response')
  })
})
