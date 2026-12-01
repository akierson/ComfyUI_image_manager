<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    x: number
    y: number
    uuid: string
    isForkedRoot: boolean
    hasParent: boolean
    gridOnly?: boolean
  }>(),
  { gridOnly: true },
)
const emit = defineEmits<{ select: [action: string, uuid: string]; close: [] }>()

const root = ref<HTMLElement | null>(null)

const allItems = computed(() => [
  { action: 'open', label: 'Open' },
  { action: 'reveal', label: 'Show in file manager' },
  { action: 'link', label: 'Link selected to…', gridOnly: true },
  { action: 'send-to-comfy', label: 'Send to Comfy' },
  { action: 'fork', label: 'Fork chain' },
  { action: 'unfork', label: 'Unfork', disabled: !props.isForkedRoot },
  { action: 'move', label: 'Move to folder', gridOnly: true },
  { action: 'unlink-parent', label: 'Unlink parent', disabled: !props.hasParent },
  { action: 'delete', label: 'Delete', danger: true, separatorBefore: props.gridOnly, gridOnly: true },
  { action: 'copy-uuid', label: 'Copy UUID' },
])
const items = computed(() => allItems.value.filter((i) => props.gridOnly || !i.gridOnly))

function choose(item: { action: string; disabled?: boolean }) {
  if (item.disabled) return
  emit('select', item.action, props.uuid)
  emit('close')
}
function onKeydown(e: KeyboardEvent) {
  if (props.open && e.key === 'Escape') emit('close')
}
function onOutside(e: MouseEvent) {
  if (!props.open) return
  if (root.value && e.target instanceof Node && root.value.contains(e.target)) return
  emit('close')
}
onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  document.addEventListener('mousedown', onOutside)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('mousedown', onOutside)
})
</script>

<template>
  <div
    v-if="open"
    ref="root"
    class="im-ctx"
    role="menu"
    data-testid="context-menu"
    :style="{ left: x + 'px', top: y + 'px' }"
  >
    <template v-for="item in items" :key="item.action">
      <div v-if="item.separatorBefore" class="im-ctx-separator" role="separator" />
      <div
        role="menuitem"
        class="im-ctx-item"
        :class="{ 'im-ctx-disabled': item.disabled, 'im-ctx-danger': item.danger }"
        :aria-disabled="item.disabled ? 'true' : undefined"
        @click="choose(item)"
      >
        {{ item.label }}
      </div>
    </template>
  </div>
</template>

<style>
:root,
[data-theme='dark'] {
  --im-ctx-bg: var(--p-content-background, #2a2a2a);
  --im-ctx-text: var(--p-text-color, #e0e0e0);
  --im-ctx-hover: var(--p-content-hover-background, #3a3a3a);
  --im-ctx-border: var(--p-content-border-color, #444444);
  --im-ctx-danger: var(--p-red-400, #f87171);
}
[data-theme='light'] {
  --im-ctx-bg: var(--p-content-background, #ffffff);
  --im-ctx-text: var(--p-text-color, #222222);
  --im-ctx-hover: var(--p-content-hover-background, #eeeeee);
  --im-ctx-border: var(--p-content-border-color, #cccccc);
  --im-ctx-danger: var(--p-red-600, #dc2626);
}
.im-ctx {
  position: fixed;
  z-index: 8000;
  min-width: 160px;
  padding: 4px 0;
  border-radius: var(--im-radius-xs);
  background: var(--im-ctx-bg);
  color: var(--im-ctx-text);
  border: 1px solid var(--im-ctx-border);
  box-shadow: 0 4px 16px var(--im-ctx-border);
}
.im-ctx-item {
  padding: var(--im-space-2) var(--im-space-4);
  cursor: pointer;
}
.im-ctx-item:hover {
  background: var(--im-ctx-hover);
}
.im-ctx-disabled {
  opacity: 0.4;
  cursor: default;
}
.im-ctx-disabled:hover {
  background: transparent;
}
.im-ctx-danger {
  color: var(--im-ctx-danger);
}
.im-ctx-separator {
  height: 1px;
  margin: 4px 0;
  background: var(--im-ctx-border);
}
</style>
