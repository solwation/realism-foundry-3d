// The history of each model and of all of Foundry, from changelog.json. ci/changelog.js writes it, newest release first.
import { language, t } from './words.js'

const repository = 'https://github.com/solwation/realism-foundry-3d'
export const recentReleases = 10
export const states = { new: 'New', added: 'Additions', changed: 'Changed' }
const rank = ['new', 'added', 'changed', 'shared']

/**
 * The releases that changed a saved model, or a recipe when entry has no path, newest first and back to its first.
 * state is new, added, changed or shared, where only code it has in common with other models changed.
 */
export function historyOf(releases, { kind, path }) {
  const history = []
  for (const release of releases) {
    const { version, date, kinds, models, added, changes } = release
    const first = path ? models.includes(path) : kinds.includes(kind), options = added[kind] ?? []
    const own = changes.filter(change => change.changed.includes(kind) || path && change.models.includes(path))
    const shared = changes.filter(change => !own.includes(change) && change.shared.includes(kind))
    const state = first ? 'new' : options.length ? 'added' : own.length ? 'changed' : shared.length ? 'shared' : null
    if (state) history.push({ version, date, state, options, changes: own.map(({ title }) => title), shared: shared.map(({ title }) => title) })
    if (first) break
  }
  return history
}

/** What happened to a model in the last releases, or null. A change in shared code alone does not count. */
export function recentState(releases, entry) {
  const found = historyOf(releases.slice(0, recentReleases), entry).map(({ state }) => rank.indexOf(state))
  return states[rank[Math.min(...found)]] ? rank[Math.min(...found)] : null
}

/** The saved models with the new ones first, then the changed, then the rest. The latest comes first, and the order of saved decides between equals. */
export function newestFirst(releases, saved) {
  const recent = releases.slice(0, recentReleases), place = new Map(saved.map(entry => {
    const state = recentState(releases, entry), own = historyOf(recent, entry).filter(({ state }) => states[state])
    if (!state) return [entry, 2*recentReleases]
    const { version } = state === 'new' ? own.at(-1) : own[0]
    return [entry, (state === 'new' ? 0 : recentReleases) + recent.findIndex(release => release.version === version)]
  }))
  return saved.toSorted((a, b) => place.get(a) - place.get(b))
}

/** A commit's title without its prefix and issue, and the number of that issue. */
export function titleOf(text) {
  const [, title, issue] = /^(?:\w+: )?(.*?)(?: \(#(\d+)\))?$/.exec(text)
  return { title: title.charAt(0).toUpperCase() + title.slice(1), issue }
}

/** The options a release added, in words: names first, then the choices of older options. */
export function optionLines(options) {
  const names = options.filter(text => !text.includes(': ')), choices = Map.groupBy(options.filter(text => text.includes(': ')), text => text.split(': ')[0])
  // The same new colours for every garment are one line.
  const together = Map.groupBy([...choices].map(([name, list]) => [name, list.map(text => text.slice(name.length + 2)).join(', ')]), ([, list]) => list)
  return [...names.length ? [t('New options: {0}', names.join(', '))] : [],
    ...[...together].map(([list, same]) => t('New choices for {0}: {1}', same.map(([name]) => name).join(', '), list))]
}

/** Fills and opens the dialog. nameOf(kind) is what the studio calls a recipe. */
export function changelogDialog(dialog, releases, nameOf) {
  const list = dialog.querySelector('ol'), older = dialog.querySelector('.older'), day = new Intl.DateTimeFormat(language === 'sv' ? 'sv-SE' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' })
  const make = (tag, text, className) => Object.assign(document.createElement(tag), { textContent: text, className: className ?? '' })
  const link = (text, path) => Object.assign(make('a', text), { href: repository + path, target: '_blank', rel: 'noopener' })
  function commit(text) {
    const { title, issue } = titleOf(text), item = make('li', title)
    item.lang = 'en'
    if (issue) item.append(' ', link('#' + issue, '/issues/' + issue))
    return item
  }
  function section({ version, date }, badge, parts) {
    const item = make('li', ''), head = make('h3', 'v' + version), time = make('time', day.format(new Date(date)))
    time.dateTime = date
    head.append(' ', time)
    if (badge) head.append(' ', make('span', badge, 'change-badge'))
    item.append(head, ...parts.filter(Boolean))
    return item
  }
  const bullets = items => {
    const ul = make('ul', '')
    ul.append(...items)
    return items.length ? ul : null
  }
  function open(title, intro, items) {
    dialog.querySelector('h2').textContent = title
    dialog.querySelector('p').textContent = intro
    let shown = 0
    const more = () => {
      const next = items.slice(shown, shown += recentReleases).map(build => build())
      list.append(...next)
      older.hidden = shown >= items.length
      return next[0]
    }
    list.replaceChildren()
    more()
    older.onclick = () => {
      const first = more()
      first.tabIndex = -1
      first.focus()
    }
    dialog.showModal()
    dialog.scrollTop = 0
  }
  return {
    model(name, entry) {
      const history = historyOf(releases, entry)
      open(name, t('Version {0}. The version is the release that last changed the model.', history[0].version), history.map(release => () => {
        const { state, options, changes, shared } = release
        return section(release, t(states[state] ?? 'Shared code'), [
          bullets([...optionLines(options).map(text => make('li', text)), ...changes.map(commit)]),
          shared.length ? make('p', t('Only in code shared with other models:'), 'shared-note') : null, bullets(shared.map(commit))
        ])
      }))
    },
    foundry() {
      open('Realism Foundry 3D', t('Version {0}. Each release, newest first.', releases[0].version), releases.map(release => () => {
        const { version, kinds, added, changes } = release, names = list => [...new Set(list)].map(nameOf).join(', ')
        const changed = changes.flatMap(change => change.changed).filter(kind => !kinds.includes(kind) && !added[kind])
        const groups = [[states.new, kinds], [states.added, Object.keys(added)], [states.changed, changed]].filter(([, list]) => list.length)
        const models = make('p', '', 'release-models')
        for (const [label, list] of groups) models.append(make('strong', t(label)), ' ' + names(list), make('br', ''))
        const few = changes.slice(0, 4), notes = make('p', '')
        if (changes.length > few.length) notes.append(t('{0} more.', changes.length - few.length) + ' ')
        notes.append(link(t('Release notes ↗'), '/releases/tag/v' + version))
        return section(release, '', [groups.length ? models : null, bullets(few.map(({ title }) => commit(title))), notes])
      }))
    }
  }
}
