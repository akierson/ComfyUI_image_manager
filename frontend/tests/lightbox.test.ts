import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Lightbox from '../src/components/Lightbox.vue'
import { useLightbox } from '../src/lightbox'
import { readFileSync } from 'node:fs'
import { useSelection } from '../src/selection'

const NAV = [
  { uuid: 'a', name: 'a.png', rootUuid: 'ra' },
  { uuid: 'b', name: 'b.png', rootUuid: 'rb' },
  { uuid: 'c', name: 'c.png', rootUuid: 'rc' },
]
const META = {
  root_name: 'folder', generation: 1, created_at: '2024-01-02T00:00:00', filename: 'f/x.png',
  has_workflow: true, checkpoint: 'ck', steps: 20, positive_prompt: 'a <cat>', negative_prompt: 'blurry',
  loras: [{ name: 'l1', strength: 0.8 }], tags: ['cat'],
}

let fetchMock: ReturnType<typeof vi.fn>
const make = (props = {}) =>
  mount(Lightbox, {
    attachTo: document.body,
    props: { resolveImageSrc: async (u: string) => `blob:${u}`, ...props },
    global: { plugins: [PrimeVue] },
  })

beforeEach(() => {
  useLightbox().close()
  useSelection().clear()
  fetchMock = vi.fn(async () => ({ ok: true, json: async () => META }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('Lightbox open', () => {
  it('is hidden until opened, then shows the image and metadata', async () => {
    const w = make()
    expect(w.find('[data-testid="lightbox"]').exists()).toBe(false)
    useLightbox().open('b', 'b.png', 'rb', NAV)
    await flushPromises()
    expect(w.find('[data-testid="lightbox"]').exists()).toBe(true)
    expect(w.get('[data-testid="lightbox-img"]').attributes('src')).toBe('blob:b')
    expect(fetchMock).toHaveBeenCalledWith('/image-manager/api/metadata/b')
    expect(w.text()).toContain('folder')
    expect(w.text()).toContain('l1 @ 0.8')
    w.unmount()
  })

  it('deselects the shared selection when opened', async () => {
    const s = useSelection()
    s.add('x'); s.add('y')
    const w = make()
    useLightbox().open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    expect(s.count.value).toBe(0)
    w.unmount()
  })

  it('shows an error note when metadata fails to load', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) })
    const w = make()
    useLightbox().open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    expect(w.text()).toContain('Could not load metadata.')
    w.unmount()
  })
})

describe('Lightbox navigation', () => {
  it('next and previous move through the snapshot and clamp at the ends', async () => {
    const w = make()
    const lb = useLightbox()
    lb.open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    const prev = w.get('[data-testid="lb-prev"]')
    const next = w.get('[data-testid="lb-next"]')
    expect(prev.attributes('disabled')).toBeDefined()
    await next.trigger('click')
    await flushPromises()
    expect(lb.current.value?.uuid).toBe('b')
    await next.trigger('click')
    await flushPromises()
    expect(lb.current.value?.uuid).toBe('c')
    expect(w.get('[data-testid="lb-next"]').attributes('disabled')).toBeDefined()
    await next.trigger('click')
    expect(lb.current.value?.uuid).toBe('c')
    await prev.trigger('click')
    await flushPromises()
    expect(lb.current.value?.uuid).toBe('b')
    w.unmount()
  })

  it('arrow keys navigate only while open', async () => {
    const w = make()
    const lb = useLightbox()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(lb.current.value).toBeNull()
    lb.open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    await flushPromises()
    expect(lb.current.value?.uuid).toBe('b')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await flushPromises()
    expect(lb.current.value?.uuid).toBe('a')
    w.unmount()
  })

  it('ignores arrow keys typed into an input', async () => {
    const w = make()
    const lb = useLightbox()
    lb.open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    w.get('[data-testid="lb-tag-input"]').element.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    )
    expect(lb.current.value?.uuid).toBe('a')
    w.unmount()
  })
})

describe('Lightbox close', () => {
  it('Escape closes it and emits close', async () => {
    const w = make()
    useLightbox().open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(w.find('[data-testid="lightbox"]').exists()).toBe(false)
    expect(w.emitted('close')).toHaveLength(1)
    w.unmount()
  })

  it('backdrop click and the top-left X close it', async () => {
    const w = make()
    const lb = useLightbox()
    lb.open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    await w.get('[data-testid="lb-close-x"]').trigger('click')
    expect(lb.isOpen.value).toBe(false)
    lb.open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    await w.get('[data-testid="lightbox"]').trigger('click')
    expect(lb.isOpen.value).toBe(false)
    w.unmount()
  })
})

