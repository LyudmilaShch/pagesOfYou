<template>
  <div class="mt-edit-page">
    <div class="mt-edit-page__inner">
      <header class="mt-edit-page__header">
        <div>
          <router-link :to="{ name: 'admin-magazine-types' }" class="mt-edit-page__back">
            <v-icon size="16">mdi-arrow-left</v-icon>
            Типы журналов
          </router-link>
          <h1 class="mt-edit-page__title">{{ form.name || 'Редактирование типа' }}</h1>
        </div>
        <div class="mt-edit-page__status-chips">
          <v-chip v-if="form.isActive" color="success" size="small" variant="tonal" label>Активен</v-chip>
          <v-chip v-if="!form.isAvailableToCustomers" color="warning" size="small" variant="tonal" label>
            Недоступен пользователям
          </v-chip>
        </div>
      </header>

      <!-- 9 tabs with long Russian labels don't fit a mobile-width v-tabs bar — Vuetify falls
           back to horizontal swipe-scroll with no visible arrow affordance on touch, so tabs past
           the first 2-3 (like "AI-тексты") are easy to miss entirely. A plain dropdown is far more
           discoverable there; desktop keeps the familiar tab bar. -->
      <v-select
        v-if="isMobileViewport"
        v-model="activeTab"
        :items="tabItems"
        item-title="label"
        item-value="value"
        variant="outlined"
        density="comfortable"
        hide-details
        class="mt-edit-page__tabs-select"
      />
      <v-tabs v-else v-model="activeTab" color="primary" class="mt-edit-page__tabs">
        <v-tab v-for="tab in tabItems" :key="tab.value" :value="tab.value">{{ tab.label }}</v-tab>
      </v-tabs>

      <v-window v-model="activeTab" class="mt-edit-page__window">
        <v-window-item value="general">
          <v-card variant="outlined" class="mt-edit-page__card">
            <v-card-text class="mt-edit-page__form">
              <v-text-field v-model="form.name" label="Название *" variant="outlined" />
              <v-text-field v-model="form.slug" label="Slug *" variant="outlined" />
              <v-textarea v-model="form.description" label="Описание" variant="outlined" rows="3" />
              <v-text-field
                v-model="form.tagsText"
                label="Теги"
                variant="outlined"
                hint="Перечислите темы через запятую. Они появятся в окне с описанием журнала."
                persistent-hint
              />
              <v-text-field v-model.number="form.sortOrder" label="Порядок" type="number" variant="outlined" />
              <v-switch v-model="form.isActive" label="Активен" color="primary" hide-details />
              <v-btn color="primary" :loading="saving" @click="saveGeneral">Сохранить</v-btn>
            </v-card-text>
          </v-card>
        </v-window-item>

        <v-window-item value="price">
          <v-card variant="outlined" class="mt-edit-page__card">
            <v-card-text class="mt-edit-page__form">
              <v-text-field
                v-model.number="form.layoutPrice"
                label="Электронный журнал (PDF), ₽"
                type="number"
                min="0"
                variant="outlined"
              />
              <v-text-field
                v-model.number="form.printPrice"
                label="Доплата за печать журнала, ₽"
                type="number"
                min="0"
                variant="outlined"
              />
              <v-text-field
                v-model.number="form.layoutPricePerExtraSpread"
                label="Дополнительный разворот в PDF, ₽"
                type="number"
                min="0"
                hint="Эта сумма входит в стоимость дополнительного разворота в обоих вариантах."
                persistent-hint
                variant="outlined"
              />
              <v-text-field
                v-model.number="form.printPricePerExtraSpread"
                label="Печать дополнительного разворота, ₽"
                type="number"
                min="0"
                hint="Для печатного журнала эта сумма прибавляется к цене дополнительного разворота в PDF."
                persistent-hint
                variant="outlined"
              />
              <v-text-field
                v-model.number="form.oldPrice"
                label="Прежняя цена PDF, ₽"
                type="number"
                variant="outlined"
                hint="Прежняя цена будет зачёркнута, если она выше текущей."
                persistent-hint
              />
              <v-text-field
                v-model.number="form.oldPrintPrice"
                label="Прежняя цена с печатью, ₽"
                type="number"
                variant="outlined"
                hint="Укажите прежнюю общую стоимость макета и печати"
                persistent-hint
              />
              <v-text-field
                v-model.number="form.includedSpreads"
                label="Число разворотов в базовой цене"
                type="number"
                min="2"
                step="2"
                :hint="form.includedSpreads ? `= ${form.includedSpreads * 2} страниц (включая обложку)` : 'Число страниц должно делиться на 4'"
                persistent-hint
                :rules="[evenNum]"
                variant="outlined"
              />
              <p class="mt-edit-page__section">Срок, формат и материал</p>
              <v-text-field v-model="form.printLeadTime" label="Срок изготовления печатного журнала" variant="outlined" placeholder="3–4 дня" />
              <v-text-field v-model="form.layoutLeadTime" label="Срок подготовки PDF" variant="outlined" placeholder="1–2 дня" />
              <v-text-field v-model="form.printFormat" label="Формат печатного журнала" variant="outlined" placeholder="А4, 210 × 297 мм" />
              <v-text-field v-model="form.layoutFormat" label="Формат электронного журнала" variant="outlined" placeholder="PDF" />
              <v-text-field v-model="form.printMaterial" label="Бумага и отделка" variant="outlined" placeholder="Мелованная бумага" />
              <v-text-field v-model="form.layoutMaterial" label="Материал электронного журнала (если применимо)" variant="outlined" />
              <p class="mt-edit-page__section">Описание и доставка</p>
              <v-text-field
                v-model="form.printVariantDescription"
                label="Описание печатного журнала"
                variant="outlined"
                placeholder="Полноцветная печать и доставка по всей России"
              />
              <v-text-field
                v-model="form.layoutVariantDescription"
                label="Описание электронной версии"
                variant="outlined"
                placeholder="Электронный журнал в формате PDF"
              />
              <v-text-field
                v-model.number="form.deliveryPriceFrom"
                label="Минимальная стоимость доставки, ₽"
                type="number"
                min="0"
                variant="outlined"
                hint="Показывается в разделе «Подробнее». На расчёт доставки при оформлении заказа не влияет."
                persistent-hint
              />
              <v-text-field
                v-model="form.layoutDeliveryNote"
                label="Как покупатель получит PDF"
                variant="outlined"
                placeholder="Ссылка на скачивание"
              />
              <v-btn color="primary" :loading="saving" @click="savePrice">Сохранить</v-btn>
            </v-card-text>
          </v-card>
        </v-window-item>

        <v-window-item value="seo">
          <v-card variant="outlined" class="mt-edit-page__card">
            <v-card-text class="mt-edit-page__form">
              <v-text-field v-model="form.seoTitle" label="SEO заголовок" variant="outlined" />
              <v-textarea v-model="form.seoDescription" label="SEO описание" variant="outlined" rows="3" />
              <v-btn color="primary" :loading="saving" @click="saveSeo">Сохранить</v-btn>
            </v-card-text>
          </v-card>
        </v-window-item>

        <v-window-item value="image">
          <v-card variant="outlined" class="mt-edit-page__card">
            <v-card-text class="mt-edit-page__form">
              <ImageUploader v-model="form.coverImage" />
              <v-btn color="primary" :loading="saving" @click="saveImage">Сохранить</v-btn>
            </v-card-text>
          </v-card>
        </v-window-item>

        <v-window-item value="discounts">
          <v-card variant="outlined" class="mt-edit-page__card">
            <v-card-text class="mt-edit-page__form">
              <v-select
                v-model="form.badgeType"
                :items="badgeOptions"
                item-title="title"
                item-value="value"
                label="Метка на обложке"
                variant="outlined"
                clearable
              />
              <v-text-field v-model="form.badgeText" label="Свой текст метки" variant="outlined" />
              <v-btn color="primary" :loading="saving" @click="saveDiscounts">Сохранить</v-btn>
            </v-card-text>
          </v-card>
        </v-window-item>

        <v-window-item value="pages">
          <MagazineTypePagesTab :magazine-type-id="magazineTypeId" />
        </v-window-item>

        <v-window-item value="questions">
          <MagazineTypeQuestionsTab :magazine-type-id="magazineTypeId" />
        </v-window-item>

        <v-window-item value="ai-texts">
          <MagazineTypeAiTextsTab :magazine-type-id="magazineTypeId" />
        </v-window-item>

        <v-window-item value="default-spreads">
          <MagazineTypeDefaultSpreadsTab
            :magazine-type-id="magazineTypeId"
            :included-spreads="form.includedSpreads ?? 0"
          />
        </v-window-item>
      </v-window>
    </div>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" location="bottom center" :timeout="3000">
      {{ snackbar.text }}
    </v-snackbar>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import MagazineTypeAiTextsTab from '@/features/admin/components/MagazineTypeAiTextsTab.vue'
