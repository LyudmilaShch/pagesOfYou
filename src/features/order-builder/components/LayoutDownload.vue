<template>
  <section class="layout-download checkout-card">
    <h1>Ваш журнал готов</h1>
    <p>Оплата подтверждена. PDF также доступен в личном кабинете.</p>
    <p v-if="!order.layoutExports">После первой выгрузки ответы анкеты изменить нельзя.</p>
    <p v-else>Ответы анкеты заблокированы. Остальные правки можно внести в редакторе.</p>
    <OrderPdfActions :order="order" @update="emit('update', $event)" />
    <v-btn v-if="order.status !== 'PRINTING'" variant="outlined" :to="{ name: 'order-review', params: { orderId: order.id } }">
      Проверить и исправить макет
    </v-btn>
    <router-link :to="{ name: 'account' }">В личный кабинет</router-link>
  </section>
</template>

<script setup lang="ts">
import OrderPdfActions from './OrderPdfActions.vue'
import type { OrderDetail } from '../types/order.types'

defineProps<{ order: OrderDetail }>()
const emit = defineEmits<{ update: [order: OrderDetail] }>()
</script>

<style scoped>
.layout-download {
  display: grid;
  gap: 16px;
  width: min(600px, calc(100% - 24px));
  grid-template-columns: minmax(0, 1fr);
  margin: 24px auto;
  text-align: center;
}
</style>
