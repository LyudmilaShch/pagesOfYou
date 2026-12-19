<template>
  <div v-if="isLoading" class="photo-upload-page__loading">
    <v-progress-circular indeterminate color="primary" />
    <p>Загрузка…</p>
  </div>

  <div v-else-if="loadErrorMessage" class="photo-upload-page__loading">
    <v-icon size="40" color="error">mdi-alert-circle-outline</v-icon>
    <p>{{ loadErrorMessage }}</p>
    <v-btn variant="outlined" :to="{ name: 'create-order' }">Начать заново</v-btn>
  </div>

  <div v-else class="photo-upload-page">

    <!-- ── Top navigation bar — same chrome as Шаг 1/3 (CreateOrderPage.vue/QuestionnairePage.vue) ── -->
    <header class="photo-upload-page__topbar">
      <div class="photo-upload-page__topbar-inner">
        <router-link to="/" class="photo-upload-page__brand">Вау, ми!</router-link>

        <ConstructorTopMeta />
      </div>
    </header>

    <div class="photo-upload-page__step-progress">
      <v-progress-linear :model-value="ORDER_STEP_PROGRESS" color="primary" bg-opacity="0.15" height="3" />
    </div>

    <!-- Mobile-only stepper — same 5 steps as .photo-upload-page__steps-label above, just a fuller
         visual (desktop keeps the thin progress bar instead). This page is always step 2. Step 1
         (journal type) stays locked: the draft already exists, and the type is the journal's
         foundation. Steps ahead are clickable only once `isStepReachable` confirms their own
         prerequisite content actually exists — so jumping ahead can never land on a broken/empty
         page. -->
    <ol class="photo-upload-page__stepper" aria-label="Шаг 2 из 5: Фото">
      <li
        v-for="step in ORDER_STEPS"
        :key="step.step"
        class="photo-upload-page__stepper-item"
        :class="{
          'photo-upload-page__stepper-item--done': step.step < 2,
          'photo-upload-page__stepper-item--active': step.step === 2,
          'photo-upload-page__stepper-item--reachable': step.step > 2 && isStepReachable(step.step),
        }"
      >
        <button
          v-if="isStepperStepClickable(step.step)"
          type="button"
          class="photo-upload-page__stepper-btn"
          :aria-label="`Перейти к шагу «${step.label}»`"
          @click="goToStep(step.step)"
        >
          <span class="photo-upload-page__stepper-node">
            <v-icon v-if="step.step < 2" size="10">mdi-check</v-icon>
            <template v-else>{{ step.step }}</template>
          </span>
          <span class="photo-upload-page__stepper-label">{{ step.label }}</span>
        </button>
        <template v-else>
          <span class="photo-upload-page__stepper-node">
            <v-icon v-if="step.step < 2" size="10">mdi-check</v-icon>
            <template v-else>{{ step.step }}</template>
          </span>
          <span class="photo-upload-page__stepper-label">{{ step.label }}</span>
        </template>
      </li>
    </ol>

    <!-- ── Body: 3D spread book (left) + uploader (right) — same split as the anketa step ────── -->
    <div class="photo-upload-page__body">
      <div ref="bodyInnerRef" class="photo-upload-page__body-inner">
        <!-- Mobile-only: title/subtitle duplicated here so they land ABOVE the book card in the
             column stack — the "real" intro further down (inside main) hides on mobile via CSS,
             see .photo-upload-page__intro. -->
        <header class="photo-upload-page__intro-mobile">
          <p class="photo-upload-page__eyebrow text-caption text-secondary">Шаг 2 из 5 — Фото</p>
          <h1 class="photo-upload-page__title text-h3">Добавьте фотографии в журнал</h1>
          <p class="photo-upload-page__subtitle text-body text-secondary">
            {{ photoUploadIntro(photosToUpload, distributeLabel) }}
          </p>
          <p v-if="store.isLocalDraft" class="photo-upload-page__retention text-caption text-secondary">
            {{ GUEST_RETENTION_NOTE }}
          </p>
        </header>

        <div
          class="photo-upload-page__book-column"
          :class="{
            'photo-upload-page__book-column--spread-view': isSpreadView,
            'photo-upload-page__book-column--page-mode': isTablet && !isSpreadView,
          }"
          aria-label="Развороты журнала"
        >
          <QuestionnaireBook
            ref="bookRef"
            :pages="store.order?.journalPages ?? []"
            :canvas-data-by-page-id="canvasDataByPageId"
            :focus-page-id="focusPageId"
            :focus-element-id="focusElementId"
            :focus-nonce="focusNonce"
            :pulsing-page-ids="pulsingPageIds"
            :fill-by-page-id="EMPTY_FILL_MAP"
            :pending-element-ids="EMPTY_ELEMENT_IDS"
            drop-enabled
            show-structure-controls
            :show-view-toggle="isTablet"
            :hide-nav="isMobileViewport || isTablet"
            :fit-height="isMobileViewport || isTablet"
            :zoom-enabled="true"
            crop-enabled
            pick-enabled
            @drop-photo="handleDropPhoto"
            @crop-photo="openCropEditor"
            @pick-photo="openPhotoPicker"
            @update:viewing="bookViewing = $event"
            @update:spread-view="isSpreadView = $event"
          >
            <!-- Mobile-only — same round prev/next arrows as the reference design, calling into the
                 book's own exposed `flip()` (its built-in nav row is hidden via hide-nav above).
                 Rendered into `nav-overlay` (not a plain sibling here) so they're positioned against
                 the book's own frame specifically, not the whole mobile card (which also includes
                 the "Изменить порядок"/"Добавить 4 страницы" toolbar below the frame) — see that
                 slot's own doc comment in QuestionnaireBook.vue. -->
            <template #nav-overlay>
              <button
                type="button"
                class="photo-upload-page__book-arrow photo-upload-page__book-arrow--prev"
                aria-label="Предыдущая страница"
                :disabled="!bookViewing || bookViewing.index <= 0"
                @click="bookRef?.flip('prev')"
              >
                <v-icon size="18">mdi-chevron-left</v-icon>
              </button>
              <button
                type="button"
                class="photo-upload-page__book-arrow photo-upload-page__book-arrow--next"
                aria-label="Следующая страница"
                :disabled="!bookViewing || bookViewing.index >= bookViewing.total - 1"
                @click="bookRef?.flip('next')"
              >
                <v-icon size="18">mdi-chevron-right</v-icon>
              </button>
            </template>
          </QuestionnaireBook>

          <!-- Outside the book: the toolbar copy sits under the enlarged page and gets clipped
               by this card. Same icon as the review step's nav toggle. -->
          <button
            v-if="isMobileViewport"
            type="button"
            class="photo-upload-page__view-toggle"
            :aria-label="isSpreadView ? 'Показать постранично' : 'Показать разворотом'"
            @click="bookRef?.toggleViewFormat()"
          >
            <v-icon size="16">{{ isSpreadView ? 'mdi-book-open-page-variant-outline' : 'mdi-book-open-outline' }}</v-icon>
          </button>
        </div>

        <main class="photo-upload-page__main">
          <div class="photo-upload-page__main-scroll">
          <div class="photo-upload-page__container">
            <header class="photo-upload-page__intro">
              <p class="photo-upload-page__eyebrow text-caption text-secondary">Шаг 2 из 5 — Фото</p>
              <h1 class="photo-upload-page__title text-h3">Добавьте фотографии в журнал</h1>
              <p class="photo-upload-page__subtitle text-body text-secondary">
                {{ photoUploadIntro(photosToUpload, distributeLabel) }}
              </p>
              <p v-if="store.isLocalDraft" class="photo-upload-page__retention text-caption text-secondary">
                {{ GUEST_RETENTION_NOTE }}
              </p>
            </header>

            <!-- Under the book on a phone and in portrait; in the upload column on landscape. -->
            <div v-if="!bookHintDismissed" class="photo-upload-page__book-hint">
              <span class="photo-upload-page__book-hint-icon" aria-hidden="true">
                <v-icon size="18">mdi-gesture-swipe-horizontal</v-icon>
              </span>
              <p class="photo-upload-page__book-hint-text">
                Перетащите фото из галереи на страницу журнала. Вы также можете листать журнал и
                выбрать другую страницу.
              </p>
              <button
                type="button"
                class="photo-upload-page__book-hint-close"
                aria-label="Закрыть подсказку"
                @click="bookHintDismissed = true"
              >
                <v-icon size="14">mdi-close</v-icon>
              </button>
            </div>

            <div
              class="photo-upload-page__dropzone"
              :class="{ 'photo-upload-page__dropzone--active': isDragActive }"
              role="button"
              tabindex="0"
              @dragover.prevent="isDragActive = true"
              @dragleave.prevent="isDragActive = false"
              @drop.prevent="handleDrop"
              @click="fileInputRef?.click()"
              @keydown.enter="fileInputRef?.click()"
            >
              <input
                ref="fileInputRef"
                type="file"
                :accept="PHOTO_FILE_ACCEPT"
                multiple
                class="photo-upload-page__file-input"
                @change="handleFilesSelected"
                @click.stop
              />
              <span class="photo-upload-page__dropzone-icon">
                <v-progress-circular v-if="uploading" indeterminate size="16" width="2" color="primary" />
                <v-icon v-else size="16">mdi-arrow-up</v-icon>
              </span>
              <p class="photo-upload-page__dropzone-title text-body-sm">Перетащите фото сюда</p>
              <p class="photo-upload-page__dropzone-hint text-body-sm text-secondary">
                или нажмите, чтобы выбрать с устройства
              </p>
            </div>

            <div class="photo-upload-page__place">
              <button type="button" class="photo-upload-page__phone" @click="openPhoneUpload">
                <v-icon size="18">mdi-qrcode</v-icon>
                С телефона
              </button>
              <p class="photo-upload-page__stats">
                <span>{{ photos.length }} фото</span>
                <button
                  v-if="missingPhotoCount > 0"
                  type="button"
                  class="photo-upload-page__stats-gap"
                  @click="openHolesModal('list')"
                >
                  · {{ missingPhotoCount }} не на месте
                </button>
              </p>
              <button
                type="button"
                class="photo-upload-page__distribute"
                :disabled="!canDistribute"
                :aria-busy="distributing"
                @click="distributePhotos"
              >
                <v-progress-circular v-if="distributing" indeterminate size="14" width="2" color="primary" />
                <v-icon v-else size="16">mdi-auto-fix</v-icon>
                {{ distributeLabel }}
              </button>
              <p
                v-if="photos.length && !uploading && !distributing && hasAutoFillSlots && !hasUnusedPhotos"
                class="photo-upload-page__placed"
                role="status"
              >
                <v-icon size="18" aria-hidden="true">mdi-check-circle-outline</v-icon>
                <span>Все фото размещены. Можно добавить ещё.</span>
              </p>
            </div>
            <PhotoUploadErrorList :messages="uploadErrors" />
            <div v-if="photos.length > 0" class="photo-upload-page__grid-header">
              <span class="photo-upload-page__grid-title text-body-sm text-secondary">Загруженные фото</span>
            </div>

            <div v-if="photos.length > 0 || isMobileViewport || isTablet" class="photo-upload-page__grid">
              <button
                type="button"
                class="photo-upload-page__add-tile"
                aria-label="Добавить ещё фото"
                @click="fileInputRef?.click()"
              >
                <v-progress-circular v-if="uploading" indeterminate size="14" width="2" color="primary" />
                <v-icon v-else size="14" color="primary">mdi-plus</v-icon>
                <span class="photo-upload-page__add-tile-label">Добавить ещё фото</span>
              </button>

              <!-- `display:contents` on desktop (see CSS) keeps these thumbs as direct grid items of
                   .photo-upload-page__grid, unchanged from before this wrapper existed — on mobile it
                   becomes the actual scroll container, so only the photos scroll, not the "+" tile
                   above. -->
              <div class="photo-upload-page__thumbs-scroll">
                <div
                  v-for="photo in photos"
                  :key="photo.id"
                  class="photo-upload-page__thumb photo-upload-page__thumb--draggable"
                  :class="{ 'photo-upload-page__thumb--loading': !loadedPhotoIds.has(photo.id) }"
                  draggable="true"
                  @dragstart="handleDragStart($event, photo)"
                  @pointerdown="onPhotoPointerDown($event, photo.url)"
                >
                  <span
                    v-if="!loadedPhotoIds.has(photo.id)"
                    class="photo-upload-page__thumb-shimmer"
                    aria-hidden="true"
                  />
                  <img :src="photo.url" :alt="photo.originalName ?? ''" @load="markPhotoLoaded(photo.id, $event)" />
                  <span v-if="uploadWarningLevel(photo)" class="photo-upload-page__resolution">
                    <PrintResolutionBadge
                      :level="uploadWarningLevel(photo)!"
                      :message="uploadResolutionMessage(uploadWarningLevel(photo)!)"
                    />
                  </span>
                  <button
                    v-if="usageByUrl.get(photo.url)?.length"
                    type="button"
                    class="photo-upload-page__thumb-usage"
                    :class="{ 'photo-upload-page__thumb-usage--multi': (usageByUrl.get(photo.url)?.length ?? 0) > 2 }"
                    :aria-label="`Используется на ${usageByUrl.get(photo.url)?.length} страницах`"
                    @pointerdown.stop
                    @click.stop="handleUsageClick(photo.url)"
                  >
                    <v-icon size="9">mdi-image-multiple</v-icon>
                    {{ usageByUrl.get(photo.url)?.length }}
                  </button>
                  <button
                    type="button"
                    class="photo-upload-page__thumb-remove"
                    aria-label="Удалить фото"
                    @pointerdown.stop
                    @click="removePhoto(photo)"
                  >
                    <v-icon size="10">mdi-close</v-icon>
                  </button>
                </div>
                <div
                  v-for="index in pendingUploadCount"
                  :key="`pending-upload-${index}`"
                  class="photo-upload-page__thumb photo-upload-page__thumb--pending"
                  aria-hidden="true"
                >
                  <span class="photo-upload-page__thumb-shimmer" />
                </div>
              </div>
            </div>

            <PhotoUploadFormatsHint />

          </div>
          </div>
        </main>
      </div>
    </div>

    <!-- ── Bottom action bar — same chrome as Шаг 1/3: moves between order-creation steps ───── -->
    <footer class="photo-upload-page__actions">
      <div class="photo-upload-page__actions-inner">
        <v-btn
          variant="outlined"
          :size="isMobileViewport ? 'default' : 'large'"
          color="primary"
          class="photo-upload-page__btn-back"
          @click="goToPreviousStep"
        >
          Назад
        </v-btn>

        <v-btn
          color="primary"
          :size="isMobileViewport ? 'default' : 'large'"
          class="photo-upload-page__btn-next"
          @click="goToNextStep"
        >
          Продолжить
          <v-icon end>mdi-arrow-right</v-icon>
        </v-btn>
      </div>
    </footer>

    <PhotoTouchDragGhost :drag="photoTouchDrag" />

    <PhotoGalleryPickerDialog
      :open="pickerTarget !== null"
      :scope="galleryScope"
      :cover-hint="pickerIsCover"
      @select="handlePickerSelect"
      @uploaded="handlePickerUploaded"
      @busy="onPickerUploadBusy"
      @close="closePhotoPicker"
    />

    <PhoneUploadQrDialog
      :open="phoneUpload.dialogOpen.value"
      :upload-url="phoneUpload.uploadUrl.value"
      :new-count="phoneUpload.newCount.value"
      :creating="phoneUpload.creating.value"
      :error-message="phoneUpload.errorMessage.value"
      @close="phoneUpload.closeDialog()"
    />

    <v-dialog v-model="usageModalOpen" max-width="420">
      <v-card>
        <v-card-title class="photo-upload-page__usage-modal-title">
          Где используется фото
          <v-btn icon="mdi-close" variant="text" size="small" aria-label="Закрыть" @click="usageModalPhotoUrl = null" />
        </v-card-title>
        <v-card-text>
          <ul class="photo-upload-page__usage-list">
            <li v-for="entry in usageModalEntries" :key="entry.elementId">
              <button type="button" class="photo-upload-page__usage-item" @click="goToUsage(entry)">
                {{ entry.pageLabel }}
                <v-icon size="16">mdi-chevron-right</v-icon>
              </button>
            </li>
          </ul>
        </v-card-text>
      </v-card>
    </v-dialog>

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

    <IncompletePhotosModal
      :open="incompletePhotosModalOpen"
      :pages="missingPhotoPages"
      :variant="holesModalMode === 'next' ? 'continue' : 'notice'"
      @close="incompletePhotosModalOpen = false"
      @select="goToMissingPage"
      @later="continueWithoutPhotos"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useViewport } from '@/composables/useViewport'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'

