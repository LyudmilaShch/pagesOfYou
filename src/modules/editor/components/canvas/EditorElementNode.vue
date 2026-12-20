<template>

  <v-group
    ref="outerGroupRef"
    :config="outerGroupConfig"

    @mousedown="handleSelect"

    @touchstart="handleSelect"

    @dragstart="handleDragStart"

    @dragmove="handleDragMove"

    @dragend="handleDragEnd"

    @dblclick="handleDblClick"

    @dbltap="handleDblClick"

  >

    <template v-if="showSpreadSplitVisuals">
      <v-group :config="spreadSplitLeftClipConfig">
        <v-group :config="spreadSplitVisualsConfig">
          <template v-if="isContainerElement">
            <EditorElementNode
              v-for="child in groupChildren"
              :key="child.id"
              :element="child"
              :parent-id="props.element.id"
            />
          </template>
          <EditorElementVisuals v-else />
        </v-group>
      </v-group>
      <v-group :config="spreadSplitRightClipConfig">
        <v-group :config="spreadSplitVisualsConfig">
          <template v-if="isContainerElement">
            <EditorElementNode
              v-for="child in groupChildren"
              :key="child.id"
              :element="child"
              :parent-id="props.element.id"
            />
          </template>
          <EditorElementVisuals v-else />
        </v-group>
      </v-group>
    </template>

    <v-group
      ref="transformGroupRef"
      :config="innerGroupShellConfig"
      @transformstart="handleTransformStart"
      @transformend="handleTransformEnd"
    >

    <v-rect v-if="hitAreaConfig" :config="hitAreaConfig" />

    <v-group v-if="showTransformGroupVisuals" :config="transformPreviewClipConfig">
      <template v-if="isContainerElement">
        <EditorElementNode
          v-for="child in groupChildren"
          :key="child.id"
          :element="child"
          :parent-id="props.element.id"
        />
      </template>
      <EditorElementVisuals v-else />
    </v-group>

    <v-rect v-if="photoRepositionBoundsConfig" :config="photoRepositionBoundsConfig" />

    <v-rect
      v-if="photoRepositionPanHitConfig"
      :config="photoRepositionPanHitConfig"
      @mouseenter="handlePhotoPanHitEnter"
      @mouseleave="handlePhotoPanHitLeave"
      @mousedown="handlePhotoPanPointerDown"
      @touchstart="handlePhotoPanPointerDown"
    />

    <v-rect
      v-if="photoPlaceholderPanHitConfig"
      :config="photoPlaceholderPanHitConfig"
      @mouseenter="handlePhotoPanHitEnter"
      @mouseleave="handlePhotoPanHitLeave"
      @mousedown="handlePhotoPanPointerDown"
      @touchstart="handlePhotoPanPointerDown"
    />

    <v-circle
      v-for="handle in photoScaleHandles"
      :key="`photo-scale-${handle.corner}`"
      :config="handle.config"
      @mouseenter="handlePhotoScaleHandleEnter(handle.corner)"
      @mouseleave="handlePhotoScaleHandleLeave"
      @mousedown="handlePhotoScalePointerDown(handle.corner, $event)"
      @touchstart="handlePhotoScalePointerDown(handle.corner, $event)"
    />

    <v-circle
      v-if="photoRotateHandleConfig"
      :config="photoRotateHandleConfig"
      @mouseenter="handlePhotoRotateHandleEnter"
      @mouseleave="handlePhotoRotateHandleLeave"
      @mousedown="handlePhotoRotatePointerDown"
      @touchstart="handlePhotoRotatePointerDown"
    />

    <v-rect v-if="photoCropBorderConfig" :config="photoCropBorderConfig" />

    <v-rect v-if="requiredEmptyOutlineConfig" :config="requiredEmptyOutlineConfig" />
    <v-rect v-if="selectionOutlineConfig" :config="selectionOutlineConfig" />
    </v-group>
  </v-group>

</template>



<script setup lang="ts">

import type Konva from 'konva'

import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import {
  ORDER_CANVAS_CONTEXT_KEY,
  type OrderCanvasContext,
} from '@/features/order-builder/canvas/order-canvas.types'
import { isFillableElement, isPlaceholderFilled } from '@/features/order-builder/utils/placeholder.utils'

import {
  getElementHitAreaConfig,
  getElementOuterGroupConfig,
  getPhotoClipGroupConfig,
  getPhotoMaskClipConfig,
  getPhotoMaskOutlineConfig,
  getPhotoRotateHandleConfig,
  getPhotoCropEditingBorderConfig,
  getPhotoDimBorderConfig,
  getPhotoDropHighlightConfig,
  getPhotoFrameImageConfigs,
  getPhotoImageKonvaConfig,
  getPhotoPlaceholderEmptyHintConfig,
  getPhotoPlaceholderIconLines,
  getPhotoPlaceholderRectConfig,
  getPhotoRepositionBoundsConfig,
  getPhotoRepositionLayerConfig,
  getPhotoRepositionPanHitConfig,
  getPhotoPlaceholderPanHitConfig,
  getPhotoScaleHandleConfigs,
  getShapeCircleConfig,
  getShapeExtraNodes,
  getShapeLineConfig,
  getShapeRectConfig,
  getTextConfig,
  getTextEchoLayerConfigs,
} from '../../adapters/konva/element-node.adapter'

import { resolveAssetUrl } from '@/shared/config/assets'
import { textFontRevision } from '../../utils/custom-fonts.util'

import { MIN_TEXT_BOX_HEIGHT, MIN_TEXT_BOX_WIDTH, TEXT_BOX_PADDING } from '../../constants/text.constants'
import {
  PHOTO_DOUBLE_CLICK_MS,
} from '../../constants/page.constants'
import type { GroupElement, PageElement } from '../../models'
import { isGroupElement } from '../../models'
import { getSiblings, locateNode } from '../../utils/element-tree.util'
import { useElementCanvasStore } from '../../composables/use-element-canvas-store'
import { useEditorStore } from '../../store/editor.store'

import { getPlaceholderDisplayText, getPlaceholderPhotoUrl, isPhotoPlaceholderElement, isTextPlaceholderElement } from '../../utils/placeholder-display.util'
import { loadHtmlImage } from '../../utils/load-image.util'
import { trackImageLoad } from '../../utils/image-loading-tracker.util'
import { computeSmartGuidesSnap } from '../../utils/smart-guides.util'
import { selectionOutlineBounds } from '../../utils/selection-outline.util'
import { getTextMaxWidth } from '../../utils/text-auto-size.util'
import {
  elementSpansSpreadFold,
  getElementPageClipConfig,
  getSpreadSplitLeftClipConfig,
  getSpreadSplitRightClipConfig,
  getSpreadSplitVisualsConfig,
  spreadLogicalXToVisual,
  spreadVisualXToLogical,
} from '../../utils/spread.util'
import {
  computePhotoCropFromCornerDrag,
  computePhotoCropFromPanDelta,
  getImagePixelSize,
  getPhotoCropState,
  getPhotoScaleCornerCursor,
  resolvePhotoRenderFitMode,
  type PhotoScaleCorner,
} from '../../utils/photo-crop.util'
import { getPhotoBorderDrawNodes } from '../../utils/element-stroke.util'
import { getPhotoRenderBox } from '../../utils/photo-frame.util'
import { buildPhotoResolutionBadge } from '../../utils/print-resolution.util'
import { isPageBackgroundCropTransformerTarget } from '../../utils/canvas-background.util'
import { buildRotateCursorStyle } from '../../utils/rotate-cursor.util'
import { normalizeElementRotation } from '../../utils/transformer.util'

