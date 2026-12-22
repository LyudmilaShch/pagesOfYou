import type { HomeContent } from './home.content'

export interface GalleryCard {
  title: string
  occasion: string
  images: string[]
  readonly photoIndex: number
  pages: string[]
}

const ratios = [
  [2, 1],
  [9, 11],
  [3, 2],
  [9, 11],
  [7, 13],
] as const

export function galleryColumns(home: HomeContent) {
  const cards: GalleryCard[] = []
  // Show the first photo of each journal before its additional shots.
  for (
    let i = 0;
    i < Math.max(0, ...home.samples.map((sample) => sample.images.length));
    i++
  ) {
    for (const sample of home.samples) {
      if (sample.images[i]) cards.push({ ...sample, photoIndex: i })
    }
  }
  return Array.from({ length: Math.ceil(cards.length / 2) }, (_, index) => {
    const [top, bottom] = ratios[index % ratios.length]!
    return { top, bottom, cards: cards.slice(index * 2, index * 2 + 2) }
  })
}
