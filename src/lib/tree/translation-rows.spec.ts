// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ENV, HANDLER_SPEC, nativeTree } from '../../test/changes-page'
import {
	ENGLISH,
	FRENCH,
	GERMAN,
	loadTranslationsPage,
	TRANSLATION_LAYERS,
} from '../../test/translations-page'
import { createPanelStore, type PanelLayer } from '../panel/store'
import { createDiffView } from './diffs'
import { findDiffsList } from './native'
import { createTreeView, type TreeHandlers } from './render'

let page: Awaited<ReturnType<typeof loadTranslationsPage>>
let store: ReturnType<typeof createPanelStore>
let view: ReturnType<typeof createTreeView> | undefined
let diffs: ReturnType<typeof createDiffView> | undefined
let handlers: TreeHandlers

const row = (path: string) => document.querySelector(`#detent-tree li[data-path="${path}"]`)
const nativeRow = (path: string) => document.getElementById(path)
const hint = () =>
	[...document.querySelectorAll<HTMLElement>('#detent-tree [data-detent-hint]')].find(
		(element) => !element.hidden && element.textContent?.includes('translation'),
	)
const diff = (path: string) =>
	document.getElementById(page.anchorIds.get(path) ?? '')?.parentElement

beforeEach(async () => {
	page = await loadTranslationsPage()
	store = createPanelStore(TRANSLATION_LAYERS, { status: '', savePosition: vi.fn() })
	handlers = {
		onSelect: vi.fn(),
		onToggleTrailing: vi.fn(),
		onToggleSection: vi.fn(),
		onSetMode: vi.fn(),
		onToggleTests: vi.fn(),
		onToggleTranslations: vi.fn(),
	}
})

afterEach(() => {
	view?.detach()
	diffs?.detach()
	view = undefined
	diffs = undefined
	document.body.replaceChildren()
})

