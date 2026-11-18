<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue';
import { COUNTRIES, COUNTRY_BY_CODE } from '../money.js';

const props = defineProps({ modelValue: String, disabled: Boolean });
const emit = defineEmits(['update:modelValue']);
const id = useId();
const open = ref(false), query = ref(''), active = ref(-1), list = ref(null);
const countries = [...COUNTRIES].sort((a, b) => a.name.localeCompare(b.name, 'en'));
const selected = computed(() => COUNTRY_BY_CODE[props.modelValue]?.name || '');
const matches = computed(() => {
  const value = query.value.trim().toLocaleLowerCase();
  return countries.filter(country => country.name.toLocaleLowerCase().includes(value) || country.code.toLowerCase() === value);
});
function close() { open.value = false; query.value = ''; active.value = -1; }
function pick(country) { emit('update:modelValue', country.code); close(); }
function search(event) { query.value = event.target.value; open.value = true; active.value = -1; }
async function move(direction) {
  if (!open.value) { open.value = true; active.value = -1; }
  if (!matches.value.length) return;
  active.value = active.value < 0 ? (direction > 0 ? 0 : matches.value.length - 1) : (active.value + direction + matches.value.length) % matches.value.length;
  await nextTick();
  list.value?.children[active.value]?.scrollIntoView({ block: 'nearest' });
}
function enter(event) {
  if (!open.value) return;
  event.preventDefault();
  const country = matches.value[active.value] || (matches.value.length === 1 ? matches.value[0] : null);
  if (country) pick(country);
}
watch(() => props.disabled, disabled => { if (disabled) close(); });
</script>

<template>
  <div class="country-picker">
    <input type="text" role="combobox" aria-label="Country or territory" autocomplete="off"
      aria-autocomplete="list" :aria-expanded="open" :aria-controls="`${id}-list`"
      :aria-activedescendant="open && active >= 0 ? `${id}-${matches[active]?.code}` : undefined"
      :value="open ? query : selected" :placeholder="open ? 'Search countries' : 'Choose a country'"
      :disabled="disabled" @focus="open = true" @click="open = true" @input="search" @blur="close"
      @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter="enter" @keydown.esc.prevent.stop="close">
    <ul v-if="open" :id="`${id}-list`" ref="list" role="listbox" aria-label="Countries">
      <li v-for="(country, index) in matches" :id="`${id}-${country.code}`" :key="country.code"
        role="option" :aria-selected="country.code === modelValue" :class="{ active: index === active }"
        @pointerdown.prevent @click="pick(country)">{{ country.name }}</li>
      <li v-if="!matches.length" role="presentation" class="empty">No countries found</li>
    </ul>
  </div>
</template>

<style scoped>
.country-picker{position:relative;width:100%}
.country-picker input{width:100%;min-width:0;min-height:54px;padding:14px;box-sizing:border-box;background:var(--field);color:var(--ink);border:1px solid var(--line);border-radius:0;font:400 16px var(--body)}
ul{position:absolute;z-index:30;top:100%;left:0;right:0;max-height:280px;overflow-y:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none;background:var(--card);border:1px solid var(--line)}
li{padding:12px 14px;min-height:44px;box-sizing:border-box;cursor:pointer;font-size:16px}
li.active,li[aria-selected=true]{background:var(--soft);color:var(--ink)}
.empty{color:var(--mute);cursor:default}
</style>