import {
  applyOuterTopLeftPosition,
  getElementPivotSize,
  getElementTransformNodeId,
  readOuterTopLeft,
  syncInnerTransformNode,
  topLeftFromResizedCenter,
  type ElementPivotSize,
} from '../../utils/element-pivot.util'
import EditorElementVisuals from './EditorElementVisuals.vue'
import { EDITOR_ELEMENT_VISUALS_KEY } from './editor-element-visuals.context'



const props = withDefaults(
  defineProps<{

    element: PageElement
    /** Id of the direct owning container, or null at root — used to gate interactivity to the
     * container currently being edited in isolation. */
    parentId?: string | null

  }>(),
  { parentId: null },
)



const orderCanvas = inject<OrderCanvasContext | null>(ORDER_CANVAS_CONTEXT_KEY, null)
const editorStore = useEditorStore()
const store = useElementCanvasStore()
const editorRefs = storeToRefs(editorStore)
const photoDimElementId = computed(() =>
  orderCanvas ? orderCanvas.photoDimElementId : editorRefs.photoDimElementId.value,
)
const photoCropEditingElementId = computed(() =>
  orderCanvas ? orderCanvas.photoCropEditingElementId : editorRefs.photoCropEditingElementId.value,
)

const outerGroupRef = ref<{ getNode: () => Konva.Group } | null>(null)
const transformGroupRef = ref<{ getNode: () => Konva.Group } | null>(null)
const loadedImage = ref<HTMLImageElement | null>(null)
const loadedFrameImage = ref<HTMLImageElement | null>(null)
const lastPhotoClickAt = ref(0)
const photoRepositionDragOrigin = ref<{
  cropX: number
  cropY: number
  pointerX: number
  pointerY: number
} | null>(null)
const activePhotoScaleCorner = ref<PhotoScaleCorner | null>(null)
const photoScalePointerState = ref<{ corner: PhotoScaleCorner } | null>(null)
const activeTransformerAnchor = ref<string | null>(null)
const isTransforming = ref(false)
const dragPosition = ref<{ x: number; y: number } | null>(null)
const groupDragSnapshot = ref<Record<string, { x: number; y: number }> | null>(null)

// Spread (two-page) mirroring is a root/page-level concept over absolute page coordinates —
// nested children use parent-relative coordinates, so it must not apply to them (their content is
// already correctly placed within their parent's already-mirrored frame via Konva's own nesting).
function toVisualX(x: number): number {
  if (props.parentId != null) {
    return x
  }

  return spreadLogicalXToVisual(x, store.pageWidth, store.pageHeight, props.element.size.width)
}

function toLogicalX(x: number): number {
  if (props.parentId != null) {
    return x
  }

  return spreadVisualXToLogical(x, store.pageWidth, store.pageHeight, props.element.size.width)
}

function toVisualPosition(position: { x: number; y: number }): { x: number; y: number } {
  return {
    x: toVisualX(position.x),
    y: position.y,
  }
}

function toLogicalPosition(position: { x: number; y: number }): { x: number; y: number } {
  return {
    x: toLogicalX(position.x),
    y: position.y,
  }
}

function getPivotSize(element: PageElement = props.element): ElementPivotSize {
  return getElementPivotSize(
    element.size.width,
    element.size.height,
    element.type === 'shape-line' ? 0 : 1,
  )
}

function getOuterNode(): Konva.Group | null {
  return outerGroupRef.value?.getNode() ?? null
}

function getTransformNode(): Konva.Group | null {
  return transformGroupRef.value?.getNode() ?? null
}

function getActiveTransformerAnchor(node: Konva.Node): string | null {
  const stage = node.getStage()
  const transformers = stage?.find(
    (item: Konva.Node) => item.getClassName() === 'Transformer',
  ) as Konva.Transformer[] | undefined

  const transformer = transformers?.find((item) => item.nodes().includes(node))
  return transformer?.getActiveAnchor() ?? null
}

function applyOuterPosition(
  outer: Konva.Group,
  topLeft: { x: number; y: number },
): void {
  applyOuterTopLeftPosition(outer, toVisualX(topLeft.x), topLeft.y)
}

function readVisualTopLeftFromOuter(outer: Konva.Group): { x: number; y: number } {
  return readOuterTopLeft(outer)
}

function readLogicalTopLeftFromOuter(outer: Konva.Group): { x: number; y: number } {
  return toLogicalPosition(readVisualTopLeftFromOuter(outer))
}

const displayPosition = computed(() => {
  const livePosition = store.liveDragPositions[props.element.id]

  if (livePosition) {
    return livePosition
  }

  if (dragPosition.value) {
    return dragPosition.value
  }

  return props.element.position
})

const outerGroupConfig = computed(() => ({
  ...getElementOuterGroupConfig(props.element),
  x: toVisualX(displayPosition.value.x),
  y: displayPosition.value.y,
  draggable:
    !props.element.locked &&
    !store.previewMode &&
    !isPhotoCropEditing.value &&
    !isPhotoDimmed.value &&
    !store.textEditingElementId &&
    (isAtActiveScope.value || isEditableListNumber.value),
}))

const innerGroupShellConfig = {
  id: getElementTransformNodeId(props.element.id),
}

function syncInnerFromElement(rotationDeg = props.element.rotation): void {
  if (isTransforming.value) {
    return
  }

  const inner = getTransformNode()
  if (!inner) {
    return
  }

  syncInnerTransformNode(inner, getPivotSize(), rotationDeg)
}

const pageContentClipConfig = computed(() => {
  // This clip assumes `position` is the element's absolute page position, which only holds at
  // root level — nested children use parent-relative coordinates, so skip it for them (their
  // content is already implicitly bounded by the root ancestor's own page clip).
  if (props.parentId != null) {
    return {}
  }

  return getElementPageClipConfig(
    {
      position: displayPosition.value,
      size: props.element.size,
      rotation: props.element.rotation,
      type: props.element.type,
    },
    store.pageWidth,
    store.pageHeight,
  )
})

const useSpreadSplit = computed(
  () =>
    // Fold-spanning is a root/page-level concept expressed in absolute page coordinates — nested
    // children use parent-relative coordinates, so they never split; they render normally within
    // their (already correctly positioned, via Konva's own nested transforms) parent.
    props.parentId == null &&
    store.isSpreadPage &&
    props.element.type !== 'shape-line' &&
    elementSpansSpreadFold(
      {
        position: displayPosition.value,
        size: props.element.size,
        rotation: props.element.rotation,
      },
      store.pageWidth,
      store.pageHeight,
    ),
)

/** Split rendering pauses during live transform — visuals move inside the transform group. */
const showSpreadSplitVisuals = computed(() => useSpreadSplit.value && !isTransforming.value)

const showTransformGroupVisuals = computed(
  () => !useSpreadSplit.value || isTransforming.value,
)

