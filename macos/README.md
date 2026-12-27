# Building the Apple silicon preview

Use an Apple silicon Mac with Xcode Command Line Tools and a clean checkout.
The preview targets macOS 13 and later. It bundles Python and starts the
existing localhost server with the default browser. Quit from the Dock
to stop it. The launcher has no access to your GitHub login by default.

With uv installed, run these commands from the repository root.

```sh
uv venv --python 3.12 .venv
source .venv/bin/activate
uv pip install -r requirements-chatgpt.txt
uv pip install pyinstaller==6.22.3 pyinstaller-hooks-contrib==2026.11
bash macos/build.sh
```

The final line gives the DMG path. The script uses ad hoc signing for
testing. It does not use an Apple Developer ID or submit for notarization.
Before publishing, mount the disk, copy the app out, verify the signature
with `codesign --verify --deep --strict Branchview.app` and launch it
with a temporary BV_HOME. Confirm the dashboard opens, then quit and check
that the server no longer listens on port 8765.
