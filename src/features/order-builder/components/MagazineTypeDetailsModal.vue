<template>
  <BaseModal
    :model-value="open"
    labelledby="magazine-details-title"
    fill-mobile
    @update:model-value="onVisibility"
  >
    <article v-if="type" class="details">
      <header class="details__hero">
        <div class="details__cover">
          <img
            v-if="coverImageUrl"
            class="details__image"
            :src="coverImageUrl"
            :alt="type.name"
          />
          <div v-else class="details__image details__image--placeholder" role="img" :aria-label="type.name" />
        </div>

        <div class="details__intro">
          <h2 id="magazine-details-title" class="details__title">{{ type.name }}</h2>
          <p v-if="type.description" class="details__description">{{ type.description }}</p>
          <ul v-if="type.tags.length" class="details__tags">
            <li v-for="tag in type.tags" :key="tag" class="details__tag">{{ tag }}</li>
          </ul>
        </div>
      </header>

      <MagazineOffers v-if="offers.length" :offers="offers" layout="stack" />

      <section v-if="explanation" class="details__note">
        <button
          type="button"
          class="details__disclosure"
          :aria-expanded="priceOpen"
          @click="priceOpen = !priceOpen"
        >
          <v-icon class="details__note-icon" size="20" aria-hidden="true">mdi-information-outline</v-icon>
          <span class="details__disclosure-title">Как рассчитывается цена?</span>
          <v-icon
            class="details__chevron"
            :class="{ 'is-open': priceOpen }"
            size="20"
            aria-hidden="true"
          >
            mdi-chevron-down
          </v-icon>
        </button>
        <div v-if="priceOpen" class="details__disclosure-body">
          <p>{{ explanation }}</p>
          <button
            v-if="explanationDetails && !moreOpen"
            type="button"
            class="details__more"
            @click="moreOpen = true"
          >
            Подробнее
            <v-icon size="16" aria-hidden="true">mdi-chevron-down</v-icon>
          </button>
          <p v-if="moreOpen && explanationDetails">{{ explanationDetails }}</p>
        </div>
      </section>

      <section class="details__note">
        <button
          type="button"
          class="details__disclosure"
          :aria-expanded="deliveryOpen"
          @click="deliveryOpen = !deliveryOpen"
        >
          <v-icon class="details__note-icon" size="20" aria-hidden="true">mdi-truck-outline</v-icon>
          <span class="details__disclosure-copy">
            <span class="details__disclosure-title">Доставка</span>
            <span class="details__disclosure-hint">Доступна при заказе журнала с печатью</span>
          </span>
          <v-icon
            class="details__chevron"
            :class="{ 'is-open': deliveryOpen }"
            size="20"
            aria-hidden="true"
          >
            mdi-chevron-down
          </v-icon>
        </button>
        <div v-if="deliveryOpen" class="details__disclosure-body">
          <p>Подробные условия и стоимость доставки появятся здесь позже.</p>
        </div>
      </section>
    </article>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import BaseModal from '@/components/ui/BaseModal.vue'
import { resolveAssetUrl } from '@/shared/config/assets'
import type { MagazineType } from '../types/magazine-type'
import { magazineOffers } from '../utils/magazine-catalog-display.util'
import MagazineOffers from './MagazineOffers.vue'

const props = defineProps<{
  open: boolean
  type: MagazineType | null
}>()

const emit = defineEmits<{
  close: []
}>()

const priceOpen = ref(true)
const moreOpen = ref(false)
const deliveryOpen = ref(false)

watch(
  () => props.type?.id,
  () => {
    priceOpen.value = true
    moreOpen.value = false
    deliveryOpen.value = false
  },
)

const coverImageUrl = computed(() => resolveAssetUrl(props.type?.image))
const offers = computed(() => (props.type ? magazineOffers(props.type) : []))
const explanation = computed(() => props.type?.priceExplanation?.trim() || null)
const explanationDetails = computed(() => props.type?.priceExplanationDetails?.trim() || null)

function onVisibility(value: boolean): void {
  if (!value) {
    emit('close')
  }
}
</script>

<style scoped lang="scss">
.details {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  // Stay inside the dialog (overlay + panel padding) and scroll the rest.
  // Children do not shrink, so an open accordion keeps its text and «Подробнее».
  flex: 1 1 auto;
  min-height: 0;
  max-height: calc(100dvh - #{$spacing-20} - #{$spacing-8});
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-bottom: $spacing-4;

  > * {
    flex-shrink: 0;
  }
}

.details__hero {
  display: grid;
  grid-template-columns: 132px minmax(0, 1fr);
  gap: $spacing-4;
  align-items: start;
  padding-right: $spacing-8;

  @include tablet-up {
    grid-template-columns: 200px minmax(0, 1fr);
    gap: $spacing-6;
  }

  @include desktop-up {
    grid-template-columns: 240px minmax(0, 1fr);
  }
}

.details__cover {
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

.details__note {
  // Rounded corners only. flex-shrink stays 0 (set on every child) so the open
  // body is not squeezed out of a short pane — the pane scrolls instead.
  overflow: hidden;
  background: $accent-tint;
  border-radius: $radius-md;
}

.details__disclosure {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  width: 100%;
  min-height: 44px;
  padding: $spacing-3 $spacing-4;
  border: none;
  background: transparent;
  color: $text-primary;
  text-align: left;
  cursor: pointer;

  &:focus-visible {
    @include focus-ring;
  }
}

.details__note-icon {
  flex-shrink: 0;
  color: $accent;
}

.details__disclosure-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.details__disclosure-title {
  flex: 1;
  font-size: $font-size-body-sm;
  font-weight: $font-weight-semibold;
  line-height: $line-height-caption;
}

.details__disclosure-copy .details__disclosure-title {
  flex: none;
}

.details__disclosure-hint {
  font-size: $font-size-caption;
  font-weight: $font-weight-regular;
  line-height: $line-height-caption;
  color: $text-secondary;
}

.details__chevron {
  flex-shrink: 0;
  margin-left: auto;
  color: $text-secondary;
  transition: transform 200ms $ease-out-editorial;

  &.is-open {
    transform: rotate(180deg);
  }
}

.details__disclosure-body {
  padding: 0 $spacing-4 $spacing-4 $spacing-12;
  font-size: $font-size-body-sm;
  line-height: $line-height-body-sm;
  color: $text-secondary;

  p {
    margin: 0;
  }

  p + p {
    margin-top: $spacing-2;
  }

  @include mobile-only {
    padding-left: $spacing-4;
  }
}

.details__more {
  display: inline-flex;
  align-items: center;
  gap: $spacing-1;
  min-height: 44px;
  margin-top: $spacing-1;
  padding: 0;
  border: none;
  background: none;
  color: $accent-deep;
  font-size: $font-size-body-sm;
  font-weight: $font-weight-semibold;
  cursor: pointer;

  &:focus-visible {
    @include focus-ring;
  }
}
</style>