const transformPreviewClipConfig = computed(() => {
  // While the angle is still moving, the stored rotation is the old one. A clip built from it
  // would cut the text mid-gesture. The page polygon is applied again once the angle is saved.
  const rotating =
    isTransforming.value &&
    (activeTransformerAnchor.value === 'rotater' || Math.abs(props.element.rotation) > 0.001)
  if (isTransforming.value && (useSpreadSplit.value || rotating)) {
    return undefined
  }

  return pageContentClipConfig.value
})

const spreadSplitLeftClipConfig = computed(() =>
  getSpreadSplitLeftClipConfig(
    { position: displayPosition.value, size: props.element.size },
    store.pageHeight,
  ),
)

const spreadSplitRightClipConfig = computed(() =>
  getSpreadSplitRightClipConfig(
    { position: displayPosition.value, size: props.element.size },
    store.pageHeight,
  ),
)

const spreadSplitVisualsConfig = computed(() =>
  getSpreadSplitVisualsConfig({
    size: props.element.size,
    rotation: props.element.rotation,
  }),
)

/** Whether this node is directly interactive right now — root elements when nothing is isolated,
 * or direct children of the container currently being edited in isolation. Everything else (the
 * outer container's other descendants, siblings of an isolated group, etc.) must NOT be draggable
 * or clickable itself: otherwise Konva would drag whichever child the pointer happens to land on
 * instead of the group as a whole. */
const isAtActiveScope = computed(() => {
  if (orderCanvas) {
    return true
  }

  return (props.parentId ?? null) === (editorStore.groupEditingId ?? null)
})

/** Page number of a contents/list row. It stays clickable while the row itself is the selection,
 * so it can be moved and styled on its own. The title stays part of the row. */
const isEditableListNumber = computed(() => {
  if (orderCanvas || props.parentId == null || !editorStore.document) {
    return false
  }
  if (!isTextPlaceholderElement(props.element) || props.element.listRole !== 'number') {
    return false
  }
  const list = editorStore.findListOf(props.parentId)
  if (!list?.rows.some((row) => row.node.id === props.parentId)) {
    return false
  }
  const location = locateNode(editorStore.document.canvasData.elements, props.parentId)
  const groupParentId = location?.parent?.id ?? null
  return groupParentId === (editorStore.groupEditingId ?? null)
})

const isContainerElement = computed(() => isGroupElement(props.element))
const groupChildren = computed(() =>
  isGroupElement(props.element) ? (props.element as GroupElement).children : [],
)

/** Smart guides only ever compare against siblings sharing the same parent (Figma-like scoping) —
 * order-builder has no nesting, so its flat element list is already "siblings". */
const smartGuideCandidates = computed(() => {
  if (orderCanvas) {
    return store.elements
  }

  return getSiblings(editorStore.elements, props.element.id)
})

function isActiveGroupDrag(): boolean {
  return (
    store.isMultiSelection &&
    store.isElementSelected(props.element.id) &&
    !props.element.locked
  )
}

function getGroupDragTargets(): Array<{ id: string; x: number; y: number }> {
  return store.alignableSelectedElements.map((element) => ({
    id: element.id,
    x: element.position.x,
    y: element.position.y,
  }))
}



const photoUrl = computed(() => {

  if (props.element.type !== 'photo-placeholder') {

    return null

  }



  const url = getPlaceholderPhotoUrl(props.element, props.element.defaultImageUrl)

  return url ? resolveAssetUrl(url) : null

})

const frameUrl = computed(() => {
  if (props.element.type !== 'photo-placeholder') {
    return null
  }

  return props.element.frame?.imageUrl ?? null
})

const frameSliceConfigs = computed(() => getPhotoFrameImageConfigs(props.element))



const displayText = computed(() => {
  if (orderCanvas && isTextPlaceholderElement(props.element)) {
    return getPlaceholderDisplayText(props.element, orderCanvas.getTextValue(props.element.id))
  }

  return getPlaceholderDisplayText(props.element)
})

const hitAreaConfig = computed(() => getElementHitAreaConfig(props.element))



const photoRectConfig = computed(() =>
  getPhotoPlaceholderRectConfig(props.element, {
    showEditorChrome: !store.previewMode,
  }),
)

const photoIconLines = computed(() => getPhotoPlaceholderIconLines(props.element))

const photoEmptyHintConfig = computed(() => getPhotoPlaceholderEmptyHintConfig(props.element))

const photoDropHighlightConfig = computed(() =>
  getPhotoDropHighlightConfig(
    props.element,
    store.photoDropTargetId === props.element.id && !store.previewMode,
  ),
)

const isPhotoCropEditing = computed(
  () => photoCropEditingElementId.value === props.element.id,
)

const isPhotoDimmed = computed(() => photoDimElementId.value === props.element.id)

const photoClipConfig = computed(() => getPhotoClipGroupConfig(props.element))

/** Non-zero imageRotation is applied in display space, so the committed photo has to be clipped
 * to the frame the same way crop mode clips its inside layer. Unrotated photos stay on the
 * source-crop path and do not need this wrapper. */
const photoFrameClipConfig = computed(() => {
  if (props.element.type !== 'photo-placeholder' || Math.abs(props.element.imageRotation ?? 0) <= 0.001) {
    return null
  }

  return photoClipConfig.value
})

const photoMaskClipConfig = computed(() => getPhotoMaskClipConfig(props.element))

const photoRepositionOutsideConfig = computed(() => {
  if (!loadedImage.value || props.element.type !== 'photo-placeholder' || !isPhotoDimmed.value) {
    return null
  }

  return getPhotoRepositionLayerConfig(props.element, loadedImage.value, 'outside')
})

const photoRepositionPanHitConfig = computed(() => {
  if (!loadedImage.value || props.element.type !== 'photo-placeholder' || !isPhotoDimmed.value) {
    return null
  }

  const config = getPhotoRepositionPanHitConfig(props.element, loadedImage.value)

  if (!config) {
    return null
  }

  return {
    ...config,
    listening: !activePhotoScaleCorner.value,
  }
})

const photoPlaceholderPanHitConfig = computed(() => {
  if (props.element.type !== 'photo-placeholder' || !isPhotoDimmed.value) {
    return null
  }

  const config = getPhotoPlaceholderPanHitConfig(props.element)

  if (!config) {
    return null
  }

  return {
    ...config,
    listening: !activePhotoScaleCorner.value,
  }
})

const photoRepositionInsideConfig = computed(() => {
  if (!loadedImage.value || props.element.type !== 'photo-placeholder' || !isPhotoDimmed.value) {
    return null
  }

  return getPhotoRepositionLayerConfig(props.element, loadedImage.value, 'inside')
})

const photoDimBorderConfig = computed(() =>
  getPhotoDimBorderConfig(props.element, isPhotoDimmed.value && Boolean(photoUrl.value)),
)

const photoMaskOutlineConfig = computed(() =>
  getPhotoMaskOutlineConfig(props.element, isPhotoDimmed.value && Boolean(photoUrl.value)),
)

const photoBorderDrawNodes = computed(() => getPhotoBorderDrawNodes(props.element))

const photoRepositionBoundsConfig = computed(() => {
  if (!loadedImage.value || props.element.type !== 'photo-placeholder' || !isPhotoDimmed.value) {
    return null
  }

  return getPhotoRepositionBoundsConfig(props.element, loadedImage.value)
})

