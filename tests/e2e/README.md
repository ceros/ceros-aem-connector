# End-to-end tests

Playwright tests for the Ceros Flex component in the AEM author environment, run against
a local AEM author instance.

They run in GitHub Actions when the repository has the AEM SDK. See [CI](#ci) below.

## Layout

```
constants/   timeout tiers, AEM paths, component vocabulary
fixtures/    the fixture chain and the barrel every spec imports
pages/       page objects: locators and readiness waits, no assertions
actions/     multi-step workflows composed from page objects
utils/       REST client, environment helpers
tests/       specs
scripts/     build-packages.sh, provision-aem.sh, bootstrap-aem.sh
data/        a real Ceros HTML export, the HTML Import input
```

## Prerequisites

`npm test` expects a local SDK author that already runs with this project deployed. Use your
own author, or make a new one from the AEM SDK (Maven and Java 21):

```bash
bash scripts/build-packages.sh /tmp/packages                             # connector and test site
bash scripts/provision-aem.sh aem-sdk-XXX.zip /tmp/packages ~/aem-e2e    # start AEM, install both
```

The test site is `/content/cerose2e/us/en`, with the template
`/conf/cerose2e/settings/wcm/templates/page-content`. Then:

```bash
npm install                    # here (tests/e2e)
npx playwright install chrome  # here; the suite runs on installed Google Chrome
bash scripts/bootstrap-aem.sh  # prepares .env and the author
npm test
```

`bootstrap-aem.sh` does four things:

1. Writes `.env` from `.env.example` if it is absent, then loads it.
2. Checks that the author answers, that `/apps/connectors/ceros/components/cerosflex`
   exists, and that the site and template named in `.env` exist. If any fails, the project
   has not been deployed to that author yet.
3. Sets the domains that the connector trusts to `ceros.site`, the default, and
   `cerosdev.site`, where the test experiences are. Other domains are removed.
4. Points the experience picker at the fake Flex API that the suite runs
   (`utils/fake-flex-api.ts`), so no API key is necessary. This replaces a key that
   the author already has.

So it is not read-only: steps 3 and 4 change the author's configuration through the Felix
web console. It targets a local SDK author only, because AEM as a Cloud Service has no web
console.

The specs resolve real Ceros experience URLs, so whatever runs the suite must reach the
`E2E_CEROS_ENV` environment's hosts.

## What the specs cover

- `delivery-mode-config`: the dialog's chained selects, URL validation and save, and the
  analytics switch opening the way a component saved before it renders.
- `place-component`: an author inserts the component through Insert into an empty container.
- `experience-picker`: Browse lists the account's experiences, and picking one stores its manifest.
  A failed load shows an error, and with no key Browse is not offered.
- `published-render`: fetch, inline and embed each render the experience with `wcmmode=disabled`, AEM's View as Published,
  and also together on one page. A missing experience shows an error (fetch) or stops the save (inline).
- `stored-copies`: Store fetches a copy into the DAM and HTML Import unpacks an export there.
  Either way the published page renders it with every host but AEM blocked.
- `platform-contract`: a tripwire for the AEM hooks the other specs rely on.

## Running

```bash
npm test                                    # everything
npx playwright test --project=aem-author    # the test project; global setup signs in first
npx playwright test --grep @dialog          # filter by tag
npm run type-check
npm run lint
npm run format:check
```

## Environment variables

`.env.example` is the template. Copy it to `.env` (gitignored) and the defaults target a
local author. Real environment variables take precedence over the file.

`E2E_AEM_SITE_ROOT` and `E2E_AEM_PAGE_TEMPLATE` can be any site whose template allows the
Ceros Flex component, for example an AEM Project Archetype site.

Login is once-per-run: global setup signs in with `E2E_AEM_USER` / `E2E_AEM_PASSWORD` and
persists the session, which authenticates both the browser and the REST calls.

| Variable                            | Default                     | Purpose                                                                |
| ----------------------------------- | --------------------------- | ---------------------------------------------------------------------- |
| `BASE_URL`                          | `http://localhost:4502`     | The AEM author. `http`, not `https`: a local author serves plain HTTP. |
| `E2E_AEM_USER` / `E2E_AEM_PASSWORD` | `admin` / `admin`           | The SDK quickstart's local defaults.                                   |
| `E2E_AEM_SITE_ROOT`                 | none                        | The site test pages are created under. No default.                     |
| `E2E_AEM_PAGE_TEMPLATE`             | none                        | That site's editable template. No default.                             |
| `E2E_CEROS_ENV`                     | `latest`                    | The Ceros dev environment; the experience URLs derive from it.         |
| `E2E_FLEX_API_PORT`                 | `4599`                      | Local port of the fake Flex API that the picker reads.                 |
| `E2E_TIMEOUT_*`                     | see `constants/timeouts.ts` | Override any timeout tier, in milliseconds.                            |

## Conventions

- Specs import `test` and `expect` from `@fixtures/fixtures`, never from `@playwright/test`.
- Page objects declare `readonly` locators in the constructor and hold no assertions,
  only readiness waits. Behaviour is asserted in specs, and lint enforces it.
- Multi-step workflows live in `actions/`, wrapped in `test.step()`.
- Test pages are created per test and deleted in teardown. The site they go under is the
  one location supplied by the environment. Existing pages are never edited.
- No numeric timeout literals and no `waitForTimeout`. Use `TIMEOUTS` from `@constants/timeouts`.
- Tag every `test.describe` from `@utils/test-tags`.
- Prefer `getByRole` and `getByLabel`; fall back to a structural selector only where the
  markup offers nothing better, and say why.

Two things are AEM-specific and worth knowing before adding a spec:

**Coral selects do not respond to `selectOption()`.** Granite renders a select as a
`<coral-select>` custom element whose visible control is a button plus an overlay list,
with the native `<select>` hidden inside. Setting the native value also skips the events
the component's show/hide handler listens for, so dependent fields stay hidden and a test
would pass against a dialog no author could have reached. Drive it through
`pages/modules/coral-select.ts`, which clicks the way an author does.

**The canvas is an iframe, the chrome is not.** Authored content renders inside
`#ContentFrame`, same-origin with the author, while the edit toolbar and every dialog live
in the top document. `EditorCanvas` exposes both.

## Selector stability

AEM ships no official Playwright test utilities, so every platform hook here is chosen
rather than supplied. They fall into three tiers, and the
tier is worth knowing before trusting a green run across an SDK upgrade.

**Tier 1, the component's own contract.** Field names (`./cerosMode`, `./manifestUrl`,
`./cerosInlineType`, `./cerosInlineHeight`, `./cerosAnalytics`), the `granite:class` hooks
(`.cerosflex-mode-toggle`, `.cerosflex-inline-type-toggle`), the `.cmp-cerosflex__*`
markup, `/bin/ceros/validate-manifest-url` and the picker's `/bin/ceros/flex-api/*`. All declared in this repo. An AEM upgrade
cannot move them; only a change here can, and then the test should fail.

