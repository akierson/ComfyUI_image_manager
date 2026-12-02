import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ContextMenu from '../src/components/ContextMenu.vue'

const base = { open: true, x: 10, y: 20, uuid: 'u1', isForkedRoot: true, hasParent: true }
const mounted: Array<{ unmount: () => void }> = []
function make(props: Partial<typeof base> = {}) {
  const w = mount(ContextMenu, { props: { ...base, ...props }, attachTo: document.body })
  mounted.push(w)
  return w
}
afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
})

const labels = (w: ReturnType<typeof make>) => w.findAll('[role="menuitem"]').map((i) => i.text())

describe('ContextMenu', () => {
  it('opens at the given position with the legacy items in order', () => {
    const w = make()
    const menu = w.get('[data-testid="context-menu"]')
    expect(menu.attributes('style')).toContain('left: 10px')
    expect(menu.attributes('style')).toContain('top: 20px')
    expect(labels(w)).toEqual([
      'Open', 'Show in file manager', 'Link selected to…', 'Send to Comfy', 'Fork chain', 'Unfork',
      'Move to folder', 'Unlink parent', 'Copy UUID', 'Delete',
    ])
  })

  it('puts the destructive item last, after a separator', () => {
    const w = make()
    const items = w.findAll('[role="menuitem"]')
    expect(items[items.length - 1].classes()).toContain('im-ctx-danger')
    expect(items.filter((i) => i.classes().includes('im-ctx-danger'))).toHaveLength(1)
    const kids = Array.from(w.get('[data-testid="context-menu"]').element.children)
    expect(kids[kids.length - 2].getAttribute('role')).toBe('separator')
  })

  it('renders nothing when closed', () => {
    const w = make({ open: false })
    expect(w.find('[data-testid="context-menu"]').exists()).toBe(false)
  })

  it('emits select with the action and uuid, then close, when an item is clicked', async () => {
    const w = make()
    await w.findAll('[role="menuitem"]').find((i) => i.text() === 'Move to folder')!.trigger('click')
    expect(w.emitted('select')![0]).toEqual(['move', 'u1'])
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('greys out Unfork unless forked root and Unlink parent unless it has a parent', async () => {
    const w = make({ isForkedRoot: false, hasParent: false })
    const items = w.findAll('[role="menuitem"]')
    const unfork = items.find((i) => i.text() === 'Unfork')!
    const unlink = items.find((i) => i.text() === 'Unlink parent')!
    expect(unfork.classes()).toContain('im-ctx-disabled')
    expect(unlink.classes()).toContain('im-ctx-disabled')
    await unfork.trigger('click')
    expect(w.emitted('select')).toBeUndefined()
    expect(w.emitted('close')).toBeUndefined()
  })

  it('closes on Escape', () => {
    const w = make()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('closes on outside click but not on inside click', () => {
    const w = make()
    w.get('[data-testid="context-menu"]').element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(w.emitted('close')).toBeUndefined()
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('ignores Escape and outside clicks while closed', () => {
    const w = make({ open: false })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(w.emitted('close')).toBeUndefined()
  })

  it('has no hardcoded colors in its styles', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/components/ContextMenu.vue', 'utf8')
    const style = src.slice(src.indexOf('<style'))
    expect(style.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
    expect(style).toContain('var(--')
  })
})

describe('ContextMenu design language', () => {
  const read = async () => (await import('node:fs')).readFileSync('src/components/ContextMenu.vue', 'utf8')

  it('source has no hex, rgb(, --p- or rem value', async () => {
    const src = await read()
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(src).not.toMatch(/rgba?\(/)
    expect(src).not.toMatch(/--p-/)
    expect(src).not.toMatch(/\d(\.\d+)?rem\b/)
    expect(src).not.toMatch(/--im-ctx-/)
  })

  it('renders the destructive item last, after a divider', () => {
    const w = make()
    const kids = Array.from(w.get('[data-testid="context-menu"]').element.children)
    expect(kids[kids.length - 1].classList.contains('im-ctx-danger')).toBe(true)
    expect(kids[kids.length - 2].getAttribute('role')).toBe('separator')
    expect(kids.filter((k) => k.classList.contains('im-ctx-danger'))).toHaveLength(1)
  })

  it('uses a lucide svg icon on every item and no glyph characters', async () => {
    const src = await read()
    expect(src).toMatch(/from 'lucide-vue-next'/)
    const w = make()
    const items = w.findAll('[role="menuitem"]')
    for (const item of items) {
      const svg = item.find('svg.lucide')
      expect(svg.exists()).toBe(true)
      expect(svg.attributes('aria-hidden')).toBe('true')
      expect(item.text()).toMatch(/^[A-Za-z]/)
    }
    const template = src.slice(src.indexOf('<template>'), src.indexOf('<style'))
    expect(template).not.toMatch(/[^\x00-\x7F]/)
  })
})

describe('ContextMenu grid-only rule', () => {
  it('reads gridOnly in exactly one place outside the item definitions', async () => {
    const src = (await import('node:fs')).readFileSync('src/components/ContextMenu.vue', 'utf8')
    expect(src.match(/(props|item|i)\.gridOnly\b[^\n]*/g)).toHaveLength(1)
    expect(src.slice(src.indexOf('<template>'))).not.toContain('gridOnly')
  })
})

describe('ContextMenu gridOnly', () => {
  it('hides Link, Move and Delete when gridOnly is false', () => {
    const w = mount(ContextMenu, { props: { ...base, gridOnly: false }, attachTo: document.body })
    mounted.push(w)
    expect(labels(w)).toEqual(['Open', 'Show in file manager', 'Send to Comfy', 'Fork chain', 'Unfork', 'Unlink parent', 'Copy UUID'])
    expect(w.find('.im-ctx-danger').exists()).toBe(false)
    expect(w.find('[role="separator"]').exists()).toBe(false)
  })

  it('renders all ten items when gridOnly is true', () => {
    const w = mount(ContextMenu, { props: { ...base, gridOnly: true }, attachTo: document.body })
    mounted.push(w)
    expect(labels(w)).toHaveLength(10)
  })
})
