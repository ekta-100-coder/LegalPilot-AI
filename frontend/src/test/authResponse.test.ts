import { describe, expect, it } from 'vitest'
import { InvalidAuthenticationResponseError, readAccessToken } from '../authResponse'

describe('readAccessToken', () => {
  it('accepts a non-empty access token string', () => {
    expect(readAccessToken({ access_token: 'valid-token' })).toBe('valid-token')
  })

  it.each([
    undefined,
    null,
    {},
    { access_token: '' },
    { access_token: '   ' },
    { access_token: 123 },
  ])('rejects an invalid authentication response', (payload) => {
    expect(() => readAccessToken(payload)).toThrow(InvalidAuthenticationResponseError)
  })
})
