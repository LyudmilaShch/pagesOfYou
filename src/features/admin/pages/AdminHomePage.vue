<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { isAxiosError } from 'axios'
import { rememberHome } from '@/composables/useHomeContent'
import { onBeforeRouteLeave } from 'vue-router'
import ImageUploader from '@/components/ImageUploader.vue'
import HomeImageList from '../components/HomeImageList.vue'
import HomeJournalPages from '../components/HomeJournalPages.vue'
import { adminSettingsApi } from '@/shared/api/admin/settings.api'
import {
  resolveHomeContent,
  homeFaqItems,
  type HomeFaqItem,
  homeLabels,
  type HomeContent,
  type HomeTextKey,
} from '@/data/home.content'
import { toStoredAssetPath } from '@/shared/config/assets'
import { formatPrintNotice, formatProductionDays } from '@/utils/productionDays'

const illustrations = [
  { title: 'Без иллюстрации', value: 0 },
  { title: 'Разворот журнала', value: 1 },
  { title: 'Фотографии', value: 2 },
  { title: 'Лист с карандашом', value: 3 },
  { title: 'Журнал в конверте', value: 4 },
]
const groups = [
  {
    id: 'hero',
    title: 'Первый экран и кнопки',
    fields: [
      'kicker',
      'title',
      'accent',
      'intro',
      'highlight',
      'create',
      'browse',
      'heroAlt',
    ],
    image: 'heroImage',
  },
  {
    id: 'steps',
    title: 'Как заказать',
    fields: ['stepsTitle', 'printNotice'],
  },
  {
    id: 'preview',
    title: 'Блок «ВАУ!»',
    fields: ['previewTitle', 'previewText', 'previewButton'],
    image: 'previewImage',
  },
  {
    id: 'samples',
    title: 'Примеры журналов',
    fields: ['galleryTitle', 'galleryText', 'bookLabel'],
  },
  {
    id: 'price',
    title: 'Стоимость',
    fields: ['priceTitle', 'formatTitle', 'priceText'],
  },
  { id: 'reviews', title: 'Отзывы', fields: ['reviewsTitle'] },
  { id: 'end', title: 'Кто будет на обложке?', fields: ['cta', 'ctaAccent'] },
  { id: 'faq', title: 'Вопросы и ответы', fields: ['faqTitle'] },
  {
    id: 'footer',
    title: 'Контакты',
    fields: ['contacts', 'phone', 'hours', 'socialHandle'],
  },
] as const
const model = ref<HomeContent>()
const printDays = ref('')
const faq = ref<HomeFaqItem[]>([])
const original = ref('')
const version = ref('')
const conflict = ref(false)
const loading = ref(false)
const error = ref('')
const uploads = ref(0)
const saved = ref(false)
const locked = computed(() => loading.value || uploads.value > 0)
const dirty = computed(
  () =>
    model.value && JSON.stringify([model.value, faq.value]) !== original.value,
)
onBeforeRouteLeave(
  () => !dirty.value || window.confirm('Уйти без сохранения изменений?'),
)
function move(rows: unknown[], i: number, offset: number) {
  rows.splice(i + offset, 0, ...rows.splice(i, 1))
}
function upload(active: boolean) {
  uploads.value += active ? 1 : -1
}
const limits: Partial<Record<HomeTextKey, number>> = {
  create: 20,
  browse: 20,
  phone: 30,
  previewText: 1200,
  galleryText: 1200,
  previewButton: 24,
  intro: 1200,
  priceText: 1200,
}
const invalid = computed(() => {
  const m = model.value
  if (!m) return ''
  for (const group of groups) {
    for (const field of group.fields)
      if (!m[field].trim())
        return group.title + ' — заполните поле «' + homeLabels[field] + '»'
    if ('image' in group && !m[group.image])
      return group.title + ' — загрузите фотографию'
  }
  if (!/^\+?[\d ()-]{5,30}$/.test(m.phone) || !/[0-9]/.test(m.phone))
    return 'Проверьте телефон в контактах'
  if (
    !Number.isInteger(m.price) ||
    m.price < 1 ||
    m.price > 999999 ||
    !Number.isInteger(m.oldPrice) ||
    m.oldPrice < 0 ||
    m.oldPrice > 999999
  )
    return 'Укажите цены в целых рублях до 999 999'
  if (m.oldPrice && m.oldPrice <= m.price)
    return 'Старая цена должна быть выше текущей'
  if (m.steps.some((s) => !s.title.trim() || !s.text.trim()))
    return 'Заполните заголовки и описания шагов'
  if (
    !faq.value.length ||
    faq.value.some((item) => !item.question.trim() || !item.answer.trim())
  )
    return 'Заполните все вопросы и ответы'
  if (
    new Set(faq.value.map((item) => item.question.trim())).size !==
    faq.value.length
  )
    return 'Вопросы не должны повторяться'
  if (m.samples.some((s) => !s.title.trim() || s.images.some((p) => !p)))
    return 'Добавьте название и фотографии для каждого примера'
  const incomplete = m.samples.find(
    (s) => s.pages.length === 1 || s.pages.some((p) => !p),
  )
  if (incomplete)
    return (
      '«' +
      incomplete.title +
      '» — загрузите минимум две страницы или уберите все страницы'
    )
  if (m.reviews.some((r) => !r.name.trim() || !r.role.trim() || !r.text.trim()))
    return 'Заполните все поля отзывов'
  return ''
})
function reset(data: HomeContent, questions: HomeFaqItem[]) {
  faq.value = structuredClone(questions)
  model.value = structuredClone(data)
  original.value = JSON.stringify([data, questions])
}
async function load() {
  loading.value = true
  error.value = ''
  try {
    const data = await adminSettingsApi.get()
    version.value = data.updatedAt
    conflict.value = false
    printDays.value = formatProductionDays(
      data.productionDaysMin,
      data.productionDaysMax,
    )
    reset(resolveHomeContent(data.homeContent), data.homeFaq ?? homeFaqItems)
  } catch {
    error.value = 'Не удалось загрузить главную страницу.'
  } finally {
    loading.value = false
  }
}
async function save() {
  if (!model.value || locked.value || invalid.value || conflict.value) return
  loading.value = true
  error.value = ''
  try {
    const result = await adminSettingsApi.update({
      expectedUpdatedAt: version.value,
      homeContent: model.value,
      homeFaq: faq.value,
    })
    if (!result.homeContent) throw new Error()
    rememberHome(result)
    version.value = result.updatedAt
    printDays.value = formatProductionDays(
      result.productionDaysMin,
      result.productionDaysMax,
    )
    reset(
      resolveHomeContent(result.homeContent),
      result.homeFaq ?? homeFaqItems,
    )
    saved.value = true
  } catch (err) {
    if (isAxiosError(err) && err.response?.status === 409) {
      conflict.value = true
      return
    }
    error.value =
      'Не удалось сохранить изменения. Проверьте поля и повторите попытку.'
  } finally {
    loading.value = false
  }
}
function reloadLatest() {
  if (
    window.confirm(
      'Загрузить актуальную версию? Несохранённые правки в этой вкладке будут потеряны.',
    )
  ) {
    void load()
  }
}
onMounted(load)
</script>
<template>
  <div class="editor">
    <h1 class="text-h5 mb-4">Главная страница</h1>
    <p class="mb-4">
      Изменения появятся на сайте после публикации. Первое фото в каждом примере
      станет обложкой.
    </p>
    <v-progress-linear v-if="loading" indeterminate />
    <template v-if="model">
      <fieldset :disabled="loading">
        <details v-for="g in groups" :key="g.id">
          <summary>{{ g.title }}</summary>
          <div class="pa-4">
            <template v-for="field in g.fields" :key="field">
              <v-textarea
                v-if="
                  [
                    'kicker',
                    'title',
                    'intro',
                    'priceText',
                    'previewText',
                    'galleryText',
                    'faqTitle',
                  ].includes(field)
                "
                v-model="model[field]"
                :label="homeLabels[field]"
                rows="2"
                auto-grow
                :maxlength="limits[field] ?? 120"
              />
              <v-text-field
                v-else
                v-model="model[field]"
                :label="homeLabels[field]"
                :maxlength="limits[field] ?? 120"
              />
            </template>
            <template v-if="'image' in g">
              <p class="mb-2">
                {{
                  g.id === 'preview'
                    ? 'Изображение разворота'
                    : 'Фотография блока'
                }}
              </p>
              <ImageUploader
                :key="model[g.image]"
                :model-value="model[g.image]"
                @uploading="upload"
                @update:model-value="
                  model[g.image] = toStoredAssetPath($event) ?? ''
                "
              />
            </template>
            <template v-if="g.id === 'price'">
              <v-alert type="info" variant="tonal" class="mb-4"
                >Цены показываются на главной. Тарифы конструктора и сумма
                заказа не изменятся.</v-alert
              >
              <v-text-field
                v-model.number="model.price"
                type="number"
                min="1"
                max="999999"
                label="Цена от, ₽"
              />
              <v-text-field
                v-model.number="model.oldPrice"
                type="number"
                min="0"
                max="999999"
                label="Старая цена, ₽ (0 — скрыть)"
              />
            </template>
            <template v-if="g.id === 'faq'">
              <v-card
                v-for="(item, i) in faq"
                :key="i"
                variant="outlined"
                class="pa-4 mb-4"
              >
                <v-text-field
                  v-model="item.question"
                  :label="'Вопрос ' + (i + 1)"
                  maxlength="200"
                />
                <v-textarea
                  v-model="item.answer"
                  label="Ответ"
                  maxlength="2000"
                  auto-grow
                  rows="2"
                />
                <v-btn
                  color="error"
                  variant="text"
                  :disabled="faq.length === 1"
                  @click="faq.splice(i, 1)"
                  >Удалить</v-btn
                >
              </v-card>
              <v-btn
                variant="outlined"
                :disabled="faq.length >= 30"
                @click="faq.push({ question: '', answer: '' })"
                >Добавить вопрос</v-btn
              >
            </template>
            <p v-if="g.id === 'samples'">
              Кнопка в блоке «ВАУ!» открывает первый журнал со страницами. Если
              страниц нет, откроется первая фотография.
            </p>
            <template
              v-if="
                g.id === 'steps' || g.id === 'reviews' || g.id === 'samples'
              "
            >
              <div v-if="g.id === 'steps'" class="mb-4">
                <p>
                  Вместо <code>{срок}</code> подставляется срок изготовления из
                  <RouterLink
                    class="text-primary text-decoration-underline"
                    :to="{ name: 'admin-settings' }"
                    >настроек платформы</RouterLink
                  >.
                </p>
                <p class="text-body-sm mb-1">На главной странице</p>
                <strong>{{
                  formatPrintNotice(model.printNotice, printDays)
                }}</strong>
              </div>
              <p v-if="g.id === 'reviews'">
                Если убрать все отзывы, блок скроется.
              </p>
              <v-card
                v-for="(row, i) in model[g.id]"
                :key="i"
                variant="outlined"
                class="pa-4 my-4"
              >
                <div class="d-flex align-center mb-3">
                  <b>№ {{ i + 1 }}</b
                  ><v-spacer />
                  <v-btn
                    size="small"
                    icon="mdi-arrow-up"
                    variant="text"
                    aria-label="Выше"
                    :disabled="locked || i === 0"
                    @click="move(model[g.id], i, -1)"
                  />
                  <v-btn
                    size="small"
                    icon="mdi-arrow-down"
                    variant="text"
                    aria-label="Ниже"
                    :disabled="locked || i === model[g.id].length - 1"
                    @click="move(model[g.id], i, 1)"
                  />
                  <v-btn
                    size="small"
                    color="error"
                    variant="text"
                    :disabled="
                      locked ||
                      (g.id === 'steps' && model.steps.length === 1) ||
                      (g.id === 'samples' && model.samples.length === 1)
                    "
                    @click="model[g.id].splice(i, 1)"
                    >Удалить</v-btn
                  >
                </div>
                <v-text-field
                  v-if="'title' in row"
                  v-model="row.title"
                  label="Название"
                  maxlength="120"
                />
                <v-select
                  v-if="'illustration' in row"
                  v-model="row.illustration"
                  label="Иллюстрация шага"
                  :items="illustrations"
                />
                <template v-if="'name' in row">
                  <v-text-field
                    v-model="row.name"
                    label="Имя"
                    maxlength="120"
                  />
                  <v-text-field
                    v-model="row.role"
                    label="Подпись под именем"
                    maxlength="120"
                  />
                </template>
                <v-textarea
                  v-if="'text' in row"
                  v-model="row.text"
                  label="Текст"
                  :maxlength="g.id === 'reviews' ? 2000 : 1200"
                  rows="3"
                  auto-grow
                />
                <template v-if="'images' in row">
                  <v-text-field
                    v-model="row.occasion"
                    label="Повод (необязательно)"
                    maxlength="120"
                  />
                  <h4 class="mb-3">Фотографии в галерее</h4>
                  <HomeImageList
                    v-model:images="row.images"
                    :min="1"
                    :max="20"
                    :locked="locked"
                    @uploading="upload"
                  />
                  <details class="pa-3 mt-4">
                    <summary>
                      Страницы для перелистывания ({{ row.pages.length }})
                    </summary>
                    <HomeJournalPages
                      v-model="row.pages"
                      :title="row.title"
                      :locked="locked"
                      @uploading="upload"
                    />
                  </details>
                </template>
              </v-card>
              <v-btn
                v-if="g.id === 'reviews'"
                :disabled="model.reviews.length >= 30"
                variant="outlined"
                @click="model.reviews.push({ name: '', role: '', text: '' })"
                >Добавить отзыв</v-btn
              >
              <v-btn
                v-if="g.id === 'steps'"
                :disabled="model.steps.length >= 10"
                variant="outlined"
                @click="
                  model.steps.push({ title: '', text: '', illustration: 0 })
                "
                >Добавить шаг</v-btn
              >
              <v-btn
                v-if="g.id === 'samples'"
                :disabled="model.samples.length >= 25"
                variant="outlined"
                @click="
                  model.samples.push({
                    title: '',
                    occasion: '',
                    images: [''],
                    pages: [],
                  })
                "
                >Добавить пример</v-btn
              >
            </template>
          </div>
        </details>
      </fieldset>
      <div class="publish">
        <v-alert v-if="conflict" type="warning" variant="tonal">
          Настройки изменились. Ваши правки остались в форме и не опубликованы.
          Скопируйте их перед загрузкой актуальной версии.
          <v-btn variant="text" :disabled="locked" @click="reloadLatest"
            >Загрузить актуальную версию</v-btn
          >
        </v-alert>
        <span v-else>{{
          uploads
            ? 'Идёт загрузка…'
            : invalid || (dirty ? 'Есть несохранённые изменения' : '')
        }}</span>
        <v-btn
          color="primary"
          :loading="loading"
          :disabled="locked || !!invalid || !dirty || conflict"
          @click="save"
          >Опубликовать</v-btn
        >
      </div>
    </template>
    <v-alert v-if="error" type="error">{{ error }}</v-alert>
    <v-btn v-if="!model && error" @click="load">Повторить</v-btn>
    <v-snackbar v-model="saved">Главная страница обновлена</v-snackbar>
  </div>
</template>
<style scoped>
.editor {
  max-width: 960px;
}
fieldset {
  border: 0;
  min-width: 0;
}
details {
  background: white;
  border: 1px solid #ddd;
  border-radius: 8px;
  margin-bottom: 12px;
}
summary {
  cursor: pointer;
  padding: 18px;
  font-weight: 600;
}
.publish {
  position: sticky;
  bottom: 0;
  background: white;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
  gap: 12px;
  flex-wrap: wrap;
  border-top: 1px solid #ddd;
}
</style>
