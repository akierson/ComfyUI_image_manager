import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { applyStoredTheme, LIGHT_THEME_KEY, PRESETS, THEME_PRESET_KEY } from '../src/theme'

const early = readFileSync(resolve(process.cwd(), '../static/js/theme-early.js'), 'utf8')
const theme = readFileSync(resolve(process.cwd(), 'src/theme.ts'), 'utf8')

describe('theme-early.js drift guard', () => {
  it('has the same preset array as theme.ts', () => {
    const array = early.match(/\[([^\]]*)\]\.indexOf\(themePreset\)/)
    expect(array).not.toBeNull()
    expect([...array![1].matchAll(/'([^']*)'/g)].map((m) => m[1])).toEqual([...PRESETS])
  })

  it('reads the same two storage keys as theme.ts', () => {
    const keys = [...early.matchAll(/localStorage\.getItem\('([^']*)'\)/g)].map((m) => m[1])
    expect(keys).toEqual([LIGHT_THEME_KEY, THEME_PRESET_KEY])
  })
})

describe('theme.ts constants block', () => {
  const block = /\/\/ constants:start\n[\s\S]*?\/\/ constants:end\n/

  it.each(['imageManager.lightTheme', 'imageManager.themePreset', "'true'"])('holds the only %s', (literal) => {
    expect(theme.match(block)?.[0]).toContain(literal)
    expect(theme.replace(block, '')).not.toContain(literal)
  })
})

describe('stored light-mode value', () => {
  afterEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it.each(['false', 'TRUE', '1', ''])('resolves %j to dark', (value) => {
    localStorage.setItem(LIGHT_THEME_KEY, value)
    applyStoredTheme()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