const photoScaleHandles = computed(() => {
  if (!loadedImage.value || props.element.type !== 'photo-placeholder' || !isPhotoDimmed.value) {
    return []
  }

  return getPhotoScaleHandleConfigs(props.element, loadedImage.value)
})

const photoRotateHandleConfig = computed(() => {
  if (!loadedImage.value || props.element.type !== 'photo-placeholder' || !isPhotoDimmed.value) {
    return null
  }

  return getPhotoRotateHandleConfig(props.element)
})

const photoCropBorderConfig = computed(() =>
  getPhotoCropEditingBorderConfig(props.element, isPhotoCropEditing.value),
)



const photoImageConfig = computed(() => {
  if (!loadedImage.value || props.element.type !== 'photo-placeholder') {
    return null
  }

  return getPhotoImageKonvaConfig(props.element, loadedImage.value)
})

const photoResolutionBadge = computed(() => {
  if (
    store.previewMode ||
    props.element.type !== 'photo-placeholder' ||
    !loadedImage.value ||
    isPhotoCropEditing.value ||
    isPhotoDimmed.value
  ) {
    return null
  }

  const { width, height } = getImagePixelSize(loadedImage.value)

  return buildPhotoResolutionBadge(
    props.element,
    { width, height },
    props.parentId == null
      ? { width: store.pageWidth, height: store.pageHeight }
      : undefined,
  )
})



const shapeRectConfig = computed(() => getShapeRectConfig(props.element))

const shapeCircleConfig = computed(() => getShapeCircleConfig(props.element))

const shapeLineConfig = computed(() => getShapeLineConfig(props.element))

const shapeExtraNodes = computed(() => getShapeExtraNodes(props.element))

const shapeExtraNodesBehind = computed(() =>
  shapeExtraNodes.value.filter((node) => node.layer === 'behind'),
)

const shapeExtraNodesFront = computed(() =>
  shapeExtraNodes.value.filter((node) => node.layer === 'front'),
)

const textConfig = computed(() => {
  // Fonts finishing their load must rebuild the wrap. The saved box does not move.
  void textFontRevision.value
  return getTextConfig(props.element, displayText.value)
})

const textEchoLayerConfigs = computed(() => {
  void textFontRevision.value
  return getTextEchoLayerConfigs(props.element, displayText.value)
})

// Always returns a config (never null) whenever the element is text, toggling visible instead of
// adding/removing the node later — see the comment on getTextEchoLayerConfigs for why: Konva's vue
// bindings append a node to its parent the instant it first mounts, so a rect that only starts
// mounting once the user picks the 'background' effect would render on top of the already-mounted
// text instead of behind it.
const textBackgroundConfig = computed(() => {
  if (!isTextPlaceholderElement(props.element)) {
    return null
  }

  const effect = props.element.effect
  const isBackground = effect?.type === 'background'
  const { color, cornerRadius, padding, opacity } = effect?.type === 'background'
    ? effect.params
    : { color: 'transparent', cornerRadius: 0, padding: 0, opacity: 0 }

  return {
    x: -padding,
    y: -padding,
    width: props.element.size.width + padding * 2,
    height: props.element.size.height + padding * 2,
    fill: color,
    opacity: opacity / 100,
    cornerRadius,
    listening: false,
    visible: isBackground,
  }
})

const isEditingText = computed(
  () => store.textEditingElementId === props.element.id,
)

provide(EDITOR_ELEMENT_VISUALS_KEY, {
  photoRectConfig,
  photoUrl,
  photoIconLines,
  showPhotoEditorChrome: computed(() => !store.previewMode),
  photoEmptyHintConfig,
  photoDropHighlightConfig,
  photoImageConfig,
  loadedImage,
  isPhotoCropEditing,
  isPhotoDimmed,
  photoRepositionOutsideConfig,
  photoClipConfig,
  photoFrameClipConfig,
  photoMaskClipConfig,
  photoRepositionInsideConfig,
  photoDimBorderConfig,
  photoMaskOutlineConfig,
  photoBorderDrawNodes,
  frameSliceConfigs,
  loadedFrameImage,
  shapeRectConfig,
  shapeCircleConfig,
  shapeLineConfig,
  shapeExtraNodesBehind,
  shapeExtraNodesFront,
  textConfig,
  textEchoLayerConfigs,
  textBackgroundConfig,
  isEditingText,
  photoResolutionBadge,
})

const isSelected = computed(() => store.isElementSelected(props.element.id))

const showSelectionOutline = computed(
  () =>
    isSelected.value &&
    !store.previewMode &&
    (store.isMultiSelection || props.element.locked),
)

// Same "required + not filled" rule the structure-panel badge and submit validation already use
// (`isPlaceholderFilled`, called here with no separate order-context value since the advanced
// editor bakes the current value straight into the element's own `defaultText`/`defaultImageUrl`
// — there's no other value source to pass) — so a page that reads "incomplete" there always shows
// exactly which element is the reason right here on the canvas. Only meaningful with `orderCanvas`
// present (a real customer order) — in the admin TEMPLATE editor every photo/text placeholder is
// "empty" by definition (it's defining a slot, not holding real content), so without this gate
// every single required element on every template would show the warning outline unconditionally.
const isRequiredAndUnfilled = computed(() => {
  const element = props.element
  if (!orderCanvas || !isFillableElement(element)) {
    return false
  }

  const isRequired = Boolean((element as { required?: boolean }).required)
  if (!isRequired) {
    return false
  }

  return !isPlaceholderFilled(element, undefined)
})

const requiredEmptyOutlineConfig = computed(() => {
  if (store.previewMode || !isRequiredAndUnfilled.value) {
    return null
  }

  return {
    x: 0,
    y: 0,
    width: Math.max(props.element.size.width, 1),
    height: Math.max(props.element.size.height, 1),
    stroke: '#e5484d',
    strokeWidth: 2,
    dash: [6, 4],
    listening: false,
  }
})

const selectionOutlineConfig = computed(() => {
  if (!showSelectionOutline.value) {
    return null
  }

  return {
    ...selectionOutlineBounds(props.element),
    stroke: '#111111',
    strokeWidth: 1,
    dash: [4, 4],
    listening: false,
  }
})

watch(
  () => [props.element.position.x, props.element.position.y],
  ([x, y]) => {
    if (
      dragPosition.value ||
      store.liveDragPositions[props.element.id] ||
      isTransforming.value
    ) {
      return
    }

    const outer = getOuterNode()
    if (!outer) {
      return
    }

    const visualTopLeft = toVisualPosition({ x, y })
    if (
      Math.abs(outer.x() - visualTopLeft.x) > 0.01 ||
      Math.abs(outer.y() - y) > 0.01
    ) {
      applyOuterPosition(outer, { x, y })
      outer.getLayer()?.batchDraw()
    }
  },
)

watch(
  () => props.element.rotation,
  (rotation) => {
    if (isTransforming.value) {
      return
    }

    syncInnerFromElement(rotation)
  },
)

watch(
  () => [props.element.size.width, props.element.size.height],
  () => {
    if (isTransforming.value) {
      return
    }

    syncInnerFromElement()
  },
  { immediate: true },
)

onMounted(() => {
  nextTick(() => {
    syncInnerFromElement()
  })
})



