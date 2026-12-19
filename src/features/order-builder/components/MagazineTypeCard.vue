<template>
  <article
    class="magazine-card"
    :class="{ 'magazine-card--selected': isSelected }"
  >
    <input
      class="magazine-card__select"
      type="radio"
      name="magazine-type"
      :value="type.id"
      :checked="isSelected"
      :aria-label="type.name"
      :aria-describedby="`offers-${type.id}`"
      @change="$emit('select', type)"
      @keydown.enter.prevent="$emit('select', type)"
    />
    <!-- Cover image (3:4 ratio) -->
    <div class="magazine-card__cover">
      <img
        v-if="coverImageUrl"
        class="magazine-card__image"
        :src="coverImageUrl"
        :alt="type.name"
        loading="lazy"
        decoding="async"
      />
      <div
        v-else
        class="magazine-card__image magazine-card__image--placeholder"
        role="img"
        :aria-label="type.name"
      />

      <transition name="type-badge">
        <div
          v-if="badge"
          :class="[
            'magazine-card__type-badge',
            `magazine-card__type-badge--${badge.tone}`,
          ]"
        >
          <v-icon size="14" aria-hidden="true">{{ badge.icon }}</v-icon>
          {{ badge.text }}
        </div>
      </transition>

      <!-- Selected check sits on the corner the marketing badge does not use. -->
      <transition name="badge">
        <div
          v-if="isSelected"
          class="magazine-card__sel-badge"
          aria-hidden="true"
        >
          <v-icon size="16" style="color: white">mdi-check</v-icon>
        </div>
      </transition>
    </div>

    <!-- Text -->
    <div class="magazine-card__body">
      <h3 class="magazine-card__name">{{ type.name }}</h3>
      <MagazineOffers :id="`offers-${type.id}`" :type="type" />
      <button
        type="button"
        class="magazine-card__more"
        aria-haspopup="dialog"
        :aria-label="`Подробнее о журнале «${type.name}»`"
        @click="$emit('details', type)"
      >
        Подробнее
        <v-icon size="16" aria-hidden="true">mdi-chevron-right</v-icon>
      </button>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { resolveAssetUrl } from '@/shared/config/assets'
import type { MagazineType } from '../types/magazine-type'
import { magazineBadge } from '../utils/magazine-catalog-display.util'
import MagazineOffers from './MagazineOffers.vue'

interface Props {
  type: MagazineType
  isSelected?: boolean
}

const props = withDefaults(defineProps<Props>(), { isSelected: false })
defineEmits<{
  select: [type: MagazineType]
  details: [type: MagazineType]
}>()

const coverImageUrl = computed(() => resolveAssetUrl(props.type.image))
const badge = computed(() => magazineBadge(props.type))

</script>

