<!-- A help screenshot in the active theme: public/help/shots/<name>-light.png and -dark.png
     (made by `npm run docs:shots` in g2-editor). Click opens it full size, unless `plain` (e.g. inside a link card).
     `contain`: a wide strip is shown whole in a help card instead of cropped. -->
<script setup lang="ts">
import { withBase } from 'vitepress';

const props = defineProps<{ name: string; alt?: string; width?: string; plain?: boolean; contain?: boolean }>();
const src = (theme: 'light' | 'dark') => withBase(`/help/shots/${props.name}-${theme}.png`);
</script>

<template>
	<figure class="shot" :class="{ 'shot-contain': contain }">
		<component
			:is="plain ? 'span' : 'a'"
			v-for="t in ['light', 'dark'] as const"
			:key="t"
			:class="`shot-${t}`"
			v-bind="plain ? {} : { href: src(t), target: '_blank' }"
		>
			<img :src="src(t)" :alt="alt ?? name" :style="width ? { width } : undefined" loading="lazy" />
		</component>
		<figcaption v-if="$slots.default"><slot /></figcaption>
	</figure>
</template>
