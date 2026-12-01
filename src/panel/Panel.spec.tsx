// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { HIDE_TESTS_KEY, HIDE_TRANSLATIONS_KEY } from '@/src/lib/panel/hide-tests'
import { createPanelStore, type PanelLayer, type PanelStore } from '@/src/lib/panel/store'
import { Panel } from './Panel'

const file = (path: string, role: 'server' | 'test') => ({ path, role, additions: 1, deletions: 0 })
const LAYERS: PanelLayer[] = [
	{
		id: 'api',
		name: 'API changes',
		summary: '',
		isTrailing: false,
		files: [file('api/a.ts', 'server'), file('api/a.spec.ts', 'test'), file('api/b.ts', 'server')],
	},
	{
		id: 'tests',
		name: 'Tests',
		summary: '',
		isTrailing: false,
		files: [file('e2e/flow.ts', 'test')],
	},
]

let root: Root
let host: HTMLElement
let store: PanelStore

const button = (name: string) =>
	[...host.querySelectorAll('button')].find((element) => element.textContent === name)
const hint = () => host.querySelector('[data-detent-hint]')

beforeEach(() => {
	;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
	fakeBrowser.reset()
	host = document.createElement('div')
	document.body.append(host)
	root = createRoot(host)
	store = createPanelStore(LAYERS, { status: 'Ready', savePosition: vi.fn() })
	act(() => root.render(<Panel store={store} onScrollToFile={vi.fn()} onToggleViewed={vi.fn()} />))
})

afterEach(() => {
	act(() => root.unmount())
	host.remove()
})

describe('Panel Hide tests', () => {
	it('hides tests from the layer list and file list, with a hint to show them again', async () => {
		expect(button('Hide tests')?.getAttribute('aria-pressed')).toBe('false')
		expect(host.textContent).toContain('a.spec.ts')
		expect(host.textContent).toContain('Tests')
		expect(hint()).toBeNull()

		act(() => button('Hide tests')?.click())
		expect(button('Hide tests')?.getAttribute('aria-pressed')).toBe('true')
		expect(host.textContent).not.toContain('a.spec.ts')
		expect(host.textContent).toContain('2 files · 0/2')
		expect(host.querySelector('ol')?.children).toHaveLength(1)
		expect(hint()?.textContent).toBe('2 test files hiddenShow')
		await vi.waitFor(async () =>
			expect(await fakeBrowser.storage.local.get(HIDE_TESTS_KEY)).toEqual({
				[HIDE_TESTS_KEY]: true,
			}),
		)

		act(() => button('Show')?.click())
		expect(button('Hide tests')?.getAttribute('aria-pressed')).toBe('false')
		expect(host.textContent).toContain('a.spec.ts')
		expect(hint()).toBeNull()
	})
})

const TRANSLATION_LAYERS: PanelLayer[] = [
	{
		id: 'text',
		name: 'Source text',
		summary: '',
		isTrailing: false,
		files: [
			file('messages/en.ts', 'server'),
			file('messages/de.ts', 'server'),
			file('messages/en.spec.ts', 'test'),
		],
	},
	{
		id: 'translated',
		name: 'Translated text',
		summary: '',
		isTrailing: false,
		files: [file('messages/fr.ts', 'server')],
	},
]
const translationHint = () =>
	[...host.querySelectorAll('[data-detent-hint]')].find((element) =>
		element.textContent?.includes('translation'),
	)

function renderTranslations(options: Partial<Parameters<typeof createPanelStore>[1]> = {}) {
	store = createPanelStore(TRANSLATION_LAYERS, {
		status: 'Ready',
		savePosition: vi.fn(),
		...options,
	})
	act(() => root.render(<Panel store={store} onScrollToFile={vi.fn()} onToggleViewed={vi.fn()} />))
}

