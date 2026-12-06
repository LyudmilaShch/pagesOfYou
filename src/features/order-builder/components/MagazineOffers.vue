<template>
  <div
    class="offers"
    :class="`offers--${layout}`"
    :role="layout === 'stack' ? 'group' : undefined"
    :aria-label="layout === 'stack' ? 'Стоимость' : undefined"
  >
    <section v-for="offer in offers" :key="offer.key" class="offers__item">
      <div class="offers__head">
        <span v-if="layout === 'stack'" class="offers__icon" aria-hidden="true">
          <v-icon size="20">{{ offer.icon }}</v-icon>
        </span>
        <div class="offers__title-wrap">
          <p class="offers__title">
            <v-icon v-if="layout === 'columns'" class="offers__title-icon" size="14" aria-hidden="true">
              {{ offer.icon }}
            </v-icon>
            {{ offer.title }}
          </p>
          <p v-if="layout === 'stack' && offer.description" class="offers__description">
            {{ offer.description }}
          </p>
        </div>
        <div class="offers__prices">
          <span v-if="offer.oldPrice != null" class="offers__old">{{ formatRub(offer.oldPrice) }}</span>
          <span class="offers__price">
            <span v-if="offer.priceFrom" class="offers__from">от</span>
            {{ formatRub(offer.price) }}
          </span>
        </div>
      </div>

      <p v-if="layout === 'columns' && offer.description" class="offers__description">
        {{ offer.description }}
      </p>

      <ul v-if="offer.lines.length" class="offers__lines">
        <li v-for="line in offer.lines" :key="line.key" class="offers__line">
          <v-icon :size="layout === 'stack' ? 16 : 14" aria-hidden="true">{{ line.icon }}</v-icon>
          <span>{{ line.text }}</span>
        </li>
      </ul>

      <span v-if="offer.chip" class="offers__chip">{{ offer.chip }}</span>
    </section>
  </div>
</template>

<script setup lang="ts">
import { formatRub } from '../utils/price-copy.util'
import type { MagazineOffer } from '../utils/magazine-catalog-display.util'

withDefaults(
  defineProps<{
    offers: MagazineOffer[]
    layout?: 'columns' | 'stack'
  }>(),
  { layout: 'columns' },
)
</script>

<style scoped lang="scss">
.offers {
  &--columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: $spacing-3;
    margin-top: $spacing-2;
    padding-top: $spacing-3;
    border-top: 1px solid $border-light;

    &:has(.offers__item:only-child) {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  &--stack {
    display: flex;
    flex-direction: column;
    gap: $spacing-3;
  }
}

.offers--stack .offers__item {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
  padding: $spacing-4;
  background: $bg-elevated;
  border: 1px solid $border-light;
  border-radius: $radius-md;
}

.offers__head {
  display: flex;
  align-items: flex-start;
  gap: $spacing-2;
}

.offers--columns .offers__head {
  flex-direction: column;
  gap: 2px;
}

.offers__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  border-radius: $radius-md;
  background: $bg-tertiary;
  color: $text-primary;
}

.offers__title-wrap {
  flex: 1;
  min-width: 0;
}

.offers__title {
  display: flex;
  align-items: center;
  gap: $spacing-1;
  margin: 0;
  font-family: $font-family-body;
  font-size: $font-size-caption;
  font-weight: $font-weight-semibold;
  line-height: $line-height-caption;
  color: $text-primary;
}

.offers--stack .offers__title {
  font-size: $font-size-body-sm;
}

.offers__title-icon {
  flex-shrink: 0;
  color: $text-secondary;
}

.offers__description {
  margin: $spacing-1 0 0;
  font-size: $font-size-caption;
  line-height: $line-height-caption;
  color: $text-secondary;
}

.offers--columns .offers__description {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.offers__prices {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.offers--stack .offers__prices {
  align-items: flex-end;
  margin-left: auto;
  text-align: right;
}

.offers__old {
  font-size: $font-size-caption;
  font-variant-numeric: tabular-nums;
  color: $text-muted;
  text-decoration: line-through;
}

.offers__price {
  font-size: $font-size-body-sm;
  font-weight: $font-weight-semibold;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
  color: $accent;
}

.offers--stack .offers__price {
  font-size: $font-size-body;
}

.offers__from {
  margin-right: 2px;
  font-size: $font-size-caption;
  font-weight: $font-weight-medium;
  color: $text-secondary;
}

.offers__lines {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: $spacing-1 0 0;
  padding: 0;
  list-style: none;
}

.offers--stack .offers__lines {
  gap: $spacing-1;
  margin-top: $spacing-1;
}

.offers__line {
  display: flex;
  align-items: flex-start;
  gap: $spacing-1;
  min-width: 0;
  font-size: $font-size-caption;
  line-height: $line-height-caption;
  color: $text-secondary;

  .v-icon {
    flex-shrink: 0;
    margin-top: 1px;
    color: $text-muted;
  }

  span {
    min-width: 0;
  }
}

.offers__chip {
  align-self: flex-start;
  margin-top: $spacing-1;
  padding: 2px $spacing-2;
  border-radius: 9999px;
  background: rgba(var(--v-theme-success), 0.16);
  color: rgb(var(--v-theme-success));
  font-size: $font-size-caption;
  font-weight: $font-weight-semibold;
  line-height: $line-height-caption;
}
</style>
