<template>
  <div v-if="isLoading" class="questionnaire-page__loading">
    <v-progress-circular indeterminate color="primary" />
    <p>Загрузка анкеты…</p>
  </div>

  <div v-else-if="loadErrorMessage" class="questionnaire-page__loading">
    <v-icon size="40" color="error">mdi-alert-circle-outline</v-icon>
    <p>{{ loadErrorMessage }}</p>
    <v-btn variant="outlined" :to="{ name: 'create-order' }">Начать заново</v-btn>
  </div>

  <div v-else class="questionnaire-page">

    <!-- ── Top navigation bar — same chrome as Шаг 1 (CreateOrderPage.vue) ──────────────── -->
    <header class="questionnaire-page__topbar">
      <div class="questionnaire-page__topbar-inner">
        <router-link to="/" class="questionnaire-page__brand">Вау, ми!</router-link>

        <ConstructorTopMeta />
      </div>
    </header>

    <div class="questionnaire-page__step-progress">
      <v-progress-linear :model-value="ORDER_STEP_PROGRESS" color="primary" bg-opacity="0.15" height="3" />
    </div>

    <!-- Mobile-only stepper — same 5 steps as .questionnaire-page__steps-label above, just a fuller
         visual (desktop keeps the thin progress bar instead). This page is always step 3. Step 2
         is clickable; step 1 (journal type) stays locked because the draft already exists and the
         type is the journal's foundation. Steps ahead are clickable only once `isStepReachable`
         confirms their own prerequisite content actually exists — so jumping ahead can never land
         on a broken/empty page. -->
    <ol class="questionnaire-page__stepper" aria-label="Шаг 3 из 5: Анкета">
      <li
        v-for="step in ORDER_STEPS"
        :key="step.step"
        class="questionnaire-page__stepper-item"
        :class="{
          'questionnaire-page__stepper-item--done': step.step < 3,
          'questionnaire-page__stepper-item--active': step.step === 3,
          'questionnaire-page__stepper-item--reachable': step.step > 3 && isStepReachable(step.step),
        }"
      >
        <button
          v-if="isStepperStepClickable(step.step)"
          type="button"
          class="questionnaire-page__stepper-btn"
          :aria-label="`Перейти к шагу «${step.label}»`"
          @click="goToStep(step.step)"
        >
          <span class="questionnaire-page__stepper-node">
            <v-icon v-if="step.step < 3" size="10">mdi-check</v-icon>
            <template v-else>{{ step.step }}</template>
          </span>
          <span class="questionnaire-page__stepper-label">{{ step.label }}</span>
        </button>
        <template v-else>
          <span class="questionnaire-page__stepper-node">
            <v-icon v-if="step.step < 3" size="10">mdi-check</v-icon>
            <template v-else>{{ step.step }}</template>
          </span>
          <span class="questionnaire-page__stepper-label">{{ step.label }}</span>
        </template>
      </li>
    </ol>

    <!-- ── Body: 3D spread book (left) + question (right) ──────────────────────────────────── -->
    <div class="questionnaire-page__body">
      <div class="questionnaire-page__body-inner">
        <!-- Desktop-only — the live book preview isn't shown on mobile any more (removed on
             request, along with its hint banner): with no book alongside it there, the mobile
             column stack shows .questionnaire-page__intro-mobile below instead (title/description/
             progress, same pattern as PhotoUploadPage.vue's own intro-mobile). -->
        <div class="questionnaire-page__book-column" aria-label="Развороты журнала">
          <QuestionnaireBook
            ref="bookRef"
            :fit-height="isTablet"
            :hide-nav="isTablet"
            :pages="store.order?.journalPages ?? []"
            :canvas-data-by-page-id="canvasDataByPageId"
            :focus-page-id="focusPageId"
            :pulsing-page-ids="pulsingPageIds"
            :fill-by-page-id="fillByPageId"
            :pending-element-ids="generatingAiElementIds"
            :awaiting-element-ids-by-page-id="aiMarkers.awaitingByPageId"
            :drop-enabled="false"
            ai-text-edit-enabled
            :text-issue-messages-by-page-id="aiMarkers.messagesByPageId"
            :ai-usage="store.aiUsage"
            @edit-ai-text="openAiTextEditor"
            @regenerate-ai-text="handleRegenerateAiText"
            @update:viewing="bookViewing = $event"
          >
            <template #nav-overlay>
              <button
                v-if="isTablet"
                type="button"
                class="questionnaire-page__book-arrow questionnaire-page__book-arrow--prev"
                aria-label="Предыдущая страница"
                :disabled="!bookViewing || bookViewing.index <= 0"
                @click="bookRef?.flip('prev')"
              >
                <v-icon size="18">mdi-chevron-left</v-icon>
              </button>
              <button
                v-if="isTablet"
                type="button"
                class="questionnaire-page__book-arrow questionnaire-page__book-arrow--next"
                aria-label="Следующая страница"
                :disabled="!bookViewing || bookViewing.index >= bookViewing.total - 1"
                @click="bookRef?.flip('next')"
              >
                <v-icon size="18">mdi-chevron-right</v-icon>
              </button>
            </template>
          </QuestionnaireBook>
        </div>

        <!-- Mobile-only — static title/description (not the per-question one below, which stays
             desktop-only) plus a "Ваши вопросы" fill progress, same pattern as PhotoUploadPage.vue's
             own .photo-upload-page__intro-mobile/.photo-upload-page__mobile-stats. -->
        <header class="questionnaire-page__intro-mobile">
          <p class="questionnaire-page__eyebrow text-caption text-secondary">Шаг 3 из 5 — Анкета</p>
          <h1 class="questionnaire-page__title text-h3">Заполните анкету журнала</h1>
          <p class="questionnaire-page__subtitle text-body text-secondary">
            Ответьте на несколько вопросов — мы используем ваши ответы, чтобы подготовить тексты и
            подписи для страниц журнала.
          </p>

          <div class="questionnaire-page__mobile-stats">
            <div class="questionnaire-page__mobile-stats-row">
              <span class="questionnaire-page__mobile-stats-title">Ваши вопросы</span>
              <span class="questionnaire-page__mobile-stats-count">
                {{ answeredQuestionsCount }} из {{ totalQuestions }} отвечено
              </span>
            </div>
            <v-progress-linear
              :model-value="totalQuestions > 0 ? (answeredQuestionsCount / totalQuestions) * 100 : 0"
              color="primary"
              bg-color="#f1d6de"
              height="6"
              rounded
            />
          </div>
        </header>

        <main class="questionnaire-page__main">
          <div class="questionnaire-page__main-scroll">
          <div class="questionnaire-page__container">
            <AiLimitNotice
              v-if="store.isAiFillCapReached"
              :is-guest="isGuest"
              class="questionnaire-page__ai-limit"
              @login="loginForMoreAi"
            />

            <div v-if="currentStep" :key="currentStep.journalPageId" class="questionnaire-page__question">
              <header class="questionnaire-page__intro">
                <p class="questionnaire-page__eyebrow text-caption text-secondary">Шаг 3 из 5 — Анкета</p>
                <h1 class="questionnaire-page__title text-h3">{{ currentStepLabel }}</h1>
              </header>

              <!-- Every question homed on this journal page, answered together on one screen —
                   see QuestionnaireStep in questionnaire.util.ts. -->
              <div
                v-for="(question, index) in currentStep.questions"
                :key="question.key"
                class="questionnaire-page__field-group"
              >
                <label class="questionnaire-page__field-label text-body">
                  {{ question.label }}
                  <span v-if="isRequiredQuestion(question)" class="questionnaire-page__required">*</span>
                </label>
                <p v-if="question.helpText" class="questionnaire-page__field-help text-body-sm text-secondary">
                  {{ question.helpText }}
                </p>

                <div class="questionnaire-page__field">
                  <v-text-field
                    v-if="question.type === 'TEXT'"
                    :model-value="getTextValue(question.key)"
                    :placeholder="question.placeholder ?? undefined"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    :autofocus="index === 0"
                    @update:model-value="setTextValue(question.key, $event)"
                  />

                  <v-textarea
                    v-else-if="question.type === 'TEXTAREA'"
                    :model-value="getTextValue(question.key)"
                    :placeholder="question.placeholder ?? undefined"
                    variant="outlined"
                    density="comfortable"
                    rows="4"
                    hide-details="auto"
                    :autofocus="index === 0"
                    @update:model-value="setTextValue(question.key, $event)"
                  />

                  <v-text-field
                    v-else-if="question.type === 'DATE'"
                    type="date"
                    :model-value="getTextValue(question.key)"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    @update:model-value="setTextValue(question.key, $event)"
                  />

                  <v-select
                    v-else-if="question.type === 'SELECT'"
                    :model-value="getTextValue(question.key) || null"
                    :items="question.options"
                    item-title="label"
                    item-value="value"
                    :placeholder="question.placeholder ?? undefined"
                    variant="outlined"
                    density="comfortable"
                    clearable
                    hide-details="auto"
                    @update:model-value="setTextValue(question.key, $event ?? '')"
                  />

                  <QuestionImageField
                    v-else-if="question.type === 'IMAGE'"
                    :model-value="getImageUrl(question.key)"
                    :scope="galleryScope"
                    @update:model-value="setImageUrl(question.key, $event)"
                  />

                  <QuestionGalleryField
                    v-else-if="question.type === 'GALLERY'"
                    :model-value="getGalleryUrls(question.key)"
                    :scope="galleryScope"
                    @update:model-value="setGalleryUrls(question.key, $event)"
                  />

                  <QuestionListField
                    v-else-if="question.type === 'LIST'"
                    :model-value="getListItems(question.key)"
                    :max="listShapeByKey.get(question.key)?.capacity ?? null"
                    :min="listMinByKey.get(question.key) ?? 0"
                    :with-details="listShapeByKey.get(question.key)?.hasDetails ?? false"
                    :title-limit="listShapeByKey.get(question.key)?.titleLimit ?? null"
                    :detail-limit="listShapeByKey.get(question.key)?.detailLimit ?? null"
                    :can-suggest="!listSuggestDisabledKeys.has(question.key)"
                    :suggesting="suggestingListKey === question.key"
                    :placeholder="question.placeholder"
                    :autofocus="index === 0"
                    @suggest="handleSuggestListItems(question.key)"
                    @update:model-value="setListItems(question.key, $event)"
                  />
                </div>
              </div>

              <!-- An answer on this step changed, but a text it feeds has no automatic updates left
                   — said here, next to the answer, since on mobile there's no book to flag it in. -->
              <p v-if="currentStepFeedsOutdatedText" class="questionnaire-page__ai-outdated text-body-sm">
                <v-icon size="16">mdi-information-outline</v-icon>
                <span v-if="isGuest">
                  Текст по этим ответам уже обновлялся и больше не обновится сам.
                  <button type="button" class="questionnaire-page__inline-link" @click="openAuthModal(AUTH_MESSAGE_MORE_AI)">
                    Войдите</button>, чтобы обновить его, или поправьте текст на шаге «Проверка».
                </span>
                <span v-else>
                  Лимит перегенераций на сегодня исчерпан — текст по этим ответам останется прежним.
                  Его можно поправить вручную на шаге «Проверка».
                </span>
              </p>

              <!-- Own controls for stepping between pages of the questionnaire — separate from the
                   bottom bar's Назад/Продолжить, which move between the order-creation steps. Round
                   arrow buttons (not the bottom bar's own pill shape) — a deliberately different,
                   own identity so the two navigation rows read as distinct actions rather than
                   duplicates of each other. -->
              <div class="questionnaire-page__step-actions">
                <button
                  v-if="currentIndex > 0"
                  type="button"
                  class="questionnaire-page__step-arrow questionnaire-page__step-arrow--back"
                  aria-label="Назад"
                  @click="goBack"
                >
                  <v-icon size="18">mdi-chevron-left</v-icon>
                </button>
                <v-spacer />
                <template v-if="!isLastStep">
                  <button
                    v-if="!currentStepHasRequired"
                    type="button"
                    class="questionnaire-page__step-skip"
                    @click="goSkip"
                  >
                    Пропустить
                  </button>
                  <button
                    type="button"
                    class="questionnaire-page__step-arrow questionnaire-page__step-arrow--next"
                    aria-label="Далее"
                    @click="goNext"
                  >
                    <v-icon size="20">mdi-chevron-right</v-icon>
                  </button>
                </template>
              </div>
            </div>

            <div v-else class="questionnaire-page__empty">
              <p>Для выбранных страниц журнала пока нет вопросов анкеты.</p>
            </div>
          </div>
          </div>
        </main>
      </div>
    </div>

    <!-- ── Bottom action bar — same chrome as Шаг 1: moves between order-creation steps ─────── -->
    <footer class="questionnaire-page__actions">
      <div class="questionnaire-page__footer-float">
        <button
          v-if="missingPhotoCount > 0"
          type="button"
          class="questionnaire-page__missing-photos-pill"
          @click="openMissingPhotosFromBadge"
        >
          <v-icon size="16">mdi-alert-outline</v-icon>
          {{ missingPhotoCount }} фото не на месте
        </button>
      </div>

      <div class="questionnaire-page__actions-inner">
        <v-btn
          variant="outlined"
          :size="isMobileViewport ? 'default' : 'large'"
          color="primary"
          class="questionnaire-page__btn-back"
          @click="goToPreviousStep"
        >
          Назад
        </v-btn>

        <v-btn
          color="primary"
          :size="isMobileViewport ? 'default' : 'large'"
          class="questionnaire-page__btn-next"
          :disabled="!allRequiredAnswered"
          :loading="isFinishing"
          @click="finish"
        >
          Продолжить
          <v-icon end>mdi-arrow-right</v-icon>
        </v-btn>
      </div>
    </footer>

    <v-snackbar :model-value="submitErrorMessage !== null" color="error" @update:model-value="submitErrorMessage = null">
      {{ submitErrorMessage }}
    </v-snackbar>

    <v-snackbar :model-value="finishingMessage !== null" :timeout="-1" location="bottom">
      <div class="d-flex align-center ga-3">
        <v-progress-circular indeterminate size="18" width="2" />
        {{ finishingMessage }}
      </div>
    </v-snackbar>

    <AiTextEditModal
      :open="aiTextEditModal.open"
      :initial-text="aiTextEditModal.initialText"
      :length-constraint="aiTextEditModal.lengthConstraint"
      :element="aiTextEditModal.element"
      :fit-context="aiTextEditModal.fitContext"
      :loading="aiTextEditModal.saving"
      @close="closeAiTextEditor"
      @save="saveAiTextEdit"
    />

    <MissingPhotosModal
      :open="missingPhotosModalOpen"
      @close="missingPhotosModalOpen = false"
      @continue="continueAfterPhotosFilled"
    />

    <IncompletePhotosModal
      :open="emptySlotsModalOpen"
      :pages="missingPhotoPages"
      variant="upload"
      @close="emptySlotsModalOpen = false"
      @select="goToPhotoUpload"
      @upload="goToPhotoUpload()"
    />

    <AuthPromptModal
      :open="authModal.prompt"
      :message="authModal.message"
      @login="showAuthForm"
      @close="closeAuthModal"
    />

    <AuthModal :open="authModal.form" @success="handleAuthSuccess" @close="closeAuthModal" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useViewport } from '@/composables/useViewport'
import { useRoute, useRouter } from 'vue-router'

import { normalizeCanvasData } from '@/modules/editor/models/canvas-data.model'
import { isAiTextElement, isTextElement, type ListTextLimit } from '@/modules/editor/models'
import { collectLists, listAnswerSlots } from '@/modules/editor/utils/list-distribution.util'
import {
  fromListEntries,
  isListEntryFilled,
  listEntriesText,
  toListEntries,
  type ListAnswerEntry,
} from '../utils/list-answer.util'
import { listAnswerRowCount } from '../utils/sync-answers-to-placeholders.util'
import type { AiTextPlaceholder, LengthConstraint } from '@/modules/editor/models'
import { flattenTree } from '@/modules/editor/utils/element-tree.util'
import { catalogApi } from '../api/catalog.api'
import ConstructorTopMeta from '../components/ConstructorTopMeta.vue'
import { useOrderBuilderStore } from '../stores/order-builder.store'
import { ensureOrderForRoute } from '../utils/ensure-order-for-route.util'
import { getGalleryScope } from '../utils/photo-gallery-scope.util'
import { getJournalPageDisplayName, tocEntriesForPage } from '../utils/journal-structure.util'
import {
  buildQuestionnaireFlow,
  isQuestionAnswered,
  type QuestionnaireFlow,
  type QuestionnaireStep,
} from '../utils/questionnaire.util'
import { type LocalPlaceholderDraft } from '../utils/merge-placeholder-element.util'
import type { Question } from '../types/question.types'
import type { QuestionAnswer, QuestionAnswerJsonValue } from '../types/order.types'
import QuestionImageField from '../components/questionnaire/QuestionImageField.vue'
import QuestionGalleryField from '../components/questionnaire/QuestionGalleryField.vue'
import QuestionListField from '../components/questionnaire/QuestionListField.vue'
import QuestionnaireBook from '../components/questionnaire/QuestionnaireBook.vue'
import AiTextEditModal from '../components/AiTextEditModal.vue'
import { buildAiTextFitContext } from '../utils/ai-text-overflow.util'
import type { AiTextFitContext } from '@/modules/editor/utils/ai-text-capacity.util'
import IncompletePhotosModal from '../components/IncompletePhotosModal.vue'
import MissingPhotosModal from '../components/MissingPhotosModal.vue'
import {
  collectPhotoSlotPreview,
  countEmptyPhotoSlots,
  hasMissingCustomerPhotos,
  presentCustomerPageCanvas,
  presentCustomerPages,
} from '../utils/missing-photos.util'
import AiLimitNotice from '../components/AiLimitNotice.vue'
import AuthModal from '@/components/auth/AuthModal.vue'
import AuthPromptModal from '@/components/auth/AuthPromptModal.vue'
import { answerMapOf, buildAiTextMarkers } from '../utils/draft-ai-texts.util'
import { useAuthStore } from '@/stores/auth.store'
import { extractApiErrorMessage } from '@/shared/utils/api-error.util'
import { ordersApi } from '../api/orders.api'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const store = useOrderBuilderStore()

const orderId = computed(() => route.params.orderId as string)
const galleryScope = computed(() => getGalleryScope(store))

// This is Шаг 3 of 5 — same hardcoded step number as .questionnaire-page__steps-label below.
const ORDER_STEP_PROGRESS = (3 / 5) * 100

// Mobile stepper labels — same list/pattern as PhotoUploadPage.vue's own ORDER_STEPS (see its doc
// comment); duplicated per page rather than shared since each page is always exactly one fixed step.
const ORDER_STEPS = [
  { step: 1, label: 'Журнал' },
  { step: 2, label: 'Фото' },
  { step: 3, label: 'Анкета' },
  { step: 4, label: 'Проверка' },
  { step: 5, label: 'Оплата' },
]

// Same threshold as the `mobile-only` SCSS mixin (`$breakpoint-mobile-max: 767px`).
const { isMobile: isMobileViewport, isTablet } = useViewport()
const bookRef = ref<InstanceType<typeof QuestionnaireBook> | null>(null)
const bookViewing = ref<{ index: number; total: number; label: string } | null>(null)

const isLoading = ref(true)
const loadErrorMessage = ref<string | null>(null)
const flow = ref<QuestionnaireFlow>({
  steps: [],
  pageQuestionKeys: new Map(),
  affectedPageIds: new Map(),
  aiTextElementsByQuestionKey: new Map(),
})
const currentIndex = ref(0)

interface LocalAnswer {
  textValue: string | null
  jsonValue: QuestionAnswerJsonValue | null
}

const answers = reactive<Record<string, LocalAnswer>>({})

/** A guest `local-*` URL is restored from localStorage after a reload. A real order is fetched
 * from the server. */
async function ensureOrderLoaded(): Promise<void> {
  await ensureOrderForRoute(orderId.value, store)
}

function seedAnswersFromOrder(): void {
  for (const key of Object.keys(answers)) {
    delete answers[key]
  }
  for (const answer of store.order?.questionAnswers ?? []) {
    answers[answer.questionKey] = { textValue: answer.textValue, jsonValue: answer.jsonValue }
  }
}

async function load(): Promise<void> {
  isLoading.value = true
  loadErrorMessage.value = null

  try {
    await ensureOrderLoaded()
    const order = store.order
    if (!order) {
      throw new Error('Заказ не найден.')
    }

    if (order.layoutExports) {
      await router.replace({ name: 'order-review', params: { orderId: order.id } })
      return
    }
    seedAnswersFromOrder()

    const questions: Question[] = await catalogApi.getQuestions(order.magazineTypeId)
    flow.value = buildQuestionnaireFlow(order.journalPages, questions)
    currentIndex.value = 0
  } catch (err: unknown) {
    loadErrorMessage.value = err instanceof Error ? err.message : 'Не удалось загрузить анкету.'
  } finally {
    isLoading.value = false
  }
}

// ---------------------------------------------------------------------------
// Field getters/setters — optimistic local state, debounce-flushed to the store.
// ---------------------------------------------------------------------------

function getTextValue(key: string): string {
  return answers[key]?.textValue ?? ''
}

function getImageUrl(key: string): string | null {
  return answers[key]?.jsonValue?.url ?? null
}

function getGalleryUrls(key: string): string[] {
  return answers[key]?.jsonValue?.urls ?? []
}

function getListItems(key: string): ListAnswerEntry[] {
  return toListEntries(answers[key]?.jsonValue?.items)
}

interface ListQuestionShape {
  /** How many list rows the journal has for the question — the most items its answer can hold. */
  capacity: number
  /** The rows have description ('detail') texts — each item then gets a description input. */
  hasDetails: boolean
  /** Length limits of a title / description: the list's own (`titleLimit`/`detailLimit`, characters
   * or words) when the admin set them, otherwise the strictest `maxLength` of those texts. */
  titleLimit: ListTextLimit | null
  detailLimit: ListTextLimit | null
}

/** questionKey → what the journal's list(s) for that LIST question look like. */
const listShapeByKey = computed(() => {
  const shapes = new Map<string, ListQuestionShape>()
  const ownLimits = new Map<string, { title: ListTextLimit | null; detail: ListTextLimit | null }>()
  // The texts' own maxLength — the fallback when the list sets no limit of its own.
  const tighter = (current: ListTextLimit | null, maxLength: number): ListTextLimit | null =>
    maxLength > 0 ? { unit: 'characters', max: Math.min(current?.max ?? Infinity, maxLength) } : current
  for (const page of store.order?.journalPages ?? []) {
    const elements = normalizeCanvasData(page.pageSnapshot).elements
    for (const { settings } of collectLists(elements)) {
      if (settings.questionKey && !ownLimits.has(settings.questionKey)) {
        ownLimits.set(settings.questionKey, { title: settings.titleLimit ?? null, detail: settings.detailLimit ?? null })
      }
    }
    const keys = new Set<string>()
    for (const leaf of flattenTree(elements)) {
      if (!isTextElement(leaf) || !leaf.questionKey || (leaf.listRole !== 'item' && leaf.listRole !== 'detail')) {
        continue
      }
      keys.add(leaf.questionKey)
      const shape = shapes.get(leaf.questionKey) ?? { capacity: 0, hasDetails: false, titleLimit: null, detailLimit: null }
      if (leaf.listRole === 'detail') {
        shape.hasDetails = true
        shape.detailLimit = tighter(shape.detailLimit, leaf.maxLength)
      } else {
        shape.titleLimit = tighter(shape.titleLimit, leaf.maxLength)
      }
      shapes.set(leaf.questionKey, shape)
    }
    for (const key of keys) {
      shapes.get(key)!.capacity += new Set([...listAnswerSlots(elements, key).values()].map((slot) => slot.entry)).size
    }
  }
  for (const [key, shape] of shapes) {
    const own = ownLimits.get(key)
    shape.titleLimit = own?.title ?? shape.titleLimit
    shape.detailLimit = own?.detail ?? shape.detailLimit
  }
  return shapes
})

/** questionKeys whose list the admin turned "Предложить пункты" off for. */
const listSuggestDisabledKeys = computed(() => {
  const keys = new Set<string>()
  for (const page of store.order?.journalPages ?? []) {
    for (const { settings } of collectLists(normalizeCanvasData(page.pageSnapshot).elements)) {
      if (settings.questionKey && settings.suggestEnabled === false) {
        keys.add(settings.questionKey)
      }
    }
  }
  return keys
})

/** questionKey → the fewest items its list(s) ask for (the admin's `list.minItems`; the largest,
 * if several lists share the question). */
const listMinByKey = computed(() => {
  const minimum = new Map<string, number>()
  for (const page of store.order?.journalPages ?? []) {
    for (const { settings } of collectLists(normalizeCanvasData(page.pageSnapshot).elements)) {
      const { questionKey, minItems } = settings
      if (questionKey && minItems) {
        minimum.set(questionKey, Math.max(minimum.get(questionKey) ?? 0, minItems))
      }
    }
  }
  return minimum
})

/** A list with a minimum is required, and only answered once it holds that many items. */
function isRequiredQuestion(question: Question): boolean {
  return question.isRequired || (question.type === 'LIST' && (listMinByKey.value.get(question.key) ?? 0) > 0)
}

function isAnswered(question: Question): boolean {
  if (question.type !== 'LIST') {
    return isQuestionAnswered(question, answersAsMap.value)
  }
  const filled = getListItems(question.key).filter(isListEntryFilled).length
  return filled >= Math.max(1, listMinByKey.value.get(question.key) ?? 0)
}

const AUTOSAVE_DEBOUNCE_MS = 2500
const dirtyKeys = new Set<string>()
let autosaveTimer: ReturnType<typeof setTimeout> | null = null

function scheduleFlush(): void {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer)
  }
  autosaveTimer = setTimeout(() => {
    autosaveTimer = null
    void flushAnswers()
  }, AUTOSAVE_DEBOUNCE_MS)
}

