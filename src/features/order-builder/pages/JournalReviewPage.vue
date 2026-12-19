<template>
  <div v-if="isLoading" class="journal-review-page__loading">
    <v-progress-circular indeterminate color="primary" />
    <p>Загрузка…</p>
  </div>

  <div v-else-if="loadErrorMessage" class="journal-review-page__loading">
    <v-icon size="40" color="error">mdi-alert-circle-outline</v-icon>
    <p>{{ loadErrorMessage }}</p>
    <v-btn variant="outlined" :to="{ name: 'create-order' }">Начать заново</v-btn>
  </div>

  <div v-else class="journal-review-page">

    <!-- ── Top navigation bar — same chrome as the other order-creation steps ───────────────── -->
    <header class="journal-review-page__topbar">
      <div class="journal-review-page__topbar-inner">
        <router-link to="/" class="journal-review-page__brand">Вау, ми!</router-link>

        <ConstructorTopMeta />
      </div>
    </header>

    <!-- Mobile-only stepper — same 5 steps as .journal-review-page__steps-label above, just a
         fuller visual (desktop keeps the thin "4/5" text instead). This page is always step 4.
         Steps 2 and 3 are clickable; step 1 (journal type) stays locked because the draft already
         exists and the type is the journal's foundation. Оплата is clickable only once
         `isStepReachable` confirms the journal's content is actually ready — so jumping ahead can
         never land on a broken/empty page. -->
    <ol class="journal-review-page__stepper" aria-label="Шаг 4 из 5: Проверка">
      <li
        v-for="step in ORDER_STEPS"
        :key="step.step"
        class="journal-review-page__stepper-item"
        :class="{
          'journal-review-page__stepper-item--done': step.step < 4,
          'journal-review-page__stepper-item--active': step.step === 4,
          'journal-review-page__stepper-item--reachable': step.step > 4 && isStepReachable(step.step),
        }"
      >
        <button
          v-if="isStepperStepClickable(step.step)"
          type="button"
          class="journal-review-page__stepper-btn"
          :aria-label="`Перейти к шагу «${step.label}»`"
          @click="goToStep(step.step)"
        >
          <span class="journal-review-page__stepper-node">
            <v-icon v-if="step.step < 4" size="10">mdi-check</v-icon>
            <template v-else>{{ step.step }}</template>
          </span>
          <span class="journal-review-page__stepper-label">{{ step.label }}</span>
        </button>
        <template v-else>
          <span class="journal-review-page__stepper-node">
            <v-icon v-if="step.step < 4" size="10">mdi-check</v-icon>
            <template v-else>{{ step.step }}</template>
          </span>
          <span class="journal-review-page__stepper-label">{{ step.label }}</span>
        </template>
      </li>
    </ol>

    <!-- ── Body: the book, centred, at its largest size — no side panel on this step ────────── -->
    <main class="journal-review-page__main">
      <div class="journal-review-page__container">
        <header class="journal-review-page__intro">
          <p class="journal-review-page__eyebrow text-caption text-secondary">Шаг 4 из 5 — Проверка</p>
          <h1 class="journal-review-page__title text-h2">Ваш журнал готов!</h1>
          <p class="journal-review-page__subtitle text-body text-secondary">
            Взгляните перед заказом — текст и фото можно поправить прямо здесь
          </p>
        </header>

        <div class="journal-review-page__book-wrap" aria-label="Развороты журнала">
          <QuestionnaireBook
            :pages="store.order?.journalPages ?? []"
            :canvas-data-by-page-id="canvasDataByPageId"
            :focus-page-id="null"
            :pulsing-page-ids="EMPTY_PAGE_IDS"
            :fill-by-page-id="EMPTY_FILL_MAP"
            :pending-element-ids="EMPTY_ELEMENT_IDS"
            :drop-enabled="false"
            fit-height
            :zoom-enabled="true"
            crop-enabled
            pick-enabled
            ai-text-edit-enabled
            :text-issue-messages-by-page-id="textIssueMessagesByPageId"
            :ai-usage="store.aiUsage"
            :show-view-toggle="false"
            @crop-photo="openCropEditor"
            @pick-photo="openPhotoPicker"
            @edit-ai-text="openAiTextEditor"
            @regenerate-ai-text="handleRegenerateAiText"
          />
        </div>
      </div>
    </main>

    <!-- ── Bottom action bar — same chrome as the other order-creation steps ────────────────── -->
    <footer class="journal-review-page__actions">
      <div class="journal-review-page__actions-inner">
        <v-btn
          variant="outlined"
          size="large"
          color="primary"
          class="journal-review-page__btn-back"
          @click="goToPreviousStep"
        >
          Назад
        </v-btn>

        <div class="journal-review-page__actions-right">
          <span v-if="missingPhotoCount > 0" class="journal-review-page__missing-photos-pill">
            <v-icon size="16">mdi-alert-outline</v-icon>
            {{ missingPhotoCount }} фото не на месте
          </span>
          <span v-if="aiTextProblems.length > 0" class="journal-review-page__missing-photos-pill">
            <v-icon size="16">mdi-text-box-remove-outline</v-icon>
            Текст мешает макету: {{ aiTextProblems.length }}
          </span>

          <v-btn
            color="primary"
            size="large"
            class="journal-review-page__btn-next"
            :loading="isSubmitting"
            @click="finish"
          >
            {{ store.order?.paidAt ? 'Перейти к PDF' : store.order?.status === 'DRAFT' ? 'Оформить заказ' : 'К заказу' }}
            <v-icon end>mdi-arrow-right</v-icon>
          </v-btn>
        </div>
      </div>
    </footer>

    <AuthPromptModal
      :open="authModalState.prompt"
      :message="authModalState.message"
      @login="showAuthForm"
      @close="handleAuthClose"
    />

    <AuthModal
      :open="authModalState.open"
      :message="authModalState.viaPrompt ? undefined : authModalState.message"
      @success="handleAuthSuccess"
      @close="handleAuthClose"
    />

    <v-snackbar :model-value="submitErrorMessage !== null" color="error" @update:model-value="submitErrorMessage = null">
      {{ submitErrorMessage }}
    </v-snackbar>

    <MissingPhotosModal
      :open="missingPhotosModalOpen"
      @close="missingPhotosModalOpen = false"
      @continue="continueAfterPhotosFilled"
    />

    <PhotoCropModal
      :open="cropModal.open"
      :image-url="cropModal.imageUrl"
      :box-width="cropModal.boxWidth"
      :box-height="cropModal.boxHeight"
      :fit-mode="cropModal.fitMode"
      :initial-crop="cropModal.initialCrop"
      :visible-rect="cropModal.visibleRect"
      :loading="cropModal.saving"
      @close="closeCropEditor"
      @save="handleCropSave"
    />

    <PhotoGalleryPickerDialog
      :open="pickerTarget !== null"
      :scope="galleryScope"
      :cover-hint="pickerIsCover"
      @select="handlePickerSelect"
      @close="closePhotoPicker"
    />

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

    <v-dialog v-model="overflowDialogOpen" max-width="440">
      <v-card>
        <v-card-title>Проверьте длинные тексты</v-card-title>
        <v-card-text>
          В {{ aiTextProblems.length }} {{ pluralBlocks(aiTextProblems.length) }} текст наезжает на
          фото или соседний текст либо выходит за край страницы. Такие блоки отмечены на развороте
          значком <v-icon size="16" color="primary">mdi-alert</v-icon> — наведите на него, чтобы
          увидеть, в чём дело, затем нажмите «Изменить текст» и сократите его или сгенерируйте
          другой вариант.
        </v-card-text>
        <v-card-actions>
          <v-btn variant="text" @click="continueDespiteOverflow">Всё равно продолжить</v-btn>
          <v-spacer />
          <v-btn color="primary" variant="flat" @click="overflowDialogOpen = false">Исправить</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { isAiTextElement, isPhotoElement } from '@/modules/editor/models'
