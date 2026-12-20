<template>
  <div ref="containerRef" class="spread-thumb" :style="rootStyle">
    <div class="spread-thumb__page" :style="pageStyle">
      <!-- Per-page backgrounds (spreadBackgroundMode: 'per-page') need two independently-clipped
           layers, one per side — a single full-bleed image (the old approach here) always painted
           whichever side actually had a background across BOTH pages. getSpreadBackgroundRenderLayers
           is the same pure geometry the Konva admin canvas already renders through (see
           PageBackgroundLayer.vue/SpreadPageBackgroundLayers.vue), so this now matches it exactly. -->
      <div
        v-for="layer in backgroundLayers"
        :key="layer.key"
        class="spread-thumb__bg-layer"
        :style="backgroundLayerStyle(layer)"
      >
        <img
          v-if="layer.settings.backgroundImageUrl"
          class="spread-thumb__bg"
          :style="backgroundImageStyle(layer)"
          :src="resolveAssetUrl(layer.settings.backgroundImageUrl) ?? layer.settings.backgroundImageUrl"
          alt=""
        />
      </div>

      <div
        v-for="leaf in leaves"
        :key="leaf.id"
        class="spread-thumb__el"
        :class="{
          'spread-thumb__el--actionable': isActionableLeaf(leaf),
          'spread-thumb__el--selected-phrase': selectedPhraseId === leaf.id,
          'spread-thumb__el--active': activeElementId === leaf.id,
          'spread-thumb__el--hovered': hoveredElementId === leaf.id,
          'spread-thumb__el--oversized': isOversizedLeaf(leaf),
          'spread-thumb__el--text-overflow': textIssueMessages?.has(leaf.id),
          'spread-thumb__el--ai-awaiting': awaitingElementIds.has(leaf.id) && !pendingElementIds.has(leaf.id),
        }"
        :data-element-id="leaf.id"
        :data-photo-slot="dropEnabled && isPhotoElement(leaf) ? leaf.id : undefined"
        :style="elementStyle(leaf)"
        @click="handleElementTap(leaf, $event)"
        @mousemove="handleElementMouseMove(leaf, $event)"
        @mouseleave="handleElementMouseLeave(leaf)"
        @dragover.prevent="onSlotDrag($event)"
        @dragleave="dragOverElementId = null"
        @drop.prevent="onSlotDrag($event)"
      >
        <template v-if="isPhotoElement(leaf) && leaf.defaultImageUrl">
          <div class="spread-thumb__photo-clip" :style="photoClipStyle(leaf)">
            <img
              class="spread-thumb__photo"
              :class="{
                'spread-thumb__photo--droppable': dropEnabled,
                'spread-thumb__photo--drag-over': dropEnabled && dragOverElementId === leaf.id,
              }"
              :data-element-id="leaf.id"
              :src="resolveAssetUrl(leaf.defaultImageUrl) ?? leaf.defaultImageUrl"
              :style="photoImageStyle(leaf)"
              alt=""
            />
          </div>
          <template v-for="badge in photoResolutionBadges(leaf)" :key="`${badge.level}-${badge.dpi}`">
            <span
              v-if="badgeFits(badge)"
              class="spread-thumb__resolution"
              :style="{ left: badge.cornerX * scale + 'px', top: badge.cornerY * scale + 'px' }"
            >
              <PrintResolutionBadge :level="badge.level" :message="badge.message" />
            </span>
          </template>
          <div v-if="cropEnabled || pickEnabled" class="spread-thumb__photo-actions" :style="actionsCenterStyle(leaf)">
            <v-tooltip v-if="pickEnabled" location="top" content-class="editor-tooltip--arrow-top">
              <template #activator="{ props: tooltipProps }">
                <button
                  v-bind="tooltipProps"
                  type="button"
                  class="spread-thumb__photo-action-btn"
                  aria-label="Заменить фото"
                  @click.stop="emit('pick-photo', leaf.id)"
                >
                  <v-icon size="14" color="black">mdi-image-refresh-outline</v-icon>
                </button>
              </template>
              {{ photoActionHint || 'Заменить фото' }}
            </v-tooltip>
            <v-tooltip v-if="cropEnabled" location="top" content-class="editor-tooltip--arrow-top">
              <template #activator="{ props: tooltipProps }">
                <button
                  v-bind="tooltipProps"
                  type="button"
                  class="spread-thumb__photo-action-btn"
                  aria-label="Кадрировать фото"
                  @click.stop="emit('crop-photo', leaf.id)"
                >
                  <v-icon size="14" color="black">mdi-crop</v-icon>
                </button>
              </template>
              Кадрировать фото
            </v-tooltip>
          </div>
        </template>
        <div
          v-else-if="isPhotoElement(leaf)"
          class="spread-thumb__photo-empty"
          :class="{
            'spread-thumb__photo-empty--droppable': dropEnabled,
            'spread-thumb__photo-empty--drag-over': dropEnabled && dragOverElementId === leaf.id,
          }"
          :data-element-id="leaf.id"
        >
          <v-tooltip v-if="pickEnabled" location="top" content-class="editor-tooltip--arrow-top">
            <template #activator="{ props: tooltipProps }">
              <button
                v-bind="tooltipProps"
                type="button"
                class="spread-thumb__pick-btn"
                :style="actionsCenterStyle(leaf)"
                aria-label="Выбрать фото"
                @click.stop="emit('pick-photo', leaf.id)"
              >
                <v-icon size="18" color="black">mdi-image-plus</v-icon>
              </button>
            </template>
            {{ photoActionHint || 'Выбрать фото' }}
          </v-tooltip>
        </div>

        <template v-else-if="isTextElement(leaf)">
          <div class="spread-thumb__text">
            <div class="spread-thumb__text-inner" :style="textInnerStyle(leaf)">{{ fittedText(leaf) }}</div>
          </div>
          <!-- A list item that doesn't fit (see ai-text-overflow.util.ts). -->
          <v-tooltip v-if="textIssueMessages?.has(leaf.id)" location="top" content-class="editor-tooltip--arrow-top">
            <template #activator="{ props: tooltipProps }">
              <span v-bind="tooltipProps" class="spread-thumb__overflow-badge" :aria-label="textIssueMessages.get(leaf.id)">
                <v-icon size="12" color="white">mdi-alert</v-icon>
              </span>
            </template>
            {{ textIssueMessages.get(leaf.id) }}
          </v-tooltip>
        </template>

        <div
          v-else-if="isAiTextElement(leaf) && pendingElementIds.has(leaf.id)"
          class="spread-thumb__text-shimmer"
        >
          <p class="spread-thumb__text-shimmer-label" :style="shimmerLabelStyle(leaf)">
            Генерируем текст
            <span class="spread-thumb__text-shimmer-dots" aria-hidden="true">
              <span class="spread-thumb__text-shimmer-dot" />
              <span class="spread-thumb__text-shimmer-dot" />
              <span class="spread-thumb__text-shimmer-dot" />
            </span>
          </p>
          <div class="spread-thumb__text-shimmer-lines">
            <span v-for="n in 3" :key="n" class="spread-thumb__text-shimmer-line" />
          </div>
        </div>
        <template v-else-if="isAiTextElement(leaf)">
          <div class="spread-thumb__text">
            <div class="spread-thumb__text-inner" :style="textInnerStyle(leaf)">{{ fittedText(leaf) }}</div>
          </div>
          <v-tooltip v-if="textIssueMessages?.has(leaf.id)" location="top" content-class="editor-tooltip--arrow-top">
            <template #activator="{ props: tooltipProps }">
              <span v-bind="tooltipProps" class="spread-thumb__overflow-badge" :aria-label="textIssueMessages.get(leaf.id)">
                <v-icon size="12" color="white">mdi-alert</v-icon>
              </span>
            </template>
            {{ textIssueMessages.get(leaf.id) }}
          </v-tooltip>
          <v-tooltip v-else-if="awaitingElementIds.has(leaf.id)" location="top" content-class="editor-tooltip--arrow-top">
            <template #activator="{ props: tooltipProps }">
              <span v-bind="tooltipProps" class="spread-thumb__awaiting-badge" :aria-label="AWAITING_MESSAGE">
                <v-icon size="12" color="white">mdi-creation</v-icon>
              </span>
            </template>
            {{ AWAITING_MESSAGE }}
          </v-tooltip>
        </template>

        <div v-else-if="isTocElement(leaf)" class="spread-thumb__toc" :style="tocContainerStyle(leaf)">
          <div
            v-for="entry in resolveTocEntries(leaf)"
            :key="entry.pageId"
            class="spread-thumb__toc-entry"
            :style="tocEntryStyle(leaf)"
          >
            <span class="spread-thumb__toc-title">{{ entry.title }}</span>
            <span class="spread-thumb__toc-number">{{ entry.pageLabel }}</span>
          </div>
        </div>

        <div v-else-if="isShapeElement(leaf)" class="spread-thumb__shape" :style="shapeStyle(leaf)" />

        <div
          v-if="hasTextActions(leaf)"
          class="spread-thumb__photo-actions"
          :class="{ 'spread-thumb__cover-actions': coverColorEnabled }"
        >
          <v-tooltip v-if="coverColorEnabled" location="top" content-class="editor-tooltip--arrow-top">
            <template #activator="{ props: tooltipProps }">
              <button
                v-bind="tooltipProps"
                type="button"
                class="spread-thumb__photo-action-btn"
                aria-label="Изменить цвет этой надписи"
                aria-haspopup="dialog"
                @pointerdown.stop
                @click.stop="openTextColor(leaf.id)"
              >
                <v-icon size="14" color="black">mdi-palette-outline</v-icon>
              </button>
            </template>
            Изменить цвет текста
          </v-tooltip>
          <template v-if="aiTextEditEnabled && isAiTextElement(leaf)">
            <v-tooltip location="top" content-class="editor-tooltip--arrow-top">
              <template #activator="{ props: tooltipProps }">
                <button
                  v-bind="tooltipProps"
                  type="button"
                  class="spread-thumb__photo-action-btn"
                  aria-label="Изменить текст"
                  @click.stop="emit('edit-ai-text', leaf.id)"
                >
                  <v-icon size="14" color="black">mdi-pencil-outline</v-icon>
                </button>
              </template>
              Изменить текст
            </v-tooltip>
            <v-tooltip location="top" content-class="editor-tooltip--arrow-top">
              <template #activator="{ props: tooltipProps }">
                <!-- A wrapper carries the tooltip: a disabled <button> fires no hover events, and
                     at the limit the tooltip is exactly what explains why it's disabled. -->
                <span v-bind="tooltipProps" class="spread-thumb__action-wrap">
                  <button
                    type="button"
                    class="spread-thumb__photo-action-btn"
                    :disabled="isAiLimitReached"
                    aria-label="Сгенерировать другой вариант"
                    @click.stop="emit('regenerate-ai-text', leaf.id)"
                  >
                    <v-icon size="14" color="black">mdi-refresh</v-icon>
                  </button>
                </span>
              </template>
              <template v-if="isAiLimitReached">
                Лимит перегенераций на сегодня исчерпан — текст можно поправить вручную
              </template>
              <template v-else-if="aiUsage?.isGuest">
                Сгенерировать другой вариант · нужно войти в аккаунт
              </template>
              <template v-else>
                Сгенерировать другой вариант<template v-if="aiUsage"> · осталось сегодня: {{ aiUsage.remaining }}</template>
              </template>
            </v-tooltip>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import type {
  AiTextPlaceholder,
  CanvasData,
  LeafElement,
  PhotoPlaceholder,
  ShapeElement,
  TextPlaceholder,
  TocEntry,
  TocPlaceholder,
} from '../models'
import { isAiTextElement, isPhotoElement, isShapeElement, isTextElement, isTocElement } from '../models'
import { textEffectPreview } from '../utils/text-effect-preview.util'
import { photoTargetInStack } from '@/features/order-builder/utils/photo-touch-drag.util'
import { flattenTree } from '../utils/element-tree.util'
import { ensureCustomFontsLoaded } from '../utils/custom-fonts.util'
import { A4_PAGE_HEIGHT, A4_PAGE_WIDTH } from '../constants/page.constants'
import {
  computePhotoImageLayout,
  computePhotoPageVisibleArea,
  getPhotoCropState,
  resolvePhotoRenderFitMode,
} from '../utils/photo-crop.util'
import {
  getSpreadBackgroundRenderLayers,
  type SpreadBackgroundRenderLayer,
} from '../utils/spread-background.util'
import { resolveAssetUrl } from '@/shared/config/assets'
import { measureKonvaText } from '../utils/text-measure.util'
import { fitParagraphSpacing } from '../utils/text-paragraph-fit.util'
import PrintResolutionBadge from './PrintResolutionBadge.vue'
import {
  buildPhotoResolutionBadge,
  type PhotoResolutionBadge as PhotoResolutionBadgeModel,
} from '../utils/print-resolution.util'