// Question keys edited since the last AI generation run — handed to it as "changed" (only matters
// for texts written before answers were fingerprinted; see questionAiTextStatuses).
const changedSinceGeneration = new Set<string>()

function markDirty(key: string): void {
  dirtyKeys.add(key)
  changedSinceGeneration.add(key)
  scheduleFlush()
}

// Mirrors `answers`, but only for keys not yet confirmed by a completed save — the live-preview
// overlay (see `canvasDataByPageId` below) reads this instead of `answers` directly so a card's
// preview never regresses to stale template content between "the user moved off this question"
// and "the debounced/forced save for it actually resolved" (the base layer, sourced from
// `store.order`, only catches up once that save lands).
const pendingOverlayByKey = reactive<Record<string, LocalAnswer>>({})

// ---------------------------------------------------------------------------
// AI text generation — runs when a step is LEFT (Далее/Пропустить/Назад/finish), never while
// typing: while on a step the customer can rework an answer for free, and the book marks the texts
// it'll write ("напишем после «Далее»"). See `requestAiGeneration`.
// ---------------------------------------------------------------------------

const isGuest = computed(() => store.aiUsage?.isGuest ?? !authStore.isAuthenticated)

/** ai-text ids mid-generation — the book's shimmer. */
const generatingAiElementIds = ref<Set<string>>(new Set())