watch(
  photoUrl,
  async (url) => {
    loadedImage.value = null

    if (!url) {
      return
    }

    try {
      loadedImage.value = await trackImageLoad(loadHtmlImage(url))
      if (loadedImage.value && props.element.type === 'photo-placeholder') {
        store.registerPhotoImageDimensions(props.element.id, {
          width: loadedImage.value.naturalWidth,
          height: loadedImage.value.naturalHeight,
        })
      }
      outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
    } catch {
      loadedImage.value = null
    }
  },
  { immediate: true },
)

watch(
  frameUrl,
  async (url) => {
    loadedFrameImage.value = null

    if (!url) {
      return
    }

    try {
      loadedFrameImage.value = await trackImageLoad(loadHtmlImage(url))
      outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
    } catch {
      loadedFrameImage.value = null
    }
  },
  { immediate: true },
)

watch(isPhotoDimmed, (active) => {
  if (!active) {
    resetStageCursor()
  }

  nextTick(() => {
    outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
  })
})

function getStageContainer(): HTMLElement | null {
  return outerGroupRef.value?.getNode()?.getStage()?.container() ?? null
}

function setStageCursor(cursor: string): void {
  const container = getStageContainer()

  if (container) {
    container.style.cursor = cursor
  }
}

function resetStageCursor(): void {
  setStageCursor('')
}

function handlePhotoScaleHandleEnter(corner: PhotoScaleCorner): void {
  setStageCursor(getPhotoScaleCornerCursor(corner, props.element.rotation))
}

function handlePhotoScaleHandleLeave(): void {
  if (photoScalePointerState.value) {
    return
  }

  resetStageCursor()
}

function handlePhotoPanHitEnter(): void {
  if (photoScalePointerState.value) {
    return
  }

  setStageCursor('grab')
}

function handlePhotoPanHitLeave(): void {
  if (photoRepositionDragOrigin.value || photoScalePointerState.value) {
    return
  }

  resetStageCursor()
}

function isPhotoRepositionChildTarget(target: Konva.Node): boolean {
  let node: Konva.Node | null = target

  while (node) {
    const name = node.name()

    if (name === 'photo-scale-handle' || name === 'photo-reposition-pan' || name === 'photo-placeholder-pan') {
      return true
    }

    node = node.parent
  }

  return false
}

function tryStartPhotoDimFromClick(event: Konva.KonvaEventObject<MouseEvent | TouchEvent>): boolean {
  if (photoDimElementId.value === props.element.id) {
    return false
  }

  if (!isPhotoPlaceholderElement(props.element) || !photoUrl.value) {
    return false
  }

  const now = Date.now()

  if (now - lastPhotoClickAt.value < PHOTO_DOUBLE_CLICK_MS) {
    lastPhotoClickAt.value = 0
    event.cancelBubble = true
    store.startPhotoDim(props.element.id)
    nextTick(() => {
      outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
    })
    return true
  }

  lastPhotoClickAt.value = now
  return false
}

function handleSelect(event: Konva.KonvaEventObject<MouseEvent | TouchEvent>): void {
  if (store.previewMode || store.textEditingElementId || photoCropEditingElementId.value) {
    return
  }

  if (!isAtActiveScope.value) {
    if (isEditableListNumber.value) {
      event.cancelBubble = true
      store.selectElement(props.element.id)
    }
    // Otherwise don't cancelBubble, so the event reaches the enclosing container.
    return
  }

  if (isPhotoRepositionChildTarget(event.target)) {
    return
  }

  if (editorStore.pageBackgroundCropEditing) {
    if (isPageBackgroundCropTransformerTarget(event.target)) {
      return
    }

    editorStore.stopPageBackgroundCropEditing()
  }

  if (photoDimElementId.value === props.element.id) {
    event.cancelBubble = true
    return
  }

  if (photoDimElementId.value) {
    store.stopPhotoDim()
  }

  if (tryStartPhotoDimFromClick(event)) {
    return
  }

  event.cancelBubble = true

  const nativeEvent = event.evt
  const shiftKey = 'shiftKey' in nativeEvent ? nativeEvent.shiftKey : false

  if (shiftKey || editorStore.multiSelectMode) {
    store.toggleElementSelection(props.element.id)
    return
  }

  if (store.isElementSelected(props.element.id) && store.isMultiSelection) {
    return
  }

  store.selectElement(props.element.id)
}

function handleDblClick(event: Konva.KonvaEventObject<MouseEvent | TouchEvent>): void {
  if (store.previewMode || props.element.locked) {
    return
  }

  if (isEditableListNumber.value) {
    event.cancelBubble = true
    return
  }

  if (!isAtActiveScope.value) {
    return
  }

  if (!orderCanvas && isGroupElement(props.element)) {
    event.cancelBubble = true
    editorStore.stepIntoGroupEditing(props.element.id)
    return
  }

  if (isPhotoPlaceholderElement(props.element) && photoUrl.value) {
    event.cancelBubble = true
    lastPhotoClickAt.value = 0
    store.startPhotoDim(props.element.id)
    nextTick(() => {
      outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
    })
    return
  }

  if (isPhotoPlaceholderElement(props.element) && !photoUrl.value && orderCanvas) {
    event.cancelBubble = true
    orderCanvas.promptPhotoUpload(props.element.id)
    return
  }

  if (!isTextPlaceholderElement(props.element)) {
    return
  }

  event.cancelBubble = true
  store.startTextEditing(props.element.id)
}

function stopPhotoPanPointerTracking(): void {
  window.removeEventListener('mousemove', handlePhotoPanPointerMove)
  window.removeEventListener('mouseup', handlePhotoPanPointerUp)
  window.removeEventListener('touchmove', handlePhotoPanPointerMove)
  window.removeEventListener('touchend', handlePhotoPanPointerUp)
}

function applyPhotoPanFromPointer(): void {
  const origin = photoRepositionDragOrigin.value

  if (
    !origin ||
    props.element.type !== 'photo-placeholder' ||
    !loadedImage.value
  ) {
    return
  }

  const local = getPointerInElementLocal()

  if (!local) {
    return
  }

  const { width: imageWidth, height: imageHeight } = getImagePixelSize(loadedImage.value)
  const box = getPhotoRenderBox(props.element.frame, props.element.size.width, props.element.size.height)
  const nextCrop = computePhotoCropFromPanDelta(
    box.width,
    box.height,
    imageWidth,
    imageHeight,
    resolvePhotoRenderFitMode(props.element.fitMode),
    {
      cropX: origin.cropX,
      cropY: origin.cropY,
      imageScale: props.element.imageScale ?? 1,
    },
    local.x - origin.pointerX,
    local.y - origin.pointerY,
  )

  store.updatePhotoCrop(props.element.id, nextCrop, { live: true })
}

function handlePhotoPanPointerMove(event: MouseEvent | TouchEvent): void {
  if (!photoRepositionDragOrigin.value) {
    return
  }

  event.preventDefault()
  setStageCursor('grabbing')
  applyPhotoPanFromPointer()
  outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
}

function handlePhotoPanPointerUp(): void {
  if (!photoRepositionDragOrigin.value) {
    return
  }

  photoRepositionDragOrigin.value = null
  stopPhotoPanPointerTracking()
  setStageCursor(isPhotoDimmed.value ? 'grab' : '')
  store.finalizeLiveTransform()
  outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
}

