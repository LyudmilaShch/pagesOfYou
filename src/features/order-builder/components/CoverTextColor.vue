<template>
  <div
    v-if="available"
    class="cover-color"
    :class="{ 'cover-color--icon-only': hideTrigger }"
  >
    <slot v-if="!hideTrigger" :show="show" :expanded="open">
      <button
        type="button"
        class="cover-color__trigger"
        aria-haspopup="dialog"
        :aria-expanded="open"
        @click="show"
      >
        Изменить цвет текста обложки
      </button>
    </slot>
    <BaseModal v-model="open" :narrow="mobile" labelledby="cover-color-heading">
      <div v-if="current" class="color-dialog">
        <h2 id="cover-color-heading">Цвет текста обложки</h2>
        <div class="palette">
          <div v-if="canvas" class="stage">
            <button
              v-if="mobile && phrases.length > 1"
              class="step prev"
              type="button"
              aria-label="Предыдущая надпись"
              :disabled="locked"
              @click="step(-1)"
            >
              <v-icon>mdi-chevron-left</v-icon>
            </button>
            <div class="preview">
              <JournalSpreadThumbnail
                :canvas-data="canvas"
                :container-ratio="0.75"
                :selected-phrase-id="current.id"
                @select-phrase="!locked && (selectedId = $event)"
              />
            </div>
            <button
              v-if="mobile && phrases.length > 1"
              class="step next"
              type="button"
              aria-label="Следующая надпись"
              :disabled="locked"
              @click="step(1)"
            >
              <v-icon>mdi-chevron-right</v-icon>
            </button>
          </div>
          <div class="controls">
            <label v-if="mobile" for="cover-phrase" class="hint"
              >Выберите надпись на фото или в списке</label
            >
            <template v-else>
              <h3>Выберите надпись</h3>
              <p class="hint">Нажмите на текст на обложке или в списке</p>
              <div
                ref="phraseList"
                class="phrase-list"
                role="group"
                aria-label="Надписи на обложке"
              >
                <button
                  v-for="(item, index) in phrases"
                  :key="item.id"
                  type="button"
                  :disabled="locked"
                  :aria-pressed="selectedId === item.id"
                  @click="selectedId = item.id"
                >
                  <span class="number">{{ index + 1 }}</span>
                  <span class="phrase-name">{{ item.label }}</span>
                  <span class="sample" :style="{ background: item.color }" />
                </button>
              </div>
            </template>
            <v-select
              v-if="mobile"
              id="cover-phrase"
              v-model="selectedId"
              class="phrase-select"
              :items="phraseOptions"
              item-title="label"
              item-value="value"
              :disabled="locked"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              :menu-props="{
                zIndex: 2600,
                contentClass: 'cover-phrase-menu',
                maxHeight: 240,
              }"
            />
            <div class="color-mode">
              <span class="sample" :style="{ background: current.color }" />
              <span>{{ manual[current.id] ? 'Свой цвет' : 'Автоподбор' }}</span>
              <button
                type="button"
                :disabled="locked || !manual[current.id]"
                @click="save(null)"
              >
                <v-icon size="16">mdi-restore</v-icon> Вернуть авто
              </button>
            </div>
            <div class="row colors">
              <button
                v-for="swatch in swatches"
                :key="swatch.label"
                type="button"
                class="swatch"
                :style="{
                  background: swatch.color,
                  '--effect-tint': swatch.tint,
                }"
                :aria-label="swatch.label"
                :title="swatch.label"
                :aria-pressed="
                  activeChoice?.variant === swatch.variant &&
                  activeChoice.color === swatch.color
                "
                :disabled="locked"
                @click="save({ color: swatch.color, variant: swatch.variant })"
              />
              <label class="custom" title="Выбрать свой цвет">
                <v-icon size="18">mdi-eyedropper</v-icon>
                <input
                  aria-label="Выбрать свой цвет"
                  type="color"
                  :value="'#' + parseCssColor(current.color).hex"
                  :disabled="locked"
                  @change="
                    save({
                      color: ($event.target as HTMLInputElement).value,
                      variant: 'custom',
                    })
                  "
                />
              </label>
            </div>
            <template
              v-if="isCoverPhrase(current.base) && coverPhrases.length > 1"
            >
              <v-btn
                class="apply-phrases"
                variant="flat"
                color="primary"
                :disabled="locked"
                @click="save(activeChoice, true)"
              >
                Применить ко всем фразам
              </v-btn>
              <v-btn
                class="apply-phrases"
                variant="text"
                size="small"
                :disabled="
                  locked || !coverPhrases.some((item) => manual[item.id])
                "
                @click="save(null, true)"
              >
                Вернуть авто для всех фраз
              </v-btn>
            </template>
            <small role="status">{{ message }}</small>
          </div>
        </div>
      </div>
    </BaseModal>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import { useMobileViewport } from '@/modules/editor/composables/use-mobile-viewport'
