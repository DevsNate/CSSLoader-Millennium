DeckThemes' CSS Loader, running natively in Steam on Windows through [Millennium](https://steambrew.app). Based on [SDH-CssLoader](https://github.com/DeckThemes/SDH-CssLoader) 2.1.3.

## What's new in 1.2

- **More of your themes work on Steam's new build.** CSS Loader now adds its own entries to Millennium's class map: 96 class names Millennium's map doesn't cover yet, found by matching Steam's code before and after the December 2026 update. In Big Picture, theme styles reach more of the interface again, such as the What's New cards on the home screen. Themes need no changes.
- **Fixed** one entry in Millennium's map that pointed theme rules at the wrong element.
- Classes Steam renamed before this update, or removed, still can't be translated. Those themes need an update from their authors.

## Install

1. Download `css-loader.star` below.
2. Put it in `Steam\millennium\plugins\`, replacing the old one.
3. Restart Steam and enable CSS Loader in Millennium's plugin settings.

## Requirements

- A Starlight-capable Millennium.
- In Big Picture, the panel is reached through the [Plugins Hub](https://github.com/DevsNate/PluginsHub-Millennium) plugin. On the desktop, it's in Millennium's sidebar.
