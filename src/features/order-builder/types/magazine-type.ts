export type BadgeType = 'TOP' | 'NEW' | 'SALE' | 'POPULAR' | 'LIMITED'

export interface MagazineType {
  id: string
  name: string
  description: string
  /** URL изображения-обложки, соотношение 3:4 */
  image: string
  /** Актуальная (базовая) цена в рублях — дублирует цену макета для карточки каталога */
  basePrice: number | null
  /** Старая цена — если задана, отображается перечеркнутой */
  oldPrice: number | null
  /** Сколько разворотов (= includedSpreads * 2 страниц) уже включено в базовые цены */
  includedSpreads: number
  /** Цена за каждые дополнительные 4 страницы сверх includedSpreads — null/0, если доплаты нет */
  pricePerExtraFourPages: number | null
  /** Макет (PDF) за базовый журнал */
  layoutPrice: number | null
  /** Печать за базовый журнал */
  printPrice: number | null
  /** Доплата к макету за дополнительный разворот */
  layoutPricePerExtraSpread: number | null
  /** Доплата к печати за дополнительный разворот */
  printPricePerExtraSpread: number | null
  /** Тип маркетингового бейджа */
  badgeType: BadgeType | null
  /** Произвольный текст бейджа (приоритет над стандартным) */
  badgeText: string | null
  /** Короткие плашки в модалке шага 1 */
  tags: string[]
  /** Старая цена печати — перечёркивается, если выше printPrice */
  oldPrintPrice: number | null
  printLeadTime: string | null
  layoutLeadTime: string | null
  printFormat: string | null
  layoutFormat: string | null
  printMaterial: string | null
  layoutMaterial: string | null
  printVariantDescription: string | null
  layoutVariantDescription: string | null
  /** Подсказка «Доставка от … ₽». Не расчёт доставки. */
  deliveryPriceFrom: number | null
  /** Плашка электронного варианта, например «Бесплатно» */
  layoutDeliveryNote: string | null
  priceExplanation: string | null
  priceExplanationDetails: string | null
  /** Порядок отображения */
  sortOrder?: number
}
