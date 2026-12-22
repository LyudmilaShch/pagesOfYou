<script setup lang="ts">
import { computed, ref } from 'vue'
import MagazineModal from '@/components/magazine/MagazineModal.vue'
import { useMagazineModal } from '@/composables/useMagazineModal'
import { useHomeContent, homeImage } from '@/composables/useHomeContent'
import { useSectionReveal } from '@/composables/useSectionReveal'
import { galleryColumns, type GalleryCard } from '@/data/home.gallery'

const home = useHomeContent()
const sectionRef = ref<HTMLElement | null>(null)
const { isRevealed } = useSectionReveal(sectionRef)
const { isOpen, magazine, open } = useMagazineModal()
const columns = computed(() => galleryColumns(home.value))
const selected = ref<GalleryCard>()
const slide = ref(0)
const pages = ref<string[]>([])
function preview() {
  const examples = home.value.samples
  const journal = examples.find((item) => item.pages.length >= 2) ?? examples[0]
  if (journal) show({ ...journal, photoIndex: 0 })
}
function show(card: GalleryCard) {
  if (card.pages.length >= 2) {
    pages.value = card.pages.map(homeImage)
    open({ recipient: card.title, occasion: card.occasion })
  } else {
    slide.value = card.photoIndex
    selected.value = card
  }
}
</script>
<template>
  <section class="page-container">
    <div class="content-container block feature">
      <div>
        <h2>{{ home.previewTitle }}</h2>
        <p>{{ home.previewText }}</p>
        <v-btn size="large" color="primary" @click="preview"
          >{{ home.previewButton }}<v-icon end>mdi-arrow-right</v-icon></v-btn
        >
      </div>
      <button
        type="button"
        class="spread"
        :aria-label="home.previewButton"
        @click="preview"
      >
        <span aria-hidden="true">ВАУ!</span
        ><img loading="lazy" :src="homeImage(home.previewImage)" alt="" />
      </button>
    </div>
  </section>
  <section
    id="examples"
    ref="sectionRef"
    class="examples block blush"
    aria-labelledby="examples-title"
  >
    <div
      class="examples__inner page-container"
      :class="{ 'is-revealed': isRevealed }"
    >
      <div class="content-container">
        <header class="examples__intro mb-12">
          <h2 id="examples-title" class="text-h2 mb-4">
            {{ home.galleryTitle }}
          </h2>
          <p class="examples__subtitle text-body-lg text-secondary">
            {{ home.galleryText }}
          </p>
        </header>
        <div class="examples__gallery-frame">
          <div
            v-for="(column, index) in columns"
            :key="index"
            class="examples__column"
            :style="{ '--col-top': column.top, '--col-bottom': column.bottom }"
          >
            <button
              v-for="(card, j) in column.cards"
              :key="j"
              type="button"
              class="examples__card"
              @click="show(card)"
            >
              <img
                class="examples__cover-image"
                :src="homeImage(card.images[card.photoIndex]!)"
                alt=""
                loading="lazy"
              />
              <span class="examples__cover-overlay">
                <span class="examples__cover-content">
                  <span class="examples__cover-title d-block">{{
                    card.title
                  }}</span>
                  <span class="examples__cover-caption d-block"
                    >{{
                      card.pages.length >= 2 ? home.bookLabel : 'Смотреть фото'
                    }}
                    ↗</span
                  >
                </span>
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
    <MagazineModal v-model="isOpen" :magazine="magazine" :pages="pages" />
    <v-dialog
      :model-value="!!selected"
      max-width="800"
      aria-label="Фотографии журнала"
      @update:model-value="selected = undefined"
    >
      <v-card v-if="selected"
        ><v-toolbar :title="selected.title"
          ><v-btn
            icon="mdi-close"
            aria-label="Закрыть"
            @click="selected = undefined"
        /></v-toolbar>
        <v-card-text class="pa-0"
          ><v-carousel
            v-model="slide"
            height="65vh"
            :show-arrows="selected.images.length > 1"
            :hide-delimiters="selected.images.length === 1"
          >
            <v-carousel-item
              v-for="(photo, i) in selected.images"
              :key="i"
              :src="homeImage(photo)"
              :alt="selected.title"
            /> </v-carousel></v-card-text
      ></v-card>
    </v-dialog>
  </section>
