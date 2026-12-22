import { describe, expect, it } from 'vitest'
import { defaultHome, resolveHomeContent } from './home.content'
import { galleryColumns } from './home.gallery'

describe('home gallery', () => {
  it('displays every default shot in five paired columns', () => {
    const columns = galleryColumns(defaultHome)
    expect(columns).toHaveLength(5)
    expect(columns[2]?.cards[0]?.pages).toHaveLength(20)
    expect(
      columns
        .flatMap((c) => c.cards)
        .map((c) => c.images[c.photoIndex])
        .sort(),
    ).toEqual([...defaultHome.samples.flatMap((s) => s.images)].sort())
  })
  it('keeps each book attached to all its photos after reordering', () => {
    const home = structuredClone(defaultHome)
    const first = home.samples[0]!
    first.pages = ['a', 'b']
    home.samples.reverse()
    const cards = galleryColumns(home).flatMap((c) => c.cards)
    const shots = cards.filter((c) => c.title === first.title)
    expect(shots.map((s) => s.photoIndex)).toEqual([0, 1])
    expect(shots.every((s) => s.pages === first.pages)).toBe(true)
    expect(
      cards
        .filter((c) => c.title !== first.title)
        .some((c) => c.pages === first.pages),
    ).toBe(false)
  })
  it('moves the old main magazine into examples once, keeping its pages', () => {
    const legacy = {
      ...defaultHome,
      samples: [],
      recipient: 'Мама',
      occasion: 'Юбилей',
      bookCover: '/images/mom.jpg',
      pages: ['1', '2'],
    }
    const resolved = resolveHomeContent(legacy)
    expect(resolved.samples).toEqual([
      {
        title: 'Мама',
        occasion: 'Юбилей',
        images: ['/images/mom.jpg'],
        pages: ['1', '2'],
      },
    ])
    expect(resolveHomeContent(resolved)).toEqual(resolved)
    expect(resolved).not.toHaveProperty('bookCover')
  })
  it('supports previously saved photos and a gallery with only the main journal', () => {
    const home = structuredClone(defaultHome)
    Reflect.deleteProperty(home.samples[0]!, 'pages')
    expect(resolveHomeContent(home).samples[0]?.pages).toEqual([])
    home.samples = home.samples.filter((sample) => sample.pages?.length)
    expect(home.samples).toHaveLength(1)
    expect(galleryColumns(home)[0]?.cards).toHaveLength(1)
  })
})
