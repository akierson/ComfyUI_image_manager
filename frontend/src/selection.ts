import { computed, ref } from 'vue'

// Shared selection state (uuids). One instance per page, mirrors the grid's _selectedUUIDs.
const selected = ref<Set<string>>(new Set())

export function useSelection() {
  return {
    selected,
    count: computed(() => selected.value.size),
    add(uuid: string) {
      selected.value = new Set(selected.value).add(uuid)
    },
    toggle(uuid: string) {
      const next = new Set(selected.value)
      if (!next.delete(uuid)) next.add(uuid)
      selected.value = next
    },
    clear() {
      selected.value = new Set()
    },
  }
}
