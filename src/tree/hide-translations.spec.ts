// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { ContentScriptContext } from 'wxt/utils/content-script-context'
import { followHideFilters, HIDE_TESTS_KEY, HIDE_TRANSLATIONS_KEY } from '../lib/panel/hide-tests'
import { createReviewSession } from '../lib/panel/session'
import { createPanelStore, currentFile } from '../lib/panel/store'
import { HANDLER_SPEC, LOCK } from '../test/changes-page'
import {
	ENGLISH,
	FRENCH,
	GERMAN,
	loadTranslationsPage,
	TRANSLATION_LAYERS,
} from '../test/translations-page'
import { startTree } from './mount'

vi.mock('../lib/panel/session', () => ({ createReviewSession: vi.fn() }))

let tree: Awaited<ReturnType<typeof startTree>>
let store: ReturnType<typeof createPanelStore>
let ctx: ContentScriptContext
let stopFollowing: () => void
let anchorIds: Map<string, string>

const translationsButton = () =>
	document.querySelector<HTMLButtonElement>('#detent-tree-toggle [data-detent-translations]')
const testsButton = () =>
	document.querySelector<HTMLButtonElement>('#detent-tree-toggle [data-detent-tests]')
const row = (path: string) => document.querySelector(`#detent-tree li[data-path="${path}"]`)
const diff = (path: string) => document.getElementById(anchorIds.get(path) ?? '')?.parentElement
const hint = () =>
	[...document.querySelectorAll<HTMLElement>('#detent-tree [data-detent-hint]')].find(
		(element) => !element.hidden && element.textContent?.includes('translation'),
	)
const press = async (key: string) => {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
	await vi.advanceTimersByTimeAsync(50)
}

beforeEach(async () => {
	fakeBrowser.reset()
	;({ anchorIds } = await loadTranslationsPage())
	vi.useFakeTimers()
	vi.stubGlobal('scrollTo', vi.fn())
	store = createPanelStore(TRANSLATION_LAYERS, { status: 'Ready', savePosition: vi.fn() })
	stopFollowing = followHideFilters(store)
	vi.mocked(createReviewSession).mockResolvedValue({ store, anchorIds, stop: vi.fn() })
	ctx = new ContentScriptContext('hide-translations-test')
	tree = await startTree(ctx, { owner: 'owner', repo: 'repo', number: 1, tab: 'changes' })
	tree.mount()
	await vi.advanceTimersByTimeAsync(50)
})

afterEach(() => {
	stopFollowing()
	tree.remove()
	ctx.abort()
	vi.clearAllTimers()
	vi.useRealTimers()
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	document.body.replaceChildren()
})

describe('Hide translations on the Changes page', () => {
	it('hides rows and diffs on click, saves the choice and restores them with Show', async () => {
		expect(row(GERMAN)).not.toBeNull()
		expect(translationsButton()?.getAttribute('aria-pressed')).toBe('false')
		translationsButton()?.click()
		await vi.advanceTimersByTimeAsync(50)
		expect(row(GERMAN)).toBeNull()
		expect(row(FRENCH)).toBeNull()
		expect(row(ENGLISH)).not.toBeNull()
		expect(diff(GERMAN)?.style.display).toBe('none')
		expect(translationsButton()?.getAttribute('aria-pressed')).toBe('true')
		expect(hint()?.textContent).toContain('2 translations hidden')
		await expect(fakeBrowser.storage.local.get(null)).resolves.toEqual({
			[HIDE_TRANSLATIONS_KEY]: true,
		})

		hint()?.querySelector('button')?.click()
		await vi.advanceTimersByTimeAsync(50)
		expect(row(GERMAN)).not.toBeNull()
		expect(diff(GERMAN)?.style.display).toBe('')
		expect(translationsButton()?.getAttribute('aria-pressed')).toBe('false')
		expect(hint()).toBeUndefined()
		await expect(fakeBrowser.storage.local.get(HIDE_TRANSLATIONS_KEY)).resolves.toEqual({
			[HIDE_TRANSLATIONS_KEY]: false,
		})
	})

	it('applies another tab choice without requesting the diff again', async () => {
		const calls = vi.mocked(createReviewSession).mock.calls.length
		await fakeBrowser.storage.local.set({ [HIDE_TRANSLATIONS_KEY]: true })
		await vi.advanceTimersByTimeAsync(50)
		expect(row(GERMAN)).toBeNull()
		expect(diff(GERMAN)?.style.display).toBe('none')
		expect(translationsButton()?.getAttribute('aria-pressed')).toBe('true')
		await fakeBrowser.storage.local.set({ [HIDE_TRANSLATIONS_KEY]: false })
		await vi.advanceTimersByTimeAsync(50)
		expect(row(GERMAN)).not.toBeNull()
		expect(diff(GERMAN)?.style.display).toBe('')
		expect(vi.mocked(createReviewSession).mock.calls.length).toBe(calls)
	})

	it('moves off the newly hidden file and makes j/k skip every translated copy', async () => {
		store.dispatch({ type: 'select', layerIndex: 1, fileIndex: 1 })
		expect(currentFile(store.getSnapshot())?.path).toBe(GERMAN)
		translationsButton()?.click()
		await vi.advanceTimersByTimeAsync(50)
		expect(currentFile(store.getSnapshot())?.path).toBe(HANDLER_SPEC)
		await press('k')
		expect(currentFile(store.getSnapshot())?.path).toBe(ENGLISH)
		await press('j')
		expect(currentFile(store.getSnapshot())?.path).toBe(HANDLER_SPEC)
		store.dispatch({ type: 'toggle-trailing' })
		await press('j')
		expect(currentFile(store.getSnapshot())?.path).toBe(LOCK)
	})

	it('keeps test filtering on when Show restores translations', async () => {
		testsButton()?.click()
		translationsButton()?.click()
		await vi.advanceTimersByTimeAsync(50)
		expect(row(GERMAN)).toBeNull()
		expect(row(HANDLER_SPEC)).toBeNull()
		expect(diff(GERMAN)?.style.display).toBe('none')
		expect(diff(HANDLER_SPEC)?.style.display).toBe('none')
		hint()?.querySelector('button')?.click()
		await vi.advanceTimersByTimeAsync(50)
		expect(row(GERMAN)).not.toBeNull()
		expect(row(HANDLER_SPEC)).toBeNull()
		expect(diff(GERMAN)?.style.display).toBe('')
		expect(diff(HANDLER_SPEC)?.style.display).toBe('none')
		expect(testsButton()?.getAttribute('aria-pressed')).toBe('true')
		await expect(fakeBrowser.storage.local.get(null)).resolves.toEqual({
			[HIDE_TESTS_KEY]: true,
			[HIDE_TRANSLATIONS_KEY]: false,
		})
	})

	it('restores hidden diffs and native rows when the tree is removed', async () => {
		translationsButton()?.click()
		await vi.advanceTimersByTimeAsync(50)
		expect(diff(GERMAN)?.style.display).toBe('none')
		expect(document.getElementById(GERMAN)?.style.display).toBe('none')
		tree.remove()
		expect(diff(GERMAN)?.style.display).toBe('')
		expect(document.getElementById(GERMAN)?.style.display).toBe('')
		expect(document.getElementById('detent-tree-toggle')).toBeNull()
	})
})