// The answers as typed (not only as saved), so a text's "awaiting" badge appears the moment its
// last question gets an answer.
const liveAnswerMap = computed(
  () => new Map(Object.entries(answers).map(([key, value]) => [key, value.textValue] as const)),
)

const aiMarkers = computed(() =>
  buildAiTextMarkers(store.order?.journalPages ?? [], liveAnswerMap.value, store.aiUsage, isGuest.value, {
    includeJournal: false,
    excludeIds: generatingAiElementIds.value,
  }),
)

const currentStepFeedsOutdatedText = computed(() =>
  Boolean(currentStep.value?.questions.some((question) => aiMarkers.value.outdatedQuestionKeys.has(question.key))),
)

// One run at a time, in order — a run started while another is in flight waits for it, so two
// runs never write the same text at once.
let generationQueue: Promise<void> = Promise.resolve()

/** Saves pending answers, then writes every AI text that's due — the ones `aiMarkers` shows as
 * awaiting. Resolves once that run is done (never rejects). */
function requestAiGeneration(): Promise<void> {
  const run = async (): Promise<void> => {
    await flushAnswers().catch(() => undefined)
    const order = store.order
    if (!order) {
      return
    }
    const due = buildAiTextMarkers(order.journalPages, answerMapOf(order.questionAnswers), store.aiUsage, isGuest.value, {
      includeJournal: false,
    }).awaitingByPageId
    const changedKeys = [...changedSinceGeneration]
    changedSinceGeneration.clear()
    if (due.size === 0 && changedKeys.length === 0) {
      return
    }

    const ids = [...due.values()].flatMap((set) => [...set])
    generatingAiElementIds.value = new Set([...generatingAiElementIds.value, ...ids])
    try {
      await store.generateAiTextsForAnswers(changedKeys)
    } finally {
      const rest = new Set(generatingAiElementIds.value)
      ids.forEach((id) => rest.delete(id))
      generatingAiElementIds.value = rest
    }
  }
  generationQueue = generationQueue.then(run, run)
  return generationQueue
}

