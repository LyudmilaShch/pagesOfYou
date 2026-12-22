import { adminHttp } from '@/features/admin/api/admin-http'
import type { BackendResponse } from '@/types/api.types'
import type { PlatformSettings } from '@/shared/api/settings.api'

type AdminSettings = PlatformSettings & { updatedAt: string }
export type UpdatePlatformSettingsPayload = Partial<PlatformSettings> & {
  expectedUpdatedAt?: string
}

export const adminSettingsApi = {
  async get(): Promise<AdminSettings> {
    const { data } =
      await adminHttp.get<BackendResponse<AdminSettings>>('/admin/settings')
    return data.data
  },

  async update(payload: UpdatePlatformSettingsPayload): Promise<AdminSettings> {
    const { data } = await adminHttp.patch<BackendResponse<AdminSettings>>(
      '/admin/settings',
      payload,
    )
    return data.data
  },
}
