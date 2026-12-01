import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { SETTINGS_KEY } from '../settings'
import {
	followHideFilters,
	HIDE_TESTS_KEY,
	HIDE_TRANSLATIONS_KEY,
	readHideTests,
	readHideTranslations,
	toggleHideTests,
	toggleHideTranslations,
	writeHideTests,
	writeHideTranslations,
} from './hide-tests'
import { createPanelStore, type PanelLayer } from './store'

const LAYERS: PanelLayer[] = [
	{
		id: 'api',
		name: 'API',
		summary: '',
		isTrailing: false,
		files: [
			{ path: 'api/a.ts', role: 'server', additions: 1, deletions: 0 },
			{ path: 'api/a.spec.ts', role: 'test', additions: 1, deletions: 0 },
		],
	},
]

const newStore = () => createPanelStore(LAYERS, { status: '', savePosition: vi.fn() })

beforeEach(() => {
	fakeBrowser.reset()
})

describe('hideTests preference', () => {
	it('is off until saved, then reads back what was saved', async () => {
		await expect(readHideTests()).resolves.toBe(false)
		await writeHideTests(true)
		await expect(readHideTests()).resolves.toBe(true)
		await writeHideTests(false)
		await expect(readHideTests()).resolves.toBe(false)
	})

	it('treats anything but true as off', async () => {
		await fakeBrowser.storage.local.set({ [HIDE_TESTS_KEY]: 'yes' })
		await expect(readHideTests()).resolves.toBe(false)
	})

	it('lives outside the settings record, so saving it never remounts detent', async () => {
		await writeHideTests(true)
		const stored = await fakeBrowser.storage.local.get(null)
		expect(stored).toEqual({ [HIDE_TESTS_KEY]: true })
		expect(stored[SETTINGS_KEY]).toBeUndefined()
	})

	it('toggles the page at once and saves the choice', async () => {
		const store = newStore()
		toggleHideTests(store)
		expect(store.getSnapshot().isHidingTests).toBe(true)
		await vi.waitFor(async () => expect(await readHideTests()).toBe(true))
		toggleHideTests(store)
		expect(store.getSnapshot().isHidingTests).toBe(false)
		await vi.waitFor(async () => expect(await readHideTests()).toBe(false))
	})

	it('follows a change saved by another tab until stopped', async () => {
		const store = newStore()
		const stop = followHideFilters(store)
		await fakeBrowser.storage.local.set({ [HIDE_TESTS_KEY]: true })
		expect(store.getSnapshot().isHidingTests).toBe(true)
		expect(store.getSnapshot().layers[0]?.files.map((file) => file.path)).toEqual(['api/a.ts'])
		await fakeBrowser.storage.local.set({ [HIDE_TESTS_KEY]: false })
		expect(store.getSnapshot().isHidingTests).toBe(false)

		stop()
		await fakeBrowser.storage.local.set({ [HIDE_TESTS_KEY]: true })
		expect(store.getSnapshot().isHidingTests).toBe(false)
	})

	it('picks up filters saved before it started listening', async () => {
		const store = newStore()
		await fakeBrowser.storage.local.set({ [HIDE_TESTS_KEY]: true, [HIDE_TRANSLATIONS_KEY]: true })
		const stop = followHideFilters(store)
		await vi.waitFor(() => {
			expect(store.getSnapshot().isHidingTests).toBe(true)
			expect(store.getSnapshot().isHidingTranslations).toBe(true)
		})
		stop()
	})

	it('ignores other keys and other storage areas', async () => {
		const store = newStore()
		const stop = followHideFilters(store)
		await fakeBrowser.storage.local.set({ [SETTINGS_KEY]: { isEnabled: true } })
		await fakeBrowser.storage.session.set({ [HIDE_TESTS_KEY]: true })
		expect(store.getSnapshot().isHidingTests).toBe(false)
		stop()
	})
})