describe('Panel Hide translations', () => {
	it('shows an unpressed Hide i18n button and no translation hint by default', () => {
		renderTranslations()
		expect(button('Hide i18n')?.getAttribute('aria-pressed')).toBe('false')
		expect(button('Hide i18n')?.title).toBe('Hide translated copies and keep only the source file')
		expect(host.textContent).toContain('de.ts')
		expect(translationHint()).toBeUndefined()
	})

	it('hides translated files and the empty layer, saves the choice and restores them with Show', async () => {
		renderTranslations()
		act(() => button('Hide i18n')?.click())
		expect(button('Hide i18n')?.getAttribute('aria-pressed')).toBe('true')
		expect(button('Hide i18n')?.title).toBe('Show translated copies')
		expect(host.textContent).not.toContain('de.ts')
		expect(host.textContent).not.toContain('Translated text')
		expect(host.textContent).toContain('en.ts')
		expect(host.textContent).toContain('en.spec.ts')
		expect(host.querySelector('ol')?.children).toHaveLength(1)
		expect(translationHint()?.textContent).toContain('2 translations hidden')
		await vi.waitFor(async () =>
			expect(await fakeBrowser.storage.local.get(null)).toEqual({ [HIDE_TRANSLATIONS_KEY]: true }),
		)
		act(() => translationHint()?.querySelector('button')?.click())
		expect(button('Hide i18n')?.getAttribute('aria-pressed')).toBe('false')
		expect(host.textContent).toContain('de.ts')
		expect(host.textContent).toContain('Translated text')
		expect(translationHint()).toBeUndefined()
		await vi.waitFor(async () =>
			expect(await fakeBrowser.storage.local.get(HIDE_TRANSLATIONS_KEY)).toEqual({
				[HIDE_TRANSLATIONS_KEY]: false,
			}),
		)
	})

	it('shows both hints and restores translations without restoring tests', async () => {
		renderTranslations()
		act(() => {
			button('Hide tests')?.click()
			button('Hide i18n')?.click()
		})
		expect(host.querySelectorAll('[data-detent-hint]')).toHaveLength(2)
		expect(host.textContent).not.toContain('en.spec.ts')
		expect(host.textContent).not.toContain('de.ts')
		act(() => translationHint()?.querySelector('button')?.click())
		expect(host.textContent).toContain('de.ts')
		expect(host.textContent).not.toContain('en.spec.ts')
		expect(button('Hide tests')?.getAttribute('aria-pressed')).toBe('true')
		expect(host.querySelectorAll('[data-detent-hint]')).toHaveLength(1)
		await vi.waitFor(async () =>
			expect(await fakeBrowser.storage.local.get(null)).toEqual({
				[HIDE_TESTS_KEY]: true,
				[HIDE_TRANSLATIONS_KEY]: false,
			}),
		)
	})

	it('hides the switch and the hint when only one locale changed', () => {
		store = createPanelStore(
			[{ ...(TRANSLATION_LAYERS[0] as PanelLayer), files: [file('messages/de.ts', 'server')] }],
			{
				status: '',
				savePosition: vi.fn(),
				isHidingTranslations: true,
			},
		)
		act(() =>
			root.render(<Panel store={store} onScrollToFile={vi.fn()} onToggleViewed={vi.fn()} />),
		)
		expect(button('Hide i18n')).toBeUndefined()
		expect(button('Hide tests')).toBeUndefined()
		expect(host.textContent).toContain('de.ts')
		expect(translationHint()).toBeUndefined()
	})

	it('shows only the switch whose files the pull request has', () => {
		store = createPanelStore(
			[
				{
					...(TRANSLATION_LAYERS[0] as PanelLayer),
					files: [file('messages/en.ts', 'server'), file('messages/de.ts', 'server')],
				},
			],
			{ status: '', savePosition: vi.fn() },
		)
		act(() =>
			root.render(<Panel store={store} onScrollToFile={vi.fn()} onToggleViewed={vi.fn()} />),
		)
		expect(button('Hide i18n')).toBeDefined()
		expect(button('Hide tests')).toBeUndefined()
	})
})
