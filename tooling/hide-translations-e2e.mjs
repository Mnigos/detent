import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { translationPaths } from '../src/lib/panel/translations.ts'

const EXTENSION_PATH = join(import.meta.dirname, '..', '.output', 'chrome-mv3')
const FILES_URL = process.argv[2] ?? 'https://github.com/excalidraw/excalidraw/pull/1562/files'
const OUTPUT = mkdtempSync(join(process.env.E2E_OUTPUT ?? '/tmp', 'detent-hide-translations-e2e-'))
const PR_SCREENSHOTS = '/tmp/hide-translations-pr'
const PROFILE = mkdtempSync(join(tmpdir(), 'detent-hide-translations-profile-'))
const VIEWPORT = { width: 1600, height: 1000 }
const REPORT = { url: FILES_URL, output: OUTPUT, viewport: VIEWPORT, steps: [] }

function readPageState() {
	const sections = new Map()
	for (const element of document.querySelectorAll('[data-tagsearch-path], [data-file-path]')) {
		const path =
			element.getAttribute('data-tagsearch-path') ?? element.getAttribute('data-file-path')
		const height = element.getBoundingClientRect().height
		sections.set(path, Math.max(sections.get(path) ?? 0, height))
	}
	const host = document.querySelector('detent-panel')
	const root = host?.shadowRoot
	const toggle = [...(root?.querySelectorAll('header button') ?? [])].find(
		(button) => button.textContent === 'Hide i18n',
	)
	return {
		sections: [...sections].map(([path, height]) => ({ path, height })),
		pressed: toggle?.getAttribute('aria-pressed'),
		hints: [...(root?.querySelectorAll('p[data-detent-hint]') ?? [])].map(
			(hint) => hint.textContent,
		),
		layers: [...(root?.querySelectorAll('ol > li') ?? [])].map((item) => {
			const counter = [...item.querySelectorAll('.tabular-nums')].find((element) =>
				element.textContent?.includes('files'),
			)
			return {
				name: item.querySelector('span span')?.textContent?.trim(),
				counter: counter?.textContent?.trim(),
				count: Number.parseInt(counter?.textContent ?? '', 10),
			}
		}),
		listed: [...(root?.querySelectorAll('aside > div > div > ul li span[title]') ?? [])].map(
			(span) => span.getAttribute('title')?.split('\n')[0],
		),
	}
}

async function waitForState(page, paths, hidden, pressed) {
	await page.waitForFunction(
		({ expectedPaths, hiddenPaths, expectedPressed }) => {
			const root = document.querySelector('detent-panel')?.shadowRoot
			const toggle = [...(root?.querySelectorAll('header button') ?? [])].find(
				(button) => button.textContent === 'Hide i18n',
			)
			const sections = [...document.querySelectorAll('[data-tagsearch-path], [data-file-path]')]
			const paths = sections.map(
				(element) =>
					element.getAttribute('data-tagsearch-path') ?? element.getAttribute('data-file-path'),
			)
			const counters = [...(root?.querySelectorAll('ol > li .tabular-nums') ?? [])].filter(
				(element) => element.textContent?.includes('files'),
			)
			return (
				toggle?.getAttribute('aria-pressed') === expectedPressed &&
				new Set(paths).size === expectedPaths.length &&
				sections.every(
					(element, index) =>
						expectedPaths.includes(paths[index]) &&
						element.getBoundingClientRect().height > 0 === !hiddenPaths.includes(paths[index]),
				) &&
				counters.reduce((total, counter) => total + Number.parseInt(counter.textContent, 10), 0) ===
					expectedPaths.length - hiddenPaths.length
			)
		},
		{
			expectedPaths: paths,
			hiddenPaths: [...hidden],
			expectedPressed: pressed,
		},
	)
}

async function layerFiles(page) {
	const buttons = page.locator('detent-panel ol > li > div > button:first-child')
	const layers = []
	for (let index = 0; index < (await buttons.count()); index += 1) {
		await buttons.nth(index).click()
		await page.waitForFunction((expectedIndex) => {
			const root = document.querySelector('detent-panel')?.shadowRoot
			return (
				root
					?.querySelectorAll('ol > li > div > button:first-child')
					[expectedIndex]?.getAttribute('aria-current') === 'true'
			)
		}, index)
		const state = await page.evaluate(readPageState)
		assert.equal(state.listed.length, state.layers[index].count, 'layer counter differs from list')
		layers.push({ ...state.layers[index], files: state.listed })
	}
	await buttons.first().click()
	return layers
}