// Sign-in prompt — a guest's 🔄 (regeneration needs an account), or more generations at the cap.
// Draft generation is counted per account as soon as the request carries a token, so after
// signing in a fresh count is all it takes; a 🔄 that asked for it then just goes ahead.
const AUTH_MESSAGE_REGENERATE = 'Чтобы сгенерировать другой вариант текста, войдите в аккаунт'
const AUTH_MESSAGE_MORE_AI = 'Войдите, чтобы получить больше ИИ-генераций'

// First a short notice with the reason and "Войти" (`prompt`), then the regular sign-in form (`form`).
const authModal = reactive<{
  prompt: boolean
  form: boolean
  message: string
  regenerate: { journalPageId: string; elementId: string } | null
}>({ prompt: false, form: false, message: AUTH_MESSAGE_MORE_AI, regenerate: null })

function openAuthModal(message: string, regenerate: { journalPageId: string; elementId: string } | null = null): void {
  authModal.message = message
  authModal.regenerate = regenerate
  authModal.prompt = true
}

function showAuthForm(): void {
  authModal.prompt = false
  authModal.form = true
}

function closeAuthModal(): void {
  authModal.prompt = false
  authModal.form = false
  authModal.regenerate = null
}

function loginForMoreAi(): void {
  openAuthModal(AUTH_MESSAGE_MORE_AI)
}

async function handleAuthSuccess(): Promise<void> {
  const regenerate = authModal.regenerate
  closeAuthModal()
  await store.refreshAiUsage()
  if (regenerate) {
    await handleRegenerateAiText(regenerate.journalPageId, regenerate.elementId)
  }
}

function setTextValue(key: string, value: string): void {
  answers[key] = { textValue: value, jsonValue: answers[key]?.jsonValue ?? null }
  pendingOverlayByKey[key] = answers[key]
  markDirty(key)
}

function setImageUrl(key: string, url: string | null): void {
  answers[key] = { textValue: null, jsonValue: url ? { url } : null }
  pendingOverlayByKey[key] = answers[key]
  markDirty(key)
}

function setGalleryUrls(key: string, urls: string[]): void {
  answers[key] = { textValue: null, jsonValue: urls.length > 0 ? { urls } : null }
  pendingOverlayByKey[key] = answers[key]
  markDirty(key)
}

/** Blank items stay in `jsonValue.items` while typing (the inputs mustn't vanish); `textValue`
 * mirrors the filled ones, as the backend stores it — see resolveQuestionAnswerInput. */
function setListItems(key: string, entries: ListAnswerEntry[]): void {
  const text = listEntriesText(entries)
  answers[key] = { textValue: text || null, jsonValue: { items: fromListEntries(entries) } }
  pendingOverlayByKey[key] = answers[key]
  markDirty(key)
}

/** Awaited by callers that need the save to be actually finished before acting on the result —
 * e.g. `requestAiGeneration`, which generates from the saved answers. `handleBeforeUnload` is the
 * one caller that can't await (the browser is already closing), so it fires this without
 * awaiting — best-effort there, same as before. */
async function flushAnswers(): Promise<void> {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer)
    autosaveTimer = null
  }
  if (dirtyKeys.size === 0) {
    return
  }

  const flushedKeys = [...dirtyKeys]
  const payload = flushedKeys.map((key) => ({
    questionKey: key,
    textValue: answers[key]?.textValue ?? undefined,
    jsonValue: answers[key]?.jsonValue ?? undefined,
  }))
  dirtyKeys.clear()

  await store.saveQuestionnaireAnswers(payload)

  // The base layer (sourced from the just-refreshed store.order) now reflects these keys, so the
  // overlay is no longer needed for them — UNLESS a fresher edit re-dirtied the same key while
  // this save was in flight, in which case leave it for THAT flush's own completion to clear.
  for (const key of flushedKeys) {
    if (!dirtyKeys.has(key)) {
      delete pendingOverlayByKey[key]
    }
  }
}

function handleBeforeUnload(): void {
  void flushAnswers()
}

// ---------------------------------------------------------------------------
// Wizard state
// ---------------------------------------------------------------------------

// Flat list of every question across every step — what the progress bar/"Продолжить" gate count
// against, kept at question granularity even though navigation itself now moves a whole step
// (journal page) at a time (see QuestionnaireStep in questionnaire.util.ts).
const allQuestions = computed<Question[]>(() => flow.value.steps.flatMap((step) => step.questions))
const totalQuestions = computed(() => allQuestions.value.length)
const totalSteps = computed(() => flow.value.steps.length)
// Fills as questions actually get answered (skipping ahead without answering doesn't move it) —
// not just "how far into the list is the current position", which would fill even on skips and
// jump backwards when the user steps back to an earlier step.
const answeredQuestionsCount = computed(
  () => allQuestions.value.filter((question) => isQuestionAnswered(question, answersAsMap.value)).length,
)
const currentStep = computed<QuestionnaireStep | null>(() => flow.value.steps[currentIndex.value] ?? null)
// >= rather than === so a questionnaire with zero steps trivially has no "next step" either — the
// per-step Далее/Пропустить controls just don't render.
const isLastStep = computed(() => currentIndex.value >= totalSteps.value - 1)
// Hides "Пропустить" — skipping a step with a required question would leave it unanswered with no
// way back to it short of using "Назад" repeatedly, and the bottom bar's "Продолжить" is already
// gated on every required question being filled in, so skipping past one here would just dead-end.
const currentStepHasRequired = computed(() => Boolean(currentStep.value?.questions.some(isRequiredQuestion)))
// The step's own home page, plus every OTHER page any of its questions also happens to affect
// (e.g. a question shared with another page via a duplicated template) — used to pulse every page
// that visibly changed, not just the primary one.
const currentAffectedPageIds = computed<Set<string>>(() => {
  const step = currentStep.value
  if (!step) {
    return new Set()
  }
  const set = new Set<string>([step.journalPageId])
  for (const question of step.questions) {
    for (const pageId of flow.value.affectedPageIds.get(question.key) ?? []) {
      set.add(pageId)
    }
  }
  return set
})

// The step's own home page — the page the 3D book jumps to (no flip animation) whenever the step
// changes. `focusOverridePageId` (see `goNext`) briefly holds this on the page just answered
// instead, when that step feeds an AI-text block — otherwise the book jumps to the NEXT step's
// page in the same instant, and the user never actually sees the pulse/shimmer that confirms their
// answer did something, since AI text has no live-while-typing preview to have already shown them
// that.
const focusOverridePageId = ref<string | null>(null)
const focusPageId = computed<string | null>(() => focusOverridePageId.value ?? currentStep.value?.journalPageId ?? null)

// Same numbering as QuestionnaireBook.vue: only SPREAD slots get
// a running count, COVER/BACK_COVER get their fixed label instead.
const currentStepLabel = computed(() => {
  const step = currentStep.value
  const pages = store.order?.journalPages ?? []
  const page = pages.find((p) => p.id === step?.journalPageId)
  if (!step || !page) {
    return ''
  }
  let spreadIndex = 0
  for (const p of pages) {
    if (p.slotType === 'SPREAD') {
      spreadIndex += 1
    }
    if (p.id === page.id) {
      break
    }
  }
  return getJournalPageDisplayName(page, spreadIndex)
})

const answersAsMap = computed<Map<string, QuestionAnswer>>(() => {
  const map = new Map<string, QuestionAnswer>()
  for (const [key, value] of Object.entries(answers)) {
    map.set(key, { questionKey: key, textValue: value.textValue, jsonValue: value.jsonValue })
  }
  return map
})

const questionByKey = computed(() => new Map(allQuestions.value.map((question) => [question.key, question])))

