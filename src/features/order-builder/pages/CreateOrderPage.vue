<template>
  <div class="create-order" :class="{ 'create-order--short-catalog': store.magazineTypes.length <= 2 }">

    <!-- ── Top navigation bar ─────────────────────────────────────────────── -->
    <header class="create-order__topbar">
      <div class="create-order__topbar-inner">
        <router-link to="/" class="create-order__brand">Вау, ми!</router-link>

        <ConstructorTopMeta />
      </div>
    </header>

    <!-- Mobile-only stepper — same 5 steps as .create-order__steps-label above, just a fuller
         visual (desktop keeps the thin "1/5" text instead). This page is always step 1 — every
         other step is "ahead", clickable only once its own content is actually ready (see
         `isStepReachable`), e.g. after resuming a draft that already has photos/answers filled in. -->
    <ol class="create-order__stepper" aria-label="Шаг 1 из 5: Журнал">
      <li
        v-for="step in ORDER_STEPS"
        :key="step.step"
        class="create-order__stepper-item"
        :class="{
          'create-order__stepper-item--active': step.step === 1,
          'create-order__stepper-item--reachable': step.step !== 1 && isStepReachable(step.step),
        }"
      >
        <button
          v-if="step.step !== 1 && isStepReachable(step.step)"
          type="button"
          class="create-order__stepper-btn"
          :aria-label="`Перейти к шагу «${step.label}»`"
          @click="goToStep(step.step)"
        >
          <span class="create-order__stepper-node">{{ step.step }}</span>
          <span class="create-order__stepper-label">{{ step.label }}</span>
        </button>
        <template v-else>
          <span class="create-order__stepper-node">{{ step.step }}</span>
          <span class="create-order__stepper-label">{{ step.label }}</span>
        </template>
      </li>
    </ol>

    <!-- ── Main content ───────────────────────────────────────────────────── -->
    <main class="create-order__main">
      <div class="create-order__container">

        <!-- Section heading -->
        <header class="create-order__intro">
          <h1 class="create-order__title text-h2">Выберите журнал</h1>
          <p class="create-order__subtitle text-body-lg text-secondary">
            Нажмите на обложку, чтобы выбрать журнал.
          </p>
        </header>

        <!-- Error state -->
        <div v-if="store.loadError || store.orderError" class="create-order__error">
          <v-alert
            v-if="store.loadError"
            type="error"
            variant="tonal"
            rounded="lg"
            class="mb-6"
          >
            {{ store.loadError }}
            <template #append>
              <v-btn
                variant="text"
                size="small"
                :loading="store.isLoadingTypes"
                @click="store.fetchMagazineTypes"
              >
                Повторить
              </v-btn>
            </template>
          </v-alert>

          <v-alert
            v-if="store.orderError"
            type="error"
            variant="tonal"
            rounded="lg"
            class="mb-6"
          >
            {{ store.orderError }}
          </v-alert>
        </div>

        <!-- Skeleton loader while fetching -->
        <div v-if="store.isLoadingTypes" class="create-order__grid" aria-busy="true">
          <div
            v-for="n in 5"
            :key="n"
            class="create-order__skeleton"
            role="presentation"
          />
        </div>

        <!-- Magazine type grid -->
        <div
          v-else-if="store.magazineTypes.length"
          class="create-order__grid"
          role="radiogroup"
          aria-label="Тип журнала"
        >
          <MagazineTypeCard
            v-for="type in store.magazineTypes"
            :key="type.id"
            :type="type"
            :is-selected="store.selectedMagazineType?.id === type.id"
            @select="store.selectMagazineType"
            @details="detailsType = $event"
          />
        </div>
      </div>
    </main>

    <MagazineTypeDetailsModal
      :open="detailsType !== null"
      :type="detailsType"
      @close="detailsType = null"
      @continue="continueFromDetails"
    />

    <!-- ── Bottom action bar ──────────────────────────────────────────────── -->
    <footer class="create-order__actions">
      <div class="create-order__actions-inner">
        <v-btn
          variant="outlined"
          size="large"
          color="primary"
          class="create-order__btn-back"
          :to="{ path: '/' }"
        >
          Назад
        </v-btn>

        <v-btn
          color="primary"
          size="large"
          class="create-order__btn-next"
          :disabled="!store.selectedMagazineType || store.isLoadingOrder || checkingDrafts"
          :loading="store.isLoadingOrder"
          @click="handleNext"
        >
          Продолжить
          <v-icon end>mdi-arrow-right</v-icon>
        </v-btn>
      </div>
    </footer>

    <ResumeDraftModal
      :open="resumeModal.open"
      :mode="resumeModal.mode"
      :drafts="resumeModal.drafts"
      :guest-drafts="resumeModal.guestDrafts"
      :can-start-new="canStartNew"
      @continue="onResumeContinue"
      @start-new="onResumeStartNew"
      @close="resumeModal.open = false"
    />

    <JournalDraftLimitModal
      :open="limitModal.open"
      :mode="limitModal.mode"
      :limit="limitModal.limit"
      :kept-in-browser="limitModal.keptInBrowser"
      :guest-drafts="limitGuestDrafts"
      :user-drafts="limitUserDrafts"
      :continuing="navigatingNext"
      :deleting-id="deletingDraftId"
      @close="onLimitClose"
      @sign-in="onLimitSignIn"
      @continue-new="onLimitContinueNew"
      @continue-guest="onLimitContinueGuest"
      @delete-guest="onDeleteGuestDraft"
      @continue-user="onLimitContinueUser"
      @delete-user="onDeleteUserDraft"
    />

    <AuthModal :open="authModalOpen" message="Чтобы хранить больше журналов, войдите в аккаунт" @success="onLimitAuthSuccess" @close="authModalOpen = false" />

    <LoadingModal :model-value="navigatingNext" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import { useAuthStore } from '@/stores/auth.store'
