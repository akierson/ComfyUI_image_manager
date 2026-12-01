/**
 * Keeps docs/component-gallery.html honest about frontend/src/components/*.vue.
 * The gallery is static markup, so it drifts silently; these checks fail when a
 * claim it makes about shipped code stops being true.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = path.resolve(__dirname, '../src')
const DOCS = path.resolve(__dirname, '../../docs')
const COMP = path.join(SRC, 'components')
// The gallery is gitignored (local reference page); skip when it is absent, e.g. in a fresh clone.
const GALLERY = path.join(DOCS, 'component-gallery.html')
const hasGallery = existsSync(GALLERY)
const gallery = hasGallery ? readFileSync(GALLERY, 'utf8') : ''
const vue = (n: string) => readFileSync(path.join(COMP, n), 'utf8')

function section(id: string): string {
  const start = gallery.indexOf(`<h2 id="${id}"`)
  expect(start, `gallery has a section #${id}`).toBeGreaterThan(-1)
  const end = gallery.indexOf('<h2 ', start + 1)
  return gallery.slice(start, end === -1 ? undefined : end)
}

describe.skipIf(!hasGallery)('component gallery matches components/', () => {
  it('gives every .vue component a card', () => {
    const files = readdirSync(COMP).filter((f) => f.endsWith('.vue'))
    expect(files.length).toBeGreaterThan(0)
    const missing = files.filter((f) => !gallery.includes(`components/${f}`))
    expect(missing).toEqual([])
  })

  it('cites only source paths that exist', () => {
    const cited = [...gallery.matchAll(/<code>(components\/[\w/.-]+\.vue)<\/code>/g)].map((m) => m[1])
    expect(cited.length).toBeGreaterThan(0)
    expect(cited.filter((p) => !existsSync(path.join(SRC, p)))).toEqual([])
  })

  it('lists the ContextMenu props and emits', () => {
    const src = vue('ContextMenu.vue')
    const props = [...src.match(/defineProps<\{([\s\S]*?)\}>/)![1].matchAll(/^\s*(\w+)\??:/gm)].map((m) => m[1])
    const text = section('contextmenu')
    for (const p of props) expect(text, `prop ${p}`).toContain(`<code>${p}</code>`)
    for (const e of ['select', 'close']) expect(text, `emit ${e}`).toContain(`<code>${e}</code>`)
  })

  it('lists the Lightbox emits', () => {
    const src = vue('Lightbox.vue')
    const body = src.match(/defineEmits<\{([\s\S]*?)\}>/)![1]
    const emits = [...body.matchAll(/^\s*'?([\w-]+)'?:/gm)].map((m) => m[1])
    const text = section('lightbox')
    for (const e of emits) expect(text, `emit ${e}`).toContain(`<code>${e}</code>`)
  })

  it('lists the SelectionBar emit', () => {
    expect(vue('SelectionBar.vue')).toMatch(/remove:/)
    expect(section('selectionbar')).toContain('<code>remove</code>')
  })

  it('uses no raw colours or glyph icons outside the stylesheet', () => {
    const body = gallery.replace(/<style[\s\S]*?<\/style>/g, '')
    expect(body.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl\((?!var)/g) ?? []).toEqual([])
    expect(body.match(/[✓✕✎▾▸⚙📁×]/g) ?? []).toEqual([])
  })

  it('links the shared stylesheet and the board', () => {
    expect(gallery).toContain('href="design-docs.css"')
    expect(gallery).toContain('href="design-board.html"')
  })
})
