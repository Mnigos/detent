import { describe, expect, it, vi } from 'vitest'
import type { FileRole } from '../layers/roles'
import {
	createPanelStore,
	currentFile,
	isLayerComplete,
	type PanelLayer,
	viewedCount,
} from './store'
import {
	hiddenFileFilter,
	hiddenPaths,
	hiddenTestPaths,
	hiddenTestsHint,
	hiddenTranslationPaths,
	hiddenTranslationsHint,
	translationFiles,
	withoutFiles,
	withoutTests,
} from './test-filter'

const file = (path: string, role: FileRole = 'server') => ({
	path,
	role,
	additions: 1,
	deletions: 0,
})

const layer = (id: string, ...files: ReturnType<typeof file>[]): PanelLayer => ({
	id,
	name: id,
	summary: '',
	isTrailing: false,
	files,
})

const API = layer('api', file('api/a.ts'), file('api/a.spec.ts', 'test'), file('api/b.ts'))
const TESTS = layer('tests', file('e2e/flow.ts', 'test'), file('api/b.test.ts', 'test'))
const WEB = layer('web', file('web/page.tsx', 'ui'), file('web/page.test.tsx', 'test'))
const LAYERS = [API, TESTS, WEB]
const PRIORITY = [
	{
		...layer('urgent', file('api/a.spec.ts', 'test'), file('web/page.tsx', 'ui')),
		isCollapsible: true,
	},
	{ ...layer('low', file('api/a.ts'), file('e2e/flow.ts', 'test')), isCollapsible: true },
]

const paths = (layers: PanelLayer[]) => layers.map((entry) => entry.files.map((f) => f.path))
const storeOf = (
	options: Parameters<typeof createPanelStore>[1] = {
		status: '',
		savePosition: vi.fn(),
	},
) => createPanelStore(LAYERS, options)

describe('withoutTests', () => {
	it('drops test files and the layers left empty, keeping the others as they were', () => {
		const shown = withoutTests(LAYERS)
		expect(shown.map((entry) => entry.id)).toEqual(['api', 'web'])
		expect(paths(shown)).toEqual([['api/a.ts', 'api/b.ts'], ['web/page.tsx']])
		expect(shown[0]).toMatchObject({ name: 'api', summary: '', isTrailing: false })
	})

	it('returns the same layers when there is no test file to drop', () => {
		const layers = [layer('only', file('a.ts'))]
		expect(withoutTests(layers)).toBe(layers)
	})
})

describe('hiddenTestsHint', () => {
	it.each([
		[1, '1 test file hidden'],
		[12, '12 test files hidden'],
	])('says %i as "%s"', (count, text) => {
		expect(hiddenTestsHint(count)).toBe(text)
	})
})