function handlePhotoPanPointerDown(
  event: Konva.KonvaEventObject<MouseEvent | TouchEvent>,
): void {
  if (props.element.type !== 'photo-placeholder' || activePhotoScaleCorner.value) {
    return
  }

  event.cancelBubble = true
  event.evt.preventDefault()

  const local = getPointerInElementLocal()

  if (!local) {
    return
  }

  photoRepositionDragOrigin.value = {
    cropX: props.element.cropX,
    cropY: props.element.cropY,
    pointerX: local.x,
    pointerY: local.y,
  }
  setStageCursor('grabbing')
  stopPhotoPanPointerTracking()
  window.addEventListener('mousemove', handlePhotoPanPointerMove)
  window.addEventListener('mouseup', handlePhotoPanPointerUp)
  window.addEventListener('touchmove', handlePhotoPanPointerMove, { passive: false })
  window.addEventListener('touchend', handlePhotoPanPointerUp)
}

function getPointerInElementLocal(): { x: number; y: number } | null {
  const group = getTransformNode()
  const stage = group?.getStage()
  const pointer = stage?.getPointerPosition()

  if (!group || !pointer) {
    return null
  }

  return group.getAbsoluteTransform().copy().invert().point(pointer)
}

function applyPhotoScaleFromPointer(corner: PhotoScaleCorner): void {
  const local = getPointerInElementLocal()

  if (!local || props.element.type !== 'photo-placeholder' || !loadedImage.value) {
    return
  }

  const { width: imageWidth, height: imageHeight } = getImagePixelSize(loadedImage.value)
  const box = getPhotoRenderBox(props.element.frame, props.element.size.width, props.element.size.height)
  const nextCrop = computePhotoCropFromCornerDrag(
    box.width,
    box.height,
    imageWidth,
    imageHeight,
    resolvePhotoRenderFitMode(props.element.fitMode),
    getPhotoCropState(props.element),
    corner,
    local.x - box.x,
    local.y - box.y,
  )

  store.updatePhotoCrop(props.element.id, nextCrop, { live: true })
}

function stopPhotoScalePointerTracking(): void {
  window.removeEventListener('mousemove', handlePhotoScalePointerMove)
  window.removeEventListener('mouseup', handlePhotoScalePointerUp)
  window.removeEventListener('touchmove', handlePhotoScalePointerMove)
  window.removeEventListener('touchend', handlePhotoScalePointerUp)
}

function handlePhotoScalePointerMove(event: MouseEvent | TouchEvent): void {
  if (!photoScalePointerState.value) {
    return
  }

  event.preventDefault()
  setStageCursor(
    getPhotoScaleCornerCursor(
      photoScalePointerState.value.corner,
      props.element.rotation,
    ),
  )
  applyPhotoScaleFromPointer(photoScalePointerState.value.corner)
  outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
}

function handlePhotoScalePointerUp(): void {
  if (!photoScalePointerState.value) {
    return
  }

  const corner = photoScalePointerState.value.corner
  photoScalePointerState.value = null
  activePhotoScaleCorner.value = null
  stopPhotoScalePointerTracking()
  setStageCursor(getPhotoScaleCornerCursor(corner, props.element.rotation))
  store.finalizeLiveTransform()
  outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
}

function handlePhotoScalePointerDown(
  corner: PhotoScaleCorner,
  event: Konva.KonvaEventObject<MouseEvent | TouchEvent>,
): void {
  if (props.element.type !== 'photo-placeholder') {
    return
  }

  event.cancelBubble = true
  event.evt.preventDefault()

  activePhotoScaleCorner.value = corner
  photoScalePointerState.value = { corner }
  setStageCursor(getPhotoScaleCornerCursor(corner, props.element.rotation))
  stopPhotoScalePointerTracking()
  window.addEventListener('mousemove', handlePhotoScalePointerMove)
  window.addEventListener('mouseup', handlePhotoScalePointerUp)
  window.addEventListener('touchmove', handlePhotoScalePointerMove, { passive: false })
  window.addEventListener('touchend', handlePhotoScalePointerUp)
  applyPhotoScaleFromPointer(corner)
  outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
}

const isPhotoRotatePointerActive = ref(false)

function applyPhotoRotationFromPointer(): void {
  const local = getPointerInElementLocal()

  if (!local || props.element.type !== 'photo-placeholder') {
    return
  }

  const box = getPhotoRenderBox(props.element.frame, props.element.size.width, props.element.size.height)
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const angleDeg = (Math.atan2(local.y - cy, local.x - cx) * 180) / Math.PI + 90
  const rotation = normalizeElementRotation(angleDeg, props.element.imageRotation)

  store.updateElement(props.element.id, { imageRotation: rotation }, { live: true })
}

function stopPhotoRotatePointerTracking(): void {
  window.removeEventListener('mousemove', handlePhotoRotatePointerMove)
  window.removeEventListener('mouseup', handlePhotoRotatePointerUp)
  window.removeEventListener('touchmove', handlePhotoRotatePointerMove)
  window.removeEventListener('touchend', handlePhotoRotatePointerUp)
}

function handlePhotoRotatePointerMove(event: MouseEvent | TouchEvent): void {
  if (!isPhotoRotatePointerActive.value) {
    return
  }

  event.preventDefault()
  setStageCursor(buildRotateCursorStyle(props.element.type === 'photo-placeholder' ? props.element.imageRotation : 0))
  applyPhotoRotationFromPointer()
  outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
}

function handlePhotoRotatePointerUp(): void {
  if (!isPhotoRotatePointerActive.value) {
    return
  }

  isPhotoRotatePointerActive.value = false
  stopPhotoRotatePointerTracking()
  resetStageCursor()
  store.finalizeLiveTransform()
  outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
}

function handlePhotoRotatePointerDown(event: Konva.KonvaEventObject<MouseEvent | TouchEvent>): void {
  if (props.element.type !== 'photo-placeholder') {
    return
  }

  event.cancelBubble = true
  event.evt.preventDefault()

  isPhotoRotatePointerActive.value = true
  setStageCursor(buildRotateCursorStyle(props.element.imageRotation))
  stopPhotoRotatePointerTracking()
  window.addEventListener('mousemove', handlePhotoRotatePointerMove)
  window.addEventListener('mouseup', handlePhotoRotatePointerUp)
  window.addEventListener('touchmove', handlePhotoRotatePointerMove, { passive: false })
  window.addEventListener('touchend', handlePhotoRotatePointerUp)
  applyPhotoRotationFromPointer()
  outerGroupRef.value?.getNode()?.getLayer()?.batchDraw()
}

function handlePhotoRotateHandleEnter(): void {
  setStageCursor(buildRotateCursorStyle(props.element.type === 'photo-placeholder' ? props.element.imageRotation : 0))
}

function handlePhotoRotateHandleLeave(): void {
  if (isPhotoRotatePointerActive.value) {
    return
  }

  resetStageCursor()
}