describe('hideTranslations preference', () => {
	it('defaults to off and reads back both saved choices', async () => {
		expect(HIDE_TRANSLATIONS_KEY).toBe('hideTranslations')
		await expect(readHideTranslations()).resolves.toBe(false)
		await writeHideTranslations(true)
		await expect(readHideTranslations()).resolves.toBe(true)
		await writeHideTranslations(false)
		await expect(readHideTranslations()).resolves.toBe(false)
	})

	it.each(['true', 'yes', 1, null, {}, []])('treats the stored value %j as off', async (value) => {
		await fakeBrowser.storage.local.set({ [HIDE_TRANSLATIONS_KEY]: value })
		await expect(readHideTranslations()).resolves.toBe(false)
	})

	it('saves its own local key without overwriting settings or Hide tests', async () => {
		const settings = { isEnabled: true }
		await fakeBrowser.storage.local.set({ [SETTINGS_KEY]: settings, [HIDE_TESTS_KEY]: true })
		await writeHideTranslations(true)
		await expect(fakeBrowser.storage.local.get(null)).resolves.toEqual({
			[SETTINGS_KEY]: settings,
			[HIDE_TESTS_KEY]: true,
			[HIDE_TRANSLATIONS_KEY]: true,
		})
		await expect(fakeBrowser.storage.session.get(null)).resolves.toEqual({})
	})

	it('toggles the page synchronously and saves each choice independently of Hide tests', async () => {
		const store = newStore()
		store.dispatch({ type: 'hide-tests', isHiding: true })
		toggleHideTranslations(store)
		expect(store.getSnapshot()).toMatchObject({ isHidingTranslations: true, isHidingTests: true })
		await vi.waitFor(async () => expect(await readHideTranslations()).toBe(true))
		toggleHideTranslations(store)
		expect(store.getSnapshot()).toMatchObject({ isHidingTranslations: false, isHidingTests: true })
		await vi.waitFor(async () => expect(await readHideTranslations()).toBe(false))
	})

	it('follows changes to both keys in the same event until stopped', async () => {
		const store = newStore()
		const stop = followHideFilters(store)
		try {
			await fakeBrowser.storage.local.set({ [HIDE_TRANSLATIONS_KEY]: true, [HIDE_TESTS_KEY]: true })
			expect(store.getSnapshot()).toMatchObject({ isHidingTranslations: true, isHidingTests: true })
			await fakeBrowser.storage.local.set({ [HIDE_TRANSLATIONS_KEY]: false })
			expect(store.getSnapshot()).toMatchObject({
				isHidingTranslations: false,
				isHidingTests: true,
			})
		} finally {
			stop()
		}
		await fakeBrowser.storage.local.set({ [HIDE_TRANSLATIONS_KEY]: true, [HIDE_TESTS_KEY]: false })
		expect(store.getSnapshot()).toMatchObject({ isHidingTranslations: false, isHidingTests: true })
	})

	it.each(['true', 1, null])('turns the filter off when another tab saves %j', async (value) => {
		const store = newStore()
		const stop = followHideFilters(store)
		try {
			await fakeBrowser.storage.local.set({ [HIDE_TRANSLATIONS_KEY]: true })
			expect(store.getSnapshot().isHidingTranslations).toBe(true)
			await fakeBrowser.storage.local.set({ [HIDE_TRANSLATIONS_KEY]: value })
			expect(store.getSnapshot().isHidingTranslations).toBe(false)
		} finally {
			stop()
		}
	})

	it('turns the filter off when another tab removes its key', async () => {
		const store = newStore()
		const stop = followHideFilters(store)
		try {
			await fakeBrowser.storage.local.set({ [HIDE_TRANSLATIONS_KEY]: true })
			expect(store.getSnapshot().isHidingTranslations).toBe(true)
			await fakeBrowser.storage.local.remove(HIDE_TRANSLATIONS_KEY)
			expect(store.getSnapshot().isHidingTranslations).toBe(false)
		} finally {
			stop()
		}
	})

	it('ignores settings and translation preferences outside local storage', async () => {
		const store = newStore()
		const before = store.getSnapshot()
		const stop = followHideFilters(store)
		try {
			await fakeBrowser.storage.local.set({ [SETTINGS_KEY]: { hideTranslations: true } })
			await fakeBrowser.storage.session.set({ [HIDE_TRANSLATIONS_KEY]: true })
			await fakeBrowser.storage.sync.set({ [HIDE_TRANSLATIONS_KEY]: true })
			expect(store.getSnapshot()).toBe(before)
		} finally {
			stop()
		}
	})
})
