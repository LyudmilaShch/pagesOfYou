<script setup lang="ts">
import { useHomeContent } from '@/composables/useHomeContent'
import { formatPrice } from '@/data/home.content'
const home = useHomeContent()
import CreateJournalButton from './CreateJournalButton.vue'
</script>
<template>
  <section id="price" class="page-container">
    <div class="content-container block split">
      <div>
        <h2>{{ home.priceTitle }}</h2>
        <div class="price">
          от <s v-if="home.oldPrice">{{ formatPrice(home.oldPrice) }}</s>
          <strong>{{ formatPrice(home.price) }}</strong>
        </div>
      </div>
      <div>
        <h3>{{ home.formatTitle }}</h3>
        <p>{{ home.priceText }}</p>
        <CreateJournalButton class="start" />
      </div>
    </div>
  </section>
</template>
<style scoped>
section {
  background: #161416;
  color: white;
}
h2,
h3 {
  color: inherit;
}
.price {
  margin-top: 12px;
  font-size: clamp(22px, 2.5vw, 38px);
}
s {
  color: #bbb;
}
strong {
  font-size: 1.65em;
  color: var(--home-accent);
  white-space: nowrap;
}
.start {
  margin-top: 24px;
}
</style>