function applySnapToOuter(outer: Konva.Group): void {
  if (props.parentId != null) {
    // Nested children: grid size and smart guides are both defined in page-absolute terms, which
    // don't correspond to a child's small LOCAL (parent-relative) coordinates. Imperatively
    // overwriting the node's position from either fights Konva's own native per-tick drag
    // recomputation (which already correctly composes the full nested-transform chain), producing
    // visible jitter. Leave Konva's native positioning untouched for nested drags.
    store.clearSmartGuideLines()
    return
  }

  let { x, y } = readLogicalTopLeftFromOuter(outer)
  let snappedX = false
  let snappedY = false

  if (store.smartGuidesEnabled) {
    const result = computeSmartGuidesSnap({
      x,
      y,
      width: props.element.size.width,
      height: props.element.size.height,
      pageWidth: store.pageWidth,
      pageHeight: store.pageHeight,
      otherElements: smartGuideCandidates.value,
      excludeId: props.element.id,
    })

    x = result.x
    y = result.y
    snappedX = result.snappedX
    snappedY = result.snappedY

    store.setSmartGuideLines({
      vertical: result.verticalGuides,
      horizontal: result.horizontalGuides,
      spreadSide: result.spreadSide,
    })
  } else {
    store.clearSmartGuideLines()
  }

  if (store.snapToGridEnabled) {
    if (!snappedX) {
      x = store.snapCoordinate(x)
    }
    if (!snappedY) {
      y = store.snapCoordinate(y)
    }
  }

  applyOuterPosition(outer, { x, y })
}

/** Konva bubbles dragstart/dragmove/dragend/transform* up the node tree, so an ancestor
 * EditorElementNode's own handlers ALSO fire for a descendant's drag/transform gesture (with
 * `event.target` still pointing at the descendant) — ignore anything that didn't originate on
 * this instance's own node, otherwise the ancestor's handler fights the descendant's over the
 * same node's position every tick. */
function isOwnDragEvent(event: Konva.KonvaEventObject<unknown>): boolean {
  return event.target === getOuterNode()
}

function handleDragStart(event: Konva.KonvaEventObject<DragEvent>): void {
  if (!isOwnDragEvent(event)) {
    return
  }

  if (isPhotoRepositionChildTarget(event.target)) {
    return
  }

  dragPosition.value = {
    x: props.element.position.x,
    y: props.element.position.y,
  }

  if (isActiveGroupDrag()) {
    groupDragSnapshot.value = Object.fromEntries(
      getGroupDragTargets().map((target) => [
        target.id,
        toVisualPosition({ x: target.x, y: target.y }),
      ]),
    )
    return
  }

  groupDragSnapshot.value = null
}

function handleDragMove(event: Konva.KonvaEventObject<DragEvent>): void {
  if (!isOwnDragEvent(event)) {
    return
  }

  const outer = event.target as Konva.Group
  applySnapToOuter(outer)

  if (groupDragSnapshot.value) {
    const origin = groupDragSnapshot.value[props.element.id]

    if (!origin) {
      return
    }

    const current = readVisualTopLeftFromOuter(outer)
    const deltaX = current.x - origin.x
    const deltaY = current.y - origin.y
    const livePositions: Record<string, { x: number; y: number }> = {}

    for (const [id, startPosition] of Object.entries(groupDragSnapshot.value)) {
      livePositions[id] = {
        x: startPosition.x + deltaX,
        y: startPosition.y + deltaY,
      }
    }

    store.setLiveDragPositions(
      Object.fromEntries(
        Object.entries(livePositions).map(([id, position]) => [
          id,
          toLogicalPosition(position),
        ]),
      ),
    )
    dragPosition.value = toLogicalPosition(livePositions[props.element.id])
    return
  }

  const nextPosition = readLogicalTopLeftFromOuter(outer)

  dragPosition.value = nextPosition
  store.setLiveDragPosition(props.element.id, nextPosition)
}

function handleDragEnd(event: Konva.KonvaEventObject<DragEvent>): void {
  if (!isOwnDragEvent(event)) {
    return
  }

  const outer = event.target as Konva.Group
  applySnapToOuter(outer)
  store.clearSmartGuideLines()

  if (groupDragSnapshot.value) {
    const origin = groupDragSnapshot.value[props.element.id]

    if (!origin) {
      groupDragSnapshot.value = null
      dragPosition.value = null
      store.clearLiveDragPositions()
      return
    }

    const current = readVisualTopLeftFromOuter(outer)
    const deltaX = current.x - origin.x
    const deltaY = current.y - origin.y
    const patches = Object.entries(groupDragSnapshot.value).map(([id, startPosition]) => ({
      id,
      position: toLogicalPosition({
        x: startPosition.x + deltaX,
        y: startPosition.y + deltaY,
      }),
    }))

    groupDragSnapshot.value = null
    dragPosition.value = null
    store.clearLiveDragPositions(patches.map((patch) => patch.id))
    store.moveElementsPositions(patches)
    return
  }

  store.clearLiveDragPosition(props.element.id)

  const nextPosition = readLogicalTopLeftFromOuter(outer)

  dragPosition.value = null

  store.updateElement(props.element.id, {
    position: nextPosition,
  })
}

function bakeListRowWidthFromNode(
  inner: Konva.Group,
  anchor: string | null,
): { width: number; height: number; position: { x: number; y: number } } | null {
  const outer = getOuterNode()
  if (!outer) {
    return null
  }

  const rawWidth = Math.abs(inner.width() * inner.scaleX())
  const height = Math.max(8, props.element.size.height)
  const width = Math.max(MIN_TEXT_BOX_WIDTH, rawWidth)
  const centerX = outer.x() + inner.x()
  const centerY = outer.y() + inner.y()
  let left = centerX - rawWidth / 2
  if (anchor === 'middle-left') {
    left = centerX + rawWidth / 2 - width
  }

  const position = toLogicalPosition({
    x: left,
    y: centerY - height / 2,
  })

  applyOuterTopLeftPosition(outer, left, centerY - height / 2)
  syncInnerTransformNode(inner, { width, height }, props.element.rotation)
  return { width, height, position }
}

function bakeBoxTransformFromNode(
  inner: Konva.Group,
): {
  width: number
  height: number
  rotation: number
  position: { x: number; y: number }
} | null {
  const outer = getOuterNode()
  if (!outer) {
    return null
  }

  const scaleX = inner.scaleX()
  const scaleY = inner.scaleY()
  const isResizing = Math.abs(scaleX - 1) >= 0.001 || Math.abs(scaleY - 1) >= 0.001

  if (!isResizing) {
    return null
  }

  const baseWidth = inner.width() > 0 ? inner.width() : props.element.size.width
  const baseHeight = inner.height() > 0 ? inner.height() : props.element.size.height
  const minHeight = props.element.type === 'shape-line' ? 0 : 8
  const newWidth = Math.max(8, Math.abs(baseWidth * scaleX))
  const newHeight = Math.max(minHeight, Math.abs(baseHeight * scaleY))
  const rotation = inner.rotation()
  // inner.x/y is the center in the outer group. A left-edge shrink moves it
  // right so the right edge stays; writing the old top-left back would jump.
  const nextTopLeft = topLeftFromResizedCenter(
    { x: outer.x() + inner.x(), y: outer.y() + inner.y() },
    { width: newWidth, height: newHeight },
  )
  const position = {
    x:
      props.parentId != null
        ? nextTopLeft.x
        : spreadVisualXToLogical(
            nextTopLeft.x,
            store.pageWidth,
            store.pageHeight,
            newWidth,
          ),
    y: nextTopLeft.y,
  }

  applyOuterTopLeftPosition(outer, nextTopLeft.x, nextTopLeft.y)
  syncInnerTransformNode(inner, { width: newWidth, height: newHeight }, rotation)

  return { width: newWidth, height: newHeight, rotation, position }
}

