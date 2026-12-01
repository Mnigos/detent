// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FileRole } from '../layers/roles'
import { createPanelStore, type PanelLayer } from '../panel/store'
import { createModeToggle, TOGGLE_ID } from './mode-toggle'

const state = () => createPanelStore([], { status: '', savePosition: vi.fn() }).getSnapshot()
afterEach(() => document.body.replaceChildren())

describe('Layers | Priority | Files', () => {
	it('creates three ordered, accessible buttons with the Priority explanation', () => {
		const { element } = createModeToggle(vi.fn(), vi.fn(), vi.fn())
		expect(element.id).toBe(TOGGLE_ID)
		const buttons = [...element.querySelectorAll<HTMLButtonElement>('button[data-mode]')]
		expect(buttons.map((button) => [button.textContent, button.dataset.mode, button.type])).toEqual(
			[
				['Layers', 'layers', 'button'],
				['Priority', 'priority', 'button'],
				['Files', 'files', 'button'],
			],
		)
		expect(buttons[1]?.title).toBe('Priority Review: the files to read first')
	})

	it('dispatches exactly the selected mode once per click, including after repeated updates', () => {
		const onSetMode = vi.fn()
		const toggle = createModeToggle(onSetMode, vi.fn(), vi.fn())
		toggle.update(state())
		toggle.update(state())
		for (const button of toggle.element.querySelectorAll<HTMLButtonElement>('button[data-mode]'))
			button.click()
		expect(onSetMode.mock.calls).toEqual([['layers'], ['priority'], ['files']])
	})

	it.each([
		[false, false, 'layers'],
		[false, true, 'priority'],
		[true, false, 'files'],
		[true, true, 'files'],
	] as const)('selects one button for isRaw=%s, isPriority=%s', (isRaw, isPriority, selected) => {
		const toggle = createModeToggle(vi.fn(), vi.fn(), vi.fn())
		// Reuse the same DOM through every transition so stale pressed states are detected.
		for (const flags of [
			{ isRaw: !isRaw, isPriority: !isPriority },
			{ isRaw, isPriority },
		])
			toggle.update({ ...state(), ...flags })
		expect(
			[...toggle.element.querySelectorAll<HTMLButtonElement>('button[data-mode]')].map((button) => [
				button.dataset.mode,
				button.getAttribute('aria-pressed'),
				button.dataset.variant,
			]),
		).toEqual(
			['layers', 'priority', 'files'].map((mode) => [
				mode,
				String(mode === selected),
				mode === selected ? 'default' : 'invisible',
			]),
		)
	})
})

describe('Hide translations toggle', () => {
	it('puts an accessible globe icon button immediately after Hide tests', () => {
		const toggle = createModeToggle(vi.fn(), vi.fn(), vi.fn())
		toggle.update(state())
		const tests = toggle.element.querySelector('[data-detent-tests]')
		const translations = toggle.element.querySelector<HTMLButtonElement>(
			'[data-detent-translations]',
		)
		expect(translations).not.toBeNull()
		expect(tests?.nextElementSibling).toBe(translations)
		expect(translations?.type).toBe('button')
		expect(translations?.getAttribute('aria-label')).toBe('Hide translations')
		expect(translations?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
		expect(translations?.querySelector('path')?.getAttribute('d')).toBeTruthy()
		expect(translations?.querySelector('path')?.getAttribute('d')).not.toBe(
			tests?.querySelector('path')?.getAttribute('d'),
		)
	})

	it('updates its pressed state and title independently of Hide tests', () => {
		const toggle = createModeToggle(vi.fn(), vi.fn(), vi.fn())
		const button = toggle.element.querySelector<HTMLButtonElement>('[data-detent-translations]')
		for (const isHidingTranslations of [false, true, false]) {
			toggle.update({ ...state(), isHidingTests: true, isHidingTranslations })
			expect(button?.getAttribute('aria-pressed')).toBe(String(isHidingTranslations))
			expect(button?.title).toBe(
				isHidingTranslations
					? 'Show translated copies'
					: 'Hide translated copies and keep only the source file',
			)
			expect(
				toggle.element.querySelector('[data-detent-tests]')?.getAttribute('aria-pressed'),
			).toBe('true')
		}
	})

	it('calls only the translation handler once per click after repeated updates', () => {
		const onSetMode = vi.fn()
		const onToggleTests = vi.fn()
		const onToggleTranslations = vi.fn()
		const toggle = createModeToggle(onSetMode, onToggleTests, onToggleTranslations)
		toggle.update(state())
		toggle.update({ ...state(), isHidingTranslations: true })
		const button = toggle.element.querySelector<HTMLButtonElement>('[data-detent-translations]')
		button?.click()
		expect(onToggleTranslations).toHaveBeenCalledTimes(1)
		expect(onToggleTests).not.toHaveBeenCalled()
		expect(onSetMode).not.toHaveBeenCalled()
	})
})

describe('filter switch visibility', () => {
	const stateWith = (...files: [string, FileRole][]) => {
		const layers: PanelLayer[] = [
			{
				id: 'all',
				name: 'All',
				summary: '',
				isTrailing: false,
				files: files.map(([path, role]) => ({ path, role, additions: 1, deletions: 0 })),
			},
		]

		return createPanelStore(layers, { status: '', savePosition: vi.fn() }).getSnapshot()
	}
	const shown = (toggle: ReturnType<typeof createModeToggle>) => ({
		tests:
			toggle.element.querySelector<HTMLElement>('[data-detent-tests]')?.style.display !== 'none',
		translations:
			toggle.element.querySelector<HTMLElement>('[data-detent-translations]')?.style.display !==
			'none',
	})

	it.each([
		['neither', [['src/a.ts', 'server']], { tests: false, translations: false }],
		[
			'only tests',
			[
				['src/a.ts', 'server'],
				['src/a.spec.ts', 'test'],
			],
			{ tests: true, translations: false },
		],
		[
			'only translations',
			[
				['messages/en.ts', 'other'],
				['messages/de.ts', 'other'],
			],
			{ tests: false, translations: true },
		],
		[
			'both',
			[
				['src/a.spec.ts', 'test'],
				['messages/en.ts', 'other'],
				['messages/de.ts', 'other'],
			],
			{ tests: true, translations: true },
		],
	] as [string, [string, FileRole][], { tests: boolean; translations: boolean }][])(
		'shows each switch only when the pull request has files it hides: %s',
		(_name, files, expected) => {
			const toggle = createModeToggle(vi.fn(), vi.fn(), vi.fn())
			toggle.update(stateWith(...files))
			expect(shown(toggle)).toEqual(expected)
		},
	)

	it('hides the globe for a single changed locale, which has no source to keep', () => {
		const toggle = createModeToggle(vi.fn(), vi.fn(), vi.fn())
		toggle.update(stateWith(['messages/de.ts', 'other']))
		expect(shown(toggle).translations).toBe(false)
	})

	it('keeps the globe at the right edge when the beaker is hidden', () => {
		const toggle = createModeToggle(vi.fn(), vi.fn(), vi.fn())
		const translations = toggle.element.querySelector<HTMLElement>('[data-detent-translations]')
		toggle.update(stateWith(['messages/en.ts', 'other'], ['messages/de.ts', 'other']))
		expect(translations?.style.marginLeft).toBe('auto')
		toggle.update(
			stateWith(
				['src/a.spec.ts', 'test'],
				['messages/en.ts', 'other'],
				['messages/de.ts', 'other'],
			),
		)
		expect(translations?.style.marginLeft).toBe('')
	})
})
