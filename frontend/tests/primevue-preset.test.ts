import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Button from 'primevue/button'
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
