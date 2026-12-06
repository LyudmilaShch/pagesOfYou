import { coverPhotoIds, stripPhotoFromJson, urlUsesPhoto, usedPhotoIds, type PhotoIdentity } from './photo-usage.util';

const photoA: PhotoIdentity = {
  id: 'a',
  storageKey: 'order-photos/a.jpg',
  previewKey: 'order-photos/a-preview.jpg',
  url: 'https://storage.yandexcloud.net/bucket/order-photos/a.jpg',
  previewUrl: 'https://storage.yandexcloud.net/bucket/order-photos/a-preview.jpg',
};

const photoB: PhotoIdentity = {
  id: 'b',
  storageKey: 'order-photos/b.jpg',
  previewKey: null,
  url: 'https://storage.yandexcloud.net/bucket/order-photos/b.jpg',
  previewUrl: null,
};

const photoC: PhotoIdentity = {
  id: 'c',
  storageKey: 'order-photos/c.jpg',
  previewKey: null,
  url: 'https://storage.yandexcloud.net/bucket/order-photos/c.jpg',
  previewUrl: null,
};

const frameUrl = 'https://storage.yandexcloud.net/bucket/photo-frames/frame.png';

function coverSnapshot(url: string) {
  return {
    elements: [
      {
        type: 'group',
        children: [
          {
            type: 'photo-placeholder',
            defaultImageUrl: url,
            frame: { imageUrl: frameUrl },
          },
        ],
      },
    ],
  };
}

describe('photo usage', () => {
  it('matches a photo by its public url, preview url or storage key', () => {
    expect(urlUsesPhoto(photoA.url, photoA)).toBe(true);
    expect(urlUsesPhoto(`${photoA.previewUrl}?v=1`, photoA)).toBe(true);
    expect(urlUsesPhoto('https://cdn.example/order-photos/b.jpg', photoB)).toBe(true);
    expect(urlUsesPhoto(frameUrl, photoA)).toBe(false);
    expect(urlUsesPhoto('', photoA)).toBe(false);
  });

  it('keeps a photo used on the cover, in a nested slot, in an answer or by a field link', () => {
    const pages = [
      {
        slotType: 'COVER',
        deletedAt: null,
        pageSnapshot: coverSnapshot(photoA.url),
        placeholderValues: [],
      },
      {
        slotType: 'SPREAD',
        deletedAt: null,
        pageSnapshot: { elements: [] },
        placeholderValues: [{ jsonValue: { url: photoB.url, cropX: 1 } }],
      },
    ];
    const answers = [{ jsonValue: { urls: [photoC.url, frameUrl] } }];

    const used = usedPhotoIds({ pages, answers, photos: [photoA, photoB, photoC] });
    expect([...used].sort()).toEqual(['a', 'b', 'c']);

    const withExtra = usedPhotoIds({
      pages: [],
      answers: [],
      photos: [photoA, photoB],
      fieldFileIds: ['b'],
    });
    expect(withExtra.has('b')).toBe(true);
    expect(withExtra.has('a')).toBe(false);
  });

  it('protects only the cover photo when the same order has other photos', () => {
    const pages = [
      {
        slotType: 'COVER',
        deletedAt: null,
        pageSnapshot: coverSnapshot(photoA.url),
        placeholderValues: [{ jsonValue: { url: '' } }],
      },
      {
        slotType: 'SPREAD',
        deletedAt: null,
        pageSnapshot: coverSnapshot(photoB.url),
        placeholderValues: [],
      },
      {
        slotType: 'BACK_COVER',
        deletedAt: new Date(),
        pageSnapshot: coverSnapshot(photoC.url),
        placeholderValues: [],
      },
    ];

    expect([...coverPhotoIds(pages, [photoA, photoB, photoC])]).toEqual(['a']);
  });

  it('falls back to a soft-deleted cover when that is the only cover left', () => {
    const pages = [
      {
        slotType: 'COVER',
        deletedAt: new Date('2026-01-01T00:00:00.000Z'),
        pageSnapshot: { elements: [] },
        placeholderValues: [{ jsonValue: { url: photoA.previewUrl } }],
      },
    ];
    expect(coverPhotoIds(pages, [photoA, photoB]).has('a')).toBe(true);
  });

  it('clears the photo on a nested slot, a placeholder and a gallery answer without touching the frame', () => {
    const snapshot = stripPhotoFromJson(coverSnapshot(photoA.url), photoA);
    const slot = (snapshot.value as { elements: Array<{ children: Array<Record<string, unknown>> }> }).elements[0]
      .children[0];
    expect(snapshot.changed).toBe(true);
    expect(slot.defaultImageUrl).toBeNull();
    expect(slot.cropX).toBe(0);
    expect((slot.frame as { imageUrl: string }).imageUrl).toBe(frameUrl);

    const placeholder = stripPhotoFromJson({ url: photoB.url, cropX: 4 }, photoB);
    expect(placeholder.value).toEqual({ url: '', cropX: 4 });

    const answer = stripPhotoFromJson({ urls: [photoC.url, frameUrl] }, photoC);
    expect(answer.value).toEqual({ urls: [frameUrl] });

    const untouched = stripPhotoFromJson(coverSnapshot(photoB.url), photoA);
    expect(untouched.changed).toBe(false);
    expect(untouched.value).toEqual(coverSnapshot(photoB.url));
  });
});
