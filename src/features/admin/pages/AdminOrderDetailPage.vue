<template>
  <div class="od-page">
    <div class="od-page__inner">
      <header class="od-page__header">
        <div>
          <router-link :to="{ name: 'admin-orders', query: { review: $route.query.review } }" class="od-page__back">
            <v-icon size="16">mdi-arrow-left</v-icon>
            Заказы
          </router-link>
          <h1 class="od-page__title">Заказ №{{ shortId }}</h1>
        </div>
        <div v-if="order" class="od-page__header-actions">
          <v-btn
            variant="outlined"
            size="small"
            :loading="exportingPdf"
            :disabled="archived"
            @click="handleExportPdf"
          >
            <v-icon size="16" start>mdi-file-pdf-box</v-icon>
            Скачать PDF
          </v-btn>
          <v-chip v-if="archived" size="small" variant="tonal" label>В архиве</v-chip>
          <v-select
            v-else
            :model-value="statusDraft"
            :items="statusOptions"
            item-title="title"
            item-value="value"
            density="compact"
            variant="outlined"
            hide-details
            :loading="savingStatus"
            :disabled="savingStatus"
            aria-label="Статус заказа"
            class="od-page__status-select"
            @update:model-value="onStatusSelected"
          >
            <template #selection="{ item }">
              <v-chip :color="ORDER_STATUS_COLORS[item.value as OrderStatus]" size="small" variant="tonal" label>
                {{ item.title }}
              </v-chip>
            </template>
          </v-select>
        </div>
      </header>

      <div v-if="store.loadingCurrent" class="od-page__loading">
        <v-progress-circular indeterminate color="primary" size="32" />
      </div>

      <div v-else-if="!order" class="od-page__empty">
        <v-icon size="40" color="textDisabled">mdi-alert-circle-outline</v-icon>
        <p>Заказ не найден</p>
      </div>

      <template v-else>
        <p v-if="archived" class="od-page__archived">{{ ARCHIVED_ORDER_NOTE }}</p>
        <p v-else-if="order.availableUntil" class="od-page__until">
          Файлы хранятся до {{ formatDay(order.availableUntil) }}
        </p>

        <div class="od-page__grid">
          <!-- Summary card -->
          <v-card variant="outlined" class="od-card">
            <v-card-text class="od-card__body">
              <h2 class="od-card__title">Сводка</h2>
              <dl class="od-info-list">
                <div class="od-info-list__row">
                  <dt>Журнал</dt>
                  <dd>{{ order.magazineType.name }}</dd>
                </div>
                <div class="od-info-list__row">
                  <dt>Вариант</dt>
                  <dd>{{ fulfillmentLabel }}</dd>
                </div>
                <div v-if="order.magazineStyle" class="od-info-list__row">
                  <dt>Стиль</dt>
                  <dd>{{ order.magazineStyle.name }}</dd>
                </div>
                <div class="od-info-list__row">
                  <dt>Сумма</dt>
                  <dd class="od-info-list__price">{{ formatPrice(order.totalPrice) }}</dd>
                </div>
                <div class="od-info-list__row">
                  <dt>Оформлен</dt>
                  <dd>{{ order.submittedAt ? formatDateTime(order.submittedAt) : '—' }}</dd>
                </div>
                <div class="od-info-list__row">
                  <dt>Создан</dt>
                  <dd>{{ formatDateTime(order.createdAt) }}</dd>
                </div>
                <div v-if="order.paidAt" class="od-info-list__row">
                  <dt>Оплачен</dt>
                  <dd>{{ formatDateTime(order.paidAt) }}</dd>
                </div>
                <div v-if="order.completedAt" class="od-info-list__row">
                  <dt>Завершён</dt>
                  <dd>{{ formatDateTime(order.completedAt) }}</dd>
                </div>
              </dl>
              <v-alert v-if="order.layoutIssue" :type="order.layoutIssueResolved ? 'success' : 'warning'" variant="tonal" class="mt-4">
                <strong>Бесплатное исправление PDF · 24 часа</strong>
                <div v-if="order.layoutIssueAt">{{ formatDateTime(order.layoutIssueAt) }}</div>
                <p style="white-space: pre-wrap; overflow-wrap: anywhere">{{ order.layoutIssue }}</p>
                <p v-if="order.layoutIssueNetwork">{{ order.layoutIssueNetwork }} · {{ order.layoutIssueProfile }}</p>
                <p>Статус обращения — {{ order.layoutIssueResolved ? 'Решено' : 'На рассмотрении' }}</p>
                <v-btn size="small" :loading="savingIssue" @click="changeIssueStatus">
                  {{ order.layoutIssueResolved ? 'Вернуть на рассмотрение' : 'Отметить решённым' }}
                </v-btn>
              </v-alert>
              <p v-if="order.notes" class="od-card__notes">{{ order.notes }}</p>
            </v-card-text>
          </v-card>

          <!-- Customer card -->
          <v-card variant="outlined" class="od-card">
            <v-card-text class="od-card__body">
              <h2 class="od-card__title">Покупатель</h2>
              <dl class="od-info-list">
                <div class="od-info-list__row">
                  <dt>Имя</dt>
                  <dd>{{ order.user.name || '—' }}</dd>
                </div>
                <div class="od-info-list__row">
                  <dt>Телефон</dt>
                  <dd>{{ order.user.phone || '—' }}</dd>
                </div>
                <div v-if="order.user.designerNetwork" class="od-info-list__row">
                  <dt>Соцсеть</dt>
                  <dd>{{ order.user.designerNetwork }}</dd>
                </div>
                <div v-if="order.user.designerProfile" class="od-info-list__row">
                  <dt>Профиль</dt>
                  <dd>
                    <a v-if="profileUrl" :href="profileUrl" target="_blank" rel="noopener noreferrer">{{ order.user.designerProfile }}</a>
                    <template v-else>{{ order.user.designerProfile }}</template>
                  </dd>
                </div>
                <div v-if="order.user.email" class="od-info-list__row">
                  <dt>Email</dt>
                  <dd>{{ order.user.email }}</dd>
                </div>
              </dl>
            </v-card-text>
          </v-card>
        </div>

        <!-- Journal pages -->
        <v-card variant="outlined" class="od-card">
          <v-card-text class="od-card__body">
            <h2 class="od-card__title">Развороты журнала ({{ order.journalPages.length }})</h2>
            <div class="od-pages">
              <router-link
                v-for="page in order.journalPages"
                :key="page.id"
                :to="archived ? { name: 'admin-order-detail', params: { id: orderId } } : { name: 'admin-order-journal-page-editor', params: { orderId, journalPageId: page.id } }"
                class="od-page-item"
                :class="{ 'od-page-item--locked': archived }"
                @click="onPageClick"
              >
                <div class="od-page-item__thumbs">
                  <JournalSpreadThumbnail :canvas-data="materializedCanvas(page)" />
                  <div v-if="!archived" class="od-page-item__edit-overlay">
                    <v-icon size="20" color="white">mdi-pencil-outline</v-icon>
                  </div>
                </div>
                <div class="od-page-item__meta">
                  <span class="od-page-item__order">#{{ page.sortOrder + 1 }}</span>
                  <span class="od-page-item__type">{{ page.magazinePage.pageType }}</span>
                </div>
              </router-link>
            </div>
          </v-card-text>
        </v-card>
      </template>
    </div>

    <v-dialog v-model="cancelDialog" max-width="420" persistent>
      <v-card>
        <v-card-title>Отменить заказ?</v-card-title>
        <v-card-text>
          Статус сменится на «Отменён». Клиент увидит заказ как отменённый.
        </v-card-text>
        <v-card-actions>
          <v-btn variant="text" :disabled="savingStatus" @click="dismissCancel">Не отменять</v-btn>
          <v-spacer />
          <v-btn color="error" :loading="savingStatus" @click="confirmCancel">Отменить заказ</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="showExportError" color="error" location="bottom center" :timeout="4000">
      {{ exportError }}
    </v-snackbar>
    <v-snackbar v-model="statusErrorOpen" color="error" location="bottom center" :timeout="4000">
      {{ statusError }}
    </v-snackbar>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAdminOrdersStore } from '../stores/orders.store'
