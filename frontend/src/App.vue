<script setup lang="ts">
// Shell: hosts the legacy page (grid, trees, import, orphans) and the Vue components moved out of it.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import Lightbox from './components/Lightbox.vue'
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

function onMessage(e: MessageEvent) {
  if (e.origin !== window.location.origin) return
  const d = e.data
  if (!d || typeof d !== 'object') return
  if (d.type === 'im:lightbox-open') {
    if (d.light !== undefined) document.documentElement.setAttribute('data-theme', d.light ? 'light' : 'dark')
    lb.open(d.uuid, d.name, d.rootUuid, (d.nav ?? []) as LightboxEntry[])
  } else if (d.type === 'im:lightbox-close') {
    lb.close()
  } else if (d.type === 'im:lightbox-key') {
    if (d.key === 'ArrowRight') lb.navigate(1)
    else if (d.key === 'ArrowLeft') lb.navigate(-1)
  }
}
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
:root,
[data-theme='dark'] {
  --im-shell-bg: #1a1a1a;
  --im-shell-text: #e0e0e0;
}
[data-theme='light'] {
  --im-shell-bg: #f4f4f4;
  --im-shell-text: #222222;
}
html,
body {
  margin: 0;
  height: 100%;
  background: var(--im-shell-bg);
  color: var(--im-shell-text);
}
.im-shell {
  position: fixed;
  inset: 0;
  background: var(--im-shell-bg);
  color: var(--im-shell-text);
}
.im-legacy {
  width: 100%;
  height: 100%;
  border: 0;
  background: var(--im-shell-bg);
}
</style>