import JournalSpreadThumbnail from '@/modules/editor/components/JournalSpreadThumbnail.vue'
import { isAiTextElement, isTextElement } from '@/modules/editor/models'
import {
  normalizeCanvasData,
  type CanvasData,
} from '@/modules/editor/models/canvas-data.model'
import { isCoverPhrase } from '@/modules/editor/utils/cover-phrase.util'
import { flattenTree } from '@/modules/editor/utils/element-tree.util'
import { parseCssColor } from '@/modules/editor/utils/color-format.util'
import {
  COVER_SETTINGS_ID,
  manualChoices,
  palette,
  styledCaption,
} from '../utils/cover-color.util'
import type {
  CoverChoice,
  JournalPage,
  PlaceholderInput,
} from '../types/order.types'

const props = defineProps<{
  page: JournalPage
  canvas?: CanvasData | null
  disabled?: boolean
  hideTrigger?: boolean
  persist: (pageId: string, values: PlaceholderInput[]) => Promise<void>
}>()
const mobile = useMobileViewport()
const open = ref(false)
function show() {
  open.value = true
}
const busy = ref(false)
const locked = computed(() => busy.value || props.disabled)
const message = ref('')
const selectedId = ref('')

function showFor(id: string) {
  if (!available.value || !phrases.value.some((item) => item.id === id)) return
  selectedId.value = id
  show()
}
const phraseList = ref<HTMLElement | null>(null)
watch(
  [phraseList, selectedId],
  ([list]) => {
    const active = list?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!list || !active) return
    const bounds = list.getBoundingClientRect()
    const row = active.getBoundingClientRect()
    if (row.top < bounds.top) list.scrollTop += row.top - bounds.top
    else if (row.bottom > bounds.bottom)
      list.scrollTop += row.bottom - bounds.bottom
  },
  { flush: 'post' },
)
const hasPhoto = computed(() =>
  props.page.placeholderValues.some(
    (value) => value.valueType === 'PHOTO' && value.jsonValue?.url,
  ),
)
const phrases = computed(() => {
  const original = normalizeCanvasData(props.page.pageSnapshot)
  const templates = new Map(
    flattenTree(original.elements).map((el) => [el.id, el]),
  )
  return flattenTree((props.canvas ?? original).elements)
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
    .flatMap((el) => {
      if (el.visible === false) return []
      if (!isTextElement(el) && !isAiTextElement(el)) return []
      const base = templates.get(el.id)
      if (!base || (!isTextElement(base) && !isAiTextElement(base))) return []
      const text = isAiTextElement(el)
        ? el.previewPlaceholderText
        : el.defaultText
      const label = text?.trim().replace(/\s+/g, ' ') || el.label || 'Фраза'
      return [
        {
          id: el.id,
          label,
          color: el.color,
          effectColor: el.effect?.params.color,
          base,
        },
      ]
    })
})
const available = computed(() => hasPhoto.value && phrases.value.length > 0)
defineExpose({ available, showFor })