import { adminOrdersApi, type AdminOrderJournalPage } from '@/shared/api/admin/orders.api'
import {
  ORDER_FULFILLMENT_LABELS,
  ORDER_STATUS_COLORS,
  ORDER_STATUS_LABELS,
  allowedOrderStatuses,
  type OrderStatus,
} from '@/features/order-builder/constants/order-status.constants'
import type { CanvasData } from '@/modules/editor/models/canvas-data.model'
import { normalizeCanvasData } from '@/modules/editor/models/canvas-data.model'
import { coverRender } from '@/features/order-builder/utils/cover-color.util'
import { materializeCanvasData } from '@/features/order-builder/utils/merge-placeholder-element.util'
import { tocEntriesForPage } from '@/features/order-builder/utils/journal-structure.util'
import JournalSpreadThumbnail from '@/modules/editor/components/JournalSpreadThumbnail.vue'
import { ARCHIVED_ORDER_NOTE } from '@/features/order-builder/constants/retention-copy'

const route = useRoute()
const store = useAdminOrdersStore()

const orderId = computed(() => String(route.params.id))
const order = computed(() =>
  !store.loadingCurrent && store.current?.id === orderId.value ? store.current : null,
)
const profileUrl = computed(() => {
  const profile = order.value?.user.designerProfile
  if (!profile) return null
  try {
    const url = new URL(profile)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
})
const shortId = computed(() => orderId.value.slice(0, 8))
const archived = computed(() => Boolean(order.value?.archivedAt))

function onPageClick(event: MouseEvent): void {
  if (archived.value) {
    event.preventDefault()
  }
}

const savingStatus = ref(false)
const cancelDialog = ref(false)
const statusDraft = computed(() => cancelDialog.value ? 'CANCELLED' : order.value?.status ?? null)
const statusError = ref<string | null>(null)
const statusErrorOpen = computed({
  get: () => statusError.value !== null,
  set: (value: boolean) => {
    if (!value) statusError.value = null
  },
})

const fulfillmentLabel = computed(() => {
  const fulfillment = order.value?.fulfillment
  if (!fulfillment) return 'Не выбран'
  return ORDER_FULFILLMENT_LABELS[fulfillment]
})

const statusOptions = computed(() => {
  const allowed = allowedOrderStatuses(order.value?.fulfillment ?? null)
  const current = order.value?.status
  const values = current && !allowed.includes(current) ? [current, ...allowed] : allowed
  return values.map((status) => ({
    value: status,
    title: ORDER_STATUS_LABELS[status],
  }))
})

watch(orderId, async (id) => {
  cancelDialog.value = false
  statusError.value = null
  try {
    await store.loadOrder(id)
  } catch {
    statusError.value = store.error
  }
}, { immediate: true })

const exportingPdf = ref(false)
const exportError = ref<string | null>(null)
const showExportError = computed({
  get: () => exportError.value !== null,
  set: (value: boolean) => {
    if (!value) {
      exportError.value = null
    }
  },
})

/** Renders every journal page through the real editor (Puppeteer, server-side — see
 * PdfExportService) and converts it to print-ready CMYK, so this can take a while on a long
 * journal; the button's own `:loading` is the only feedback needed while it does. */
async function handleExportPdf(): Promise<void> {
  if (exportingPdf.value) {
    return
  }

  exportingPdf.value = true
  exportError.value = null

  try {
    const blob = await adminOrdersApi.exportPdf(orderId.value)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `order-${shortId.value}.pdf`
    link.click()
    URL.revokeObjectURL(url)
  } catch {
    exportError.value = 'Не удалось сформировать PDF.'
  } finally {
    exportingPdf.value = false
  }
}

/** Bakes saved placeholder-value diffs into the page's own document — same materialization the
 * advanced editor uses — so the thumbnail reflects what the customer actually placed, not just
 * the bare template. */
function materializedCanvas(page: AdminOrderJournalPage): CanvasData {
  const pages = order.value?.journalPages ?? [page]
  const canvas = materializeCanvasData(
    normalizeCanvasData(page.pageSnapshot),
    page.placeholderValues,
    undefined,
    tocEntriesForPage(pages, page.id),
  )
  return page.slotType === 'COVER' ? coverRender(canvas, page.placeholderValues).render() : canvas
}

function onStatusSelected(next: OrderStatus | null): void {
  if (!next || !order.value || next === order.value.status) {
    return
  }
  if (next === 'CANCELLED') {
    cancelDialog.value = true
    return
  }
  void saveStatus(next)
}

function dismissCancel(): void {
  cancelDialog.value = false
}

function confirmCancel(): void {
  void saveStatus('CANCELLED')
}

async function saveStatus(next: OrderStatus): Promise<void> {
  if (savingStatus.value || !order.value) return
  const id = order.value.id
  savingStatus.value = true
  statusError.value = null
  try {
    await store.updateStatus(id, next)
  } catch (err: unknown) {
    if (id === orderId.value) statusError.value = extractStatusError(err)
  } finally {
    cancelDialog.value = false
    savingStatus.value = false
  }
}

const savingIssue = ref(false)
async function changeIssueStatus() {
  const current = order.value
  if (!current || savingIssue.value) return
  savingIssue.value = true
  try {
    const updated = await adminOrdersApi.setLayoutIssueStatus(current.id, !current.layoutIssueResolved)
    if (orderId.value === current.id) store.current = updated
  } catch (err) {
    statusError.value = extractStatusError(err)
  } finally {
    savingIssue.value = false
  }
}

function extractStatusError(err: unknown): string {
  if (err && typeof err === 'object') {
    const message = (err as { response?: { data?: { message?: string | string[] } } }).response?.data
      ?.message
    if (Array.isArray(message)) return message.join(' ')
    if (typeof message === 'string' && message) return message
  }
  return 'Не удалось сменить статус.'
}

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const priceFormatter = new Intl.NumberFormat('ru-RU', {
  style: 'decimal',
  maximumFractionDigits: 0,
})

function formatPrice(value: string | null): string {
  if (value == null || value === '') return '—'
  const num = parseFloat(value)
  if (isNaN(num)) return '—'
  return `${priceFormatter.format(num)} ₽`
}
</script>

<style scoped lang="scss">
.od-page {
  min-height: 100%;
}

.od-page__inner {
  @include page-container;
  max-width: 1100px;
  margin-inline: auto;
  padding-block: $spacing-8 $spacing-16;
  display: flex;
  flex-direction: column;
  gap: $spacing-6;
}

.od-page__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: $spacing-4;
}

