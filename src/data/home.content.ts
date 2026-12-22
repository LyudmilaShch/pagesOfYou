export interface HomeReview {
  name: string
  role: string
  text: string
}

export interface HomeFaqItem {
  question: string
  answer: string
}

export const homeReviews: HomeReview[] = [
  {
    name: 'Виолетта',
    role: 'Заказала журнал для подруги',
    text: 'Просто чудесная работа! Всё выполнено очень красиво, аккуратно и с большим вниманием к деталям. Результат превзошёл ожидания - видно, что сделано с душой и профессионализмом. Спасибо за быструю, качественную работу и за такой прекрасный итог!',
  },
  {
    name: 'Екатерина',
    role: 'Подарила журнал маме',
    text: 'Доброго дня 🥺 хотела вас поблагодарить от всей души , за вашу работу , вы дарите такие впечатления , такие эмоции , именинник остался в восторге , когда читали вместе плакали . ❤️',
  },
  {
    name: 'Mariia',
    role: 'Заказала журнал для подруги',
    text: 'безумно благодарна за журнал! дарила подруге и та плакала от счастья, когда его увидела. списались, договорились, не было никаких проблем со сроками или правками! спасибо огромное еще раз!!🌺✨',
  },
]

export const homeFaqItems: HomeFaqItem[] = [
  {
    question: 'Нужно ли писать статьи самостоятельно?',
    answer:
      'Нет. Расскажите о близком своими словами, даже короткими фразами. ИИ составит из ответов тексты для выбранных разворотов.',
  },
  {
    question: 'Что подготовить перед началом?',
    answer:
      'Выберите любимые фотографии. Если снимки уже под рукой, собрать первый макет можно примерно за 5 минут.',
  },
  {
    question: 'Можно ли изменить готовый макет?',
    answer:
      'Да. До оплаты можно пролистать журнал, отредактировать тексты и заменить фотографии в конструкторе.',
  },
  {
    question: 'Можно ли получить только PDF?',
    answer:
      'Да. Выберите электронную версию и после оплаты скачайте файл. Указывать адрес доставки не понадобится.',
  },
  {
    question: 'Сколько стоит доставка?',
    answer:
      'Стоимость и срок доставки СДЭК рассчитываются при оформлении заказа. Вы увидите их до оплаты.',
  },
]

export const homeLabels = {
  kicker: 'Подпись слева',
  title: 'Заголовок',
  accent: 'Окончание заголовка',
  intro: 'Описание',
  highlight: 'Выделенный текст',
  create: 'Кнопка создания журнала',
  browse: 'Кнопка галереи',
  heroAlt: 'Описание фотографии',
  stepsTitle: 'Заголовок инструкции',
  printNotice: 'Текст о сроке печати',
  stepsAlt: 'Описание фотографии',
  galleryTitle: 'Заголовок галереи',
  bookLabel: 'Кнопка просмотра журнала',
  previewTitle: 'Заголовок блока «ВАУ!»',
  previewText: 'Описание блока «ВАУ!»',
  previewButton: 'Кнопка блока «ВАУ!»',
  galleryText: 'Описание галереи',
  priceTitle: 'Заголовок блока стоимости',
  formatTitle: 'Подзаголовок',
  priceText: 'Описание стоимости',
  reviewsTitle: 'Заголовок отзывов',
  faqTitle: 'Заголовок вопросов',
  cta: 'Финальный заголовок',
  ctaAccent: 'Розовая часть',
  contacts: 'Заголовок контактов',
  socialHandle: 'Ник в социальных сетях',
  phone: 'Телефон',
  hours: 'Время работы',
}
export type HomeTextKey = keyof typeof homeLabels

