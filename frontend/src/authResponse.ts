export class InvalidAuthenticationResponseError extends Error {
  constructor() {
    super('Authentication service returned an invalid response')
    this.name = 'InvalidAuthenticationResponseError'
  }
}

export function readAccessToken(payload: unknown): string {
  if (
    typeof payload !== 'object'
    || payload === null
    || !('access_token' in payload)
    || typeof payload.access_token !== 'string'
    || payload.access_token.trim() === ''
  ) {
    throw new InvalidAuthenticationResponseError()
  }
  return payload.access_token
}
