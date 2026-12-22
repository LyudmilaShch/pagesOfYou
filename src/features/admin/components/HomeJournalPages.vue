<script setup lang="ts">
import { computed, ref } from 'vue'
import MagazineModal from '@/components/magazine/MagazineModal.vue'
import { homeImage } from '@/composables/useHomeContent'
import { uploadAdminImage } from '@/shared/api/admin/uploads.api'
import { toStoredAssetPath } from '@/shared/config/assets'
import {
  MAX_IMAGE_UPLOAD_SIZE_BYTES,
  formatMaxImageUploadSizeLabel,
} from '@/shared/constants/upload.constants'
import HomeImageList from './HomeImageList.vue'

defineProps<{ title: string; locked: boolean; required?: boolean }>()
const pages = defineModel<string[]>({ required: true })
const emit = defineEmits<{ uploading: [boolean] }>()
const input = ref<HTMLInputElement>()
const preview = ref(false)
const progress = ref('')
const error = ref('')
const maxPages = 60
const previewPages = computed(() => pages.value.map(homeImage))

async function addPages(event: Event) {
  const element = event.target as HTMLInputElement
  const files = Array.from(element.files ?? []).sort((a, b) =>
    a.name.localeCompare(b.name, 'ru', { numeric: true }),
  )
  element.value = ''
  error.value = ''
  if (!files.length) return
  if (files.length + pages.value.length > maxPages) {
    error.value =
      'В журнале может быть до 60 страниц. Можно добавить ещё ' +
      (maxPages - pages.value.length) +
      '.'
    return
  }
  const invalid = files.find(
    (file) =>
      !['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(
        file.type,
      ) || file.size > MAX_IMAGE_UPLOAD_SIZE_BYTES,
  )
  if (invalid) {
    error.value =
      'Проверьте файл «' +
      invalid.name +
      '». Подходят JPG, PNG и WebP до ' +
      formatMaxImageUploadSizeLabel() +
      '.'
    return
  }
  emit('uploading', true)
  let loaded = 0
  try {
    for (const file of files) {
      progress.value = 'Загрузка ' + (loaded + 1) + ' из ' + files.length
      const { url } = await uploadAdminImage(file)
      const path = toStoredAssetPath(url)
      if (!path) throw new Error()
      pages.value = [...pages.value, path]
      loaded++
    }
  } catch {
    error.value =
      'Не удалось загрузить «' +
      files[loaded]?.name +
      '». Добавлено страниц: ' +
      loaded +
      '. Повторите загрузку оставшихся файлов.'
  } finally {
    progress.value = ''
    emit('uploading', false)
  }
}
</script>
<template>
  <p v-if="!required" class="mb-2">
    Без страниц откроются фотографии. Добавьте страницы, чтобы посетители могли
    листать журнал.
  </p>
  <p class="mb-3">
    От 2 до 60 изображений, по одному на страницу. Первое — обложка. При
    загрузке нескольких файлов порядок определяется по именам (1, 2, …, 10).
  </p>
  <input
    ref="input"
    hidden
    multiple
    type="file"
    accept="image/jpeg,image/jpg,image/png,image/webp,.jfif"
    @change="addPages"
  />
  <div class="d-flex flex-wrap ga-2 mb-3">
    <v-btn
      variant="outlined"
      :disabled="locked || pages.length >= maxPages"
      @click="input?.click()"
      >Загрузить страницы</v-btn
    >
    <v-btn
      variant="tonal"
      :disabled="locked || pages.length < 2 || pages.includes('')"
      @click="preview = true"
      >Предпросмотр</v-btn
    >
  </div>
  <p v-if="progress" role="status">{{ progress }}</p>
  <v-alert
    v-if="error"
    type="error"
    class="mb-3"
    closable
    @click:close="error = ''"
    >{{ error }}</v-alert
  >
  <div :inert="!!progress">
    <HomeImageList
      v-model:images="pages"
      :min="required ? 2 : 0"
      :max="maxPages"
      :locked="locked"
      @uploading="emit('uploading', $event)"
    />
  </div>
  <MagazineModal
    v-if="preview"
    v-model="preview"
    :pages="previewPages"
    :magazine="{ recipient: title || 'Журнал', occasion: 'Предпросмотр' }"
  />
</template>