describe('hide-tests in the panel store', () => {
	it('filters the layers on screen without touching the group layers', () => {
		const store = storeOf()
		store.dispatch({ type: 'hide-tests', isHiding: true })
		const state = store.getSnapshot()
		expect(state.isHidingTests).toBe(true)
		expect(paths(state.layers)).toEqual([['api/a.ts', 'api/b.ts'], ['web/page.tsx']])
		expect(state.groupLayers).toBe(LAYERS)
		expect([...hiddenTestPaths(state)].sort()).toEqual([
			'api/a.spec.ts',
			'api/b.test.ts',
			'e2e/flow.ts',
			'web/page.test.tsx',
		])

		store.dispatch({ type: 'hide-tests', isHiding: false })
		expect(store.getSnapshot().layers).toBe(LAYERS)
		expect(hiddenTestPaths(store.getSnapshot()).size).toBe(0)
	})

	it('ignores a dispatch that repeats the current filter', () => {
		const store = storeOf()
		const before = store.getSnapshot()
		store.dispatch({ type: 'hide-tests', isHiding: false })
		expect(store.getSnapshot()).toBe(before)
	})

	it('counts viewed files and completes layers over the shown files only', () => {
		const store = storeOf({
			status: '',
			savePosition: vi.fn(),
			viewed: new Set(['api/a.ts', 'api/b.ts']),
			isHidingTests: true,
		})
		const [api] = store.getSnapshot().layers
		expect(api && viewedCount(api, store.getSnapshot().viewed)).toBe(2)
		expect(api?.files).toHaveLength(2)
		expect(isLayerComplete(api, store.getSnapshot().viewed)).toBe(true)
	})

	it('walks j/k and n/p over shown files and layers only', () => {
		const store = storeOf({ status: '', savePosition: vi.fn(), isHidingTests: true })
		const walk: (string | undefined)[] = []
		for (let step = 0; step < 4; step += 1) {
			walk.push(currentFile(store.getSnapshot())?.path)
			store.dispatch({ type: 'next-file' })
		}
		expect(walk).toEqual(['api/a.ts', 'api/b.ts', 'web/page.tsx', 'web/page.tsx'])
		store.dispatch({ type: 'previous-layer' })
		expect(store.getSnapshot().layers[store.getSnapshot().layerIndex]?.id).toBe('api')
		store.dispatch({ type: 'next-layer' })
		expect(store.getSnapshot().layers[store.getSnapshot().layerIndex]?.id).toBe('web')
	})

	it('jumps to the next unviewed shown file when a layer is finished', () => {
		const store = storeOf({ status: '', savePosition: vi.fn(), isHidingTests: true })
		store.dispatch({ type: 'viewed', paths: new Set(['api/a.ts', 'api/b.ts']) })
		expect(currentFile(store.getSnapshot())?.path).toBe('web/page.tsx')
		expect(store.getSnapshot().toast).toBe('Layer 1 done. Next: web')
	})

	it('moves the cursor off a test file that is being hidden, then keeps it on show', () => {
		const store = storeOf({
			status: '',
			savePosition: vi.fn(),
			position: { layerIndex: 1, fileIndex: 0 },
		})
		expect(currentFile(store.getSnapshot())?.path).toBe('e2e/flow.ts')
		store.dispatch({ type: 'hide-tests', isHiding: true })
		expect(currentFile(store.getSnapshot())?.path).toBe('web/page.tsx')
		store.dispatch({ type: 'hide-tests', isHiding: false })
		expect(currentFile(store.getSnapshot())?.path).toBe('web/page.tsx')
	})

	it('falls back to the file before when no shown file follows', () => {
		const store = storeOf({
			status: '',
			savePosition: vi.fn(),
			position: { layerIndex: 2, fileIndex: 1 },
		})
		store.dispatch({ type: 'hide-tests', isHiding: true })
		expect(currentFile(store.getSnapshot())?.path).toBe('web/page.tsx')
	})

	it('keeps the selected shown file in place across the toggle', () => {
		const store = storeOf({
			status: '',
			savePosition: vi.fn(),
			position: { layerIndex: 2, fileIndex: 0 },
		})
		store.dispatch({ type: 'hide-tests', isHiding: true })
		expect(store.getSnapshot()).toMatchObject({ layerIndex: 1, fileIndex: 0 })
	})

	it('filters Priority Review sections and new labels while hiding', () => {
		const store = storeOf({
			status: '',
			savePosition: vi.fn(),
			priorityLayers: PRIORITY,
			isHidingTests: true,
		})
		store.dispatch({ type: 'set-mode', mode: 'priority' })
		expect(paths(store.getSnapshot().layers)).toEqual([['web/page.tsx'], ['api/a.ts']])
		store.dispatch({ type: 'set-mode', mode: 'files' })
		expect(paths(store.getSnapshot().layers)).toEqual([['web/page.tsx'], ['api/a.ts']])
		store.dispatch({ type: 'set-mode', mode: 'layers' })
		store.dispatch({
			type: 'labels',
			layers: [layer('all', file('api/a.ts'), file('api/a.spec.ts', 'test'))],
			status: 'Done.',
		})
		expect(paths(store.getSnapshot().layers)).toEqual([['api/a.ts']])
	})

	it('opens a folded priority section when the cursor moves off a hidden test into it', () => {
		const sections = [
			{
				...layer('folded', file('api/a.spec.ts', 'test'), file('api/a.ts')),
				isCollapsible: true,
			},
		]
		const store = storeOf({
			status: '',
			savePosition: vi.fn(),
			priorityLayers: sections,
			position: { isPriority: true },
		})
		store.dispatch({ type: 'toggle-section', id: 'folded' })
		expect(store.getSnapshot().collapsedSections.has('folded')).toBe(true)
		store.dispatch({ type: 'hide-tests', isHiding: true })
		expect(currentFile(store.getSnapshot())?.path).toBe('api/a.ts')
		expect(store.getSnapshot().collapsedSections.has('folded')).toBe(false)
	})

	it('does not save a position change caused only by filtering out other layers', () => {
		const savePosition = vi.fn()
		const store = storeOf({ status: '', savePosition })
		store.dispatch({ type: 'hide-tests', isHiding: true })
		expect(savePosition).not.toHaveBeenCalled()
	})
})

