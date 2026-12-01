import { describe, expect, it } from 'vitest'
import { translationPaths } from './translations'

describe('translationPaths', () => {
	it.each([
		['locale directories', ['public/locales/de/common.json', 'public/locales/en/common.json']],
		['locale file names', ['messages/de.ts', 'messages/en.ts']],
		['dot suffixes', ['README.de.md', 'README.en.md']],
		['underscore suffixes', ['res/messages_de.properties', 'res/messages_en.properties']],
	])('keeps English in a family of %s', (_shape, paths) => {
		expect([...translationPaths(paths)]).toEqual([paths[0]])
	})

	it.each([
		'public/locales/de/common.json',
		'messages/de.ts',
		'README.de.md',
		'res/messages_de.properties',
	])('keeps the only changed copy %s', (path) => {
		expect(translationPaths([path]).size).toBe(0)
	})

	it.each([
		['README.md', 'README.en.md', 'README.de.md'],
		['res/messages.properties', 'res/messages_en.properties', 'res/messages_de.properties'],
	])('prefers the changed file without a locale %s over English', (bare, english, german) => {
		expect(translationPaths([german, english, bare])).toEqual(new Set([german, english]))
	})

	it('counts a changed file without a locale as the second copy', () => {
		expect(translationPaths(['README.md', 'README.de.md'])).toEqual(new Set(['README.de.md']))
	})

	it('does not assume the file without a locale changed', () => {
		expect(translationPaths(['README.fr.md', 'README.de.md'])).toEqual(new Set(['README.fr.md']))
	})

	it('prefers exactly en over English regions regardless of input order', () => {
		expect(
			translationPaths([
				'messages/en_US.ts',
				'messages/de.ts',
				'messages/en-GB.ts',
				'messages/en.ts',
			]),
		).toEqual(new Set(['messages/en_US.ts', 'messages/de.ts', 'messages/en-GB.ts']))
	})

	it.each(['en-GB', 'en_US'])('prefers %s over non-English locales', (english) => {
		expect(
			translationPaths(['messages/de.ts', `messages/${english}.ts`, 'messages/fr.ts']),
		).toEqual(new Set(['messages/de.ts', 'messages/fr.ts']))
	})

	it('chooses the first locale alphabetically when English is absent', () => {
		expect(translationPaths(['messages/zh.ts', 'messages/fr.ts', 'messages/de.ts'])).toEqual(
			new Set(['messages/zh.ts', 'messages/fr.ts']),
		)
	})

	it('chooses the same source when changed paths arrive in a different order', () => {
		const paths = ['messages/fr.ts', 'messages/en-US.ts', 'messages/de.ts']
		expect(translationPaths(paths)).toEqual(translationPaths([...paths].reverse()))
		expect(translationPaths(paths)).toEqual(new Set(['messages/fr.ts', 'messages/de.ts']))
	})

	it.each(['pt-BR', 'en_GB', 'zh_Hant', 'es-419'])(
		'recognizes %s in locale directories and file names',
		(locale) => {
			expect(translationPaths([`locales/${locale}/common.json`, 'locales/en/common.json'])).toEqual(
				new Set([`locales/${locale}/common.json`]),
			)
			expect(translationPaths([`messages/${locale}.ts`, 'messages/en.ts'])).toEqual(
				new Set([`messages/${locale}.ts`]),
			)
		},
	)

	it.each(['pt-BR', 'en_GB', 'zh_Hant', 'es-419'])('recognizes %s after a dot suffix', (locale) => {
		expect(translationPaths([`README.${locale}.md`, 'README.en.md'])).toEqual(
			new Set([`README.${locale}.md`]),
		)
	})

	it.each(['pt-BR', 'en_GB', 'zh_Hant', 'es-419'])(
		'recognizes %s after an underscore suffix',
		(locale) => {
			expect(
				translationPaths([`res/messages_${locale}.properties`, 'res/messages_en.properties']),
			).toEqual(new Set([`res/messages_${locale}.properties`]))
		},
	)

	it.each(['ui', 'db', 'api', 'zz', 'fil'])(
		'does not treat %s as an ISO 639-1 language code',
		(word) => {
			expect(translationPaths([`locales/${word}/common.json`, 'locales/en/common.json'])).toEqual(
				new Set(),
			)
			expect(translationPaths([`messages/${word}.ts`, 'messages/en.ts'])).toEqual(new Set())
			expect(translationPaths([`README.${word}.md`, 'README.en.md'])).toEqual(new Set())
		},
	)

	it.each(['aa', 'ht', 'oc', 'wo'])('recognizes the ISO 639-1 language code %s', (locale) => {
		expect(translationPaths([`messages/${locale}.ts`, 'messages/en.ts'])).toEqual(
			new Set([`messages/${locale}.ts`]),
		)
	})

	it('does not group unrelated names, directories or extensions', () => {
		expect(
			translationPaths([
				'locales/en/common.json',
				'locales/de/errors.json',
				'packages/a/messages/en.ts',
				'packages/b/messages/de.ts',
				'README.en.md',
				'README.de.txt',
			]),
		).toEqual(new Set())
	})

	it('keeps a source for each independent family', () => {
		expect(
			translationPaths([
				'locales/en/common.json',
				'locales/de/common.json',
				'locales/fr/errors.json',
				'locales/de/errors.json',
			]),
		).toEqual(new Set(['locales/de/common.json', 'locales/fr/errors.json']))
	})

	it('recognizes locale file names before a compound extension', () => {
		expect(translationPaths(['messages/de.d.ts', 'messages/en.d.ts'])).toEqual(
			new Set(['messages/de.d.ts']),
		)
	})

	it('does not count duplicate paths as two changed copies', () => {
		expect(translationPaths(['messages/de.ts', 'messages/de.ts'])).toEqual(new Set())
	})

	it('accepts a set of changed paths without modifying it', () => {
		const paths = new Set(['messages/en.ts', 'messages/de.ts'])
		expect(translationPaths(paths)).toEqual(new Set(['messages/de.ts']))
		expect([...paths]).toEqual(['messages/en.ts', 'messages/de.ts'])
	})

	it('keeps an empty pull request empty', () => {
		expect(translationPaths([])).toEqual(new Set())
	})
})
