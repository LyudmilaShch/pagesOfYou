<template>
  <div class="main-layout" :class="{ 'main-layout--home': isHomePage }">
    <AppHeader />
    <main class="main-layout__content">
      <div
        v-if="isHomePage && offline"
        class="home-status page-container"
        role="status"
      >
        <p>
          {{
            settings
              ? 'Показана сохранённая версия. Цены и контакты могли измениться.'
              : 'Не удалось загрузить главную страницу.'
          }}
        </p>
        <v-btn color="primary" :loading="loading" @click="refresh"
          >Попробовать снова</v-btn
        >
      </div>
      <router-view v-if="!isHomePage || settings" />
      <div v-else-if="loading && !offline" class="home-status" role="status">
        <v-progress-circular
          indeterminate
          color="primary"
          aria-label="Загрузка главной страницы"
        />
      </div>
    </main>
    <AppFooter v-if="settings" />
  </div>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute } from 'vue-router'

import AppFooter from '@/components/layout/AppFooter.vue'
import AppHeader from '@/components/layout/AppHeader.vue'

import { provideHomeContent } from '@/composables/useHomeContent'
import { scrollToSection } from '@/utils/scroll'

const { settings, loading, offline, refresh } = provideHomeContent()
const route = useRoute()
const isHomePage = computed(() => route.path === '/')

// A slow response or a manual retry can outlast the router's scroll handler.
watch(
  settings,
  (current, previous) => {
    if (current && !previous && isHomePage.value && route.hash) {
      scrollToSection(route.hash, 'auto')
    }
  },
  { flush: 'post' },
)
</script>

<style scoped lang="scss">
.main-layout {
  --home-background: #fcfbfc;
  display: flex;
  flex-direction: column;

  &__content {
    padding-top: $header-height;
    min-height: 100vh;
  }

  &--home {
    --home-blush: #fff0f6;
  }
}
.home-status {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
  padding-block: 24px;
  text-align: center;
}
.home-status:only-child {
  min-height: calc(100dvh - #{$header-height});
  align-content: center;
}
</style>
