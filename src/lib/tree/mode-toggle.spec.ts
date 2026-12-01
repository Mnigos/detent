// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPanelStore } from '../panel/store'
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
					? 'Show translations'
					: 'Hide translations, keeping one source copy (English) of each text',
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