const props = withDefaults(
  defineProps<{
    canvasData: CanvasData
    selectedPhraseId?: string | null
    coverColorEnabled?: boolean
    /** When set, this component sizes its OWN height from its measured width (`width / containerRatio`,
     * via JS) instead of expecting a parent-supplied `height: 100%` box. Needed inside a CSS Grid cell
     * whose column comes from `auto-fill`/`minmax(_, 1fr)`: `aspect-ratio`/`padding-bottom` (both
     * width-dependent-height CSS techniques) size incorrectly there — Grid's implicit `auto` row-track
     * measurement can under-measure them, clipping or overlapping neighbouring cards. A definite,
     * already-resolved pixel height set via JS has no such ambiguity for Grid to get wrong. */
    containerRatio?: number
    /** ai-text-placeholder element ids whose generation is currently in flight (a save request that
     * touches one of their feeding questions hasn't resolved yet — see QuestionnairePage.vue's
     * `pendingAiElementIds`) — shown as a shimmer instead of the (possibly stale) preview text. */
    pendingElementIds?: Set<string>
    /** ai-text-placeholder element ids whose answers are in, but whose text is only written once
     * the customer leaves the questionnaire step — badged so the answer visibly "goes somewhere". */
    awaitingElementIds?: Set<string>
    /** Manual photo-placement mode (see PhotoUploadPage.vue) — every photo-placeholder becomes a
     * drop target, highlighted while a drag is over it, emitting `drop-photo` on release instead
     * of doing anything itself (this component has no store access — the parent owns the save). */
    dropEnabled?: boolean
    /** Shows a small crop button on every filled photo element, emitting `crop-photo` on click
     * instead of doing anything itself — same "no store access" split as `dropEnabled` above. */
    cropEnabled?: boolean
    /** Shows an "add photo" button on every empty photo slot, emitting `pick-photo` on click —
     * same split as `dropEnabled`/`cropEnabled` above. A click-driven alternative to dragging: the
     * parent opens a gallery picker for that specific slot (see PhotoUploadPage.vue). */
    pickEnabled?: boolean
    /** Replaces the default «Выбрать фото» / «Заменить фото» tooltips. The book sets this on the
     * cover only, so the same thumbnail stays generic everywhere else. */
    photoActionHint?: string
    /** Shows "edit text"/"regenerate" buttons on every settled (non-pending) ai-text-placeholder,
     * emitting `edit-ai-text`/`regenerate-ai-text` on click — same split as the photo-action props
     * above. Only QuestionnairePage.vue's book offers this (see order-builder.store.ts's
     * `regenerateAiText`, which needs a real backend order). */
    aiTextEditEnabled?: boolean
    /** ai-text-placeholder id → problem message, for blocks on THIS page whose text runs into
     * something or off the page (see ai-text-overflow.util.ts) — outlined and badged so the
     * customer sees what to shorten. */
    textIssueMessages?: Map<string, string>
    /** Today's AI regeneration allowance — shown on the "regenerate" button's tooltip, which is
     * disabled once a signed-in customer's `remaining` hits 0. A guest has no regenerations: the
     * button stays enabled and the parent answers its click with a sign-in prompt. Unset → no
     * counter, button always enabled. */
    aiUsage?: { remaining: number; isGuest: boolean } | null
    /** Real rows for every toc-placeholder on this page — computed once by the caller from the
     * order's/template's actual page list (see journal-structure.util.ts's `buildTocEntries`),
     * since this component only ever sees ITS OWN page's canvasData, never its siblings. Left
     * unset in contexts with no such list to draw from (template pickers, admin thumbnails),
     * where a generic preview shows instead — see `resolveTocEntries`. */
    tocEntries?: TocEntry[]
    /** Set by QuestionnaireBook.vue when this instance is windowed into one half of a page-flip
     * leaf — a SPREAD/TOC canvas renders at full (both-page) width here, clipped by the parent to
     * just this half (see its own `windowFor`). Action buttons default to centering on an
     * element's own middle, which for an element spanning both halves (e.g. a full-bleed photo)
     * sits exactly on the spine — clipped almost entirely out of view in either half. When set,
     * `photoActionsStyle`/`pickBtnStyle` clamp that center to the visible half instead. Left unset
     * (every other caller — admin previews, the manual-placement grid, etc.) for the original,
     * unclamped centering, since those render the canvas at its own natural, unwindowed width. */
    visibleHalf?: 'left' | 'right'
  }>(),
  {
    pendingElementIds: () => new Set(),
    awaitingElementIds: () => new Set(),
    selectedPhraseId: null,
    containerRatio: undefined,
    photoActionHint: undefined,
    textIssueMessages: undefined,
    aiUsage: undefined,
    tocEntries: undefined,
    visibleHalf: undefined,
    dropEnabled: false,
    cropEnabled: false,
    pickEnabled: false,
    aiTextEditEnabled: false,
  },
)