import { isPhotoElement, type PhotoFitMode } from '@/modules/editor/models'
import { A4_PAGE_HEIGHT, A4_PAGE_WIDTH } from '@/modules/editor/constants/page.constants'
import { flattenTree } from '@/modules/editor/utils/element-tree.util'
import { getImageDimensions } from '@/shared/utils/image-dimensions.util'
import { PHOTO_FILE_ACCEPT } from '@/shared/constants/photo-upload.constants'
import { runPhotoUploads } from '@/shared/utils/photo-upload-error.util'
import { computePhotoPageVisibleArea, type PhotoCropState } from '@/modules/editor/utils/photo-crop.util'
import { photoGalleryApi, type GalleryPhoto } from '../api/photo-gallery.api'
import ConstructorTopMeta from '../components/ConstructorTopMeta.vue'
import { useOrderBuilderStore } from '../stores/order-builder.store'
import { ensureOrderForRoute } from '../utils/ensure-order-for-route.util'
import { getGalleryScope } from '../utils/photo-gallery-scope.util'
import { getJournalPageDisplayName } from '../utils/journal-structure.util'
import {
  photoFacts,
  countEmptyPhotoSlots,
  countPhotosToUpload,
  hasMissingCustomerPhotos,
  presentCustomerPages,
  collectPhotoSlotPreview,
} from '../utils/missing-photos.util'
import { canAutoPlaceCustomerPhoto } from '../utils/photo-slot-rules.util'
import { applyAutoFillToJournalPages, unusedGalleryPhotos } from '../utils/auto-fill-photos.util'
import QuestionnaireBook from '../components/questionnaire/QuestionnaireBook.vue'
import PhotoTouchDragGhost from '../components/PhotoTouchDragGhost.vue'
import { usePhotoTouchDrag } from '../composables/use-photo-touch-drag'
import { photoUploadIntro } from '../utils/photo-upload-copy.util'
import { GUEST_RETENTION_NOTE } from '../constants/retention-copy'
import { prependUniqueById } from '../utils/gallery-list.util'
import PhoneUploadQrDialog from '../components/PhoneUploadQrDialog.vue'
import PhotoUploadFormatsHint from '../components/PhotoUploadFormatsHint.vue'
import PhotoUploadErrorList from '../components/PhotoUploadErrorList.vue'
import { usePhonePhotoUpload } from '../composables/use-phone-photo-upload'
import PhotoGalleryPickerDialog from '../components/PhotoGalleryPickerDialog.vue'
import PhotoCropModal from '../components/PhotoCropModal.vue'
import IncompletePhotosModal from '../components/IncompletePhotosModal.vue'
import { preferredEmptySlotElementId } from '../utils/spread-half.util'
import PrintResolutionBadge from '@/modules/editor/components/PrintResolutionBadge.vue'
import { useUploadResolutionWarning } from '@/modules/editor/composables/use-upload-resolution-warning'
import { uploadResolutionMessage } from '@/modules/editor/utils/print-resolution.util'