import type { AiTextPlaceholder, LengthConstraint, PhotoFitMode } from '@/modules/editor/models'
import { A4_PAGE_HEIGHT, A4_PAGE_WIDTH } from '@/modules/editor/constants/page.constants'
import { flattenTree } from '@/modules/editor/utils/element-tree.util'
import { computePhotoPageVisibleArea, type PhotoCropState } from '@/modules/editor/utils/photo-crop.util'
import { useAuthStore } from '@/stores/auth.store'
import AuthModal from '@/components/auth/AuthModal.vue'
import AuthPromptModal from '@/components/auth/AuthPromptModal.vue'
import ConstructorTopMeta from '../components/ConstructorTopMeta.vue'
import { useOrderBuilderStore } from '../stores/order-builder.store'
import { ensureOrderForRoute } from '../utils/ensure-order-for-route.util'
import { journalDraftLimitMessage } from '../utils/journal-draft-limit.util'
import { getGalleryScope } from '../utils/photo-gallery-scope.util'
import {
  collectPhotoSlotPreview,
  countEmptyPhotoSlots,
  hasMissingCustomerPhotos,
  presentCustomerPages,
} from '../utils/missing-photos.util'
import {
  buildAiTextFitContext,
  collectAiTextFitProblems,
  groupAiTextFitProblemsByPage,
} from '../utils/ai-text-overflow.util'
import type { AiTextFitContext } from '@/modules/editor/utils/ai-text-capacity.util'
import QuestionnaireBook from '../components/questionnaire/QuestionnaireBook.vue'
import MissingPhotosModal from '../components/MissingPhotosModal.vue'
import PhotoCropModal from '../components/PhotoCropModal.vue'
import PhotoGalleryPickerDialog from '../components/PhotoGalleryPickerDialog.vue'
import AiTextEditModal from '../components/AiTextEditModal.vue'
import { answerMapOf, buildAiTextMarkers, mergeTextIssueMessages } from '../utils/draft-ai-texts.util'

