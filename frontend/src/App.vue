<script setup lang="ts">
// Shell: hosts the legacy page (grid, trees, import, orphans) and the Vue components moved out of it.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import ContextMenu from './components/ContextMenu.vue'
import Lightbox from './components/Lightbox.vue'
import { applyStoredTheme } from './theme'
import { useLightbox, type LightboxEntry } from './lightbox'

defineProps<{ legacySrc?: string }>()

const frame = ref<HTMLIFrameElement | null>(null)
const lb = useLightbox()

// The legacy page is same-origin, so its globals are callable directly.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const legacy = (): any => frame.value?.contentWindow ?? {}

// Same-origin resolution (legacy owns the TIFF decode pipeline).
async function resolveImageSrc(uuid: string): Promise<string | null> {
  const w = legacy()
  if (!w.resolveImageSrc) return `/image-manager/api/image/${uuid}`
  const r = await w.resolveImageSrc(uuid)
  return r === w.TIFF_DECODE_FAILED ? null : r
}

interface ContextMenuState {
  open: boolean
  x: number
  y: number
  uuid: string
  isForkedRoot: boolean
  hasParent: boolean
  gridOnly: boolean
}

// Message types posted by the legacy page, which keeps its own copy (it is not bundled).
const MSG = {
  theme: 'im:theme',
  menuOpen: 'im:context-menu',
  menuClose: 'im:context-menu-close',
  lightboxOpen: 'im:lightbox-open',
  lightboxClose: 'im:lightbox-close',
  lightboxKey: 'im:lightbox-key',
} as const

const ctx = ref<ContextMenuState>({ open: false, x: 0, y: 0, uuid: '', isForkedRoot: false, hasParent: false, gridOnly: true })
function closeContextMenu() {
  ctx.value.open = false
}

function setTheme(light: boolean) {
  document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark')
}

// Menu and lightbox messages may omit the theme; keep the current one then.
function syncTheme(light: unknown) {
  if (light !== undefined) setTheme(!!light)
}

function onMessage(e: MessageEvent) {
  if (e.origin !== window.location.origin) return
  const d = e.data
  if (!d || typeof d !== 'object') return
  if (d.type === MSG.theme) {
    const root = document.documentElement
    setTheme(!!d.light)
    if (d.preset) root.setAttribute('data-theme-preset', String(d.preset))
    else root.removeAttribute('data-theme-preset')
  } else if (d.type === MSG.menuOpen) {
    const frameRect = frame.value?.getBoundingClientRect()
    syncTheme(d.light)
    ctx.value = {
      open: true,
      x: (d.x ?? 0) + (frameRect?.left ?? 0),
      y: (d.y ?? 0) + (frameRect?.top ?? 0),
      uuid: d.uuid,
      isForkedRoot: !!d.isForkedRoot,
      hasParent: !!d.hasParent,
      gridOnly: d.gridOnly !== false,
    }
  } else if (d.type === MSG.menuClose) {
    closeContextMenu()
  } else if (d.type === MSG.lightboxOpen) {
    closeContextMenu()
    syncTheme(d.light)
    lb.open(d.uuid, d.name, d.rootUuid, (d.nav ?? []) as LightboxEntry[])
  } else if (d.type === MSG.lightboxClose) {
    lb.close()
  } else if (d.type === MSG.lightboxKey) {
    if (d.key === 'ArrowRight') lb.navigate(1)
    else if (d.key === 'ArrowLeft') lb.navigate(-1)
  }
}
applyStoredTheme()
onMounted(() => window.addEventListener('message', onMessage))
onBeforeUnmount(() => window.removeEventListener('message', onMessage))

function onLightboxClosed() {
  legacy().__imLightboxOpen = false
}
</script>

<template>
  <div class="im-shell" data-testid="im-shell">
    <iframe
      ref="frame"
      class="im-legacy"
      title="Image Manager"
      :src="legacySrc ?? '/image-manager/legacy'"
    />
    <ContextMenu
      v-bind="ctx"
      @select="(action: string, uuid: string) => legacy().imCtxAction?.(action, uuid)"
      @close="closeContextMenu"
    />
    <Lightbox
      :resolve-image-src="resolveImageSrc"
      @close="onLightboxClosed"
      @copied="legacy().showToast?.('Copied!', false)"
      @send="(u: string) => legacy().sendToComfy?.(u, null)"
      @fork="(u: string) => legacy().openForkDialog?.(u)"
      @lineage="(root: string, name: string, u: string) => { onLightboxClosed(); legacy().openTree?.(root, name, u) }"
      @search-tag="(t: string) => legacy().searchByTag?.(t)"
      @tags-changed="legacy().refreshTagCache?.()"
      @reveal-failed="(m: string) => legacy().showToast?.(m, true)"
    />
  </div>
</template>

<style>
html,
body {
  margin: 0;
  height: 100%;
  background: var(--im-bg);
  color: var(--im-text);
}
.im-shell {
  position: fixed;
  inset: 0;
  background: var(--im-bg);
  color: var(--im-text);
}
.im-legacy {
  width: 100%;
  height: 100%;
  border: 0;
  background: var(--im-bg);
}
</style>
