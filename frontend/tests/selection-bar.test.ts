import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import SelectionBar from '../src/components/SelectionBar.vue'
import { useSelection } from '../src/selection'

const make = () => mount(SelectionBar, { global: { plugins: [PrimeVue] } })

describe('selection state', () => {
  beforeEach(() => useSelection().clear())

  it('toggles, adds and clears uuids', () => {
    const s = useSelection()
    s.add('a')
    s.toggle('b')
    s.toggle('a')
    expect([...s.selected.value]).toEqual(['b'])
    s.clear()
    expect(s.count.value).toBe(0)
  })
})

describe('SelectionBar', () => {
  beforeEach(() => useSelection().clear())

  it('is hidden with no selection', () => {
    expect(make().find('[data-testid="selection-bar"]').exists()).toBe(false)
  })

  it('shows the selection count and tracks changes', async () => {
    const s = useSelection()
    s.add('a'); s.add('b')
    const w = make()
    expect(w.get('[data-testid="selection-count"]').text()).toBe('2 selected')
    s.add('c')
    await w.vm.$nextTick()
    expect(w.get('[data-testid="selection-count"]').text()).toBe('3 selected')
  })

  it('clear empties the shared selection and hides the bar', async () => {
    const s = useSelection()
    s.add('a')
    const w = make()
    await w.get('[data-testid="selection-clear"]').trigger('click')
    expect(s.count.value).toBe(0)
    expect(w.find('[data-testid="selection-bar"]').exists()).toBe(false)
  })

  it('remove emits the selected uuids', async () => {
    const s = useSelection()
    s.add('a'); s.add('b')
    const w = make()
    await w.get('[data-testid="selection-remove"]').trigger('click')
    expect(w.emitted('remove')![0]).toEqual([['a', 'b']])
  })

  it('does not hardcode colors', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/components/SelectionBar.vue', 'utf8')
    const style = src.slice(src.indexOf('<style'))
    expect(style.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
  })
})
