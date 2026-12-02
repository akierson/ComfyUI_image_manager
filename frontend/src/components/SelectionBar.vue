<script setup lang="ts">
import { computed } from 'vue'
import Button from 'primevue/button'
import { X } from 'lucide-vue-next'
import { useSelection } from '../selection'

const emit = defineEmits<{ remove: [uuids: string[]] }>()
const { selected, count, clear } = useSelection()
const countLabel = computed(() => `${count.value} ${count.value === 1 ? 'image' : 'images'}`)
</script>

<template>
  <div v-if="count > 0" class="im-selbar" data-testid="selection-bar">
    <span data-testid="selection-count">{{ countLabel }}</span>
    <Button
      class="im-selbar-clear"
      size="small"
      severity="secondary"
      aria-label="Clear selection"
      title="Clear selection"
      data-testid="selection-clear"
      @click="clear()"
    >
      <X :size="14" aria-hidden="true" />
    </Button>
    <Button
      label="Remove"
      size="small"
      severity="danger"
      data-testid="selection-remove"
      @click="emit('remove', [...selected])"
    />
  </div>
</template>

<style>
.im-selbar {
  position: fixed;
  left: 50%;
  bottom: var(--im-space-4);
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: var(--im-space-2);
  padding: var(--im-space-2) var(--im-space-3);
  border-radius: var(--im-radius-md);
  background: var(--im-bg-elevated);
  color: var(--im-text);
  border: var(--im-border-width) solid var(--im-border);
  box-shadow: var(--im-shadow-dropdown);
  font-size: var(--im-font-size-xs);
}
.im-selbar-clear.p-button {
  width: var(--im-control-height);
  height: var(--im-control-height);
  padding: 0;
}
</style>
