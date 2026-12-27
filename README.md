# Branchview

**See what your team is building and what needs your attention today.**

Ten pull requests across two repositories might be one feature. Branchview puts them on one map with the people working on them, the builds behind them and the reviews waiting for you.

[Quick start](#quick-start) · [Copy setup prompt](#copy-paste-setup-prompt) · [Connect repositories](#connect-github-or-bitbucket) · [Company AI](docs/guide.md#grouping-and-company-ai) · [Updates and backups](#updating-branchview) · [User guide](docs/guide.md) · [MIT](LICENSE)

![Team pulse with six contributors and four features. Interactive chat groups ten pull requests across two repositories.](docs/team-pulse.jpg)

*The sample workspace uses fictional activity. Select Interactive chat to inspect the ten PRs behind it.*

## Quick start

### Run from Terminal on a Mac

You need Git and Python 3.10 or newer. Branchview uses the Python standard library. Check with `python3 --version`. On a managed Mac, use your organization’s approved tools and policies.

For a fresh installation, paste this into Terminal. It uses the 0.5.5 preview so the launcher is available even before the changes reach the default branch.

```sh
git clone --branch v0.5.5-macos.1 https://github.com/akhirai560/branchview.git "$HOME/branchview" &&
cd "$HOME/branchview" &&
./branchview
```

**Already cloned?** Keep your existing folder. If it contains the launcher, run `./branchview` there. Otherwise follow [Updating Branchview](#updating-branchview). If an older copy is running in the Dock, quit it first.

The command opens [My work](http://127.0.0.1:8765/). Close Terminal whenever you like. macOS supervises the server for this login session and relaunches it if it exits unexpectedly. It stops at logout or restart. There is no login item. **After a restart**, run this from any folder if you used the location above.

```sh
~/branchview/branchview
```

| From the project folder | What it does |
| --- | --- |
| `./branchview` | Start if needed and open the dashboard |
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
Use https://github.com/akhirai560/branchview.git at tag v0.5.5-macos.1.
Check Git and Python 3.10+ first. Follow this Mac’s IT policies. If a
required tool is missing, tell me what I need. Do not use sudo, disable
macOS protections, create a login item or change my shell profile.

Reuse my existing checkout if it has the launcher. Otherwise clone the
tag into ~/branchview or a new unused folder. Preserve local edits,
existing data and settings. Check port 8765 before starting. If an older
app or another service owns it, explain what to close and leave it alone.

From the checkout run ./branchview, then ./branchview status. Verify that
http://127.0.0.1:8765/ serves Branchview and open the dashboard if needed.
Show me Connections and let me complete OAuth or enter a read-only token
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

Return to Branchview, choose a workspace for Bitbucket, select up to 25 repositories per page and click **Connect and refresh**. This list controls Branchview’s feed requests. Provider permissions can be broader. Existing per-repository tokens take precedence.

Branchview saves OAuth credentials in the local login Keychain on macOS and uses memory on other systems. It renews expiring credentials when possible. **Disconnect** removes the local sign-in and keeps the repository list. Revoke the grant in provider settings to remove authorization there.

**Optional MCP workflow.** Expand **Use MCP with an external assistant** to copy a review prompt for a compatible MCP client. Check repository names before sharing. The client needs its own provider connection. Branchview does not pass it credentials or run an MCP server.

#### Use a read-only token

Expand **Use a read-only token** and enter the URL and token for the intended repository.

| Choose | URL to paste | Read permissions |
| --- | --- | --- |
| **Connect GitHub** | `https://github.com/owner/repo` | Pull requests, Contents and Actions |
| **Connect Bitbucket** | `https://bitbucket.org/team/repo` or `https://bitbucket.org/team` | Repositories, pull requests and pipelines |

Paste the token in the masked field, leave **Remember connection** checked and click **Connect and refresh**. Bitbucket workspace URLs import up to 25 recent repositories. For public repositories without a token, use **Add repositories**.

On macOS, the app and Python server can save connections in your local login Keychain. No Apple Account is required. Use the same Mac user and workspace after restart. You may need to approve Keychain access after switching builds or Python versions. Choose **Change token** if access expires, or **Disconnect** to forget a credential. If Keychain is unavailable, session-only tokens expire from memory when the server exits. Keep tokens out of chat, terminal commands and repository files.

### Other ways to run

- **Apple silicon Mac** — [Download the macOS preview](https://github.com/akhirai560/branchview/releases/tag/v0.5.5-macos.1) for macOS 13 or later. Drag Branchview into Applications. Python is included. Launch from the Dock or run `/Applications/Branchview.app/Contents/Resources/branchview` in Terminal. The preview is ad hoc signed and unnotarized, so macOS may block it. [Build instructions](macos/README.md).
- **Foreground or other platforms** — From the extracted source folder run `python3 branchview.py` (Windows users can use `py branchview.py`). Keep Terminal open and press Ctrl+C to stop. Add `--no-browser` to skip opening a tab.
- **Demo** — Open `dist/index.html` in a browser to explore fictional activity. The demo uses separate browser storage and makes no provider requests.

## A first morning with Branchview

1. **Choose your repos.** [Connect a provider](#connect-github-or-bitbucket) or add public repository URLs under **Connections → Add repositories**.
2. **Cut down the noise.** Watch the UI repo you maintain, pick Brief only for the API team and hide experimental repos. Watch and Brief share 25 tracking slots. [Import a larger inventory](docs/guide.md#keep-500-repositories-manageable) without cloning the code.
3. **Refresh when ready.** Manual is the default. Choose 10, 30 or 60 minutes for scheduled updates while your tab is visible. Open **Team pulse** to see features, contributors and failed builds.
4. **Plan your day.** Find assigned reviews under **Reviews → For me**. Add a PR to **My work**, set a due date and move it between To do, In progress, Needs me and Done. Choose **Add subcard** to break a task into smaller cards, or paste one title per line under **Add subcards** in the editor. Draft a standup update from the board.

[Claude Code and Codex](docs/guide.md#optional-claude-code-and-codex-sessions) can add session status to cards without reading transcripts. The [reading list](docs/guide.md#a-daily-routine) keeps articles and HackerTube links nearby. [Phone access](docs/guide.md#optional-phone-access) is optional and requires trusted Wi-Fi, TLS and a one-time pairing code.

## How grouping works

Branchview first looks for configured feature keywords and issue keys in PR titles and branch names. You can also group PRs by hand. For example, `CHAT-184` can connect a chat widget in the frontend with its streaming endpoint in another repo.

For an AI-assisted brief, use an approved chat through copy and paste, or start the guided API setup from the project directory.

```sh
python3 branchview.py --connect-ai
```

Choose OpenAI Chat Completions or Responses, Azure OpenAI, Anthropic Messages or local Ollama. The guided setup keeps the key in memory for that run. Test with a fictional PR under **Connections → Company AI**. Review the exact input before sending selected PRs. Hosted requests may incur charges.

AI is optional. See [repository permissions, data sharing and request limits](docs/guide.md#control-data-and-cost) before enabling automatic analysis.

## Updating Branchview

Version **0.5.5** stores your board and repository settings in `~/.branchview` by default. If you use `BV_HOME`, keep the same absolute path. Browser preferences, avatars and saved groups have a separate export.

1. Save pending edits. In **Connections → Updates and backups**, create a workspace ZIP and download the browser backup on each device. Keep these unencrypted files private.
2. Stop the background job with `./branchview stop`, quit the Dock app or press Ctrl+C in a foreground Terminal. Check `git status` before updating. Preserve any edits. For the pinned preview, run `git fetch --tags` then `git switch --detach v0.5.5-macos.1` in a clean checkout, substituting a newer release tag when available. For a checkout tracking main, use `git pull --ff-only` instead. For a ZIP, extract separately. Then check the workspace.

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

## License

Branchview code is available under the [MIT License](LICENSE). Interface icons use [Lucide](dist/Lucide-license.txt). Inter is bundled under the [SIL Open Font License](dist/Inter-license.txt). GitHub and Bitbucket names and marks belong to their respective owners. No affiliation is implied.
