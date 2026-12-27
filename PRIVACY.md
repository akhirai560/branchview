# Branchview privacy policy

This notice covers the Branchview 0.5.5 local dashboard distributed by [akhirai560](https://github.com/akhirai560/branchview).

## Repository access

Branchview connects from your computer to GitHub or Bitbucket Cloud to sign you in, list accessible repositories and display activity. The provider receives network and authentication information and the identifiers needed to answer your requests. Branchview reads account and contributor information, pull requests, reviews, branch names, commit metadata and build results. The dashboard processes these records locally. It does not send your workspace to a Branchview-hosted analytics service.

GitHub private repository OAuth access includes write permissions. Branchview uses the connection to read activity. A fine-grained read-only token can limit access. Selecting repositories in Branchview limits feed requests without narrowing the provider grant.

## Storage and removal

Branchview keeps dashboard settings, tracked repositories, personal tasks and related workspace data on your computer. Browser storage can include preferences, avatars and saved groups. The local server keeps activity in memory. On macOS, OAuth and remembered token credentials use the login Keychain. Session-only credentials stay in server memory until you quit.

Use Connections to disconnect saved accounts and revoke grants separately with the provider. Disconnecting leaves the local workspace intact. To remove local data, stop Branchview, remove the dedicated workspace (by default `~/.branchview`), clear browser site data, and remove any logs, exports and backups you no longer need. Exports and backups are unencrypted. Local files persist until removed or replaced.

## Optional features

- Model requests go to the endpoint you configure. Depending on settings they can include pull request titles, status, branches, description excerpts, commit or build titles, or an avatar prompt. Review content before sharing. Automatic analysis can send data on scheduled refreshes.
- Paired devices can view workspace information and edit tasks over your network. Pair only trusted devices.
- Local session discovery uses filenames and modification times. Optional hooks record tool and session identifiers, status and time. Remove the hooks to stop recording.
- If you copy a prompt to an external assistant, its operator and connected services may process the text you share.

GitHub, Bitbucket, model providers and external tools apply their own policies to information they receive. GitHub also handles Marketplace account and subscription information under its [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Questions

Contact the maintainer through [Branchview support](https://github.com/akhirai560/branchview/issues). Issues are public. Do not include credentials, private repository details or personal data.