// Stable empty instances — QuestionnaireBook's fill-badge/pulse/pending-AI props don't apply on
// this read-mostly review step, but they aren't optional props (same reasoning as
// PhotoUploadPage.vue/MissingPhotosModal.vue's own identical comment).
const EMPTY_PAGE_IDS: Set<string> = new Set()
const EMPTY_FILL_MAP: Map<string, { answered: number; total: number }> = new Map()
const EMPTY_ELEMENT_IDS: Set<string> = new Set()

const route = useRoute()
const router = useRouter()
const store = useOrderBuilderStore()
const authStore = useAuthStore()

// Mobile stepper labels — same list/pattern as PhotoUploadPage.vue's own ORDER_STEPS (see its doc
// comment); duplicated per page rather than shared since each page is always exactly one fixed step.
const ORDER_STEPS = [
  { step: 1, label: 'Журнал' },
  { step: 2, label: 'Фото' },
  { step: 3, label: 'Анкета' },
  { step: 4, label: 'Проверка' },
  { step: 5, label: 'Оплата' },
]

const orderId = computed(() => route.params.orderId as string)
const galleryScope = computed(() => getGalleryScope(store))

const isLoading = ref(true)
const loadErrorMessage = ref<string | null>(null)

/** A guest `local-*` URL is restored from localStorage after a reload. A real order is fetched
 * from the server. */
async function ensureOrderLoaded(): Promise<void> {
  await ensureOrderForRoute(orderId.value, store)
}

async function load(): Promise<void> {
  isLoading.value = true
  loadErrorMessage.value = null

  try {
    await ensureOrderLoaded()
    if (!store.order) {
      throw new Error('Заказ не найден.')
    }
    // Brings the texts up to date — those the questionnaire couldn't write yet (yesterday's cap, an
    // update after signing in), then any cover line still on its placeholder (e.g. the cover
    // template was swapped after the questionnaire). Both skip what's already written, so this is
    // normally a no-op.
    if (store.order.layoutExports) return
    void store.generateAiTextsForAnswers([]).then(() => store.generateJournalAiTexts())
  } catch (err: unknown) {
    loadErrorMessage.value = err instanceof Error ? err.message : 'Не удалось загрузить страницу.'
  } finally {
    isLoading.value = false
  }
}