const phraseOptions = computed(() =>
  phrases.value.map((item, index) => ({
    value: item.id,
    label: `${index + 1}.\u00a0${item.label}`,
  })),
)
const coverPhrases = computed(() =>
  phrases.value.filter((item) => isCoverPhrase(item.base)),
)
const current = computed(
  () =>
    phrases.value.find((el) => el.id === selectedId.value) ??
    coverPhrases.value[0] ??
    phrases.value[0],
)
watch(
  current,
  (phrase) => {
    if (phrase) selectedId.value = phrase.id
  },
  { immediate: true },
)
watch([open, selectedId], () => {
  message.value = ''
})
const manual = computed(() =>
  manualChoices(
    props.page.placeholderValues,
    phrases.value.map((item) => item.base),
  ),
)
const activeChoice = computed<CoverChoice | null>(() => {
  const item = current.value
  if (!item) return null
  return (
    manual.value[item.id] ??
    palette(item.base).find(
      (choice) =>
        choice.color === item.color &&
        styledCaption(item.base, choice).effect?.params.color ===
          item.effectColor,
    ) ?? { variant: 'custom', color: item.color }
  )
})
const swatches = computed(() => {
  const base = current.value?.base
  if (!base) return []
  const labels = ['Основной', 'Для тёмного фото', 'Для светлого фото']
  const choices = palette(base).map((choice, index) => ({
    ...choice,
    label: labels[index],
    tint: styledCaption(base, choice).effect?.params.color,
  }))
  for (const [color, label] of [
    ['#FFFFFF', 'Белый'],
    ['#000000', 'Чёрный'],
  ]) {
    if (!choices.some((choice) => choice.color.toUpperCase() === color)) {
      choices.push({ color, label, variant: 'custom', tint: undefined })
    }
  }
  return choices.filter(
    (choice, i) =>
      choices.findIndex(
        (item) =>
          item.color.toLowerCase() === choice.color.toLowerCase() &&
          item.tint === choice.tint,
      ) === i,
  )
})

function step(delta: number) {
  const items = phrases.value
  const index = items.findIndex((item) => item.id === selectedId.value)
  selectedId.value = items[(index + delta + items.length) % items.length].id
}

async function save(choice: CoverChoice | null, all = false) {
  if (!current.value || locked.value) return
  if (all && !isCoverPhrase(current.value.base)) return
  const colors = { ...manual.value }
  for (const phrase of all ? coverPhrases.value : [current.value]) {
    if (choice) colors[phrase.id] = choice
    else delete colors[phrase.id]
  }
  busy.value = true
  message.value = 'Сохраняем…'
  try {
    await props.persist(props.page.id, [
      {
        elementId: COVER_SETTINGS_ID,
        valueType: 'TEXT',
        jsonValue: { coverChoices: colors },
      },
    ])
    message.value = all
      ? 'Сохранено для всех фраз'
      : 'Сохранено для выбранной фразы'
  } catch {
    message.value = 'Не удалось сохранить цвет. Попробуйте ещё раз.'
  } finally {
    busy.value = false
  }
}
</script>

<style scoped lang="scss">
.cover-color {
  text-align: center;
}
.cover-color--icon-only {
  display: contents;
}
.cover-color__trigger {
  color: $accent-deep;
  font-size: $font-size-body-sm;
  min-height: 36px;
  padding: $spacing-1 $spacing-2;
  text-decoration: underline;
  text-underline-offset: 3px;
  &:focus-visible {
    @include focus-ring;
  }
}
.row,
.custom {
  display: flex;
  align-items: center;
}
.preview {
  position: relative;
  aspect-ratio: 3 / 4;
}
.sample {
  flex: 0 0 16px;
  height: 16px;
  border: 1px solid $border-strong;
  border-radius: 50%;
}
.swatch,
.custom,
input {
  cursor: pointer;
}
.swatch {
  position: relative;
  &::after {
    content: '';
    position: absolute;
    inset: 22%;
    border-radius: 50%;
    background: var(--effect-tint, transparent);
  }
}
.swatch[aria-pressed='true'] {
  outline: 2px solid $accent-deep;
}
small {
  min-height: 18px;
}
.apply-phrases {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  height: auto;
  min-height: 36px;
  padding: 8px;
  white-space: normal;
  text-transform: none;
  letter-spacing: normal;
}
.apply-phrases :deep(.v-btn__content) {
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
  text-align: center;
  line-height: 1.3;
}