const emit = defineEmits<{
  'edit-cover-color': [elementId: string]
  'select-phrase': [elementId: string]
  'drop-photo': [elementId: string, url: string]
  'crop-photo': [elementId: string]
  'pick-photo': [elementId: string]
  'edit-ai-text': [elementId: string]
  'regenerate-ai-text': [elementId: string]
}>()

const dragOverElementId = ref<string | null>(null)

const isAiLimitReached = computed(
  () => props.aiUsage != null && !props.aiUsage.isGuest && props.aiUsage.remaining <= 0,
)

const AWAITING_MESSAGE = 'Напишем текст, когда нажмёте «Далее»'

function hasTextActions(leaf: LeafElement): boolean {
  if (props.pendingElementIds.has(leaf.id)) return false
  return (props.coverColorEnabled && (isTextElement(leaf) || isAiTextElement(leaf))) ||
    (props.aiTextEditEnabled && isAiTextElement(leaf))
}

function openTextColor(id: string) {
  activeElementId.value = null
  emit('edit-cover-color', id)
}

function isActionableLeaf(leaf: LeafElement): boolean {
  return (
    (props.selectedPhraseId !== null && (isTextElement(leaf) || isAiTextElement(leaf))) ||
    ((props.cropEnabled || props.pickEnabled) && isPhotoElement(leaf) && !!leaf.defaultImageUrl) ||
    hasTextActions(leaf)
  )
}

/** Whether this leaf's own `.spread-thumb__el` wrapper needs to actually receive pointer events at
 * all — every OTHER kind of leaf (plain text, title/subtitle, shape, toc, an ai-text-placeholder
 * with editing disabled) has no interaction of its own here, so leaving it as a normal (default
 * `auto`) pointer target only gets in the way: templates routinely stack a caption/title directly
 * over a photo, and without this, hovering that caption — even though it visually reads as "the
 * photo" — hit-tests the caption's own (non-interactive) box first and blocks the photo underneath
 * from ever seeing the hover/click at all. A photo ALWAYS needs to receive events regardless of
 * `isActionableLeaf` — an EMPTY slot isn't "actionable" by that check (no `defaultImageUrl` yet)
 * but still needs to catch drag-and-drop and its own pick button. */
function needsPointerEvents(leaf: LeafElement): boolean {
  return isPhotoElement(leaf) || isActionableLeaf(leaf)
}

// On a device with real hover, the crop/replace/edit-text/regenerate buttons reveal via plain
// `:hover` (or, for a full-bleed leaf, the JS-tracked `--hovered` — see `isOversizedLeaf`/the
// `@media (hover: hover)` CSS below) and this stays unused. On touch, there's no hover to reveal
// them with — showing them permanently would clutter the small mobile spread card, so a tap on the
// element toggles them instead (a second tap on the same element hides them again; tapping a
// different one switches to it).
const activeElementId = ref<string | null>(null)

/** Whether a click/tap actually landed within the visible PAGE area (not just somewhere inside
 * this leaf's own — possibly much bigger — box). A full-bleed photo (`leaf.size` legitimately
 * larger than the page, with a negative `leaf.position`, so it visually fills the page edge-to-edge
 * with no gap) is real, intentional template design — but `.spread-thumb__el`'s own hit-testable
 * box is sized to that FULL leaf, while only the portion actually overlapping the page is ever
 * visible (everything past the page edge is meant to be invisible bleed). Ancestor `overflow:
 * hidden` (`.spread-thumb__page`, `.spread-thumb`, `.questionnaire-book__half`/`__frame`) clips the
 * PAINT correctly, but — inside `.questionnaire-book__frame`'s `transform-style: preserve-3d`
 * context specifically — does NOT reliably clip HIT-TESTING the same way, so a click that visually
 * lands on the clipped-away bleed (which looks like empty space, or a different page entirely)
 * still reached this leaf's handler. Checking directly against the page's own rect sidesteps that
 * clipping-context quirk entirely instead of depending on it. */
function isWithinPageBounds(event: MouseEvent): boolean {
  const containerRect = containerRef.value?.getBoundingClientRect()
  if (!containerRect) {
    return false
  }
  const pageLeft = containerRect.left + offsetX.value
  const pageTop = containerRect.top + offsetY.value
  const pageRight = pageLeft + pageWidth.value * scale.value
  const pageBottom = pageTop + pageHeight.value * scale.value
  return (
    event.clientX >= pageLeft &&
    event.clientX <= pageRight &&
    event.clientY >= pageTop &&
    event.clientY <= pageBottom
  )
}

/** Whether this leaf's OWN declared box (independent of the cursor — just `leaf.position`/`leaf.
 * size` vs the page) extends past the page at all — a full-bleed photo, basically. Gates the extra
 * `isWithinPageBounds` checks below to ONLY that rare case: for the overwhelming majority of leaves
 * (fully on-page, no bleed), the wrapper's own hit-testable box already matches what's visually
 * there exactly, so the plain, native `:hover`/click handling is already fully correct there — and
 * more robust than re-deriving the same answer from `getBoundingClientRect` + cursor math on every
 * `mousemove`, which is what caused hovering a perfectly ordinary photo to sometimes NOT reveal its
 * buttons (a rect measured a frame late, a sub-pixel rounding mismatch, etc. — narrow but real
 * failure modes this sidesteps entirely by simply not being in the loop for normal leaves). */
function isOversizedLeaf(leaf: LeafElement): boolean {
  return (
    leaf.position.x < 0 ||
    leaf.position.y < 0 ||
    leaf.position.x + leaf.size.width > pageWidth.value ||
    leaf.position.y + leaf.size.height > pageHeight.value
  )
}

/** The `PhotoCoverArea` for this leaf — same page-bounds intersection PhotoUploadPage.vue/
 * JournalReviewPage.vue compute for PhotoCropModal's `visibleRect` (via the same shared
 * `computePhotoPageVisibleArea`). Must match exactly, or a saved crop (now stored relative to
 * that visible area, not the full oversized box — see photo-crop.util.ts's `PhotoCoverArea`)
 * would render here differently than it looked while cropping. */