import AuthModal from '@/components/auth/AuthModal.vue'
import { ordersApi } from '../api/orders.api'
import type { OrderSummary } from '../types/order.types'
import { readLocalDraft, readLocalDrafts, removeLocalDraft, type StoredLocalDraft } from '../utils/local-draft-storage.util'
import {
  listOpenDraftOrders,
  DEFAULT_MAX_JOURNAL_DRAFTS_GUEST,
  DEFAULT_MAX_JOURNAL_DRAFTS_USER,
  isJournalDraftLimitError,
  readJournalDraftLimits,
  type JournalDraftLimits,
} from '../utils/journal-draft-limit.util'
import { resolveResumeRoute, resumeOrder } from '../utils/resume-order.util'
import { hasMissingCustomerPhotos } from '../utils/missing-photos.util'
import { useOrderBuilderStore } from '../stores/order-builder.store'
import ConstructorTopMeta from '../components/ConstructorTopMeta.vue'
import JournalDraftLimitModal from '../components/JournalDraftLimitModal.vue'
import MagazineTypeCard from '../components/MagazineTypeCard.vue'
import MagazineTypeDetailsModal from '../components/MagazineTypeDetailsModal.vue'
import type { MagazineType } from '../types/magazine-type'
import ResumeDraftModal from '../components/ResumeDraftModal.vue'
import LoadingModal from '@/components/ui/LoadingModal.vue'

const store = useOrderBuilderStore()
const authStore = useAuthStore()
const router = useRouter()

// Mobile stepper labels — same list/pattern as PhotoUploadPage.vue's own ORDER_STEPS (see its doc
// comment); duplicated per page rather than shared since each page is always exactly one fixed step.
const ORDER_STEPS = [
  { step: 1, label: 'Журнал' },
  { step: 2, label: 'Фото' },
  { step: 3, label: 'Анкета' },
  { step: 4, label: 'Проверка' },
  { step: 5, label: 'Оплата' },
]

// Whether every photo slot in the journal is filled — the same check PhotoUploadPage.vue's own
// "Продолжить" uses, reused here (and on every later step's own stepper) to decide whether the
// mobile stepper's Анкета step is safe to jump to directly, without visiting Фото first.
const photosComplete = computed(() => {
  const pages = store.order?.journalPages ?? []
  return pages.length > 0 && !hasMissingCustomerPhotos(pages)
})

// Whether every required placeholder in the journal (photo AND text/AI-text) is filled — the same
// client-side check `getSubmitValidationError` runs before checkout, reused here to decide whether
// the mobile stepper's Проверка/Оплата steps are safe to jump to directly.
const contentComplete = computed(() => store.order != null && store.getSubmitValidationError() === null)

/** Gates the mobile stepper's click-to-jump for a step AHEAD of the one this page is on (backward
 * jumps are always allowed elsewhere — this page has none, since it's always step 1) — a step
 * only becomes clickable once its own prerequisite content actually exists, so jumping ahead can
 * never land on a broken/empty page. */