const canvasDataByPageId = computed(() => presentCustomerPages(store.order?.journalPages ?? []))

const missingPhotoCount = computed(() =>
  countEmptyPhotoSlots(collectPhotoSlotPreview(store.order?.journalPages ?? [])),
)

// Bumped whenever the browser finishes loading fonts — the overflow check measures with the
// block's real font, and measuring against a fallback before a custom font arrives would be off.
const fontLoadEpoch = ref(0)
function bumpFontLoadEpoch(): void {
  fontLoadEpoch.value += 1
}

const aiTextProblems = computed(() => {
  void fontLoadEpoch.value
  return collectAiTextFitProblems(store.order?.journalPages ?? [], canvasDataByPageId.value)
})

const aiTextProblemsByPageId = computed(() => groupAiTextFitProblemsByPage(aiTextProblems.value))

const isGuest = computed(() => store.aiUsage?.isGuest ?? !authStore.isAuthenticated)

// Texts that can't be written right now (past the hidden cap, or outdated with no updates left) —
// flagged ⚠ next to the layout problems, which win where both apply. Texts that CAN still be
// written aren't badged here: the load above is already writing them.
const aiMarkers = computed(() =>
  buildAiTextMarkers(
    store.order?.journalPages ?? [],
    answerMapOf(store.order?.questionAnswers ?? []),
    store.aiUsage,
    isGuest.value,
    { includeJournal: true },
  ),
)
const textIssueMessagesByPageId = computed(() =>
  mergeTextIssueMessages(aiTextProblemsByPageId.value, aiMarkers.value.messagesByPageId),
)

function pluralBlocks(n: number): string {
  const mod10 = n % 10
  const mod100 = n % 100
  return mod10 === 1 && mod100 !== 11 ? 'блоке' : 'блоках'
}

function goToPreviousStep(): void {
  if (store.order?.layoutExports) {
    goToStep(5)
    return
  }
  void router.push({ name: 'order-questionnaire', params: { orderId: orderId.value } })
}

/** The mobile stepper's own click-to-jump (see .journal-review-page__stepper). Step 1 is never
 * clickable: the draft already exists, and the journal type is that draft's foundation. */
// Whether every required placeholder in the journal (photo AND text/AI-text) is filled — the same
// client-side check `getSubmitValidationError` runs before checkout, reused here to decide whether
// Оплата is safe to jump to directly from the mobile stepper.
const contentComplete = computed(() => store.order != null && store.getSubmitValidationError() === null)

/** Gates the mobile stepper's click-to-jump for a step AHEAD of this one — a step only becomes
 * clickable once its own prerequisite content actually exists, so jumping ahead can never land
 * on a broken/empty page. Step 1 is intentionally absent: the journal type can't be revisited. */
const photosComplete = computed(() => {
  const pages = store.order?.journalPages ?? []
  return pages.length > 0 && !hasMissingCustomerPhotos(pages)
})

function isStepReachable(step: number): boolean {
  return step === 5 && photosComplete.value && contentComplete.value
}

function isStepperStepClickable(step: number): boolean {
  if (step === 1 || step === 4 || (step === 3 && store.order?.layoutExports)) {
    return false
  }
  return step < 4 || isStepReachable(step)
}

function goToStep(step: number): void {
  if (step === 2) {
    void router.push({ name: 'order-photo-upload', params: { orderId: orderId.value } })
  } else if (step === 3) {
    void router.push({ name: 'order-questionnaire', params: { orderId: orderId.value } })
  } else if (step === 5) {
    void router.push({ name: 'order-checkout', params: { orderId: orderId.value } })
  }
}

// ---------------------------------------------------------------------------
// Photo crop
// ---------------------------------------------------------------------------

const cropModal = reactive<{
  open: boolean
  journalPageId: string | null
  elementId: string | null
  imageUrl: string | null
  boxWidth: number
  boxHeight: number
  fitMode: PhotoFitMode | undefined
  initialCrop: PhotoCropState
  visibleRect: { x: number; y: number; width: number; height: number } | null
  saving: boolean
}>({
  open: false,
  journalPageId: null,
  elementId: null,
  imageUrl: null,
  boxWidth: 0,
  boxHeight: 0,
  fitMode: undefined,
  initialCrop: { cropX: 0, cropY: 0, imageScale: 1 },
  visibleRect: null,
  saving: false,
})