const ENGLISH = file('messages/en.ts')
const GERMAN = file('messages/de.ts')
const FRENCH = file('messages/fr.ts')
const LOCALE_TEST = file('messages/de.spec.ts', 'test')
const ENGLISH_TEST = file('messages/en.spec.ts', 'test')
const TRANSLATION_LAYERS = [
	layer('source', ENGLISH, ENGLISH_TEST),
	layer('translations', GERMAN, FRENCH, LOCALE_TEST),
	layer('app', file('app.ts'), file('app.spec.ts', 'test')),
]
const TRANSLATION_PRIORITY = [
	{ ...layer('urgent', FRENCH), isCollapsible: true },
	{ ...layer('source', ENGLISH, GERMAN, ENGLISH_TEST, LOCALE_TEST), isCollapsible: true },
]
const translationStore = (options: Partial<Parameters<typeof createPanelStore>[1]> = {}) =>
	createPanelStore(TRANSLATION_LAYERS, {
		status: '',
		savePosition: vi.fn(),
		priorityLayers: TRANSLATION_PRIORITY,
		...options,
	})

describe('translation file filters', () => {
	it('finds families across layers regardless of filter settings', () => {
		const store = translationStore()
		expect(translationFiles(store.getSnapshot())).toEqual(
			new Set([GERMAN.path, FRENCH.path, LOCALE_TEST.path]),
		)
		expect(hiddenTranslationPaths(store.getSnapshot())).toEqual(new Set())
		expect(hiddenPaths(store.getSnapshot())).toEqual(new Set())
	})

	it('drops matching files and empty layers without mutating the original layers', () => {
		const store = translationStore({ isHidingTranslations: true })
		const state = store.getSnapshot()
		const shown = withoutFiles(TRANSLATION_LAYERS, hiddenFileFilter(state))
		expect(shown.map((entry) => entry.id)).toEqual(['source', 'app'])
		expect(paths(shown)).toEqual([
			[ENGLISH.path, ENGLISH_TEST.path],
			['app.ts', 'app.spec.ts'],
		])
		expect(TRANSLATION_LAYERS[1]?.files).toEqual([GERMAN, FRENCH, LOCALE_TEST])
		expect(shown[0]).toMatchObject({ name: 'source', summary: '', isTrailing: false })
	})

	it('returns the original layers when no file matches', () => {
		expect(withoutFiles(TRANSLATION_LAYERS, () => false)).toBe(TRANSLATION_LAYERS)
	})

	it('unites both filters without counting a translated test twice', () => {
		const state = translationStore({
			isHidingTests: true,
			isHidingTranslations: true,
		}).getSnapshot()
		expect(hiddenPaths(state)).toEqual(
			new Set([GERMAN.path, FRENCH.path, LOCALE_TEST.path, ENGLISH_TEST.path, 'app.spec.ts']),
		)
		expect(hiddenFileFilter(state)(ENGLISH)).toBe(false)
		expect(hiddenFileFilter(state)(GERMAN)).toBe(true)
		expect(hiddenFileFilter(state)(ENGLISH_TEST)).toBe(true)
	})

	it.each([
		[1, '1 translation hidden'],
		[3, '3 translations hidden'],
	])('says %i as "%s"', (count, text) => {
		expect(hiddenTranslationsHint(count)).toBe(text)
	})
})

