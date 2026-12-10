<script setup>
import { countryOptions } from './countries.js';

defineProps({ modelValue: { type: String, default: '' } });
defineEmits(['update:modelValue']);
</script>

<template>
  <select :value="modelValue" required @change="$emit('update:modelValue', $event.target.value)">
    <option value="" disabled>Choose a country</option>
    <option v-for="country in countryOptions" :key="country.code" :value="country.code">{{ country.name }}</option>
  </select>
</template>
