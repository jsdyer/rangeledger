# Range Ledger

A daily record of the IP address ranges that major cloud and CDN providers publish, with what was added or removed each day, a lookup for any address, and allowlist exports. Published at **https://coolcode.ca/rangeledger/**.

| Provider | Published file | Grouped by |
|---|---|---|
| Cloudflare | `www.cloudflare.com/ips-v4`, `/ips-v6` | IPv4 / IPv6 list |
| Amazon Web Services | `ip-ranges.amazonaws.com/ip-ranges.json` | Region and service |
| Google Cloud | `www.gstatic.com/ipranges/cloud.json` | Region |
| Fastly | `api.fastly.com/public-ip-list` | IPv4 / IPv6 list |
| Oracle Cloud | `docs.oracle.com/iaas/tools/public_ip_ranges.json` | Region and tags |
| GitHub | `api.github.com/meta` (hooks, web, api, git, pages, packages, importer) | Service |
| Stripe | [Official API, webhook sender, and Files/Armada/Gator IP files](https://docs.stripe.com/ips) | Published purpose. Individual IPv4 hosts become /32 entries. Published networks retain their prefix length. |
| Atlassian | [Public cloud range file](https://ip-ranges.atlassian.com/) | Published perimeter and traffic direction together. |

Canadian regions are highlighted: AWS `ca-central-1` and `ca-west-1`, Google Cloud `northamerica-northeast1` and `-2`, and Oracle `ca-toronto-1` and `ca-montreal-1`.

## Reading the results

<!-- coolcode:guide -->
Compare two retained snapshots to see net prefix additions, removals and changes in the label on an existing prefix. Each comparison reports providers with two fresh captures. Stripe separates webhook senders from API and file-service destinations. Atlassian keeps the traffic direction with its published perimeter. An address lookup runs in the browser and a filtered list downloads as text, nginx rules or CSV.
<!-- /coolcode:guide -->

Use the arrows beside **Snapshot** to step through saved dates or choose
**Latest** to return to the newest capture. The coloured bar for each provider
shows the proportions of IPv4 and IPv6 prefixes in that provider’s saved list.
Prefix sizes vary, so these proportions do not measure address space or traffic.
Select a provider name to browse its recorded changes. The history pages group
seven dates with changes at a time, including dates older than the retained
full snapshots when the log covers them.

- Prefixes are shown in canonical form (lowercase IPv6, host bits cleared). Duplicate listings, such as an AWS prefix published for both `AMAZON` and `EC2`, merge into one row with both services.
- "Published" is the provider's own timestamp where its file has one (AWS, Google Cloud, Oracle and Atlassian). Otherwise only the retrieval time is known.
- Scheduled captures use the workflow’s read-only GitHub token for its public `/meta` endpoint. A failed provider retains the time of its last successful retrieval.
- Changes start from the first snapshot. Each day is compared with the newest snapshot from an earlier day, so re-running the same day doesn't double-count.

## Expand or customize

Settings live in **`web/config.json`**:

| Key | Meaning |
|---|---|
| `providers` | Each provider: `id`, `name`, `format` (`text`, `aws`, `google`, `fastly`, `oracle`, `github`, `stripe`, `atlassian`), `urls`, `scope_label`, optional `canadian_scopes`, and for GitHub `github_keys` (which lists from `/meta` to track). Stripe uses a `lists` entry per URL, giving the source JSON key and displayed purpose. |
| `keep_snapshots` | Full daily snapshots kept and selectable (default 14). |
| `history_days` | How long the change log is kept (default 365). |
| `max_drop_ratio` | If a provider's list suddenly shrinks by more than this share (default 0.5), the update is refused and the previous list is kept as stale. |
| `min_providers` | A snapshot needs at least this many fresh providers to publish (default 3). |

Any provider that publishes a plain list of prefixes, one per line, can be added with the `text` format. For example: `{ "id": "mycdn", "name": "My CDN", "format": "text", "urls": ["https://example.com/ips.txt"], "scope_label": "List" }`. To track GitHub Actions runners, add `"actions"` to `github_keys`; it's several thousand prefixes. Adding a Canadian region, such as a new AWS one, means appending it to `canadian_scopes`.

**Refresh and publish:** the workflow runs daily at 14:41 UTC and on every push to `main`: tests, today's snapshot, build, deploy. To refresh without pushing, use **Actions → Browser tool · Check and publish → Run workflow**. Snapshots and the change log persist in the Actions cache. The production capture uses `--recover-published` to recover the last public edition if the cache is lost or incomplete. If the backup cannot be recovered, the job stops before deployment. A same-day retry keeps the day's most recent successful list for each provider. `data/providers.json` exposes per-provider status and last successful retrieval independently of the overall build clock. Configuration changes apply from the next snapshot, and earlier snapshots keep the providers they were taken with.

## Develop and test

```sh
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
node scripts/capture.mjs --fixtures tests/fixtures/day1 --now 2026-11-22T14:00:00Z
node scripts/capture.mjs --fixtures tests/fixtures/day2 --now 2026-11-23T14:00:00Z
python3 scripts/build.py
python3 -m http.server 8000 --directory dist
```

`tests/fixtures/day1` and `day2` hold small files in each provider's real format. `tests/browser_smoke.py` checks snapshot switching, the lookup, the change log, the allowlist export and the mobile layout at `/rangeledger/`.

<!-- schedule-reliability -->
## Schedule reliability

GitHub Actions schedules refreshes through [pages.yml](.github/workflows/pages.yml). GitHub can disable public schedules after 60 days of inactivity. The weekly [schedule guard](.github/workflows/schedule-guard.yml) asks GitHub to keep the listed workflows and the guard itself enabled. It can restore workflows disabled for inactivity, respects manual disables and never collects data.

The [CoolCode VPS watchdog](https://github.com/jsdyer/jsdyer.github.io/tree/main/services/refresh-watchdog) checks the central registry every five minutes. With GitHub App access, it can request an overdue run through GitHub Actions after a grace period. A dispatch alone does not confirm publication. Compare the [run history](https://github.com/jsdyer/rangeledger/actions) with the [published freshness data](https://coolcode.ca/rangeledger/data/providers.json).
<!-- /schedule-reliability -->

The daily change log compares a prefix and its scope. The two-date comparison compares canonical prefixes first, then checks both stored scope and service labels on retained prefixes. Label changes include changes to a service list even when the network stays the same. A prefix removed and restored between endpoints produces no net change. Select an earlier snapshot in the top control to view that day’s publication status and restrict the change log through that date. Each [Stripe guide](https://coolcode.ca/rangeledger/providers/stripe/) and [Atlassian guide](https://coolcode.ca/rangeledger/providers/atlassian/) is rebuilt from the latest saved source, including its actual collection date and counts.
