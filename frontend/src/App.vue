<script setup lang="ts">
// Phase 1 shell: hosts the unchanged legacy page. Later phases move features out of it.
defineProps<{ legacySrc?: string }>()
</script>

<template>
  <div class="im-shell" data-testid="im-shell">
    <iframe
      class="im-legacy"
      title="Image Manager"
      :src="legacySrc ?? '/image-manager/legacy'"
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
