DeckThemes' CSS Loader, running natively in Steam on Windows through [Millennium](https://steambrew.app). Based on [SDH-CssLoader](https://github.com/DeckThemes/SDH-CssLoader) 2.1.3.

## What's new in 1.1

- **Themes work on Steam's December 2026 update.** Steam renamed nearly every class in its interface, so existing themes stopped matching anything, most visibly in Big Picture. CSS Loader now translates themes to the new names as it loads them, using [Millennium's class map](https://github.com/SteamClientHomebrew/Millennium/tree/main/src/class_maps). Themes need no changes. Classes the map doesn't cover yet stay unstyled until it's updated.
- **SteamVR.** The VR dashboard now gets your Big Picture themes, like it did with the old desktop CSS Loader.
- **Fixed** first-paint styling, the store's tabs and the settings page on Steam's new build.

## Install

1. Download `css-loader.star` below.
2. Put it in `Steam\millennium\plugins\`, replacing the old one.
3. Restart Steam and enable CSS Loader in Millennium's plugin settings.

## Requirements

- A Starlight-capable Millennium.
- In Big Picture, the panel is reached through the [Plugins Hub](https://github.com/DevsNate/PluginsHub-Millennium) plugin. On the desktop, it's in Millennium's sidebar.
