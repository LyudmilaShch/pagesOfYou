<template>
  <header
    class="header"
    :class="{
      'header--scrolled': isScrolled,
      'header--home': isHomePage,
    }"
  >
    <div class="header__inner page-container">
      <div class="content-container header__bar">
        <RouterLink to="/" class="header__logo text-h4" @click="closeMenu">
          <img
            src="/images/logo3.svg"
            height="47"
            width="152"
            alt="Вау, ми!"
          />
        </RouterLink>

        <nav class="header__nav" aria-label="Основная навигация">
          <button
            v-for="link in navLinks"
            :key="link.hash"
            type="button"
            class="header__nav-link text-body-sm"
            @click="navigateToSection(link.hash)"
          >
            {{ link.label }}
          </button>
        </nav>

        <div class="header__actions">
          <v-btn
            color="primary"
            class="header__cta text-button"
            size="default"
            :to="{ name: 'create-order' }"
          >
            Создать журнал
          </v-btn>

          <v-btn
            v-if="!authStore.isAuthenticated"
            variant="outlined"
            color="primary"
            class="header__account text-button"
            size="default"
            :to="{ name: 'auth' }"
          >
            Войти
          </v-btn>
          <v-btn
            v-else
            icon
            variant="text"
            class="header__account-icon"
            :to="{ name: 'account' }"
            aria-label="Личный кабинет"
          >
            <v-icon
              icon="mdi-account-circle-outline"
              size="28"
              color="primary"
            />
          </v-btn>

          <button
            type="button"
            class="header__burger"
            aria-label="Открыть меню"
            @click="isMenuOpen = true"
          >
            <v-icon icon="mdi-menu" size="24" />
          </button>
        </div>
      </div>
    </div>
  </header>

  <Teleport to="body">
    <v-navigation-drawer
      v-model="isMenuOpen"
      location="right"
      temporary
      :width="isTablet ? 400 : 300"
      class="header__drawer"
    >
      <div class="header__drawer-content">
        <nav class="header__drawer-nav" aria-label="Мобильная навигация">
          <button
            v-for="link in navLinks"
            :key="link.hash"
            type="button"
            class="header__drawer-link text-body"
            @click="navigateToSection(link.hash)"
          >
            {{ link.label }}
          </button>
        </nav>

        <div class="header__drawer-actions">
          <v-btn
            color="primary"
            size="large"
            class="header__drawer-cta text-button"
            :to="{ name: 'create-order' }"
            @click="closeMenu"
          >
            Создать журнал
          </v-btn>

          <v-btn
            v-if="!authStore.isAuthenticated"
            variant="outlined"
            color="primary"
            size="large"
            class="header__drawer-cta text-button"
            :to="{ name: 'auth' }"
            @click="closeMenu"
          >
            Войти
          </v-btn>
          <v-btn
            v-else
            variant="outlined"
            color="primary"
            size="large"
            class="header__drawer-cta text-button"
            prepend-icon="mdi-account-circle-outline"
            :to="{ name: 'account' }"
            @click="closeMenu"
          >
            Личный кабинет
          </v-btn>
        </div>
      </div>
    </v-navigation-drawer>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useViewport } from '@/composables/useViewport'
import { scrollToSection } from '@/utils/scroll'
import { useAuthStore } from '@/stores/auth.store'

interface NavLink {
  label: string
  hash: string
}

import { useHomeContent, useHomeSettings } from '@/composables/useHomeContent'
const home = useHomeContent()
const settings = useHomeSettings()
const navLinks = computed<NavLink[]>(() => !settings.value ? [] : [
  { label: 'Как заказать', hash: '#how-it-works' },
  { label: 'Примеры', hash: '#examples' },
  { label: 'Стоимость', hash: '#price' },
  ...(home.value.reviews.length ? [{ label: 'Отзывы', hash: '#reviews' }] : []),
  { label: 'Вопросы', hash: '#faq' },
  { label: 'Контакты', hash: '#contacts' },
])

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const { isTablet } = useViewport()
const isMenuOpen = ref(false)
const isScrolled = ref(false)
const isHomePage = computed(() => route.path === '/')

function closeMenu() {
  isMenuOpen.value = false
}

async function navigateToSection(hash: string) {
  closeMenu()

  if (route.path !== '/') {
    await router.push({ path: '/', hash })
    return
  }

  if (route.hash !== hash) {
    await router.replace({ path: '/', hash })
    return
  }

  scrollToSection(hash)
}

