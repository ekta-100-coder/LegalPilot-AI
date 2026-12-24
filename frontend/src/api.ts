import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'

type TokenResponse = { access_token: string }
type RetriableRequest = InternalAxiosRequestConfig & { _authRetry?: boolean }

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1',
  withCredentials: true,
  timeout: 15000,
})

let accessToken: string | null = null

export function setAccessToken(token: string | null) {
  accessToken = token
}

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
  return config
})

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const request = error.config as RetriableRequest | undefined
  const url = request?.url || ''
  const authEndpoint = /\/auth\/(login|register|refresh|google|logout|password-reset|email-verification)/.test(url)

  if (error.response?.status !== 401 || !request || request._authRetry || authEndpoint) {
    return Promise.reject(error)
  }

  request._authRetry = true
  try {
    const response = await axios.post<TokenResponse>(
      `${api.defaults.baseURL?.replace(/\/$/, '')}/auth/refresh`,
      {},
      { withCredentials: true, timeout: 15000 },
    )
    setAccessToken(response.data.access_token)
    request.headers.Authorization = `Bearer ${response.data.access_token}`
    return await api(request)
  } catch {
    setAccessToken(null)
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('legalpilot:auth-expired'))
    return Promise.reject(error)
  }
})