function openCropEditor(journalPageId: string, elementId: string): void {
  const canvas = canvasDataByPageId.value.get(journalPageId)
  const page = store.order?.journalPages.find((item) => item.id === journalPageId)
  if (!canvas || !page) {
    return
  }

  const leaf = flattenTree(canvas.elements).find((item) => item.id === elementId)
  if (!leaf || !isPhotoElement(leaf) || !leaf.defaultImageUrl) {
    return
  }

  const existing = page.placeholderValues.find((value) => value.elementId === elementId)?.jsonValue

  const pageWidth = canvas.pageWidth ?? A4_PAGE_WIDTH
  const pageHeight = canvas.pageHeight ?? A4_PAGE_HEIGHT

  cropModal.journalPageId = journalPageId
  cropModal.elementId = elementId
  cropModal.imageUrl = leaf.defaultImageUrl
  cropModal.boxWidth = leaf.size.width
  cropModal.boxHeight = leaf.size.height
  cropModal.fitMode = leaf.fitMode
  // Same reasoning as PhotoUploadPage.vue's openCropEditor: a full-bleed placeholder's box can be
  // bigger than the page, so only the part inside the page bounds is actually visible/printed.
  cropModal.visibleRect =
    computePhotoPageVisibleArea(leaf.position, leaf.size, pageWidth, pageHeight) ?? null
  cropModal.initialCrop = {
    cropX: existing?.cropX ?? 0,
    cropY: existing?.cropY ?? 0,
    imageScale: existing?.imageScale ?? 1,
  }
  cropModal.open = true
}

function closeCropEditor(): void {
  cropModal.open = false
}

async function handleCropSave(crop: PhotoCropState): Promise<void> {
  if (!cropModal.journalPageId || !cropModal.elementId || !cropModal.imageUrl) {
    return
  }

  cropModal.saving = true
  try {
    await store.savePlaceholders(cropModal.journalPageId, [
      {
        elementId: cropModal.elementId,
        valueType: 'PHOTO',
        jsonValue: {
          url: cropModal.imageUrl,
          cropX: crop.cropX,
          cropY: crop.cropY,
          imageScale: crop.imageScale,
        },
      },
    ])
    cropModal.open = false
  } catch {
    // orderError is set in the store; keep the modal open so the user can retry.
  } finally {
    cropModal.saving = false
  }
}

// ---------------------------------------------------------------------------
// Photo pick / replace — a generic gallery picker for any slot, empty or filled
// ---------------------------------------------------------------------------

const pickerTarget = ref<{ journalPageId: string; elementId: string } | null>(null)

const pickerIsCover = computed(
  () =>
    store.order?.journalPages.find((page) => page.id === pickerTarget.value?.journalPageId)?.slotType ===
    'COVER',
)

function openPhotoPicker(journalPageId: string, elementId: string): void {
  pickerTarget.value = { journalPageId, elementId }
}

function closePhotoPicker(): void {
  pickerTarget.value = null
}

async function handlePickerSelect(url: string): Promise<void> {
  const target = pickerTarget.value
  pickerTarget.value = null
  if (!target) {
    return
  }
  try {
    await store.savePlaceholders(target.journalPageId, [
      { elementId: target.elementId, valueType: 'PHOTO', jsonValue: { url } },
    ])
  } catch {
    // orderError is set in the store; the picker just closes either way.
  }
}

// ---------------------------------------------------------------------------
// AI-text manual edit / regenerate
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

/** 🔄 needs an account — a guest signs in first, then the regeneration just goes ahead. */
async function handleRegenerateAiText(journalPageId: string, elementId: string): Promise<void> {
  if (!(await requireAuth('Чтобы сгенерировать другой вариант текста, войдите в аккаунт', true))) {
    return
  }
  await store.refreshAiUsage()
  try {
    await store.regenerateAiText(journalPageId, elementId)
  } catch {
    submitErrorMessage.value = store.orderError ?? 'Не удалось сгенерировать новый вариант текста.'
  }
}

