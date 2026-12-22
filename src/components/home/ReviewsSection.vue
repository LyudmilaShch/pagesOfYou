<script setup lang="ts">
import { useHomeContent } from '@/composables/useHomeContent'

const home = useHomeContent()
</script>
<template>
  <section
    v-if="home.reviews.length"
    id="reviews"
    class="content-container block"
  >
    <h2>{{ home.reviewsTitle }}</h2>
    <div class="grid">
      <figure v-for="(review, i) in home.reviews" :key="i">
        <blockquote>{{ review.text }}</blockquote>
        <figcaption>
          <b>{{ review.name }}</b
          ><br />{{ review.role }}
        </figcaption>
      </figure>
    </div>
  </section>
</template>
<style scoped>
figure {
  display: flex;
  flex-direction: column;
  border-top: 1px solid #ddd;
  padding: 18px 0;
}
figure:before {
  content: '“';
  font: 64px/1 var(--font-family-display);
  color: var(--home-accent);
  height: 48px;
}
blockquote {
  flex: 1;
  margin: 0 0 24px;
}
figcaption {
  font-size: 14px;
  color: #62585c;
}
b {
  color: black;
  font-size: 18px;
}
</style>
