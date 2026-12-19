<template>
  <div class="offers" :class="{ 'offers--detailed': detailed }">
    <p v-if="detailed && pages" class="offers__pages">
      <v-icon size="16" aria-hidden="true">mdi-book-open-page-variant-outline</v-icon>
      <span>В стоимость входит журнал на {{ pages }}, включая обложку</span>
    </p>
    <section v-for="offer in offers" :key="offer.key" class="offers__item">
      <div class="offers__head">
        <h3 class="offers__title">
          <v-icon size="17" aria-hidden="true">{{ offer.icon }}</v-icon>
          {{ offer.title }}
        </h3>
        <div class="offers__prices">
          <strong>
            <small v-if="offer.extraSpreadPrice > 0">от </small>{{ formatRub(offer.price) }}
          </strong>
          <s v-if="offer.oldPrice != null">{{ formatRub(offer.oldPrice) }}</s>
        </div>
      </div>
      <p v-if="detailed && offer.description">{{ offer.description }}</p>
      <ul v-if="offer.lines.length" class="offers__lines">
        <li v-for="line in offer.lines" :key="line.key">
          <v-icon size="15" aria-hidden="true">{{ line.icon }}</v-icon>
          <span>
            <template v-if="detailed && labels[line.key]"
              >{{ labels[line.key] }} — </template
            >{{ line.text }}
          </span>
        </li>
      </ul>
      <p v-if="detailed && offer.chip">{{ offer.chip }}</p>
    </section>
    <details v-if="detailed && (hasPaidSpreads || hasDeliveryFee)" class="offers__calculation">
      <summary>Как рассчитывается стоимость?</summary>
      <template v-if="hasPaidSpreads">
        <p>Доплата за один разворот (2 страницы)</p>
        <ul>
          <li v-for="offer in offers" :key="offer.key">
            <span>{{ offer.title }}</span>
            <span>{{ offer.extraSpreadPrice > 0 ? `+${formatRub(offer.extraSpreadPrice)}` : 'Без доплаты' }}</span>
          </li>
        </ul>
      </template>
      <p v-if="hasPrint">Стоимость доставки рассчитывается отдельно при оформлении заказа.</p>
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { formatRub } from '../utils/price-copy.util'
import {
  magazineOffers,
  pageCountLabel,
} from '../utils/magazine-catalog-display.util'
import type { MagazineType } from '../types/magazine-type'

const props = defineProps<{ type: MagazineType; detailed?: boolean }>()
const offers = computed(() => {
  const variants = magazineOffers(props.type)
  if (props.detailed) return variants
  return variants.map((offer) => ({
    ...offer,
    lines: offer.lines.filter((line) => line.key === 'leadTime'),
  }))
})
const pages = computed(() => pageCountLabel(props.type.includedSpreads))
const hasPaidSpreads = computed(() => offers.value.some((offer) => offer.extraSpreadPrice > 0))
const hasPrint = computed(() => offers.value.some((offer) => offer.key === 'print'))
const hasDeliveryFee = computed(() => hasPrint.value && (props.type.deliveryPriceFrom ?? 0) > 0)
const labels = {
  leadTime: 'Срок изготовления',
  format: 'Формат',
  material: 'Материал',
  delivery: '',
}
</script>

<style scoped lang="scss">
.offers {
  container-type: inline-size;
  font-size: 13px;
  line-height: 1.4;
  color: $text-secondary;
  overflow-wrap: anywhere;

  :where(p, h3, ul) {
    margin: 0;
  }

  &__pages,
  &__title,
  li {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .v-icon {
    flex-shrink: 0;
  }

  &__pages {
    margin-top: 6px;
    font-size: $font-size-caption;
  }

  &__item {
    display: grid;
    gap: 6px;
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid $border-light;
  }

  &__head,
  &__prices {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
  }

  &__head {
    justify-content: space-between;
    align-items: center;
  }

  &__title {
    font: inherit;
    font-weight: $font-weight-semibold;
    color: $text-primary;
  }

  strong {
    color: $accent-deep;
    font-size: var(--primary-price, 18px);
    font-weight: $font-weight-bold;
    font-variant-numeric: tabular-nums;
  }

  .offers__item + .offers__item strong {
    color: $text-primary;
    font-size: var(--secondary-price, 15px);
    font-weight: $font-weight-semibold;
  }

  small {
    font-size: 13px;
    font-weight: $font-weight-medium;
  }
  s {
    font-size: 12px;
  }

  &__prices {
    max-width: 100%;
    gap: 2px 5px;
  }

  &__lines {
    display: grid;
    gap: 4px;
    list-style: none;
    padding: 0;
  }

  li {
    align-items: flex-start;
  }
  li .v-icon {
    margin-top: 2px;
  }

  @container (max-width: 235px) {
    .offers__head {
      flex-direction: column;
      align-items: flex-start;
    }
    .offers__item {
      margin-top: 8px;
      padding-top: 8px;
    }
    .offers__lines,
    .offers__pages {
      font-size: 12px;
    }
  }

  @include mobile-only {
    &:not(.offers--detailed) {
      font-size: 12px;

      --primary-price: 16px;
      --secondary-price: 14px;
      small, s, .offers__lines { font-size: 11px; }
    }
  }

  @container (max-width: 125px) {
    .offers__prices {
      gap: 2px 3px;
      --primary-price: 15px;
      --secondary-price: 13px;
    }
  }

  @media (min-width: 1080px) {
    &:not(.offers--detailed) {
      font-size: 12px;
      --primary-price: 17px;
      --secondary-price: 15px;

      .offers__item {
        margin-top: 7px;
        padding-top: 7px;
        gap: 2px;
      }

      small, s { font-size: 11px; }
    }
  }

  &--detailed {
    --primary-price: 20px;
    --secondary-price: 17px;
    font-size: 14px;

    .offers__item {
      padding: 14px;
      gap: 8px;
      border: 1px solid $border-light;
      border-radius: $radius-md;
      background: $bg-elevated;
    }

    .offers__title {
      font-size: 15px;
    }
    .offers__pages {
      font-size: 14px;
      color: $text-primary;
    }
  }

  &__calculation {
    margin-top: 12px;
    padding: 0 14px;
    border-radius: $radius-md;
    background: $bg-tertiary;

    summary {
      padding-block: 12px;
      color: $text-primary;
      font-weight: $font-weight-semibold;
      cursor: pointer;
    }

    p, ul { padding-bottom: 12px; }
    ul { padding-left: 0; }
    li {
      justify-content: space-between;
      color: $text-primary;
      padding-block: 2px;
    }
    li span:last-child {
      white-space: nowrap;
      font-weight: $font-weight-semibold;
    }
  }
}
</style>