// ---------------------------------------------------------------------------
// Sign-in bridge + final submit → checkout
// ---------------------------------------------------------------------------

const CHECKOUT_AUTH_MESSAGE = 'Чтобы оформить заказ, войдите в аккаунт'

// `viaPrompt` — a feature a guest bumped into (🔄, more AI generations): a short notice with the
// reason and "Войти" comes first (`prompt`), the sign-in form (`open`) only once they click it.
// Checkout goes straight to the form, with the reason above it.
const authModalState = reactive<{
  open: boolean
  prompt: boolean
  viaPrompt: boolean
  message: string
  resolve: ((success: boolean) => void) | null
}>({
  open: false,
  prompt: false,
  viaPrompt: false,
  message: CHECKOUT_AUTH_MESSAGE,
  resolve: null,
})

function requireAuth(message = CHECKOUT_AUTH_MESSAGE, viaPrompt = false): Promise<boolean> {
  if (authStore.isAuthenticated) {
    return Promise.resolve(true)
  }
  authModalState.message = message
  authModalState.viaPrompt = viaPrompt
  return new Promise((resolve) => {
    authModalState.resolve = resolve
    if (viaPrompt) {
      authModalState.prompt = true
    } else {
      authModalState.open = true
    }
  })
}

function showAuthForm(): void {
  authModalState.prompt = false
  authModalState.open = true
}

function handleAuthSuccess(): void {
  authModalState.open = false
  authModalState.resolve?.(true)
  authModalState.resolve = null
}

function handleAuthClose(): void {
  authModalState.open = false
  authModalState.prompt = false
  authModalState.resolve?.(false)
  authModalState.resolve = null
}

const isSubmitting = ref(false)
const submitErrorMessage = ref<string | null>(null)
const missingPhotosModalOpen = ref(false)
const overflowDialogOpen = ref(false)
// Set once the customer explicitly chose "Всё равно продолжить" — a warning, not a hard block.
const overflowAcknowledged = ref(false)

/** The last stop before checkout — every gate the questionnaire step used to run right before
 * navigating to checkout now lives here instead, since fixing anything it finds (missing photos,
 * an unfillable required slot, a text too long for its box) is now possible right on this same page. */
async function finish(): Promise<void> {
  if (isSubmitting.value) {
    return
  }

  isSubmitting.value = true
  try {
    const missingPhotoPages = collectPhotoSlotPreview(store.order?.journalPages ?? [])
    if (missingPhotoPages.length > 0) {
      missingPhotosModalOpen.value = true
      return
    }

    if (aiTextProblems.value.length > 0 && !overflowAcknowledged.value) {
      overflowDialogOpen.value = true
      return
    }

    // The advanced per-element editor is no longer something a customer can be sent to — this is
    // the only remaining gap it used to catch (a required text slot with no questionKey of its
    // own, so nothing tracks it directly). Surface it in place and let the user go back a step.
    if (store.getSubmitValidationError()) {
      submitErrorMessage.value =
        'Не хватает содержимого для обязательных мест в журнале. Вернитесь на предыдущий шаг и ' +
        'заполните их, затем попробуйте снова.'
      return
    }

    // Checkout is a real backend order's page (`requiresAuth`) — a guest's local draft has to
    // become one first.
    if (store.isLocalDraft) {
      const authenticated = await requireAuth()
      if (!authenticated) {
        return
      }
      try {
        const adoption = await store.adoptAllGuestDrafts()
        if (store.isLocalDraft) {
          submitErrorMessage.value = journalDraftLimitMessage({
            mode: 'user',
            limit: adoption.limit,
            keptInBrowser: adoption.adopted > 0 && adoption.leftover > 0,
          })
          return
        }
      } catch {
        submitErrorMessage.value =
          store.orderError ?? 'Не удалось перенести журнал в аккаунт. Попробуйте ещё раз.'
        return
      }
    }

    if (!store.order) {
      return
    }
    await router.push({ name: 'order-checkout', params: { orderId: store.order.id } })
  } finally {
    isSubmitting.value = false
  }
}

