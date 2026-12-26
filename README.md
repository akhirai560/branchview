# Branchview

**See what your team is building and what needs your attention today.**

Ten pull requests across two repositories might be one feature. Branchview puts them on one map with the people working on them, the builds behind them and the reviews waiting for you.

[Quick start](#quick-start) · [Connect repositories](docs/guide.md#connect-a-repository) · [Company AI](docs/guide.md#grouping-and-company-ai) · [Updates and backups](#updating-branchview) · [User guide](docs/guide.md) · [MIT](LICENSE)

![Team pulse with six contributors and four features. Interactive chat groups ten pull requests across two repositories.](docs/team-pulse.jpg)

*The sample workspace uses fictional activity. Select Interactive chat to inspect the ten PRs behind it.*

## Quick start

**Apple silicon Mac** — [Download the macOS preview](https://github.com/akhirai560/branchview/releases/tag/v0.5.3-macos.1) for macOS 13 or later. Drag Branchview into Applications and open it. Python is included. Quit from the Dock to stop the server. This preview is ad hoc signed and unnotarized, so macOS may block it. [Build instructions](macos/README.md).

Branchview runs on your computer with Python 3.10 or later and a modern browser. It uses the Python standard library. No package installation, cloud account or API key is required to start.

```sh
git clone https://github.com/akhirai560/branchview.git
cd branchview
python3 branchview.py
```

If you downloaded a ZIP, extract it and run the last command from the folder containing `branchview.py`.

The app opens **My work** at [127.0.0.1:8765](http://127.0.0.1:8765/). Leave the terminal running and press Ctrl+C to stop. Use `--no-browser` to start without opening a tab.

**Want to explore first?** Open `dist/index.html` directly in a browser. The demo includes 500 fictional repos, 25 active examples and a populated board. It uses separate browser storage and makes no provider requests.

## A first morning with Branchview

1. **Choose your repos.** For Bitbucket Cloud, open **Connections → Connect Bitbucket**, enter your repository or workspace URL and a read-only token, then choose **Connect and refresh**. In the Mac app, leave **Remember connection** checked to store the token in macOS Keychain and refresh tracked activity on launch. For GitHub, paste a URL in **Connections → Add repositories**. Configure [read access](docs/guide.md#connect-a-repository) on the host for private repos.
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

Version **0.5.3** stores your board and repository settings in `~/.branchview` by default. If you use `BV_HOME`, keep the same absolute path. Browser preferences, avatars and saved groups have a separate export.

1. Save pending edits. In **Connections → Updates and backups**, create a workspace ZIP and download the browser backup on each device. Keep these unencrypted files private.
2. Stop the host. For a clean Git checkout, run the following commands from the project folder. For a ZIP installation, extract the new release separately and skip the Git command.

   ```sh
   git pull --ff-only
   python3 branchview.py --doctor
   ```

3. Check the reported workspace, card count and repository count. Start with `python3 branchview.py`, reload your tabs and verify the board before removing the previous version.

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
