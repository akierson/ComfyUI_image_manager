import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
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
