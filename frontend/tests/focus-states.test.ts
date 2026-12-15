import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Button from 'primevue/button'
import { primeVueConfig } from '../src/theme/preset'

function injectedCss(): string {
  return Array.from(document.querySelectorAll('style')).map((s) => s.textContent ?? '').join('\n')
}

function cssVar(css: string, name: string): string | null {
  const m = css.match(new RegExp('--p-' + name + ':\\s*([^;]+);'))
  return m ? m[1].trim() : null
}

describe('focus ring token', () => {
  it('a focused PrimeVue Button resolves its focus ring to --im-focus-ring', () => {
    const w = mount(Button, { props: { label: 'Go' }, global: { plugins: [[PrimeVue, primeVueConfig]] } })
    const css = injectedCss()
    for (const name of ['focus-ring-color', 'button-primary-focus-ring-color', 'button-secondary-focus-ring-color', 'button-danger-focus-ring-color']) {
      expect(cssVar(css, name), name).toBe('var(--im-focus-ring)')
    }
    expect(css).not.toMatch(/--p-button-[a-z-]*focus-ring-color:\s*var\(--im-(accent|danger)\)/)
    w.unmount()
  })

  it('no component defines its own focus colour', () => {
    const dir = resolve(__dirname, '../src/components')
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.vue'))) {
      const src = readFileSync(resolve(dir, f), 'utf8')
      const rules = src.match(/[^{}]*:focus(-visible|-within)?[^{}]*\{[^}]*\}/g) ?? []
      for (const r of rules) {
        expect(r, f).toMatch(/var\(--im-focus-ring\)|^\s*$/)
        expect(r, f).not.toMatch(/(outline|box-shadow)[^;]*(#|rgb|hsl|var\(--im-(accent|danger))/)
      }
      expect(src, f).not.toMatch(/outline:\s*(none|0)\b/)
    }
    const w = mount(Button, { props: { label: 'Go' }, global: { plugins: [[PrimeVue, primeVueConfig]] } })
    const colours = Array.from(injectedCss().matchAll(/--p-[a-z-]*focus-ring-color:\s*([^;]+);/g)).map((m) => m[1].trim())
    expect(colours.length).toBeGreaterThan(0)
    for (const c of colours) expect(c).toBe('var(--im-focus-ring)')
    w.unmount()
  })
})

describe('button variant hover and disabled states', () => {
  it('hover and active colours resolve to --im-* tokens', () => {
    const w = mount(Button, { props: { label: 'Go' }, global: { plugins: [[PrimeVue, primeVueConfig]] } })
    const css = injectedCss()
    for (const variant of ['primary', 'secondary', 'danger']) {
      for (const prop of ['hover-background', 'hover-border-color', 'hover-color', 'active-background']) {
        expect(cssVar(css, `button-${variant}-${prop}`), `${variant} ${prop}`).toMatch(/^var\(--im-/)
      }
    }
    for (const variant of ['primary', 'secondary']) {
      expect(cssVar(css, `button-text-${variant}-hover-background`)).toMatch(/^var\(--im-/)
    }
    w.unmount()
  })

  it('disabled state uses the disabled-opacity token, not a hard-coded colour', () => {
    const w = mount(Button, { props: { label: 'Go', disabled: true }, global: { plugins: [[PrimeVue, primeVueConfig]] } })
    const css = injectedCss()
    expect(cssVar(css, 'disabled-opacity')).toBe('0.5')
    for (const variant of ['primary', 'secondary', 'danger']) {
      expect(cssVar(css, `button-${variant}-focus-ring-color`), variant).toBe('var(--im-focus-ring)')
    }
    // A disabled button keeps its variant's base colours (dimmed by the opacity token), so every
    // colour of all four variants must be an --im-* token, with no literal colour anywhere.
    for (const variant of ['primary', 'secondary', 'danger']) {
      for (const prop of ['background', 'border-color', 'color']) {
        expect(cssVar(css, `button-${variant}-${prop}`), `${variant} ${prop}`).toMatch(/^var\(--im-/)
      }
    }
    for (const variant of ['primary', 'secondary']) {
      expect(cssVar(css, `button-text-${variant}-color`), `text ${variant}`).toMatch(/^var\(--im-/)
    }
    const buttonVars = Array.from(css.matchAll(/--p-button-[a-z-]*(?:background|color):\s*([^;]+);/g)).map((m) => m[1].trim())
    expect(buttonVars.length).toBeGreaterThan(0)
    for (const v of buttonVars) expect(v).toMatch(/^var\(--im-/)
    expect(css).not.toMatch(/\.p-button:disabled[^{]*\{[^}]*(#[0-9a-f]{3,8}|rgb)/i)
    w.unmount()
  })
})
