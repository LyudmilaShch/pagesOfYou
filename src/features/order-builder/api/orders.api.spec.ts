import { expect, it, vi } from 'vitest'
import { http } from '@/shared/api/http'
import { ordersApi } from './orders.api'

it('sends a JSON object for PDF downloads and returns the binary response', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null })
  const original = http.defaults.adapter
  const pdf = new Blob(['%PDF-'], { type: 'application/pdf' })
  try {
    http.defaults.adapter = async (config) => {
      expect(config.method).toBe('post')
      expect(config.url).toBe('/orders/journal/layout/pdf')
      expect(config.data).toBe('{}')
      expect(config.responseType).toBe('blob')
      return { data: pdf, status: 200, statusText: 'OK', config, headers: {} }
    }
    expect(await ordersApi.downloadLayout('journal')).toBe(pdf)
  } finally {
    http.defaults.adapter = original
    vi.unstubAllGlobals()
  }
})
