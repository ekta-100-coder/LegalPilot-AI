import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import PlaceholderPage from '../pages/PlaceholderPage'

describe('PlaceholderPage', () => {
  it('labels module as planned and does not present fake functionality', () => {
    render(<MemoryRouter><PlaceholderPage name="Judicial Intelligence" /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Judicial Intelligence' })).toBeInTheDocument()
    expect(screen.getByText(/Future module · Planned/)).toBeInTheDocument()
    expect(screen.getByText(/No legal generation or research logic is active/)).toBeInTheDocument()
  })
})
