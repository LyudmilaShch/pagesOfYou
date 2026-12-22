<script setup lang="ts">
import ImageUploader from '@/components/ImageUploader.vue'
import { toStoredAssetPath } from '@/shared/config/assets'
defineProps<{ min: number; max: number; locked: boolean }>()
const images = defineModel<string[]>('images', { required: true })
defineEmits<{ uploading: [boolean] }>()

function move(index: number, offset: number) {
  const next = [...images.value]
  next.splice(index + offset, 0, ...next.splice(index, 1))
  images.value = next
}

function replace(index: number, url: string | null) {
  images.value = images.value.map((src, i) =>
    i === index ? (toStoredAssetPath(url) ?? '') : src,
  )
}
</script>
<template>
  <div class="images">
    <div v-for="(image, i) in images" :key="i + '-' + image" class="mb-4">
      <div class="d-flex align-center mb-2">
        <b>{{ i + 1 }} / {{ images.length }}</b>
        <v-spacer />
        <v-btn
          icon="mdi-arrow-up"
          variant="text"
          size="small"
          aria-label="Переместить выше"
          :disabled="locked || !i"
          @click="move(i, -1)"
        />
        <v-btn
          icon="mdi-arrow-down"
          variant="text"
          size="small"
          aria-label="Переместить ниже"
          :disabled="locked || i === images.length - 1"
          @click="move(i, 1)"
        />
        <v-btn
          variant="text"
          color="error"
          size="small"
          :disabled="locked || images.length <= min"
          @click="images = images.filter((_, index) => index !== i)"
          >Убрать</v-btn
        >
      </div>
      <ImageUploader
        :model-value="image"
        @update:model-value="replace(i, $event)"
        @uploading="$emit('uploading', $event)"
      />
    </div>
  </div>
  <v-btn
    variant="outlined"
    :disabled="locked || images.length >= max"
    @click="images = [...images, '']"
    >Добавить изображение</v-btn
  >
</template>
<style scoped>
.images {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 330px), 1fr));
  gap: 16px;
}
.images > div {
  min-width: 0;
}
</style>
