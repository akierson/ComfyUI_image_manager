import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import App from '../src/App.vue'

const source = readFileSync(resolve(process.cwd(), 'src/App.vue'), 'utf8')
const style = source.slice(source.indexOf('<style'))

describe('app shell', () => {
  it('renders and embeds the legacy page', () => {
    const w = mount(App)
    expect(w.find('[data-testid="im-shell"]').exists()).toBe(true)
    expect(w.find('iframe').attributes('src')).toBe('/image-manager/legacy')
  })

  it.each(['light', 'dark'])('renders under the %s theme attribute', (theme) => {
    document.documentElement.setAttribute('data-theme', theme)
    const w = mount(App, { attachTo: document.body })
    expect(w.find('.im-shell').exists()).toBe(true)
    expect(style).toContain(`[data-theme='${theme}']`)
    w.unmount()
  })

  it('declares colors only as theme variables, never hardcoded elsewhere', () => {
    const rules = style.split('}').filter((r) => !/--im-shell-(bg|text):/.test(r))
    for (const rule of rules) {
      expect(rule).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
    }
  })
})

describe('lightbox bridge', () => {
  it('opens the Vue lightbox when the legacy page posts im:lightbox-open', async () => {
    const { useLightbox } = await import('../src/lightbox')
    useLightbox().close()
    const w = mount(App, { attachTo: document.body })
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: window.location.origin,
        data: { type: 'im:lightbox-open', uuid: 'u1', name: 'n.png', rootUuid: 'r1', nav: [{ uuid: 'u1', name: 'n.png' }], light: true },
      }),
    )
    expect(useLightbox().current.value?.uuid).toBe('u1')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    window.dispatchEvent(new MessageEvent('message', { origin: window.location.origin, data: { type: 'im:lightbox-close' } }))
    expect(useLightbox().isOpen.value).toBe(false)
    w.unmount()
  })

  it('ignores messages from other origins', async () => {
    const { useLightbox } = await import('../src/lightbox')
    useLightbox().close()
    const w = mount(App, { attachTo: document.body })
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.example', data: { type: 'im:lightbox-open', uuid: 'x', name: 'x' } }))
    expect(useLightbox().isOpen.value).toBe(false)
    w.unmount()
  })
})

describe('reveal error toast bridge', () => {
  it('shows reveal failures through the legacy showToast as an error', async () => {
    const { useLightbox } = await import('../src/lightbox')
    const w = mount(App, { attachTo: document.body })
    const showToast = vi.fn()
    ;(w.get('iframe').element as HTMLIFrameElement).contentWindow!.showToast = showToast
    useLightbox().open('a', 'a.png', 'ra', [{ uuid: 'a', name: 'a.png', rootUuid: 'ra' }])
    vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? { ok: false, json: async () => ({ message: 'nope' }) }
        : { ok: true, json: async () => ({ abs_path: '/x/a.png' }) }))
    await flushPromises()
    await w.get('[data-testid="lb-reveal"]').trigger('click')
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('nope', true)
    useLightbox().close()
    vi.unstubAllGlobals()
    w.unmount()
  })
})
