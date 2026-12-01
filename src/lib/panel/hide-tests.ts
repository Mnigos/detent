import { browser } from 'wxt/browser'
import type { PanelStore } from './store'

/**
 * The "Hide tests" and "Hide translations" view filters, remembered across pull requests. Each
 * has its own key: a change to `settings` remounts detent and asks for the diff again, and these
 * filters must not.
 */
export const HIDE_TESTS_KEY = 'hideTests'
export const HIDE_TRANSLATIONS_KEY = 'hideTranslations'

const FILTERS = {
	tests: { key: HIDE_TESTS_KEY, action: 'hide-tests', field: 'isHidingTests' },
	translations: {
		key: HIDE_TRANSLATIONS_KEY,
		action: 'hide-translations',
		field: 'isHidingTranslations',
	},
} as const

export type HideFilter = keyof typeof FILTERS

async function readFilter(filter: HideFilter): Promise<boolean> {
	const { key } = FILTERS[filter]
	try {
		return (await browser.storage.local.get(key))[key] === true
	} catch {
		return false
	}
}

const writeFilter = (filter: HideFilter, isHiding: boolean) =>
	browser.storage.local.set({ [FILTERS[filter].key]: isHiding }).catch(() => undefined)

/** Flips the filter on this page at once and saves it for the next pull request. */
function toggleFilter(store: PanelStore, filter: HideFilter) {
	const { action, field } = FILTERS[filter]
	const isHiding = !store.getSnapshot()[field]
	store.dispatch({ type: action, isHiding })
	void writeFilter(filter, isHiding)
}

export const readHideTests = () => readFilter('tests')
export const writeHideTests = (isHiding: boolean) => writeFilter('tests', isHiding)
export const toggleHideTests = (store: PanelStore) => toggleFilter(store, 'tests')
export const readHideTranslations = () => readFilter('translations')
export const writeHideTranslations = (isHiding: boolean) => writeFilter('translations', isHiding)
export const toggleHideTranslations = (store: PanelStore) => toggleFilter(store, 'translations')

/** Another tab, or this one, saving either filter applies it here as well. */
export function followHideFilters(store: PanelStore): () => void {
	const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
		if (area !== 'local') return

		for (const { key, action } of Object.values(FILTERS))
			if (key in changes)
				store.dispatch({ type: action, isHiding: changes[key]?.newValue === true })
	}
	browser.storage.onChanged.addListener(onChanged)
	// A change saved after the session read the filters and before this listener existed would be
	// lost; one more read once the listener is on catches it. The store ignores unchanged values.
	let isStopped = false
	for (const filter of Object.keys(FILTERS) as HideFilter[])
		void readFilter(filter).then((isHiding) => {
			if (!isStopped) store.dispatch({ type: FILTERS[filter].action, isHiding })
		})

	return () => {
		isStopped = true
		browser.storage.onChanged.removeListener(onChanged)
	}
}
