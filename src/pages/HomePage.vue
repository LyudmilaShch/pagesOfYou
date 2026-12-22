<script setup lang="ts">
import { computed } from 'vue'
import CTASection from '@/components/home/CTASection.vue'
import ExamplesSection from '@/components/home/ExamplesSection.vue'
import FAQSection from '@/components/home/FAQSection.vue'
import HeroSection from '@/components/home/HeroSection.vue'
import HowItWorksSection from '@/components/home/HowItWorksSection.vue'
import ReviewsSection from '@/components/home/ReviewsSection.vue'
import PriceSection from '@/components/home/PriceSection.vue'
import { homeFaqItems } from '@/data/home.content'
import { useHomeSettings } from '@/composables/useHomeContent'
import { formatProductionDays } from '@/utils/productionDays'
const settings = useHomeSettings()
const items = computed(() => settings.value?.homeFaq ?? homeFaqItems)
const duration = computed(() => {
  if (!settings.value) return undefined
  const { productionDaysMin: min, productionDaysMax: max } = settings.value
  return formatProductionDays(min, max)
})
</script>
<template>
  <div class="home">
    <div class="page-container">
      <HeroSection />
    </div>
    <HowItWorksSection :duration="duration" />
    <ExamplesSection />
    <PriceSection />
    <div class="page-container">
      <ReviewsSection />
    </div>
    <CTASection />
    <div class="page-container">
      <FAQSection :items="items" />
    </div>
  </div>
</template>
<style lang="scss">
.home {
  --home-accent: #{$accent};
  --home-header-height: #{$header-height};
  background: var(--home-background);
  color: #151315;
  font: 400 17px/1.6 $font-family-body;
  :is(h1, h2, h3, blockquote, figcaption, li, p, button) {
    overflow-wrap: anywhere;
    white-space: pre-line;
  }
  .block {
    padding-block: clamp(52px, 7vw, 104px);
  }
  .split {
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
    gap: 6%;
    align-items: center;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 32px;
    margin-top: 38px;
  }
  .blush {
    background: var(--home-blush);
  }
  h1,
  h2 {
    font: 400 clamp(30px, 3.1vw, 44px)/1.2 $font-family-display;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }
  h1 {
    font-size: min(4vw, 55px);
  }
  h3 {
    font: 500 clamp(17px, 1.45vw, 21px)/1.35 $font-family-display;
    margin-bottom: 8px;
  }
  em {
    color: var(--home-accent);
    font-style: normal;
  }
  @media (max-width: 760px) {
    font-size: 16px;
    .split,
    .grid {
      grid-template-columns: minmax(0, 1fr);
      gap: 32px;
    }
    h1 {
      font-size: min(8vw, 48px);
    }
    h2 {
      font-size: min(7.5vw, 38px);
    }
  }
}
</style>