// Gates the bottom bar's "Продолжить" — vacuously true when there are no required questions (or
// no questions at all), so it's never stuck disabled for a page with nothing to require.
const allRequiredAnswered = computed(() =>
  allQuestions.value.filter(isRequiredQuestion).every(isAnswered),
)

// Bottom-bar pill next to "Продолжить" — a heads-up, not a gate (unlike `allRequiredAnswered`
// above): "Продолжить" still finishes the questionnaire either way, `finish()` itself is what
// opens MissingPhotosModal.vue if this is still non-zero at that point. Reuses the exact same
// check as that gate so the two never disagree about what counts as "missing".
const missingPhotoPages = computed(() => collectPhotoSlotPreview(store.order?.journalPages ?? []))
const missingPhotoCount = computed(() => countEmptyPhotoSlots(missingPhotoPages.value))

const fillByPageId = computed(() => {
  const map = new Map<string, { answered: number; total: number }>()
  for (const [pageId, keys] of flow.value.pageQuestionKeys) {
    const answered = keys.filter((key) => {
      const question = questionByKey.value.get(key)
      return question ? isQuestionAnswered(question, answersAsMap.value) : false
    }).length
    map.set(pageId, { answered, total: keys.length })
  }
  return map
})

// Base layer — only from store.order (confirmed placeholderValues), recomputed whole only when a
// real autosave lands, not on every keystroke.
const baseCanvasByPageId = computed(() => presentCustomerPages(store.order?.journalPages ?? []))

// Pages touched by at least one not-yet-confirmed answer — typically 0-3 even mid-session (the
// pending set only holds answers whose save hasn't resolved yet), never all pages at once.
const overlayAffectedPageIds = computed<Set<string>>(() => {
  const set = new Set<string>()
  for (const key of Object.keys(pendingOverlayByKey)) {
    for (const pageId of flow.value.affectedPageIds.get(key) ?? []) {
      set.add(pageId)
    }
  }
  return set
})

/** Entries already claimed by earlier pages, so a list that continues onto this page doesn't
 * briefly show the first items here and then lose them once the answer is saved. */
function listEntryOffsetBefore(pageId: string, questionKey: string): number {
  let offset = 0
  for (const page of store.order?.journalPages ?? []) {
    if (page.id === pageId) {
      break
    }
    offset += listAnswerRowCount(listAnswerSlots(normalizeCanvasData(page.pageSnapshot).elements, questionKey))
  }
  return offset
}

function pendingOverridesForPage(pageId: string): Map<string, LocalPlaceholderDraft> {
  const overrides = new Map<string, LocalPlaceholderDraft>()
  const page = store.order?.journalPages.find((p) => p.id === pageId)
  if (!page) {
    return overrides
  }

  const elements = normalizeCanvasData(page.pageSnapshot).elements
  // A LIST answer fills its rows one entry each, in the list's reading order — title into the
  // 'item' text, description into the 'detail' text — as the backend sync does.
  const listSlotsByKey = new Map<string, ReturnType<typeof listAnswerSlots>>()
  const listOffsetByKey = new Map<string, number>()
  for (const leaf of flattenTree(elements)) {
    const leafKey = 'questionKey' in leaf ? leaf.questionKey : undefined
    const draft = leafKey ? pendingOverlayByKey[leafKey] : undefined
    if (!draft || !leafKey) {
      continue
    }
    if (draft.jsonValue?.items) {
      if (!listSlotsByKey.has(leafKey)) {
        listSlotsByKey.set(leafKey, listAnswerSlots(elements, leafKey))
      }
      const slot = listSlotsByKey.get(leafKey)!.get(leaf.id)
      if (!listOffsetByKey.has(leafKey)) {
        listOffsetByKey.set(leafKey, listEntryOffsetBefore(pageId, leafKey))
      }
      const entry = slot
        ? toListEntries(draft.jsonValue.items)[listOffsetByKey.get(leafKey)! + slot.entry]
        : undefined
      overrides.set(leaf.id, { textValue: (slot && entry?.[slot.field]?.trim()) || '' })
      continue
    }
    overrides.set(leaf.id, {
      textValue: draft.textValue ?? undefined,
      jsonValue: draft.jsonValue ?? undefined,
    })
  }
  return overrides
}

// Hot layer — only the few cards with an unconfirmed answer get the live draft overlaid on top of
// the base layer; everything else is served straight from the (already-memoized) base map. Stays
// correct across "answer, then immediately move to the next/previous question" because the
// overlay is keyed by answer, not by "which question is currently on screen" (see
// `pendingOverlayByKey`'s doc comment).
const canvasDataByPageId = computed(() => {
  const map = new Map(baseCanvasByPageId.value)

  for (const pageId of overlayAffectedPageIds.value) {
    const page = store.order?.journalPages.find((p) => p.id === pageId)
    const overrides = pendingOverridesForPage(pageId)
    if (!page || overrides.size === 0) {
      continue
    }
    map.set(
      pageId,
      presentCustomerPageCanvas(page, overrides, tocEntriesForPage(store.order?.journalPages ?? [], page.id)),
    )
  }
  return map
})

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

const pulsingPageIds = ref<Set<string>>(new Set())
let pulseTimer: ReturnType<typeof setTimeout> | null = null
let focusOverrideTimer: ReturnType<typeof setTimeout> | null = null
// Each hold gets its own token, so a stale "release" (an earlier hold's generation finishing late)
// can't cut a newer hold short.
let focusHoldToken = 0
// How long the book waits on the page just answered for its text to arrive, at most — past that it
// turns to the next step's page anyway and the text simply appears there later.
const FOCUS_HOLD_MAX_MS = 6000
// How long the freshly written text stays in view before the book turns on.
const TEXT_REVEAL_MS = 900

function pulse(pageIds: Iterable<string>): void {
  if (pulseTimer) {
    clearTimeout(pulseTimer)
  }
  pulsingPageIds.value = new Set(pageIds)
  pulseTimer = setTimeout(() => {
    pulsingPageIds.value = new Set()
  }, 1500)
}

/** Steps within the questionnaire itself (own Далее/Пропустить/Назад row) — distinct from the
 * bottom bar's Назад/Продолжить below, which move between the order-creation steps. */
function advance(): void {
  if (currentIndex.value < totalSteps.value - 1) {
    currentIndex.value += 1
  }
}

/** Leaving a step writes its AI texts. When the step's own pages have texts about to be written,
 * the book stays on the page just answered while they're generated, shows the result for a beat,
 * then turns to the next step's page — so each answer visibly turns into text in the journal. The
 * questionnaire itself moves on immediately; nothing here waits for the generation. */
function leaveStep(): void {
  const step = currentStep.value
  const awaiting = aiMarkers.value.awaitingByPageId
  const holdPageId = step
    ? [step.journalPageId, ...currentAffectedPageIds.value].find((pageId) => awaiting.has(pageId))
    : undefined

  const generation = requestAiGeneration()
  if (holdPageId) {
    holdFocusUntil(holdPageId, generation)
  } else {
    clearFocusOverride()
  }
}

function holdFocusUntil(pageId: string, done: Promise<void>): void {
  clearFocusOverride()
  const token = focusHoldToken
  focusOverridePageId.value = pageId
  const release = () => {
    if (token === focusHoldToken) {
      clearFocusOverride()
    }
  }
  focusOverrideTimer = setTimeout(release, FOCUS_HOLD_MAX_MS)
  void done.then(() => setTimeout(release, TEXT_REVEAL_MS))
}

function goNext(): void {
  const step = currentStep.value
  const wasAnswered = Boolean(
    step && step.questions.some((question) => isQuestionAnswered(question, answersAsMap.value)),
  )
  if (wasAnswered) {
    pulse(currentAffectedPageIds.value)
  }
  leaveStep()
  advance()
}

function clearFocusOverride(): void {
  focusHoldToken += 1
  if (focusOverrideTimer) {
    clearTimeout(focusOverrideTimer)
    focusOverrideTimer = null
  }
  focusOverridePageId.value = null
}

function goSkip(): void {
  leaveStep()
  advance()
}

function goBack(): void {
  // The previous step is where the customer is heading — no point holding the book elsewhere.
  void requestAiGeneration()
  clearFocusOverride()
  if (currentIndex.value > 0) {
    currentIndex.value -= 1
  }
}

/** Bottom bar's "Назад" — always the previous order-creation step (Шаг 2, photo upload),
 * regardless of how far into the questionnaire the user is. */
function goToPreviousStep(): void {
  void router.push({ name: 'order-photo-upload', params: { orderId: orderId.value } })
}

/** The mobile stepper's own click-to-jump (see .questionnaire-page__stepper). Step 1 is never
 * clickable: the draft already exists, and the journal type is that draft's foundation. */
// Whether every required placeholder in the journal (photo AND text/AI-text) is filled — the same
// client-side check `getSubmitValidationError` runs before checkout, reused here to decide whether
// Проверка/Оплата are safe to jump to directly from the mobile stepper.
const contentComplete = computed(() => store.order != null && store.getSubmitValidationError() === null)

/** Gates the mobile stepper's click-to-jump for a step AHEAD of this one — a step only becomes
 * clickable once its own prerequisite content actually exists, so jumping ahead can never land
 * on a broken/empty page. Step 1 is intentionally absent: the journal type can't be revisited. */
const photosComplete = computed(() => {
  const pages = store.order?.journalPages ?? []
  return pages.length > 0 && !hasMissingCustomerPhotos(pages)
})