**Tier 2, standards.** `[role="dialog"]`, `[role="option"]`, `aria-haspopup="listbox"`,
`aria-controls`. Used in preference to Coral's element names and its internal `handle`
attribute wherever the accessible markup allows, so a Coral template rewrite does not
reach us.

**Tier 3, AEM platform internals.** `#ContentFrame`, `.cq-Overlay[data-path]`,
`#EditableToolbar`, `[data-action="CONFIGURE"]`, `[data-action="INSERT"]`,
`coral-dialog.InsertComponentDialog`, `.cq-dialog-submit`, `coral-toast[variant]`, and the login
form's `#username` / `#password` / `#submit-button`. Undocumented as a contract but
long-lived across Touch UI, and Adobe's own AEM Project Archetype `ui.tests` use the same
login ids and the same CSRF token plus Referer approach (`/libs/granite/csrf/token.json`). These are the ones an SDK upgrade could break.

Tier 3 is deliberately confined to `pages/modules/editor-canvas.ts`, `global-setup.ts`,
`pages/modules/insert-component-dialog.ts` and the dialog's submit and toast locators, so an upgrade that moves them is a small, findable edit
rather than a sweep. Note that the SDK is not pinned to what the connector targets: the
project pins `aem.sdk.api` to a March build while a local author usually runs a newer
quickstart, so a Tier 3 break is the first thing to suspect after an SDK refresh.

## CI

`.github/workflows/e2e-lint.yml` runs the type-check, lint and format checks for this
folder. `.github/workflows/e2e-tests.yml` runs on each pull request:

1. **Build connector & test site** builds the connector and a site from Adobe's AEM Project
   Archetype. It needs no secret.
2. **Playwright e2e (AEM author)** starts an AEM author from the SDK on the runner, installs
   both packages, and runs the suite. Without the settings below,
   **Check the AEM SDK settings** fails. For a fork it shows a warning, and this job is skipped.

The SDK is a release asset in a private GitHub repository. A GitHub App with one permission,
Contents read-only, is installed on only that repository. Each run gets a token from the app
for that repository, which is revoked when the job ends. The build job does not get the key.

| Setting                   | Kind     | Value                                                                          |
| ------------------------- | -------- | ------------------------------------------------------------------------------ |
| `AEM_SDK_URL`             | Secret   | `https://api.github.com/repos/<owner>/<private repo>/releases/assets/<id>`     |
| `AEM_SDK_APP_CLIENT_ID`   | Variable | The client ID of the app                                                       |
| `AEM_SDK_APP_PRIVATE_KEY` | Secret   | A private key of the app. It does not expire: delete it in the app to stop it. |

Adobe licenses the SDK and it needs a signed-in download, so it must stay in a private
location. This repository is public: never put the SDK or an AEM directory in it, in an
Actions cache or in an artifact. For the same reason the suite records no Playwright traces in
CI, because a trace holds copies of AEM's own scripts. Pull requests from forks and
from Dependabot get no secrets, so AEM does not run for them.

A skipped job counts as passed for a required check, and the AEM job is skipped when a job
before it fails. To block a merge, make all three jobs required: **Check the AEM SDK settings**,
**Build connector & test site** and **Playwright e2e (AEM author)**.
