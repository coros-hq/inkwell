import {
  saveWindowState,
  restoreStateCurrent,
  StateFlags,
} from "@tauri-apps/plugin-window-state";
import { getCurrentWindow } from "@tauri-apps/api/window";

function saveLastWindowState() {
  // listening close window event with tauri
  const handleClose = ({ event, eventPrf }) => {
    console.log(
      "widnows destroyed -- saving last window state...",
      event,
      eventPrf,
    );

    try {
      // save state of windows when it closed
      saveWindowState(StateFlags.ALL);
      console.log("windows state saved");
    } catch {
      console.error("can't save the windows state");
    }
  };

  getCurrentWindow().listen("tauri://close-requested", handleClose);
}

function restoreWindowState() {
  console.log("restore last windows state...");

  try {
    // read the saved state from disk
    restoreStateCurrent(StateFlags.ALL);

    console.log("last window state restored");
  } catch {
    console.error("can't restore the last window state");
  }
}

export { saveLastWindowState, restoreWindowState };