.od-page__header-actions {
  display: flex;
  align-items: center;
  gap: $spacing-3;
}

.od-page__status-select {
  width: 220px;
  flex: 0 0 220px;
}

.od-page__back {
  display: inline-flex;
  align-items: center;
  gap: $spacing-1;
  font-size: $font-size-body-sm;
  color: $text-muted;
  text-decoration: none;
  margin-bottom: $spacing-2;

  &:hover {
    color: $text-primary;
  }
}

.od-page__title {
  font-family: $font-family-display;
  font-size: $font-size-h3;
  font-weight: $font-weight-regular;
  letter-spacing: $letter-spacing-heading;
  color: $text-primary;
  margin: 0;
}

.od-page__archived {
  margin: 0;
  max-width: 640px;
  font-size: $font-size-body-sm;
  line-height: 1.45;
  color: $text-secondary;
}

.od-page__until {
  margin: 0;
  font-size: $font-size-caption;
  color: $text-muted;
}

.od-page-item--locked {
  cursor: default;
  pointer-events: none;
}

.od-page__loading,
.od-page__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $spacing-2;
  padding: $spacing-16 0;
  color: $text-muted;
}

.od-page__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: $spacing-4;
}

.od-card {
  border-color: $border-light !important;
}

.od-card__body {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
}

