/** A customer photo as stored on `UploadedFile`. Matching is by the public URL or the object key. */
export interface PhotoIdentity {
  id: string;
  storageKey: string;
  previewKey?: string | null;
  url: string;
  previewUrl?: string | null;
}

export interface PagePhotoSource {
  pageSnapshot: unknown;
  placeholderValues: Array<{ jsonValue: unknown }>;
}

export function urlUsesPhoto(url: string, photo: PhotoIdentity): boolean {
  const trimmed = url.trim();
  if (!trimmed) {
    return false;
  }
  if (photo.url && trimmed === photo.url) {
    return true;
  }
  if (photo.previewUrl && trimmed === photo.previewUrl) {
    return true;
  }
  return keyInUrl(trimmed, photo.storageKey) || keyInUrl(trimmed, photo.previewKey);
}

function keyInUrl(url: string, key: string | null | undefined): boolean {
  if (!key) {
    return false;
  }
  const path = url.split(/[?#]/)[0];
  return path === key || path.endsWith(`/${key}`);
}

/** Photo URLs baked into a canvas, a placeholder json blob, or a questionnaire answer. */
export function collectPhotoUrls(value: unknown): string[] {
  const urls: string[] = [];
  walk(value, urls);
  return urls;
}

function walk(node: unknown, urls: string[]): void {
  if (!node || typeof node !== 'object') {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      walk(item, urls);
    }
    return;
  }

  const record = node as Record<string, unknown>;
  if (
    record.type === 'photo-placeholder' &&
    typeof record.defaultImageUrl === 'string' &&
    record.defaultImageUrl.trim()
  ) {
    urls.push(record.defaultImageUrl);
  }
  if (typeof record.url === 'string' && record.url.trim()) {
    urls.push(record.url);
  }
  if (Array.isArray(record.urls)) {
    for (const item of record.urls) {
      if (typeof item === 'string' && item.trim()) {
        urls.push(item);
      }
    }
  }

  for (const child of Object.values(record)) {
    if (child && typeof child === 'object') {
      walk(child, urls);
    }
  }
}

export function usedPhotoIds(input: {
  pages: PagePhotoSource[];
  answers: Array<{ jsonValue: unknown }>;
  photos: PhotoIdentity[];
  fieldFileIds?: string[];
}): Set<string> {
  const urls = [
    ...input.pages.flatMap((page) => [
      ...collectPhotoUrls(page.pageSnapshot),
      ...page.placeholderValues.flatMap((value) => collectPhotoUrls(value.jsonValue)),
    ]),
    ...input.answers.flatMap((answer) => collectPhotoUrls(answer.jsonValue)),
  ];
  const ids = new Set<string>(input.fieldFileIds ?? []);
  for (const photo of input.photos) {
    if (urls.some((url) => urlUsesPhoto(url, photo))) {
      ids.add(photo.id);
    }
  }
  return ids;
}

/** Photos the COVER slot still needs. Interior pages and answers are ignored on purpose. */
export function coverPhotoIds(pages: Array<PagePhotoSource & { slotType: string; deletedAt?: Date | null }>, photos: PhotoIdentity[]): Set<string> {
  const active = pages.filter((page) => page.slotType === 'COVER' && !page.deletedAt);
  const covers = active.length > 0 ? active : pages.filter((page) => page.slotType === 'COVER');
  return usedPhotoIds({ pages: covers, answers: [], photos });
}

export interface StripResult<T> {
  value: T;
  changed: boolean;
}

/**
 * Drops one photo from canvas snapshots, placeholder json and questionnaire answers.
 * Decorative frame images (`imageUrl`) are left alone — only `defaultImageUrl`, `url` and `urls`.
 */
export function stripPhotoFromJson<T>(value: T, photo: PhotoIdentity): StripResult<T> {
  const walked = stripNode(value, photo);
  return { value: walked.value as T, changed: walked.changed };
}

function stripNode(value: unknown, photo: PhotoIdentity): { value: unknown; changed: boolean } {
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const walked = stripNode(item, photo);
      if (walked.changed) {
        changed = true;
      }
      return walked.value;
    });
    return { value: changed ? next : value, changed };
  }
  if (!value || typeof value !== 'object') {
    return { value, changed: false };
  }

  const record = value as Record<string, unknown>;
  let changed = false;
  const next: Record<string, unknown> = { ...record };

  if (
    record.type === 'photo-placeholder' &&
    typeof record.defaultImageUrl === 'string' &&
    urlUsesPhoto(record.defaultImageUrl, photo)
  ) {
    next.defaultImageUrl = null;
    next.cropX = 0;
    next.cropY = 0;
    next.imageScale = 1;
    changed = true;
  }

  if (typeof record.url === 'string' && urlUsesPhoto(record.url, photo)) {
    next.url = '';
    changed = true;
  }

  if (Array.isArray(record.urls)) {
    const urls = record.urls.filter((item) => typeof item !== 'string' || !urlUsesPhoto(item, photo));
    if (urls.length !== record.urls.length) {
      next.urls = urls;
      changed = true;
    }
  }

  for (const [key, child] of Object.entries(record)) {
    if (key === 'url' || key === 'urls' || key === 'defaultImageUrl') {
      continue;
    }
    if (child && typeof child === 'object') {
      const walked = stripNode(child, photo);
      if (walked.changed) {
        next[key] = walked.value;
        changed = true;
      }
    }
  }

  return { value: changed ? next : value, changed };
}
