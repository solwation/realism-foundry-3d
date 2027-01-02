# Contribute a reusable improvement

1. Follow [one shared model per thing](DOWNSTREAM.md#one-shared-model-per-thing).
   List on the issue which projects already have a model of this and what is best
   in each. That list is what the shared model has to match.
2. Start with a real object or a reproducible defect. Record dimensions, units,
   reference rights, front, origin and contact points. Separate measured values
   from artistic estimates.
3. Extend the existing generator with a parameter that has sensible bounds. Keep
   saved recipes working. Add a new generator only for a thing that has none.
   To add a finish, register a name in src/materials.js with an sRGB colour,
   metalness and roughness. For example, try a matte clay preset with
   `{ color: 0xb16952, metalness: 0, roughness: .78 }`. Optional detail functions
   return a colour map and a linear roughness map with roughness in green.
   Describe a new saved model in [catalog.json](catalog.json) so that it can be
   found. `path` is its lasting ID, and shared links use it. `tags` and `aliases`
   are optional. Choose tags from the `tags` list at the top level, each with a
   label and a group: Material, Theme, Season or Use. Add a tag there only when it
   helps to find several models or a season. Tag a material only if it is a main
   part of the object. [The test](test/search.test.js) compares it with the saved
   file. Aliases are other words for the thing, in English. Do not repeat the name,
   kind, category or finishes, which are searched already. The category comes
   from the kind, in [site/search.js](site/search.js).
   Give each saved model a Swedish name and other Swedish words in [site/swedish.js](site/swedish.js).
   Run `npm run thumbnails` after a saved model is new or changed, and commit the
   picture with it. It renders only what differs. `node tools/thumbnails.js --check`
   tells whether any is missing or old. The library shows a plain symbol without one.
4. Preview the old and new finish under the same light. Inspect scale against
   a familiar object, intersections, seams, silhouette and grazing reflections.
   Compare a close view with the smallest intended screen size.
5. Add an offline test, a recipe and a provenance row. Run npm test and reload
   exported files. Submit the small change here before updating consuming apps.
   Include only work you are authorized to distribute under MIT.
6. **A green push to main is a release.** GitHub publishes it as soon as every
   check passes, if a file that projects install has changed
   ([ci/release.js](ci/release.js)). Nobody starts it and nobody is asked, so push
   only what is ready for every project. The commit message becomes the release
   notes: write what looks different, and how to move from the old options.
   The version is the next patch. Raise the version in package.json in the same
   commit for a new model (minor) or a change that breaks saved options (minor
   before 1.0, major after). Do not create release tags by hand.
   Each release also carries models.json with
   [a version for every model](DOWNSTREAM.md#does-a-release-matter-to-this-project).
   CI works them out from the files that changed, so never write them by hand.
   Every consumer can then [update the same source](UPSTREAM.md).

## Adding a model or setting to Studio

- Give each choice one place. Find the existing control first. When replacing
  it, remove the old one in the same change.
- Keep the model visible. Show a setting when it can change the result, beside
  the choice that enables it. For example, show strap and dial colours when a
  person wears a watch. Hide both when the watch is removed.
- Keep frequent choices in view. Put less common ones one tap away.
- Use the same control and wording for the same choice across models. Reuse
  the spacing, colours and type styles in [the Studio stylesheet](site/style.css).
- Use plain names for what people see and change. Put file details, mesh
  options and the recipe under **Export**.

Give each new option a place in [site/settings.js](site/settings.js). The Studio
speaks English and Swedish. All its words lie in [site/words.js](site/words.js),
where each new setting, choice, kind and message needs both. Code says a
message with `t('…')`. Give saved models Swedish names in
[site/swedish.js](site/swedish.js). Tests ask for all of this. The control follows
from the choices: two with `none` become a switch, known colours become
swatches, up to four short ones become buttons, and the rest a list.

Check the model on a phone and a desktop. Find it from the library, change
the setting, undo it and reopen a shared link. Everything to tap needs 44 by
44 px on a phone. Check that the preview stays
visible and the downloaded model reflects the choice. Cover the path in
[the Studio browser checks](ci/browser.js).

## Automatic checks

On main, [the workflow](.github/workflows/pages.yml) keeps a running check
suite and only the newest waiting push. Intermediate pushes are covered by
that next suite. Manual runs and retries have separate queues. The first
failure on main cancels the other checks for that revision, leaves a visible
failure and frees the queue. Re-run all checks after a transient failure.
Pull requests and tags keep running all checks for diagnostics.

[Delivery](.github/workflows/deliver.yml) runs one revision at a time while
the next checks can start. A passing revision can ship even after main moves
ahead. [The order check](ci/delivery.js) requires the tested commit to be on
main and to include both the highest release tag and the last successful
Pages deployment, if present. Older runs skip delivery. Divergent history or
a failed history lookup stops delivery. Pages follows a successful release
job, including when no installed file changed. A retry of just Pages checks
the order again and fails if a newer revision has shipped.

The studio shows each model's version and what changed.
[tools/changelog.js](tools/changelog.js) reads that from the tags, the catalog
at each tag and the commit titles, so there is no list to keep. Write titles that
a reader of the studio understands.

GitHub runs [the checks](.github/workflows/checks.yml) on every pull request,
before the studio and a release are published. They read catalog.json, so
a new recipe is covered as soon as it is listed there. A new shader module needs
its own case in ci/shaders.js.

| Check | What it proves |
| --- | --- |
| [ci/recipes.js](ci/recipes.js) | Each recipe is generated at every limit, choice and finish with the oldest and newest supported Three.js. The files reload, pass the Khronos glTF validator, sit on their base, have the requested size and react to each option. Invalid options write nothing. Saved models equal a fresh build. In CI six machines share the cases. |
| [ci/consumer.js](ci/consumer.js) | Each sync module installs in an empty project, type-checks, runs in Node and bundles for a browser. A project on the latest release can update. |
| [ci/browser.js](ci/browser.js) | Every saved model, control and export works in the built studio on desktop and phone, without console errors and with something to see. Pass `desktop` or `phone` to run one of them. In CI each view is spread over six machines: the library with the saved models, a third of the human's options each on three, the child and the other recipes. `PART=library` or `PART=human-2of3` runs one share. |
| [ci/shaders.js](ci/shaders.js) | A module that has the same math on the CPU and in a shader gives the same result in both. Merged parts equal separate ones, unmarked materials stay as they were and an existing shader hook still runs. |

Run them locally after `npm ci`. The tools have their own folder, so generating
models does not need them.

```sh
npm ci --prefix ci --ignore-scripts
npx --prefix ci playwright install --only-shell chromium
npm test && node --test ci/recipes.js ci/consumer.js && node ci/browser.js && node ci/shaders.js
```

A change to a shared part, such as the face, can reach saved models of other recipes, and
`npm test` does not see it. This finds every outdated one in about five minutes:

```sh
node --test --test-name-pattern="saved model is current" ci/recipes.js
```

If a recipe changes on purpose, regenerate its saved model with the options from
catalog.json. The checks do not judge realism. Look at the screenshots, which
each run keeps for 14 days. When the human looks better, run `node ci/icon.js`
to render the project icon again.
