<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Button from 'primevue/button'
import { ChevronLeft, ChevronRight, X } from 'lucide-vue-next'
import { useLightbox } from '../lightbox'

interface Meta {
  root_name?: string
  generation?: number
  created_at?: string
  filename?: string
  abs_path?: string
  has_workflow?: boolean
  checkpoint?: string
  width?: number
  height?: number
  steps?: number
  cfg?: number
  sampler?: string
  scheduler?: string
  seed?: number
  denoise?: number
  positive_prompt?: string
  negative_prompt?: string
  loras?: { name: string; strength: number }[]
  tags?: string[]
}

const props = defineProps<{
  // Resolves an image uuid to a displayable src (TIFF decoding lives in the legacy page). Null/undefined = failed.
  resolveImageSrc?: (uuid: string) => Promise<string | null | undefined>
}>()
const emit = defineEmits<{
  close: []
  copied: []
  lineage: [rootUuid: string, name: string, uuid: string]
  fork: [uuid: string]
  send: [uuid: string]
  'search-tag': [tag: string]
  'tags-changed': []
  'reveal-failed': [message: string]
}>()

const lb = useLightbox()
const { current, hasPrev, hasNext } = lb

const src = ref('')
const decodeFailed = ref(false)
const meta = ref<Meta | null>(null)
const metaError = ref(false)
const tags = ref<string[]>([])
const tagInput = ref('')

const dash = (v: unknown) => (v === null || v === undefined ? '—' : String(v))