describe('Lightbox prompt copy', () => {
  it('copy buttons write the prompt to the clipboard and emit copied', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const w = make()
    useLightbox().open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    const btns = w.findAll('[data-testid="lb-copy"]')
    expect(btns).toHaveLength(2)
    await btns[0].trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('a <cat>')
    expect(w.emitted('copied')).toHaveLength(1)
    await btns[1].trigger('click')
    expect(writeText).toHaveBeenLastCalledWith('blurry')
    w.unmount()
  })

  it('has no copy button for LoRAs and none without prompts', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ...META, positive_prompt: '', negative_prompt: '' }) })
    const w = make()
    useLightbox().open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    expect(w.findAll('[data-testid="lb-copy"]')).toHaveLength(0)
    w.unmount()
  })
})

describe('Lightbox footer actions and tags', () => {
  it('emits lineage, fork and send with the current image', async () => {
    const w = make()
    useLightbox().open('b', 'b.png', 'rb', NAV)
    await flushPromises()
    await w.get('[data-testid="lb-lineage"]').trigger('click')
    expect(w.emitted('lineage')![0]).toEqual(['rb', 'b.png', 'b'])
    expect(useLightbox().isOpen.value).toBe(false)
    useLightbox().open('b', 'b.png', 'rb', NAV)
    await flushPromises()
    await w.get('[data-testid="lb-fork"]').trigger('click')
    expect(w.emitted('fork')![0]).toEqual(['b'])
    await w.get('[data-testid="lb-send"]').trigger('click')
    expect(w.emitted('send')![0]).toEqual(['b'])
    w.unmount()
  })

  it('adds and removes tags and emits tags-changed', async () => {
    const w = make()
    useLightbox().open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ tags: ['cat', 'dog'] }) })
    await w.get('[data-testid="lb-tag-input"]').setValue('dog')
    await w.get('[data-testid="lb-tag-add"]').trigger('click')
    await flushPromises()
    expect(fetchMock).toHaveBeenLastCalledWith('/image-manager/api/tags/a', expect.objectContaining({ method: 'PUT' }))
    expect(w.findAll('[data-testid="lb-tag-chip"]')).toHaveLength(2)
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ tags: ['dog'] }) })
    await w.get('[data-testid="lb-tag-remove"]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-testid="lb-tag-chip"]')).toHaveLength(1)
    expect(w.emitted('tags-changed')).toHaveLength(2)
    w.unmount()
  })

  it('clicking a tag label emits search-tag and closes', async () => {
    const w = make()
    useLightbox().open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    await w.get('[data-testid="lb-tag-label"]').trigger('click')
    expect(w.emitted('search-tag')![0]).toEqual(['cat'])
    expect(useLightbox().isOpen.value).toBe(false)
    w.unmount()
  })
})

describe('Lightbox themes', () => {
  const src = () => {
    const s = readFileSync('src/components/Lightbox.vue', 'utf8')
    return s.slice(s.indexOf('<style'))
  }
  it.each(['light', 'dark'])('defines theme variables for %s and renders', async (theme) => {
    document.documentElement.setAttribute('data-theme', theme)
    expect(src()).toContain(`[data-theme='${theme}']`)
    const w = make()
    useLightbox().open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    expect(w.find('.im-lb').exists()).toBe(true)
    w.unmount()
  })
  it('does not hardcode colors outside variable definitions', () => {
    const rules = src().split('}').filter((r) => !/--im-lb-[a-z-]+:/.test(r))
    for (const r of rules) expect(r).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
  })
})

