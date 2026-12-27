<script setup lang="ts">
import { useHomeContent, homeImage } from '@/composables/useHomeContent'
import CreateJournalButton from './CreateJournalButton.vue'
const home = useHomeContent()
</script>
<template>
  <section class="hero content-container">
    <RouterLink to="/#examples" class="aside" :aria-label="home.browse">
      {{ home.kicker }}
      <svg
        width="84"
        height="28"
        viewBox="0 0 84 28"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        aria-hidden="true"
      >
        <path d="M0 14h80M69 3l11 11-11 11" />
      </svg>
    </RouterLink>
    <img
      class="product"
      :src="homeImage(home.heroImage)"
      :alt="home.heroAlt"
      fetchpriority="high"
    />
    <div class="pitch">
      <h1>{{ home.title }} {{ home.accent }}</h1>
      <p>{{ home.intro }}</p>
      <CreateJournalButton />
      <small>{{ home.highlight }}</small>
    </div>
  </section>
</template>
<style scoped>
.hero {
  min-height: calc(100vh - var(--home-header-height));
  min-height: calc(100dvh - var(--home-header-height));
  align-content: center;
  display: grid;
  grid-template-columns: 13% 53% 32%;
  align-items: center;
  justify-content: space-between;
  padding-block: 0 18px;
}
.product {
  width: 100%;
  height: min(52vw, 790px, calc(100dvh - var(--home-header-height) - 36px));
  object-fit: contain;
  min-width: 0;
}
.aside {
  align-self: center;
  margin-top: 85%;
  text-decoration: none;
  color: inherit;
  text-transform: uppercase;
  font-weight: 600;
  line-height: 1.35;
  font-size: clamp(12px, 1.24vw, 17px);
  white-space: pre-line;
  overflow-wrap: anywhere;
}
.aside svg {
  display: block;
  margin-top: 10px;
  color: var(--home-accent);
}
.pitch h1 {
  font-size: clamp(32px, 4vw, 60px);
  line-height: 1.08;
  font-weight: 500;
  letter-spacing: -0.045em;
  text-wrap: initial;
}
.pitch p {
  font-size: clamp(16px, 1.45vw, 21px);
  line-height: 1.4;
  max-width: 35ch;
  margin: 22px 0 30px;
}
small {
  display: block;
  font-size: clamp(13px, 1.13vw, 17px);
  margin-top: 14px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
@media (max-width: 960px) {
  .hero {
    grid-template-columns: 54% 43%;
  }
  .aside {
    display: none;
  }
}
@media (max-width: 700px), (max-width: 1024px) and (orientation: portrait) {
  .hero {
    grid-template-columns: 100%;
    text-align: center;
    padding-bottom: 36px;
  }
  .product {
    height: min(94vw, 44dvh, 470px);
    margin-block: 10px 18px;
  }
  .pitch h1 {
    font-size: clamp(27px, 7.7vw, 40px);
    white-space: normal;
    text-wrap: balance;
  }
  .pitch p {
    margin: 14px auto 20px;
  }
  small {
    margin-top: 10px;
  }
}
@media (min-width: 701px) and (max-width: 1024px) and (orientation: portrait) {
  .hero {
    justify-items: center;
    row-gap: clamp(16px, 2.5dvh, 32px);
    padding-block: 24px;
  }
  .aside {
    display: none;
  }
  .product {
    height: min(76vw, 52dvh);
    margin: 0;
  }
  .pitch {
    width: min(100%, 620px);
  }
  .pitch h1 {
    font-size: clamp(36px, 5vw, 50px);
  }
}
@media (max-width: 700px) and (max-height: 720px) {
  .hero {
    padding-bottom: 16px;
  }
  .product {
    height: clamp(120px, 100dvh - 370px, 42dvh);
    margin-block: 6px 10px;
  }
  .pitch p {
    margin: 10px auto 14px;
    font-size: 15px;
  }
}
</style>
