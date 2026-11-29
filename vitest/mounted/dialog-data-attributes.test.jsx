// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import Dialog from '../../src/ui/Dialog.jsx'
import ConsentDialog from '../../src/ui/ConsentDialog.jsx'
import { PublishDialog } from '../../src/ui/Publish.jsx'
import { pickDataAttributes } from '../../src/ui/data-attributes.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

/** @type {HTMLDivElement | null} */
let container = null
/** @type {import('react-dom/client').Root | null} */
let root = null

afterEach(async () => {
  if (root) {
    await act(async () => root?.unmount())
    root = null
  }
  if (container) {
    container.remove()
    container = null
  }
})

/**
 * Mount one dialog element in jsdom and return `document.body` after React settles.
 * @param {import('react').ReactElement} element
 * @returns {Promise<HTMLElement>}
 */
async function mount(element) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root?.render(element)
  })
  return document.body
}

const forbiddenProps = (onClick) => ({
  'data-feedback-mask': 'transcript-content',
  'data-': 'empty-suffix',
  'data-count': 3,
  className: 'injected-panel',
  style: { color: 'red' },
  id: 'hijacked-id',
  'aria-label': 'hijacked-label',
  role: 'presentation',
  tabIndex: 0,
  onClick,
})

describe('pickDataAttributes', () => {
  it('keeps only own data-* string attributes', () => {
    expect(pickDataAttributes(undefined)).toEqual({})
    expect(pickDataAttributes(null)).toEqual({})
    expect(pickDataAttributes(['data-feedback-mask'])).toEqual({})
    expect(pickDataAttributes({
      'data-feedback-mask': 'transcript-content',
      'data-flag': '',
      'data-': 'empty',
      'data-count': 42,
      className: 'x',
      style: { color: 'red' },
      onClick: () => {},
    })).toEqual({
      'data-feedback-mask': 'transcript-content',
      'data-flag': '',
    })
  })
})

describe('Dialog, PublishDialog, and ConsentDialog panelProps', () => {
  it('forwards data-* attributes onto the portaled Dialog panel only', async () => {
    const body = await mount(
      <Dialog
        open
        onClose={() => {}}
        title="Session details"
        footer={<button type="button">done</button>}
        panelProps={{ 'data-feedback-mask': 'transcript-content', 'data-surface': 'dialog' }}
      >
        <p>Private transcript content</p>
      </Dialog>,
    )
    const panel = body.querySelector('[role="dialog"]')
    const overlay = body.querySelector('.dlg-overlay')
    const scrim = body.querySelector('.scrim')
    expect(panel).not.toBeNull()
    expect(panel?.getAttribute('data-feedback-mask')).toBe('transcript-content')
    expect(panel?.getAttribute('data-surface')).toBe('dialog')
    expect(overlay?.getAttribute('data-feedback-mask')).toBeNull()
    expect(scrim?.getAttribute('data-feedback-mask')).toBeNull()
  })

  it('drops non-data props from Dialog panelProps', async () => {
    const onClick = vi.fn()
    const body = await mount(
      <Dialog
        open
        onClose={() => {}}
        title="Session details"
        panelProps={forbiddenProps(onClick)}
      >
        <p>Body</p>
      </Dialog>,
    )
    const panel = body.querySelector('[role="dialog"]')
    expect(panel).not.toBeNull()
    expect(panel?.getAttribute('data-feedback-mask')).toBe('transcript-content')
    expect(panel?.classList.contains('injected-panel')).toBe(false)
    expect(panel?.getAttribute('style')).toBeNull()
    expect(panel?.getAttribute('id')).toBeNull()
    expect(panel?.getAttribute('aria-label')).toBeNull()
    expect(panel?.getAttribute('tabindex')).toBe('-1')
    expect(panel?.getAttribute('data-')).toBeNull()
    expect(panel?.getAttribute('data-count')).toBeNull()
    await act(async () => {
      panel?.click()
    })
    expect(onClick).not.toHaveBeenCalled()
  })

  it('forwards data-* attributes through PublishDialog to Dialog and strips non-data props', async () => {
    const onClick = vi.fn()
    const body = await mount(
      <PublishDialog
        open
        onClose={() => {}}
        title="Recorded session"
        state="ready"
        scan={{ matches: [] }}
        access={[{ id: 'acme', name: 'Acme Platform', members: 12 }]}
        onPublish={() => {}}
        panelProps={forbiddenProps(onClick)}
      />,
    )
    const panel = body.querySelector('.pub-dialog[role="dialog"]')
    expect(panel).not.toBeNull()
    expect(panel?.getAttribute('data-feedback-mask')).toBe('transcript-content')
    expect(panel?.classList.contains('injected-panel')).toBe(false)
    expect(panel?.getAttribute('style')).toBeNull()
    expect(panel?.getAttribute('data-count')).toBeNull()
    await act(async () => {
      panel?.click()
    })
    expect(onClick).not.toHaveBeenCalled()
  })

  it('applies data-* attributes to the ConsentDialog panel only and strips non-data props', async () => {
    const onClick = vi.fn()
    const body = await mount(
      <ConsentDialog
        open
        title="Join collective"
        onCancel={() => {}}
        onConfirm={() => {}}
        panelProps={forbiddenProps(onClick)}
      />,
    )
    const panel = body.querySelector('.cns-dialog[role="dialog"]')
    const overlay = body.querySelector('.cns-overlay')
    const scrim = body.querySelector('.cns-scrim')
    expect(panel).not.toBeNull()
    expect(panel?.getAttribute('data-feedback-mask')).toBe('transcript-content')
    expect(panel?.classList.contains('injected-panel')).toBe(false)
    expect(panel?.getAttribute('style')).toBeNull()
    expect(panel?.getAttribute('id')).toBeNull()
    expect(panel?.getAttribute('data-count')).toBeNull()
    expect(overlay?.getAttribute('data-feedback-mask')).toBeNull()
    expect(scrim?.getAttribute('data-feedback-mask')).toBeNull()
    await act(async () => {
      panel?.click()
    })
    expect(onClick).not.toHaveBeenCalled()
  })
})
