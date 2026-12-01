import { type PanelState, type ViewMode, viewModeOf } from '../panel/store'
import { hasTestFiles, hasTranslationFiles } from '../panel/test-filter'

export const TOGGLE_ID = 'detent-tree-toggle'
export const PRIORITY_REVIEW = 'Priority Review'

interface ModeButton {
	mode: ViewMode
	label: string
	title?: string
}

export const HIDE_TESTS_LABEL = 'Hide tests'
export const HIDE_TRANSLATIONS_LABEL = 'Hide translations'
// Octicon beaker-16.
const BEAKER =
	'M5 5.782V2.5h-.25a.75.75 0 0 1 0-1.5h6.5a.75.75 0 0 1 0 1.5H11v3.282l3.666 5.76C15.619 13.04 14.543 15 12.767 15H3.233c-1.776 0-2.852-1.96-1.899-3.458Zm-2.4 6.565a.75.75 0 0 0 .633 1.153h9.534a.75.75 0 0 0 .633-1.153L12.225 10.5h-8.45ZM9.5 2.5h-3V6c0 .143-.04.283-.117.403L4.73 9h6.54L9.617 6.403A.746.746 0 0 1 9.5 6Z'

// Octicon globe-16.
const GLOBE =
	'M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM5.78 8.75a9.64 9.64 0 0 0 1.363 4.177c.255.426.542.832.857 1.215.245-.296.551-.705.857-1.215A9.64 9.64 0 0 0 10.22 8.75Zm4.44-1.5a9.64 9.64 0 0 0-1.363-4.177c-.307-.51-.612-.919-.857-1.215a9.927 9.927 0 0 0-.857 1.215A9.64 9.64 0 0 0 5.78 7.25Zm-5.944 1.5H1.543a6.507 6.507 0 0 0 4.666 5.5c-.123-.181-.24-.365-.352-.552-.715-1.192-1.437-2.874-1.581-4.948Zm-2.733-1.5h2.733c.144-2.074.866-3.756 1.58-4.948.12-.197.237-.381.353-.552a6.507 6.507 0 0 0-4.666 5.5Zm10.181 1.5c-.144 2.074-.866 3.756-1.58 4.948-.12.197-.237.381-.353.552a6.507 6.507 0 0 0 4.666-5.5Zm2.733-1.5a6.507 6.507 0 0 0-4.666-5.5c.123.181.24.365.353.552.714 1.192 1.436 2.874 1.58 4.948Z'

function octicon(d: string): SVGSVGElement {
	const namespace = 'http://www.w3.org/2000/svg'
	const svg = document.createElementNS(namespace, 'svg')
	svg.setAttribute('viewBox', '0 0 16 16')
	svg.setAttribute('width', '16')
	svg.setAttribute('height', '16')
	svg.setAttribute('fill', 'currentColor')
	svg.setAttribute('aria-hidden', 'true')
	svg.classList.add('octicon')
	const path = document.createElementNS(namespace, 'path')
	path.setAttribute('d', d)
	svg.append(path)

	return svg
}

const MODES: ModeButton[] = [
	{ mode: 'layers', label: 'Layers' },
	{ mode: 'priority', label: 'Priority', title: `${PRIORITY_REVIEW}: the files to read first` },
	{ mode: 'files', label: 'Files' },
]

function textButton(label: string, onClick: () => void): HTMLButtonElement {
	const button = document.createElement('button')
	button.type = 'button'
	const native = document.querySelector<HTMLButtonElement>(
		'button[data-size="small"][data-component="Button"]',
	)
	button.className =
		native?.className
			.split(' ')
			.filter((name) => name.startsWith('prc-Button-'))
			.join(' ') || 'prc-Button-ButtonBase-9n-Xk'
	button.dataset.component = 'Button'
	button.dataset.size = 'small'
	button.textContent = label
	button.addEventListener('click', onClick)

	return button
}

function filterButton(label: string, icon: string, onClick: () => void) {
	const button = textButton(label, onClick)
	button.setAttribute('aria-label', label)
	button.replaceChildren(octicon(icon))

	return button
}

// Primer's button class sets its own display, so `hidden` alone would not hide it.
function showWhen(button: HTMLButtonElement, isShown: boolean) {
	const display = isShown ? '' : 'none'
	if (button.style.display !== display) button.style.display = display
}

function showPressed(button: HTMLButtonElement, isPressed: boolean, title: string) {
	button.dataset.variant = isPressed ? 'default' : 'invisible'
	button.setAttribute('aria-pressed', String(isPressed))
	button.title = title
}

/**
 * Layers | Priority | Files and the Hide tests and Hide translations switches, styled as small
 * Primer buttons from the page. A switch shows only when the pull request has files it would hide.
 */
export function createModeToggle(
	onSetMode: (mode: ViewMode) => void,
	onToggleTests: () => void,
	onToggleTranslations: () => void,
) {
	const element = document.createElement('div')
	element.id = TOGGLE_ID
	element.className = 'd-flex gap-1 px-2 py-1'
	const buttons = MODES.map(({ mode, label, title }) => {
		const button = textButton(label, () => onSetMode(mode))
		button.dataset.mode = mode
		if (title) button.title = title

		return button
	})
	const tests = filterButton(HIDE_TESTS_LABEL, BEAKER, onToggleTests)
	tests.dataset.detentTests = ''
	const translations = filterButton(HIDE_TRANSLATIONS_LABEL, GLOBE, onToggleTranslations)
	translations.dataset.detentTranslations = ''
	element.append(...buttons, tests, translations)

	return {
		element,
		update(state: PanelState) {
			const current = viewModeOf(state)
			for (const button of buttons) {
				const isPressed = button.dataset.mode === current
				button.dataset.variant = isPressed ? 'default' : 'invisible'
				button.setAttribute('aria-pressed', String(isPressed))
			}
			// Each switch shows only when the pull request has files it would hide; the first one shown
			// takes the free space so the pair stays at the right edge.
			const hasTests = hasTestFiles(state)
			showWhen(tests, hasTests)
			showWhen(translations, hasTranslationFiles(state))
			tests.style.marginLeft = 'auto'
			translations.style.marginLeft = hasTests ? '' : 'auto'
			showPressed(
				tests,
				state.isHidingTests,
				state.isHidingTests ? 'Show test files' : 'Hide test files',
			)
			showPressed(
				translations,
				state.isHidingTranslations,
				state.isHidingTranslations
					? 'Show translated copies'
					: 'Hide translated copies and keep only the source file',
			)
		},
	}
}
