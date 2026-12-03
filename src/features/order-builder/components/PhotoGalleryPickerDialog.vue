<template>
  <v-dialog :model-value="open" max-width="640" :z-index="zIndex" @update:model-value="handleModelUpdate">
    <v-card>
      <v-card-title class="photo-gallery-picker__title">
        Выбрать из галереи
        <v-btn icon="mdi-close" variant="text" size="small" aria-label="Закрыть" @click="emit('close')" />
      </v-card-title>

      <v-card-text>
        <p v-if="coverHint" class="photo-gallery-picker__cover-banner" role="note">
          {{ COVER_GALLERY_BANNER }}
        </p>
        <div v-if="loading" class="photo-gallery-picker__state">
          <v-progress-circular indeterminate color="primary" />
        </div>

        <div v-else-if="photos.length === 0" class="photo-gallery-picker__state">
          <v-icon size="28" color="grey">mdi-image-multiple-outline</v-icon>
          <p>Загруженных фото нет</p>
          <v-btn color="primary" variant="flat" :loading="uploading" @click="fileInputRef?.click()">
            Загрузить фото
          </v-btn>
        </div>

        <div v-else class="photo-gallery-picker__grid">
          <button
            type="button"
            class="photo-gallery-picker__item photo-gallery-picker__item--upload"
            aria-label="Загрузить фото"
            :disabled="uploading"
            @click="fileInputRef?.click()"
          >
            <v-progress-circular v-if="uploading" indeterminate size="20" width="2" color="primary" />
            <v-icon v-else size="26" color="primary">mdi-plus</v-icon>
          </button>
          <button
            v-for="photo in photos"
            :key="photo.id"
            type="button"
            class="photo-gallery-picker__item"
            @click="emit('select', photo.url)"
          >
            <img :src="photo.url" :alt="photo.originalName ?? ''" @load="onImageLoad(photo.id, $event)" />
            <span v-if="uploadWarningLevel(photo)" class="photo-gallery-picker__resolution">
              <PrintResolutionBadge
                :level="uploadWarningLevel(photo)!"
                :message="uploadResolutionMessage(uploadWarningLevel(photo)!)"
              />
            </span>
          </button>
        </div>

        <PhotoUploadFormatsHint />
        <PhotoUploadErrorList :messages="uploadErrors" />
        <input
          ref="fileInputRef"
          type="file"
          :accept="PHOTO_FILE_ACCEPT"
          multiple
          class="photo-gallery-picker__file-input"
          @change="handleFilesSelected"
        />
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'

import { getImageDimensions } from '@/shared/utils/image-dimensions.util'
import { PHOTO_FILE_ACCEPT } from '@/shared/constants/photo-upload.constants'
import { runPhotoUploads } from '@/shared/utils/photo-upload-error.util'
import PrintResolutionBadge from '@/modules/editor/components/PrintResolutionBadge.vue'
import { useUploadResolutionWarning } from '@/modules/editor/composables/use-upload-resolution-warning'
import { uploadResolutionMessage } from '@/modules/editor/utils/print-resolution.util'
import { photoGalleryApi, type GalleryPhoto, type PhotoGalleryScope } from '../api/photo-gallery.api'
import { COVER_GALLERY_BANNER } from '../utils/photo-upload-copy.util'
import PhotoUploadFormatsHint from './PhotoUploadFormatsHint.vue'
import PhotoUploadErrorList from './PhotoUploadErrorList.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    scope: PhotoGalleryScope
    /** Above BaseModal (z-index 2500) when this picker is opened from inside one. */
    zIndex?: number
    /** Cover slot: show the vertical-photo guidance above the grid. */
    coverHint?: boolean
  }>(),
  { zIndex: 2600, coverHint: false },
)

const emit = defineEmits<{
  close: []
  select: [url: string]
  /** A file just landed in the gallery. Parents that show their own strip should prepend it.
   * Choosing a slot is still a separate `select`. */
  uploaded: [photo: GalleryPhoto]
  /** True while a computer upload from this dialog is in flight. Step 2 uses it so a phone-upload
   * poll does not auto-place a photo the visitor is about to choose a slot for. */
  busy: [active: boolean]
}>()

const photos = ref<GalleryPhoto[]>([])
const loading = ref(false)
const uploading = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
const uploadErrors = ref<string[]>([])
const { onImageLoad, uploadWarningLevel } = useUploadResolutionWarning()

async function loadPhotos(): Promise<void> {
  loading.value = true
  try {
    photos.value = await photoGalleryApi.list(props.scope)
  } catch {
    photos.value = []
  } finally {
    loading.value = false
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      void loadPhotos()
    }
  },
)

function handleModelUpdate(value: boolean): void {
  if (!value) {
    emit('close')
  }
}

/** Lets the empty state ("Загруженных фото нет") add photos without closing the picker first —
 * uploaded photos land in `photos` and the user then picks one the same way as any other, they
 * aren't auto-selected. */
async function handleFilesSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = input.files ? Array.from(input.files) : []
  input.value = ''
  if (files.length === 0) {
    return
  }

  uploading.value = true
  uploadErrors.value = []
  emit('busy', true)
  try {
    uploadErrors.value = await runPhotoUploads(files, async (file) => {
      const dimensions = await getImageDimensions(file).catch(() => undefined)
      const uploaded = await photoGalleryApi.upload(props.scope, file, dimensions)
      photos.value = [uploaded, ...photos.value]
      emit('uploaded', uploaded)
    })
  } finally {
    uploading.value = false
    emit('busy', false)
  }
}
</script>

<style scoped lang="scss">
.photo-gallery-picker__title {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.photo-gallery-picker__cover-banner {
  margin: 0 0 $spacing-3;
  padding: $spacing-3;
  border-radius: $radius-md;
  background: $bg-muted;
  color: $text-secondary;
  font-size: $font-size-caption;
  line-height: 1.45;
}

.photo-gallery-picker__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $spacing-3;
  padding: $spacing-8 $spacing-4;
  color: $text-muted;
  text-align: center;
}

.photo-gallery-picker__file-input {
  display: none;
}

.photo-gallery-picker__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: $spacing-2;
  max-height: 60vh;
  overflow-y: auto;

  @include tablet-portrait {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.photo-gallery-picker__item {
  position: relative;
  aspect-ratio: 1;
  border: 1px solid $border-light;
  border-radius: $radius-md;
  overflow: hidden;
  padding: 0;
  cursor: pointer;
  background: $bg-muted;
  transition: border-color 0.15s ease;

  &:hover {
    border-color: $text-primary;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.photo-gallery-picker__resolution {
  position: absolute;
  top: 4px;
  left: 4px;
  z-index: 1;
}

.photo-gallery-picker__item--upload {
  display: flex;
  align-items: center;
  justify-content: center;
  border-style: dashed;
  background: $bg-elevated;

  &:disabled {
    cursor: default;
    opacity: 0.6;
  }
}
</style>