function isStepReachable(step: number): boolean {
  if (step === 2) {
    return store.order != null
  }
  if (step === 3) {
    return photosComplete.value
  }
  if (step === 4 || step === 5) {
    return photosComplete.value && contentComplete.value
  }
  return false
}

function goToStep(step: number): void {
  if (step === 2 && store.order) {
    void router.push({ name: 'order-photo-upload', params: { orderId: store.order.id } })
  } else if (step === 3 && store.order) {
    void router.push({ name: 'order-questionnaire', params: { orderId: store.order.id } })
  } else if (step === 4 && store.order) {
    void router.push({ name: 'order-review', params: { orderId: store.order.id } })
  } else if (step === 5 && store.order) {
    void router.push({ name: 'order-checkout', params: { orderId: store.order.id } })
  }
}

const checkingDrafts = ref(true)
const detailsType = ref<MagazineType | null>(null)

function continueFromDetails(): void {
  if (!detailsType.value) return
  store.selectMagazineType(detailsType.value)
  detailsType.value = null
  void handleNext()
}

/** Set only by «Начать новый». The footer «Продолжить» then creates another journal.
 * Without this flag, that button reopens the journal already started for the selected type. */
const startingNew = ref(false)
const resumeModal = reactive<{
  open: boolean
  mode: 'authenticated' | 'guest'
  drafts: OrderSummary[]
  guestDrafts: StoredLocalDraft[]
}>({
  open: false,
  mode: 'authenticated',
  drafts: [],
  guestDrafts: [],
})

onMounted(async () => {
  store.orderError = null
  store.fetchMagazineTypes()
  await loadJournalLimits()
  await checkForDrafts()
})

const journalLimits = ref<JournalDraftLimits>({
  guest: DEFAULT_MAX_JOURNAL_DRAFTS_GUEST,
  user: DEFAULT_MAX_JOURNAL_DRAFTS_USER,
})

const limitModal = reactive({
  open: false,
  mode: 'guest' as 'guest' | 'user',
  limit: DEFAULT_MAX_JOURNAL_DRAFTS_GUEST,
  keptInBrowser: false,
})

const authModalOpen = ref(false)
const limitGuestDrafts = ref<StoredLocalDraft[]>([])
const limitUserDrafts = ref<OrderSummary[]>([])
const deletingDraftId = ref<string | null>(null)

async function loadJournalLimits(): Promise<void> {
  journalLimits.value = await readJournalDraftLimits()
}

function rememberUserDrafts(drafts: OrderSummary[]): void {
  resumeModal.mode = 'authenticated'
  resumeModal.drafts = drafts
  limitUserDrafts.value = drafts
}

/** Opens the shared limit modal. Pass `userDrafts` when the account list was just loaded, so the page does not ask for it again. */
async function openLimitModal(
  mode: 'guest' | 'user',
  keptInBrowser = false,
  userDrafts?: OrderSummary[],
): Promise<void> {
  if (mode === 'guest') {
    limitGuestDrafts.value = readLocalDrafts()
  } else if (userDrafts) {
    rememberUserDrafts(userDrafts)
  } else {
    try {
      rememberUserDrafts(await listOpenDraftOrders())
    } catch {
      limitUserDrafts.value = resumeModal.drafts
    }
  }
  limitModal.mode = mode
  limitModal.limit = mode === 'guest' ? journalLimits.value.guest : journalLimits.value.user
  limitModal.keptInBrowser = keptInBrowser
  limitModal.open = true
}

const canStartNew = computed(() => {
  if (resumeModal.mode === 'guest') {
    return true
  }
  return resumeModal.drafts.length < journalLimits.value.user
})

/** Runs once on mount — offers to resume an in-progress journal instead of always starting fresh.
 * Also adopts a guest's leftover localStorage draft into a real order if the user is already
 * signed in (e.g. they logged in via the header in another tab) — otherwise that draft would keep
 * silently existing without ever surfacing as one of their real "Мои журналы" drafts. */