import MagazineTypeDefaultSpreadsTab from '@/features/admin/components/MagazineTypeDefaultSpreadsTab.vue'
import MagazineTypePagesTab from '@/features/admin/components/MagazineTypePagesTab.vue'
import MagazineTypeQuestionsTab from '@/features/admin/components/MagazineTypeQuestionsTab.vue'
import { useMagazineTypesStore } from '@/features/admin/stores/magazine-types.store'
import ImageUploader from '@/components/ImageUploader.vue'
import { adminMagazineTypesApi, type BadgeType } from '@/shared/api/admin/magazine-types.api'

const route = useRoute()
const store = useMagazineTypesStore()
const magazineTypeId = route.params.id as string
const activeTab = ref((route.query.tab as string) || 'general')
const saving = ref(false)

const tabItems = [
  { value: 'general', label: 'Общие сведения' },
  { value: 'price', label: 'Цена' },
  { value: 'seo', label: 'SEO' },
  { value: 'image', label: 'Изображение' },
  { value: 'discounts', label: 'Метка на обложке' },
  { value: 'pages', label: 'Страницы журнала' },
  { value: 'questions', label: 'Вопросы' },
  { value: 'ai-texts', label: 'AI-тексты' },
  { value: 'default-spreads', label: 'Развороты по умолчанию' },
]

