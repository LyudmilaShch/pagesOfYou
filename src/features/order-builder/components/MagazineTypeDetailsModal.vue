<template>
  <BaseModal
    :model-value="open"
    labelledby="magazine-details-title"
    @update:model-value="onVisibility"
  >
    <article v-if="type" class="details">
      <div class="details__cover">
        <img
          v-if="coverImageUrl"
          class="details__image"
          :src="coverImageUrl"
          :alt="type.name"
        />
        <div
          v-else
          class="details__image details__image--placeholder"
          role="img"
          :aria-label="type.name"
        />
      </div>

      <div class="details__content">
        <header class="details__intro">
          <h2 id="magazine-details-title" class="details__title">
            {{ type.name }}
          </h2>
          <p v-if="type.description" class="details__description">
            {{ type.description }}
          </p>
          <ul v-if="type.tags.length" class="details__tags">
            <li v-for="tag in type.tags" :key="tag" class="details__tag">
              {{ tag }}
            </li>
          </ul>
        </header>
        <MagazineOffers :type="type" detailed />
        <p v-if="type.printPrice != null" class="details__hint">
          При оформлении заказа вы сможете выбрать печатный журнал или PDF.
        </p>
        <v-btn color="primary" size="large" block @click="emit('continue')">
          Выбрать и продолжить
          <v-icon end>mdi-arrow-right</v-icon>
        </v-btn>
      </div>
    </article>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import BaseModal from '@/components/ui/BaseModal.vue'
import { resolveAssetUrl } from '@/shared/config/assets'
import type { MagazineType } from '../types/magazine-type'
import MagazineOffers from './MagazineOffers.vue'

const props = defineProps<{
  open: boolean
  type: MagazineType | null
}>()

const emit = defineEmits<{
  close: []
  continue: []
}>()

const coverImageUrl = computed(() => resolveAssetUrl(props.type?.image))

function onVisibility(value: boolean): void {
  if (!value) {
    emit('close')
  }
}
</script>

<style scoped lang="scss">
.details {
  display: grid;
  grid-auto-rows: max-content;
  grid-template-columns: minmax(0, 40%) minmax(0, 1fr);
  gap: 28px;
  overflow-y: auto;
  overscroll-behavior: contain;
  overflow-wrap: anywhere;
  padding-right: 8px;

  @include mobile-only {
    grid-template-columns: 28% minmax(0, 1fr);
    gap: 16px;
    padding-right: 0;
  }
}

.details__content {
  @include mobile-only {
    display: contents;
    > :not(header) {
      grid-column: 1 / -1;
    }
  }
}

.details__intro {
  padding-right: 30px;
  align-self: center;
}

.details__cover {
  align-self: start;
  position: relative;
  width: 100%;
  aspect-ratio: 3 / 4;
  overflow: hidden;
  border-radius: $radius-md;
  background: $bg-tertiary;
}

.details__image {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center top;

  &--placeholder {
    background: $bg-tertiary;
  }
}

.details__title {
  margin: 0 0 $spacing-2;
  font-family: $font-family-display;
  font-size: $font-size-h4;
  font-weight: $font-weight-medium;
  line-height: $line-height-subheading;
  letter-spacing: $letter-spacing-subheading;
  color: $text-primary;
}

.details__description {
  margin: 0;
  font-size: $font-size-body-sm;
  line-height: $line-height-body-sm;
  color: $text-secondary;
}

.details__tags {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
  margin: $spacing-3 0 0;
  padding: 0;
  list-style: none;
}

.details__tag {
  padding: $spacing-1 $spacing-3;
  border-radius: 9999px;
  background: $accent-tint;
  color: $text-primary;
  font-size: $font-size-caption;
  font-weight: $font-weight-medium;
  line-height: $line-height-caption;
}

.details__hint {
  margin: 16px 0;
  font-size: 14px;
  line-height: 1.5;
  color: $text-secondary;

  @include mobile-only {
    margin: 0;
  }
}

.details__content > .v-btn {
  text-transform: none;
  letter-spacing: normal;
  @include tablet-up {
    margin-top: 16px;
  }
}

@include mobile-only {
  .details__title {
    font: 600 18px/1.25 $font-family-body;
  }
  .details__description {
    font-size: 13px;
  }
  .details__tag {
    max-width: 100%;
  }
}
</style>
