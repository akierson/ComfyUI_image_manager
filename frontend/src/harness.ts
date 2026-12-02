// E2E-only page: renders a PrimeVue Dialog and the real ContextMenu with the preset,
// so Playwright can check both themes (see tests/e2e/primevue-dialog-menu-themes.spec.js).
import { createApp, h } from 'vue'
import PrimeVue from 'primevue/config'
import Dialog from 'primevue/dialog'
import { applyStoredTheme } from './theme'
import ContextMenu from './components/ContextMenu.vue'
import { primeVueConfig } from './theme/preset'

applyStoredTheme()

const Harness = {
  render: () => [
    h(ContextMenu, { open: true, x: 460, y: 80, uuid: 'u1', isForkedRoot: true, hasParent: true }),
    h(Dialog, { visible: true, modal: true, header: 'Rename folder' }, { default: () => 'Choose a new name.' }),
  ],
}

createApp(Harness).use(PrimeVue, primeVueConfig).mount('#app')
