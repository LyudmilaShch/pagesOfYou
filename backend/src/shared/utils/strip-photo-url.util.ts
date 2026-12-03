import type { CanvasElement, CanvasLeafElement } from '../types/canvas-data.types';
import { mapTree } from './element-tree.util';

/** Same file even when one side is a relative `/uploads/...` path and the other is absolute. */
export function samePhotoUrl(left: string, right: string): boolean {
  if (left === right) {
    return true;
  }
  const pathOf = (url: string) => url.match(/\/uploads\/[^\s?#]+/i)?.[0] ?? null;
  const leftPath = pathOf(left);
  const rightPath = pathOf(right);
  return Boolean(leftPath && rightPath && leftPath === rightPath);
}

export function readPhotoPlaceholderUrl(json: unknown): string | null {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    return null;
  }
  const url = (json as { url?: unknown }).url;
  return typeof url === 'string' && url.trim() ? url.trim() : null;
}

export interface StripPhotoUrlResult {
  elements: CanvasElement[];
  changed: boolean;
}

/**
 * Drops one photo URL from `photo-placeholder.defaultImageUrl` anywhere in the tree.
 * Does not accept a replacement document — the only mutation is clearing a matching slot.
 */
export function stripPhotoUrlFromElements(elements: CanvasElement[], url: string): StripPhotoUrlResult {
  const target = url.trim();
  if (!target) {
    return { elements, changed: false };
  }

  let changed = false;
  const next = mapTree(elements, (leaf) => {
    if (leaf.type !== 'photo-placeholder') {
      return leaf;
    }
    const current = leaf.defaultImageUrl?.trim();
    if (!current || !samePhotoUrl(current, target)) {
      return leaf;
    }
    changed = true;
    const cleared: CanvasLeafElement = {
      ...leaf,
      defaultImageUrl: null,
      cropX: 0,
      cropY: 0,
      imageScale: 1,
    };
    return cleared;
  });

  return { elements: changed ? next : elements, changed };
}
