<script setup lang="ts">
import Button from 'primevue/button'
import { useSelection } from '../selection'

const emit = defineEmits<{ remove: [uuids: string[]] }>()
const { selected, count, clear } = useSelection()
</script>

<template>
  <div v-if="count > 0" class="im-selbar" data-testid="selection-bar">
    <span data-testid="selection-count">{{ count }} selected</span>
    <Button
      label="Clear"
      size="small"
      severity="secondary"
      data-testid="selection-clear"
      @click="clear()"
    />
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
:root,
[data-theme='dark'] {
  --im-selbar-bg: var(--p-content-background, #2a2a2a);
  --im-selbar-text: var(--p-text-color, #e0e0e0);
  --im-selbar-border: var(--p-content-border-color, #444444);
}
[data-theme='light'] {
  --im-selbar-bg: var(--p-content-background, #ffffff);
  --im-selbar-text: var(--p-text-color, #222222);
  --im-selbar-border: var(--p-content-border-color, #cccccc);
}
.im-selbar {
  position: fixed;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--im-radius-md);
  background: var(--im-selbar-bg);
  color: var(--im-selbar-text);
  border: 1px solid var(--im-selbar-border);
}
</style>