// Stable empty instances — QuestionnaireBook has no per-question fill concept on this step (photos
// here aren't bound to a specific spread yet), but its props aren't optional; reusing the SAME
// empty instance (rather than a fresh literal per render) avoids handing it a "new" Map on every
// re-render, which would otherwise needlessly invalidate anything memoized off it.
const EMPTY_FILL_MAP: Map<string, { answered: number; total: number }> = new Map()
const EMPTY_ELEMENT_IDS: Set<string> = new Set()
const { onImageLoad, uploadWarningLevel } = useUploadResolutionWarning()

// This is Шаг 2 of 5 — same hardcoded step number as .photo-upload-page__steps-label below.
const ORDER_STEP_PROGRESS = (2 / 5) * 100

// Mobile stepper labels — mirrors the other 4 order-creation pages' own "Шаг N — ..." eyebrow text
// (CreateOrderPage.vue/QuestionnairePage.vue/JournalReviewPage.vue/CheckoutPage.vue), just listed
// together here since this is the only page that renders all 5 at once.
const ORDER_STEPS = [
  { step: 1, label: 'Журнал' },
  { step: 2, label: 'Фото' },
  { step: 3, label: 'Анкета' },
  { step: 4, label: 'Проверка' },
  { step: 5, label: 'Оплата' },
]

const route = useRoute()
const router = useRouter()
const store = useOrderBuilderStore()

const orderId = computed(() => route.params.orderId as string)
const galleryScope = computed(() => getGalleryScope(store))

const isLoading = ref(true)
const loadErrorMessage = ref<string | null>(null)
const photos = ref<GalleryPhoto[]>([])
const phoneUpload = usePhonePhotoUpload({
  getScope: () => galleryScope.value,
  getPhotos: () => photos.value,
  setPhotos: (next) => {
    photos.value = next
  },
  // New phone photos only join the gallery. Slots are filled by «Распределить автоматически»,
  // or when the customer drags a photo / picks one for a slot.
  onNewPhoto: async () => undefined,
})
const uploading = ref(false)
const uploadTotal = ref(0)
const uploadedCount = ref(0)
const distributing = ref(false)
const loadedPhotoIds = ref(new Set<string>())
const pendingUploadCount = computed(() =>
  uploading.value ? Math.max(uploadTotal.value - uploadedCount.value, 0) : 0,
)
const uploadErrors = ref<string[]>([])
const isDragActive = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
// Dragging a thumb onto a spread (or picking a photo for one slot) is a manual placement.
// Nothing is put into a slot on upload, from the phone, or from the «не на месте» dialog —
// that only happens from «Распределить автоматически». On mobile dragging is always available.
// Same threshold as the `mobile-only` SCSS mixin (`$breakpoint-mobile-max: 767px`).
const { isMobile: isMobileViewport, isTablet } = useViewport()

const missingPhotoPages = computed(() => collectPhotoSlotPreview(store.order?.journalPages ?? []))
const placementFacts = computed(() => photoFacts(store.order?.journalPages ?? []))
const hasAutoFillSlots = computed(() => placementFacts.value.some(canAutoPlaceCustomerPhoto))
const hasUnusedPhotos = computed(() => unusedGalleryPhotos(placementFacts.value, photos.value).length > 0)
const distributeLabel = computed(() => isMobileViewport.value ? 'Авторасстановка' : 'Распределить автоматически')
const canDistribute = computed(() =>
  !distributing.value && !uploading.value && hasAutoFillSlots.value && hasUnusedPhotos.value,
)
const missingPhotoCount = computed(() => countEmptyPhotoSlots(missingPhotoPages.value))
const photosToUpload = computed(() => countPhotosToUpload(store.order?.journalPages ?? []))

// Picking a photo for a specific slot from the gallery — the "+" on an empty slot in the book,
// including the cover.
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

function handlePickerUploaded(photo: GalleryPhoto): void {
  phoneUpload.noteFromDesktop(photo.id)
  photos.value = prependUniqueById(photos.value, photo)
}

function onPickerUploadBusy(active: boolean): void {
  if (active) {
    phoneUpload.holdAutoPlace()
    return
  }
  phoneUpload.releaseAutoPlace()
}