function photoCoverArea(leaf: PhotoPlaceholder) {
  return computePhotoPageVisibleArea(leaf.position, leaf.size, pageWidth.value, pageHeight.value)
}

function handleElementTap(leaf: LeafElement, event: MouseEvent): void {
  if (!isActionableLeaf(leaf)) {
    return
  }
  if (isOversizedLeaf(leaf) && !isWithinPageBounds(event)) {
    return
  }
  if (props.selectedPhraseId !== null && (isTextElement(leaf) || isAiTextElement(leaf))) {
    emit('select-phrase', leaf.id)
    return
  }
  // A mouse already reveals the actions on hover. Don't pin them after a click.
  if (
    props.coverColorEnabled &&
    hasTextActions(leaf) &&
    'pointerType' in event &&
    event.pointerType === 'mouse' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  ) return
  activeElementId.value = activeElementId.value === leaf.id ? null : leaf.id
}

// Drives the desktop hover reveal via JS instead of a plain CSS `:hover` (see `.spread-thumb__el--
// hovered` below) — for the same reason `handleElementTap` above checks `isWithinPageBounds` — but
// ONLY for a leaf `isOversizedLeaf` flags; every other (ordinary, fully on-page) leaf keeps using
// plain CSS `:hover` instead, which stays the more robust choice there (see that function's own
// comment). Tracked continuously on `mousemove` (not just `mouseenter`) because the cursor can
// cross from the off-page bleed region into the actually-visible page without ever leaving this
// element's own (oversized) box, which wouldn't re-fire `mouseenter`.
const hoveredElementId = ref<string | null>(null)

function handleElementMouseMove(leaf: LeafElement, event: MouseEvent): void {
  if (!isOversizedLeaf(leaf)) {
    return
  }
  const withinBounds = isActionableLeaf(leaf) && isWithinPageBounds(event)
  if (withinBounds) {
    if (hoveredElementId.value !== leaf.id) {
      hoveredElementId.value = leaf.id
    }
  } else if (hoveredElementId.value === leaf.id) {
    hoveredElementId.value = null
  }
}

function handleElementMouseLeave(leaf: LeafElement): void {
  if (hoveredElementId.value === leaf.id) {
    hoveredElementId.value = null
  }
}

// Closes the tap-revealed actions when the user clicks/taps anywhere outside the active element —
// e.g. elsewhere in the book, or outside it entirely. Runs on the document because it needs to see
// clicks the local @click handlers above don't cover (a different, non-actionable element; outside
// this component altogether). A click on the active element itself (including its own now-visible
// action buttons, which stop propagation) never reaches here with a mismatching id, so it's left
// open; handleElementTap above already updates `activeElementId` before this runs for the same
// click, so switching straight to a different actionable element doesn't get closed either.
function handleDocumentClick(event: MouseEvent): void {
  if (activeElementId.value === null) {
    return
  }
  const target = event.target as HTMLElement | null
  const leafEl = target?.closest('.spread-thumb__el') as HTMLElement | null
  if (leafEl?.dataset.elementId !== activeElementId.value) {
    activeElementId.value = null
  }
}

function onSlotDrag(event: DragEvent): void {
  if (!props.dropEnabled) return
  const stack = document.elementsFromPoint(event.clientX, event.clientY)
    .filter(node => containerRef.value?.contains(node))
  const id = photoTargetInStack(stack)?.elementId
  dragOverElementId.value = event.type === 'dragover' && id ? id : null
  if (event.type !== 'drop' || !id) return
  const url = event.dataTransfer?.getData('text/plain')
  if (url) emit('drop-photo', id, url)
}

const containerRef = ref<HTMLDivElement | null>(null)
const scale = ref(0)
const offsetX = ref(0)
const offsetY = ref(0)
const selfHeight = ref(0)

const rootStyle = computed(() =>
  props.containerRatio ? { height: `${selfHeight.value}px` } : undefined,
)

const pageWidth = computed(() => props.canvasData.pageWidth ?? A4_PAGE_WIDTH)
const pageHeight = computed(() => props.canvasData.pageHeight ?? A4_PAGE_HEIGHT)

/** The container keeps whatever box shape the parent gives it (a uniform grid cell, regardless of
 * whether this page is a tall cover or a wide spread); the page itself is fit inside it letterboxed
 * (like `object-fit: contain`) instead of stretching the container to the page's own aspect ratio —
 * otherwise covers/back covers (portrait) tower over spreads (landscape) in the same grid. */
const pageStyle = computed(() => ({
  position: 'absolute' as const,
  left: `${offsetX.value}px`,
  top: `${offsetY.value}px`,
  width: `${pageWidth.value * scale.value}px`,
  height: `${pageHeight.value * scale.value}px`,
  // Own background color moved to each background layer (see `backgroundLayers`) so per-page
  // mode can paint the left/right halves differently — this is just a neutral base in case a
  // layer's own color is somehow transparent, not the real background anymore.
  backgroundColor: '#FFFFFF',
  overflow: 'hidden' as const,
}))

// Pure geometry, no Konva dependency — the exact same layer split the admin canvas renders
// through (PageBackgroundLayer.vue/SpreadPageBackgroundLayers.vue), reused here so this component
// matches it instead of only ever painting the flat root background across the whole page.
const backgroundLayers = computed(() => getSpreadBackgroundRenderLayers(props.canvasData))

function backgroundLayerStyle(layer: SpreadBackgroundRenderLayer): Record<string, string> {
  return {
    position: 'absolute',
    left: `${layer.x * scale.value}px`,
    top: '0px',
    width: `${layer.width * scale.value}px`,
    height: `${pageHeight.value * scale.value}px`,
    overflow: 'hidden',
    backgroundColor: layer.settings.backgroundColor,
  }
}

/** Same natural-size-then-computePhotoImageLayout approach as `photoImageStyle` below — a
 * background image shares the exact same fit/crop shape (cover|fill, cropX/cropY, imageScale) as
 * a photo element, just scoped to a background layer's own box instead of an element's. */
function backgroundImageStyle(layer: SpreadBackgroundRenderLayer): Record<string, string> {
  const rawUrl = layer.settings.backgroundImageUrl
  const fallback = { width: '100%', height: '100%', objectFit: 'cover' }
  if (!rawUrl) {
    return fallback
  }

  const url = resolveAssetUrl(rawUrl) ?? rawUrl
  void imageSizeTick.value
  const natural = imageNaturalSizes.get(url)
  if (!natural || natural.width <= 0 || natural.height <= 0) {
    ensureImageNaturalSize(url)
    return fallback
  }

  const layout = computePhotoImageLayout(
    layer.width,
    pageHeight.value,
    natural.width,
    natural.height,
    layer.settings.backgroundImageFit,
    { cropX: layer.settings.backgroundImageCropX, cropY: layer.settings.backgroundImageCropY, imageScale: layer.settings.backgroundImageScale },
  )
  if (!layout) {
    return fallback
  }

  return {
    position: 'absolute',
    left: `${layout.x * scale.value}px`,
    top: `${layout.y * scale.value}px`,
    width: `${layout.width * scale.value}px`,
    height: `${layout.height * scale.value}px`,
    maxWidth: 'none',
  }
}

/** `flattenTree` already resolves group nesting into absolute page coordinates, so nested groups
 * need no special handling here — every leaf's `position`/`rotation` is already page-relative. */
const leaves = computed<LeafElement[]>(() =>
  flattenTree(props.canvasData.elements).filter((leaf) => leaf.visible !== false),
)

let observer: ResizeObserver | null = null