<style scoped lang="scss">
.magazine-card {
  position: relative;
  display: flex;
  flex-direction: column;
  background: $bg-elevated;
  border-radius: $radius-md;
  border: 1.5px solid $border-light;
  box-shadow: $shadow-sm;
  cursor: pointer;
  outline: none;
  transition:
    transform 300ms $ease-out-editorial,
    box-shadow 300ms $ease-out-editorial,
    border-color 200ms $ease-out-editorial;
  user-select: none;
  overflow: hidden;

  // Hover
  @media (hover: hover) {
    &:hover {
      transform: translateY(-4px);
      box-shadow: $shadow-lg;
      border-color: $border-strong;
    }
  }

  &__select {
    position: absolute;
    inset: 0;
    z-index: 3;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }

  &:has(&__select:focus-visible) {
    @include focus-ring;
  }

  // Selected
  &--selected {
    border-color: $accent-deep;
    box-shadow: inset 0 0 0 1px $accent-deep;

    @media (hover: hover) {
      &:hover {
        border-color: $accent-deep;
      }
    }

    .magazine-card__image {
      transform: scale(1.03);
    }
  }

  // ── Cover ──────────────────────────────────────────────────────────────────
  &__cover {
    position: relative;
    width: 100%;
    // 3:4 aspect ratio
    aspect-ratio: 3 / 4;
    overflow: hidden;
    background-color: $bg-tertiary;
    border-radius: $radius-md $radius-md 0 0;

    // Landscape tablets: a full-width 3:4 cover is taller than the space above the
    // sticky bar, so the price sits under «Назад / Продолжить». The photo is
    // position:absolute, so height:auto collapses the box to nothing — give it a
    // definite height and the matching 3:4 width, centered in the full-width card.
    @include tablet-landscape {
      align-self: center;
      flex-shrink: 0;
      // Definite size: the image is out of flow, so an auto height collapses to 0
      // even with max-height. 3/4 of this height keeps the portrait ratio.
      height: clamp(180px, calc(100dvh - 450px), 340px);
      width: min(100%, calc(clamp(180px, 100dvh - 450px, 340px) * 3 / 4));
      margin-inline: auto;
      aspect-ratio: 3 / 4;
    }
  }

  &__image {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center top;
    transition: transform 400ms $ease-out-editorial;

    &--placeholder {
      background-color: $bg-tertiary;
    }
  }

  @media (hover: hover) {
    &:hover .magazine-card__image {
      transform: scale(1.04);
    }
  }

  &__type-badge {
    position: absolute;
    left: $spacing-3;
    top: $spacing-3;
    display: inline-flex;
    align-items: center;
    gap: $spacing-1;
    z-index: 1;
    max-width: calc(100% - 60px);
    overflow-wrap: anywhere;
    padding: $spacing-1 $spacing-3 $spacing-1 $spacing-2;
    border-radius: 9999px;
    font-family: $font-family-body;
    font-size: $font-size-caption;
    font-weight: $font-weight-semibold;
    line-height: $line-height-caption;
    box-shadow: $shadow-sm;


    // «Акция» — brand pink, white type.
    &--promo {
      background: $accent;
      color: $text-inverse;
    }

    // «Хит продаж» — closest warm fill in the theme (warning tinted over the card).
    &--hit {
      background: #ffe4b9;
      color: $text-primary;
    }

    &--soft {
      background: $accent-tint;
      color: $text-primary;
    }

    &--ink {
      background: $black;
      color: $text-inverse;
    }

    @include mobile-only {
      top: $spacing-1;
      left: $spacing-1;
      padding: 2px $spacing-2 2px $spacing-1;
    }
  }

  &__sel-badge {
    position: absolute;
    right: $spacing-3;
    top: $spacing-3;
    z-index: 2;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: $accent-deep;
    @include mobile-only {
      top: $spacing-1;
      right: $spacing-1;
    }
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: $shadow-sm;
  }

  // ── Text ───────────────────────────────────────────────────────────────────
  &__body {
    padding: $spacing-4;
    display: flex;
    flex-direction: column;
    gap: $spacing-1;
    flex: 1;

    @include mobile-only {
      padding: 12px clamp(6px, 5vw - 10px, 10px);
      gap: 2px;
    }

    @include tablet-up {
      padding: $spacing-4 $spacing-4 $spacing-6;
    }

    @include tablet-only {
      padding: $spacing-3;
    }
  }

  &__more {
    position: relative;
    z-index: 4;
    cursor: pointer;
    min-height: 40px;
    background: transparent;
    border: 0;
    &:focus-visible { @include focus-ring; }
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: auto;
    padding-top: 6px;
    font-size: 13px;
    font-weight: $font-weight-semibold;
    color: $accent-deep;

    @include mobile-only { font-size: 12px; }
  }

  &__name {
    overflow-wrap: anywhere;
    font-family: $font-family-display;
    font-size: $font-size-body;
    font-weight: $font-weight-semibold;
    line-height: $line-height-subheading;
    letter-spacing: $letter-spacing-subheading;
    color: $text-primary;
    margin: 0;

    @include mobile-only {
      font-family: $font-family-body;
      font-size: 14px;
      line-height: 1.25;
    }

    @include tablet-only {
      font-size: 15px;
    }
  }
}

@media (min-width: 1080px) {
  .magazine-card__body {
    padding: 14px 10px 8px;
  }

  .magazine-card__more {
    min-height: 36px;
  }
}

// Selected-badge transition
.badge-enter-active {
  transition: opacity 200ms $ease-out-editorial, transform 200ms $ease-out-editorial;
}
.badge-leave-active {
  transition: opacity 150ms ease-in, transform 150ms ease-in;
}
.badge-enter-from,
.badge-leave-to {
  opacity: 0;
  transform: scale(0.6);
}

// Marketing-badge transition
.type-badge-enter-active {
  transition: opacity 250ms $ease-out-editorial, transform 250ms $ease-out-editorial;
}
.type-badge-leave-active {
  transition: opacity 180ms ease-in;
}
.type-badge-enter-from {
  opacity: 0;
  transform: translateY(-4px);
}
.type-badge-leave-to {
  opacity: 0;
}
</style>
