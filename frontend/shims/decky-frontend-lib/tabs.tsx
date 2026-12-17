// Millennium: the SDK's Tabs waits for window.DeckyPluginLoader, which only exists
// when Decky runs, and shows a spinner forever without it. Steam's own component
// is found by its source instead.
import { DialogButton, Focusable, findModuleByExport, findModuleExport } from 'millennium';
import { createElement, useState, type FC, type ReactNode } from 'react';

interface Tab {
  id: string;
  title: string;
  content: ReactNode;
}

interface TabsProps {
  tabs: Tab[];
  activeTab: string;
  onShowTab: (tab: string) => void;
  autoFocusContents?: boolean;
}

const isTabHeader = (value: unknown) => {
  if (typeof value !== 'function') return false;
  const source = Function.prototype.toString.call(value);
  return source.includes('onShowTab') && source.includes('showGlyphs');
};

const REACT_MEMO = Symbol.for('react.memo');

// Steam's gamepad Tabs starts by reading these props. On Steam's module build
// Millennium returns a whole code chunk as one module, with hundreds of other
// memo components, so the component is matched by its own source.
const TABS_SOURCE = /^function[\s\w$]*\([\w$]+\)\{(?:let|const|var)\{activeTab:[\w$]+,autoFocusContents:[\w$]+,[^}]*\btabs:[\w$]+,[^}]*\bonShowTab:[\w$]+/;

const sourceOf = (value: unknown) => {
  try {
    return typeof value === 'function' ? Function.prototype.toString.call(value) : '';
  } catch {
    return '';
  }
};

// The component itself, or a memo of it.
const isSteamTabs = (value: any) => {
  if (typeof value === 'function') return TABS_SOURCE.test(sourceOf(value));
  return value?.$$typeof === REACT_MEMO && TABS_SOURCE.test(sourceOf(value.type));
};

let steamTabs: FC<TabsProps> | null | undefined;

function findSteamTabs() {
  if (steamTabs !== undefined) return steamTabs;
  try {
    let found = findModuleExport((value: unknown) => isSteamTabs(value));
    if (!found) {
      // Older builds: the memo next to the tab header, if its source is Tabs'.
      const module = findModuleByExport((value: unknown) => isTabHeader(value));
      found = module && Object.values(module).find((value: any) => value?.$$typeof === REACT_MEMO
        && /\bactiveTab\b/.test(sourceOf(value.type)) && /\bonShowTab\b/.test(sourceOf(value.type)));
    }
    steamTabs = (found as FC<TabsProps> | undefined) ?? null;
  } catch (error) {
    console.error('[CSS Loader] Could not find the tabs component', error);
    steamTabs = null;
  }
  if (!steamTabs) console.warn('[CSS Loader] Using the plain tab row.');
  return steamTabs;
}

// Keeps the store usable if a Steam update moves the component.
const PlainTabs: FC<TabsProps> = ({ tabs, activeTab, onShowTab }) => {
  const [fallback] = useState(tabs[0]?.id);
  const current = tabs.find((tab) => tab.id === activeTab) ?? tabs.find((tab) => tab.id === fallback);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Focusable style={{ display: 'flex', gap: '0.5em', padding: '0.5em 2.8vw' }}>
        {tabs.map((tab) => (
          <DialogButton
            key={tab.id}
            style={{ width: 'auto', opacity: tab === current ? 1 : 0.6 }}
            onClick={() => onShowTab(tab.id)}
          >
            {tab.title}
          </DialogButton>
        ))}
      </Focusable>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 2.8vw' }}>{current?.content}</div>
    </div>
  );
};

export const Tabs: FC<TabsProps> = (props) => createElement(findSteamTabs() ?? PlainTabs, props);
