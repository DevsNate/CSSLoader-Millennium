## What's changed

- Steam can reload without waiting for CSS Loader to read theme files. Saved styles are ready when Steam starts.
- Fixed themes failing to appear in new windows after a fresh install or cache reset. The first window may briefly show Steam's default styling.
- CSS Loader now reconnects when it loses contact with a page. Store and Community pages keep their current styles if a theme update fails, and CSS Loader tries again on the next update.
- Theme searches now handle special characters correctly. **Load More** keeps your filters and sign-in, and older searches can no longer overwrite newer results.

## Install or update

1. Install [Millennium](https://steambrew.app/) with Starlight support if you haven't already.
2. Download `css-loader.star` from **Assets** and copy it to `Steam/millennium/plugins/`, replacing the previous file if prompted.
3. Restart Steam and make sure **CSS Loader** is enabled in Millennium's plugin settings.

Open **CSS Loader** in Millennium's desktop sidebar to manage themes. Installed themes also work in Big Picture without Plugins Hub.

In Big Picture, use [Plugins Hub](https://github.com/DevsNate/PluginsHub-Millennium) to open the panel from Quick Access.