function checkState(state, paths, hidden, pressed, baseline) {
	assert.equal(state.pressed, pressed, 'unexpected Hide i18n aria-pressed')
	assert.deepEqual(
		state.sections.map(({ path }) => path).sort(),
		[...paths].sort(),
		'the page gained or lost a diff section',
	)
	for (const { path, height } of state.sections)
		assert.ok(
			hidden.has(path) ? height === 0 : height > 0,
			`${path}: expected ${hidden.has(path) ? 'height 0' : 'a visible diff'}, got ${height}`,
		)
	const expectedLayers = baseline.flatMap((layer) => {
		const files = layer.files.filter((path) => !hidden.has(path))
		return files.length ? [{ name: layer.name, count: files.length, files }] : []
	})
	assert.deepEqual(
		state.layers.map(({ name, count, files }) => ({ name, count, files })),
		expectedLayers,
		'translations were not removed exactly from every layer and counter',
	)
	const count = hidden.size
	assert.deepEqual(
		state.hints,
		count ? [`${count} translation${count === 1 ? '' : 's'} hiddenShow`] : [],
		'unexpected translation hint or Show button text',
	)
}

async function record(page, name, state, clip) {
	const screenshot = join(OUTPUT, `${name}.png`)
	await page.screenshot({ path: screenshot })
	if (clip) {
		const header = await page.locator('detent-panel aside header').boundingBox()
		assert.ok(header && header.y >= clip.y, 'screenshot crop cuts off the panel header')
		await page.screenshot({ path: join(PR_SCREENSHOTS, `hide-translations-${name}.png`), clip })
	}
	REPORT.steps.push({ name, screenshot, state })
	console.log(`${name}: ${state.sections.length} diffs, ${state.layers.length} layers`)
}

async function prepareScreenshot(page, layerName) {
	const state = await page.evaluate(readPageState)
	const index = state.layers.findIndex(({ name }) => name === layerName)
	assert.ok(index >= 0, 'English source layer disappeared')
	await page.locator('detent-panel ol > li > div > button:first-child').nth(index).click()
	await page.evaluate(async () => {
		document
			.querySelector('detent-panel')
			?.shadowRoot?.querySelector('aside > div')
			?.scrollTo({ top: 0, behavior: 'instant' })
		await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
	})
}

