import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import Menu from 'primevue/menu'
import { imPreset, primeVueConfig } from '../src/theme/preset'

function mountButton(props: Record<string, unknown> = {}) {
  return mount(Button, { props: { label: 'Go', ...props }, global: { plugins: [[PrimeVue, primeVueConfig]] } })
}

function injectedCss(): string {
  return Array.from(document.querySelectorAll('style')).map((s) => s.textContent ?? '').join('\n')
}

function rule(css: string, selector: string): string {
  const m = css.match(new RegExp(selector.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}'))
  return m ? m[1] : ''
}

afterEach(() => {
  document.documentElement.removeAttribute('data-theme')
})

describe('PrimeVue preset colours', () => {
  it('Button colours resolve to --im-* variables for all four variants', () => {
    const w = mountButton()
    expect(w.classes()).toContain('p-button')
    const vars = injectedCss()
    for (const name of ['primary', 'secondary', 'danger']) {
      const m = vars.match(new RegExp('--p-button-' + name + '-background:\\s*([^;]+);'))
      expect(m, name).not.toBeNull()
      expect(m![1]).toMatch(/var\(--im-/)
    }
    expect(vars).toMatch(/--p-button-text-primary-color:\s*var\(--im-/)
    expect(vars).toMatch(/--p-button-primary-color:\s*var\(--im-on-accent\)/)
    w.unmount()
  })

  it('InputText, Select, Dialog and Menu tokens use --im-* variables', () => {
    const vars = injectedCss()
    const cfg = JSON.stringify(imPreset)
    expect(cfg).toContain('var(--im-input-bg)')
    expect(cfg).toContain('var(--im-bg-card)')
    expect(cfg).toContain('var(--im-shadow-dropdown)')
    expect(vars.length).toBeGreaterThan(0)
  })
})

describe('dark mode selector', () => {
  it('is bound to html[data-theme="dark"]', () => {
    expect(primeVueConfig.theme.options.darkModeSelector).toBe('[data-theme="dark"]')
    const root = document.documentElement
    root.setAttribute('data-theme', 'dark')
    expect(root.matches(primeVueConfig.theme.options.darkModeSelector)).toBe(true)
    root.setAttribute('data-theme', 'light')
    expect(root.matches(primeVueConfig.theme.options.darkModeSelector)).toBe(false)
  })
})

describe('button sizing', () => {
  it('small is 12px, default 14px, radius 4px', () => {
    const w = mountButton()
    const css = injectedCss()
    expect(rule(css, '.p-button-sm')).toMatch(/font-size:\s*var\(--p-button-sm-font-size\)/)
    expect(css).toMatch(/--p-button-sm-font-size:\s*var\(--im-font-size-xs\)/)
    expect(css).toMatch(/--p-button-border-radius:\s*var\(--im-radius-xs\)/)
    expect(css).toMatch(/\.p-button\s*\{[^}]*font-size:\s*var\(--im-font-size-sm\)/)
    w.unmount()
  })
})

describe('Dialog defaults', () => {
  it('mounts with width 400px token, 16px semibold title and 8px radius', async () => {
    const w = mount(Dialog, {
      props: { visible: true, header: 'Title' },
      global: { plugins: [[PrimeVue, primeVueConfig]] },
      attachTo: document.body,
    })
    const css = injectedCss()
    const themes = readFileSync(resolve(__dirname, '../../static/css/themes.css'), 'utf8')
    expect(themes).toMatch(/--im-dialog-width:\s*400px/)
    expect(css).toMatch(/\.p-dialog\s*\{[^}]*width:\s*var\(--im-dialog-width\)/)
    expect(css).toMatch(/--p-dialog-title-font-size:\s*var\(--im-font-size-base\)/)
    expect(css).toMatch(/--p-dialog-title-font-weight:\s*600/)
    expect(css).toMatch(/--p-dialog-border-radius:\s*var\(--im-radius-md\)/)
    expect(css).toMatch(/--p-dialog-background:\s*var\(--im-bg-card\)/)
    expect(css).toMatch(/--p-dialog-shadow:\s*var\(--im-shadow-modal\)/)
    expect(css).toMatch(/--im-radius-md/)
    w.unmount()
  })

  it('menu uses the dropdown shadow', () => {
    mount(Menu, { props: { model: [{ label: 'a' }], popup: false }, global: { plugins: [[PrimeVue, primeVueConfig]] } })
    expect(injectedCss()).toMatch(/--p-menu-shadow:\s*var\(--im-shadow-dropdown\)/)
  })
})

describe('preset standards', () => {
  const cfg = JSON.stringify(imPreset)
  const themes = readFileSync(resolve(__dirname, '../../static/css/themes.css'), 'utf8')

  it('containers use --im-radius-md, controls --im-radius-xs', () => {
    const sem = (imPreset as any).semantic
    expect(sem.overlay.select.borderRadius).toBe('var(--im-radius-md)')
    expect(sem.overlay.popover.borderRadius).toBe('var(--im-radius-md)')
    expect(sem.list.option.borderRadius).toBe('var(--im-radius-md)')
    expect(sem.navigation.item.borderRadius).toBe('var(--im-radius-md)')
    expect(sem.formField.borderRadius).toBe('var(--im-radius-xs)')
    expect((imPreset as any).components.menu.root.borderRadius).toBe('var(--im-radius-md)')
  })

  it('has no raw rgba, rem or px literals', () => {
    expect(cfg).not.toMatch(/rgba?\(/)
    expect(cfg).not.toMatch(/\d(rem|px)/)
    const src = readFileSync(resolve(__dirname, '../src/theme/preset.ts'), 'utf8')
    expect(src.replace(/\/\/.*$/gm, '')).not.toMatch(/\d(rem|px)\b/)
  })

  it('mask uses --im-scrim, defined for dark and light', () => {
    expect((imPreset as any).semantic.colorScheme.light.mask.background).toBe('var(--im-scrim)')
    const dark = themes.match(/:root,\s*:root\[data-theme="dark"\]\s*\{([^}]*)\}/)![1]
    const light = themes.match(/:root\[data-theme="light"\]\s*\{([^}]*)\}/)![1]
    expect(dark).toMatch(/--im-scrim:/)
    expect(light).toMatch(/--im-scrim:/)
    expect(dark).toMatch(/--im-control-height:\s*28px/)
  })
})
