Branchview 0.5.5 • Apple silicon • macOS 13 or later

Drag Branchview into Applications, eject this disk, then launch Branchview.
It opens http://127.0.0.1:8765 in your default browser. Click its Dock icon to
reopen the dashboard. Quit Branchview in the Dock to stop the local server.
Your data stays in ~/.branchview by default. Back up before upgrading.

This preview is ad hoc signed and has no Apple notarization. macOS may
block it. Check the download against the SHA-256 published on GitHub.
Source and support: https://github.com/akhirai560/branchview

Choose Connections → Connect GitHub or Connect Bitbucket.
Leave Remember connection checked to save your token in macOS Keychain.
Use Change token to replace an expired token or Disconnect to forget it.

To run in the background from Terminal after installation, use
/Applications/Branchview.app/Contents/Resources/branchview
Add "status" or "stop" after the command to manage the session.
Quit any Dock instance before switching to background mode.