async function checkForDrafts(): Promise<void> {
  checkingDrafts.value = true

  try {
    const guestDrafts = readLocalDrafts()

    if (authStore.isAuthenticated) {
      let keptInBrowser = false
      if (guestDrafts.length > 0) {
        try {
          const adoption = await store.adoptAllGuestDrafts()
          keptInBrowser = adoption.leftover > 0 && adoption.adopted > 0
        } catch {
          store.orderError =
            'Не удалось перенести начатые журналы в аккаунт. Черновики сохранены в браузере — попробуйте ещё раз.'
        }
      }

      const drafts = await listOpenDraftOrders()
      if (drafts.length >= journalLimits.value.user) {
        await openLimitModal('user', keptInBrowser, drafts)
      } else {
        rememberUserDrafts(drafts)
        if (drafts.length > 0) {
          resumeModal.open = true
        }
      }
    } else if (guestDrafts.length > 0) {
      if (guestDrafts.length >= journalLimits.value.guest) {
        openLimitModal('guest')
      } else {
        resumeModal.mode = 'guest'
        resumeModal.guestDrafts = guestDrafts
        resumeModal.open = true
      }
    }
  } finally {
    checkingDrafts.value = false
  }
}

async function onResumeContinue(orderId?: string): Promise<void> {
  resumeModal.open = false
  store.orderError = null

  try {
    if (resumeModal.mode === 'authenticated' && orderId) {
      await resumeOrder(router, orderId)
    } else if (resumeModal.mode === 'guest' && orderId) {
      const draft = readLocalDraft(orderId)
      if (!draft) {
        store.orderError = 'Не удалось открыть черновик.'
        return
      }
      await openGuestDraft(draft)
    }
  } catch {
    store.orderError = 'Не удалось открыть черновик.'
  }
}

function onResumeStartNew(): void {
  const atLimit =
    resumeModal.mode === 'guest'
      ? readLocalDrafts().length >= journalLimits.value.guest
      : resumeModal.drafts.length >= journalLimits.value.user
  if (atLimit) {
    resumeModal.open = false
    openLimitModal(resumeModal.mode === 'guest' ? 'guest' : 'user')
    return
  }
  void startNewJournal()
}

/** Creates a journal and opens the photo step. Uses the type already chosen on this page, or the first one in the list. */
async function startNewJournal(): Promise<void> {
  if (navigatingNext.value) {
    return
  }

  const magazineType = store.selectedMagazineType ?? store.magazineTypes[0]
  if (!magazineType) {
    return
  }
  if (!store.selectedMagazineType) {
    store.selectMagazineType(magazineType)
  }

  startingNew.value = true
  resumeModal.open = false
  limitModal.open = false
  navigatingNext.value = true
  try {
    await store.startDraft(magazineType.id)
    if (!store.order) {
      return
    }
    await router.push({
      name: 'order-photo-upload',
      params: { orderId: store.order.id },
    })
  } catch (err: unknown) {
    if (isJournalDraftLimitError(err)) {
      openLimitModal(authStore.isAuthenticated ? 'user' : 'guest')
    }
  } finally {
    navigatingNext.value = false
  }
}

function onLimitClose(): void {
  limitModal.open = false
}

function onDeleteGuestDraft(id: string): void {
  try {
    removeLocalDraft(id)
  } catch {
    store.orderError = 'Не удалось удалить черновик.'
    return
  }

  const remaining = readLocalDrafts()
  limitGuestDrafts.value = remaining
  resumeModal.guestDrafts = remaining
}

async function onLimitContinueGuest(id: string): Promise<void> {
  limitModal.open = false
  store.orderError = null
  const draft = readLocalDraft(id)
  if (!draft) {
    store.orderError = 'Не удалось открыть черновик.'
    return
  }
  try {
    await openGuestDraft(draft)
  } catch {
    store.orderError = 'Не удалось открыть черновик.'
  }
}

async function onLimitContinueNew(): Promise<void> {
  const atLimit =
    limitModal.mode === 'guest'
      ? readLocalDrafts().length >= journalLimits.value.guest
      : limitUserDrafts.value.length >= journalLimits.value.user
  if (atLimit) {
    return
  }
  await startNewJournal()
}

async function onLimitContinueUser(id: string): Promise<void> {
  limitModal.open = false
  store.orderError = null
  try {
    await resumeOrder(router, id)
  } catch {
    store.orderError = 'Не удалось открыть черновик.'
  }
}

async function onDeleteUserDraft(id: string): Promise<void> {
  if (deletingDraftId.value) {
    return
  }
  deletingDraftId.value = id
  try {
    await ordersApi.remove(id)
  } catch {
    store.orderError = 'Не удалось удалить черновик.'
    return
  } finally {
    deletingDraftId.value = null
  }

  const remaining = limitUserDrafts.value.filter((draft) => draft.id !== id)
  limitUserDrafts.value = remaining
  resumeModal.drafts = remaining
}

function onLimitSignIn(): void {
  limitModal.open = false
  authModalOpen.value = true
}

