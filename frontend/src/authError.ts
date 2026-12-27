import axios from 'axios'
import { InvalidAuthenticationResponseError } from './authResponse'

export type LoginErrorPresentation = {
  message: string
  requiresVerification: boolean
}

export function presentLoginError(error: unknown): LoginErrorPresentation {
  if (error instanceof InvalidAuthenticationResponseError) {
    return {
      message: 'Sign-in is temporarily unavailable. Please try again later.',
      requiresVerification: false,
    }
  }

  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return {
        message: 'We couldn’t connect to LegalPilot. Check your connection and try again.',
        requiresVerification: false,
      }
    }

    if (error.response.status === 403 && error.response.data?.detail === 'Email verification required') {
      return {
        message: 'Verify your email address before signing in.',
        requiresVerification: true,
      }
    }

    if (error.response.status >= 500) {
      return {
        message: 'Sign-in is temporarily unavailable. Please try again later.',
        requiresVerification: false,
      }
    }
  }

  return {
    message: 'We couldn’t sign you in with those details. Check your email and password.',
    requiresVerification: false,
  }
}