// Called once, on pointer-up. During the drag the transformer only changes scale — folding
// that scale into width and height on every tick moved the anchors and jerked the frame.
// The center stays at `inner.x/y` (rotation is around that point).
function bakeTextTransformFromNode(
  inner: Konva.Group,
  anchor: string | null,
): { width: number; height: number; position: { x: number; y: number } } | null {
  const outer = getOuterNode()
  if (!outer) {
    return null
  }

  const scaleX = inner.scaleX()
  const rawWidth = Math.abs(inner.width() * scaleX)
  // Side handles scale X only. Multiplying height by scaleY would walk the box
  // a fraction of a pixel per tick whenever Konva's Y scale is not exactly 1.
  const height = Math.max(
    MIN_TEXT_BOX_HEIGHT,
    inner.height() > 0 ? inner.height() : props.element.size.height,
  )
  const centerX = outer.x() + inner.x()
  const centerY = outer.y() + inner.y()
  let left = centerX - rawWidth / 2
  const maxWidth = getTextMaxWidth(toLogicalX(left), store.pageWidth, store.pageHeight)
  const width = Math.max(MIN_TEXT_BOX_WIDTH, Math.min(rawWidth, maxWidth))

  // A clamped width keeps the edge the handle was not moving.
  if (anchor === 'middle-left') {
    left = centerX + rawWidth / 2 - width
  }

  const position = toLogicalPosition({
    x: left,
    y: centerY - height / 2,
  })

  const changed =
    Math.abs(width - props.element.size.width) > 0.5 ||
    Math.abs(height - props.element.size.height) > 0.5 ||
    Math.abs(position.x - props.element.position.x) > 0.5 ||
    Math.abs(position.y - props.element.position.y) > 0.5

  if (!changed && Math.abs(scaleX - 1) < 0.001 && Math.abs(inner.scaleY() - 1) < 0.001) {
    return null
  }

  applyOuterTopLeftPosition(outer, left, centerY - height / 2)
  syncInnerTransformNode(inner, { width, height }, props.element.rotation)

  const renderedText = inner.findOne('Text') as Konva.Text | undefined
  if (renderedText) {
    renderedText.width(Math.max(1, width - TEXT_BOX_PADDING * 2))
  }

  return { width, height, position }
}

function handleTransformStart(): void {
  const inner = getTransformNode()
  activeTransformerAnchor.value = inner ? getActiveTransformerAnchor(inner) : null
  isTransforming.value = true
}

function handleTransformEnd(event: Konva.KonvaEventObject<Event>): void {
  try {
    if (store.isMultiSelection) {
      return
    }

    const inner = event.target as Konva.Group
    const outer = getOuterNode()
    const activeAnchor = activeTransformerAnchor.value ?? getActiveTransformerAnchor(inner)
    const isText = isTextPlaceholderElement(props.element)
    const isListRow = isGroupElement(props.element) && Boolean(props.element.listId)
    const isTextRotation =
      isText &&
      (activeAnchor === 'rotater' || Math.abs(inner.rotation() - props.element.rotation) > 0.001)

    if (!outer) {
      return
    }

    store.clearSmartGuideLines()
    store.clearLiveDragPosition(props.element.id)

    const isResizing =
      Math.abs(inner.scaleX() - 1) > 0.001 || Math.abs(inner.scaleY() - 1) > 0.001
    let resizedBox: {
      width: number
      height: number
      rotation: number
      position: { x: number; y: number }
    } | null = null
    let bakedText: { width: number; height: number; position: { x: number; y: number } } | null =
      null

    if (isResizing && !isTextRotation) {
      if (isText) {
        bakedText = bakeTextTransformFromNode(inner, activeAnchor)
      } else if (isListRow) {
        // Side handles change the width only. Baking scaleY here is what stretched the frame
        // far below the words.
        bakedText = bakeListRowWidthFromNode(inner, activeAnchor)
      } else {
        resizedBox = bakeBoxTransformFromNode(inner)
      }
    }

    inner.scaleX(1)
    inner.scaleY(1)

    const size = getPivotSize()

    if (bakedText) {
      size.width = bakedText.width
      size.height = bakedText.height
    } else if (!isText) {
      size.width = Math.max(8, resizedBox?.width ?? inner.width())
      size.height = Math.max(
        props.element.type === 'shape-line' ? 0 : 8,
        resizedBox?.height ?? inner.height(),
      )
    }

    syncInnerTransformNode(
      inner,
      size,
      isText ? (isTextRotation ? inner.rotation() : props.element.rotation) : inner.rotation(),
    )

    let topLeft = bakedText
      ? bakedText.position
      : (resizedBox?.position ?? readLogicalTopLeftFromOuter(outer))

    // Snapping the origin after resizing translates the fixed edge, on both axes
    // for rotated photos. Keep the transformer's center and size together.
    const isPhoto = isPhotoPlaceholderElement(props.element)
    const resizedPhoto = resizedBox !== null && isPhoto
    if (store.snapToGridEnabled && !isTextRotation && !isPhoto) {
      topLeft = {
        x: store.snapCoordinate(topLeft.x),
        y: store.snapCoordinate(topLeft.y),
      }
      applyOuterPosition(outer, topLeft)
    }

    if (isListRow) {
      store.updateElement(
        props.element.id,
        bakedText
          ? {
              position: topLeft,
              size: { width: size.width, height: size.height },
            }
          : {
              position: topLeft,
              rotation: Math.round(inner.rotation()),
            },
        { skipTextLayoutRecalc: true },
      )
    } else if (isText) {
      store.updateElement(
        props.element.id,
        bakedText
          ? {
              textSizingMode: 'fixed',
              position: topLeft,
              size: { width: size.width, height: size.height },
            }
          : isTextRotation
            ? {
                position: topLeft,
                rotation: Math.round(inner.rotation()),
              }
            : {
                position: topLeft,
              },
        { skipTextLayoutRecalc: true },
      )
      // Journal fill keeps the width the handle just set and only changes the font.
      if (editorStore.textFitMode === 'shrink' && bakedText) {
        editorStore.refitTextFontToFrame(props.element.id)
      }
    } else {
      store.updateElement(
        props.element.id,
        {
          position: topLeft,
          size,
          rotation: isPhoto && activeAnchor !== 'rotater'
            ? props.element.rotation
            : Math.round(inner.rotation()),
        },
        { preservePhotoGeometry: isPhoto },
      )

      if (resizedPhoto) {
        store.resetPhotoCropOnResize(props.element.id)
      }
    }

    store.finalizeLiveTransform()
  } finally {
    isTransforming.value = false
    activeTransformerAnchor.value = null
  }
}

onBeforeUnmount(() => {
  stopPhotoPanPointerTracking()
  stopPhotoScalePointerTracking()
  stopPhotoRotatePointerTracking()
  photoRepositionDragOrigin.value = null
  photoScalePointerState.value = null
  activePhotoScaleCorner.value = null
  isPhotoRotatePointerActive.value = false
  resetStageCursor()
})

</script>


