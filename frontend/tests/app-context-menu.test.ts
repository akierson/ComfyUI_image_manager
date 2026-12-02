import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import App from '../src/App.vue'
import { useLightbox } from '../src/lightbox'

const ACTIONS: Array<[string, string]> = [
  ['Open', 'open'], ['Show in file manager', 'reveal'], ['Link selected to…', 'link'], ['Send to Comfy', 'send-to-comfy'],
  ['Fork chain', 'fork'], ['Unfork', 'unfork'], ['Move to folder', 'move'],
  ['Unlink parent', 'unlink-parent'], ['Delete', 'delete'], ['Copy UUID', 'copy-uuid'],
]

const mounted: Array<{ unmount: () => void }> = []
function setup() {
  useLightbox().close()
  const w = mount(App, { attachTo: document.body })
  mounted.push(w)
  const iframe = w.get('iframe').element as HTMLIFrameElement
  iframe.getBoundingClientRect = () => ({ left: 100, top: 50, right: 0, bottom: 0, width: 0, height: 0, x: 100, y: 50, toJSON: () => ({}) })
  const imCtxAction = vi.fn()
  Object.defineProperty(iframe, 'contentWindow', { value: { imCtxAction }, configurable: true })
  return { w, imCtxAction }
}
function post(data: Record<string, unknown>) {
  window.dispatchEvent(new MessageEvent('message', { origin: window.location.origin, data }))
}
const msg = { type: 'im:context-menu', uuid: 'u1', x: 10, y: 20, gridOnly: true, isForkedRoot: true, hasParent: true, light: false }
const menu = () => document.querySelector('[data-testid="context-menu"]') as HTMLElement | null
const items = () => [...document.querySelectorAll('[role="menuitem"]')] as HTMLElement[]

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
})

describe('shell context menu bridge', () => {
  it('opens the Vue ContextMenu at x,y plus the iframe offset and sets the theme', async () => {
    setup()
    expect(menu()).toBeNull()
    post({ ...msg, light: true })
    await flushPromises()
    expect(menu()).not.toBeNull()
    expect(menu()!.style.left).toBe('110px')
    expect(menu()!.style.top).toBe('70px')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it.each(ACTIONS)('choosing %s calls imCtxAction(%s, uuid) on the iframe window', async (label, action) => {
    const { imCtxAction } = setup()
    post(msg)
    await flushPromises()
    items().find((i) => i.textContent?.trim() === label)!.click()
    await flushPromises()
    expect(imCtxAction).toHaveBeenCalledWith(action, 'u1')
    expect(menu()).toBeNull()
  })

  it('hides grid-only items for a tree message', async () => {
    setup()
    post({ ...msg, gridOnly: false })
    await flushPromises()
    expect(items().map((i) => i.textContent?.trim())).toEqual(['Open', 'Show in file manager', 'Send to Comfy', 'Fork chain', 'Unfork', 'Unlink parent', 'Copy UUID'])
  })

  it('passes the disabled states through', async () => {
    setup()
    post({ ...msg, isForkedRoot: false, hasParent: false })
    await flushPromises()
    const byLabel = (l: string) => items().find((i) => i.textContent?.trim() === l)!
    expect(byLabel('Unfork').classList.contains('im-ctx-disabled')).toBe(true)
    expect(byLabel('Unlink parent').classList.contains('im-ctx-disabled')).toBe(true)
  })

  it('closes on im:context-menu-close, Escape, outside click and when the lightbox opens', async () => {
    setup()
    const reopen = async () => { post(msg); await flushPromises(); expect(menu()).not.toBeNull() }
    await reopen()
    post({ type: 'im:context-menu-close' })
    await flushPromises()
    expect(menu()).toBeNull()

    await reopen()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(menu()).toBeNull()

    await reopen()
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    expect(menu()).toBeNull()

    await reopen()
    post({ type: 'im:lightbox-open', uuid: 'u1', name: 'n.png', rootUuid: 'r', nav: [] })
    await flushPromises()
    expect(menu()).toBeNull()
  })

  it('sets the theme from lightbox-open, and leaves it alone when light is absent', async () => {
    setup()
    post({ type: 'im:lightbox-open', uuid: 'u1', name: 'n.png', rootUuid: 'r', nav: [], light: true })
    await flushPromises()
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    post({ ...msg, light: undefined })
    await flushPromises()
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it('ignores context-menu messages from other origins', async () => {
    setup()
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.example', data: msg }))
    await flushPromises()
    expect(menu()).toBeNull()
  })
})
