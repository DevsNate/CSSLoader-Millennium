DeckThemes' CSS Loader, running natively in Steam on Windows through [Millennium](https://steambrew.app). Based on [SDH-CssLoader](https://github.com/DeckThemes/SDH-CssLoader) 2.1.3.

## CSS Loader 1.2.1

- Store searches preserve special characters, filters and sign-in across pages. Late replies no longer replace newer results.
- Steam can reload without waiting for a file request from CSS Loader. The plugin keeps the previous startup styles in local storage.
- On a fresh install or after clearing the cache, new windows receive styles as soon as the frontend can supply them. The first window may briefly show Steam's default appearance.
- CSS Loader can reconnect to a page after losing its session and retry a failed setup.
- Store and Community pages keep their working styles if a replacement fails to register. CSS Loader retries on the next theme update and recognizes the first stylesheet ID that Millennium assigns.

## Install

1. Download `css-loader.star` below.
2. Put it in `Steam\millennium\plugins\`, replacing the old one.
3. Restart Steam and enable CSS Loader in Millennium's plugin settings.

## Requirements

- A Starlight-capable Millennium.
- In Big Picture, the panel is reached through the [Plugins Hub](https://github.com/DevsNate/PluginsHub-Millennium) plugin. On the desktop, it's in Millennium's sidebar.

Tested on Windows with Steam build 1797451042 and a local build of Millennium 3.8.0.
