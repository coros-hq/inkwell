import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { QuickNoteCapture } from "./components/quicknote/QuickNoteCapture";
import { installExternalLinkHandler } from "./lib/openExternal";
import { applyAppFont, savedAppFont } from "./lib/appFont";
import { QuickWidget } from "./components/widget/QuickWidget";
import { isWidgetWindow } from "./lib/widgetSync";
import { restoreAppIcon } from "./lib/appIcon";
import { restoreSavedTheme } from "./lib/restoreTheme";
import { useAppStore } from "./store/useAppStore";
import { rebasePortablePaths } from "./lib/dataRoot";
import { DirectionProvider } from "@radix-ui/react-direction";
import { LANGUAGES } from "./i18n/config";
import { applyLanguage, useI18n, watchLanguage } from "./i18n";
import { syncNativeLabels } from "./i18n/native";
import "./styles/globals.css";

installExternalLinkHandler();
// Apply the saved font before first paint (also covers the quick-note window).
applyAppFont(savedAppFont());

// The quick-note popup (opened via the global Cmd+N shortcut / tray menu)
// loads this same SPA entry with a `quicknote` query param, so it renders a
// lightweight capture UI instead of the full app shell.
const isQuickNote = new URLSearchParams(window.location.search).has(
  "quicknote",
);

// The widget window mounts no AppShell, so it paints the saved theme itself.
if (isWidgetWindow) useAppStore.setState(restoreSavedTheme());

// Only the main window does this; the popups share its saved settings.
if (!isQuickNote && !isWidgetWindow) restoreAppIcon();

// Strings are read while rendering, so a new language re-mounts the tree. App state lives
// in the stores and survives it, so nothing needs a restart.
function Root() {
  const locale = useI18n((s) => s.locale);
  // Radix menus and selects don't inherit the document direction; they have to be told.
  const dir = LANGUAGES.find((l) => l.code === locale)?.dir ?? "ltr";
  return (
    <DirectionProvider key={locale} dir={dir}>
      {isWidgetWindow ? (
        <QuickWidget />
      ) : isQuickNote ? (
        <QuickNoteCapture />
      ) : (
        <App />
      )}
    </DirectionProvider>
  );
}

// A portable folder that was moved remembers vaults by their old absolute path; fix those
// before anything reads them (a no-op for normal installs). The language loads first too,
// so nothing renders untranslated.
Promise.allSettled([rebasePortablePaths(), applyLanguage()]).then(() => {
  watchLanguage();
  if (!isQuickNote && !isWidgetWindow) syncNativeLabels();
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <Root />
    </React.StrictMode>,
  );
  // The main window starts hidden so the window-state plugin can restore its
  // size/position before it's ever shown (no jump on launch). Reveal it now
  // that content is ready. The quick-note and widget windows manage their own.
  if (!isQuickNote && !isWidgetWindow) {
    import("@tauri-apps/api/window").then(({ getCurrentWindow }) =>
      getCurrentWindow().show(),
    );
  }
});
