<template>
  <footer id="contacts" class="footer">
    <div class="footer__inner page-container">
      <div class="content-container footer__grid">
        <RouterLink to="/" class="footer__logo">
          <img
            src="/images/logo-footer.svg"
            width="4653"
            height="1811"
            alt="Вау, ми!"
            loading="lazy"
          />
        </RouterLink>

        <div class="footer__social">
          <p class="footer__label text-caption text-secondary">
            Мы в социальных сетях
          </p>
          <p class="text-body-sm">{{ home.socialHandle }}</p>
        </div>

        <div class="footer__contacts">
          <p class="footer__label text-caption text-secondary mb-3">
            {{ home.contacts }}
          </p>
          <a
            :href="'tel:' + home.phone.replace(/[^+0-9]/g, '')"
            class="footer__link text-body-sm"
          >
            {{ home.phone }}
          </a>
          <p class="footer__link text-body-sm text-secondary">
            {{ home.hours }}
          </p>
        </div>
      </div>

      <div class="content-container footer__bottom">
        <p class="text-caption text-muted">
          © {{ currentYear }} «Вау, ми!». Все права защищены.
        </p>
      </div>
    </div>
  </footer>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import { useHomeContent } from '@/composables/useHomeContent'
const home = useHomeContent()
const currentYear = computed(() => new Date().getFullYear())
</script>

<style scoped lang="scss">
.footer {
  border-top: 1px solid $divider;
  background-color: var(--home-blush, var(--home-background, #fcfbfc));
  isolation: isolate;

  &__inner {
    padding-block: $spacing-4;
  }

  &__grid {
    display: grid;
    align-items: center;
    justify-items: center;
    text-align: center;
    gap: $spacing-4;
    padding-bottom: $spacing-4;

    @include tablet-up {
      grid-template-columns: minmax(0, 1fr) auto auto;
      justify-items: start;
      text-align: left;
      gap: $spacing-12;
    }
  }

  &__logo {
    display: block;
    width: min(100%, clamp(218px, 28vw, 276px));

    img {
      width: 100%;
      height: auto;
      // Let the footer show through the white fills without tinting the pink accents.
      mix-blend-mode: darken;
    }
  }

  &__social {
    display: flex;
    align-items: baseline;
    justify-content: center;
    flex-wrap: wrap;
    gap: $spacing-2;
    overflow-wrap: anywhere;

    p {
      margin: 0;
    }

    @include tablet-up {
      flex-direction: column;
      align-self: start;
      max-width: 26ch;
      gap: $spacing-3;
    }
  }

  &__contacts {
    @include tablet-up {
      align-self: start;
    }
  }

  &__label {
    display: block;
  }

  &__link {
    display: block;
    color: $text-primary;
    margin-bottom: $spacing-2;
    transition: color 250ms ease;

    &:hover {
      color: $text-secondary;
    }
  }

  &__bottom {
    padding-top: $spacing-2;
    border-top: 1px solid $divider;

    @include tablet-up {
      padding-top: $spacing-3;
    }
  }
}
</style>
