<script setup lang="ts">
import { useHomeContent } from '@/composables/useHomeContent'
import { formatPrintNotice } from '@/utils/productionDays'
import CreateJournalButton from './CreateJournalButton.vue'
import OrderIllustration from './OrderIllustration.vue'

defineProps<{ duration?: string }>()
const home = useHomeContent()
</script>

<template>
  <section
    id="how-it-works"
    class="page-container blush"
    aria-labelledby="order-title"
  >
    <div class="content-container block guide">
      <h2 id="order-title">{{ home.stepsTitle }}</h2>
      <ol class="steps" role="list">
        <li v-for="(step, index) in home.steps" :key="index">
          <div class="art">
            <span aria-hidden="true">{{
              String(index + 1).padStart(2, '0')
            }}</span>
            <OrderIllustration
              v-if="step.illustration"
              :step="step.illustration"
            />
          </div>
          <h3>{{ step.title }}</h3>
          <p>{{ step.text }}</p>
        </li>
      </ol>
      <div class="guide-end">
        <p class="duration">
          <v-icon aria-hidden="true" size="22">mdi-clock-outline</v-icon>
          {{
            duration
              ? formatPrintNotice(home.printNotice, duration)
              : 'Срок печати уточните при оформлении заказа.'
          }}
        </p>
        <CreateJournalButton />
      </div>
    </div>
  </section>
</template>

<style scoped>
.guide p {
  margin: 0;
}
.guide-end,
.duration {
  display: flex;
  align-items: center;
}
.guide-end {
  justify-content: space-between;
  gap: 24px;
}
.duration {
  gap: 10px;
  font-size: 16px;
  font-weight: 500;
}
.steps {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-block: 30px;
  padding-block: 28px;
  border-block: 1px solid currentColor;
  --gutter: clamp(18px, 2vw, 34px);
  gap: 48px calc(2 * var(--gutter));
}
li {
  position: relative;
}
li::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 calc(-1 * var(--gutter));
  border-left: 1px solid #dcc6d0;
}
.art {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: clamp(94px, 9vw, 136px);
  margin-bottom: 20px;
  font: 500 clamp(52px, 5.1vw, 80px)/1 var(--font-family-display);
  letter-spacing: -0.07em;
  color: var(--home-accent);
}
.art svg {
  width: 50%;
  height: 100%;
  color: #191519;
}
.steps h3 {
  text-wrap: balance;
  letter-spacing: -0.025em;
  margin-bottom: 14px;
}
.steps p {
  font-size: clamp(15px, 1.15vw, 17px);
  line-height: 1.55;
  color: #493b42;
}
@media (min-width: 1024px) {
  .steps h3 {
    max-width: 11em;
  }
  li:nth-child(4n + 1)::before {
    display: none;
  }
}
@media (min-width: 701px) and (max-width: 1023px) {
  .steps {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  li:nth-child(odd)::before {
    display: none;
  }
}
@media (max-width: 700px) {
  .guide-end {
    flex-direction: column;
  }
  .duration {
    font-size: 15px;
  }
  .steps {
    grid-template-columns: minmax(0, 1fr);
    margin-block: 24px;
    padding-block: 0;
    gap: 0;
  }
  li {
    display: grid;
    grid-template-columns: 23% minmax(0, 1fr);
    column-gap: 5%;
    padding-block: 24px;
  }
  li + li {
    border-top: 1px solid #dcc6d0;
  }
  li::before {
    display: none;
  }
  .art {
    grid-row: 1 / 3;
    height: auto;
    margin: 0;
    flex-direction: column;
    justify-content: start;
    gap: 12px;
    font-size: clamp(34px, 10vw, 52px);
  }
  .art svg {
    width: min(100%, 112px);
    height: auto;
  }
  .steps h3 {
    margin-bottom: 8px;
  }
}
</style>