function isStepReachable(step: number): boolean {
  return (step === 4 || step === 5) && photosComplete.value && contentComplete.value
}

function isStepperStepClickable(step: number): boolean {
  if (step === 1 || step === 3) {
    return false
  }
  return step < 3 || isStepReachable(step)
}

function goToStep(step: number): void {
  if (step === 2) {
    void router.push({ name: 'order-photo-upload', params: { orderId: orderId.value } })
  } else if (step === 4) {
    void router.push({ name: 'order-review', params: { orderId: orderId.value } })
  } else if (step === 5) {
    void router.push({ name: 'order-checkout', params: { orderId: orderId.value } })
  }
}

const isFinishing = ref(false)
// The (several-second) generations at the end of finish() — shown as their own message, since a
// plain spinner on "Продолжить" for that long reads as a hang.
const finishingMessage = ref<string | null>(null)
const submitErrorMessage = ref<string | null>(null)
const missingPhotosModalOpen = ref(false)
const emptySlotsModalOpen = ref(false)

function openMissingPhotosFromBadge(): void {
  if (isMobileViewport.value) {
    emptySlotsModalOpen.value = true
    return
  }
  missingPhotosModalOpen.value = true
}

function firstMissingSpreadId(): string | undefined {
  const journalPages = store.order?.journalPages ?? []
  return missingPhotoPages.value.find((missing) =>
    journalPages.some((page) => page.id === missing.journalPageId && page.slotType === 'SPREAD'),
  )?.journalPageId
}

function goToPhotoUpload(journalPageId?: string): void {
  emptySlotsModalOpen.value = false
  const targetId = journalPageId ?? firstMissingSpreadId()
  void router.push({
    name: 'order-photo-upload',
    params: { orderId: orderId.value },
    state: targetId ? { focusJournalPageId: targetId } : {},
  })
}

/** Waits for the last edit's save (and any AI generation it triggers) to actually land in
 * `store.order` before navigating to the review step — otherwise its book would mount from the
 * pre-generation snapshot and an AI-text block would appear empty until a manual page reload. The
 * missing-photos check happens right here, immediately after the questionnaire — not deferred to
 * the review step — so an incomplete journal gets caught at the earliest possible point instead of
 * only surfacing after the user has already clicked through to review it. JournalReviewPage.vue
 * still repeats the same check as a safety net right before checkout (its own crop/replace/edit
 * actions can't actually empty a slot, so it should never actually trigger there in practice —
 * other required-field validation and the guest-draft-to-order conversion live there instead,
 * since those are genuinely about the final checkout handoff). */
async function finish(): Promise<void> {
  if (isFinishing.value) {
    return
  }

  isFinishing.value = true
  try {
    // The last step's texts (and any run still in flight) land before the review step mounts.
    if (aiMarkers.value.awaitingByPageId.size > 0 || generatingAiElementIds.value.size > 0) {
      finishingMessage.value = 'Дописываем тексты журнала…'
    }
    await requestAiGeneration()
    finishingMessage.value = null

    if (missingPhotoPages.value.length > 0) {
      missingPhotosModalOpen.value = true
      return
    }

    if (!store.order) {
      return
    }

    // The questionnaire is done — now the texts written from the whole journal (cover lines) can
    // be generated, before the review step mounts, so its book shows them instead of placeholders.
    if (store.hasJournalWideAiTexts()) {
      finishingMessage.value = 'Пишем фразы для обложки по вашему журналу…'
    }
    await store.generateJournalAiTexts()
    finishingMessage.value = null

    await router.push({ name: 'order-review', params: { orderId: store.order.id } })
  } finally {
    isFinishing.value = false
    finishingMessage.value = null
  }
}

/** MissingPhotosModal's own "Продолжить" — only shown once every slot it tracks is filled, so
 * re-running `finish()` here just falls through its now-satisfied photo check onto the review
 * navigation. */
function continueAfterPhotosFilled(): void {
  missingPhotosModalOpen.value = false
  void finish()
}

// ---------------------------------------------------------------------------
// AI-text manual edit / regenerate (hover icons on the book preview)
// ---------------------------------------------------------------------------

const aiTextEditModal = reactive<{
  open: boolean
  journalPageId: string | null
  elementId: string | null
  initialText: string
  lengthConstraint: LengthConstraint | null
  element: AiTextPlaceholder | null
  fitContext: AiTextFitContext | null
  saving: boolean
}>({
  open: false,
  journalPageId: null,
  elementId: null,
  initialText: '',
  lengthConstraint: null,
  element: null,
  fitContext: null,
  saving: false,
})

/** `canvasDataByPageId` already carries the real saved text (AI-generated or previously
 * overridden) on `previewPlaceholderText` — see mergeElementWithPlaceholderValue — so this reads
 * exactly what's on screen, no separate lookup against placeholderValues needed. */
function findAiTextLeaf(journalPageId: string, elementId: string): AiTextPlaceholder | null {
  const canvas = canvasDataByPageId.value.get(journalPageId)
  if (!canvas) {
    return null
  }
  const leaf = flattenTree(canvas.elements).find((item) => item.id === elementId)
  return leaf && isAiTextElement(leaf) ? leaf : null
}

function openAiTextEditor(journalPageId: string, elementId: string): void {
  const leaf = findAiTextLeaf(journalPageId, elementId)
  if (!leaf) {
    return
  }
  aiTextEditModal.journalPageId = journalPageId
  aiTextEditModal.elementId = elementId
  aiTextEditModal.initialText = leaf.previewPlaceholderText ?? ''
  aiTextEditModal.lengthConstraint = leaf.lengthConstraint
  aiTextEditModal.element = leaf
  const canvas = canvasDataByPageId.value.get(journalPageId)
  aiTextEditModal.fitContext = canvas ? buildAiTextFitContext(canvas, elementId) : null
  aiTextEditModal.open = true
}

function closeAiTextEditor(): void {
  aiTextEditModal.open = false
}

async function saveAiTextEdit(text: string): Promise<void> {
  if (!aiTextEditModal.journalPageId || !aiTextEditModal.elementId) {
    return
  }

  aiTextEditModal.saving = true
  try {
    await store.savePlaceholders(aiTextEditModal.journalPageId, [
      { elementId: aiTextEditModal.elementId, valueType: 'TEXT', textValue: text },
    ])
    aiTextEditModal.open = false
  } catch {
    // orderError is set in the store — keep the modal open so the user can retry.
  } finally {
    aiTextEditModal.saving = false
  }
}

/** A fresh AI variant with the same feeding answers — see order-builder.store.ts's
 * `regenerateAiText`. Needs an account: a guest gets the sign-in prompt, and the regeneration
 * runs right after signing in. At the daily limit the store's error carries the server's
 * explanation; the manual edit above still works. */
const AUTH_MESSAGE_SUGGEST = 'Чтобы ИИ предложил пункты, войдите в аккаунт'

/** questionKey of the list whose items are being suggested right now. */
const suggestingListKey = ref<string | null>(null)

/** "Предложить пункты": the answer so far is saved first (the suggestions mustn't repeat it), then
 * the suggested items fill the blank inputs and, past those, new ones — up to the list's rows. */
async function handleSuggestListItems(questionKey: string): Promise<void> {
  if (!authStore.isAuthenticated || store.isLocalDraft || !store.order) {
    openAuthModal(AUTH_MESSAGE_SUGGEST)
    return
  }
  const capacity = listShapeByKey.value.get(questionKey)?.capacity ?? 0
  const current = getListItems(questionKey)
  const missing = capacity - current.filter(isListEntryFilled).length
  if (missing <= 0) {
    return
  }

  suggestingListKey.value = questionKey
  try {
    await flushAnswers()
    const suggested = toListEntries(await ordersApi.suggestListItems(store.order.id, questionKey, missing))
    const next = [...current]
    for (const entry of suggested) {
      const blank = next.findIndex((value) => !isListEntryFilled(value))
      if (blank !== -1) {
        next[blank] = entry
      } else if (next.length < capacity) {
        next.push(entry)
      }
    }
    setListItems(questionKey, next)
  } catch (err) {
    submitErrorMessage.value = extractApiErrorMessage(err, 'Не удалось предложить пункты.')
  } finally {
    suggestingListKey.value = null
    void store.refreshAiUsage()
  }
}

async function handleRegenerateAiText(journalPageId: string, elementId: string): Promise<void> {
  if (!authStore.isAuthenticated) {
    openAuthModal(AUTH_MESSAGE_REGENERATE, { journalPageId, elementId })
    return
  }
  try {
    await store.regenerateAiText(journalPageId, elementId)
  } catch {
    submitErrorMessage.value = store.orderError ?? 'Не удалось сгенерировать новый вариант текста.'
  }
}

onMounted(() => {
  void load()
  void store.refreshAiUsage()
  window.addEventListener('beforeunload', handleBeforeUnload)

})

onUnmounted(() => {
  // The answers are saved right away (a generation still in flight would otherwise hold the save
  // back in the queue). Leaving the questionnaire altogether (stepper, browser back) leaves the
  // step too — the run lives on in the store and lands there; a no-op when finish() already wrote
  // everything.
  void flushAnswers()
  void requestAiGeneration()
  window.removeEventListener('beforeunload', handleBeforeUnload)
  if (pulseTimer) {
    clearTimeout(pulseTimer)
  }
  if (focusOverrideTimer) {
    clearTimeout(focusOverrideTimer)
  }
})
</script>

