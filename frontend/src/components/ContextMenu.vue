<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  Copy, ExternalLink, FolderInput, FolderOpen, GitFork, Link2, Send, Trash2, Undo2, Unlink,
} from 'lucide-vue-next'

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

// gridOnly items act on the grid selection. Delete is one, so its separator
// never needs its own check.
const allItems = computed(() => [
  { action: 'open', icon: ExternalLink, label: 'Open' },
  { action: 'reveal', icon: FolderOpen, label: 'Show in file manager' },
  { action: 'link', icon: Link2, label: 'Link selected to…', gridOnly: true },
  { action: 'send-to-comfy', icon: Send, label: 'Send to Comfy' },
  { action: 'fork', icon: GitFork, label: 'Fork chain' },
  { action: 'unfork', icon: Undo2, label: 'Unfork', disabled: !props.isForkedRoot },
  { action: 'move', icon: FolderInput, label: 'Move to folder', gridOnly: true },
  { action: 'unlink-parent', icon: Unlink, label: 'Unlink parent', disabled: !props.hasParent },
  { action: 'copy-uuid', icon: Copy, label: 'Copy UUID' },
  { action: 'delete', icon: Trash2, label: 'Delete', danger: true, separatorBefore: true, gridOnly: true },
])
const visibleItems = computed(() => allItems.value.filter((item) => props.gridOnly || !item.gridOnly))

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
    <template v-for="item in visibleItems" :key="item.action">
      <div v-if="item.separatorBefore" class="im-ctx-separator" role="separator" />
      <div
        role="menuitem"
        class="im-ctx-item"
        :class="{ 'im-ctx-disabled': item.disabled, 'im-ctx-danger': item.danger }"
        :aria-disabled="item.disabled ? 'true' : undefined"
        @click="choose(item)"
      >
        <component :is="item.icon" :size="14" aria-hidden="true" />
        <span>{{ item.label }}</span>
      </div>
    </template>
  </div>
</template>

<style>
.im-ctx {
  position: fixed;
  z-index: 8000;
  min-width: 160px;
  padding: var(--im-space-1) 0;
  border-radius: var(--im-radius-md);
  background: var(--im-bg-elevated);
  color: var(--im-text);
  border: var(--im-border-width) solid var(--im-border);
  box-shadow: var(--im-shadow-dropdown);
  font-size: var(--im-font-size-xs);
}
.im-ctx-item {
  display: flex;
  align-items: center;
  gap: var(--im-space-2);
  padding: var(--im-space-1) var(--im-space-3);
  cursor: pointer;
}
.im-ctx-item:hover {
  background: var(--im-bg-subtle);
}
.im-ctx-disabled {
  opacity: 0.4;
  cursor: default;
}
.im-ctx-disabled:hover {
  background: transparent;
}
.im-ctx-danger {
  color: var(--im-danger);
}
.im-ctx-separator {
  height: 1px;
  margin: var(--im-space-1) 0;
  background: var(--im-border);
}
</style>
