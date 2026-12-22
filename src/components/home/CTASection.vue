<script setup lang="ts">
import { useHomeContent } from '@/composables/useHomeContent'

const home = useHomeContent()
import CreateJournalButton from './CreateJournalButton.vue'
</script>
<template>
  <section class="blush page-container">
    <div class="content-container block">
      <h2>
        {{ home.cta }} <em>{{ home.ctaAccent }}</em>
      </h2>
      <CreateJournalButton class="start" />
    </div>
  </section>
</template>
<style scoped>
.block {
  text-align: center;
}
.start {
  margin-top: 30px;
}
</style>
