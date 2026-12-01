import { findDiffsList } from '../lib/tree/native'
import { CANCEL, COMMAND, HANDLER, LAYERS, loadChangesPage } from './changes-page'

const DIRECTORY = 'apps/api/src/modules/billing/application/commands'
export const ENGLISH = `${DIRECTORY}/copy.en.json`
export const GERMAN = `${DIRECTORY}/copy.de.json`
export const FRENCH = `${DIRECTORY}/copy.fr.json`
const RENAMED = new Map([
	[COMMAND, ENGLISH],
	[HANDLER, GERMAN],
	[CANCEL, FRENCH],
])

export const TRANSLATION_LAYERS = LAYERS.map((layer) => ({
	...layer,
	files: layer.files.map((file) => ({ ...file, path: RENAMED.get(file.path) ?? file.path })),
}))

export async function loadTranslationsPage() {
	const { anchorIds: original, templates } = await loadChangesPage()
	const anchorIds = new Map<string, string>()
	const list = findDiffsList()
	if (!list) throw new Error('Missing fixture diff list')
	for (const [path, anchor] of original) {
		const renamed = RENAMED.get(path) ?? path
		const row = document.getElementById(path)
		if (row) row.id = renamed
		anchorIds.set(renamed, anchor)
		if (document.getElementById(anchor)) continue
		const entry = document.createElement('div')
		entry.className = 'PullRequestDiffsList-module__diffEntry__test'
		const region = document.createElement('div')
		region.id = anchor
		region.setAttribute('role', 'region')
		entry.append(region)
		list.append(entry)
	}

	return { anchorIds, templates }
}