function updateScale(): void {
  if (!containerRef.value) {
    return
  }

  const containerWidth = containerRef.value.clientWidth
  // Derived from the just-measured width, not read back via `clientHeight` — when
  // `containerRatio` is set, the root's own height is itself driven by this same value (see
  // `rootStyle`), and reading `clientHeight` here could race the DOM update from that.
  const containerHeight = props.containerRatio
    ? containerWidth / props.containerRatio
    : containerRef.value.clientHeight

  if (props.containerRatio) {
    selfHeight.value = containerHeight
  }

  const fit = Math.min(containerWidth / pageWidth.value, containerHeight / pageHeight.value)
  // The container is always BUILT to the page's exact aspect ratio by the caller (QuestionnaireBook.vue
  // sizes its half/window boxes off the very same page.constants ratios) — so `fit` should in theory
  // leave zero letterbox gap on either axis. In practice float rounding still leaves a sub-pixel gap on
  // whichever axis isn't the binding one. That gap used to be invisible because the surrounding chrome
  // (the half's own background, the flap's backdrop) was painted the same white as a page's own
  // background — once those were made transparent (so the real page background/no-background shows
  // through cleanly instead), the gap became a visible hairline of whatever's behind instead. A tiny
  // scale-up (imperceptible — a fraction of a percent) makes the page slightly overfill its box instead
  // of slightly underfilling it, so the excess gets clipped by `overflow: hidden` (see `.spread-thumb`)
  // rather than leaving a gap for anything behind to show through — closes it for good instead of
  // needing a matching backdrop color everywhere this renders.
  const BLEED = 1.002
  const scaled = fit * BLEED

  scale.value = scaled
  offsetX.value = (containerWidth - pageWidth.value * scaled) / 2
  offsetY.value = (containerHeight - pageHeight.value * scaled) / 2
}

onMounted(() => {
  updateScale()
  observer = new ResizeObserver(() => updateScale())
  if (containerRef.value) {
    observer.observe(containerRef.value)
  }
  // Only the advanced per-element editor pages called this before — this component also renders
  // text outside any of them now (the questionnaire/photo-upload book preview), so a custom admin
  // font referenced by `textInnerStyle()`'s `fontFamily` would otherwise never actually get registered
  // via the FontFace API there, silently falling back to the browser default. Safe to call
  // redundantly — later callers reuse the same in-flight/resolved promise.
  void ensureCustomFontsLoaded()

  document.addEventListener('click', handleDocumentClick)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  document.removeEventListener('click', handleDocumentClick)
})

// Per-instance natural-size cache (not module-level — a handful of photos rendered at once, HTTP
// cache already dedupes the actual bytes across instances showing the same URL, so the modest
// redundant decode cost isn't worth a cross-instance singleton). Keyed by URL so a photo reused on
// several elements only loads once per instance. `imageSizeTick` exists purely to give
// `photoImageStyle` a reactive dependency to re-run against once a size resolves — the cache/pending
// set themselves are plain (non-reactive) since only their *presence*, not their content, needs to
// trigger a re-render.
const imageNaturalSizes = new Map<string, { width: number; height: number }>()
const pendingImageSizeUrls = new Set<string>()
const imageSizeTick = ref(0)

function ensureImageNaturalSize(url: string): void {
  if (imageNaturalSizes.has(url) || pendingImageSizeUrls.has(url)) {
    return
  }
  pendingImageSizeUrls.add(url)
  const img = new Image()
  img.onload = () => {
    imageNaturalSizes.set(url, { width: img.naturalWidth, height: img.naturalHeight })
    pendingImageSizeUrls.delete(url)
    imageSizeTick.value += 1
  }
  img.onerror = () => {
    pendingImageSizeUrls.delete(url)
  }
  img.src = url
}

function photoResolutionBadges(leaf: PhotoPlaceholder): PhotoResolutionBadgeModel[] {
  const rawUrl = leaf.defaultImageUrl
  if (!rawUrl) {
    return []
  }

  const url = resolveAssetUrl(rawUrl) ?? rawUrl
  void imageSizeTick.value
  const natural = imageNaturalSizes.get(url)

  if (!natural) {
    ensureImageNaturalSize(url)
    return []
  }

  const badge = buildPhotoResolutionBadge(leaf, natural, {
    width: pageWidth.value,
    height: pageHeight.value,
    visibleHalf: props.visibleHalf,
  })

  return badge ? [badge] : []
}

/** A 22px badge on a thumbnail slot smaller than this just covers the photo. */
function badgeFits(badge: PhotoResolutionBadgeModel): boolean {
  return Math.min(badge.slotWidth, badge.slotHeight) * scale.value >= 28
}

/** Absolute-positions the `<img>` per `computePhotoImageLayout` so a non-default crop
 * (cropX/cropY/imageScale, set via PhotoCropModal.vue) actually shows — plain `object-fit: cover`
 * (the CSS fallback below, used until the natural size resolves) can only ever render the
 * centered, unzoomed crop. Coordinates from the util come back in the SAME unscaled page-point
 * space as `leaf.size`/`leaf.position` (matching the real Konva adapter's own convention), so the
 * result is scaled by `scale.value` here exactly like `elementStyle` does for the wrapping box. */
function photoImageRotationStyle(leaf: PhotoPlaceholder): Record<string, string> {
  const rotation = leaf.imageRotation ?? 0
  if (!rotation) {
    return {}
  }

  return {
    transform: `rotate(${rotation}deg)`,
    transformOrigin: 'center center',
  }
}

function photoClipStyle(leaf: PhotoPlaceholder): Record<string, string> | undefined {
  const radius = leaf.borderRadius ?? 0
  if ((leaf.imageRotation ?? 0) || radius <= 0) {
    return undefined
  }

  return { borderRadius: `${radius * scale.value}px` }
}

function photoImageStyle(leaf: PhotoPlaceholder): Record<string, string> {
  const rawUrl = leaf.defaultImageUrl
  const rotation = leaf.imageRotation ?? 0
  const fallback = {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    borderRadius: rotation ? '0' : `${(leaf.borderRadius ?? 0) * scale.value}px`,
    ...photoImageRotationStyle(leaf),
  }
  if (!rawUrl) {
    return fallback
  }
  const url = resolveAssetUrl(rawUrl) ?? rawUrl

  void imageSizeTick.value
  const natural = imageNaturalSizes.get(url)
  if (!natural || natural.width <= 0 || natural.height <= 0) {
    ensureImageNaturalSize(url)
    return fallback
  }

  const layout = computePhotoImageLayout(
    leaf.size.width,
    leaf.size.height,
    natural.width,
    natural.height,
    resolvePhotoRenderFitMode(leaf.fitMode),
    getPhotoCropState(leaf),
    photoCoverArea(leaf),
  )
  if (!layout) {
    return fallback
  }

  return {
    position: 'absolute',
    left: `${layout.x * scale.value}px`,
    top: `${layout.y * scale.value}px`,
    width: `${layout.width * scale.value}px`,
    height: `${layout.height * scale.value}px`,
    maxWidth: 'none',
    borderRadius: rotation ? '0' : `${(leaf.borderRadius ?? 0) * scale.value}px`,
    ...photoImageRotationStyle(leaf),
  }
}

/** Centers the crop/replace/pick button on a photo element's own middle — same as the CSS default
 * (`top:50%;left:50%;transform:translate(-50%,-50%)` on `.spread-thumb__photo-actions`/
 * `.spread-thumb__pick-btn`) EXCEPT when `visibleHalf` is set (see its own doc comment): a photo
 * spanning both halves of a windowed spread (a common "full-bleed" layout) has its own middle sit
 * exactly on the spine, which the parent window clips almost entirely away in either half — the
 * button ends up unreachable, not just off-center. Clamping the horizontal center to the visible
 * half's own bounds (intersected with the element's own bounds, so a button never drifts outside
 * an element far smaller than half the spread) keeps it inside whichever half is actually shown.
 * Returns undefined when unwindowed, leaving the CSS default in place unchanged. */
