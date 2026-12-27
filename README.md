# Branchview

**See what your team is building and what needs your attention today.**

Ten pull requests across two repositories might be one feature. Branchview puts them on one map with the people working on them, the builds behind them and the reviews waiting for you.

[Quick start](#quick-start) · [Copy setup prompt](#copy-paste-setup-prompt) · [Connect repositories](#connect-github-or-bitbucket) · [Company AI](docs/guide.md#grouping-and-company-ai) · [Updates and backups](#updating-branchview) · [User guide](docs/guide.md) · [MIT](LICENSE)

![Team pulse with six contributors and four features. Interactive chat groups ten pull requests across two repositories.](docs/team-pulse.jpg)

*The sample workspace uses fictional activity. Select Interactive chat to inspect the ten PRs behind it.*

## Quick start

### Run from source with hot reload

Use a local checkout containing `dev.py` and Python 3.10 or newer. No app bundle, build, Apple ID or OAuth registration is needed. From the project folder run

```sh
python3 dev.py
```

Open the [local setup wizard](http://127.0.0.1:18765/#setup). Leave Terminal running and press Ctrl+C to stop. CSS updates in place. Changes to JavaScript and HTML reload the page. Python changes restart the local server, which invalidates pending setup codes. Finish open edits or use the reload prompt. Never edit real credentials into source files.

Development uses port 18765 and a separate workspace at `~/.branchview-dev`. Set `BV_DEV_HOME` to an absolute directory to override it. Use that same directory on every run. The regular launcher on port 8765 uses a different workspace. For Bitbucket OAuth in development use the callback shown in the wizard’s provider settings on port 18765.

### Setup wizard

On the Mac hosting Branchview, open **Connections → Setup wizard**. The wizard works with one or both providers. Existing credentials are never prefilled.

1. Open **Bitbucket** and enter a workspace or repository URL, such as `https://bitbucket.org/team`. For an Atlassian API token, include the Atlassian email. Leave email blank for a workspace or repository access token. For **GitHub**, enter your personal profile (`https://github.com/username`), an organization (`https://github.com/team`) or one repository (`https://github.com/team/project`). Use a personal access token from the same account as the profile. See [where to create tokens](#where-to-create-tokens).
2. Choose **Test connections and continue**. The server checks the URL and fetches a repository list, or checks pull request access for an exact repository. The wizard reads all available pages for that profile, organization or workspace. Search and select up to 100 repositories per save. **Select new matches** skips repositories already added. Build permissions are checked when loading activity.
3. Choose **Save permanently** to save immediately, or **Generate terminal command** to copy an equivalent command into Terminal on the same Mac. Keep the server running. The generated command uses the full launcher path and a one-time code. It contains no provider token. Keep it private. The code expires five minutes after verification and stops working after use, cancellation or a server restart.
4. Later, open **Connections → Add repositories → Browse** and choose your saved owner or workspace. Branchview uses the stored credentials on the host. If the key is limited to specific repositories, grant access at the provider first. Choose **Add another connection** for a different account. If Bitbucket is already saved, fill out only GitHub. Only checked repositories receive new credentials. Repeating the same selection updates those credentials without duplicating repositories. Existing tasks and other connections stay in place. Manage hidden repositories and the 100 active tracking slots under **Repositories**.

Both choices use the local macOS login Keychain. After a laptop restart, start Branchview again in the same mode with the same macOS user and workspace. Saved connections reload automatically. There is no automatic login launch. Expired or revoked tokens need replacing. Rerun the wizard to replace a token, including the email for a Bitbucket API token. Use **Connections → provider → Use a read-only token → Disconnect** to remove a saved connection. Without an available Keychain, use the session-only provider form.

### Where to create tokens

Open **How do I get a token?** under the corresponding token field in the setup wizard. Each link opens a new tab. Keep the wizard open.

**GitHub**

1. [Create a fine-grained personal access token](https://github.com/settings/personal-access-tokens/new?name=Branchview&contents=read&pull_requests=read&actions=read). You can also go to GitHub **Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. Set an expiration, choose the **Resource owner**, then choose **Only select repositories** and select the repositories you need.
3. Check that **Contents**, **Pull requests** and **Actions** have read-only access. Choose **Generate token** and paste it into **Personal access token** in Branchview. Your organization may require [approval](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens).

**Bitbucket Cloud**

1. Open [Atlassian API tokens](https://id.atlassian.com/manage-profile/security/api-tokens) and choose **Create API token with scopes**.
2. Name it Branchview, set an expiry date and choose **Bitbucket**. Select the [read scopes](https://support.atlassian.com/bitbucket-cloud/docs/api-token-permissions/) `read:repository:bitbucket`, `read:pullrequest:bitbucket` and `read:pipeline:bitbucket`.
3. Review and choose **Create token**. [Atlassian shows the token only once](https://support.atlassian.com/bitbucket-cloud/docs/create-an-api-token/). Enter your Atlassian account email and paste the token into **API or access token** in the wizard.

### Run from Terminal on a Mac

From a source checkout with Python 3.10 or newer, use the background launcher for everyday use without file watching.

```sh
./branchview setup
```

**Already cloned?** Keep your existing folder. If it contains the launcher, run `./branchview` there. Otherwise follow [Updating Branchview](#updating-branchview). If an older copy is running in the Dock, quit it first.

The setup command opens the [wizard](http://127.0.0.1:8765/#setup). Close Terminal whenever you like. macOS supervises the server for this login session and relaunches it if it exits unexpectedly. It stops at logout or restart. There is no login item. **After a restart**, run this from the same source folder.

```sh
./branchview
```

| From the project folder | What it does |
| --- | --- |
| `./branchview` | Start if needed and open the dashboard |
| `./branchview setup` | Open the setup wizard again |
| `./branchview start` | Start without opening a browser |
| `./branchview status` | Check whether the server is running |
| `./branchview restart` | Restart the background job |
| `./branchview stop` | Stop the background job |
| `./branchview logs` | Show recent server messages |

If the status says **Running separately**, quit that Dock app or stop its foreground process with Ctrl+C before starting a background session. The launcher leaves other processes alone. It accepts an absolute `BV_HOME` for a custom workspace. For other exported `BV_*` settings, run `python3 branchview.py` in the foreground.

### Copy-paste setup prompt

Paste this into **Claude Code** or **OpenAI Codex** with local Terminal access on the Mac where you want Branchview to run. Enter credentials yourself in the dashboard.

```text
Set up Branchview on this Mac and start it for the current login session.
Use the existing local source checkout containing dev.py and setup_wizard.py.
Check Git and Python 3.10+ first. Follow this Mac’s IT policies. If a
required tool is missing, tell me what I need. Do not use sudo, disable
macOS protections, create a login item or change my shell profile.

Preserve local edits,
existing data and settings. Check port 8765 before starting. If an older
app or another service owns it, explain what to close and leave it alone.

From the checkout run ./branchview setup, then ./branchview status. Verify that
http://127.0.0.1:8765/ serves Branchview and open the dashboard if needed.
Show me the Setup wizard and let me enter a read-only token
myself. Never request or read a token, consumer secret or sign-in code,
put it in a command or file, or inspect my Keychain. Do not enable AI,
phone access or other optional integrations.

Tell me the exact commands for reopening after reboot, checking status
and stopping the server, using the actual installation path.
```

### Connect GitHub or Bitbucket

Open **Connections** at `http://127.0.0.1:8765/` on the host computer. Choose a provider.

- **GitHub** — Choose **Continue with GitHub**. Open the approval link, enter the code displayed by Branchview, check the account and permissions, and approve. Branchview uses a shared [device flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) registration. Public access is the default request. **Include private repositories** requests [repo scope](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps), which includes write access. Use a fine-grained read-only token below if you want to restrict permissions to particular repositories.
- **Bitbucket Cloud** — Create an [OAuth consumer](https://support.atlassian.com/bitbucket-cloud/docs/use-oauth-on-bitbucket-cloud/) in workspace settings with Account, Repositories, Pull requests and Pipelines read permissions. Set the callback to `http://127.0.0.1:8765/oauth/bitbucket/callback`. Enter the key and secret only in the local dashboard and approve in the same browser. If you cannot create a consumer, use a token below.

Return to Branchview, choose a workspace for Bitbucket, select up to 50 repositories per page and click **Connect and refresh**. This list controls Branchview’s feed requests. Provider permissions can be broader. Existing per-repository tokens take precedence.

Branchview saves OAuth credentials in the local login Keychain on macOS and uses memory on other systems. It renews expiring credentials when possible. **Disconnect** removes the local sign-in and keeps the repository list. Revoke the grant in provider settings to remove authorization there.

**Optional MCP workflow.** Expand **Use MCP with an external assistant** to copy a review prompt for a compatible MCP client. Check repository names before sharing. The client needs its own provider connection. Branchview does not pass it credentials or run an MCP server.

#### Use a read-only token

For an Atlassian API token with email, use the [setup wizard](#setup-wizard). For a GitHub personal access token or Bitbucket repository or workspace access token, expand **Use a read-only token** and enter the URL and token.

| Choose | URL to paste | Read permissions |
| --- | --- | --- |
| **Connect GitHub** | `https://github.com/owner/repo` | Pull requests, Contents and Actions |
| **Connect Bitbucket** | `https://bitbucket.org/team/repo` or `https://bitbucket.org/team` | Repositories, pull requests and pipelines |

Paste the token in the masked field, leave **Remember connection** checked and click **Connect and refresh**. Saved profile and workspace URLs open the full repository picker. Session-only Bitbucket workspace imports include up to 25 recent repositories. For public repositories without a token, use **Add repositories**.

On macOS, the Python server can save connections in your local login Keychain. No Apple Account is required. Use the same Mac user and workspace after restart. You may need to approve Keychain access after switching builds or Python versions. Choose **Change token** if access expires, or **Disconnect** to forget a credential. If Keychain is unavailable, session-only tokens expire from memory when the server exits. Keep tokens out of chat, terminal commands and repository files.

### Other ways to run

- **Foreground or other platforms** — From the extracted source folder run `python3 branchview.py` (Windows users can use `py branchview.py`). Keep Terminal open and press Ctrl+C to stop. Add `--no-browser` to skip opening a tab.
- **Demo** — Open `dist/index.html` in a browser to explore fictional activity. The demo uses separate browser storage and makes no provider requests.

## My work

1. Click **Add a card** in any list. Set a title such as **Mobile release**.
2. Name a checklist **QA** and paste one point per line. Add another checklist for **Launch**. Select **Save card** to save all points, including text still in the item boxes.
3. Tick items on the board. Each checklist has its own progress bar. **Hide done** keeps unfinished points visible. Finishing a checklist leaves the card in its current list.
4. Click an item to edit it in place. Use **Add item** or the × next to an item to add or remove steps. Choose P1 through P5 on a card and turn on **Auto-sort by priority** to put P1 first in each list.
5. Use **Lists** to add, reorder or rename custom columns. Drag cards into position or change the list in the card editor. Open a card to duplicate or archive it. **Archive → Restore** brings it back.

Card data is saved in the workspace. Empty lists and list order are browser preferences included in the browser export. The four standard lists remain available. Custom lists count as in progress for standup summaries.

## A first morning with Branchview

1. **Choose your repos.** [Connect a provider](#connect-github-or-bitbucket) or add public repository URLs under **Connections → Add repositories**.
2. **Cut down the noise.** Watch the UI repo you maintain, pick Brief only for the API team and hide experimental repos. Watch and Brief share 100 tracking slots. [Import a larger inventory](docs/guide.md#keep-500-repositories-manageable) without cloning the code.
3. **Refresh when ready.** Opening My work only loads local data. Team pulse and Reviews load PRs on first use. Regular and scheduled refreshes are PR-only. Choose **Full refresh** in the top bar, **Refresh settings** or **Builds** for a single update that also loads commits, pushes and builds. Pick Today, Yesterday, Yesterday 6 PM to now or Last 7 days in your device’s time zone. Manual is the default. Choose 10, 30 or 60 minutes for scheduled updates while your tab is visible. Open **Team pulse** to see features, contributors and failed builds.
4. **Plan your day.** Find assigned reviews under **Reviews → For me**. Add a PR to **My work**, set a due date and move it between To do, In progress, On hold and Done. Use checklists to break a task into steps. Draft a standup update from the board.

The [reading list](docs/guide.md#a-daily-routine) keeps articles and HackerTube links nearby. On Mac, open **Connections → Phone access** for [one-time iPhone setup](docs/guide.md#mac-and-iphone). Choose **Start phone access**, scan the QR code on trusted Wi-Fi and enter the code displayed on your Mac.

## Briefings and standups

On the host computer, choose **Team pulse → Generate briefing** for the past 24 hours or **Work map → Smart map** for the selected dates and filters. Briefings default to **Local draft**, which groups activity in your browser. Selecting ChatGPT, Claude or a configured API for either feature sends up to 100 eligible events to that provider when you generate. Personal AI briefings may also include recently completed card titles. Smart map suggests feature names and possible dependencies. Choose **Original names** to undo the display change.

Daily briefing and standup default to **My activity**. Each remembers its last scope in this browser. Select **Choose my names** to include additional contributor names. **Team activity** covers tracked repositories. **Custom** filters by people and repositories. Both exclude personal cards.

Under **My work → Standup → Generate with AI**, **Generate standup** always uses your own activity and cards. **Generate team standup** uses team activity. Select **Custom** to show **Generate custom standup**. **Schedule standup** lets you select days, host time and a provider. Scheduling starts off. The latest scheduled draft is available in the same panel for editing and copying.

Each local workspace has one schedule. The host service must run, even if the browser is closed. A missed run catches up later on the same selected day. Saving a schedule captures the selected scope, repositories and filters. Save again to change them. My activity also includes up to 60 active or recently completed cards plus three next tasks. Existing board-only schedules keep their behavior until saved again. AI schedules send minimized titles, statuses and priorities to the selected provider. Local schedules run without a model. The latest scheduled draft and settings are stored in the private workspace in `standups.json`. Nothing is posted to teammates.

## How grouping works

Branchview first looks for configured feature keywords and issue keys in PR titles and branch names. You can also group PRs by hand. For example, `CHAT-184` can connect a chat widget in the frontend with its streaming endpoint in another repo.

Open **Ask AI → Continue with ChatGPT** on the computer running Branchview. Approve plan usage in your browser. Type a question or choose **Cards** or **PRs** to insert titles for review. The draft and up to five recent exchanges go to the selected model when you press **Send**. Chat history stays in that tab until you reload or start a new chat.

To group PRs, open **Search → AI brief → Select PRs**, review your selection, choose **Preview with ChatGPT** and inspect the data before sending. Branchview uses the first model listed for your connection and never switches to a paid API automatically. Check **Manage usage** for availability. **Sign out** removes local tokens and attempts to revoke the connection. No coding CLI is involved.

For a source installation, install the optional sign-in dependencies with `python3 -m pip install -r requirements-chatgpt.txt` in the environment running Branchview. On macOS, credentials stay in the login Keychain. On other POSIX systems the server uses an owner-only file in the private data directory. Keep that directory private and outside version control.

### Connect Claude

On the host, open **Ask AI → Connect Claude** or **Connections → Connect Claude**. Create a [Claude developer API key](https://platform.claude.com/keys/api-keys) scoped to one workspace. Paste it into the masked field and choose **Verify and save**. The host checks available models without sending a prompt. Leave the model blank to prefer an available Sonnet model, or enter an exact model ID. API usage is billed separately from Claude subscriptions.

The key stays in macOS Keychain or a private file on other supported POSIX hosts. Choose **Claude** in chat or **Claude API** for briefings, Smart map and standups. Use **Preview with Claude** to inspect selected PRs before grouping them. Choose **Manage Claude → Disconnect** to remove the local key. Revoke it in the Claude Console to disable it everywhere. After replacing a key, review and save any Claude schedule again.

**Copy for Claude** still works without an API key. For a separate company API, start the guided setup from the project directory.

```sh
python3 branchview.py --connect-ai
```

Choose OpenAI Chat Completions or Responses, Azure OpenAI, Anthropic Messages or local Ollama. The guided setup keeps the key in memory for that run. Test with a fictional PR under **Connections → Company AI**. Review the exact input before sending selected PRs. Hosted requests may incur charges.

AI is optional. See [repository permissions, data sharing and request limits](docs/guide.md#control-data-and-cost) before enabling automatic analysis.

## Updating Branchview

Version **0.5.6** stores your board and repository settings in `~/.branchview` by default. If you use `BV_HOME`, keep the same absolute path. Browser preferences, avatars and saved groups have a separate export.

1. Save pending edits. In **Connections → Updates and backups**, create a workspace ZIP and download the browser backup on each device. Keep these unencrypted files private.
2. Stop the background job with `./branchview stop`, quit the Dock app or press Ctrl+C in a foreground Terminal. Check `git status` before updating. Preserve any edits. For a checkout tracking main, use `git pull --ff-only` instead. For a ZIP, extract separately. Then check the workspace.

   ```sh
   python3 branchview.py --doctor
   ```

3. Check the reported workspace, card count and repository count. Start with `./branchview` on macOS or `python3 branchview.py` elsewhere, reload your tabs and verify the board before removing the previous version.

On a version change, Branchview verifies a backup of existing workspace data before recording the new version. If your previous installation stored settings beside the code, follow the [v3 or v4 migration instructions](docs/guide.md#first-upgrade-from-v3-or-v4) first. See [backup and recovery](docs/guide.md#backup-and-recovery) to restore into a separate directory.

## Contributing

Use fictional data in tests and screenshots. Keep credentials, company data and personal workspaces out of commits. Review the [UI and release checklist](agents.html) in a browser before submitting interface changes.

```sh
python3 -m unittest -v
node --test test_client.cjs test_portability.cjs
```

Node.js runs the client tests. OpenSSL enables the TLS fixtures. The tests use temporary files and local servers without provider accounts.

## Editing the interface

Branchview ships the compiled dashboard. Running it requires no Node installation or CDN. To change its styles, use Node 24 and npm from the repository root.

```sh
cd ui
npm ci
npm run build
```

For live styling changes, run `npm run watch` in `ui` alongside the development server. Edit `ui/src` and include the rebuilt `dist/style.css` with your changes.

The dashboard uses Tailwind CSS v4 and [shadcn Sera preset b3cVu5qfKS](https://ui.shadcn.com/create?preset=b3cVu5qfKS). During the build, `recipes.tsx` renders shadcn components and applies their Tailwind classes to Branchview’s native controls. The board, activity map and responsive layout have custom CSS. The browser runs the existing JavaScript without React.

## License

The UI includes [shadcn](dist/shadcn-license.txt) and [Geist](dist/Geist-license.txt).


Branchview code is available under the [MIT License](LICENSE). Interface icons use [Lucide](dist/Lucide-license.txt). Inter is bundled under the [SIL Open Font License](dist/Inter-license.txt). GitHub and Bitbucket names and marks belong to their respective owners. No affiliation is implied.
