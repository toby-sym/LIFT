import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppShell, type Page } from '../components/AppShell'

function renderAppShell(version?: string, page: Page = 'today') {
  return render(
    <AppShell
      page={page}
      email="test@example.test"
      hasActive={false}
      busy={false}
      onNavigate={vi.fn()}
      onNew={vi.fn()}
      onSignOut={vi.fn()}
      overlays={null}
      version={version}
    >
      <div>Page content</div>
    </AppShell>,
  )
}

describe('application version label', () => {
  it('shows Development by default', () => {
    renderAppShell()

    expect(screen.getByLabelText('Application version').textContent).toBe(
      'Development',
    )
  })

  it('shows the supplied release version', () => {
    renderAppShell('1.0.0')

    expect(screen.getByLabelText('Application version').textContent).toBe(
      '1.0.0',
    )
  })
})

describe('focused training data pages', () => {
  it.each(['progress', 'review'] as const)('hides the unrelated New routine action on %s', page => {
    renderAppShell(undefined, page)

    expect(screen.queryByRole('button', { name: /New routine/ })).toBeNull()
  })
})
