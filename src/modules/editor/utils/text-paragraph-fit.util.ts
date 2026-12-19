/** Blank lines between paragraphs (`\n\n`) add a full line of space. When that space is what
 * pushes the block past `maxHeight`, collapse each run of blank lines to a single break so the
 * text stays inside the frame. Spacing that already fits is left alone. */
export function fitParagraphSpacing(
  text: string,
  heightOf: (value: string) => number,
  maxHeight: number,
): string {
  const gap = /\r?\n(?:[^\S\r\n]*\r?\n)+/g
  if (!gap.test(text)) {
    return text
  }

  const tolerance = 1
  if (heightOf(text) <= maxHeight + tolerance) {
    return text
  }

  return text.replace(gap, '\n')
}
