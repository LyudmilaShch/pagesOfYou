import { onBeforeUnmount, ref } from 'vue'

import { readPhotoDropTarget } from '../utils/photo-touch-drag.util'

export interface PhotoTouchDrag {
  url: string
  x: number
  y: number
}

/** Touch drag of a gallery thumb onto a book photo slot. Mouse drags stay on the native HTML5
 * path (`draggable` / `dragstart`). A finger or pen starts the drag at any width — a tablet and
 * a touch desktop (iPad Pro landscape) included. The thumb uses `touch-action: none` on those
 * devices, otherwise the browser scrolls and cancels the pointer. */
export function usePhotoTouchDrag(
  onDrop: (target: { pageId: string; elementId: string }, url: string) => void,
) {
  const drag = ref<PhotoTouchDrag | null>(null)

  function stop(): void {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
  }

  function onMove(event: PointerEvent): void {
    if (!drag.value) {
      return
    }
    event.preventDefault()
    drag.value = { ...drag.value, x: event.clientX, y: event.clientY }
  }

  function onUp(event: PointerEvent): void {
    stop()
    const current = drag.value
    drag.value = null
    if (!current) {
      return
    }
    const target = readPhotoDropTarget(document.elementFromPoint(event.clientX, event.clientY))
    if (target) {
      onDrop(target, current.url)
    }
  }

  function onCancel(): void {
    stop()
    drag.value = null
  }

  function onPointerDown(event: PointerEvent, url: string): void {
    if (event.pointerType === 'mouse') {
      return
    }
    event.preventDefault()
    drag.value = { url, x: event.clientX, y: event.clientY }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  onBeforeUnmount(() => {
    stop()
  })

  return { drag, onPointerDown }
}
