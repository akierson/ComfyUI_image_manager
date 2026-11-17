import { computed, ref } from 'vue'
import { useSelection } from './selection'

export interface LightboxEntry {
  uuid: string
  name: string
  rootUuid?: string
}

// Shared lightbox state. The nav list is a snapshot taken at open time (grid order).
const current = ref<LightboxEntry | null>(null)
const navList = ref<LightboxEntry[]>([])

export function useLightbox() {
  const idx = computed(() => {
    const i = navList.value.findIndex((e) => e.uuid === current.value?.uuid)
    return i === -1 ? 0 : i
  })
  return {
    current,
    navList,
    isOpen: computed(() => current.value !== null),
    hasPrev: computed(() => idx.value > 0),
    hasNext: computed(() => idx.value < navList.value.length - 1),
    open(uuid: string, name: string, rootUuid?: string, nav: LightboxEntry[] = []) {
      useSelection().clear() // opening the lightbox deselects (ADR 0007)
      navList.value = nav
      current.value = { uuid, name, rootUuid }
    },
    navigate(delta: number) {
      if (!current.value || navList.value.length === 0) return
      const i = Math.max(0, Math.min(navList.value.length - 1, idx.value + delta))
      current.value = navList.value[i]
    },
    close() {
      current.value = null
    },
  }
}
