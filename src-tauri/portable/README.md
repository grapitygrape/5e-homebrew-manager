# 5e Homebrew Manager (portable)

Run `homebrew-manager.exe`. Nothing to install.

| Path | What it is |
| --- | --- |
| `portable` | Empty file that makes this a portable copy. Keep it: without it, the app keeps its settings in `%APPDATA%\5e Homebrew Manager` instead. |
| `data\` | Everything this copy saves: settings (`hbm-config.json`), fonts, deploy scripts, content and browser data. Copy the whole folder to move your setup. Each subfolder's README says what goes in it. |
| `repos\`, `site\` | Where Setup puts the source repos and the built site by default. Yours, like `data\`. |
| `data\.env.example` | Copy it to `data\.env` and fill in the tokens your deploy scripts need. |
| `guides\`, `deploy-modules\`, `customizer\`, `foundry-homebrew-bridge\` | Part of the app (including the bundled Reskin package and supported site version). A new version's zip replaces them, so don't edit them. |

The first run opens Setup with empty settings.

The app checks for a new version at launch and each midnight. When one is
out it downloads it, and a card at the bottom of the sidebar offers
**Restart to update**. That replaces the app's files and leaves `data\`,
`repos\`, `site\` and `portable` alone. To update by hand instead, unzip the
new version and move those folders into it.

Fonts can't ship with the app. Put your own personal copies in
`data\fonts\`; its README lists the file names. Until then the app uses
Nodesto Caps Condensed.
