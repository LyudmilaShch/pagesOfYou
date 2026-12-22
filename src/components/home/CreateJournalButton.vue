<script setup lang="ts">
import { useHomeContent } from '@/composables/useHomeContent'

const home = useHomeContent()
</script>
<template>
  <v-btn color="primary" size="large" :to="{ name: 'create-order' }">
    {{ home.create }}
    <v-icon end>mdi-arrow-right</v-icon>
  </v-btn>
</template>