.od-card__title {
  font-family: $font-family-body;
  font-size: $font-size-body;
  font-weight: $font-weight-medium;
  color: $text-primary;
  margin: 0;
}

.od-card__notes {
  font-size: $font-size-body-sm;
  color: $text-secondary;
  white-space: pre-wrap;
  margin: 0;
}

.od-info-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
  margin: 0;
}

.od-info-list__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: $spacing-3;

  dt {
    font-size: $font-size-body-sm;
    color: $text-muted;
  }

  dd {
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: $font-size-body-sm;
    color: $text-primary;
    margin: 0;
    text-align: right;
  }
}

.od-info-list__price {
  font-weight: $font-weight-medium;
  font-variant-numeric: tabular-nums;
}

.od-pages {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: $spacing-3;
}

.od-page-item {
  display: flex;
  flex-direction: column;
  gap: $spacing-1;
  text-decoration: none;
  color: inherit;
}

.od-page-item__thumbs {
  position: relative;
  aspect-ratio: 1.4;
  border-radius: $radius-xs;
  overflow: hidden;
  background: $bg-tertiary;
}

.od-page-item__edit-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.35);
  opacity: 0;
  transition: opacity 0.15s ease;
}

.od-page-item:hover .od-page-item__edit-overlay {
  opacity: 1;
}

.od-page-item__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-1;
  font-size: $font-size-caption;
  color: $text-muted;
}

.od-page-item__order {
  font-weight: $font-weight-medium;
  color: $text-primary;
}

.od-page-item__type {
  text-transform: lowercase;
}
</style>
