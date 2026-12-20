<template>
  <div class="text-colors">
    <section v-for="variant in variants" :key="variant.key">
      <strong v-if="cover">{{ variant.label }}</strong>
      <EditorColorPicker
        :model-value="element[variant.key] ?? variant.fallback"
        label="Цвет текста"
        :fallback="variant.fallback"
        @update:model-value="emit('patch', { [variant.key]: $event })"
      />
      <EditorColorPicker
        v-if="cover && element.effect"
        :model-value="effectColor(variant.effect)"
        label="Цвет эффекта"
        fallback="#111111"
        @update:model-value="setEffect(variant.effect, $event)"
      />
    </section>
    <template v-if="cover">
      <small v-if="!element.effect"
        >Выберите эффект в разделе «Эффекты», чтобы настроить его цвет.</small
      >
      <template v-if="source && others.length">
        <v-btn
          class="apply-phrases"
          variant="tonal"
          size="small"
          @click="applyAll"
        >
          Применить ко всем фразам
        </v-btn>
        <small
          >Все фразы получат эти цвета и эффект. Название и другие надписи не
          изменятся.</small
        >
      </template>
      <v-snackbar v-model="applied" :timeout="2200"
        >Оформление применено ко всем фразам</v-snackbar
      >
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { TextPlaceholder } from '../models'
import { isCoverPhrase, coverPhraseStyle } from '../utils/cover-phrase.util'
import { useEditorStore, type ElementPatch } from '../store/editor.store'
import EditorColorPicker from './EditorColorPicker.vue'

type Palette = Pick<
  TextPlaceholder,
  | 'id'
  | 'color'
  | 'effect'
  | 'coverLight'
  | 'coverDark'
  | 'coverLightEffect'
  | 'coverDarkEffect'
>
const props = defineProps<{ element: Palette }>()
const emit = defineEmits<{ patch: [patch: ElementPatch] }>()
const store = useEditorStore()
const applied = ref(false)
const cover = computed(() => store.document?.pageType === 'COVER')
const options = [
  {
    key: 'color',
    label: 'Основной вариант',
    fallback: '#111111',
    effect: 'effect',
  },
  {
    key: 'coverLight',
    label: 'На тёмном фото',
    fallback: '#FFFFFF',
    effect: 'coverLightEffect',
  },
  {
    key: 'coverDark',
    label: 'На светлом фото',
    fallback: '#000000',
    effect: 'coverDarkEffect',
  },
] as const
type EffectKey = (typeof options)[number]['effect']
const variants = computed(() => (cover.value ? options : options.slice(0, 1)))
const phrases = computed(() => store.flatElements.filter(isCoverPhrase))
const source = computed(() =>
  phrases.value.find((el) => el.id === props.element.id),
)
const others = computed(() =>
  phrases.value.filter((el) => el.id !== props.element.id),
)

function effectColor(key: EffectKey) {
  const el = props.element
  const base = el.effect?.params.color
  if (key === 'effect') return base ?? el.color
  return (
    el[key] ??
    base ??
    (key === 'coverLightEffect'
      ? (el.coverLight ?? '#FFFFFF')
      : (el.coverDark ?? '#000000'))
  )
}

function setEffect(key: EffectKey, color: string) {
  const effect = props.element.effect
  if (!effect) return
  emit(
    'patch',
    key === 'effect'
      ? { effect: { ...effect, params: { ...effect.params, color } } }
      : { [key]: color },
  )
}

function applyAll() {
  const selected = source.value
  if (!cover.value || !selected) return
  for (const target of others.value) {
    store.updateElement(target.id, coverPhraseStyle(selected), {
      skipTextLayoutRecalc: true,
    })
  }
  applied.value = true
}
</script>

<style scoped>
.text-colors,
section {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  min-width: 0;
}
section + section {
  border-top: 1px solid #ddd;
  padding-top: 10px;
}
strong {
  font-size: 13px;
}
small {
  line-height: 1.35;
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
</style>