<style scoped lang="scss">
.questionnaire-page__loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $spacing-4;
  min-height: calc(100vh - 64px);
  color: $text-secondary;
  text-align: center;
}

.questionnaire-page {
  height: 100vh;
  display: flex;
  flex-direction: column;
  // White by default — only .questionnaire-page__book-column itself is grey (matching the
  // mockup, where the grey is scoped to the book's own perspective container, not the page
  // margins either side of the centered content on a wide viewport).
  background-color: $bg-elevated;
}

// ── Top bar — copied from CreateOrderPage.vue's .create-order__topbar for visual consistency ──
.questionnaire-page__topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  height: 64px;
  flex-shrink: 0;
  background: rgba($bg-primary, 0.92);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid $border-light;

  @include mobile-only {
    height: 44px;
  }

  @include tablet-landscape-topbar;
}

.questionnaire-page__topbar-inner {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  @include page-container;
}

// Deliberately not the theme's `warning` color — that maps to a muted brown (see theme.ts). This
// needs to read as a clear,
// warm amber notice at a glance. Desktop opens MissingPhotosModal.vue; mobile opens the short
// empty-slot list and sends the visitor back to the photo step.
.questionnaire-page__missing-photos-pill {
  display: inline-flex;
  align-items: center;
  gap: $spacing-1;
  padding: $spacing-2 $spacing-3;
  border: none;
  border-radius: 999px;
  background: #fceada;
  color: #c9762f;
  font-size: $font-size-body-sm;
  font-weight: $font-weight-medium;
  white-space: nowrap;
  cursor: pointer;
  transition: background 150ms ease;

  &:hover {
    background: #f8dcc0;
  }

  @include mobile-only {
    padding: 4px $spacing-3;
    font-size: $font-size-caption;
  }
}

// Overall progress through the 5-step order-creation flow (not this page's own question-answering
// progress — see .questionnaire-page__stats further down for that).
.questionnaire-page__step-progress {
  flex-shrink: 0;

  // Superseded by .questionnaire-page__stepper below on mobile.
  @include mobile-only {
    display: none;
  }

  @include tablet-only {
    display: none;
  }
}

// ── Mobile stepper — same as PhotoUploadPage.vue's own .photo-upload-page__stepper — desktop
// keeps the thin .questionnaire-page__step-progress bar instead. ────────────────────────────────
.questionnaire-page__stepper {
  display: none;

  @include mobile-only {
    display: flex;
    align-items: flex-start;
    list-style: none;
    margin: 0;
    padding: $spacing-2 $spacing-4 6px;
    background: $bg-primary;
    border-bottom: 1px solid $border-light;
  }

  @include tablet-stepper;
  @include tablet-landscape-stepper;
}

.questionnaire-page__stepper-item {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;

  &:not(:last-child)::after {
    content: '';
    position: absolute;
    top: 9px;
    left: calc(50% + 11px);
    right: calc(-50% + 11px);
    height: 1px;
    background: $border-default;

    @include tablet-stepper-line;
    @include tablet-landscape-stepper-line;
  }

  &--done:not(:last-child)::after {
    background: $accent;
  }
}

// Wraps a completed step's node+label so it's clickable (see the template) — reset to blend back
// into the item's own layout, since this is purely an interactivity wrapper, not a visual one.
.questionnaire-page__stepper-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  width: 100%;
  border: none;
  background: none;
  padding: 0;
  cursor: pointer;

  &:hover .questionnaire-page__stepper-node {
    transform: scale(1.1);
  }
}

.questionnaire-page__stepper-node {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1.5px solid $border-default;
  background: $bg-elevated;
  color: $text-muted;
  font-size: 9px;
  font-weight: $font-weight-semibold;
  transition: transform 150ms ease;

  .questionnaire-page__stepper-item--done & {
    border-color: $accent;
    background: $accent;
    color: $white;
  }

  // Reachable (ahead, but its own content is already ready) gets the same accent outline as
  // active — not the filled/checkmarked --done treatment, since the step hasn't actually been
  // visited yet, just unlocked.
  .questionnaire-page__stepper-item--active &,
  .questionnaire-page__stepper-item--reachable & {
    border-color: $accent;
    color: $accent;
  }

  @include tablet-stepper-node;
  @include tablet-landscape-stepper-node;
}

.questionnaire-page__stepper-label {
  font-size: 9px;
  color: $text-muted;
  text-align: center;
  white-space: nowrap;

  .questionnaire-page__stepper-item--active & {
    color: $text-primary;
    font-weight: $font-weight-semibold;
  }

  .questionnaire-page__stepper-item--done & {
    color: $text-secondary;
  }

  @include tablet-stepper-label;
  @include tablet-landscape-stepper-label;
}

.questionnaire-page__brand {
  font-family: $font-family-display;
  font-size: $font-size-body;
  font-weight: $font-weight-medium;
  letter-spacing: $letter-spacing-subheading;
  color: $text-primary;
  text-decoration: none;
  transition: opacity 200ms;

  &:hover {
    opacity: 0.65;
  }

  @include mobile-only {
    font-size: $font-size-body-sm;
  }
}

.questionnaire-page__steps-label {
  display: flex;
  align-items: baseline;
  gap: 2px;
  font-family: $font-family-body;
  font-size: $font-size-body-sm;
  color: $text-muted;

  @include mobile-only {
    font-size: $font-size-caption;
  }
}

.questionnaire-page__steps-current {
  font-weight: $font-weight-semibold;
  color: $text-primary;
}

.questionnaire-page__steps-sep {
  margin-inline: 2px;
}

// ── Body: 3D book + main ─────────────────────────────────────────────────────
.questionnaire-page__body {
  flex: 1;
  min-height: 0;
  display: flex;
  // Clips the box-shadow "bleed" trick below — without this the 9999px shadows would widen the
  // page's own scrollable area instead of just visually reaching the viewport edge.
  overflow-x: hidden;
}

// Same container/max-width as .create-order__container and .questionnaire-page__actions-inner —
// keeps the book column's left edge flush with the bottom bar's "Назад" button instead of sitting
// further left than everything else on the page.
.questionnaire-page__body-inner {
  @include page-container;
  max-width: 1360px;
  margin-inline: auto;
  width: 100%;
  display: flex;
  align-items: stretch;

  // The book column below is desktop-only (see its own rule) — stacks
  // .questionnaire-page__intro-mobile above .questionnaire-page__main instead on mobile.
  @include mobile-only {
    flex-direction: column;
  }
}

.questionnaire-page__book-column {
  position: relative;
  flex: 0 0 54%;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: $spacing-8;
  background: $bg-primary;
  border-right: 1px solid $border-light;

  // Bleeds the same grey past the book column's own left edge, all the way to the viewport edge
  // — the outer gutter left of the 1360px-capped content is "the journal side" too, not neutral
  // page background. `right: 100%` anchors flush to this column's own left edge regardless of
  // its actual width (a plain offset box-shadow, tried earlier, leaves a gap instead of
  // connecting seamlessly — this is the standard full-bleed-inside-a-boxed-layout technique).
  &::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    right: 100%;
    width: 100vw;
    background: $bg-primary;
  }

  // No live book preview on mobile (removed on request, along with its hint banner) — see
  // .questionnaire-page__intro-mobile below for what replaces it there.
  @include mobile-only {
    display: none;
  }
}

// ── Mobile-only static intro — title/description/progress instead of the live book preview.
// Same pattern as PhotoUploadPage.vue's own .photo-upload-page__intro-mobile/mobile-stats; desktop
// keeps the per-question .questionnaire-page__intro below instead (see its own mobile-only
// display:none). ─────────────────────────────────────────────────────────────────────────────
.questionnaire-page__intro-mobile {
  display: none;

  @include mobile-only {
    display: block;
    flex-shrink: 0;
    padding-top: $spacing-2;
  }
}

.questionnaire-page__mobile-stats {
  margin-top: $spacing-2;
}

.questionnaire-page__mobile-stats-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: $spacing-2;
  margin-bottom: 4px;
}

.questionnaire-page__mobile-stats-title {
  font-size: $font-size-caption;
  font-weight: $font-weight-semibold;
  color: $text-primary;
}

.questionnaire-page__mobile-stats-count {
  font-size: 10px;
  color: $text-secondary;
  white-space: nowrap;
}

// Same padding-block rhythm as .create-order__main, so the question screen reads as a direct
// continuation of Шаг 1 rather than a differently-paced page.
// Purely decorative — no overflow/scroll of its own. Giving THIS element overflow-y:auto (like
// the old, single-element version did) would force its computed overflow-x to auto too (CSS
// Overflow spec's "at least one non-visible" rule), which clips the ::after bleed below at this
// element's own right edge — reintroducing the white/grey gap the pseudo-element exists to close,
// AND turning the 100vw-wide pseudo-element into part of THIS element's scrollable area (a
// spurious horizontal scrollbar on the form). The actual scrolling now lives one level down, on
// .questionnaire-page__main-scroll, which has no bleed of its own and so is free to clip normally.
.questionnaire-page__main {
  position: relative;
  flex: 1;
  min-height: 0;
  background: $bg-elevated;

  // The full-bleed trick below only makes sense in the desktop row split (book column | form
  // column, each bleeding into the outer gutter on their own side) — in the mobile column stack
  // there's no "other side" to bleed past.
  @include mobile-only {
    &::after {
      display: none;
    }
  }

  // Bleeds the same white past the form column's own right edge, all the way to the viewport
  // edge — the outer gutter right of the 1360px-capped content is "the anketa side" too. See the
  // matching ::before on .questionnaire-page__book-column for why this uses a pseudo-element
  // instead of a box-shadow offset.
  &::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 100%;
    width: 100vw;
    background: $bg-elevated;
  }
}

