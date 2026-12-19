<template>
  <v-btn size="small" variant="tonal" color="primary" prepend-icon="mdi-download-outline" :loading="busy" @click="download">Скачать PDF</v-btn>
  <v-btn size="small" variant="text" prepend-icon="mdi-message-outline" @click="open = true">Помощь</v-btn>
  <p v-if="busy" class="action-note" role="status">Готовим PDF. Это может занять несколько минут.</p>
  <p v-if="downloadError" class="action-note text-error" role="alert">{{ downloadError }}</p>
  <BaseModal v-model="open" narrow :labelledby="titleId">
    <h2 :id="titleId" class="issue-title">Помощь дизайнера</h2>
    <v-alert v-if="order.layoutIssue && !newIssue" type="success" variant="tonal">
      <span v-if="order.layoutIssueResolved">Обращение решено.</span>
      <span v-else>Обращение на рассмотрении. Дизайнер бесплатно исправит ошибку и пришлёт PDF в течение 24 часов после обращения.</span>
      <v-btn v-if="order.layoutIssueResolved" class="mt-3" variant="outlined" @click="newIssue = true">
        Отправить новое обращение
      </v-btn>
    </v-alert>
    <form v-else @submit.prevent="report">
        <p>Дизайнер бесплатно исправит ошибку и пришлёт PDF в течение 24 часов после обращения.</p>
        <v-text-field v-model="network" :loading="loadingContact" :disabled="loadingContact" label="Название соцсети" placeholder="Например, Telegram или ВКонтакте" maxlength="80" required />
        <v-text-field v-model="profile" :disabled="loadingContact" label="Ваш профиль в соцсети" placeholder="Ссылка или ник" maxlength="250" required />
        <v-textarea v-model="message" label="Что нужно исправить?" placeholder="Например, на странице 5 обрезано фото" maxlength="2000" counter rows="4" />
        <v-btn type="submit" color="primary" :loading="sending" :disabled="!message.trim() || !network.trim() || !profile.trim() || busy">Отправить дизайнеру</v-btn>
      </form>

    <p v-if="reportError" role="alert" class="text-error">{{ reportError }}</p>
  </BaseModal>
</template>

<script setup lang="ts">
import { useId, ref, watch } from 'vue'
import { ordersApi } from '../api/orders.api'
import { usersApi } from '@/shared/api/users.api'
import BaseModal from '@/components/ui/BaseModal.vue'
import type { OrderDetail, OrderSummary } from '../types/order.types'

const props = defineProps<{ order: Pick<OrderSummary, 'id' | 'layoutIssue' | 'layoutIssueResolved'> }>()
const emit = defineEmits<{ update: [order: OrderDetail] }>()
const titleId = useId()
const open = ref(false)
const newIssue = ref(false)
const loadingContact = ref(false)
const message = ref('')
const network = ref('')
const profile = ref('')
const busy = ref(false)
const sending = ref(false)
const downloadError = ref('')
const reportError = ref('')

watch(open, async (visible, _, onCleanup) => {
  if (!visible) return
  newIssue.value = false
  message.value = ''
  reportError.value = ''
  if (props.order.layoutIssue && !props.order.layoutIssueResolved) return
  let active = true
  onCleanup(() => { active = false })
  loadingContact.value = true
  try {
    const me = await usersApi.getMe()
    if (active) {
      network.value = me.designerNetwork ?? ''
      profile.value = me.designerProfile ?? ''
    }
  } catch {
    if (active) reportError.value = 'Не удалось загрузить контакты. Можно указать их вручную.'
  } finally {
    if (active) loadingContact.value = false
  }
})

async function download() {
  if (busy.value || sending.value) return
  busy.value = true
  downloadError.value = ''
  try {
    const blob = await ordersApi.downloadLayout(props.order.id)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'journal-' + props.order.id + '.pdf'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  } catch {
    downloadError.value = 'Не удалось скачать PDF. Попробуйте ещё раз или напишите дизайнеру.'
  } finally {
    const current = await ordersApi.getOne(props.order.id).catch(() => null)
    if (current) emit('update', current)
    busy.value = false
  }
}

async function report() {
  if (sending.value || busy.value || !message.value.trim()) return
  sending.value = true
  reportError.value = ''
  try {
    emit('update', await ordersApi.reportLayoutIssue(props.order.id, message.value.trim(), network.value.trim(), profile.value.trim()))
    newIssue.value = false
    message.value = ''
  } catch {
    reportError.value = 'Не удалось отправить обращение. Попробуйте ещё раз.'
  } finally {
    sending.value = false
  }
}
</script>
<style scoped>
.issue-title { margin-bottom: 16px; }
form { display: grid; gap: 12px; }
.action-note { flex-basis: 100%; font-size: .875rem; }
</style>
