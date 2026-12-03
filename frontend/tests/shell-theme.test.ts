import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import App from '../src/App.vue'
import { expectNoHex } from './helpers/noHex'

const app = readFileSync(resolve(process.cwd(), 'src/App.vue'), 'utf8')
const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')

describe('shell theme tokens', () => {
  it('App.vue has no hex or rgb( value and no --im-shell- variable', () => {
    expectNoHex(app)
    expect(app).not.toContain('rgb(')
    expect(app).not.toContain('--im-shell-')
  })

  it('shell HTML references themes.css', () => {
    expect(indexHtml).toContain('/image-manager/css/themes.css')
  })

  it('shell HTML applies the stored theme before first paint', () => {
    expect(indexHtml).toContain('/image-manager/app/js/theme-early.js')
  })
})

describe('stored theme on mount', () => {
  afterEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.removeAttribute('data-theme-preset')
  })

  it('applies light and nord from localStorage', () => {
    localStorage.setItem('imageManager.lightTheme', 'true')
    localStorage.setItem('imageManager.themePreset', 'nord')
    const w = mount(App, { attachTo: document.body })
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(document.documentElement.getAttribute('data-theme-preset')).toBe('nord')
    w.unmount()
  })
})

describe('im:theme message', () => {
  const root = document.documentElement
  function post(data: unknown, origin = window.location.origin) {
    window.dispatchEvent(new MessageEvent('message', { data, origin }))
  }
  afterEach(() => {
    localStorage.clear()
    root.removeAttribute('data-theme')
    root.removeAttribute('data-theme-preset')
  })

  it('sets the preset and removes it again when empty', () => {
    const w = mount(App, { attachTo: document.body })
    post({ type: 'im:theme', light: false, preset: 'dracula' })
    expect(root.getAttribute('data-theme-preset')).toBe('dracula')
    expect(root.getAttribute('data-theme')).toBe('dark')
    post({ type: 'im:theme', light: true, preset: '' })
    expect(root.hasAttribute('data-theme-preset')).toBe(false)
    expect(root.getAttribute('data-theme')).toBe('light')
    w.unmount()
  })

  it('ignores a message from a foreign origin', () => {
    const w = mount(App, { attachTo: document.body })
    const before = root.getAttribute('data-theme')
    post({ type: 'im:theme', light: !(before === 'light'), preset: 'dracula' }, 'https://evil.example')
    expect(root.hasAttribute('data-theme-preset')).toBe(false)
    expect(root.getAttribute('data-theme')).toBe(before)
    w.unmount()
  })
})
