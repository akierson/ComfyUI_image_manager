import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Lightbox from '../src/components/Lightbox.vue'
import { useLightbox } from '../src/lightbox'
import { useSelection } from '../src/selection'
import { readFileSync } from 'node:fs'

const NAV = [{ uuid: 'a', name: 'a.png', rootUuid: 'ra' }]
const META = {
  root_name: 'folder', generation: 1, created_at: '2024-01-02T00:00:00', filename: 'f/x.png',
  has_workflow: true, checkpoint: 'ck', steps: 20, positive_prompt: 'a', negative_prompt: 'b',
  loras: [], tags: ['cat'],
}

const open = async () => {
  const w = mount(Lightbox, {
    attachTo: document.body,
    props: { resolveImageSrc: async (u: string) => `blob:${u}` },
    global: { plugins: [PrimeVue] },
  })
  useLightbox().open('a', 'a.png', 'ra', NAV)
  await flushPromises()
  return w
}

beforeEach(() => {
  useLightbox().close()
  useSelection().clear()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => META })))
})
afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('Lightbox text actions use PrimeVue Button', () => {
  it('copy controls are outlined small buttons labelled Copy', async () => {
    const w = await open()
    for (const b of w.findAll('[data-testid="lb-copy"]')) {
      expect(b.classes()).toContain('p-button')
      expect(b.classes()).toContain('p-button-outlined')
      expect(b.classes()).toContain('p-button-sm')
      expect(b.text()).toBe('Copy')
      expect(b.find('svg, .pi-copy').exists()).toBe(true)
    }
    w.unmount()
  })

  it('tag remove is an icon-only round text button with title and aria-label', async () => {
    const w = await open()
    const b = w.get('[data-testid="lb-tag-remove"]')
    expect(b.classes()).toContain('p-button')
    expect(b.classes()).toContain('p-button-text')
    expect(b.classes()).toContain('p-button-rounded')
    expect(b.classes()).toContain('p-button-icon-only')
    expect(b.attributes('title')).toBe('Remove tag')
    expect(b.attributes('aria-label')).toBeTruthy()
    w.unmount()
  })

  it('+ Add is a small primary button with an icon', async () => {
    const w = await open()
    const b = w.get('[data-testid="lb-tag-add"]')
    expect(b.classes()).toContain('p-button')
    expect(b.classes()).toContain('p-button-sm')
    expect(b.classes()).not.toContain('p-button-secondary')
    expect(b.text()).toContain('Add')
    expect(b.find('svg, .pi-plus').exists()).toBe(true)
    w.unmount()
  })

  it('has no dead CSS for the replaced raw buttons', () => {
    const src = readFileSync('src/components/Lightbox.vue', 'utf8')
    expect(src).not.toContain('.im-lb-copy')
    expect(src).not.toContain('.im-lb-tag-remove')
    expect(src).not.toContain('.im-lb-tag-add button')
  })
})
