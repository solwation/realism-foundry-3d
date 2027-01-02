import { effectCategories } from '../site/effects.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { arrange } from '../site/settings.js'
import { movingParts } from '../site/parts.js'
import { animations } from '../site/playback.js'
import { newest, placeOf, sorts } from '../site/search.js'
import { states } from '../site/changelog.js'
import { swedish } from '../site/swedish.js'
import { choiceName, choiceWords, kindWords, nameOf, numbered, phrases, settingWords, speak, t } from '../site/words.js'

const catalog = JSON.parse(readFileSync('catalog.json')), recipes = Object.entries(catalog.recipes)
// The generators that the studio has, by kind, from the modules that it takes them from.
const factories = {}
for (const [, names, file] of readFileSync('site/studio.js', 'utf8').matchAll(/^import \{([^}]+)\} from '\.\/(src\/[\w-]+\.js)'/gm)) {
  const made = await import('../' + file)
  for (const name of names.split(',').map(text => text.trim())) if (catalog.recipes[name]) factories[name] = made[name]
}
const source = name => readFileSync('site/' + name, 'utf8')

/** The texts that a file gives to t(): its first argument, or both of a choice between two. */
function asked(code) {
  const found = []
  for (const { index } of code.matchAll(/(?<![\w.$])t\(/g)) {
    const text = []
    let depth = 1, quote = null
    for (let i = index + 2; depth && i < code.length; i++) {
      const c = code[i]
      if (quote) { if (c === '\\') { text.push(code[++i]); continue } if (c === quote) quote = null }
      else if (`'"\``.includes(c)) quote = c
      else if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) depth--
      if (depth === 1 && c === ',' && !quote) break
      if (depth) text.push(c)
    }
    for (const [, literal] of text.join('').matchAll(/(?:^|[?:])\s*'([^']*)'/g)) found.push(literal)
  }
  return found
}
/** What can be read on the page before the code has said anything, and what it says to a screen reader. */
function written(html) {
  const body = html.slice(html.indexOf('<body')).replace(/<script[^]*?<\/script>|<!--[^]*?-->|<svg[^]*?<\/svg>/g, '').replace(/<select id="language"[^]*?<\/select>/, '<select aria-label="Language"></select>')
  const plain = text => text.replaceAll('&amp;', '&').trim().replace(/\s+/g, ' ')
  return [...body.replace(/<[^>]*>/g, '\n').split('\n\n').join('\n').split(/\n(?=\S|\s)/).map(plain), ...[...body.matchAll(/(?:title|aria-label|placeholder|data-label)="([^"]*)"/g)].map(([, text]) => plain(text))]
    .filter(text => /\p{L}{2}/u.test(text) && !/^(Realism Foundry 3D|GitHub ↗|\{\{.*\}\})$/.test(text))
}

test('everything that the page and the code say has Swedish words', () => {
  const files = readdirSync('site').filter(name => name.endsWith('.js') && name !== 'words.js')
  const said = new Set([...files.flatMap(name => asked(source(name))), ...written(source('index.html').replace('{{release}}', 'Local build')), /<title>(.*)<\/title>/.exec(source('index.html'))[1].replace('&amp;', '&')])
  const data = new Set([...Object.keys(effectCategories), ...Object.values(sorts), newest, ...Object.values(states), ...Object.values(catalog.tags).flatMap(({ label, group }) => [label, group + '|tags']),
    ...recipes.flatMap(([kind, { parameters }]) => [...placeOf(kind), ...arrange(kind, parameters).map(([group]) => group + '|group')])])
  const lacking = [...said, ...data].filter(text => !phrases.has(text))
  assert.deepEqual(lacking, [], 'write the Swedish words in site/words.js')
  for (const [english, words] of phrases) {
    assert.ok(words && words !== 'undefined', english)
    const places = text => [...new Set(text.match(/\{\d\}/g))].sort()
    assert.deepEqual(places(words), places(english), english)
  }
  // Names of movements and parts are data in these files.
  const names = ['playback.js', 'parts.js', 'face-parts.js', 'changelog.js', 'segments.js'].map(source).join('') + readdirSync('src').filter(name => /\.[jt]s$/.test(name)).map(name => readFileSync('src/' + name, 'utf8')).join('')
  const idle = [...phrases.keys()].filter(text => !said.has(text) && !data.has(text) && !names.includes(text.split('|')[0]) && !/^(Hands|Pour espresso) · /.test(text))
  assert.deepEqual(idle, [], 'these are said nowhere')
})

test('every setting and choice has a Swedish name', () => {
  const lacking = []
  for (const [kind, { parameters }] of recipes) {
    const group = kind === 'child' ? 'human' : kind
    if (!kindWords.has(kind)) lacking.push(kind)
    for (const [key, p] of Object.entries(parameters)) {
      if (!settingWords.has(group + '.' + key) && !settingWords.has(key)) lacking.push(kind + '.' + key)
      for (const choice of p.type === 'finish' ? catalog.finishes : p.enum ?? []) {
        if (typeof choice === 'string' && !choiceWords.has(key + '.' + choice) && !choiceWords.has(choice)) lacking.push(key + ': ' + choice)
      }
    }
  }
  assert.deepEqual([...new Set(lacking)], [], 'write the Swedish words in site/words.js')
  for (const { path } of catalog.saved) assert.ok(swedish[path.match(/([^/]+)\.glb$/)[1]], path)
})

test('movements and moving parts have Swedish names', () => {
  const lacking = new Set(), check = text => { if (text && !phrases.has(text) && !phrases.has(text.replace(/ \d+$/, ''))) lacking.add(text) }
  for (const { kind, options = {} } of [...recipes.map(([kind]) => ({ kind })), ...catalog.saved]) {
    if (kind === 'human' || kind === 'child' || !factories[kind]) continue
    const defaults = Object.fromEntries(Object.entries(catalog.recipes[kind].parameters).filter(([, p]) => p?.default !== undefined).map(([key, p]) => [key, p.default]))
    let made
    try { made = factories[kind]({ ...defaults, ...options }) } catch (e) { if (!(e instanceof RangeError)) throw e; made = factories[kind](options) }
    for (const { name, source } of animations(kind, { ...defaults, ...options }, made)) { check(name); check(source) }
    for (const { label, states, between } of movingParts(kind, { ...defaults, ...options }, made.root)) for (const text of [label, ...states, between]) check(text)
  }
  for (const text of ['Idle', 'Walk', 'Run', 'Sit', 'GLB clip', ...source('face-parts.js').matchAll(/part\('\w+', '([^']+)', \['([^']*)', '([^']*)'\]/g).flatMap(([, ...all]) => all)]) check(text)
  assert.deepEqual([...lacking], [], 'write the Swedish words in site/words.js')
})

test('the language changes what is said', () => {
  assert.equal(t('Undo {0}', 'size'), 'Undo size')
  assert.equal(t('Use|button'), 'Use')
  speak('sv')
  try {
    assert.equal(t('Undo {0}', 'storlek'), 'Ångra storlek')
    assert.equal(nameOf('clock', 'face'), 'Urtavla')
    assert.equal(nameOf('child', 'detail'), 'Hela figurens detaljnivå')
    assert.equal(choiceName('none', 'numbers'), 'Inga')
    assert.deepEqual(['mussel', 'waterPlants'].map(kind => choiceName('river', 'species', kind)), ['Flodmussla', 'Allt längs ån'])
    assert.equal(numbered('Drawer 3'), 'Låda 3')
    assert.equal(numbered('Take 001'), 'Take 001', 'a name from a file is left as it is')
  } finally { speak('en') }
  assert.equal(nameOf('clock', 'face'), 'Face')
})