function openPhoneUpload(): void {
  void phoneUpload.openDialog()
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

// The book jumps here (no flip animation) when the user clicks a usage badge/list entry — see
// `handleUsageClick`/`goToUsage`. `pulsingPageIds` briefly highlights the same page, same pattern
// as QuestionnairePage.vue's own post-answer pulse.
const bodyInnerRef = ref<HTMLElement | null>(null)
const focusPageId = ref<string | null>(null)
const focusElementId = ref<string | null>(null)
const focusNonce = ref(0)
const pulsingPageIds = ref<Set<string>>(new Set())
// Mirrors QuestionnaireBook's own built-in nav state — see `hide-nav`/`update:viewing` on its
// usage above; only actually read on mobile (.photo-upload-page__book-hint), but harmless to keep
// updated on desktop too, since the emit fires regardless of `hide-nav`.
const bookViewing = ref<{ index: number; total: number; label: string } | null>(null)
// Drives the mobile-only round prev/next arrows via the book's own exposed `flip()` — see
// .photo-upload-page__book-arrow below.
const bookRef = ref<InstanceType<typeof QuestionnaireBook> | null>(null)
// Mirrors QuestionnaireBook's own mobile view-format toggle — see .photo-upload-page__book-column
// --spread-view below, which shrinks the column back down when there's no page-mode enlargement
// left to use its extra height for.
const isSpreadView = ref(true)
// Lets the visitor close .photo-upload-page__book-hint once they've read it — just for this visit
// (resets on reload), not persisted, since it's a one-line instructional hint, not a setting.
const bookHintDismissed = ref(false)
let pulseTimer: ReturnType<typeof setTimeout> | null = null

function revealJournal(): void {
  if (!isMobileViewport.value) {
    return
  }
  nextTick(() => {
    bodyInnerRef.value?.scrollTo({ top: 0, behavior: 'smooth' })
  })
}

function jumpTo(journalPageId: string, elementId?: string | null): void {
  focusElementId.value = elementId ?? null
  focusPageId.value = journalPageId
  focusNonce.value += 1
  revealJournal()
  if (pulseTimer) {
    clearTimeout(pulseTimer)
  }
  pulsingPageIds.value = new Set([journalPageId])
  pulseTimer = setTimeout(() => {
    pulsingPageIds.value = new Set()
  }, 1500)
}

interface PhotoUsage {
  journalPageId: string
  elementId: string
  pageLabel: string
}

// Where each uploaded photo's URL is currently placed across the journal — a photo already used
// once elsewhere can still be picked again (nothing stops that), so this tracks every placement,
// not just the first.
const usageByUrl = computed<Map<string, PhotoUsage[]>>(() => {
  const map = new Map<string, PhotoUsage[]>()
  const pages = store.order?.journalPages ?? []
  let spreadIndex = 0

  for (const page of pages) {
    if (page.slotType === 'SPREAD') {
      spreadIndex += 1
    }
    const pageLabel = getJournalPageDisplayName(page, spreadIndex)

    for (const value of page.placeholderValues) {
      const url = value.jsonValue?.url
      if (value.valueType !== 'PHOTO' || !url) {
        continue
      }
      const entry: PhotoUsage = { journalPageId: page.id, elementId: value.elementId, pageLabel }
      const list = map.get(url)
      if (list) {
        list.push(entry)
      } else {
        map.set(url, [entry])
      }
    }
  }
  return map
})

const usageModalPhotoUrl = ref<string | null>(null)
const usageModalOpen = computed({
  get: () => usageModalPhotoUrl.value !== null,
  set: (value: boolean) => {
    if (!value) {
      usageModalPhotoUrl.value = null
    }
  },
})
const usageModalEntries = computed<PhotoUsage[]>(
  () => (usageModalPhotoUrl.value ? usageByUrl.value.get(usageModalPhotoUrl.value) : undefined) ?? [],
)

/** One use — jump straight there. More than one (whether or not the badge is showing as "red") —
 * there's no single obvious destination, so open the list instead. */
function handleUsageClick(url: string): void {
  const usage = usageByUrl.value.get(url) ?? []
  if (usage.length === 1) {
    jumpTo(usage[0].journalPageId, usage[0].elementId)
    return
  }
  if (usage.length > 1) {
    usageModalPhotoUrl.value = url
  }
}

function goToUsage(entry: PhotoUsage): void {
  jumpTo(entry.journalPageId, entry.elementId)
  usageModalPhotoUrl.value = null
}

// Same base-layer materialization QuestionnairePage.vue uses for the book preview — no live
// overlay needed here, since nothing on this page edits any placeholder value.
const canvasDataByPageId = computed(() => presentCustomerPages(store.order?.journalPages ?? []))

/** A guest `local-*` URL is restored from localStorage after a reload. A real order is fetched
 * from the server. */
async function ensureOrderLoaded(): Promise<void> {
  await ensureOrderForRoute(orderId.value, store)
}

let pendingFocusPageId: string | null = null

async function load(): Promise<void> {
  isLoading.value = true
  loadErrorMessage.value = null

  try {
    await ensureOrderLoaded()
    if (!store.order) {
      throw new Error('Заказ не найден.')
    }
    photos.value = await photoGalleryApi.list(galleryScope.value)
    phoneUpload.noteAll(photos.value)
    phoneUpload.restore()
    pendingFocusPageId = readFocusPageFromNavigation()
  } catch (err: unknown) {
    loadErrorMessage.value = err instanceof Error ? err.message : 'Не удалось загрузить страницу.'
  } finally {
    isLoading.value = false
  }

  if (pendingFocusPageId) {
    const pageId = pendingFocusPageId
    pendingFocusPageId = null
    await nextTick()
    const slotIds =
      missingPhotoPages.value.find((page) => page.journalPageId === pageId)?.slots.map((slot) => slot.elementId) ??
      []
    jumpTo(pageId, preferredEmptySlotElementId(canvasDataByPageId.value.get(pageId), slotIds))
  }
}

function readFocusPageFromNavigation(): string | null {
  const pageId = history.state?.focusJournalPageId
  if (typeof pageId !== 'string') {
    return null
  }
  const nextState = { ...history.state }
  delete nextState.focusJournalPageId
  history.replaceState(nextState, '')
  return pageId
}

function markPhotoLoaded(id: string, event: Event): void {
  onImageLoad(id, event)
  if (loadedPhotoIds.value.has(id)) {
    return
  }
  const next = new Set(loadedPhotoIds.value)
  next.add(id)
  loadedPhotoIds.value = next
}

async function distributePhotos(): Promise<void> {
  if (!store.order || !canDistribute.value) {
    return
  }

  distributing.value = true
  try {
    const result = applyAutoFillToJournalPages(store.order.journalPages, photos.value)
    for (const changed of result.changedPages) {
      await store.savePlaceholders(
        changed.journalPageId,
        [...changed.assignments.entries()].map(([elementId, url]) => ({
          elementId,
          valueType: 'PHOTO' as const,
          jsonValue: { url },
        })),
      )
    }
  } catch {
    uploadErrors.value = [...uploadErrors.value, 'Не удалось распределить фото.']
  } finally {
    distributing.value = false
  }
}

async function uploadFiles(files: File[]): Promise<void> {
  if (files.length === 0) {
    return
  }

  uploading.value = true
  uploadTotal.value = files.length
  uploadedCount.value = 0
  uploadErrors.value = []
  phoneUpload.holdAutoPlace()
  try {
    uploadErrors.value = await runPhotoUploads(files, async (file) => {
      try {
        const dimensions = await getImageDimensions(file).catch(() => undefined)
        const uploaded = await photoGalleryApi.upload(galleryScope.value, file, dimensions)
        phoneUpload.noteFromDesktop(uploaded.id)
        photos.value = prependUniqueById(photos.value, uploaded)
      } finally {
        uploadedCount.value += 1
      }
    })
  } finally {
    uploading.value = false
    phoneUpload.releaseAutoPlace()
  }
}

function handleFilesSelected(event: Event): void {
  const input = event.target as HTMLInputElement
  const files = input.files ? Array.from(input.files) : []
  input.value = ''
  void uploadFiles(files)
}

function handleDrop(event: DragEvent): void {
  isDragActive.value = false
  const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : []
  void uploadFiles(files)
}

/** Desktop drag of a gallery thumb. Touch uses `usePhotoTouchDrag` — browsers do not start a
 * native drag from a finger. */
function handleDragStart(event: DragEvent, photo: GalleryPhoto): void {
  if (!event.dataTransfer) {
    return
  }
  event.dataTransfer.setData('text/plain', photo.url)
  event.dataTransfer.effectAllowed = 'copy'
}

async function handleDropPhoto(pageId: string, elementId: string, url: string): Promise<void> {
  try {
    await store.savePlaceholders(pageId, [{ elementId, valueType: 'PHOTO', jsonValue: { url } }])
  } catch {
    // orderError is set in the store; nothing further to do here.
  }
}

const { drag: photoTouchDrag, onPointerDown: onPhotoPointerDown } = usePhotoTouchDrag((target, url) => {
  void handleDropPhoto(target.pageId, target.elementId, url)
})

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

/** The clicked element's CURRENT (materialized) state — box size, fit mode, and whatever crop is
 * already saved on it — comes from the same `canvasDataByPageId`/`journalPages` the book itself
 * renders from, so the crop editor always starts from exactly what's on screen. */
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
  // A full-bleed placeholder's own box can be larger than the page (see JournalSpreadThumbnail's
  // isOversizedLeaf) — only the part inside the page bounds actually ends up visible/printed, so
  // the crop editor highlights (and requires covering) that window, not the box's full size.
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

async function removePhoto(photo: GalleryPhoto): Promise<void> {
  const previous = photos.value
  photos.value = photos.value.filter((item) => item.id !== photo.id)
  try {
    await photoGalleryApi.remove(photo.id, galleryScope.value)
    await store.removePhotoFromJournal(photo.url)
  } catch {
    photos.value = previous
  }
}

function goToPreviousStep(): void {
  void router.push({ name: 'create-order' })
}

/** The mobile stepper's own click-to-jump (see .photo-upload-page__stepper). Step 1 is never
 * clickable: this page only opens once a draft exists, and the journal type is that draft's
 * foundation. The active step isn't clickable either; a later step is, once its content exists. */
// Whether every photo slot in the journal is filled — this page's own "done" condition, reused by
// the mobile stepper (see `isStepReachable`) to decide whether Анкета is safe to jump to directly.
const photosComplete = computed(() => {
  const pages = store.order?.journalPages ?? []
  return pages.length > 0 && !hasMissingCustomerPhotos(pages)
})

// Whether every required placeholder in the journal (photo AND text/AI-text) is filled — the same
// client-side check `getSubmitValidationError` runs before checkout, reused here to decide whether
// Проверка/Оплата are safe to jump to directly.
const contentComplete = computed(() => store.order != null && store.getSubmitValidationError() === null)

/** Gates the mobile stepper's click-to-jump for a step AHEAD of this one — a step only becomes
 * clickable once its own prerequisite content actually exists, so jumping ahead can never land
 * on a broken/empty page. Step 1 is intentionally absent: the journal type can't be revisited. */
function isStepReachable(step: number): boolean {
  if (step === 3) {
    return photosComplete.value
  }
  if (step === 4 || step === 5) {
    return photosComplete.value && contentComplete.value
  }
  return false
}

function isStepperStepClickable(step: number): boolean {
  return step !== 2 && isStepReachable(step)
}

function goToStep(step: number): void {
  if (step === 3) {
    void router.push({ name: 'order-questionnaire', params: { orderId: orderId.value } })
  } else if (step === 4) {
    void router.push({ name: 'order-review', params: { orderId: orderId.value } })
  } else if (step === 5) {
    void router.push({ name: 'order-checkout', params: { orderId: orderId.value } })
  }
}

const incompletePhotosModalOpen = ref(false)
/** `list` is the counter click (no deferral). `next` is «Продолжить», which can still postpone. */
const holesModalMode = ref<'list' | 'next'>('list')

function openHolesModal(mode: 'list' | 'next'): void {
  holesModalMode.value = mode
  incompletePhotosModalOpen.value = true
}

function goToMissingPage(journalPageId: string): void {
  incompletePhotosModalOpen.value = false
  const slotIds =
    missingPhotoPages.value.find((page) => page.journalPageId === journalPageId)?.slots.map((slot) => slot.elementId) ??
    []
  jumpTo(journalPageId, preferredEmptySlotElementId(canvasDataByPageId.value.get(journalPageId), slotIds))
}

function goToNextStep(): void {
  if (missingPhotoPages.value.length > 0) {
    openHolesModal('next')
    return
  }
  void router.push({ name: 'order-questionnaire', params: { orderId: orderId.value } })
}

/** "Загружу позже" — the anketa step still gates on this via its own `finish()` check (see
 * QuestionnairePage.vue/MissingPhotosModal.vue), so leaving photos incomplete here is a deferral,
 * not a way to skip filling them entirely. */
function continueWithoutPhotos(): void {
  incompletePhotosModalOpen.value = false
  void router.push({ name: 'order-questionnaire', params: { orderId: orderId.value } })
}

onBeforeRouteLeave(() => {
  void phoneUpload.revoke()
})

onMounted(() => {
  void load()
})

onBeforeUnmount(() => {
  if (pulseTimer) {
    clearTimeout(pulseTimer)
  }
})
</script>

<style scoped lang="scss">
.photo-upload-page__loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $spacing-4;
  min-height: calc(100vh - 64px);
  color: $text-secondary;
  text-align: center;
}

