<script setup lang="ts">
import { useHomeContent } from '@/composables/useHomeContent'

const home = useHomeContent()
import type { HomeFaqItem } from '@/data/home.content'
defineProps<{ items: HomeFaqItem[] }>()
</script>
<template>
  <section id="faq" class="content-container block split">
    <h2>{{ home.faqTitle }}</h2>
    <div>
      <details v-for="item in items" :key="item.question">
        <summary>{{ item.question }}</summary>
        <p>{{ item.answer }}</p>
      </details>
    </div>
  </section>
</template>
<style scoped>
#faq {
  align-items: start;
  border-top: 1px solid #ddd;
}
details {
  border-bottom: 1px solid #ddd;
  overflow-wrap: anywhere;
}
summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  font-weight: 600;
  cursor: pointer;
  padding: 18px 0;
}
summary:after {
  content: '+';
  color: var(--home-accent);
  font-size: 28px;
  line-height: 1;
}
details[open] summary:after {
  content: '−';
}
p {
  padding-bottom: 20px;
  white-space: pre-line;
}
</style>
