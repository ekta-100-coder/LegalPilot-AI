import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, setAccessToken } from './api'
import { readAccessToken } from './authResponse'

export type User = { id: string; email: string; full_name: string; role: string; created_at?: string; email_verified?: boolean }
export type AuthCapabilities = {
  google_sign_in_enabled: boolean
  google_client_id: string | null
  email_verification_enabled: boolean
  password_reset_enabled: boolean
}

type AuthContextValue = {
  user: User | null
  isLoading: boolean
  capabilities: AuthCapabilities
  login: (email: string, password: string) => Promise<void>
  loginWithGoogle: (credential: string) => Promise<void>
  register: (fullName: string, email: string, password: string) => Promise<void>
  updateProfile: (fullName: string) => Promise<void>
  logout: () => Promise<void>
}

const unavailableCapabilities: AuthCapabilities = {
  google_sign_in_enabled: false,
  google_client_id: null,
  email_verification_enabled: false,
  password_reset_enabled: false,
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [capabilities, setCapabilities] = useState(unavailableCapabilities)

  useEffect(() => {
    let active = true
    const clearSession = () => {
      setAccessToken(null)
      setUser(null)
      queryClient.clear()
    }
    const handleExpiredSession = () => clearSession()
    window.addEventListener('legalpilot:auth-expired', handleExpiredSession)

    async function restoreSession() {
      const capabilitiesRequest = api.get<AuthCapabilities>('/auth/capabilities')
        .then((response) => response.data)
        .catch(() => unavailableCapabilities)
      try {
        const token = await api.post<unknown>('/auth/refresh')
        setAccessToken(readAccessToken(token.data))
        const profile = await api.get<User>('/auth/me')
        if (active) setUser(profile.data)
      } catch {
        setAccessToken(null)
        if (active) setUser(null)
      } finally {
        const available = await capabilitiesRequest
        if (active) {
          setCapabilities(available)
          setIsLoading(false)
        }
      }
    }

    void restoreSession()
    return () => {
      active = false
      window.removeEventListener('legalpilot:auth-expired', handleExpiredSession)
    }
  }, [queryClient])

  async function setAuthenticatedUser(token: string) {
    setAccessToken(token)
    try {
      const profile = await api.get<User>('/auth/me')
      setUser(profile.data)
    } catch (error) {
      setAccessToken(null)
      setUser(null)
      queryClient.clear()
      throw error
    }
  }

  async function login(email: string, password: string) {
    const response = await api.post<unknown>('/auth/login', { email, password })
    await setAuthenticatedUser(readAccessToken(response.data))
  }

  async function loginWithGoogle(credential: string) {
    const response = await api.post<unknown>('/auth/google', { credential })
    await setAuthenticatedUser(readAccessToken(response.data))
  }

  async function register(fullName: string, email: string, password: string) {
    await api.post('/auth/register', { full_name: fullName, email, password })
  }

  async function updateProfile(fullName: string) {
    const response = await api.patch<User>('/users/me', { full_name: fullName })
    setUser(response.data)
  }

  async function logout() {
    try {
      await api.post('/auth/logout')
    } finally {
      setAccessToken(null)
      setUser(null)
      queryClient.clear()
    }
  }

  return (
    <AuthContext.Provider value={{ user, isLoading, capabilities, login, loginWithGoogle, register, updateProfile, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