// Same threshold as the `mobile-only` SCSS mixin (`$breakpoint-mobile-max: 767px`).
const isMobileViewport = ref(false)
let mobileMediaQuery: MediaQueryList | null = null

function updateIsMobileViewport(): void {
  isMobileViewport.value = mobileMediaQuery?.matches ?? false
}

const evenNum = (v: number) => v % 2 === 0 || 'Для печати укажите чётное число разворотов'

const badgeOptions = [
  { value: 'TOP' as BadgeType, title: 'Хит продаж' },
  { value: 'NEW' as BadgeType, title: 'Новинка' },
  { value: 'SALE' as BadgeType, title: 'Акция' },
  { value: 'POPULAR' as BadgeType, title: 'Часто выбирают' },
  { value: 'LIMITED' as BadgeType, title: 'Ограниченная серия' },
]

const form = reactive({
  name: '',
  slug: '',
  description: '',
  tagsText: '',
  coverImage: null as string | null,
  basePrice: null as number | null,
  oldPrice: null as number | null,
  oldPrintPrice: null as number | null,
  includedSpreads: 8 as number | null,
  pricePerExtraFourPages: null as number | null,
  layoutPrice: null as number | null,
  printPrice: null as number | null,
  layoutPricePerExtraSpread: null as number | null,
  printPricePerExtraSpread: null as number | null,
  badgeType: null as BadgeType | null,
  badgeText: '',
  printLeadTime: '',
  layoutLeadTime: '',
  printFormat: '',
  layoutFormat: '',
  printMaterial: '',
  layoutMaterial: '',
  printVariantDescription: '',
  layoutVariantDescription: '',
  deliveryPriceFrom: null as number | null,
  layoutDeliveryNote: '',
  isActive: true,
  sortOrder: 0,
  seoTitle: '',
  seoDescription: '',
  isAvailableToCustomers: true,
})