describe('Hide translations in the tree', () => {
	it('keeps all copies and no translation hint until the switch is on', () => {
		view = createTreeView(page.templates, page.anchorIds, handlers)
		view.apply(nativeTree(), store.getSnapshot())
		expect(row(ENGLISH)).not.toBeNull()
		expect(row(GERMAN)).not.toBeNull()
		expect(row(FRENCH)).not.toBeNull()
		expect(hint()).toBeUndefined()
	})

	it('removes translations and offers a Show action that calls only their handler', () => {
		view = createTreeView(page.templates, page.anchorIds, handlers)
		store.dispatch({ type: 'hide-translations', isHiding: true })
		view.apply(nativeTree(), store.getSnapshot())
		expect(row(GERMAN)).toBeNull()
		expect(row(FRENCH)).toBeNull()
		expect(row(ENGLISH)).not.toBeNull()
		expect(row(HANDLER_SPEC)).not.toBeNull()
		expect(hint()?.textContent).toContain('2 translations hidden')
		expect(hint()?.querySelector('button')?.textContent).toBe('Show')
		hint()?.querySelector('button')?.click()
		expect(handlers.onToggleTranslations).toHaveBeenCalledTimes(1)
		expect(handlers.onToggleTests).not.toHaveBeenCalled()
		store.dispatch({ type: 'hide-translations', isHiding: false })
		view.apply(nativeTree(), store.getSnapshot())
		expect(row(GERMAN)).not.toBeNull()
		expect(hint()).toBeUndefined()
	})

	it('removes a layer left with no shown file', () => {
		const layers: PanelLayer[] = [
			{
				id: 'source',
				name: 'Source',
				summary: '',
				isTrailing: false,
				files: [{ path: ENGLISH, role: 'server', additions: 1, deletions: 0 }],
			},
			{
				id: 'translations',
				name: 'Translations',
				summary: '',
				isTrailing: false,
				files: [{ path: GERMAN, role: 'server', additions: 1, deletions: 0 }],
			},
		]
		store = createPanelStore(layers, {
			status: '',
			savePosition: vi.fn(),
			isHidingTranslations: true,
		})
		view = createTreeView(page.templates, page.anchorIds, handlers)
		view.apply(nativeTree(), store.getSnapshot())
		expect(document.querySelector('#detent-tree li[data-layer="translations"]')).toBeNull()
		expect(document.querySelector('#detent-tree li[data-layer="source"]')).not.toBeNull()
		expect(hint()?.textContent).toContain('1 translation hidden')
	})

	it('removes translated files from Priority Review even when its source is in another section', () => {
		const files = TRANSLATION_LAYERS.flatMap((layer) => layer.files)
		const priorities: PanelLayer[] = [
			{
				id: 'urgent',
				name: 'Urgent',
				summary: '',
				isTrailing: false,
				isCollapsible: true,
				files: files.filter((file) => file.path === GERMAN || file.path === FRENCH),
			},
			{
				id: 'source',
				name: 'Source',
				summary: '',
				isTrailing: false,
				isCollapsible: true,
				files: files.filter((file) => file.path === ENGLISH),
			},
		]
		store = createPanelStore(TRANSLATION_LAYERS, {
			status: '',
			savePosition: vi.fn(),
			priorityLayers: priorities,
			position: { isPriority: true },
			isHidingTranslations: true,
		})
		view = createTreeView(page.templates, page.anchorIds, handlers)
		view.apply(nativeTree(), store.getSnapshot())
		expect(row(GERMAN)).toBeNull()
		expect(row(ENGLISH)).not.toBeNull()
		expect(document.querySelector('#detent-tree li[data-layer="urgent"]')).toBeNull()
	})

	it('hides both filters in native Files rows and restores each independently', () => {
		view = createTreeView(page.templates, page.anchorIds, handlers)
		store.dispatch({ type: 'set-mode', mode: 'files' })
		store.dispatch({ type: 'hide-tests', isHiding: true })
		store.dispatch({ type: 'hide-translations', isHiding: true })
		view.apply(nativeTree(), store.getSnapshot())
		expect(nativeRow(GERMAN)?.style.display).toBe('none')
		expect(nativeRow(HANDLER_SPEC)?.style.display).toBe('none')
		expect(nativeRow(ENGLISH)?.style.display).toBe('')
		store.dispatch({ type: 'hide-translations', isHiding: false })
		view.apply(nativeTree(), store.getSnapshot())
		expect(nativeRow(GERMAN)?.style.display).toBe('')
		expect(nativeRow(HANDLER_SPEC)?.style.display).toBe('none')
		view.detach()
		expect(nativeRow(HANDLER_SPEC)?.style.display).toBe('')
	})
})

describe('Hide translations in the diffs', () => {
	it.each(['layers', 'priority', 'files'] as const)(
		'hides both filters in %s mode and restores them on detach',
		(mode) => {
			const layers = TRANSLATION_LAYERS.map((layer) => ({ ...layer, isCollapsible: true }))
			store = createPanelStore(TRANSLATION_LAYERS, {
				status: '',
				savePosition: vi.fn(),
				priorityLayers: layers,
			})
			store.dispatch({ type: 'set-mode', mode })
			store.dispatch({ type: 'hide-tests', isHiding: true })
			store.dispatch({ type: 'hide-translations', isHiding: true })
			diffs = createDiffView(page.anchorIds)
			const list = findDiffsList()
			expect(list).not.toBeNull()
			if (!list) throw new Error('Missing fixture diff list')
			diffs.apply(list, store.getSnapshot())
			expect(diff(GERMAN)?.style.display).toBe('none')
			expect(diff(FRENCH)?.style.display).toBe('none')
			expect(diff(HANDLER_SPEC)?.style.display).toBe('none')
			expect(diff(ENGLISH)?.style.display).toBe('')
			expect(diff(ENV)?.style.display).toBe('')
			store.dispatch({ type: 'hide-translations', isHiding: false })
			diffs.apply(list, store.getSnapshot())
			expect(diff(GERMAN)?.style.display).toBe('')
			expect(diff(HANDLER_SPEC)?.style.display).toBe('none')
			diffs.detach()
			expect(diff(HANDLER_SPEC)?.style.display).toBe('')
		},
	)
})
