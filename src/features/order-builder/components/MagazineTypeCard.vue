<template>
  <article
    class="magazine-card"
    :class="{ 'magazine-card--selected': isSelected }"
    role="radio"
    :aria-checked="isSelected"
    :aria-label="type.name"
    tabindex="0"
    @click="$emit('select', type)"
    @keydown.enter.prevent="$emit('select', type)"
    @keydown.space.prevent="$emit('select', type)"
  >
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
            `magazine-card__type-badge--${badge.placement}`,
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
          :class="badge?.placement === 'right' ? 'magazine-card__sel-badge--left' : 'magazine-card__sel-badge--right'"
          aria-hidden="true"
        >
          <v-icon size="16" color="white">mdi-check</v-icon>
        </div>
      </transition>
    </div>

    <!-- Text -->
    <div class="magazine-card__body">
      <h3 class="magazine-card__name">{{ type.name }}</h3>
      <p v-if="type.description" class="magazine-card__description">{{ type.description }}</p>
      <MagazineOffers v-if="offers.length" :offers="offers" layout="columns" />
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { resolveAssetUrl } from '@/shared/config/assets'
import type { MagazineType } from '../types/magazine-type'
import { magazineBadge, magazineOffers } from '../utils/magazine-catalog-display.util'
import MagazineOffers from './MagazineOffers.vue'

interface Props {
  type: MagazineType
  isSelected?: boolean
}

const props = withDefaults(defineProps<Props>(), { isSelected: false })
defineEmits<{ select: [type: MagazineType] }>()

const coverImageUrl = computed(() => resolveAssetUrl(props.type.image))
const badge = computed(() => magazineBadge(props.type))
const offers = computed(() => magazineOffers(props.type))
</script>

<style scoped lang="scss">
.magazine-card {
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

  // Focus
  &:focus-visible {
    @include focus-ring;
  }

  // Selected
  &--selected {
    border-color: $black;
    border-width: 2px;
    box-shadow: $shadow-md;

    @media (hover: hover) {
      &:hover {
        border-color: $black;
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

    // Phone cards are a narrow column. A full-width 3:4 cover is ~230px and pushes
    // «Без печати» under the sticky bar, so the frame stays 3:4 but narrower.
    @include mobile-only {
      width: 100px;
      max-width: calc(100% - #{$spacing-4});
      margin: $spacing-2 auto 0;
      border-radius: $radius-md;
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

  // Compact pill over the cover. Promo sits top-left, bestseller top-right.
  &__type-badge {
    position: absolute;
    top: $spacing-3;
    display: inline-flex;
    align-items: center;
    gap: $spacing-1;
    z-index: 1;
    max-width: calc(100% - #{$spacing-12} - #{$spacing-2});
    padding: $spacing-1 $spacing-3 $spacing-1 $spacing-2;
    border-radius: 9999px;
    font-family: $font-family-body;
    font-size: $font-size-caption;
    font-weight: $font-weight-semibold;
    line-height: $line-height-caption;
    box-shadow: $shadow-sm;

    &--left {
      left: $spacing-3;
    }

    &--right {
      right: $spacing-3;
    }

    // «Акция» — brand pink, white type.
    &--promo {
      background: $accent;
      color: $text-inverse;
    }

    // «Хит продаж» — closest warm fill in the theme (warning tinted over the card).
    &--hit {
      background: rgba(var(--v-theme-warning), 0.22);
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
      max-width: calc(100% - #{$spacing-2});
      padding: 2px $spacing-2 2px $spacing-1;

      &--left {
        left: $spacing-1;
      }

      &--right {
        right: $spacing-1;
      }
    }
  }

  // ── Selected checkmark. Opposite corner from a right-hand marketing pill. ──
  &__sel-badge {
    position: absolute;
    top: $spacing-3;
    z-index: 2;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: $black;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: $shadow-sm;

    &--right {
      right: $spacing-3;
    }

    &--left {
      left: $spacing-3;
    }
  }

  // ── Text ───────────────────────────────────────────────────────────────────
  &__body {
    padding: $spacing-4;
    display: flex;
    flex-direction: column;
    gap: $spacing-1;
    flex: 1;

    @include mobile-only {
      padding: $spacing-2 $spacing-2 $spacing-1;
      gap: 2px;
    }

    @include tablet-up {
      padding: $spacing-4 $spacing-4 $spacing-6;
    }

    @include tablet-only {
      padding: $spacing-3;
    }
  }

  &__name {
    font-family: $font-family-display;
    font-size: $font-size-body;
    font-weight: $font-weight-medium;
    line-height: $line-height-subheading;
    letter-spacing: $letter-spacing-subheading;
    color: $text-primary;
    margin: 0;

    @include mobile-only {
      font-size: $font-size-body-sm;
      line-height: 1.15;
    }

    @include tablet-only {
      font-size: 15px;
    }
  }

  &__description {
    font-family: $font-family-body;
    font-size: $font-size-caption;
    font-weight: $font-weight-regular;
    line-height: $line-height-body-sm;
    color: $text-muted;
    margin: 0;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;

    @include tablet-only {
      -webkit-line-clamp: 2;
    }

    @include mobile-only {
      -webkit-line-clamp: 1;
      line-height: 1.3;
    }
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