function onScroll() {
  isScrolled.value = window.scrollY > 8
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})

onUnmounted(() => {
  window.removeEventListener('scroll', onScroll)
})
</script>

<style scoped lang="scss">
.header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  width: 100%;
  z-index: 100;
  height: $header-height;
  background-color: transparent;
  border-bottom: 1px solid transparent;
  transition:
    border-color 250ms ease,
    box-shadow 250ms ease;

  &::before {
    content: '';
    position: absolute;
    inset: 0;
    background: $bg-primary;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    pointer-events: none;
    transition: background 250ms ease;
  }

  &--scrolled {
    border-bottom-color: rgba($black, 0.08);
    box-shadow: $shadow-xs;

    &::before {
      background: $bg-primary;
    }
  }

  &--home::before {
    background: var(--home-background);
  }
  &__logo img {
    display: block;
    width: clamp(116px, 12vw, 152px);
    height: auto;
  }

  @media (max-width: 1150px) {
    &.header .header__nav {
      display: none;
    }
    &.header .header__burger {
      display: flex;
    }
  }
  &__inner {
    position: relative;
    z-index: 1;
  }

  &__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: $header-height;
    gap: $spacing-4;
  }

  &__logo {
    font-family: $font-family-display;
    font-size: $font-size-h4;
    font-weight: $font-weight-regular;
    color: $text-primary;
    white-space: nowrap;
    flex-shrink: 0;

    @include tablet-nav {
      font-size: 20px;
    }
  }

  &__nav {
    display: none;
    align-items: center;
    gap: $spacing-6;

    @include tablet-nav {
      display: flex;
      gap: $spacing-3;
    }

    @include desktop-up {
      display: flex;
      gap: $spacing-6;
    }
  }

  &__nav-link {
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
    color: $text-secondary;
    transition: color 250ms ease;

    &:hover {
      color: $text-primary;
    }

    @include tablet-nav {
      font-size: 13px;
    }

    @include touch-from-tablet {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: $spacing-2;
  }

  &__cta {
    display: none;
    letter-spacing: $letter-spacing-button;

    @include tablet-nav {
      display: inline-flex;
    }

    @include desktop-up {
      display: inline-flex;
    }

    @include touch-from-tablet {
      min-height: 44px;
    }
  }

  &__account {
    display: none;
    letter-spacing: $letter-spacing-button;

    @include tablet-nav {
      display: inline-flex;
    }

    @include desktop-up {
      display: inline-flex;
    }

    @include touch-from-tablet {
      min-height: 44px;
    }
  }

  &__account-icon {
    display: none;

    @include tablet-nav {
      display: inline-flex;
    }

    @include desktop-up {
      display: inline-flex;
    }

    @include touch-from-tablet {
      width: 44px;
      height: 44px;
    }
  }

  &__burger {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    border: 1px solid rgba($black, 0.12);
    border-radius: $radius-sm;
    background: $on-dark-surface-soft;
    color: $text-primary;
    cursor: pointer;
    transition:
      background-color 250ms ease,
      border-color 250ms ease;

    &:hover {
      background-color: $on-dark-surface-medium;
      border-color: rgba($black, 0.18);
    }

    @include tablet-nav {
      display: none;
    }

    @include desktop-up {
      display: none;
    }
  }

  &__drawer-content {
    padding: $spacing-8 $spacing-6;
    display: flex;
    flex-direction: column;
    gap: $spacing-8;
  }

  &__drawer-actions {
    display: flex;
    flex-direction: column;
    gap: $spacing-3;
  }

  &__drawer-cta {
    width: 100%;
    flex: 0 0 auto;
  }

  &__drawer-nav {
    display: flex;
    flex-direction: column;
    gap: $spacing-4;
  }

  &__drawer-link {
    padding: 0;
    padding-block: $spacing-2;
    border: none;
    border-bottom: 1px solid $divider;
    background: none;
    text-align: left;
    cursor: pointer;
    color: $text-primary;

    @include touch-from-tablet {
      display: flex;
      align-items: center;
      min-height: 44px;
    }
  }
}

:deep(.header__drawer) {
  background-color: $bg-primary !important;
}
</style>

<style lang="scss">
.header__drawer.v-navigation-drawer {
  z-index: 1100 !important;
}

.header__drawer.v-navigation-drawer ~ .v-navigation-drawer__scrim {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 1099;
}
</style>