.photo-upload-page {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background-color: $bg-elevated;
}

// ── Top bar — copied from QuestionnairePage.vue's .questionnaire-page__topbar ────────────────
.photo-upload-page__topbar {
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

.photo-upload-page__topbar-inner {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  @include page-container;
}

// Overall progress through the 5-step order-creation flow (not this step's own photo-fill
// progress — see .photo-upload-page__progress further down for that).
.photo-upload-page__step-progress {
  flex-shrink: 0;

  // Superseded by .photo-upload-page__stepper below on mobile.
  @include mobile-only {
    display: none;
  }

  @include tablet-only {
    display: none;
  }
}

// ── Mobile stepper — desktop keeps the thin .photo-upload-page__step-progress bar instead ──────
.photo-upload-page__stepper {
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

.photo-upload-page__stepper-item {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;

  // Connecting line to the NEXT item, through the middle of the row of nodes — drawn on every
  // item except the last, sitting behind the node circles (z-index below).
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
.photo-upload-page__stepper-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  width: 100%;
  border: none;
  background: none;
  padding: 0;
  cursor: pointer;

  &:hover .photo-upload-page__stepper-node {
    transform: scale(1.1);
  }
}

.photo-upload-page__stepper-node {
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

  .photo-upload-page__stepper-item--done & {
    border-color: $accent;
    background: $accent;
    color: $white;
  }

  // Reachable (ahead, but its own content is already ready) gets the same accent outline as
  // active — not the filled/checkmarked --done treatment, since the step hasn't actually been
  // visited yet, just unlocked.
  .photo-upload-page__stepper-item--active &,
  .photo-upload-page__stepper-item--reachable & {
    border-color: $accent;
    color: $accent;
  }

  @include tablet-stepper-node;
  @include tablet-landscape-stepper-node;
}

.photo-upload-page__stepper-label {
  font-size: 9px;
  color: $text-muted;
  text-align: center;
  white-space: nowrap;

  .photo-upload-page__stepper-item--active & {
    color: $text-primary;
    font-weight: $font-weight-semibold;
  }

  .photo-upload-page__stepper-item--done & {
    color: $text-secondary;
  }

  @include tablet-stepper-label;
  @include tablet-landscape-stepper-label;
}

.photo-upload-page__brand {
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

.photo-upload-page__steps-label {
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

.photo-upload-page__steps-current {
  font-weight: $font-weight-semibold;
  color: $text-primary;
}

.photo-upload-page__steps-sep {
  margin-inline: 2px;
}

// ── Body: 3D book + main — copied from QuestionnairePage.vue's same-named rules ──────────────
.photo-upload-page__body {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow-x: hidden;
}

.photo-upload-page__body-inner {
  @include page-container;
  max-width: 1360px;
  margin-inline: auto;
  width: 100%;
  display: flex;
  align-items: stretch;

  @include mobile-only {
    flex-direction: column;
    align-items: stretch;
    // The book column below now holds a FIXED size (see .photo-upload-page__book-column) instead
    // of shrinking to whatever's left — on a short viewport (small phone, landscape, a keyboard
    // eating screen space, etc.) the column stack no longer fits without the book itself shrinking
    // away to nothing. Scrolling here instead keeps the book at its intended size always; this is
    // the scroll container for the whole mobile column stack (not .photo-upload-page__main-scroll,
    // which only exists for the desktop form column split).
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
  }
}

// Mobile-only duplicate of .photo-upload-page__intro (see the template comment) — lets the
// title/subtitle land above the book card in the column stack without moving the "real" intro
// out of .photo-upload-page__main, which would touch the desktop layout.
.photo-upload-page__intro-mobile {
  display: none;

  @include mobile-only {
    display: block;
    flex-shrink: 0;
    padding-top: $spacing-2;
  }
}

.photo-upload-page__book-column {
  position: relative;
  flex: 0 0 54%;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: $spacing-8;
  background: $bg-primary;
  border-right: 1px solid $border-light;

  &::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    right: 100%;
    width: 100vw;
    background: $bg-primary;
  }

  @include mobile-only {
    // A FIXED height (flex: 0 0 <n>, not 1/min-height:0 any more) — the book must never shrink
    // below its intended size just because a short viewport (small phone, landscape, a keyboard
    // eating screen space…) leaves less room: QuestionnaireBook's `fit-height` mode derives the
    // frame from whatever height it's actually given, so a shrinking column used to mean a
    // shrinking, sometimes near-invisible book. Now the ancestor column
    // (.photo-upload-page__body-inner) scrolls instead when the stack doesn't fit — the book always
    // renders at this same size, tall screens included (max-height's old job — capping otherwise-
    // unbounded flex:1 growth — is now just this fixed number directly).
    //
    // Deliberately bigger than the frame's own natural size (≈292px, frame + the "Изменить
    // порядок"/"Добавить 4 страницы" toolbar row + gaps — see QuestionnaireBook.vue's
    // `show-structure-controls`) would need on its own: on mobile, a real spread binds on WIDTH
    // here (comes out shorter than the column's own height), and QuestionnaireBook's page mode
    // (`currentPageModeScale`) enlarges INTO exactly that leftover vertical room to make the active
    // half of a spread readably big while swiping — with no slack here, there's nothing for it to
    // enlarge into. ~170px of headroom over the frame's own natural size gets it close to its own
    // 1.8x cap; may need retuning against a real device.
    flex: 0 0 460px;
    margin-top: $spacing-4;
    padding: $spacing-3;
    border: none;
    border-radius: 16px;
    // Column, not the desktop row that centers the book: the view-toggle sits in the toolbar
    // under the frame, and centering a book taller than this card was clipping that button away.
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    // QuestionnaireBook's own page-mode clip (`.questionnaire-book__page-mode-layer--clipped`)
    // bounds the enlarged frame to ITS OWN box, which should match this card's inner content area
    // — but this is the actual visual boundary that matters (the rounded pink card itself), so it
    // gets its own belt-and-suspenders clip too rather than relying on that inner one being exactly
    // right in every case.
    overflow: hidden;
    // Paler than $accent-tint (#fbdfe9) — matches the soft blush background behind the book in
    // the reference design more closely than the more saturated shared accent-tint token does.
    background: #fdf0f3;

    &::before {
      display: none;
    }

    :deep(.questionnaire-book) {
      // Fill the card so the toolbar (the spread/page toggle) stays inside the 460px clip
      // instead of being laid out below it.
      flex: 1 1 auto;
      align-self: stretch;
      min-height: 0;
      width: 100%;
      height: 100%;
      max-height: 100%;
    }
  }
}

// Sits on the card itself, above the enlarged spread. The book's own toolbar toggle is clipped
// once the frame fills this fixed-height card, so the photo step draws the same icon here.
.photo-upload-page__view-toggle {
  display: none;

  @include mobile-only {
    position: absolute;
    z-index: 6;
    bottom: $spacing-3;
    left: calc(50% + 58px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border: 1px solid $accent;
    border-radius: 50%;
    background: $white;
    color: $accent-deep;
    cursor: pointer;

    :deep(.v-icon) {
      width: 14px !important;
      height: 14px !important;
      font-size: 14px !important;
    }
  }
}

// Spread view (the visitor manually toggled page mode's enlargement off — see QuestionnaireBook's
// own view-toggle button and `update:spread-view`) has no use for the extra ~170px of headroom
// above — nothing enlarges into it there — so the column shrinks back down to the frame + toolbar's
// own natural size instead of leaving it as dead space. Only takes effect on mobile (this whole
// fixed-size treatment is itself mobile-only — see the rule above).
.photo-upload-page__book-column--spread-view {
  @include mobile-only {
    flex: 0 0 292px;
  }
}

// ── Mobile-only page hint row, right below the book card ────────────────────────────────────
// Replaces QuestionnaireBook's own built-in prev/next + "N из M" row on mobile (see `hide-nav`
// on the <QuestionnaireBook> usage below) with this hand-icon hint + pill counter instead —
// desktop keeps the built-in one, unchanged.
.photo-upload-page__book-hint {
  display: none;

  @include mobile-only {
    position: relative;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: $spacing-2;
    margin-top: $spacing-2;
    // Right padding clears .photo-upload-page__book-hint-close, absolutely positioned into the
    // corner (on request) rather than sitting inline as a fourth item in this row.
    padding: $spacing-2 $spacing-8 $spacing-2 $spacing-2;
    border-radius: $radius-md;
    background: $bg-tertiary;
  }

  @include tablet-only {
    position: relative;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: $spacing-2;
    margin-top: $spacing-3;
    margin-bottom: $spacing-3;
    // The close control is in the row, so the bar grows around it instead of
    // letting a 44px absolute button hang onto the photos.
    padding: $spacing-2;
    border-radius: $radius-md;
    background: $bg-tertiary;
  }
}

.photo-upload-page__book-hint-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: 50%;
  background: $accent-tint;
  color: $accent-deep;
}

.photo-upload-page__book-hint-text {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 10px;
  line-height: 1.35;
  color: $text-secondary;
}

.photo-upload-page__book-hint-close {
  position: absolute;
  top: 4px;
  right: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 50%;
  background: none;
  color: $text-muted;
  cursor: pointer;
  transition: background 150ms ease, color 150ms ease;

  &:hover {
    background: $bg-elevated;
    color: $text-secondary;
  }

  @include tablet-only {
    position: static;
    align-self: center;
    flex-shrink: 0;
  }
}

// ── Mobile-only round prev/next arrows over the book, same as the reference design — desktop
// keeps QuestionnaireBook's own built-in arrows (only hidden on mobile via hide-nav). ───────────
@mixin photo-book-edge-arrow {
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
  transition: opacity 150ms ease;

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
}

.photo-upload-page__book-arrow {
  display: none;

  @include mobile-only {
    @include photo-book-edge-arrow;
  }

  @include tablet-only {
    @include photo-book-edge-arrow;
  }
}

.photo-upload-page__book-arrow--prev {
  @include mobile-only {
    // Negative — straddles the book's own left edge (on request) rather than sitting inset from
    // it, so it reads as attached to the page edge itself instead of floating inside the card.
    left: -6px;
  }

  @include tablet-only {
    left: -6px;
  }
}

.photo-upload-page__book-arrow--next {
  @include mobile-only {
    right: -6px;
  }

  @include tablet-only {
    right: -6px;
  }
}

.photo-upload-page__main {
  position: relative;
  flex: 1;
  min-height: 0;
  background: $bg-elevated;

  // On mobile, .photo-upload-page__body-inner itself scrolls (a single column stack) instead of
  // this having its own inner scroll region next to a fixed book column — flex:1/min-height:0 are
  // row-layout-only sizing, and left in place here would collapse this to zero height.
  @include mobile-only {
    flex: 0 0 auto;
    min-height: auto;

    // The full-bleed trick below only makes sense in the desktop row split (book column | form
    // column, each bleeding into the outer gutter on their own side) — in the mobile column stack
    // there's no "other side" to bleed past, and it was the source of a phantom scrollable area.
    &::after {
      display: none;
    }
  }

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

.photo-upload-page__main-scroll {
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  padding-block: $spacing-8 $spacing-12;
  padding-inline: $spacing-6;

  // .photo-upload-page__body-inner is the scroll container on mobile (see .photo-upload-page__main
  // above) — this just becomes a normal block within it instead of a second, nested scroll region.
  // The bottom action bar is a normal flex row below .photo-upload-page__body (not fixed/overlaid),
  // so this doesn't need a large value to CLEAR it (that was the reasoning for `padding: 0` here
  // before) — but zero still left the content butting straight up against the bar with no breathing
  // room at all, so a modest bottom value stays just for that.
  @include mobile-only {
    height: auto;
    overflow: visible;
    padding: 0 0 $spacing-6;
  }
}

.photo-upload-page__container {
  max-width: 480px;
  margin-inline: auto;
  width: 100%;
}

.photo-upload-page__intro {
  margin-bottom: $spacing-8;

  // Superseded by .photo-upload-page__intro-mobile above the book card — see the template comment.
  @include mobile-only {
    display: none;
  }
}

.photo-upload-page__eyebrow {
  margin: 0 0 $spacing-2;
}

.photo-upload-page__title {
  margin: 0 0 $spacing-3;

  // Shared with the mobile-only duplicate intro above the book card — the desktop instance never
  // sees this (hidden via .photo-upload-page__intro's own mobile-only display:none).
  @include mobile-only {
    margin-bottom: $spacing-1;
    // Bold + $font-size-h4 (24px) — back near the reference design's own title weight/size after
    // 10px (an earlier "40% smaller" request) turned out too small once this rule actually started
    // applying (see the !important note below). !important because the "text-h3" utility class on
    // the same <h1> (Unbounded, 32px, regular weight, unconditional) otherwise wins on mobile
    // despite this rule compiling after it.
    font-size: $font-size-h4 !important;
    font-weight: $font-weight-bold !important;
    line-height: 1.15 !important;
  }

  @include tablet-step-heading;
}

.photo-upload-page__retention {
  max-width: 480px;
  margin: $spacing-2 0 0;
}

.photo-upload-page__subtitle {
  max-width: 480px;
  margin: 0;

  @include mobile-only {
    font-size: $font-size-caption !important;
    line-height: 1.3;
    // No longer clamped to 2 lines (on request — was cutting the description off). The book card
    // below still never scrolls off-screen regardless of how tall this ends up: it's `flex: 1` in
    // a fixed-height column (see .photo-upload-page__book-column), so it just shrinks to absorb
    // whatever space a longer description takes here instead.
  }

  @include tablet-step-description;

  // The 480px cap stopped the sentence short of the tablet row and left an empty
  // band beside it. Let the line use the content width.
  @include tablet-only {
    max-width: none;
  }
}

// ── Dropzone ───────────────────────────────────────────────────────────────────────────────
.photo-upload-page__dropzone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $spacing-2;
  padding: $spacing-6 $spacing-4;
  border: 1.5px dashed $border-default;
  border-radius: $radius-lg;
  background: $bg-tertiary;
  cursor: pointer;
  transition: border-color 150ms ease, background 150ms ease;

  &:hover,
  &--active {
    border-color: $accent;
    background: $accent-tint;
  }

  // Superseded by the "+" tile at the start of the photo row on mobile — see
  // .photo-upload-page__add-tile.
  @include mobile-only {
    display: none;
  }
}

.photo-upload-page__file-input {
  display: none;
}

.photo-upload-page__dropzone-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin-bottom: $spacing-1;
  border-radius: 50%;
  border: 1.5px solid $border-default;
  background: $bg-elevated;
  color: $text-secondary;
}

.photo-upload-page__dropzone-title {
  margin: 0;
  font-weight: $font-weight-semibold;
  color: $text-primary;
}

.photo-upload-page__dropzone-hint {
  margin: 0;
}

// Desktop: «С телефона» and «Распределить автоматически» share one row, the counter sits under them.
// Keep the phone action beside the counter, including while uploads are in progress.
.photo-upload-page__place {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: $spacing-2;
  row-gap: $spacing-3;
  align-items: center;
  margin-top: $spacing-3;
}

.photo-upload-page__phone {
  grid-column: 1;
  grid-row: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: $spacing-2;
  min-width: 0;
  padding: $spacing-3 $spacing-4;
  border: 1px solid $border-default;
  border-radius: $radius-lg;
  background: $bg-elevated;
  color: $text-primary;
  font: inherit;
  font-size: $font-size-body-sm;
  font-weight: $font-weight-semibold;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;

  &:hover {
    border-color: $accent;
    background: $accent-tint;
  }
}

.photo-upload-page__distribute {
  grid-column: 2;
  grid-row: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: $spacing-2;
  padding: $spacing-3 $spacing-4;
  border: 1px solid $accent;
  border-radius: $radius-lg;
  background: $bg-elevated;
  color: $accent;
  font: inherit;
  font-size: $font-size-body-sm;
  font-weight: $font-weight-semibold;
  white-space: nowrap;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;

  &:hover:not(:disabled) {
    border-color: $accent-deep;
    background: $accent-tint;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.photo-upload-page__stats {
  grid-column: 1 / -1;
  grid-row: 2;
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: $spacing-2;
  margin: 0;
  font-size: $font-size-body-sm;
  font-weight: $font-weight-semibold;
  color: $text-primary;
}

.photo-upload-page__placed {
  grid-column: 1 / -1;
  display: flex;
  gap: $spacing-2;
  align-items: flex-start;
  margin: 0;
  font-size: $font-size-body-sm;
  line-height: 1.4;
  color: $text-secondary;

  .v-icon {
    color: $accent-deep;
    margin-top: 1px;
  }
}

@include mobile-only {
  .photo-upload-page__place {
    grid-template-columns: minmax(0, 1fr) auto;
    row-gap: $spacing-1;
    margin-top: $spacing-2;
  }

  .photo-upload-page__phone {
    display: none;
  }

  .photo-upload-page__stats {
    grid-column: 1;
    grid-row: 1;
    min-width: 0;
    gap: 2px $spacing-1;
    font-size: 13px;
  }

  .photo-upload-page__distribute {
    grid-column: 2;
    grid-row: 1;
    gap: $spacing-1;
    min-height: 44px;
    padding: 0 10px;
    font-size: 13px;
    // The visible button is 34px tall, the touch target stays 44px.
    border: 5px solid transparent;
    border-inline-width: 0;
    border-radius: 16px;
    background-clip: padding-box;
    background-color: $accent-tint;
    color: #962950;
    white-space: normal;
    line-height: 1.3;

    &:hover:not(:disabled) {
      background: $accent-tint padding-box;
      border-color: transparent;
    }

    &:active:not(:disabled) {
      background-color: #f8ccdd;
    }
  }

  .photo-upload-page__placed {
    grid-row: 2;
  }
}

.photo-upload-page__stats-gap {
  padding: 0;
  border: none;
  background: none;
  color: $accent;
  font: inherit;
  font-weight: $font-weight-semibold;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}

// ── Uploaded grid ──────────────────────────────────────────────────────────────────────────
.photo-upload-page__grid-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3;
  margin-top: $spacing-4;

  @include mobile-only {
    display: none;
  }
}

.photo-upload-page__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
  gap: $spacing-2;
  margin-top: $spacing-3;

  // On mobile this becomes a row with a fixed "+" tile followed by the scrollable photos (see
  // .photo-upload-page__thumbs-scroll) — only the photos scroll, the "+" tile stays put.
  @include mobile-only {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin-top: 6px;
    padding-top: 6px;
    border-top: 1px solid $border-light;
  }
}

// Mobile-only — first tile in the row, replaces the (hidden) dropzone as the way to add photos.
// Sits OUTSIDE .photo-upload-page__thumbs-scroll so it never scrolls away with the photos.
.photo-upload-page__add-tile {
  display: none;

  @include mobile-only {
    display: flex;
    flex: 0 0 56px;
    width: 56px;
    height: 56px;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    padding: 2px;
    -webkit-appearance: none;
    appearance: none;
    position: relative;
    border: 0;

    // Keep all four edges inside the scroll viewport, including at fractional zoom.
    &::after {
      content: '';
      position: absolute;
      inset: 1px;
      pointer-events: none;
      border: 2px dashed $accent;
    }
    border-radius: 0;
    background: $white;
    cursor: pointer;
    transition: border-color 150ms ease, background 150ms ease;

    &:hover,
    &:active {
      background: $accent-tint;

      &::after {
        border-color: $accent-deep;
      }
    }
  }
}

.photo-upload-page__add-tile-label {
  font-size: 8px;
  line-height: 1.15;
  color: $accent-deep;
  text-align: center;
}

// On desktop this is inert (`display: contents` — its .photo-upload-page__thumb children stay
// direct grid items of .photo-upload-page__grid, same as before this wrapper existed). On mobile
// it becomes the actual horizontally-scrolling area — see item 3 of the mobile spec: scrolling
// browses the uploaded photos only, not the "+" tile beside them.
.photo-upload-page__thumbs-scroll {
  display: contents;

  @include mobile-only {
    display: flex;
    gap: $spacing-3;
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
}

.photo-upload-page__thumb {
  position: relative;
  aspect-ratio: 1;
  border-radius: $radius-md;
  overflow: hidden;
  background: $bg-muted;
  // Desktop: lets a swipe on the thumb keep scrolling the row (dragging there uses HTML5 DnD via
  // @dragstart instead, which doesn't need touch-action at all).
  touch-action: pan-x;

  @include mobile-only {
    flex: 0 0 56px;
    width: 56px;
    height: 56px;
    // The whole thumb starts a touch-drag directly now (on request — see handleThumbPointerDown;
    // there used to be a small dedicated drag-handle icon instead, which is what pan-x above was
    // originally carved out for). `none` is what makes that drag-start reliable — with pan-x here,
    // the browser can commit the gesture to scrolling the row before our own pointer handling gets
    // a chance to preventDefault. Trade-off: swiping a photo no longer scrolls the row — only
    // touching the gaps between thumbs (or the add-tile) does.
    touch-action: none;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  &--draggable {
    cursor: grab;

    &:active {
      cursor: grabbing;
    }
  }

  &--loading img {
    opacity: 0;
  }
}

.photo-upload-page__thumb-shimmer {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, $bg-muted 0%, $bg-elevated 45%, $bg-muted 100%);
  background-size: 200% 100%;
  animation: photo-upload-shimmer 1.15s ease-in-out infinite;
}

@keyframes photo-upload-shimmer {
  0% {
    background-position: 100% 0;
  }
  100% {
    background-position: -100% 0;
  }
}

.photo-upload-page__resolution {
  position: absolute;
  top: 3px;
  left: 3px;
  z-index: 1;
}

.photo-upload-page__thumb-remove {
  position: absolute;
  top: 3px;
  right: 3px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: none;
  background: rgba($black, 0.55);
  color: $white;
  cursor: pointer;
  transition: background 150ms ease;

  &:hover {
    background: rgba($black, 0.75);
  }

  @include mobile-only {
    width: 16px;
    height: 16px;
  }
}

// Shows how many places in the journal already use this photo — click jumps straight there (one
// use) or opens the full list (more than one) — see `handleUsageClick`. Red once it's used more
// than twice, as a nudge that the same photo is getting spread pretty thin across the journal.
.photo-upload-page__thumb-usage {
  position: absolute;
  bottom: 3px;
  left: 3px;
  display: flex;
  align-items: center;
  gap: 2px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  border: none;
  background: rgba($black, 0.6);
  color: $white;
  font-size: 10px;
  font-weight: $font-weight-semibold;
  cursor: pointer;
  transition: background 150ms ease;

  &:hover {
    background: rgba($black, 0.8);
  }

  &--multi {
    background: rgba(#e5484d, 0.9);

    &:hover {
      background: #e5484d;
    }
  }

  @include mobile-only {
    height: 14px;
    padding: 0 4px;
    font-size: 8px;
  }
}

// ── Action bar — copied from QuestionnairePage.vue's .questionnaire-page__actions ────────────
.photo-upload-page__actions {
  position: relative;
  flex-shrink: 0;
  background: rgba($bg-elevated, 0.96);
  backdrop-filter: blur(12px);
  border-top: 1px solid $border-light;
  padding-block: $spacing-4;

  @include mobile-only {
    padding-block: $spacing-2;
  }

  @include tablet-landscape-actions;
}

.photo-upload-page__actions-inner {
  @include page-container;
  max-width: 1360px;
  margin-inline: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3;
}

.photo-upload-page__btn-back {
  min-width: 120px;
  letter-spacing: $letter-spacing-button;
  border-color: $border-default !important;
  text-transform: none;

  @include mobile-only {
    min-width: 96px;
  }
}

.photo-upload-page__btn-next {
  min-width: 180px;
  letter-spacing: $letter-spacing-button;
  text-transform: none;

  @include mobile-only {
    min-width: 140px;
  }
}

// ── Usage modal ────────────────────────────────────────────────────────────────────────────
.photo-upload-page__usage-modal-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.photo-upload-page__usage-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.photo-upload-page__usage-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: $spacing-3 0;
  border: none;
  border-bottom: 1px solid $border-light;
  background: none;
  color: $text-primary;
  font-size: $font-size-body;
  text-align: left;
  cursor: pointer;

  &:hover {
    color: $accent;
  }
}

.photo-upload-page__usage-list li:last-child .photo-upload-page__usage-item {
  border-bottom: none;
}

@include tablet-portrait {
  // Column stack, like the phone: title, a large book, then a compact gallery.
  // Landscape keeps the side-by-side row (journal left, upload right).
  .photo-upload-page__body-inner {
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .photo-upload-page__intro-mobile {
    display: block;
    flex-shrink: 0;
    padding-top: $spacing-2;
  }

  .photo-upload-page__intro {
    display: none;
  }

  .photo-upload-page__book-column {
    flex: 0 0 auto;
    height: min(52dvh, 520px);
    min-height: 380px;
    width: 100%;
    border-right: none;
    border-bottom: 1px solid $border-light;
    padding: $spacing-3 $spacing-4;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;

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

  // Page mode needs the extra height the phone card uses so one page fills the frame
  // and only a sliver of the other half remains.
  .photo-upload-page__book-column--page-mode {
    height: min(68dvh, 640px);
    min-height: 460px;
  }

  .photo-upload-page__main::after {
    display: none;
  }

  .photo-upload-page__main-scroll {
    padding-block: $spacing-3 $spacing-4;
    padding-inline: $spacing-4;
  }

  .photo-upload-page__container {
    max-width: none;
  }
}

// Photo picking is the same compact row in both tablet orientations: a dashed
// add tile and a horizontal strip. The wide dropzone stays on desktop.
@include tablet-only {
  .photo-upload-page__dropzone {
    display: none;
  }

  .photo-upload-page__add-tile {
    display: flex;
    flex: 0 0 72px;
    width: 72px;
    height: 72px;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    padding: 2px;
    appearance: none;
    border: 1.5px dashed $accent;
    background: $white;
    color: $accent-deep;
    cursor: pointer;
  }

  .photo-upload-page__grid {
    display: flex;
    align-items: flex-start;
    gap: $spacing-2;
  }

  .photo-upload-page__thumbs-scroll {
    display: flex;
    gap: $spacing-2;
    flex: 1;
    min-width: 0;
    overflow-x: auto;
  }

  .photo-upload-page__thumb {
    flex: 0 0 72px;
    width: 72px;
    height: 72px;
    touch-action: none;
  }
}

// The phone column is taller than the viewport (fixed book + gallery). Locking the page to
// 100vh left the gallery past the scrollport. Let the document scroll and keep the actions
// stuck to the bottom so the strip can be brought above the bar.
@include mobile-only {
  .photo-upload-page {
    height: auto;
    min-height: 100vh;
    min-height: 100dvh;
    overflow: visible;
  }

  .photo-upload-page__body,
  .photo-upload-page__body-inner {
    flex: none;
    height: auto;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: visible;
  }

  .photo-upload-page__main-scroll {
    padding-bottom: calc(72px + env(safe-area-inset-bottom, 0px));
  }

  .photo-upload-page__actions {
    position: sticky;
    bottom: 0;
    z-index: 10;
    padding-bottom: calc(#{$spacing-2} + env(safe-area-inset-bottom, 0px));
  }
}

@include tablet-landscape {
  // Journal on the left, upload on the right. The drag hint lives in the upload column.
  .photo-upload-page__body-inner {
    display: grid;
    grid-template-columns: minmax(0, 54%) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .photo-upload-page__intro-mobile {
    display: none;
  }

  .photo-upload-page__book-column {
    grid-column: 1;
    grid-row: 1;
    flex: none;
    width: auto;
    height: auto;
    min-height: 0;
    min-width: 0;
    margin: 0;
    padding: $spacing-4;
    border-right: 1px solid $border-light;
    border-bottom: none;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: center;

    :deep(.questionnaire-book) {
      flex: 1 1 auto;
      align-self: stretch;
      width: 100%;
      height: auto;
      min-height: 0;
    }
  }

  .photo-upload-page__main {
    grid-column: 2;
    grid-row: 1;
    min-width: 0;
    min-height: 0;
  }

  .photo-upload-page__container {
    max-width: none;
  }

  .photo-upload-page__btn-back,
  .photo-upload-page__btn-next {
    height: 44px !important;
    min-height: 44px !important;
  }
}

@include touch-from-tablet {
  .photo-upload-page__thumb {
    touch-action: none;
  }

  .photo-upload-page__thumb-remove,
  .photo-upload-page__book-hint-close {
    width: 44px;
    height: 44px;
  }

  .photo-upload-page__btn-back,
  .photo-upload-page__btn-next,
  .photo-upload-page__phone,
  .photo-upload-page__distribute,
  .photo-upload-page__usage-item {
    min-height: 44px;
  }
}

</style>
