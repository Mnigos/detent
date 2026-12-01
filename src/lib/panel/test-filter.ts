import type { PanelFile, PanelLayer, PanelState } from './store'
import { translationPaths } from './translations'

export const isTestFile = (file: PanelFile) => file.role === 'test'

/** The layers with the files `isHidden` picks taken out; a layer left empty disappears. */
export function withoutFiles(
	layers: PanelLayer[],
	isHidden: (file: PanelFile) => boolean,
): PanelLayer[] {
	if (!layers.some((layer) => layer.files.some(isHidden))) return layers

	return layers.flatMap((layer) => {
		const files = layer.files.filter((file) => !isHidden(file))

		return files.length > 0 ? [{ ...layer, files }] : []
	})
}

/** The layers with their test files taken out; a layer left empty disappears. */
export const withoutTests = (layers: PanelLayer[]) => withoutFiles(layers, isTestFile)

// Grouping and ranking keep the same files, so the families are worked out once per grouping.
const translationsOf = new WeakMap<PanelLayer[], ReadonlySet<string>>()

/** The translated copies in the pull request, whichever way the filters are set. */
export function translationFiles(state: Pick<PanelState, 'groupLayers'>): ReadonlySet<string> {
	let paths = translationsOf.get(state.groupLayers)
	if (!paths) {
		paths = translationPaths(
			state.groupLayers.flatMap((layer) => layer.files.map((file) => file.path)),
		)
		translationsOf.set(state.groupLayers, paths)
	}

	return paths
}

type FilterState = Pick<PanelState, 'groupLayers' | 'isHidingTests' | 'isHidingTranslations'>

/** Whether the filters as set take this file off the page. */
export function hiddenFileFilter(state: FilterState): (file: PanelFile) => boolean {
	const translations = state.isHidingTranslations ? translationFiles(state) : new Set<string>()

	return (file) => (state.isHidingTests && isTestFile(file)) || translations.has(file.path)
}

/** The pull request has a test file, so the Hide tests switch has something to take off the page. */
export const hasTestFiles = (state: Pick<PanelState, 'groupLayers'>) =>
	state.groupLayers.some((layer) => layer.files.some(isTestFile))

/** The pull request has a translated copy, so the Hide translations switch has something to hide. */
export const hasTranslationFiles = (state: Pick<PanelState, 'groupLayers'>) =>
	translationFiles(state).size > 0

const filesOf = (state: PanelState) => [...state.groupLayers, ...state.priorityLayers]

/** The test files the filter takes off the page; empty while tests are shown. */
export const hiddenTestPaths = (state: PanelState): ReadonlySet<string> =>
	new Set(
		state.isHidingTests
			? filesOf(state).flatMap((layer) => layer.files.filter(isTestFile).map((file) => file.path))
			: [],
	)

/** The translated copies the filter takes off the page; empty while translations are shown. */
export const hiddenTranslationPaths = (state: PanelState): ReadonlySet<string> =>
	state.isHidingTranslations ? translationFiles(state) : new Set()

/** Every file either filter takes off the page. */
export const hiddenPaths = (state: PanelState): ReadonlySet<string> =>
	new Set([...hiddenTestPaths(state), ...hiddenTranslationPaths(state)])

export const hiddenTestsHint = (count: number) =>
	`${count} test file${count === 1 ? '' : 's'} hidden`

export const hiddenTranslationsHint = (count: number) =>
	`${count} translation${count === 1 ? '' : 's'} hidden`
