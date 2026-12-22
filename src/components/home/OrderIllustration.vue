<script setup lang="ts">
import { useId } from 'vue'
defineProps<{ step: number }>()
const portraitClip = useId()
</script>

<template>
  <svg
    viewBox="0 0 144 120"
    aria-hidden="true"
    fill="white"
    stroke="currentColor"
    stroke-width="2.3"
    stroke-linejoin="round"
    stroke-linecap="round"
    focusable="false"
  >
    <!-- Выбор разворота -->
    <g v-if="step === 1" transform="rotate(-9 72 60)" stroke-width="1.8">
      <!-- Обложка, стопка страниц и приподнятый лист -->
      <path
        fill="currentColor"
        d="M9 26Q41 17 71 32Q100 17 135 26V105Q100 96 71 109Q42 96 9 105Z"
      />
      <path d="M7 23Q43 14 70 30Q99 14 132 23V101Q98 92 70 105Q41 92 7 101Z" />
      <path class="pink" d="M70 30Q91 8 116 6V84Q89 86 70 105Z" />
      <path d="M70 30Q96 13 127 17V95Q94 90 70 105Z" />
      <path d="M70 30Q46 13 13 17V95Q45 90 70 105Z" />
      <!-- Портрет автора и колонки статьи -->
      <g transform="rotate(8 42 48)">
        <circle cx="42" cy="46" r="18" fill="#ffd6e6" stroke="none" />
        <clipPath :id="portraitClip">
          <circle cx="42" cy="46" r="18" />
        </clipPath>
        <g :clip-path="`url(#${portraitClip})`">
          <path
            fill="black"
            stroke="none"
            d="M45 51Q45 58 36 59L31 66H58Q57 59 50 58L49 51Z"
          />
          <svg
            x="25"
            y="32"
            width="34"
            height="26"
            viewBox="450 0 2474 1900"
            overflow="hidden"
          >
            <image href="/images/logo-girl.svg" width="2924" height="2917" />
          </svg>
        </g>
      </g>
      <path fill="none" stroke-width="3" d="M24 69Q44 68 57 74" />
      <path fill="none" d="M21 77Q41 75 61 83M21 83Q34 81 48 85" />
      <!-- Макет с иллюстрацией и текстом -->
      <path class="pink" d="M78 36Q98 24 119 26V59Q99 57 78 68Z" />
      <path
        fill="currentColor"
        stroke="none"
        d="M98 29Q99 43 114 43Q100 46 98 60Q96 47 82 48Q96 44 98 29Z"
      />
      <path
        fill="none"
        d="M79 75Q92 68 103 68M79 81Q90 75 101 75M79 87Q86 83 94 82"
      />
      <path
        fill="currentColor"
        stroke="white"
        stroke-width="2.4"
        d="M104 52L136 77L121 78L130 94L121 99L112 82L102 94Z"
      />
    </g>
    <!-- Снимки -->
    <g v-else-if="step === 2">
      <g transform="rotate(-15 64 64)">
        <path fill="currentColor" d="M25 18H98V106H25Z" />
        <path d="M22 15H95V103H22Z" />
        <path class="pink" d="M29 22H88V84H29Z" />
      </g>
      <g transform="rotate(10 84 60)">
        <path fill="currentColor" d="M48 15H125V108H48Z" />
        <path d="M45 12H122V105H45Z" />
        <path d="M52 19H115V84H52Z" />
        <image
          href="/images/logo-girl.svg"
          x="55"
          y="23"
          width="57"
          height="57"
        />
        <path d="M56 95H80M103 95H111" />
      </g>
      <path
        class="pink"
        d="M38 91C11 84 6 68 16 63Q24 59 30 68C38 49 59 61 38 91Z"
      />
      <path
        fill="currentColor"
        stroke="none"
        d="M126 1Q127 18 142 19Q127 21 126 37Q124 21 110 19Q124 17 126 1"
      />
    </g>

    <!-- Правки -->
    <g v-else-if="step === 3">
      <g transform="rotate(-10 68 60)">
        <path fill="currentColor" d="M20 16H102V111H20Z" />
        <path d="M16 12H98V107H16Z" />
        <!-- Поясной портрет в жакете -->
        <g transform="translate(95 0) scale(-1 1)" stroke="none">
          <path
            fill="black"
            d="M46 47C47 64 27 55 26 67L24 75H70L69 64C68 57 56 62 56 46Z"
          />
          <path d="M48 49Q48 58 40 60L45 69L60 59Q55 57 55 45Z" />
          <path
            class="pink"
            d="M40 59Q32 60 29 63Q26 66 25 75H44Q39 67 40 59M58 58Q68 60 69 65L71 75H46Q53 68 58 58"
          />
          <path
            fill="black"
            d="M40 59L34 65L39 65L36 68L44 75L38 68L41 64L36 64ZM58 58L63 64L58 65L61 68L48 75L59 68L55 65L61 63Z"
          />
          <svg
            x="19"
            y="16"
            width="57"
            height="44"
            viewBox="450 0 2474 1900"
            overflow="hidden"
          >
            <image href="/images/logo-girl.svg" width="2924" height="2917" />
          </svg>
        </g>
        <path d="M76 23H91M76 30H91M76 37H86M24 83H62M24 96H49" />
        <path
          fill="none"
          stroke="var(--home-accent)"
          stroke-width="3"
          d="M23 89Q42 85 57 89M63 92L70 99L85 84"
        />
      </g>
      <g transform="rotate(37 98 51)">
        <path d="M90 10Q90 4 98 4T106 10V78L98 97L90 78Z" />
        <path class="pink" d="M90 18H106V78L98 75L90 78Z" />
        <path fill="currentColor" d="M90 13H106V18H90ZM95 90H101L98 97Z" />
        <path d="M98 19V74M110 59L116 64M113 52H123M111 45L119 40" />
      </g>
    </g>

    <!-- Готовый номер -->
    <g v-else transform="rotate(7 72 60)">
      <path fill="currentColor" d="M21 65L74 24L127 65V111H21Z" />
      <path class="pink" d="M18 62L71 21L124 62V108H18Z" />
      <svg width="144" height="106" overflow="hidden">
        <g class="issue">
          <g transform="rotate(-15 71 54)">
            <path fill="currentColor" d="M38 14H109V96H38Z" />
            <path d="M35 11H106V93H35Z" />
            <path class="pink" d="M35 11H40V93H35Z" />
            <text
              x="73"
              y="29"
              class="masthead"
              text-anchor="middle"
              stroke="none"
            >
              ВАУ!
            </text>
            <!-- Кадрируем логотип по плечи, оставляя журнал в руках за рамкой. -->
            <svg
              x="41"
              y="31"
              width="64"
              height="45"
              viewBox="300 0 2700 1900"
              overflow="hidden"
            >
              <image href="/images/logo-girl.svg" width="2924" height="2917" />
            </svg>
          </g>
        </g>
      </svg>
      <path d="M18 62L71 88L124 62V108H18Z" />
      <path d="M18 108L71 78L124 108Z" />
      <path class="pink" d="M71 99C36 77 64 63 71 77C79 63 106 77 71 99Z" />
      <path d="M114 24L120 12M121 30L134 24M109 18L108 10" />
    </g>
  </svg>
</template>

<style scoped>
.pink {
  fill: var(--home-accent);
}
.masthead {
  fill: var(--home-accent);
  font: 700 17px var(--font-family-display);
  letter-spacing: -0.05em;
}
@media (prefers-reduced-motion: no-preference) {
  @supports (animation-timeline: view()) {
    .issue {
      animation: pull-out linear both;
      animation-timeline: view();
      animation-range: entry 0% entry 100%;
    }
  }
}
@keyframes pull-out {
  from {
    transform: translateY(42px);
  }
  to {
    transform: translateY(0);
  }
}
</style>