function actionsCenterStyle(leaf: PhotoPlaceholder): Record<string, string> | undefined {
  if (!props.visibleHalf) {
    return undefined
  }

  const elLeft = leaf.position.x * scale.value
  const elRight = elLeft + leaf.size.width * scale.value
  const halfWidthPx = (pageWidth.value / 2) * scale.value
  const visibleLeft = props.visibleHalf === 'left' ? 0 : halfWidthPx
  const visibleRight = props.visibleHalf === 'left' ? halfWidthPx : halfWidthPx * 2

  const clampedLeft = Math.max(elLeft, visibleLeft)
  const clampedRight = Math.min(elRight, visibleRight)
  const centerX = (clampedLeft + clampedRight) / 2 - elLeft

  return {
    position: 'absolute',
    left: `${centerX}px`,
    top: '50%',
    transform: 'translate(-50%, -50%)',
  }
}

/** Same color the real generated text will render in (`leaf.color`) — not a fixed neutral tone —
 * so the "Генерируем текст" label reads as a preview of what's coming, not a generic system
 * notice. Font size scales directly with the page here (unlike `textInnerStyle`'s transform-based
 * approach for real text) since this is a short, fixed system label, not content whose wrapping
 * needs to match the full-size view exactly. */
function shimmerLabelStyle(leaf: AiTextPlaceholder): Record<string, string> {
  return {
    color: leaf.color,
    fontSize: `${Math.max(8, 9 * scale.value)}px`,
  }
}

function elementStyle(leaf: LeafElement): Record<string, string> {
  // A shape-line's own `size.height` is always 0 — like the Konva canvas (see
  // getShapeLineConfig/element-node.adapter.ts, which draws points [0,0]→[width,0]), it's a
  // zero-height path whose visible thickness comes entirely from `strokeWidth`, drawn centred on
  // that path. Giving the wrapper a literal 0px height here (as a straight `size.height * scale`
  // read would) makes `overflow: hidden` clip away anything drawn inside it — the line just never
  // appears — so it needs its own box sized to the stroke instead, recentred on the same position.
  if (leaf.type === 'shape-line') {
    const lineHeight = Math.max(leaf.strokeWidth, 1) * scale.value
    return {
      position: 'absolute',
      left: `${leaf.position.x * scale.value}px`,
      top: `${leaf.position.y * scale.value - lineHeight / 2}px`,
      width: `${leaf.size.width * scale.value}px`,
      height: `${lineHeight}px`,
      transform: leaf.rotation ? `rotate(${leaf.rotation}deg)` : '',
      opacity: String(leaf.opacity ?? 1),
      overflow: 'hidden',
      // See `needsPointerEvents` — a decorative shape never has anything of its own to interact
      // with, so it shouldn't be able to sit in front of (and block) a photo/actionable element
      // it happens to overlap.
      pointerEvents: 'none',
    }
  }

  const isText = isTextElement(leaf) || isAiTextElement(leaf)
  const photoImageRotation = isPhotoElement(leaf) ? leaf.imageRotation ?? 0 : 0

  return {
    position: 'absolute',
    left: `${leaf.position.x * scale.value}px`,
    top: `${leaf.position.y * scale.value}px`,
    width: `${leaf.size.width * scale.value}px`,
    height: `${leaf.size.height * scale.value}px`,
    transform: leaf.rotation ? `rotate(${leaf.rotation}deg)` : '',
    opacity: String(leaf.opacity ?? 1),
    // A rotated photo is clipped by this box (overflow: hidden below). The radius has to live
    // on the clipping element — on the <img> it would spin with the bitmap.
    ...(photoImageRotation && isPhotoElement(leaf) && leaf.borderRadius
      ? { borderRadius: `${leaf.borderRadius * scale.value}px` }
      : {}),
    // Text boxes are sized to fit their content with almost no slack (TEXT_BOX_PADDING is 0 — see
    // text-auto-size.util.ts, which sizes the box from Konva's own text measurement plus a bare
    // 2px buffer). `textInnerStyle` below lays the text out at its natural, unscaled font size —
    // same text layout the editor/book itself produces, at any thumbnail size — and then visually
    // shrinks the whole already-wrapped result to fit here via `transform: scale`, so this only
    // ever needs to absorb the same "pixel or two" glyph/box mismatch the editor view already
    // lives with just fine, never a small-thumbnail-specific one. Clipping that with
    // overflow:hidden would cut letters/digits off; better to let it spill slightly, same as there.
    overflow: isText ? 'visible' : 'hidden',
    // See `needsPointerEvents` — a non-interactive leaf (plain text, a title/subtitle, a toc, an
    // ai-text-placeholder with editing off) stepping in front of a photo it happens to overlap
    // (e.g. a caption sitting over a full-bleed cover) would otherwise steal its hover/click.
    pointerEvents: needsPointerEvents(leaf) ? 'auto' : 'none',
  }
}

/** Lays the text out at its natural (unscaled) size — exactly like the full editor/book view
 * does — inside a box sized to `leaf.size` in the same natural units, then visually scales that
 * whole already-laid-out result down to fit the (already-scaled) outer `.spread-thumb__el` box via
 * `transform`. This is what makes a tiny thumbnail (SpreadManagerDialog.vue's grid, an admin list,
 * …) wrap text IDENTICALLY to the full-size view: the browser's text layout is never actually run
 * at a tiny font size (where hinting/rounding stops behaving proportionally to large sizes — the
 * previous approach, scaling `font-size` directly, fought exactly that losing battle with ever-
 * larger fudge factors) — it only ever lays text out at one true size and shrinks the *result*. */
/** Same string the print canvas paints: paragraph gaps stay when they fit, and collapse to a
 * single break when they are what pushes the block past the frame. */
function fittedText(leaf: TextPlaceholder | AiTextPlaceholder): string {
  const raw = isAiTextElement(leaf) ? (leaf.previewPlaceholderText ?? '') : (leaf.defaultText ?? '')
  return fitParagraphSpacing(
    raw,
    (value) =>
      measureKonvaText({
        text: leaf.textTransform === 'uppercase' ? value.toUpperCase() : value,
        element: leaf as TextPlaceholder,
        maxWidth: Math.max(1, leaf.size.width),
      }).textHeight,
    leaf.size.height,
  )
}

function textInnerStyle(leaf: TextPlaceholder | AiTextPlaceholder): Record<string, string> {
  return {
    width: `${leaf.size.width}px`,
    // min-, not fixed: a text longer than its box grows this box down with it, so the overflow
    // outline (`.spread-thumb__el--text-overflow`) wraps the text actually printed, not the admin's box.
    minHeight: `${leaf.size.height}px`,
    transform: `scale(${scale.value})`,
    transformOrigin: 'top left',
    // Keeps that outline's thickness constant on screen despite the scale above.
    '--thumb-inverse-scale': String(1 / scale.value),
    display: 'flex',
    // `safe`: a text taller than its box (an AI text longer than the admin's box) starts at the
    // box's top and grows down instead of spilling up past it too — same as the print render,
    // where the text node has no fixed height and always grows down from the box's top.
    alignItems: leaf.verticalAlign === 'top' ? 'flex-start' : leaf.verticalAlign === 'bottom' ? 'safe flex-end' : 'safe center',
    justifyContent: leaf.textAlign === 'left' ? 'flex-start' : leaf.textAlign === 'right' ? 'flex-end' : 'center',
    fontFamily: leaf.fontFamily,
    fontSize: `${leaf.fontSize}px`,
    fontWeight: String(leaf.fontWeight ?? 400),
    fontStyle: leaf.fontItalic ? 'italic' : 'normal',
    color: leaf.color,
    ...textEffectPreview(leaf.effect, leaf.color),
    textAlign: leaf.textAlign,
    textTransform: leaf.textTransform === 'uppercase' ? 'uppercase' : 'none',
    lineHeight: String(leaf.lineHeight ?? 1.2),
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    // Several fonts in the picker (Playfair Display notably) default to old-style figures —
    // digits with varying height/depth like lowercase letters, sitting off the baseline — instead
    // of the aligned "lining" figures the Konva canvas itself renders with no special feature
    // config. Without this, digits only started looking vertically offset once `fontFamily` above
    // began actually applying the real font; forcing lining figures here matches the canvas.
    fontVariantNumeric: 'lining-nums',
  }
}

