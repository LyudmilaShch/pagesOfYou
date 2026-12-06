import type { CanvasElement } from '../types/canvas-data.types';
import { samePhotoUrl, stripPhotoUrlFromElements } from './strip-photo-url.util';

describe('samePhotoUrl', () => {
  it('matches a relative upload path with its absolute form', () => {
    expect(samePhotoUrl('/uploads/a.jpg', 'https://cdn.example/uploads/a.jpg')).toBe(true);
  });

  it('does not match a different file', () => {
    expect(samePhotoUrl('/uploads/a.jpg', '/uploads/b.jpg')).toBe(false);
  });
});

describe('stripPhotoUrlFromElements', () => {
  const elements = [
    {
      id: 'group-1',
      type: 'group',
      children: [
        {
          id: 'photo-1',
          type: 'photo-placeholder',
          defaultImageUrl: 'https://cdn.example/uploads/a.jpg',
          cropX: 4,
          cropY: 5,
          imageScale: 1.4,
        },
      ],
    },
    {
      id: 'photo-2',
      type: 'photo-placeholder',
      defaultImageUrl: '/uploads/b.jpg',
    },
    {
      id: 'text-1',
      type: 'text-placeholder',
      defaultText: 'keep',
    },
  ] as unknown as CanvasElement[];

  it('clears only the matching photo, including one nested in a group', () => {
    const result = stripPhotoUrlFromElements(elements, '/uploads/a.jpg');

    expect(result.changed).toBe(true);
    const group = result.elements[0] as unknown as { children: Array<Record<string, unknown>> };
    expect(group.children[0]).toMatchObject({
      id: 'photo-1',
      defaultImageUrl: null,
      cropX: 0,
      cropY: 0,
      imageScale: 1,
    });
    expect(result.elements[1]).toMatchObject({ id: 'photo-2', defaultImageUrl: '/uploads/b.jpg' });
    expect(result.elements[2]).toMatchObject({ id: 'text-1', defaultText: 'keep' });
  });

  it('leaves the tree untouched when nothing matches', () => {
    const result = stripPhotoUrlFromElements(elements, '/uploads/missing.jpg');

    expect(result.changed).toBe(false);
    expect(result.elements).toBe(elements);
  });
});