// YYYY-MM-DD of an ISO timestamp in the browser's local timezone; '—' if missing/invalid.
function localDateKey(iso?: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

watch(
  () => current.value?.uuid,
  async (uuid) => {
    src.value = ''
    decodeFailed.value = false
    meta.value = null
    metaError.value = false
    tagInput.value = ''
    if (!uuid) return
    const resolver = props.resolveImageSrc ?? (async (u: string) => `/image-manager/api/image/${u}`)
    resolver(uuid).then((r) => {
      if (current.value?.uuid !== uuid) return // navigated away before decode finished
      if (r) src.value = r
      else decodeFailed.value = true
    })
    try {
      const resp = await fetch(`/image-manager/api/metadata/${uuid}`)
      if (!resp.ok) throw new Error('fetch failed')
      const m = (await resp.json()) as Meta
      if (current.value?.uuid !== uuid) return
      meta.value = m
      tags.value = m.tags ?? []
    } catch {
      if (current.value?.uuid === uuid) metaError.value = true
    }
  },
  { immediate: true },
)

function close() {
  lb.close()
  emit('close')
}

async function copy(text: string) {
  await navigator.clipboard.writeText(text)
  emit('copied')
}

async function addTag() {
  const uuid = current.value?.uuid
  const tag = tagInput.value.trim()
  if (!uuid || !tag) return
  const resp = await fetch(`/image-manager/api/tags/${uuid}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tag }),
  })
  if (!resp.ok) return
  tags.value = (await resp.json()).tags
  tagInput.value = ''
  emit('tags-changed')
}

async function removeTag(tag: string) {
  const uuid = current.value?.uuid
  if (!uuid) return
  const resp = await fetch(`/image-manager/api/tags/${uuid}/${encodeURIComponent(tag)}`, { method: 'DELETE' })
  if (!resp.ok) return
  tags.value = (await resp.json()).tags
  emit('tags-changed')
}

const REVEAL_ERROR = 'Could not open the file manager'

async function reveal() {
  const uuid = current.value?.uuid
  if (!uuid) return
  try {
    const resp = await fetch(`/image-manager/api/reveal/${uuid}`, { method: 'POST' })
    if (!resp.ok) {
      let msg = ''
      try { msg = (await resp.json()).message } catch { /* non-JSON body */ }
      emit('reveal-failed', msg || REVEAL_ERROR)
    }
  } catch {
    emit('reveal-failed', REVEAL_ERROR)
  }
}

function searchTag(tag: string) {
  close()
  emit('search-tag', tag)
}

function showLineage() {
  const c = current.value
  if (!c) return
  close()
  emit('lineage', c.rootUuid || c.uuid, c.name, c.uuid)
}

function onKeydown(e: KeyboardEvent) {
  if (!lb.isOpen.value) return
  const t = e.target as HTMLElement | null
  if (t && ['INPUT', 'TEXTAREA'].includes(t.tagName)) return
  if (e.key === 'ArrowRight') lb.navigate(1)
  else if (e.key === 'ArrowLeft') lb.navigate(-1)
  else if (e.key === 'Escape') close()
}
onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div
    v-if="current"
    class="im-lb"
    data-testid="lightbox"
    @click.self="close()"
  >
    <div class="im-lb-inner">
      <div class="im-lb-image-area">
        <button
          class="im-lb-close"
          data-testid="lb-close-x"
          aria-label="Close"
          title="Close"
          @click="close()"
        ><X :size="16" /></button>
        <button
          class="im-lb-nav im-lb-prev"
          data-testid="lb-prev"
          title="Previous"
          aria-label="Previous"
          :disabled="!hasPrev"
          @click="lb.navigate(-1)"
        ><ChevronLeft :size="16" /></button>
        <img
          data-testid="lightbox-img"
          class="im-lb-img"
          :class="{ 'im-lb-failed': decodeFailed }"
          :src="src"
          :title="decodeFailed ? 'Failed to decode image' : undefined"
          alt=""
        >
        <button
          class="im-lb-nav im-lb-next"
          data-testid="lb-next"
          title="Next"
          aria-label="Next"
          :disabled="!hasNext"
          @click="lb.navigate(1)"
        ><ChevronRight :size="16" /></button>
      </div>
      <div class="im-lb-panel">
        <div class="im-lb-content">
          <div v-if="metaError" class="im-lb-dim">Could not load metadata.</div>
          <div v-else-if="!meta" class="im-lb-dim">Loading…</div>
          <template v-else>
            <div class="im-lb-section">
              <div class="im-lb-title">Lineage</div>
              <div class="im-lb-row"><span class="im-lb-label">Root</span><span>{{ dash(meta.root_name) }}</span></div>
              <div class="im-lb-row"><span class="im-lb-label">Gen</span><span>{{ dash(meta.generation) }}</span></div>
              <div class="im-lb-row"><span class="im-lb-label">Date</span><span>{{ localDateKey(meta.created_at) }}</span></div>
              <div class="im-lb-row"><span class="im-lb-label">File</span><span>{{ meta.filename ? meta.filename.split('/').pop() : '—' }}</span></div>
            </div>
            <div v-if="meta.abs_path" class="im-lb-section" data-testid="lb-file-section">
              <div class="im-lb-title">File</div>
              <div class="im-lb-row">
                <span class="im-lb-path" data-testid="lb-abs-path">{{ meta.abs_path }}</span>
                <button
                  class="im-lb-icon-btn"
                  data-testid="lb-reveal"
                  aria-label="Show in file manager"
                  title="Show in file manager"
                  @click="reveal()"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
                </button>
              </div>
            </div>
            <div class="im-lb-section">
              <div class="im-lb-title">Generation Params</div>
              <div v-if="!meta.has_workflow" class="im-lb-dim">No workflow data</div>
              <template v-else>
                <div class="im-lb-row"><span class="im-lb-label">Checkpoint</span><span>{{ dash(meta.checkpoint) }}</span></div>
                <div v-if="meta.width && meta.height" class="im-lb-row"><span class="im-lb-label">Size</span><span>{{ meta.width }} × {{ meta.height }}</span></div>
                <div class="im-lb-row"><span class="im-lb-label">Steps</span><span>{{ dash(meta.steps) }}</span></div>
                <div class="im-lb-row"><span class="im-lb-label">CFG</span><span>{{ dash(meta.cfg) }}</span></div>
                <div class="im-lb-row"><span class="im-lb-label">Sampler</span><span>{{ dash(meta.sampler) }}</span></div>
                <div class="im-lb-row"><span class="im-lb-label">Scheduler</span><span>{{ dash(meta.scheduler) }}</span></div>
                <div class="im-lb-row"><span class="im-lb-label">Seed</span><span>{{ dash(meta.seed) }}</span></div>
                <div class="im-lb-row"><span class="im-lb-label">Denoise</span><span>{{ dash(meta.denoise) }}</span></div>
              </template>
            </div>
            <template v-if="meta.has_workflow">
              <div v-if="meta.positive_prompt" class="im-lb-block">
                <div class="im-lb-prompt-header">
                  <span class="im-lb-label">Positive</span>
                  <Button label="Copy" size="small" outlined data-testid="lb-copy" @click="copy(meta.positive_prompt)">
                    <template #icon><svg class="im-lb-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 2h8v9H5zM3 5v9h8" fill="none" stroke="currentColor" stroke-width="1.5" /></svg></template>
                  </Button>
                </div>
                <div class="im-lb-prompt">{{ meta.positive_prompt }}</div>
              </div>
              <div v-if="meta.negative_prompt" class="im-lb-block">
                <div class="im-lb-prompt-header">
                  <span class="im-lb-label">Negative</span>
                  <Button label="Copy" size="small" outlined data-testid="lb-copy" @click="copy(meta.negative_prompt)">
                    <template #icon><svg class="im-lb-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 2h8v9H5zM3 5v9h8" fill="none" stroke="currentColor" stroke-width="1.5" /></svg></template>
                  </Button>
                </div>
                <div class="im-lb-prompt">{{ meta.negative_prompt }}</div>
              </div>
              <div v-if="meta.loras && meta.loras.length" class="im-lb-block">
                <span class="im-lb-label">LoRAs</span>
                <div v-for="l in meta.loras" :key="l.name" class="im-lb-lora">{{ l.name }} @ {{ l.strength }}</div>
              </div>
            </template>
            <div class="im-lb-section">
              <div class="im-lb-title">Tags</div>
              <div class="im-lb-chips">
                <span v-for="t in tags" :key="t" class="im-lb-chip" data-testid="lb-tag-chip">
                  <span class="im-lb-tag-label" data-testid="lb-tag-label" title="Search this tag" @click="searchTag(t)">{{ t }}</span>
                  <Button text rounded size="small" title="Remove tag" aria-label="Remove tag" data-testid="lb-tag-remove" @click="removeTag(t)">
                    <template #icon><svg class="im-lb-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.5" /></svg></template>
                  </Button>
                </span>
              </div>
              <div class="im-lb-tag-add">
                <input
                  v-model="tagInput"
                  type="text"
                  placeholder="Add tag…"
                  data-testid="lb-tag-input"
                  @keydown.enter="addTag()"
                >
                <Button label="Add" size="small" class="im-lb-add-btn" data-testid="lb-tag-add" @click="addTag()">
                  <template #icon><svg class="im-lb-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.5" /></svg></template>
                </Button>
              </div>
            </div>
          </template>
        </div>
        <div class="im-lb-footer">
          <div class="im-lb-footer-row">
            <Button label="View Lineage" size="small" severity="secondary" data-testid="lb-lineage" @click="showLineage()" />
            <Button label="Fork…" size="small" severity="secondary" data-testid="lb-fork" @click="emit('fork', current.uuid)" />
          </div>
          <div class="im-lb-footer-row">
            <Button label="Send to Comfy" size="small" severity="secondary" data-testid="lb-send" @click="emit('send', current.uuid)" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
:root,
[data-theme='dark'] {
  --im-lb-backdrop: color-mix(in srgb, var(--p-surface-950, #000) 85%, transparent);
  --im-lb-panel-bg: var(--p-content-background, #2a2a2a);
  --im-lb-text: var(--p-text-color, #e0e0e0);
  --im-lb-muted: var(--p-text-muted-color, #888888);
  --im-lb-border: var(--p-content-border-color, #333333);
  --im-lb-subtle: var(--p-surface-900, #222222);
  --im-lb-nav-bg: color-mix(in srgb, var(--p-surface-950, #000) 45%, transparent);
  --im-lb-nav-text: var(--p-surface-0, #ffffff);
}
[data-theme='light'] {
  --im-lb-backdrop: color-mix(in srgb, var(--p-surface-950, #000) 70%, transparent);
  --im-lb-panel-bg: var(--p-content-background, #ffffff);
  --im-lb-text: var(--p-text-color, #1a1a1a);
  --im-lb-muted: var(--p-text-muted-color, #555555);
  --im-lb-border: var(--p-content-border-color, #cccccc);
  --im-lb-subtle: var(--p-surface-100, #e8e8e8);
  --im-lb-nav-bg: color-mix(in srgb, var(--p-surface-950, #000) 45%, transparent);
  --im-lb-nav-text: var(--p-surface-0, #ffffff);
}
.im-lb { position: fixed; inset: 0; z-index: 200; display: flex; align-items: center; justify-content: center; background: var(--im-lb-backdrop); }
.im-lb-inner { display: flex; gap: 24px; max-height: 90vh; max-width: 95vw; align-items: flex-start; }
.im-lb-image-area { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: center; position: relative; }
.im-lb-img { max-width: 100%; max-height: 85vh; object-fit: contain; border-radius: var(--im-radius-xs); }
.im-lb-nav { position: absolute; top: 50%; transform: translateY(-50%); background: var(--im-lb-nav-bg); border: none; color: var(--im-lb-nav-text); font-size: var(--im-font-size-base); line-height: 1; padding: var(--im-space-3) var(--im-space-4); border-radius: var(--im-radius-xs); cursor: pointer; z-index: 10; }
.im-lb-close { position: absolute; top: 8px; left: 8px; width: 34px; height: 34px; border-radius: 50%; background: var(--im-lb-nav-bg); border: none; color: var(--im-lb-nav-text); font-size: var(--im-font-size-base); line-height: 1; padding: 0; display: flex; align-items: center; justify-content: center; cursor: pointer; z-index: 11; }
.im-lb-close:hover { filter: brightness(1.4); }
.im-lb-nav:disabled { opacity: 0.2; cursor: default; }
.im-lb-prev { left: 6px; }
.im-lb-next { right: 6px; }
.im-lb-panel { width: 300px; flex-shrink: 0; background: var(--im-lb-panel-bg); color: var(--im-lb-text); border-radius: var(--im-radius-md); display: flex; flex-direction: column; max-height: 90vh; }
.im-lb-content { flex: 1; overflow-y: auto; padding: 16px; }
.im-lb-footer { padding: 12px 16px; border-top: 1px solid var(--im-lb-border); display: flex; flex-direction: column; gap: 8px; }
.im-lb-footer-row { display: flex; gap: 8px; }
.im-lb-footer-row > * { flex: 1; }
.im-lb-section { margin-bottom: 16px; }
.im-lb-title { font-size: var(--im-font-size-xs); text-transform: uppercase; letter-spacing: 0.08em; color: var(--im-lb-muted); margin-bottom: 8px; border-bottom: 1px solid var(--im-lb-border); padding-bottom: 4px; }
.im-lb-row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: var(--im-space-1); font-size: var(--im-font-size-xs); word-break: break-word; }
.im-lb-label { color: var(--im-lb-muted); flex-shrink: 0; }
.im-lb-path { font-family: monospace; font-size: var(--im-font-size-xs); word-break: break-all; }
.im-lb-icon-btn { background: none; border: 1px solid var(--im-lb-border); color: var(--im-lb-text); border-radius: var(--im-radius-xs); width: 26px; height: 26px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; flex-shrink: 0; }
.im-lb-icon-btn:hover { background: var(--im-lb-subtle); }
.im-lb-block { margin-bottom: var(--im-space-3); }
.im-lb-prompt-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 3px; }
.im-lb-prompt { font-size: var(--im-font-size-xs); white-space: pre-wrap; word-break: break-word; line-height: 1.45; background: var(--im-lb-subtle); border-radius: var(--im-radius-xs); padding: var(--im-space-2) 8px; }
.im-lb-lora { font-size: var(--im-font-size-xs); margin-bottom: 2px; }
.im-lb-dim { color: var(--im-lb-muted); font-size: var(--im-font-size-xs); font-style: italic; padding: 4px 0; }
.im-lb-chips { display: flex; flex-wrap: wrap; gap: var(--im-space-2); margin-bottom: 8px; }
.im-lb-chip { display: inline-flex; align-items: center; gap: 4px; background: var(--im-lb-subtle); border: 1px solid var(--im-lb-border); border-radius: var(--im-radius-xl); padding: 2px 4px 2px var(--im-space-3); font-size: var(--im-font-size-xs); }
.im-lb-tag-label { cursor: pointer; }
.im-lb-tag-label:hover { text-decoration: underline; }
.im-lb-tag-add { display: flex; gap: 0; }
.im-lb-tag-add input { flex: 1; min-width: 0; background: var(--im-lb-subtle); border: 1px solid var(--im-lb-border); border-radius: var(--im-radius-xs); color: var(--im-lb-text); padding: var(--im-space-1) 8px; font-size: var(--im-font-size-xs); }
.im-lb-tag-add input { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.im-lb-add-btn { border-top-left-radius: 0; border-bottom-left-radius: 0; }
.im-lb-icon { width: 1em; height: 1em; }
</style>