.color-dialog {
  min-height: 0;
  display: flex;
  flex-direction: column;
  color: $text-primary;
  h2 {
    padding-inline: 28px;
    font: $font-weight-semibold 16px/1.2 $font-family-display;
    text-align: center;
  }
  .palette {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    font-size: 14px;
    overflow-y: auto;
    overscroll-behavior: contain;
    gap: 8px;
    padding: 6px 0 0;
    grid-auto-rows: max-content;
  }
  .controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: inherit;
    min-width: 0;
    align-content: center;
  }
  .stage {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .preview {
    width: min(100% - 96px, 29dvh, 240px);
    height: auto;
    margin: 4px auto;
    box-shadow: $shadow-sm;
  }
  .step {
    position: absolute;
    height: 44px;
    width: 44px;
    background: $bg-elevated;
    border: 1px solid $border-default;
    border-radius: 50%;
  }
  .prev {
    left: 0;
  }
  .next {
    right: 0;
  }
  .hint,
  small {
    text-align: center;
    font-size: 12px;
    line-height: 1.35;
    color: $text-secondary;
  }
  .phrase-select {
    min-width: 0;
    :deep(.v-field) {
      border-radius: $radius-md;
      background: $bg-elevated;
    }
    :deep(.v-select__selection) {
      min-width: 0;
      overflow: hidden;
    }
  }
  .color-mode {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    button {
      margin-left: auto;
      min-height: 36px;
      color: $accent-deep;
      &:disabled {
        color: $text-secondary;
      }
    }
  }
  .colors {
    flex-wrap: nowrap;
    justify-content: space-evenly;
    gap: 2px;
    padding: 0 0 6px;
  }
  .swatch,
  .custom {
    margin: 0;
    flex: 0 1 46px;
    height: auto;
    aspect-ratio: 1;
    min-width: 0;
    border: 4px solid $bg-primary;
    box-shadow: inset 0 0 0 1px rgba($black, 0.15);
    border-radius: 50%;
  }
  .swatch[aria-pressed='true'] {
    outline-color: $accent-deep;
    outline-offset: -2px;
  }
  .custom {
    position: relative;
    justify-content: center;
    background: conic-gradient(
      #ff7575,
      #ffda70,
      #71d8a1,
      #78cfff,
      #b493ff,
      #ff7575
    );
    input {
      position: absolute;
      inset: 0;
      opacity: 0;
      width: 100%;
      height: 100%;
    }
    &:focus-within {
      @include focus-ring;
    }
  }
  .apply-phrases {
    min-height: 44px;
    border-radius: $radius-md;
  }
  .apply-phrases + .apply-phrases {
    min-height: 36px;
  }
}
@include tablet-up {
  .color-dialog {
    h2 {
      font-size: $font-size-h4;
      margin: 0 0 $spacing-4;
    }
    h3 {
      font-size: 18px;
      font-weight: $font-weight-semibold;
    }
    .palette {
      grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
      gap: clamp(16px, 3vw, 36px);
      padding: 0;
      align-items: start;
    }
    .stage {
      position: sticky;
      top: 0;
      align-self: start;
      background: $bg-tertiary;
      border-radius: $radius-md;
      padding: $spacing-4;
    }
    .preview {
      width: min(100%, 100dvh * 0.75 - 156px);
      min-width: min(100%, 160px);
      margin: 0;
      box-shadow: $shadow-sm;
    }
    .controls {
      gap: $spacing-3;
      align-self: center;
    }
    .hint {
      text-align: left;
      font-size: 14px;
      margin-top: -6px;
    }
    .color-mode {
      font-size: 14px;
    }
    .colors {
      justify-content: flex-start;
      gap: 6px;
    }
    .swatch:hover,
    .custom:hover {
      border-color: $accent-tint;
    }
  }
  .phrase-list {
    display: grid;
    gap: 6px;
    overflow-y: auto;
    overscroll-behavior: contain;
    max-height: clamp(100px, 26dvh, 260px);
    button {
      display: flex;
      align-items: center;
      min-height: 44px;
      gap: 10px;
      padding: 8px 12px;
      background: $bg-elevated;
      border-radius: $radius-md;
      border: 1px solid $border-default;
      text-align: left;
      font-size: 14px;
      &:hover,
      &[aria-pressed='true'] {
        border-color: $accent;
      }
      &[aria-pressed='true'] {
        background: rgba($accent, 0.07);
      }
      &:focus-visible {
        outline: 2px solid $accent-deep;
        outline-offset: -2px;
      }
    }
    .phrase-name {
      flex: 1;
      overflow-wrap: anywhere;
      line-height: 1.35;
    }
    .number {
      color: $text-secondary;
      font-size: 12px;
    }
  }
}
@media (max-width: 767px) and (max-height: 640px) {
  .color-dialog {
    .palette {
      gap: 4px;
      padding-top: 2px;
    }
    .preview {
      width: min(100% - 96px, 24dvh);
    }
    .colors {
      padding-bottom: 2px;
    }
  }
}
</style>

<style lang="scss">
// Vuetify teleports the menu outside BaseModal. Its minimum width follows the field.
.v-menu > .v-overlay__content.cover-phrase-menu {
  border-radius: $radius-md;
  .v-list {
    contain: inline-size;
    max-height: 36dvh;
  }
  .v-list-item-title {
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.4;
    padding-block: 6px;
  }
}
</style>