// Shown whenever no real order/template data was supplied (see the `tocEntries` prop) — mirrors
// element-node.adapter.ts's own Konva-side preview rows, so the admin sees roughly the same thing
// switching between the canvas and any thumbnail that renders through this component instead.
const TOC_PREVIEW_ENTRIES: TocEntry[] = [
  { pageId: '__toc-preview-1', title: 'Пример раздела 1', pageLabel: '3' },
  { pageId: '__toc-preview-2', title: 'Пример раздела 2', pageLabel: '5' },
  { pageId: '__toc-preview-3', title: 'Пример раздела 3', pageLabel: '7' },
]

function resolveTocEntries(leaf: TocPlaceholder): TocEntry[] {
  void leaf
  return props.tocEntries ?? TOC_PREVIEW_ENTRIES
}

// Shrinks the gap between entries (never below 0, never above the admin's own configured value)
// just enough that every row's single-line height still fits the element's box — estimated from
// font metrics rather than measuring real DOM height, so it stays a synchronous, side-effect-free
// style computation like every other leaf here. A long title that WRAPS to two lines is the one
// case this doesn't account for — a rarer, harder-to-solve-cheaply case than the common "a
// customer added a lot of spreads" one this is actually for.
function tocEntryGap(leaf: TocPlaceholder): number {
  const entryCount = resolveTocEntries(leaf).length
  const gapCount = entryCount - 1
  if (gapCount <= 0) {
    return leaf.entryGap
  }

  const rowHeight = leaf.fontSize * (leaf.lineHeight || 1.2)
  const availableForGaps = leaf.size.height - entryCount * rowHeight
  const idealGap = availableForGaps / gapCount

  return Math.max(0, Math.min(leaf.entryGap, idealGap))
}

function tocContainerStyle(leaf: TocPlaceholder): Record<string, string> {
  return {
    display: 'flex',
    flexDirection: 'column',
    // Anchors the whole block within the element's box — same meaning as a text element's own
    // "Закрепить поле" (top/middle/bottom), just applied to the list as a unit rather than a
    // single text flow.
    justifyContent:
      leaf.verticalAlign === 'bottom' ? 'flex-end' : leaf.verticalAlign === 'middle' ? 'center' : 'flex-start',
    gap: `${tocEntryGap(leaf) * scale.value}px`,
    fontFamily: leaf.fontFamily,
    fontSize: `${leaf.fontSize * scale.value}px`,
    fontWeight: String(leaf.fontWeight ?? 400),
    fontStyle: leaf.fontItalic ? 'italic' : 'normal',
    color: leaf.color,
    textTransform: leaf.textTransform === 'uppercase' ? 'uppercase' : 'none',
    lineHeight: String(leaf.lineHeight ?? 1.2),
    letterSpacing: `${leaf.letterSpacing * scale.value}px`,
    overflow: 'hidden',
    fontVariantNumeric: 'lining-nums',
  }
}

function tocEntryStyle(leaf: TocPlaceholder): Record<string, string> {
  return {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent:
      leaf.textAlign === 'right' ? 'flex-end' : leaf.textAlign === 'center' ? 'center' : 'flex-start',
    gap: `${8 * scale.value}px`,
  }
}

function shapeStyle(leaf: ShapeElement): Record<string, string> {
  // A line has no fill (transparent by design — see create-element.factory.ts) and its wrapper is
  // already sized to exactly the stroke thickness (see `elementStyle`), so it's just a solid bar
  // matching `stroke` — the border-based approach below would double it (border on all 4 sides of
  // an already-stroke-sized box).
  if (leaf.type === 'shape-line') {
    return { width: '100%', height: '100%', background: leaf.stroke }
  }

  return {
    width: '100%',
    height: '100%',
    background: leaf.fill,
    border: leaf.strokeWidth ? `${leaf.strokeWidth * scale.value}px solid ${leaf.stroke}` : '',
    borderRadius: leaf.type === 'shape-circle' ? '50%' : `${(leaf.cornerRadius ?? 0) * scale.value}px`,
  }
}
</script>

<style scoped lang="scss">
.spread-thumb {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  // No background of its own — a page with no custom background set lets whatever's behind this
  // component (e.g. PhotoUploadPage.vue's pink book-card) show through instead of painting over
  // it with a fixed color.
}

.spread-thumb__bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.spread-thumb__photo-clip {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
}

.spread-thumb__photo {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: filter 150ms ease;
  // A "cover"-fit crop (see `photoImageStyle`) routinely renders this <img> LARGER than its own
  // slot once the real natural size resolves — that overflow is meant to be invisible, clipped by
  // the parent `.spread-thumb__el`'s own `overflow: hidden` (see `elementStyle`) — but the browser
  // still hit-tests the element's own (unclipped) box for pointer events, not the clipped render,
  // so a tap/click landing in that clipped-away overflow region was still reaching this <img> and
  // toggling its crop/replace buttons — reading as "these appear even when I didn't click the
  // photo." Routing pointer events to the parent instead (which IS sized to the real slot) fixes
  // that; the parent already owns the click/drag handling this <img> used to have directly (see
  // the template — `handleElementTap`/`onSlotDrag` moved up to it).
  pointer-events: none;
}

// Darkens on hover (or, on touch, on tap — see `--active`) only where an action is actually
// offered (crop/replace/pick — see `spread-thumb__el--actionable`) — elsewhere (admin panels, the
// questionnaire book) hovering a photo shouldn't visibly change anything, since there's no action
// behind it there. Plain `:hover` for an ordinary (fully on-page) leaf — the more robust choice
// there (see `isOversizedLeaf`'s own comment) — and the JS-tracked `--hovered` class only for a
// full-bleed one, whose hit-testable box can extend past the page edge.
.spread-thumb__el--actionable:not(.spread-thumb__el--oversized):hover .spread-thumb__photo,
.spread-thumb__el--hovered.spread-thumb__el--oversized .spread-thumb__photo,
.spread-thumb__el--active .spread-thumb__photo {
  filter: brightness(0.75);
}

.spread-thumb__photo-empty {
  position: relative;
  width: 100%;
  height: 100%;
  background: $bg-muted;
}

.spread-thumb__pick-btn {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 50%;
  background: $white;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.16);
  cursor: pointer;
  transition: transform 150ms ease;

  &:hover {
    transform: translate(-50%, -50%) scale(1.08);
  }

  @include mobile-only {
    width: 13px;
    height: 13px;

    :deep(.v-icon) {
      font-size: 7px !important;
      width: 7px !important;
      height: 7px !important;
    }
  }
}

// Manual placement mode (see `dropEnabled`) — outline instead of border so it never shifts layout.
// Only the EMPTY slot gets this baseline "you can drop here" outline — an already-filled photo can
// still be dropped onto (replacing it, see `onSlotDrag`), but showing the same dashed outline on it at
// rest read as "this one's still empty/incomplete" even once a photo was actually placed there.
// The `--drag-over` highlight below still applies to both while an actual drag is over them, which
// is feedback enough that a filled slot accepts a drop too, without needing it shown persistently.
// Dashes are drawn as edge gradients, inset 1px, instead of `outline`. An outline sits on the
// border edge and gets clipped by this element's (and the page's) overflow:hidden — and by the
// mobile book's CSS transform — so one side of the slot would vanish. The gradient stays inside
// the box and runs the full length of every side.
@mixin photo-slot-dashes($color) {
  background-color: $bg-muted;
  background-image:
    linear-gradient(90deg, $color 50%, transparent 50%),
    linear-gradient(90deg, $color 50%, transparent 50%),
    linear-gradient($color 50%, transparent 50%),
    linear-gradient($color 50%, transparent 50%);
  background-size: 8px 1.5px, 8px 1.5px, 1.5px 8px, 1.5px 8px;
  background-position:
    left 1px top 1px,
    left 1px bottom 1px,
    left 1px top 1px,
    right 1px top 1px;
  background-repeat: repeat-x, repeat-x, repeat-y, repeat-y;
}