.questionnaire-page__main-scroll {
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  padding-block: $spacing-8 $spacing-12;
  padding-inline: $spacing-6;

  // On mobile, .questionnaire-page__body-inner already applies its own horizontal padding (via
  // `@include page-container`) — .questionnaire-page__intro-mobile sits directly in that, unpadded
  // itself, so this needs padding-inline: 0 too, or its content would sit inset an extra
  // $spacing-6 relative to the intro above it (double padding, not just a wider margin).
  //
  // Bottom padding stays modest (not a large fixed value) — .questionnaire-page__actions below is
  // a normal flow footer (position: relative, not fixed/overlay), so this has nothing to clear; an
  // oversized value here would just add dead scrollable space, forcing this to scroll even when the
  // actual question fields fit the screen without it. Same $spacing-6 as every other step's own
  // content-to-action-bar gap (PhotoUploadPage.vue/JournalReviewPage.vue) — one consistent value.
  @include mobile-only {
    padding-block: $spacing-8 $spacing-6;
    padding-inline: 0;
  }
}

.questionnaire-page__container {
  max-width: 480px;
  margin-inline: auto;
  width: 100%;
}

.questionnaire-page__question {
  display: flex;
  flex-direction: column;
}

// Same structure/classes as .create-order__intro (eyebrow/title/subtitle) — text-caption,
// text-h3, text-body are the project's own typography utility classes (styles/typography.scss).
// Desktop-only — .questionnaire-page__intro-mobile above replaces this (static title/description,
// no per-question eyebrow) on mobile.
.questionnaire-page__ai-limit {
  margin-bottom: $spacing-6;
}

.questionnaire-page__ai-outdated {
  display: flex;
  align-items: flex-start;
  gap: $spacing-2;
  margin: 0 0 $spacing-4;
  color: $text-secondary;

  .v-icon {
    flex-shrink: 0;
    margin-top: 2px;
  }
}

.questionnaire-page__inline-link {
  padding: 0;
  border: 0;
  background: none;
  color: $accent-deep;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.questionnaire-page__intro {
  margin-bottom: $spacing-8;

  @include mobile-only {
    display: none;
  }
}

.questionnaire-page__eyebrow {
  margin: 0 0 $spacing-2;
}

.questionnaire-page__title {
  margin: 0 0 $spacing-3;

  // Shared with .questionnaire-page__intro-mobile's own title above — same treatment as
  // PhotoUploadPage.vue's own title rule (see its doc comment for why !important is needed here:
  // the "text-h3" utility class on the same <h1> otherwise wins on mobile despite compiling first).
  @include mobile-only {
    font-size: $font-size-h4 !important;
    font-weight: $font-weight-bold !important;
    line-height: 1.15 !important;
    margin-bottom: $spacing-1 !important;
  }

  @include tablet-step-heading;
}

.questionnaire-page__subtitle {
  max-width: 480px;
  margin: 0;

  @include mobile-only {
    font-size: $font-size-caption !important;
    line-height: 1.3;
  }

  @include tablet-step-description;
}

.questionnaire-page__required {
  color: #e5484d;
}

.questionnaire-page__empty {
  color: $text-muted;
  text-align: center;
}

// One per question on the current step's page — several can stack in a single screen now (see
// QuestionnaireStep in questionnaire.util.ts), each with its own label/help text/field.
.questionnaire-page__field-group {
  margin-bottom: $spacing-6;

  @include mobile-only {
    margin-bottom: $spacing-4;
  }

  &:last-of-type {
    margin-bottom: 0;
  }
}

.questionnaire-page__field-label {
  display: block;
  font-weight: $font-weight-semibold;
  margin: 0 0 $spacing-2;
}

.questionnaire-page__field-help {
  max-width: 480px;
  margin: 0 0 $spacing-3;
}

// Own Далее/Пропустить/Назад for stepping between pages of the questionnaire.
.questionnaire-page__step-actions {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  margin-top: $spacing-6;
}

// Plain underlined text — deliberately the lightest-weight control in this row, since skipping
// is the least-emphasized of the three actions here.
.questionnaire-page__step-skip {
  border: none;
  background: none;
  padding: 0;
  color: $text-secondary;
  font-size: $font-size-body-sm;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
  transition: color 150ms ease;

  &:hover {
    color: $accent-deep;
  }
}

.questionnaire-page__step-arrow {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  cursor: pointer;
  transition: transform 150ms ease, box-shadow 150ms ease;

  &:hover {
    transform: scale(1.06);
  }
}

// Neutral outline — secondary action.
.questionnaire-page__step-arrow--back {
  border: 1.5px solid $border-default;
  background: $bg-elevated;
  color: $text-primary;
}

// Filled accent, slightly larger — the primary action in this row, and its own distinct shape
// (filled circle) rather than the bottom bar's rectangular pill, so the two navigation rows read
// as clearly different controls instead of duplicates of each other.
.questionnaire-page__step-arrow--next {
  width: 46px;
  height: 46px;
  border: none;
  background: $accent;
  color: $white;
  box-shadow: 0 4px 12px rgba($accent, 0.35);
}

// ── Action bar — copied from CreateOrderPage.vue's .create-order__actions ────────────────────
.questionnaire-page__actions {
  position: relative;
  flex-shrink: 0;
  background: rgba($bg-elevated, 0.96);
  backdrop-filter: blur(12px);
  border-top: 1px solid $border-light;
  padding-block: $spacing-4;

  @include tablet-landscape-actions;
}

// Floats right above the bar: just the missing-photos pill (when shown) — kept off the main bar
// itself, which is too narrow to fit a 3-way row (Назад / pill / Продолжить) without overflowing
// on a phone.
.questionnaire-page__footer-float {
  @include page-container;
  max-width: 1360px;
  margin-inline: auto;
  position: absolute;
  bottom: 100%;
  left: 0;
  right: 0;
  display: flex;
  align-items: baseline;
  justify-content: flex-end;
  gap: $spacing-3;
  margin-bottom: $spacing-2;
}

.questionnaire-page__actions-inner {
  @include page-container;
  max-width: 1360px;
  margin-inline: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3;
}

.questionnaire-page__btn-back {
  min-width: 120px;
  letter-spacing: $letter-spacing-button;
  border-color: $border-default !important;
  text-transform: none;

  @include mobile-only {
    min-width: 96px;
  }
}

.questionnaire-page__btn-next {
  min-width: 180px;
  letter-spacing: $letter-spacing-button;
  text-transform: none;

  @include mobile-only {
    min-width: 140px;
  }
}

@include tablet-portrait {
  .questionnaire-page__body-inner {
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .questionnaire-page__book-column {
    flex: 0 0 auto;
    // Same strip as the photo step in this portrait viewport.
    height: min(52dvh, 520px);
    min-height: 380px;
    width: 100%;
    border-right: none;
    border-bottom: 1px solid $border-light;
    padding: $spacing-3 $spacing-4;
    display: flex;
    flex-direction: column;
    align-items: stretch;

    &::before {
      display: none;
    }

    :deep(.questionnaire-book) {
      flex: 1 1 auto;
      align-self: stretch;
      width: 100%;
      height: auto;
      min-height: 0;
    }
  }

  .questionnaire-page__main::after {
    display: none;
  }

  .questionnaire-page__main-scroll {
    padding-block: $spacing-4 $spacing-6;
  }

  .questionnaire-page__container {
    max-width: 720px;
  }

  // The missing-photos pill floats on the right, on top of the round «Далее» button.
  .questionnaire-page__footer-float {
    justify-content: flex-start;
  }

  .questionnaire-page__main-scroll {
    padding-bottom: calc(#{$spacing-6} + 56px);
  }
}

@include tablet-landscape {
  .questionnaire-page__book-column {
    // A bit more of the row for the journal, a bit less for the questions.
    flex-basis: 58%;
  }

  .questionnaire-page__btn-back,
  .questionnaire-page__btn-next {
    height: 44px !important;
    min-height: 44px !important;
  }
}

.questionnaire-page__book-arrow {
  display: none;

  @include tablet-only {
    display: flex;
    position: absolute;
    top: 50%;
    z-index: 2;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    transform: translateY(-50%);
    border: none;
    border-radius: 50%;
    background: $bg-elevated;
    color: $text-primary;
    box-shadow: 0 2px 8px rgba($black, 0.16);
    cursor: pointer;

    &:disabled {
      opacity: 0.4;
      cursor: default;
    }
  }
}

.questionnaire-page__book-arrow--prev {
  @include tablet-only {
    left: -6px;
  }
}

.questionnaire-page__book-arrow--next {
  @include tablet-only {
    right: -6px;
  }
}

@include touch-from-tablet {
  .questionnaire-page__step-arrow {
    width: 44px;
    height: 44px;
  }

  .questionnaire-page__step-skip {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
  }

  .questionnaire-page__btn-back,
  .questionnaire-page__btn-next {
    min-height: 44px;
  }
}
</style>
