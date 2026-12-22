import {
  computed,
  inject,
  onUnmounted,
  provide,
  ref,
  shallowRef,
  type InjectionKey,
  type ShallowRef,
} from 'vue'
import { resolveHomeContent } from '@/data/home.content'
import { settingsApi, type PlatformSettings } from '@/shared/api/settings.api'
import { resolveAssetUrl } from '@/shared/config/assets'
import { getApiBaseUrl } from '@/shared/config/api'

type HomeSettings = Pick<
  PlatformSettings,
  'homeContent' | 'homeFaq' | 'productionDaysMin' | 'productionDaysMax'
>
const key: InjectionKey<ShallowRef<HomeSettings | undefined>> = Symbol('home')
const cacheKey = 'home:v1:' + getApiBaseUrl()

export function rememberHome(data: HomeSettings) {
  const { homeContent, homeFaq, productionDaysMin, productionDaysMax } = data
  try {
    localStorage.setItem(
      cacheKey,
      JSON.stringify({
        homeContent,
        homeFaq,
        productionDaysMin,
        productionDaysMax,
      }),
    )
  } catch {
    // Private browsing and storage limits must not prevent displaying live data.
  }
}

function cachedHome(): HomeSettings | undefined {
  try {
    const data = JSON.parse(
      localStorage.getItem(cacheKey) ?? 'null',
    ) as HomeSettings | null
    if (
      !data ||
      !Number.isInteger(data.productionDaysMin) ||
      !Number.isInteger(data.productionDaysMax)
    )
      return
    const content = data.homeContent
    if (
      content &&
      (!Array.isArray(content.steps) ||
        !Array.isArray(content.samples) ||
        !Array.isArray(content.reviews))
    )
      return
    return data
  } catch {
    return undefined
  }
}

export function createHomeState() {
  const settings = shallowRef<HomeSettings>()
  const loading = ref(false)
  const offline = ref(false)
  async function refresh() {
    if (loading.value) return
    loading.value = true
    try {
      const data = await settingsApi.get()
      rememberHome(data)
      settings.value = data
      offline.value = false
    } catch {
      settings.value ??= cachedHome()
      offline.value = true
    } finally {
      loading.value = false
    }
  }
  return { settings, loading, offline, refresh }
}

export function provideHomeContent() {
  const state = createHomeState()
  provide(key, state.settings)
  void state.refresh()
  const retry = () => {
    if (state.offline.value) void state.refresh()
  }
  window.addEventListener('online', retry)
  onUnmounted(() => window.removeEventListener('online', retry))
  return state
}
export function useHomeContent() {
  const settings = useHomeSettings()
  return computed(() => resolveHomeContent(settings.value?.homeContent))
}
export function useHomeSettings() {
  return inject(key, shallowRef<HomeSettings>())
}
export const homeImage = (url: string) => resolveAssetUrl(url) ?? url