/** MissingPhotosModal's own "Продолжить" — only shown once every slot it tracks is filled, so
 * re-running `finish()` here just falls through its now-satisfied photo check onto the rest. */
function continueAfterPhotosFilled(): void {
  missingPhotosModalOpen.value = false
  void finish()
}

function continueDespiteOverflow(): void {
  overflowDialogOpen.value = false
  overflowAcknowledged.value = true
  void finish()
}

onMounted(() => {
  void load()
  void store.refreshAiUsage()

  document.fonts.addEventListener('loadingdone', bumpFontLoadEpoch)
  void document.fonts.ready.then(bumpFontLoadEpoch)
})

onBeforeUnmount(() => {
  document.fonts.removeEventListener('loadingdone', bumpFontLoadEpoch)
})
</script>

<style scoped lang="scss">
.journal-review-page__loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $spacing-4;
  min-height: 100vh;
  color: $text-secondary;
  text-align: center;
}

.journal-review-page {
  display: flex;
  flex-direction: column;
  background-color: $bg-elevated;
  // One viewport, book included: the journal is height-bound (`fit-height` on QuestionnaireBook)
  // and on mobile page mode enlarges into whatever vertical room is left under the title. A
  // scrolling page would leave that room unused and the spread at its small width-driven size.
  // 100vh first, then 100dvh — the latter tracks the visible screen when the mobile URL bar shows.
  min-height: 0;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;

  // Same light grey as the desktop page. The shared rule above is white, and on a phone that
  // white fills the whole screen; desktop reads as $bg-primary (the app surface behind the book).
  @include mobile-only {
    background-color: $bg-primary;
  }

  @include tablet-only {
    background-color: $bg-primary;
  }
}