const example = (name: string) => '/images/examples/' + name + '.jpg'
export const defaultHome = {
  kicker: 'Ваша история.\nВаш глянец.',
  title: 'Главная героиня —',
  accent: 'вы.',
  intro:
    'Персональный журнал из ваших фотографий и воспоминаний. Ответьте на вопросы — ИИ сам напишет статьи.',
  highlight: 'За 5 минут — в онлайн-конструкторе',
  create: 'Создать журнал',
  browse: 'Примеры',
  heroAlt: 'Подарочный журнал на 21-летие с портретом на обложке',
  stepsTitle: 'Как заказать',
  printNotice: 'Печать журнала занимает {срок}.',
  stepsAlt: 'Пример оформления журнала для подруги',
  stepsImage: example('girl3'),
  galleryTitle: 'Примеры журналов',
  bookLabel: 'Пролистать журнал',
  previewTitle: 'Близкие люди. Личные истории. Настоящий глянец.',
  previewText:
    'Посмотрите, как из фотографий и воспоминаний складывается целый номер журнала.',
  previewButton: 'Заглянуть внутрь',
  previewImage: '/images/open-journal.png',
  galleryText:
    'Каждый журнал создаётся индивидуально из ваших фотографий, историй и воспоминаний.',
  priceTitle: 'Стоимость',
  formatTitle: 'PDF или печатный журнал',
  priceText:
    'Скачайте макет в PDF, чтобы отправить его близкому человеку, или закажите печатный экземпляр. Итоговую сумму с учётом выбранного формата и доставки вы увидите до оплаты.',
  reviewsTitle: 'Отзывы о журналах',
  faqTitle: 'Вопросы\nи ответы',
  cta: 'Кто будет',
  ctaAccent: 'на обложке?',
  contacts: 'Контакты',
  socialHandle: '@wowme.studio',
  phone: '+7 995 624-41-66',
  hours: 'Ежедневно, 10:00–20:00',
  price: 990,
  oldPrice: 2990,
  heroImage: '/images/hero-star.png',

  steps: [
    {
      illustration: 1,
      title: 'Выберите развороты',
      text: 'Откройте конструктор и выберите, какие истории о близком человеке войдут в журнал.',
    },
    {
      illustration: 2,
      title: 'Расскажите о близком',
      text: 'Ответьте на вопросы и добавьте фото. ИИ напишет статьи по вашим ответам и разместит их рядом со снимками.',
    },
    {
      illustration: 3,
      title: 'Посмотрите и поправьте',
      text: 'Пролистайте макет прямо в конструкторе. Если захотите, поправьте тексты или замените фотографии.',
    },
    {
      illustration: 4,
      title: 'Получите свой журнал',
      text: 'Оплатите и скачайте PDF или закажите печатный журнал. Срок доставки СДЭК увидите до оплаты.',
    },
  ],
  samples: [
    { title: 'Для подруги', images: ['girl2', 'girl3'].map(example) },
    { title: 'Для мамы', images: ['mother', 'mother2'].map(example) },
    { title: 'Для любимого', images: ['mush', 'mush3', 'mush2'].map(example) },
    { title: 'Для родителей', images: [example('family')] },
    {
      title: 'Для Анны',
      occasion: 'День рождения 2025',
      images: [example('girl')],
      pages: Array.from(
        { length: 20 },
        (_, i) => '/images/girlMagazine/' + (i + 1) + 'page.png',
      ),
    },
    { title: 'История любви', images: [example('love')] },
  ].map((sample) => ({
    ...sample,
    occasion: sample.occasion ?? '',
    pages: sample.pages ?? [],
  })),
  reviews: homeReviews,
}
export type HomeContent = typeof defaultHome
type StoredHome = Omit<HomeContent, 'steps'> & {
  steps: { title: string; text: string; illustration?: number }[]
  bookCover?: string
  recipient?: string
  occasion?: string
  pages?: string[]
}

export function resolveHomeContent(content?: StoredHome | null): HomeContent {
  if (!content) return defaultHome
  // Older settings stored the central magazine separately from the other examples.
  const { bookCover, recipient, occasion, pages, ...fields } = content
  const samples = fields.samples.map((sample) => ({
    ...sample,
    occasion: sample.occasion ?? '',
    pages: sample.pages ?? [],
  }))
  if (bookCover && pages) {
    const cover =
      bookCover === '/images/open-journal.png' ? example('girl') : bookCover
    samples.splice(4, 0, {
      title: recipient || 'Журнал',
      occasion: occasion ?? '',
      images: [cover],
      pages,
    })
  }
  return {
    ...defaultHome,
    ...fields,
    steps: fields.steps.map((step, index) => ({
      ...step,
      illustration:
        step.illustration ??
        defaultHome.steps.find((item) => item.title === step.title)
          ?.illustration ??
        defaultHome.steps[index]?.illustration ??
        0,
    })),
    samples,
    stepsAlt: fields.stepsImage ? fields.stepsAlt : defaultHome.stepsAlt,
  }
}
export const formatPrice = (value: number) =>
  value.toLocaleString('ru-RU') + ' ₽'
