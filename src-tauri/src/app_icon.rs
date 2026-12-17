//! The built-in icon styles offered in Settings → Appearance.
//!
//! This swaps the icon of the *running* app (Dock, taskbar, tray). The installed
//! bundle is never rewritten, because that would break its code signature and the
//! updater, so Finder / Explorer keep showing the classic icon.

/// The PNGs made by scripts/make-app-icons.py. Ids must match src/lib/appIcon.ts.
fn icon_bytes(id: &str) -> Option<&'static [u8]> {
    macro_rules! icons {
        ($($name:literal),+) => {
            match id {
                $($name => Some(include_bytes!(concat!("../icons/variants/", $name, ".png")).as_slice()),)+
                _ => None,
            }
        };
    }
    icons!("classic", "paper", "midnight", "sunset", "forest", "violet", "blueprint", "gold", "solarized")
}

/// A sync command on purpose: it runs on the main thread, which AppKit requires.
#[tauri::command]
pub fn set_app_icon(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let bytes = icon_bytes(&id).ok_or_else(|| format!("Unknown app icon \"{id}\""))?;
    let image = tauri::image::Image::from_bytes(bytes).map_err(|e| e.to_string())?;

    #[cfg(target_os = "macos")]
    {
        use objc2::{AllocAnyThread, MainThreadMarker};
        use objc2_app_kit::{NSApplication, NSImage};
        use objc2_foundation::NSData;

        let mtm = MainThreadMarker::new().ok_or("The app icon must be set on the main thread")?;
        let dock_image = NSImage::initWithData(NSImage::alloc(), &NSData::with_bytes(bytes))
            .ok_or("Couldn't read the icon image")?;
        // SAFETY: we are on the main thread and pass a valid, non-null image.
        unsafe { NSApplication::sharedApplication(mtm).setApplicationIconImage(Some(&dock_image)) };
    }

    // Windows and Linux take the taskbar icon from each window (a no-op on macOS).
    #[cfg(not(target_os = "macos"))]
    {
        use tauri::Manager;
        for window in app.webview_windows().values() {
            window.set_icon(image.clone()).map_err(|e| e.to_string())?;
        }
    }

    if let Some(tray) = app.tray_by_id(crate::TRAY_ID) {
        tray.set_icon(Some(image)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_style_is_a_readable_image() {
        for id in ["classic", "paper", "midnight", "sunset", "forest", "violet", "blueprint", "gold", "solarized"] {
            let bytes = super::icon_bytes(id).expect(id);
            assert!(tauri::image::Image::from_bytes(bytes).is_ok(), "{id}");
        }
        assert!(super::icon_bytes("nope").is_none());
    }
}
