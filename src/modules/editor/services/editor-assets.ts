import { ref } from 'vue'

import { adminPhotoFramesApi, type AdminPhotoFrame } from '@/shared/api/admin/photo-frames.api'
import { adminCustomPhotoMasksApi, type AdminCustomPhotoMask } from '@/shared/api/admin/custom-photo-masks.api'
import { uploadAdminImage } from '@/shared/api/admin/uploads.api'

/** Where the editor gets its reference-data (frame/mask libraries) and image uploads from.
 * The editor is admin-only, so this always talks to the admin endpoints. */
export interface EditorAssetsProvider {
  uploadImage(file: File): Promise<{ url: string }>
  listPhotoFrames(): Promise<AdminPhotoFrame[]>
  listCustomPhotoMasks(): Promise<AdminCustomPhotoMask[]>
}

export const adminEditorAssetsProvider: EditorAssetsProvider = {
  uploadImage: uploadAdminImage,
  listPhotoFrames: () => adminPhotoFramesApi.list(),
  listCustomPhotoMasks: () => adminCustomPhotoMasksApi.list(),
}

export const editorAssets = ref<EditorAssetsProvider>(adminEditorAssetsProvider)