.spread-thumb__photo-empty--droppable {
  @include photo-slot-dashes(rgba($accent, 0.7));
}

.spread-thumb__photo--drag-over,
.spread-thumb__photo-empty--drag-over {
  filter: brightness(0.88);
}

.spread-thumb__photo-empty--drag-over {
  @include photo-slot-dashes($accent);
}

.spread-thumb__photo-actions {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 6px;
}

.spread-thumb__photo-action-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 50%;
  background: $white;
  cursor: pointer;
  transition: transform 150ms ease;

  &:hover {
    transform: scale(1.08);
  }
}

// Hidden until revealed — on a device with real hover, :hover reveals it (see the `@media
// (hover: hover)` block below); on touch, there's no hover to reveal it with, so a tap toggles
// `--active` instead (see `handleElementTap`). Unconditional (not media-gated) so both paths
// share the same hidden default.
.spread-thumb__photo-actions {
  opacity: 0;
  pointer-events: none;
  transition: opacity 150ms ease;
}

.spread-thumb__cover-actions:has(:focus-visible),
.spread-thumb__el--active .spread-thumb__photo-actions {
  opacity: 1;
  pointer-events: auto;
}

// `:hover` for an ordinary (fully on-page) leaf, `--hovered` (JS-tracked, see
// `handleElementMouseMove`) only for a full-bleed one — see `isOversizedLeaf`'s own comment for why
// this splits in two instead of just always using one or the other.
@media (hover: hover) and (pointer: fine) {
  .spread-thumb__el--actionable:not(.spread-thumb__el--oversized):hover .spread-thumb__photo-actions,
  .spread-thumb__el--hovered.spread-thumb__el--oversized .spread-thumb__photo-actions {
    opacity: 1;
    pointer-events: auto;
  }
}

// The scaled inner box grows with wrapped lines. Keep the ring independent of text effects.
.spread-thumb__el--selected-phrase .spread-thumb__text-inner::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  outline: calc(2px * var(--thumb-inverse-scale, 1)) solid $accent-deep;
  outline-offset: calc(1px * var(--thumb-inverse-scale, 1));
  box-shadow: 0 0 0 calc(3px * var(--thumb-inverse-scale, 1)) $white;
}

// Keep the unscaled wrapper from intercepting clicks on the next caption.
.spread-thumb__el--actionable .spread-thumb__text {
  height: 100%;
}

.spread-thumb__text {
  padding: 0;
}

.spread-thumb__action-wrap {
  display: inline-flex;
}

.spread-thumb__photo-action-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

// On the text itself rather than the element: an overflowing text runs past the element's box.
.spread-thumb__el--text-overflow .spread-thumb__text-inner {
  outline: calc(1.5px * var(--thumb-inverse-scale, 1)) dashed $accent-deep;
  outline-offset: calc(1px * var(--thumb-inverse-scale, 1));
}

.spread-thumb__resolution {
  position: absolute;
  z-index: 2;
  // Anchor at the visible photo corner, even when the slot extends beyond the cover.
  // Zero box: the quality tooltip's overlay is position:absolute with top and bottom
  // set, and on the mobile book (a transformed layer) that stretches this wrapper
  // to the photo height. The circle then sat at the bottom of that tall box.
  width: 0;
  height: 0;
  overflow: visible;
  transform: translate(-4px, 4px);
  pointer-events: none;
}

.spread-thumb__resolution :deep(.print-resolution-badge) {
  position: absolute;
  top: 0;
  right: 0;
  pointer-events: auto;
}

@include mobile-only {
  .spread-thumb__resolution {
    transform: translate(-2px, 2px);
  }

  .spread-thumb__photo-actions {
    gap: 3px;
  }

  .spread-thumb__photo-action-btn {
    width: 13px;
    height: 13px;

    :deep(.v-icon) {
      font-size: 7px !important;
      width: 7px !important;
      height: 7px !important;
    }
  }

  .spread-thumb__resolution :deep(.print-resolution-badge) {
    width: 12px;
    height: 12px;
    border-width: 1px;

    .v-icon {
      font-size: 8px !important;
      width: 8px !important;
      height: 8px !important;
    }
  }
}

.spread-thumb__overflow-badge {
  position: absolute;
  top: 2px;
  right: 2px;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: $accent-deep;
  pointer-events: auto;
}

// Answers are in, the text gets written once the step is left — a soft breathing outline, so the
// answer visibly "lands" on the page before the real text does.
.spread-thumb__el--ai-awaiting {
  outline: 1.5px dashed rgba($accent, 0.7);
  outline-offset: 1px;
  animation: spread-thumb-awaiting 2s ease-in-out infinite;
}

.spread-thumb__awaiting-badge {
  @extend .spread-thumb__overflow-badge;
  background: $accent;
}

@keyframes spread-thumb-awaiting {
  0%,
  100% {
    outline-color: rgba($accent, 0.35);
  }
  50% {
    outline-color: rgba($accent, 0.85);
  }
}

.spread-thumb__toc {
  padding: 0;
}

.spread-thumb__toc-entry {
  min-width: 0;
}

.spread-thumb__toc-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.spread-thumb__toc-number {
  flex-shrink: 0;
}

// Stands in for an ai-text-placeholder while its (possibly several-second) YandexGPT round-trip is
// in flight — see `pendingElementIds` — so the wait reads as "generating" (the "Генерируем
// текст ···" label + shimmering line placeholders below, the same visual language as
// ChatGPT/Notion's own "thinking" state) rather than the text silently staying stale, or the
// element going blank, until the save resolves.
.spread-thumb__text-shimmer {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8%;
}

.spread-thumb__text-shimmer-label {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 0;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  line-height: 1;
}

.spread-thumb__text-shimmer-dots {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.spread-thumb__text-shimmer-dot {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
  animation: spread-thumb-shimmer-dot 1.2s ease-in-out infinite;

  &:nth-child(2) {
    animation-delay: 0.15s;
  }
  &:nth-child(3) {
    animation-delay: 0.3s;
  }
}

.spread-thumb__text-shimmer-lines {
  display: flex;
  flex-direction: column;
  justify-content: center;
  flex: 1;
  gap: 12%;
}

.spread-thumb__text-shimmer-line {
  height: 22%;
  border-radius: 4px;
  // Widths deliberately uneven (not a uniform block) so this reads as stand-ins for real lines of
  // text rather than one abstract placeholder shape.
  background: linear-gradient(
    90deg,
    rgba($text-muted, 0.14) 25%,
    rgba($text-muted, 0.3) 50%,
    rgba($text-muted, 0.14) 75%
  );
  background-size: 200% 100%;
  animation: spread-thumb-shimmer 1.4s ease-in-out infinite;

  &:nth-child(1) {
    width: 100%;
  }
  &:nth-child(2) {
    width: 85%;
  }
  &:nth-child(3) {
    width: 60%;
  }
}

@keyframes spread-thumb-shimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

@keyframes spread-thumb-shimmer-dot {
  0%,
  80%,
  100% {
    opacity: 0.25;
    transform: scale(0.8);
  }
  40% {
    opacity: 1;
    transform: scale(1);
  }
}

.spread-thumb__cover-actions .spread-thumb__photo-action-btn {
  box-shadow: 0 1px 5px rgba($black, 0.22);
  @include mobile-only {
    width: 20px;
    height: 20px;
    :deep(.v-icon) {
      font-size: 12px !important;
      width: 12px !important;
      height: 12px !important;
    }
  }
}
</style>
