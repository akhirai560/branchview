# Branchview user guide

[Quick start](../README.md#quick-start) · [Daily workflow](#a-daily-routine) · [GitHub and Bitbucket](#connect-a-repository) · [Repository filters](#keep-500-repositories-manageable) · [AI](#grouping-and-company-ai) · [Coding sessions](#optional-claude-code-and-codex-sessions) · [Phone access](#optional-phone-access) · [Avatars](#personal-avatars) · [Recovery](#backup-and-recovery)

## Updating without losing data

Branchview keeps the program and your data separate. Install each new ZIP in a new folder. Updates never download or run themselves. You can see the installed version in **Connections → Updates and backups** or run `python3 branchview.py --version`.

| What you want to keep | Where it lives | How to move it |
| --- | --- | --- |
| Tasks, notes, stages, due dates and saved links | `~/.branchview/board.json` | Workspace ZIP |
| Configuration, repository names and inventory | `~/.branchview/config.json`, `local-repos.json` and `inventory.json` | Workspace ZIP |
| Local session status | `~/.branchview/signals/` | Workspace ZIP |
| Tracking, favourites, read markers, saved groups, theme, avatars and refresh setting | Your browser profile for this address | Browser JSON |
| Hosted or offline sample cards | The browser where you tried the demo | Demo browser JSON |
| API keys, network certificates and external coding sessions | Your terminal, approved secret manager or client | Reconnect separately |

For a custom data folder, set `BV_HOME` to the same absolute path for the app and session hooks. A relative path can silently point to a different board when you change folders. If you used a relative path before, find the full path from the previous launch directory and use that. Never put this folder inside the installed code. Keep separate browser profiles for separate organisations. The browser uses the address and browser profile to identify its storage, even if the host data directory changes.

### Normal update

1. Finish saving on all devices. In **Connections → Updates and backups**, choose **Create backup on host**. Check for **Verified**. Choose **Export or restore browser data → Download browser backup** and check the downloaded file. Back up each browser separately.
2. Stop the server with Ctrl+C. Unpack the newer release beside the current one. If you use a trusted Git checkout with a configured upstream, you can instead run `git pull --ff-only` from a clean checkout. Do not discard local changes to force an update.
3. From the new application folder run `python3 branchview.py --doctor` and check the data path, saved card count and repository count. If an expected board is missing, check the OS account and `BV_HOME` before starting. Run `python3 branchview.py` and use the same browser address. On a version change the host creates and verifies a local backup of existing data before recording the version in `storage.json`. Empty workspaces do not need a backup. Older releases with the version guard refuse a newer workspace or unsupported format.
4. Reload old tabs. Tabs from an older server cannot write to the new host or refresh feeds until reloaded. Verify your board, repository selection and saved links. Restore your browser JSON if changing browser, profile or web address. Restart any environment-based connections and pair phones again if needed. When moving the app, regenerate coding hook commands and replace the old paths before removing the previous folder.

### First upgrade from v3 or v4

Those releases kept the board in the same data folder, but settings could sit beside the code. Keep the old directory intact. Stop the old host, make a private copy of the old directory and data folder, then unpack this release separately. If you used repository settings, run the first command once from the new release. Substitute the original directory path.

```sh
python3 branchview.py --migrate-from "/path/to/old/branchview"
python3 branchview.py --doctor
python3 branchview.py
```

The import copies supported `config.json`, `inventory.json` and `local-repos.json` files into the data folder. It leaves originals and the existing board untouched. A matching import can be repeated. Conflicting settings require a manual comparison or a separate workspace. If you had no settings files, skip the first command. A Git checkout upgraded in place automatically checks for settings beside the code on first launch. Existing data-folder settings take priority. Edit those copies from then on.

<details>
<summary>See the Updates and backups panel in the demo</summary>

![Browser export and the steps for updating a self-hosted installation](updates-and-backups.jpg)

</details>

### Backup and recovery

The terminal also supports local backup and recovery. Stop the app before a terminal backup. The first command chooses a new file under the data folder's `backups` directory. For the other commands use the actual printed path and a new restore folder.

```sh
python3 branchview.py --backup
python3 branchview.py --verify-backup "/path/to/Branchview-copy.zip"
python3 branchview.py --restore-backup "/path/to/Branchview-copy.zip" --restore-to "$HOME/Branchview-review"
BV_HOME="$HOME/Branchview-review" python3 branchview.py --doctor
BV_HOME="$HOME/Branchview-review" python3 branchview.py
```

You can also specify a new destination with `--backup "/private/folder/Branchview-copy.zip"`. Use a private local filesystem with hard-link support. The destination parent must exist. Existing backup files and nonempty restore folders are never overwritten. Verification checks the format, filenames, contents and file hashes. It cannot prove who made a backup. Open only your own trusted archives. The workspace archive supports up to 32 MiB of uncompressed data and 16,384 files. A failed check stops the operation. Preserve both folders and fix the reported problem before continuing.

**Backups are unencrypted.** Keep them private and store an approved copy on a separate device for disk failure. They can contain work notes, internal links and repository names. Credential files and TLS material are excluded. Screening for common credential patterns cannot catch every secret in free text. The app keeps local backups until you remove them. A paired phone cannot create or download a host backup.

A browser restore previews a mode-specific JSON file, requests a backup of the current browser and requires confirmation. Listed settings are replaced. Existing tracking for repos absent from the import stays in place. Scheduling returns to **Manual**. Browser exports contain no host board. Demo exports include demo cards and only restore into another demo. Browser storage can be lost when clearing site data or leaving private browsing. A stand-alone JSON copy of an unsaved board is a recovery reference, separate from both import formats.

## A daily routine

Use Ctrl K or Command K to search commands, tasks and pull requests. The top bar controls the theme and refresh schedule. On phones, open the sidebar for repositories, sessions and the reading list. Select an activity count to inspect the underlying records.

- Open **Reviews → For me** for review requests and assignments. **Watching** lists open PRs on repos you maintain, including drafts. The bell shows unread PRs. Opening an alert or marking it read leaves the PR in the queue. Approval and merging happen at the provider.
- In **My work → All work**, choose **Add subcard** on a card. To create several at once, enter one title per line under **Add subcards** in the card editor. Each subcard has its own stage, due date, priority and notes. Tick a subcard to complete it or click its title to edit. Progress updates independently of the parent stage.
- Choose **Parent card** when editing a standalone card to group it under another task. Choose **No parent** to detach it. The board supports one level of subcards. Removing a parent keeps its children as standalone cards. In filtered views matching subcards appear individually with a link to the parent.
- Open a PR or a feature and add it to **My work**. Drag cards between To do, In progress, Needs me and Done, or use their stage menu on mobile. Add a due date, priority, notes, an HTTPS link and a separate session URL. **Due by today** shows unfinished work due today or earlier.
- Use **Team pulse → AI brief → Draft update** for a short team digest of up to five features, their merge counts and recent failing builds. It uses existing briefs and makes no additional model request. Edit and copy it yourself.
- Choose **Standup** for an editable update with completed, active and blocked tasks and up to three next items. It uses titles only. Check them before copying. No message is sent automatically.
- Check **Connections** for tracked repos, configured credentials, which feeds returned data, the first-page refresh estimate and AI setup. A credential is unverified until a feed succeeds. **Since last refresh** compares new and changed records in the same selection while this tab stays open.
- **My work → Reading** has links to [HackerTube](https://hackertube.org/), [web.dev](https://web.dev/blog/) and [GitHub Engineering](https://github.blog/engineering/). Browse there and save an HTTPS link as a reading card. The app does not fetch those sites in the background.
- **Manual** is the default. Press Refresh when you want data or choose 10, 30 or 60 minutes. Scheduled sync only runs while the tab is visible and no drawer is open. An interval skipped during editing waits until the next interval. The server never polls providers on its own. Refresh also updates sessions and reloads the board from the host.

## Connect a repository

Use only repositories, services and devices authorized by your organization. For GitHub.com, choose **Connections → Connect GitHub**. Enter a repository URL like `https://github.com/owner/repo` and a read-only personal access token for pull requests, contents and Actions. Choose **Connect and refresh**.

For Bitbucket Cloud, open **Connections → Connect Bitbucket** on the computer running Branchview. Paste a repository URL like `https://bitbucket.org/team/web` or a workspace URL like `https://bitbucket.org/team`, then paste a read-only [token](https://support.atlassian.com/bitbucket-cloud/docs/using-api-tokens/) into **Access token** and choose **Connect and refresh**. Allow repository and pull request reads, plus pipeline reads for builds. Workspace connections add the first 25 recently updated repositories visible to the token. Add other repositories by URL. Up to 25 repositories can be tracked across providers.

The token is sent to the local server and used only with the selected provider for those repositories. On macOS, including when running from source, **Remember connection** is checked by default. It saves your token in your login Keychain for this workspace and refreshes tracked activity when the dashboard opens. Your Mac may ask for Keychain access after an update. If you decline, unlock the Keychain and restart to retry. An expired or revoked token requires **Change token**. **Disconnect** forgets the local credential and keeps repository names and previously loaded activity. Revoke tokens at the provider to disable them everywhere. Keychain entries are separate from backups. On another Mac or after changing workspace paths, reconnect once.

With Remember connection unchecked, or without macOS Keychain, tokens entered in the form last until you quit. Using a session-only replacement removes the previously saved token for that URL. Repository names persist. Keep credentials out of URLs, files and Git. For foreground command-line setups, the environment variables below still work. The host can read environment variables from your secret manager. Branchview does not load .env files.

1. On the host open **Connections → Add repositories**. Paste a GitHub or Bitbucket repo URL, or a name like `gh:example/ui` or `bb:example/api`. Add up to 25 names per operation. The app writes names to `local-repos.json` in the data folder. Your browser remembers the tracking choice. Select **Refresh** to fetch the data.
2. To configure defaults or automatic grouping, copy [config.example.json](../config.example.json) to `~/.branchview/config.json` or the equivalent in `BV_HOME`, replace the examples including the AI list, then restart. Every Watch or Brief entry must be in the repository list or imported inventory. The demo's **Create local config** downloads a starter file for a new installation. That file sets `pr_only` to true. Change it to false and restart to allow full activity.
3. Run `python3 branchview.py --doctor` for an offline configuration check. A host restart pauses old tabs until you reload. Download any unsaved board first.

| Environment variable | What to provide |
| --- | --- |
| `BV_GITHUB_TOKEN` | A GitHub.com token with read access to metadata, contents, pull requests and Actions for selected repos. Some public feeds work anonymously. |
| `BV_GITHUB_LOGIN` | Your GitHub username for direct review requests and assignments. |
| `BV_BITBUCKET_EMAIL` and `BV_BITBUCKET_TOKEN` | Atlassian account email and a Bitbucket Cloud API token with read permissions for repos, PRs and pipelines. |
| `BV_BITBUCKET_UUID` | Your Bitbucket UUID including braces. The inbox matches named reviewers who have not yet approved in tracked repos. |

## Keep 500 repositories manageable

A small example for a frontend maintainer follows. The UI repo generates alerts. The API contributes context silently. The third repo is quiet.

```json
{
  "repositories": ["gh:example/ui", "gh:example/api", "gh:example/internal-tools"],
  "watch": ["gh:example/ui"],
  "brief": ["gh:example/api"],
  "github_orgs": ["example"],
  "import_inventory": false,
  "features": {"Interactive chat": ["CHAT-184", "chat widget"]},
  "sessions": {"discover_files": false, "signals": false}
}
```

To build a larger inventory once, run the command below with your actual account names. Omit either provider if unused. Each successful run replaces the data folder’s `inventory.json` with repository names and activity dates. No code is cloned. Set `import_inventory` to true in the configuration to include these repos. Keep explicit `watch` and `brief` lists short. Restart to reload the file.

```sh
python3 branchview.py --discover gh:YOUR_ORG --discover bb:YOUR_WORKSPACE
```

Use `--discover gh-me` to import repositories owned by the authenticated GitHub user. This needs a token and excludes organization-owned repos. Use `--discover gh-user:USERNAME` for a public user inventory without a token. Combine scopes in one invocation to keep them together. A failed fetch leaves the previous inventory in place.

**Recent 25** is ordered by the push or update date observed during the import. Choose which repos to track from this shortlist. Re-run discovery to update it. Without the inventory, **Active** covers fetched data only. Open **All repositories** in the sidebar to select Watch PRs, Brief only, Quiet or Hidden. Watch and Brief share a limit of 25 detailed repos. Use fewer for a quieter map. Large maps switch to lists. Tracking choices, read markers and refresh cadence are specific to each browser. Clear site data to reset them.

Star a repository to put it first in the sidebar and enable **All sources → Favourites**. Starring a Quiet repo moves it to Brief only. Set it to Hidden to remove even direct requests, notifications and activity search results. Existing personal cards remain. Use **All repositories → Hidden** to restore it. Hiding a repo filters the app and skips per-repo requests. Your configured GitHub organisation search can still return matches that the server discards. Omit repos from your configuration and restrict token access if they must be outside your workspace entirely.

**Low usage.** Choose **Refresh settings → PR-only mode** before your first refresh to skip pushes, commits and build endpoints. Leave refresh on Manual. Begin with a small list of authorised repos, read-only PR access and required metadata. Keep organisation search, network sharing, hooks, session discovery and AI off unless approved. Check your organisation’s retention and device policies before storing work information. The app has no telemetry. It does not certify compliance or encrypt your board at rest. Protect your browser profile and use an approved account and disk protection.

**Request budget.** Ordinary refreshes fetch the chosen repos, up to two in parallel. The first page costs four requests for GitHub or three for Bitbucket. Pull requests use at most two extra pages per repo. PR-only mode uses one first-page request per tracked repo. The last selection is cached for 60 seconds in memory, separately for the host and paired device. Partial refreshes show warnings and provider feed counts. A complete connection failure leaves the last displayed snapshot in this tab. If configured, GitHub adds two personal searches per org, each capped at three pages. Results are restricted to the catalog. These searches find open assignments and review requests even for quiet repos. Bitbucket has no equivalent organization-wide search in this version. Keep important Bitbucket repos in Watch or Brief.

**Limits.** Alerts are in-app snapshots. They can miss PRs between refreshes or beyond the fetched pages. A new watch can show existing open PRs. Personal review queues ignore the date filter. Other views cover up to seven days of activity, with browser-local dates. Each feed fetches up to 50 recent items, except PRs (150) and GitHub events (100). An older open PR can be missed on a high-volume repo. GitHub push events identify the pusher. A commit author may be different. The latest build on a repository may cover a different branch from the selected PR. The map combines equal display names. Check the provider before acting.

## Personal avatars

Select a contributor on Team pulse and choose **Edit avatar**. Use initials, an illustration or a permitted photo. The browser crops a JPG, PNG or WebP of up to 6 MB to 180 × 180 pixels locally. Choices stay in the current browser profile, keyed by display name. People with identical display names share an avatar. Restore default removes the override. Clearing site data also removes personal preferences and demo cards.

**Create avatar** supports local keyword previews. For AI design, set `BV_AVATAR_AI` to the matching API format listed below and supply the approved `BV_AI_URL`, `BV_AI_MODEL` and `BV_AI_KEY` settings below. Local Ollama needs no key. The avatar switch is independent of `BV_AI`, so you can keep repository grouping entirely local. Both integrations must match the endpoint format if both are enabled. Keep both off for zero AI requests.

**Generate with AI** makes one model request with a fixed illustration instruction and up to 240 characters you enter. Leave personal or internal details out. The app never attaches contributor names, images, tasks or repository metadata to an avatar request. The server validates the style, glasses and four colours and the browser draws the illustration from built-in shapes. Review the result before selecting **Use avatar**. Prompts are not written to the board or app logs. Provider retention and usage charges depend on your approved endpoint. Surprise me is always local.

## Optional Claude Code and Codex sessions

Both options are off by default. Enable only approved integrations on a machine you control.

1. Set `sessions.discover_files` to true in `config.json` to list recent local sessions. Branchview checks filenames and modification dates in the Claude Code projects directory and Codex sessions directory. It does not open transcript contents. A file alone gives only a **Recent** indicator. Codex .jsonl and .jsonl.zst names are supported. To show one client, set `sessions.providers` to `["claude"]` or `["codex"]`. Omitting it permits both.
2. For turn status, set `sessions.signals` to true. On macOS or Linux, run either command below to print a hook configuration. Review the absolute command path and merge the entries into the corresponding settings. Preserve existing hooks. This helper does not edit your settings.

```sh
python3 hook_config.py claude
python3 hook_config.py codex
```

Use [Claude Code hooks](https://code.claude.com/docs/en/hooks) in the approved Claude settings file or [Codex hooks](https://developers.openai.com/codex/hooks/) in the approved hooks.json. Reload your coding client and restart Branchview. The client supplies a JSON event on stdin that can include sensitive fields. The helper writes only the tool and UUID in the filename, plus status and time in the file. It makes no network requests. Remove the hook entries to stop recording events. Turning off display alone does not remove the hooks.

| Client event | Card indicator |
| --- | --- |
| UserPromptSubmit, PostToolUse | Running |
| PermissionRequest | Needs approval |
| Stop | Turn finished |
| Interrupt | Interrupted |
| SessionEnd | Ended |
| StopFailure (Claude Code) | Turn failed |

Status reflects the last event received at refresh. Some versions and client modes omit events. Two-hour-old running or waiting states prompt a manual check. Up to 100 sessions from the last 14 days appear. Old signal files remain locally until you remove them. A completed turn does not move the task. Use the copied resume command in the original project directory, or attach your own HTTPS cloud session link to a card. There is no cloud account crawler, remote terminal control or automatic permission approval.

## Optional phone access

Default operation listens only on the host loopback address. Use a trusted single-user machine. Other processes with loopback access can read the workspace. Use phone access only on a private network and device approved for this data. Do not forward ports or expose the service publicly.

1. Obtain a TLS certificate trusted by the phone with the host's private Wi-Fi IPv4 address as an IP subject alternative name. Use your organization's approved certificate process. Store the PEM certificate at `~/.branchview/wifi.pem` and its private key at `~/.branchview/wifi-key.pem`, or specify paths using `--cert` and `--key`. Keep the private key on the host. Do not bypass browser certificate warnings.
2. Start with your actual private IP in place of this example.

```sh
python3 branchview.py --lan 192.168.1.23
```

3. On the same Wi-Fi open the printed HTTPS URL on port 8766. Enter the eight-digit code from the terminal. It expires after five minutes, one success or five attempts. Restart for a new code. The paired browser gets access to the same private workspace, including editing tasks, using configured feeds and viewing session metadata. The phone cannot add repository names, test a model, send prompts to an API, trigger automatic model analysis or generate AI avatars. Restarting revokes the paired session.
4. Leave the host awake and the server running. Use Refresh on either device to see the other device's changes. Edits to different cards merge. If both devices changed the same card, choose which version to keep. A failed save leaves the edits in that tab. Retry or download a private JSON copy before closing. The backup includes notes and links. Keep this emergency JSON as a reference. For restorable backups use **Updates and backups**. A changed IP may need a new certificate.

## Local data

The host stores cards in `~/.branchview/board.json` and optional status files under `~/.branchview/signals`. They are plain local files. Use `BV_HOME` consistently for the server and hooks to choose a different private folder. Use separate browser profiles and data directories for separate organizations. Never save access tokens in card URLs. The demo stores cards only in browser local storage. API credentials do not belong in configuration files, notes, sample data or the browser.

## Grouping and company AI

Local grouping works without an account. The first matching keyword rule in `config.json` wins, followed by an issue key such as CHAT-184 in the title or branch. Branchview can connect builds and commits by a PR's head commit or non-default branch. Unmatched PRs stand alone. Other unmatched activity appears by repo.

### Try a grouping

1. Open **Team pulse → AI brief → Select PRs**, or **Regroup PRs** inside a feature. The date and source filters apply. Review the default selection of up to 20 recent PRs or choose up to 60. **Choose a set** replaces the selection with matching search results, your open reviews, watched repositories or favourites. Check the count outside your search before continuing. Selecting from a feature starts with up to 60 of its PRs.
2. Pick **Group manually** to combine the selection without a model. For assisted grouping, choose **Review input**. The demo can simulate a response locally. Its chat example separates seven interface PRs and three service PRs.
3. If you already use an approved chat, inspect and edit the numbered text, copy it into that chat and paste its JSON reply into Branchview. The batch ID must match. No chat login or session cookie is collected. Your chat service receives whatever you paste into it.
4. With an API on the host, choose **Inspect API request**. Review the provider, hostname, model, instructions and exact PR data. **Send to model** submits one request. The local host keeps up to four validated manual results for ten minutes in memory. A cached result never silently becomes a paid request.
5. Inspect the evidence, combine related features, separate unrelated PRs and edit names. You can undo a split or merge before applying. **Apply grouping** changes this snapshot. Undo is available for the latest change. It leaves provider data, assignments, notifications and tasks untouched.

**Remember these groups** is off by default. It saves one set of feature names and PR references in this browser, replacing the previous saved set. It does not save generated explanations. A group returns when all its PRs are present, eligible and tracked in the seven-day snapshot. **AI brief → Forget saved names** removes the saved set for future refreshes. Local storage may include company names or identifiers. Use a private browser profile.

### Configure an API

The guided setup runs in an interactive terminal. It validates settings locally, starts in manual mode and keeps avatar requests and description sharing off. On a later launch enter settings again or provide environment variables through your secret manager. The browser never needs a key. A chat subscription alone is not an API credential.

```sh
python3 branchview.py --connect-ai
```

For repeat runs, start in a fresh terminal. Clear any previous `BV_AI_KEY`, `BV_AVATAR_AI` and `BV_SEND_DESCRIPTIONS` before switching destinations. Supply `BV_AI`, a full approved `BV_AI_URL` and `BV_AI_MODEL` on the host. Hosted formats require a dedicated `BV_AI_KEY`. Use one approved destination for the instance. The examples below describe paths, not real accounts.

| BV_AI | Request format | Endpoint path |
| --- | --- | --- |
| openai | OpenAI Chat Completions with JSON mode | /v1/chat/completions |
| responses | OpenAI Responses with JSON mode | /v1/responses |
| azure | Azure OpenAI v1, deployment name as model | /openai/v1/chat/completions |
| anthropic | Anthropic Messages | /v1/messages |
| ollama | Local Ollama chat with JSON output | /api/chat |

Hosted requests require HTTPS. The app will not follow provider redirects or try another provider. A compatible gateway must accept the fields in `ai_gateway.py`. Use a model that supports the requested JSON format. For local Ollama use a trusted daemon such as `http://127.0.0.1:11434/api/chat` with an installed local model. Enable `OLLAMA_NO_CLOUD=1` on the daemon and restart it. Branchview restricts its own connection to numeric loopback and sends no API key to Ollama. It cannot verify how the daemon routes work.

`python3 branchview.py --doctor` checks configuration offline. `python3 branchview.py --test-ai` tests an environment-configured model using one fictional PR and exits. **Connections → Company AI → Test connection** runs the same test in a running host. A test may use paid API capacity. A successful result means the model returned one valid group for that sample. It does not establish accuracy for your project.

### Control data and cost

- The default is local grouping. With a configured API, `BV_AI_MODE=manual` is the default. Normal refresh sends no grouping request. Pairing a phone does not grant access to the model.
- Set `ai_repositories` in `config.json` to a list of eligible names, for example `["gh:example/ui"]`. An empty list excludes all. Omitting this field allows manual selection from all tracked repositories. Quiet and Hidden repos are excluded. **Connections → Company AI** shows eligibility.
- Manual API requests contain numbered repository aliases, row numbers, PR titles and status. Branches require selection. Descriptions require both `BV_SEND_DESCRIPTIONS=yes` and selection and are limited to 400 characters. The host strips common token patterns, email addresses and web links. Free text can still reveal sensitive details. Inspect it before sending. The app does not attach code, authors, board notes, session transcripts or photos.
- Set `BV_AI_MODE=refresh` only to opt into analysis on host refresh, including scheduled refreshes. All tracked repos must appear on an explicit `ai_repositories` list. This mode sends one batch for up to 120 recent activity records, including event kind and commit or build titles. It omits explicit branches and uses the same aliases and text filters. `BV_SEND_DESCRIPTIONS=yes` includes short PR descriptions automatically in this mode. There is no per-request preview. The host can reuse the last two matching analyses in memory. Larger batches, excluded repos, unavailable models and invalid results use local grouping.
- Optionally set `BV_AI_MAX_PER_HOUR` to a whole number from 0 to 9999 to cap outbound model attempts across tests, analysis and avatars. Zero pauses calls. Unset means there is no additional local cap. Previews and cache hits do not count. Attempts expire after one hour. The count resets when the host stops. Each process has its own counter, so a separate `--test-ai` invocation starts with a fresh window. Provider billing and token usage are separate from this request limit.
- A valid response must assign every selected item exactly once. If a snapshot changes, inspect a fresh preview. Requests that have already left the host cannot be recalled. A stale result is discarded. If a provider rejects a request, check its API format, model support, permissions and limits. Provider retention and network routing depend on your environment.

## References

- [GitHub repository events](https://docs.github.com/en/rest/activity/events), [pull requests](https://docs.github.com/en/rest/pulls/pulls) and [workflow runs](https://docs.github.com/en/rest/actions/workflow-runs)
- [Bitbucket Cloud authentication](https://developer.atlassian.com/cloud/bitbucket/rest/intro/), [commits](https://developer.atlassian.com/cloud/bitbucket/rest/api-group-commits/), [pull requests](https://developer.atlassian.com/cloud/bitbucket/rest/api-group-pullrequests/) and [pipelines](https://developer.atlassian.com/cloud/bitbucket/rest/api-group-pipelines/)
- [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create), [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create), [Azure OpenAI](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/latest), [Ollama chat](https://docs.ollama.com/api/chat) and [Ollama FAQ](https://docs.ollama.com/faq)