const snackbar = reactive({
  show: false,
  text: '',
  color: 'success' as 'success' | 'error',
})

watch(
  () => route.query.tab,
  (tab) => {
    if (typeof tab === 'string' && tab) {
      activeTab.value = tab
    }
  },
)

// Leaving "Страницы" is the only time page templates (cover/back-cover) could have changed —
// refresh just the availability chip, without re-filling the whole form and losing unsaved edits
// on other tabs.
watch(activeTab, (tab, previousTab) => {
  if (previousTab === 'pages' && tab !== 'pages') {
    void refreshAvailability()
  }
})

async function refreshAvailability(): Promise<void> {
  try {
    const item = await adminMagazineTypesApi.getOne(magazineTypeId)
    form.isAvailableToCustomers = item.isAvailableToCustomers
  } catch {
    // Non-critical — the chip just keeps showing its last known state.
  }
}

function notify(text: string, color: 'success' | 'error'): void {
  snackbar.text = text
  snackbar.color = color
  snackbar.show = true
}

function fillForm(item: Awaited<ReturnType<typeof adminMagazineTypesApi.getOne>>): void {
  form.name = item.name
  form.slug = item.slug
  form.description = item.description ?? ''
  form.tagsText = (item.tags ?? []).join(', ')
  form.coverImage = item.coverImage ?? null
  form.basePrice = item.basePrice != null ? Number(item.basePrice) : null
  form.oldPrice = item.oldPrice != null ? Number(item.oldPrice) : null
  form.oldPrintPrice = item.oldPrintPrice != null ? Number(item.oldPrintPrice) : null
  form.includedSpreads = item.includedSpreads
  form.pricePerExtraFourPages = item.pricePerExtraFourPages != null ? Number(item.pricePerExtraFourPages) : null
  form.layoutPrice = item.layoutPrice != null ? Number(item.layoutPrice) : form.basePrice
  form.printPrice = item.printPrice != null ? Number(item.printPrice) : null
  form.layoutPricePerExtraSpread =
    item.layoutPricePerExtraSpread != null ? Number(item.layoutPricePerExtraSpread) : null
  form.printPricePerExtraSpread =
    item.printPricePerExtraSpread != null ? Number(item.printPricePerExtraSpread) : null
  form.badgeType = item.badgeType ?? null
  form.badgeText = item.badgeText ?? ''
  form.printLeadTime = item.printLeadTime ?? ''
  form.layoutLeadTime = item.layoutLeadTime ?? ''
  form.printFormat = item.printFormat ?? ''
  form.layoutFormat = item.layoutFormat ?? ''
  form.printMaterial = item.printMaterial ?? ''
  form.layoutMaterial = item.layoutMaterial ?? ''
  form.printVariantDescription = item.printVariantDescription ?? ''
  form.layoutVariantDescription = item.layoutVariantDescription ?? ''
  form.deliveryPriceFrom = item.deliveryPriceFrom != null ? Number(item.deliveryPriceFrom) : null
  form.layoutDeliveryNote = item.layoutDeliveryNote ?? ''
  form.isActive = item.isActive
  form.sortOrder = item.sortOrder
  form.seoTitle = item.seoTitle ?? ''
  form.seoDescription = item.seoDescription ?? ''
  form.isAvailableToCustomers = item.isAvailableToCustomers
}

async function loadType(): Promise<void> {
  const item = await adminMagazineTypesApi.getOne(magazineTypeId)
  fillForm(item)
}

