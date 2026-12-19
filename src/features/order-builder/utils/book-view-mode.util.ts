export type BookViewChoice = 'page' | 'spread' | null

/** Phones open on one page. Tablets open on the full spread in both orientations. */
export function defaultBookPageMode(isMobile: boolean, isTabletPortrait: boolean): boolean {
  // Portrait no longer forces page mode; the flag stays in the signature for callers.
  return isMobile || (isTabletPortrait && false)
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
