<script setup lang="ts">
const bales = [
  { x: 40, front: '#8EC9DB', side: '#539EB6', top: '#BFE5F0' },
  { x: 190, front: '#FFCC80', side: '#F2A33A', top: '#FFE0B2' },
  { x: 340, front: '#8EC9DB', side: '#539EB6', top: '#BFE5F0' },
]
const line = 'rgb(var(--v-theme-on-soft))'
</script>

<template>
  <svg role="img" :aria-label="$t('login.imageAlt')" viewBox="0 0 472 156" class="image">
    <g v-for="bale in bales" :key="bale.x" :transform="`translate(${bale.x} 8)`">
      <path d="M0 0h92v66H0z" :fill="bale.front" />
      <path d="M68 0h24v66H68z" :fill="bale.side" />
      <path d="M0 0h92v8H0z" :fill="bale.top" />
      <path d="M22 0v66M50 0v66" :stroke="line" stroke-width="3" />
    </g>
    <rect x="12" y="74" width="448" height="44" rx="22" fill="none" :stroke="line" stroke-width="8" />
    <circle v-for="n in 8" :key="n" :cx="56 * n - 16" cy="96" r="12" fill="#fff" :stroke="line" stroke-width="5" />
    <path d="M90 122v28M382 122v28" :stroke="line" stroke-width="10" />
  </svg>
</template>

<style scoped>
.image {
  display: block;
  width: 100%;
  height: auto;
}
</style>