async function savePatch(payload: Record<string, unknown>): Promise<void> {
  saving.value = true
  try {
    await store.updateMagazineType(magazineTypeId, payload)
    notify('Сохранено', 'success')
  } catch {
    notify('Ошибка сохранения', 'error')
  } finally {
    saving.value = false
  }
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function optionalNumber(value: unknown): number | null {
  if (value == null || value === '') return null
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) ? num : null
}

function parseTags(value: string): string[] {
  return value
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0)
}

function saveGeneral(): Promise<void> {
  return savePatch({
    name: form.name.trim(),
    slug: form.slug.trim(),
    description: form.description.trim() || undefined,
    tags: parseTags(form.tagsText),
    sortOrder: form.sortOrder,
    isActive: form.isActive,
  })
}

function savePrice(): Promise<void> {
  return savePatch({
    layoutPrice: form.layoutPrice ?? undefined,
    printPrice: form.printPrice ?? undefined,
    layoutPricePerExtraSpread: form.layoutPricePerExtraSpread ?? undefined,
    printPricePerExtraSpread: form.printPricePerExtraSpread ?? undefined,
    oldPrice: optionalNumber(form.oldPrice),
    oldPrintPrice: optionalNumber(form.oldPrintPrice),
    includedSpreads: form.includedSpreads ?? undefined,
    printLeadTime: blankToNull(form.printLeadTime),
    layoutLeadTime: blankToNull(form.layoutLeadTime),
    printFormat: blankToNull(form.printFormat),
    layoutFormat: blankToNull(form.layoutFormat),
    printMaterial: blankToNull(form.printMaterial),
    layoutMaterial: blankToNull(form.layoutMaterial),
    printVariantDescription: blankToNull(form.printVariantDescription),
    layoutVariantDescription: blankToNull(form.layoutVariantDescription),
    deliveryPriceFrom: optionalNumber(form.deliveryPriceFrom),
    layoutDeliveryNote: blankToNull(form.layoutDeliveryNote),
  })
}

function saveSeo(): Promise<void> {
  return savePatch({
    seoTitle: form.seoTitle.trim() || undefined,
    seoDescription: form.seoDescription.trim() || undefined,
  })
}

function saveImage(): Promise<void> {
  return savePatch({
    coverImage: form.coverImage || undefined,
  })
}

function saveDiscounts(): Promise<void> {
  return savePatch({
    badgeType: form.badgeType ?? undefined,
    badgeText: form.badgeText.trim() || undefined,
  })
}

onMounted(() => {
  void loadType()

  mobileMediaQuery = window.matchMedia('(max-width: 767px)')
  updateIsMobileViewport()
  mobileMediaQuery.addEventListener('change', updateIsMobileViewport)
})

onBeforeUnmount(() => {
  mobileMediaQuery?.removeEventListener('change', updateIsMobileViewport)
})
</script>

<style scoped lang="scss">
.mt-edit-page__inner {
  @include page-container;
  padding-top: $spacing-8;
  padding-bottom: $spacing-12;
}

.mt-edit-page__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: $spacing-4;
  margin-bottom: $spacing-6;
}

.mt-edit-page__back {
  display: inline-flex;
  align-items: center;
  gap: $spacing-1;
  margin-bottom: $spacing-2;
  color: $text-secondary;
  text-decoration: none;
  font-size: $font-size-body-sm;
}

.mt-edit-page__title {
  margin: 0;
  font-family: $font-family-display;
  font-size: $font-size-h3;
}

.mt-edit-page__status-chips {
  display: flex;
  align-items: center;
  gap: $spacing-2;
  flex-wrap: wrap;
  flex-shrink: 0;
}

.mt-edit-page__tabs {
  margin-bottom: $spacing-4;
}

.mt-edit-page__tabs-select {
  margin-bottom: $spacing-4;
}

.mt-edit-page__card {
  padding: $spacing-2;
}

.mt-edit-page__form {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  max-width: 560px;
}

.mt-edit-page__section {
  margin: $spacing-2 0 0;
  font-size: $font-size-body-sm;
  font-weight: $font-weight-semibold;
  color: $text-primary;
}
</style>