.journal-review-page__topbar {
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

.journal-review-page__topbar-inner {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  @include page-container;
}

.journal-review-page__brand {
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

.journal-review-page__steps-label {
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

.journal-review-page__steps-current {
  font-weight: $font-weight-semibold;
  color: $text-primary;
}

.journal-review-page__steps-sep {
  margin-inline: 2px;
}

// ── Mobile stepper — same as QuestionnairePage.vue's own .questionnaire-page__stepper — desktop
// keeps the thin "4/5" text in the topbar instead. ─────────────────────────────────────────────
.journal-review-page__stepper {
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

.journal-review-page__stepper-item {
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
.journal-review-page__stepper-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  width: 100%;
  border: none;
  background: none;
  padding: 0;
  cursor: pointer;

  &:hover .journal-review-page__stepper-node {
    transform: scale(1.1);
  }
}

.journal-review-page__stepper-node {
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

  .journal-review-page__stepper-item--done & {
    border-color: $accent;
    background: $accent;
    color: $white;
  }

  // Reachable (ahead, but its own content is already ready) gets the same accent outline as
  // active — not the filled/checkmarked --done treatment, since the step hasn't actually been
  // visited yet, just unlocked.
  .journal-review-page__stepper-item--active &,
  .journal-review-page__stepper-item--reachable & {
    border-color: $accent;
    color: $accent;
  }

  @include tablet-stepper-node;
  @include tablet-landscape-stepper-node;
}

.journal-review-page__stepper-label {
  font-size: 9px;
  color: $text-muted;
  text-align: center;
  white-space: nowrap;

  .journal-review-page__stepper-item--active & {
    color: $text-primary;
    font-weight: $font-weight-semibold;
  }

  .journal-review-page__stepper-item--done & {
    color: $text-secondary;
  }

  @include tablet-stepper-label;
  @include tablet-landscape-stepper-label;
}

.journal-review-page__main {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  overflow: hidden;
  padding-block: $spacing-8;

  @include mobile-only {
    padding-block: $spacing-6 $spacing-3;
  }
}

.journal-review-page__container {
  @include page-container;
  max-width: 900px;
  margin-inline: auto;
  width: 100%;

  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;

  @include mobile-only {
    padding-inline: $spacing-2;
  }
}

.journal-review-page__intro {
  flex-shrink: 0;
  margin-bottom: $spacing-12;
  text-align: center;

  @include mobile-only {
    margin-bottom: $spacing-2;
  }

  @include tablet-up {
    margin-bottom: $spacing-6;
  }
}

// Superseded by .journal-review-page__stepper on mobile — redundant with it once that's shown
// (both say "step 4 of 5"), same reasoning as QuestionnairePage.vue's own eyebrow removal.
.journal-review-page__eyebrow {
  margin: 0 0 $spacing-2;
}

.journal-review-page__title {
  margin: 0 0 $spacing-3;

  // Same treatment as PhotoUploadPage.vue/QuestionnairePage.vue's own title rule — !important
  // because the "text-h2" utility class on the same <h1> otherwise wins on mobile despite this
  // rule compiling after it.
  @include mobile-only {
    font-size: $font-size-h4 !important;
    font-weight: $font-weight-bold !important;
    line-height: 1.15 !important;
    margin-bottom: $spacing-1 !important;
  }

  @include tablet-step-heading;
}

.journal-review-page__subtitle {
  max-width: 480px;
  margin-inline: auto;

  @include mobile-only {
    font-size: $font-size-caption !important;
    line-height: 1.3;
  }

  @include tablet-step-description;
}

.journal-review-page__book-wrap {
  width: 100%;
  flex: 1;
  min-height: 0;
  display: flex;
}

.journal-review-page__actions {
  flex-shrink: 0;
  background: rgba($bg-elevated, 0.96);
  backdrop-filter: blur(12px);
  border-top: 1px solid $border-light;
  padding-block: $spacing-4;

  @include tablet-landscape-actions;

  @include mobile-only {
    background: $bg-primary;
  }
}

.journal-review-page__actions-inner {
  @include page-container;
  max-width: 1360px;
  margin-inline: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3;
}

.journal-review-page__btn-back {
  min-width: 120px;
  letter-spacing: $letter-spacing-button;
  border-color: $border-default !important;
  text-transform: none;
}

.journal-review-page__btn-next {
  min-width: 200px;
  letter-spacing: $letter-spacing-button;
  text-transform: none;
}

.journal-review-page__actions-right {
  display: flex;
  align-items: center;
  gap: $spacing-3;
}

// Deliberately not the theme's `warning` color — see QuestionnairePage.vue's own identical pill.
.journal-review-page__missing-photos-pill {
  display: inline-flex;
  align-items: center;
  gap: $spacing-1;
  padding: $spacing-2 $spacing-3;
  border-radius: 999px;
  background: #fceada;
  color: #c9762f;
  font-size: $font-size-body-sm;
  font-weight: $font-weight-medium;
  white-space: nowrap;

  @include mobile-only {
    padding: 4px $spacing-2;
    font-size: $font-size-caption;

    .v-icon {
      display: none;
    }
  }
}

@include tablet-only {
  .journal-review-page__main {
    padding-block: $spacing-4 $spacing-3;
  }

  .journal-review-page__intro {
    margin-bottom: $spacing-3;
  }

  .journal-review-page__title {
    margin-bottom: $spacing-1 !important;
  }
}

@include tablet-only {
  .journal-review-page__container {
    max-width: none;
    flex-direction: row;
    align-items: stretch;
    gap: $spacing-8;
  }

  .journal-review-page__intro {
    order: 2;
    flex: 0 1 280px;
    margin: 0;
    text-align: left;
    align-self: center;
  }

  .journal-review-page__book-wrap {
    order: 1;
    flex: 1 1 auto;
    min-width: 0;
  }

  .journal-review-page__subtitle {
    margin-inline: 0;
  }
}

@include tablet-landscape {
  .journal-review-page__btn-back,
  .journal-review-page__btn-next {
    height: 44px !important;
    min-height: 44px !important;
  }
}

@include touch-from-tablet {
  .journal-review-page__btn-back,
  .journal-review-page__btn-next,
  .journal-review-page__missing-photos-pill {
    min-height: 44px;
  }

  .journal-review-page__actions {
    padding-bottom: calc(#{$spacing-4} + env(safe-area-inset-bottom, 0px));
  }
}
</style>
