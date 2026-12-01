import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import App from '../src/App.vue'

const app = readFileSync(resolve(process.cwd(), 'src/App.vue'), 'utf8')
const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')

describe('shell theme tokens', () => {
  it('App.vue has no hex or rgb( value and no --im-shell- variable', () => {
    expect(app).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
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