let context
let page
try {
	REPORT.currentStep = 'load signed-out classic Files changed'
	context = await chromium.launchPersistentContext(PROFILE, {
		channel: process.env.PROBE_CHANNEL || undefined,
		executablePath: process.env.PROBE_EXECUTABLE || undefined,
		headless: false,
		viewport: VIEWPORT,
		colorScheme: 'light',
		locale: 'en-US',
		args: [
			'--headless=new',
			`--disable-extensions-except=${EXTENSION_PATH}`,
			`--load-extension=${EXTENSION_PATH}`,
		],
	})
	context.setDefaultTimeout(30_000)
	context.setDefaultNavigationTimeout(60_000)
	const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
	const preference = () =>
		worker.evaluate(
			async () => (await chrome.storage.local.get('hideTranslations')).hideTranslations,
		)
	page = await context.newPage()
	await page.goto(FILES_URL, { waitUntil: 'domcontentloaded' })
	assert.equal(new URL(page.url()).pathname, new URL(FILES_URL).pathname)
	assert.ok(await page.locator('a[href*="/login"]').count(), 'expected a signed-out GitHub page')
	await page.locator('detent-panel aside header').waitFor()
	await page.waitForFunction(() => {
		const root = document.querySelector('detent-panel')?.shadowRoot
		return (
			root?.querySelector('ol > li') &&
			root.querySelector('footer')?.textContent?.includes('Set up')
		)
	})
	const initial = await page.evaluate(readPageState)
	const paths = initial.sections.map(({ path }) => path)
	const hidden = translationPaths(paths)
	assert.ok(hidden.size >= 2, 'fixture must contain at least three members of a translation family')
	const english = paths.filter((path) => /(?:^|\/)en(?:[-_][^/.]+)?(?:\/|\.)/.test(path))
	assert.ok(english.length, 'fixture has no English source')
	assert.ok(
		english.every((path) => !hidden.has(path)),
		'detector would hide an English source',
	)
	assert.ok(
		paths.some((path) => !hidden.has(path) && !english.includes(path)),
		'no unrelated file',
	)
	assert.equal(await preference(), undefined, 'preference existed before the first toggle')
	const baseline = await layerFiles(page)
	assert.deepEqual(baseline.flatMap(({ files }) => files).sort(), [...paths].sort())
	const sourceLayer = baseline.find(({ files }) => files.includes(english[0]))
	assert.ok(sourceLayer, 'English source is missing from the panel')
	REPORT.expectedHidden = [...hidden].sort()
	REPORT.englishSources = english
	REPORT.baseline = baseline
	REPORT.currentStep = 'switch off shows every file'
	const off = { ...(await page.evaluate(readPageState)), layers: baseline }
	checkState(off, paths, new Set(), 'false', baseline)
	await prepareScreenshot(page, sourceLayer.name)
	const box = await page.locator('detent-panel aside').boundingBox()
	assert.ok(box, 'panel has no bounding box')
	const clip = {
		x: Math.max(0, Math.floor(box.x) - 24),
		y: Math.max(0, Math.floor(box.y) - 8),
		width: VIEWPORT.width - Math.max(0, Math.floor(box.x) - 24),
		height: VIEWPORT.height - Math.max(0, Math.floor(box.y) - 8),
	}
	REPORT.clip = clip
	mkdirSync(PR_SCREENSHOTS, { recursive: true })
	await record(page, 'off', off, clip)

	REPORT.currentStep = 'click Hide i18n hides exactly the detector set'
	await page.locator('detent-panel').getByRole('button', { name: 'Hide i18n', exact: true }).click()
	await waitForState(page, paths, hidden, 'true')
	const on = { ...(await page.evaluate(readPageState)), layers: await layerFiles(page) }
	checkState(on, paths, hidden, 'true', baseline)
	assert.equal(await preference(), true, 'hideTranslations was not saved as true')
	await prepareScreenshot(page, sourceLayer.name)
	await record(page, 'on', on, clip)

	REPORT.currentStep = 'reload retains the enabled switch and hidden files'
	await page.reload({ waitUntil: 'domcontentloaded' })
	await waitForState(page, paths, hidden, 'true')
	const reloaded = { ...(await page.evaluate(readPageState)), layers: await layerFiles(page) }
	checkState(reloaded, paths, hidden, 'true', baseline)
	assert.equal(await preference(), true, 'saved preference changed after reload')
	await record(page, 'reloaded', reloaded)

	REPORT.currentStep = 'Show disables the switch and restores every file'
	await page
		.locator('detent-panel p[data-detent-hint]')
		.getByRole('button', { name: 'Show' })
		.click()
	await waitForState(page, paths, new Set(), 'false')
	const restored = { ...(await page.evaluate(readPageState)), layers: await layerFiles(page) }
	checkState(restored, paths, new Set(), 'false', baseline)
	assert.equal(await preference(), false, 'Show did not save hideTranslations as false')
	await record(page, 'restored', restored)
	delete REPORT.currentStep
	REPORT.result = 'pass'
	console.log(
		`PASS: ${paths.length} files, ${hidden.size} translations hidden; ${OUTPUT}/report.json`,
	)
} catch (error) {
	REPORT.result = 'fail'
	REPORT.error = String(error)
	if (page) {
		REPORT.failureState = await page.evaluate(readPageState).catch(() => undefined)
		await page.screenshot({ path: join(OUTPUT, 'failure.png') }).catch(() => undefined)
	}
	process.exitCode = 1
	console.error(error)
} finally {
	try {
		await context?.close()
	} finally {
		rmSync(PROFILE, { recursive: true, force: true })
		writeFileSync(join(OUTPUT, 'report.json'), JSON.stringify(REPORT, null, 2))
		console.log(`Report: ${OUTPUT}/report.json`)
	}
}