describe('Lightbox close X (top-left)', () => {
  const open = async () => {
    const w = make()
    useLightbox().open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    return w
  }
  const css = (sel: string) => {
    const m = readFileSync('src/components/Lightbox.vue', 'utf8').match(new RegExp(sel.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}'))
    return m ? m[1] : ''
  }

  it('lives inside the image area with aria-label/title Close and an X glyph', async () => {
    const w = await open()
    const x = w.get('.im-lb-image-area [data-testid="lb-close-x"]')
    expect(x.attributes('aria-label')).toBe('Close')
    expect(x.attributes('title')).toBe('Close')
    expect(x.find('svg').exists()).toBe(true)
    expect(x.text()).not.toMatch(/[\u2715\u00d7]/)
    w.unmount()
  })

  it('closes the lightbox and emits close on click', async () => {
    const w = await open()
    await w.get('[data-testid="lb-close-x"]').trigger('click')
    expect(useLightbox().isOpen.value).toBe(false)
    expect(w.emitted('close')).toHaveLength(1)
    w.unmount()
  })

  it('has no footer Close button', async () => {
    const w = await open()
    expect(w.find('[data-testid="lb-close"]').exists()).toBe(false)
    expect(w.get('.im-lb-footer').text()).not.toMatch(/\bClose\b/)
    w.unmount()
  })

  it('is a 34px circle pinned top-left at 8px above the nav buttons', () => {
    const c = css('.im-lb-close')
    expect(c).toMatch(/position:\s*absolute/)
    expect(c).toMatch(/top:\s*8px/)
    expect(c).toMatch(/left:\s*8px/)
    expect(c).toMatch(/width:\s*34px/)
    expect(c).toMatch(/height:\s*34px/)
    expect(c).toMatch(/border-radius:\s*50%/)
    expect(c).toMatch(/z-index:\s*11/)
    expect(css('.im-lb-nav')).toMatch(/z-index:\s*10/)
  })

  it('takes its background from a theme variable defined for dark and light', () => {
    expect(css('.im-lb-close')).toMatch(/background:\s*var\(--im-lb-nav-bg\)/)
    const src = readFileSync('src/components/Lightbox.vue', 'utf8')
    expect(src).toMatch(/\[data-theme='dark'\][^}]*--im-lb-nav-bg:/)
    expect(src).toMatch(/\[data-theme='light'\][^}]*--im-lb-nav-bg:/)
  })
})

describe('Lightbox decode failure', () => {
  it('marks the image failed with a title when the resolver returns null', async () => {
    const w = make({ resolveImageSrc: async () => null })
    useLightbox().open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    const img = w.get('[data-testid="lightbox-img"]')
    expect(img.classes()).toContain('im-lb-failed')
    expect(img.attributes('title')).toBe('Failed to decode image')
    w.unmount()
  })
})

describe('Lightbox File section (reveal in file manager)', () => {
  const ABS = '/data/out/f/x.png'
  const open = async (meta: object = { ...META, abs_path: ABS }) => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => meta })
    const w = make()
    useLightbox().open('a', 'a.png', 'ra', NAV)
    await flushPromises()
    return w
  }
  const btn = (w: Awaited<ReturnType<typeof open>>) => w.get('[data-testid="lb-reveal"]')

  it('shows the absolute path in a File section after Lineage when abs_path is present', async () => {
    const w = await open()
    const sec = w.get('[data-testid="lb-file-section"]')
    expect(sec.find('.im-lb-title').text()).toBe('File')
    expect(sec.text()).toContain(ABS)
    const secs = w.findAll('.im-lb-section')
    expect(secs[1].element).toBe(sec.element)
    expect(secs[0].find('.im-lb-title').text()).toBe('Lineage')
    w.unmount()
  })

  it('omits the section and button when abs_path is missing', async () => {
    const w = await open(META)
    expect(w.find('[data-testid="lb-file-section"]').exists()).toBe(false)
    expect(w.find('[data-testid="lb-reveal"]').exists()).toBe(false)
    w.unmount()
  })

  it('has an icon-only button labelled Show in file manager', async () => {
    const w = await open()
    const b = btn(w)
    expect(b.attributes('aria-label')).toBe('Show in file manager')
    expect(b.attributes('title')).toBe('Show in file manager')
    expect(b.text()).toBe('')
    w.unmount()
  })

  it('POSTs to the reveal endpoint for the open image', async () => {
    const w = await open()
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    await btn(w).trigger('click')
    await flushPromises()
    expect(fetchMock).toHaveBeenLastCalledWith('/image-manager/api/reveal/a', { method: 'POST' })
    expect(w.emitted('reveal-failed')).toBeUndefined()
    w.unmount()
  })

  it('emits reveal-failed with the response message on a failed response', async () => {
    const w = await open()
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ message: 'No file manager found' }) })
    await btn(w).trigger('click')
    await flushPromises()
    expect(w.emitted('reveal-failed')![0]).toEqual(['No file manager found'])
    w.unmount()
  })

  it('falls back to a generic message when the failure body has none or is not JSON', async () => {
    const w = await open()
    fetchMock.mockResolvedValue({ ok: false, json: async () => { throw new Error('bad json') } })
    await btn(w).trigger('click')
    await flushPromises()
    expect(w.emitted('reveal-failed')![0]).toEqual(['Could not open the file manager'])
    w.unmount()
  })

  it('emits the generic message on a network error', async () => {
    const w = await open()
    fetchMock.mockRejectedValue(new Error('offline'))
    await btn(w).trigger('click')
    await flushPromises()
    expect(w.emitted('reveal-failed')![0]).toEqual(['Could not open the file manager'])
    w.unmount()
  })
})
