export type BookViewChoice = 'page' | 'spread' | null

/** Phones and tablet portrait open on one page. Tablet landscape opens on the full spread. */
export function defaultBookPageMode(isMobile: boolean, isTabletPortrait: boolean): boolean {
  return isMobile || isTabletPortrait
}

/** An explicit choice wins. Otherwise the orientation default applies. */
export function resolveBookPageMode(
  isMobile: boolean,
  isTabletPortrait: boolean,
  choice: BookViewChoice,
): boolean {
  if (choice === 'page') return true
  if (choice === 'spread') return false
  return defaultBookPageMode(isMobile, isTabletPortrait)
}

/** The page/spread control is for phones and every tablet orientation, not for a mouse desktop. */
export function bookViewToggleAvailable(isMobile: boolean, isTablet: boolean): boolean {
  return isMobile || isTablet
}
