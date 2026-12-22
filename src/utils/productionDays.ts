export function formatProductionDays(min: number, max: number): string {
  const days = min === max ? min : `${min}–${max}`
  const form = new Intl.PluralRules('ru').select(max)
  const unit =
    form === 'one'
      ? 'рабочий день'
      : form === 'few'
        ? 'рабочих дня'
        : 'рабочих дней'
  return `${days} ${unit}`
}

export function formatPrintNotice(template: string, days: string): string {
  return template.replaceAll('{срок}', days)
}