describe('hide-translations in the panel store', () => {
	it('defaults to showing translations and ignores a repeated filter action', () => {
		const store = translationStore()
		const before = store.getSnapshot()
		expect(before.isHidingTranslations).toBe(false)
		store.dispatch({ type: 'hide-translations', isHiding: false })
		expect(store.getSnapshot()).toBe(before)
	})

	it('filters immediately at creation and restores the original group layers on show', () => {
		const store = translationStore({ isHidingTranslations: true })
		expect(paths(store.getSnapshot().layers)).toEqual([
			[ENGLISH.path, ENGLISH_TEST.path],
			['app.ts', 'app.spec.ts'],
		])
		expect(store.getSnapshot().groupLayers).toBe(TRANSLATION_LAYERS)
		store.dispatch({ type: 'hide-translations', isHiding: false })
		expect(store.getSnapshot().layers).toBe(TRANSLATION_LAYERS)
		expect(hiddenTranslationPaths(store.getSnapshot()).size).toBe(0)
	})

	it('keeps a single changed locale file visible', () => {
		const layers = [layer('only', GERMAN)]
		const store = createPanelStore(layers, {
			status: '',
			savePosition: vi.fn(),
			isHidingTranslations: true,
		})
		expect(store.getSnapshot().layers).toBe(layers)
		expect(hiddenTranslationPaths(store.getSnapshot()).size).toBe(0)
	})

	it('uses the whole pull request to filter a Priority section containing only a translation', () => {
		const store = translationStore({ position: { isPriority: true }, isHidingTranslations: true })
		expect(store.getSnapshot().layers.map((entry) => entry.id)).toEqual(['source'])
		expect(paths(store.getSnapshot().layers)).toEqual([[ENGLISH.path, ENGLISH_TEST.path]])
		expect(store.getSnapshot().priorityLayers).toBe(TRANSLATION_PRIORITY)
		store.dispatch({ type: 'set-mode', mode: 'layers' })
		expect(store.getSnapshot().layers.map((entry) => entry.id)).toEqual(['source', 'app'])
	})

	it('skips translated files in both directions and skips the empty layer', () => {
		const store = translationStore({ isHidingTests: true, isHidingTranslations: true })
		expect(currentFile(store.getSnapshot())?.path).toBe(ENGLISH.path)
		store.dispatch({ type: 'next-file' })
		expect(currentFile(store.getSnapshot())?.path).toBe('app.ts')
		store.dispatch({ type: 'next-file' })
		expect(currentFile(store.getSnapshot())?.path).toBe('app.ts')
		store.dispatch({ type: 'previous-file' })
		expect(currentFile(store.getSnapshot())?.path).toBe(ENGLISH.path)
	})

	it('moves the cursor to the next shown file when its translation is hidden', () => {
		const store = translationStore({ position: { layerIndex: 1, fileIndex: 0 } })
		expect(currentFile(store.getSnapshot())?.path).toBe(GERMAN.path)
		store.dispatch({ type: 'hide-translations', isHiding: true })
		expect(currentFile(store.getSnapshot())?.path).toBe('app.ts')
		store.dispatch({ type: 'hide-translations', isHiding: false })
		expect(currentFile(store.getSnapshot())?.path).toBe('app.ts')
	})

	it('moves the cursor to the last shown file before a hidden translation at the end', () => {
		const store = createPanelStore([layer('text', ENGLISH, GERMAN, FRENCH)], {
			status: '',
			savePosition: vi.fn(),
			position: { fileIndex: 2 },
		})
		store.dispatch({ type: 'hide-translations', isHiding: true })
		expect(currentFile(store.getSnapshot())?.path).toBe(ENGLISH.path)
	})

	it('keeps the cursor on a source copy when other files disappear', () => {
		const store = translationStore()
		store.dispatch({ type: 'hide-translations', isHiding: true })
		expect(currentFile(store.getSnapshot())?.path).toBe(ENGLISH.path)
	})

	it.each(['tests-first', 'translations-first'])(
		'combines both filters with %s and turns either off independently',
		(order) => {
			const store = translationStore()
			const first = order === 'tests-first' ? 'hide-tests' : 'hide-translations'
			const second = order === 'tests-first' ? 'hide-translations' : 'hide-tests'
			store.dispatch({ type: first, isHiding: true })
			store.dispatch({ type: second, isHiding: true })
			expect(paths(store.getSnapshot().layers)).toEqual([[ENGLISH.path], ['app.ts']])
			store.dispatch({ type: 'hide-translations', isHiding: false })
			expect(paths(store.getSnapshot().layers)).toEqual([
				[ENGLISH.path],
				[GERMAN.path, FRENCH.path],
				['app.ts'],
			])
			store.dispatch({ type: 'hide-translations', isHiding: true })
			store.dispatch({ type: 'hide-tests', isHiding: false })
			expect(paths(store.getSnapshot().layers)).toEqual([
				[ENGLISH.path, ENGLISH_TEST.path],
				['app.ts', 'app.spec.ts'],
			])
		},
	)

	it('recomputes translation families after the grouping changes', () => {
		const store = translationStore({ isHidingTranslations: true })
		const updated = [layer('only-german', GERMAN)]
		store.dispatch({ type: 'labels', layers: updated, status: 'Updated' })
		expect(store.getSnapshot().layers).toBe(updated)
		expect(hiddenTranslationPaths(store.getSnapshot())).toEqual(new Set())
	})

	it('filters Priority sections arriving after the switch was turned on', () => {
		const store = translationStore({ isHidingTranslations: true })
		store.dispatch({ type: 'set-mode', mode: 'priority' })
		store.dispatch({
			type: 'priorities',
			layers: [layer('new', GERMAN, ENGLISH)],
			status: 'Updated',
		})
		expect(paths(store.getSnapshot().layers)).toEqual([[ENGLISH.path]])
	})
})
