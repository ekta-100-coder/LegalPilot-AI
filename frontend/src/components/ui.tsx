import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'
import Icon from './Icons'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }

export function Button({ variant = 'primary', className = '', ...props }: ButtonProps) {
  return <button className={`button button-${variant} ${className}`} {...props} />
}

export function PageHeader({ eyebrow, title, description, actions }: {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="page-header">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </div>
  )
}

export function EmptyState({ icon = 'file', title, description, action }: {
  icon?: 'file' | 'search' | 'bookmark' | 'history' | 'chart'
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon name={icon} size={22} /></span>
      <strong>{title}</strong>
      <p>{description}</p>
      {action}
    </div>
  )
}

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase()
  const variant = normalized === 'completed' ? 'success' : normalized === 'failed' ? 'error' : 'processing'
  const label = normalized === 'completed' ? 'Ready' : normalized === 'failed' ? 'Failed' : normalized === 'processing' ? 'Processing' : 'Uploaded'
  return <span className={`status-badge status-${variant}`}><span />{label}</span>
}

export function Notice({ kind, children }: { kind: 'error' | 'success' | 'info'; children: ReactNode }) {
  return <div className={`notice notice-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>
}

export function Toast({ kind, message, onDismiss }: {
  kind: 'success' | 'error'
  message: string
  onDismiss: () => void
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 4500)
    return () => window.clearTimeout(timer)
  }, [message, onDismiss])

  return (
    <div className={`toast toast-${kind}`} role={kind === 'error' ? 'alert' : 'status'} aria-live="polite">
      <span className="toast-indicator"><Icon name={kind === 'success' ? 'check' : 'alert'} size={16} /></span>
      <span>{message}</span>
      <button type="button" className="toast-dismiss" onClick={onDismiss} aria-label="Dismiss notification"><Icon name="close" size={15} /></button>
    </div>
  )
}

export function ConfirmDialog({ title, description, confirmLabel = 'Confirm', pending = false, onConfirm, onCancel }: {
  title: string
  description: string
  confirmLabel?: string
  pending?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !pending) onCancel()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onCancel, pending])

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !pending) onCancel() }}>
      <section className="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-description">
        <span className="confirm-icon"><Icon name="trash" /></span>
        <h2 id="confirm-dialog-title">{title}</h2>
        <p id="confirm-dialog-description">{description}</p>
        <div className="confirm-actions"><Button variant="secondary" onClick={onCancel} disabled={pending}>Cancel</Button><Button variant="danger" onClick={onConfirm} disabled={pending}>{pending ? 'Deleting…' : confirmLabel}</Button></div>
      </section>
    </div>
  )
}
