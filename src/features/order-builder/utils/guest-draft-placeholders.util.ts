import type { PlaceholderInput, PlaceholderJsonValue, PlaceholderValue } from '../types/order.types'

function jsonWithContent(json: PlaceholderJsonValue | null): PlaceholderJsonValue | undefined {
  if (!json) {
    return undefined
  }
  const hasValue = Object.values(json).some((value) => value != null && value !== '')
  return hasValue ? json : undefined
}

/** Placeholder rows worth writing onto a real order when a guest draft is adopted.
 * Empty slots are skipped. Photo rows keep crop and position along with the url, so the
 * customer does not have to place the same pictures again. */
export function toPlaceholderInputs(values: PlaceholderValue[]): PlaceholderInput[] {
  const inputs: PlaceholderInput[] = []

  for (const value of values) {
    const textValue = value.textValue?.trim() || undefined
    const jsonValue = jsonWithContent(value.jsonValue)
    if (value.valueType === 'PHOTO') {
      // The server recreates these from answers. A direct write would mark them OVERRIDDEN.
      if (value.source === 'AUTO') continue
      const url = jsonValue?.url?.trim()
      if (!url) {
        continue
      }
      inputs.push({
        elementId: value.elementId,
        valueType: 'PHOTO',
        jsonValue: { ...jsonValue, url },
      })
      continue
    }

    if (!textValue && !jsonValue) {
      continue
    }

    inputs.push({
      elementId: value.elementId,
      valueType: value.valueType,
      ...(textValue ? { textValue } : {}),
      ...(jsonValue ? { jsonValue } : {}),
    })
  }

  return inputs
}
