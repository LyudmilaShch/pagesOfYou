import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultHome, resolveHomeContent } from '@/data/home.content'
import { settingsApi, type PlatformSettings } from '@/shared/api/settings.api'
import { createHomeState } from './useHomeContent'

const published = {
  productionDaysMin: 2,
  productionDaysMax: 4,
  homeContent: {
    ...defaultHome,
    price: 1450,
    phone: '+7 000 000-00-00',
    heroImage: '/images/new.png',
  },
  homeFaq: [{ question: 'Когда?', answer: 'Сегодня' }],
} as PlatformSettings

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('home settings during an outage', () => {
  it('restores the last published values and replaces them on retry', async () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: store.get.bind(store),
      setItem: store.set.bind(store),
    })
    vi.spyOn(settingsApi, 'get')
      .mockResolvedValueOnce(published)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ...published, homeContent: defaultHome })
    await createHomeState().refresh()
    const page = createHomeState()
    await page.refresh()
    expect(page.offline.value).toBe(true)
    expect(page.settings.value).toEqual(published)
    await page.refresh()
    expect(page.offline.value).toBe(false)
    expect(page.settings.value?.homeContent?.price).toBe(defaultHome.price)
  })

  it.each([null, 'not JSON', '{}'])(
    'does not invent settings when cached data is %s',
    async (value) => {
      vi.stubGlobal('localStorage', { getItem: () => value })
      vi.spyOn(settingsApi, 'get').mockRejectedValue(new Error('offline'))
      const page = createHomeState()
      await page.refresh()
      expect(page.offline.value).toBe(true)
      expect(page.settings.value).toBeUndefined()
    },
  )

  it('keeps live settings if the browser cannot store the cache', async () => {
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new Error('quota')
      },
    })
    vi.spyOn(settingsApi, 'get').mockResolvedValue(published)
    const page = createHomeState()
    await page.refresh()
    expect(page.offline.value).toBe(false)
    expect(page.settings.value).toEqual(published)
  })
})

it('keeps illustrations with their steps when reordering old and new instructions', () => {
  const steps = defaultHome.steps
    .map(({ title, text }) => ({ title, text }))
    .reverse()
  const home = resolveHomeContent({ ...defaultHome, steps })
  expect(home.steps.map((step) => step.illustration)).toEqual([4, 3, 2, 1])
  home.steps[0]!.title = 'Другой заголовок'
  home.steps[1]!.illustration = 0
  home.steps.reverse()
  expect(
    resolveHomeContent(home).steps.map((step) => step.illustration),
  ).toEqual([1, 2, 0, 4])
})
