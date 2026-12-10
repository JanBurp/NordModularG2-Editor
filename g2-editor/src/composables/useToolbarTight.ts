import { onMounted, onUnmounted, type Ref } from 'vue';

// Two steps for a toolbar whose items don't fit (no fixed widths: the items are the user's choice):
//   data-tight    at full size they wrap onto a second row, or an item with a max-width (the ModulePicker) had to shrink
//   data-tighter  with data-tight applied (and the picker shrunk) they still wrap, and hiding its items brings them
//                 back onto one row (if they'd wrap anyway, nothing more hides)
// Items hide on them (group-data-tight/toolbar:hidden) to make room. Measured with the flags off, then set before
// paint, so nothing hides while there's room for it.
export function useToolbarTight(el: Ref<HTMLElement | null>): void {
	let resize: ResizeObserver | null = null;
	let mutation: MutationObserver | null = null;

	const kids = (bar: HTMLElement) => [...bar.children].map((c) => ({ c, r: c.getBoundingClientRect() })).filter(({ r }) => r.width > 0);
	const oneRow = (bar: HTMLElement) => kids(bar).every(({ r }, _, all) => r.top < all[0].r.bottom);
	const unshrunk = (bar: HTMLElement) => kids(bar).every(({ c, r }) => !(r.width < parseFloat(window.getComputedStyle(c).maxWidth) - 0.5));

	const update = () => {
		const bar = el.value;
		if (!bar) return;
		delete bar.dataset.tight;
		delete bar.dataset.tighter;
		if (oneRow(bar) && unshrunk(bar)) return;
		bar.dataset.tight = '';
		if (oneRow(bar)) return;
		bar.dataset.tighter = '';
		if (!oneRow(bar)) delete bar.dataset.tighter;
	};

	// the bar for window resizes, its items for content changes (picker category, patch name, …)
	const observeAll = () => {
		const bar = el.value;
		if (!bar || !resize) return;
		resize.disconnect();
		for (const e of [bar, ...bar.children]) resize.observe(e);
	};

	onMounted(() => {
		if (!el.value) return;
		resize = new ResizeObserver(update);
		mutation = new MutationObserver(() => (observeAll(), update())); // the user edited the layout
		mutation.observe(el.value, { childList: true });
		observeAll();
	});
	onUnmounted(() => {
		resize?.disconnect();
		mutation?.disconnect();
	});
}