async function onLimitAuthSuccess(): Promise<void> {
  authModalOpen.value = false
  await checkForDrafts()
}

async function openGuestDraft(draft: StoredLocalDraft): Promise<void> {
  startingNew.value = false
  await store.restoreLocalDraft(draft)
  const target = store.order ? resolveResumeRoute(store.order) : null
  if (target) {
    await router.push(target)
  }
}

// Covers the whole operation, not just `store.isLoadingOrder` (which the button's own :loading
// already reflects) — that resets to false once startDraft resolves, before the router.push
// (and its async route-chunk load) below even starts, so it alone would let the loading modal
// disappear too early, mid-transition.
const navigatingNext = ref(false)

async function handleNext(): Promise<void> {
  if (!store.selectedMagazineType) {
    return
  }

  store.orderError = null
  const magazineTypeId = store.selectedMagazineType.id

  if (!authStore.isAuthenticated && !startingNew.value) {
    const matches = readLocalDrafts().filter((draft) => draft.magazineTypeId === magazineTypeId)
    if (matches.length === 1) {
      navigatingNext.value = true
      try {
        await openGuestDraft(matches[0])
      } catch {
        store.orderError = 'Не удалось открыть черновик.'
      } finally {
        navigatingNext.value = false
      }
      return
    }
    if (matches.length > 1) {
      if (readLocalDrafts().length >= journalLimits.value.guest) {
        openLimitModal('guest')
      } else {
        resumeModal.mode = 'guest'
        resumeModal.guestDrafts = matches
        resumeModal.open = true
      }
      return
    }
  }

  if (!authStore.isAuthenticated && readLocalDrafts().length >= journalLimits.value.guest) {
    openLimitModal('guest')
    return
  }

  if (authStore.isAuthenticated) {
    try {
      const drafts = await listOpenDraftOrders()
      if (drafts.length >= journalLimits.value.user) {
        await openLimitModal('user', false, drafts)
        return
      }
    } catch {
      // The server still rejects the create when the account is already full.
    }
  }

  navigatingNext.value = true

  try {
    startingNew.value = false
    await store.startDraft(magazineTypeId)

    if (!store.order) {
      return
    }

    await router.push({
      name: 'order-photo-upload',
      params: { orderId: store.order.id },
    })
  } catch (err: unknown) {
    if (isJournalDraftLimitError(err)) {
      openLimitModal(authStore.isAuthenticated ? 'user' : 'guest')
    }
    // orderError is set in the store
  } finally {
    navigatingNext.value = false
  }
}
</script>

<style scoped lang="scss">
// ── Page layout ──────────────────────────────────────────────────────────────
.create-order {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background-color: $bg-primary;
}

// ── Top bar ───────────────────────────────────────────────────────────────────
.create-order__topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  height: 64px;
  background: rgba($bg-primary, 0.92);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid $border-light;

  @include mobile-only {
    height: 44px;
  }

  @include tablet-landscape-topbar;
}

.create-order__topbar-inner {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  @include page-container;
}