</template>
<style scoped lang="scss">
.feature {
  display: grid;
  grid-template-columns: 34% 1fr;
  align-items: center;
  gap: 4%;
}
.feature h2 {
  text-wrap: initial;
  font-weight: 500;
  font-size: clamp(25px, 2.75vw, 42px);
  line-height: 1.15;
}
.feature p {
  margin: 20px 0 26px;
  max-width: 32ch;
}
.spread {
  position: relative;
  padding: 15% 0 0 9%;
}
.spread span {
  position: absolute;
  top: 0;
  left: 0;
  font: 800 italic min(12vw, 180px)/1 var(--font-family-display);
  letter-spacing: -0.045em;
  color: var(--home-accent);
  transform: rotate(-9deg);
}
.spread:after {
  content: '✦';
  position: absolute;
  right: 2%;
  top: -6%;
  color: var(--home-accent);
  font-size: min(7vw, 90px);
}
.spread img {
  position: relative;
  width: 100%;
  aspect-ratio: 1.5;
  object-fit: contain;
  transform: rotate(-4deg);
}
@media (max-width: 760px) {
  .feature {
    grid-template-columns: 100%;
    gap: 26px;
  }
  .spread span {
    font-size: 18vw;
  }
}
.examples {
  scroll-margin-top: $header-height;
  position: relative;
  overflow: hidden;

  &__inner {
    @include section-reveal;
    position: relative;
    z-index: 1;
  }

  &__intro {
    max-width: 560px;
  }

  &__subtitle {
    max-width: 520px;
  }

  &__gallery-frame {
    display: flex;
    gap: $spacing-3;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    border-radius: $radius-xl;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }

    @include desktop-up {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: $spacing-3;
      overflow: visible;
      scroll-snap-type: none;
    }
  }

  &__column {
    display: flex;
    flex-direction: column;
    gap: $spacing-3;
    flex: 0 0 min(42vw, 168px);
    height: 420px;
    scroll-snap-align: center;

    @include tablet-up {
      flex-basis: min(28vw, 200px);
      height: 480px;
      scroll-snap-align: start;
    }

    @include desktop-up {
      flex: unset;
      height: 520px;
      scroll-snap-align: none;
    }

    @include wide-up {
      height: 580px;
    }
  }

  &__card {
    position: relative;
    flex: var(--col-top, 1) 1 0;
    min-height: 0;
    cursor: pointer;
    text-align: left;
    overflow: hidden;
    border-radius: $radius-md;
    outline: none;

    & + & {
      flex: var(--col-bottom, 1) 1 0;
    }

    &:focus-visible {
      @include focus-ring;
    }
  }

  &__cover {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    border-radius: inherit;
  }

  &__cover-image {
    position: absolute;
    inset: 0;
    background-color: $bg-tertiary;
    width: 100%;
    height: 100%;
    object-fit: cover;

    transition: transform 500ms $ease-out-editorial;
  }

  &__cover-overlay {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    align-items: flex-end;
    padding: $spacing-4;
    background-color: rgba($black, 0);
    transition: background-color 280ms $ease-out-editorial;

    @include desktop-up {
      padding: $spacing-6;
    }
  }

  &__cover-content {
    min-width: 0;
    width: 100%;
    opacity: 0;
    transform: translateY(8px);
    transition:
      opacity 280ms $ease-out-editorial,
      transform 280ms $ease-out-editorial;
  }

  &__cover-title {
    font-family: $font-family-display;
    font-size: clamp(0.9375rem, 1.1vw, 1.125rem);
    font-weight: 500;
    line-height: 1.15;
    letter-spacing: $letter-spacing-subheading;
    color: $on-dark-text-primary;
    margin-bottom: $spacing-1;
  }

  &__cover-caption {
    font-family: $font-family-body;
    font-size: $font-size-body-sm;
    line-height: 1.4;
    letter-spacing: 0.04em;
    color: $on-dark-text-secondary;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @media (hover: hover) {
    &__card:hover {
      .examples__cover-image {
        transform: scale(1.05);
      }

      .examples__cover-overlay {
        background-color: rgba($black, 0.52);
      }

      .examples__cover-content {
        opacity: 1;
        transform: translateY(0);
      }
    }
  }

  @include touch {
    .examples__cover-overlay {
      background-color: rgba($black, 0.52);
    }

    .examples__cover-content {
      opacity: 1;
      transform: translateY(0);
    }
  }

  &__card:focus-within {
    .examples__cover-overlay {
      background-color: rgba($black, 0.52);
    }

    .examples__cover-content {
      opacity: 1;
      transform: translateY(0);
    }
  }
}
</style>
