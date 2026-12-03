import { onBeforeUnmount, ref, type Ref } from 'vue'

// Width bands mirror src/styles/breakpoints.scss. Phone layout stays on useMobileViewport
// (`max-width: 767px`); this composable adds tablet width and a separate touch signal.
const MOBILE_QUERY = '(max-width: 767px)'
const TABLET_QUERY = '(min-width: 768px) and (max-width: 1279px)'
const TABLET_PORTRAIT_QUERY = `${TABLET_QUERY} and (orientation: portrait)`
const TABLET_LANDSCAPE_QUERY = `${TABLET_QUERY} and (orientation: landscape)`
const TOUCH_QUERY = '(hover: none), (pointer: coarse)'

function useMediaQuery(query: string): Ref<boolean> {
  const media = window.matchMedia(query)
  const matches = ref(media.matches)

  function onChange(event: MediaQueryListEvent): void {
    matches.value = event.matches
  }

  media.addEventListener('change', onChange)
  onBeforeUnmount(() => {
    media.removeEventListener('change', onChange)
  })

  return matches
}

export function useViewport() {
  return {
    isMobile: useMediaQuery(MOBILE_QUERY),
    isTablet: useMediaQuery(TABLET_QUERY),
    isTabletPortrait: useMediaQuery(TABLET_PORTRAIT_QUERY),
    isTabletLandscape: useMediaQuery(TABLET_LANDSCAPE_QUERY),
    isTouch: useMediaQuery(TOUCH_QUERY),
  }
}