.create-order__brand {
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

.create-order__steps-label {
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

.create-order__steps-current {
  font-weight: $font-weight-semibold;
  color: $text-primary;
}

.create-order__steps-sep {
  margin-inline: 2px;
}

// ── Mobile stepper — same as QuestionnairePage.vue's own .questionnaire-page__stepper — desktop
// keeps the thin "1/5" text in the topbar instead. This page is always step 1, so no item ever
// gets a --done state (see the template — that class/check-icon branch is simply omitted here). ──
.create-order__stepper {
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

.create-order__stepper-item {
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
}

// Wraps a reachable step's node+label so it's clickable (see the template) — reset to blend back
// into the item's own layout, since this is purely an interactivity wrapper, not a visual one.
.create-order__stepper-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  width: 100%;
  border: none;
  background: none;
  padding: 0;
  cursor: pointer;

  &:hover .create-order__stepper-node {
    transform: scale(1.1);
  }
}

.create-order__stepper-node {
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

  // Reachable (ahead, but its own content is already ready) gets the same accent outline as
  // active — not the filled/checkmarked --done treatment, since the step hasn't actually been
  // visited yet, just unlocked.
  .create-order__stepper-item--active &,
  .create-order__stepper-item--reachable & {
    border-color: $accent;
    color: $accent;
  }

  @include tablet-stepper-node;
  @include tablet-landscape-stepper-node;
}

.create-order__stepper-label {
  font-size: 9px;
  color: $text-muted;
  text-align: center;
  white-space: nowrap;

  .create-order__stepper-item--active & {
    color: $text-primary;
    font-weight: $font-weight-semibold;
  }

  @include tablet-stepper-label;
  @include tablet-landscape-stepper-label;
}

// ── Main ──────────────────────────────────────────────────────────────────────
.create-order__main {
  flex: 1;
  padding-block: $spacing-12 $spacing-16;

  @include mobile-only {
    padding-top: $spacing-3;
  padding-bottom: calc(104px + env(safe-area-inset-bottom, 0px));
  }

  @include tablet-only {
    padding-top: $spacing-6;
    padding-bottom: calc(104px + env(safe-area-inset-bottom, 0px));
  }
}

.create-order__container {
  @include page-container;
  max-width: 1360px;
  margin-inline: auto;
}

@media (min-width: 1080px) {
  .create-order__main { padding-block: 16px; }

  .create-order--short-catalog {
    .create-order__intro {
      text-align: center;
    }

    .create-order__subtitle {
      margin-inline: auto;
    }

    .create-order__grid {
      justify-content: center;
    }
  }
}

// ── Intro ─────────────────────────────────────────────────────────────────────
.create-order__intro {
  margin-bottom: $spacing-8;

  @media (min-width: 1080px) { margin-bottom: 16px; }

  @include mobile-only {
    margin-bottom: $spacing-4;
  }

  @include tablet-only {
    margin-bottom: $spacing-4;
  }
}

.create-order__title {
  margin-bottom: $spacing-3;

  // Same treatment as PhotoUploadPage.vue/QuestionnairePage.vue's own title rule — !important
  // because the "text-h2" utility class on the same <h1> (44px, unconditional) otherwise wins on
  // mobile despite this rule compiling after it.
  @include mobile-only {
    font-size: $font-size-h4 !important;
    font-weight: $font-weight-bold !important;
    line-height: 1.15 !important;
    margin-bottom: $spacing-1 !important;
  }

  @include tablet-step-heading;

  @include tablet-only {
    margin-bottom: $spacing-2 !important;
  }
}

.create-order__subtitle {
  max-width: 680px;
  margin: 0;

  @include mobile-only {
    font-size: $font-size-caption !important;
    line-height: 1.3;
  }

  @include tablet-step-description;
}

// ── Grid ──────────────────────────────────────────────────────────────────────
.create-order__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: $spacing-3;

  @include tablet-up {
    gap: 20px;
  }

  @include tablet-landscape {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  @media (min-width: 1080px) {
    grid-template-columns: repeat(auto-fit, 268px);
  }
}

// ── Skeleton cards ────────────────────────────────────────────────────────────
.create-order__skeleton {
  border-radius: $radius-md;
  background: $bg-tertiary;
  // 3:4 image + text approximation
  aspect-ratio: 3 / 5.2;
  animation: skeleton-pulse 1.4s ease-in-out infinite;
}

@keyframes skeleton-pulse {
  0%, 100% { opacity: 1; }
  50%       { opacity: 0.55; }
}

// ── Action bar ────────────────────────────────────────────────────────────────
.create-order__actions {
  background: rgba($bg-elevated, 0.96);
  backdrop-filter: blur(12px);
  border-top: 1px solid $border-light;
  padding-block: $spacing-4;

  @include mobile-only {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 10;
    padding-block: $spacing-3;
  }

  @include tablet-only {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 10;
    padding-bottom: calc(#{$spacing-4} + env(safe-area-inset-bottom, 0px));
  }

  @include tablet-landscape-actions;
}

.create-order__actions-inner {
  @include page-container;
  max-width: 1360px;
  margin-inline: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3;
}

.create-order__btn-back {
  min-width: 120px;
  letter-spacing: $letter-spacing-button;
  border-color: $border-default !important;
  text-transform: none;
}

.create-order__btn-next {
  min-width: 180px;
  letter-spacing: $letter-spacing-button;
  text-transform: none;
}

@media (max-width: 359px) {
  .create-order__btn-back, .create-order__btn-next {
    min-width: 0;
    padding-inline: 12px;
  }
}

@include touch-from-tablet {
  .create-order__btn-back,
  .create-order__btn-next {
    min-height: 44px;
  }
}

@include tablet-landscape {
  .create-order__btn-back,
  .create-order__btn-next {
    height: 44px !important;
    min-height: 44px !important;
  }
}
</style>
