// ISO 639-1 language codes, all of them but `io` and `os`, which are far more often source folders
// (`src/io/` next to `src/os/`). Only these count as a locale, so `ui/` next to `db/` is never a pair.
const LANGUAGES = new Set(
	(
		'aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy ' +
		'da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu ' +
		'hy hz ia id ie ig ii ik is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg ' +
		'li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or ' +
		'pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te ' +
		'tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu'
	).split(' '),
)
// `en`, `pt-BR`, `zh_Hant`, `es-419`: a language with an optional region or script.
const LOCALE_PATTERN = '([a-z]{2})(?:[-_](?:[A-Z]{2}|[A-Z][a-z]{3}|\\d{3}))?'
const LOCALE = new RegExp(`^${LOCALE_PATTERN}$`)
// The locale ends a file name after a dot or underscore: `messages.de.json`, `strings_de.properties`,
// `README.en_GB.md`. The shortest name wins, so `en_GB` stays whole.
const SUFFIX = new RegExp(`^(.+?)([._])(${LOCALE_PATTERN})$`)
const SOURCE_LANGUAGE = 'en'

const isLocale = (text: string) => LANGUAGES.has(LOCALE.exec(text)?.[1] ?? '')
const languageOf = (locale: string) => LOCALE.exec(locale)?.[1] ?? ''

interface Variant {
	/** The path with its locale swapped for a placeholder; translations of one text share it. */
	family: string
	locale: string
	path: string
	/** For a locale suffix, the same name without it (`README.md`), the source copy when changed. */
	bare?: string
}

// Every reading of a path as a translation: a locale directory (`locales/de/common.json`), a
// locale file name (`messages/de.ts`) or a locale suffix (`README.de.md`).
function variantsOf(path: string): Variant[] {
	const segments = path.split('/')
	const name = segments.at(-1) ?? ''
	const dot = name.indexOf('.')
	const stem = dot > 0 ? name.slice(0, dot) : name
	const extension = dot > 0 ? name.slice(dot) : ''
	const lastDot = name.lastIndexOf('.')
	const base = lastDot > 0 ? name.slice(0, lastDot) : name
	const lastExtension = lastDot > 0 ? name.slice(lastDot) : ''
	const variants: Variant[] = []
	const join = (replaced: string) => [...segments.slice(0, -1), replaced].join('/')

	for (const [index, segment] of segments.slice(0, -1).entries())
		if (isLocale(segment))
			variants.push({
				family: segments.map((part, at) => (at === index ? '\0' : part)).join('/'),
				locale: segment,
				path,
			})
	if (isLocale(stem)) variants.push({ family: join(`\0${extension}`), locale: stem, path })
	const suffix = SUFFIX.exec(base)
	if (suffix?.[1] && suffix[3] && isLocale(suffix[3]))
		variants.push({
			family: join(`${suffix[1]}${suffix[2]}\0${lastExtension}`),
			locale: suffix[3],
			path,
			bare: join(`${suffix[1]}${lastExtension}`),
		})

	return variants
}

// The name without a locale first, then English (`en`, then `en-GB` and the like), then the
// first locale by name.
const sourceRank = (variant: Variant) =>
	variant.locale === ''
		? 0
		: variant.locale === SOURCE_LANGUAGE
			? 1
			: languageOf(variant.locale) === SOURCE_LANGUAGE
				? 2
				: 3

function sourceOf(family: Variant[]): Variant | undefined {
	return [...family].sort(
		(left, right) =>
			sourceRank(left) - sourceRank(right) || left.locale.localeCompare(right.locale),
	)[0]
}

/**
 * The translated copies among the changed files. Files form a family when their paths differ
 * only by a locale and the pull request changes at least two of them (`README.md` counts for
 * `README.de.md`). Each family keeps one file with the source copy, English when no file goes
 * without a locale, and the rest go into the set.
 */
export function translationPaths(paths: Iterable<string>): Set<string> {
	const changed = new Set(paths)
	const families = new Map<string, Variant[]>()
	for (const path of changed)
		for (const variant of variantsOf(path)) {
			const family = families.get(variant.family)
			if (family) family.push(variant)
			else families.set(variant.family, [variant])
		}
	for (const [key, family] of families) {
		const bare = family[0]?.bare
		if (bare && changed.has(bare)) family.push({ family: key, locale: '', path: bare })
	}

	const hidden = new Set<string>()
	const kept = new Set<string>()
	for (const family of families.values()) {
		if (new Set(family.map((variant) => variant.locale)).size < 2) continue
		const source = sourceOf(family)
		if (source) kept.add(source.path)
		for (const variant of family) if (variant !== source) hidden.add(variant.path)
	}
	// A path read two ways (a locale folder and a locale name) stays when either family keeps it.
	for (const path of kept) hidden.delete(path)

	return hidden
}
