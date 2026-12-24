import { useEffect, useRef, useState } from 'react'

type GoogleCredentialResponse = { credential: string }
type GoogleIdentity = {
  accounts: {
    id: {
      initialize: (options: {
        client_id: string
        callback: (response: GoogleCredentialResponse) => void
        auto_select: boolean
        cancel_on_tap_outside: boolean
      }) => void
      renderButton: (container: HTMLElement, options: {
        theme: 'outline'
        size: 'large'
        text: 'continue_with'
        shape: 'rectangular'
        width: number
      }) => void
    }
  }
}

declare global {
  interface Window {
    google?: GoogleIdentity
  }
}

export default function GoogleSignInButton({ clientId, isChecking, onCredential }: {
  clientId: string | null
  isChecking: boolean
  onCredential: (credential: string) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const credentialHandler = useRef(onCredential)
  const [scriptFailed, setScriptFailed] = useState(false)
  credentialHandler.current = onCredential

  useEffect(() => {
    if (!clientId || !container.current) return
    let active = true
    const handleScriptError = () => {
      if (active) setScriptFailed(true)
    }
    const renderGoogleButton = () => {
      if (!active || !container.current || !window.google) return
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => {
          if (response.credential) credentialHandler.current(response.credential)
        },
        auto_select: false,
        cancel_on_tap_outside: true,
      })
      window.google.accounts.id.renderButton(container.current, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        width: Math.min(container.current.clientWidth || 360, 360),
      })
    }
    let script = document.getElementById('google-identity-services') as HTMLScriptElement | null
    if (window.google) {
      renderGoogleButton()
    } else {
      if (!script) {
        script = document.createElement('script')
        script.id = 'google-identity-services'
        script.src = 'https://accounts.google.com/gsi/client'
        script.async = true
        script.defer = true
        document.head.appendChild(script)
      }
      script.addEventListener('load', renderGoogleButton)
      script.addEventListener('error', handleScriptError, { once: true })
    }
    return () => {
      active = false
      script?.removeEventListener('load', renderGoogleButton)
      script?.removeEventListener('error', handleScriptError)
    }
  }, [clientId])

  if (isChecking) return <div className="google-config-message" role="status">Checking available sign-in options…</div>
  if (!clientId) {
    return (
      <div className="google-signin-unavailable">
        <button type="button" className="google-button" disabled>Continue with Google</button>
        <small>Google sign-in isn’t configured. Use your email and password.</small>
      </div>
    )
  }
  if (scriptFailed) {
    return <div className="google-config-message" role="status">Google sign-in couldn’t load. Use your email and password instead.</div>
  }
  return <div ref={container} className="google-button-container" aria-label="Continue with Google" />
}
