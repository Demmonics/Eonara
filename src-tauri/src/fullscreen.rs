//! Main presentation only. Never changes the passive desktop overlay.
use std::sync::Mutex;
use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

struct Placement {
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    maximized: bool,
    target: Option<String>,
}
#[derive(Default)]
pub struct Fullscreen(Mutex<Option<Placement>>);

#[tauri::command]
pub fn main_fullscreen(
    window: WebviewWindow,
    enabled: bool,
    monitor: Option<String>,
) -> Result<bool, String> {
    if window.label() != "main" { return Err("Main window only.".into()); }
    // Reassert Tao visibility as well as HWND visibility. External SW_RESTORE
    // does not update Tao window flags after close-to-tray. Fullscreen applies
    // those flags again and would otherwise hide the restored HWND.
    window.show().map_err(|e| e.to_string())?;
    window.unminimize().map_err(|e| e.to_string())?;
    if !enabled { restore(&window)?; window.show().map_err(|e| e.to_string())?; return Ok(false); }
    let state = window.state::<Fullscreen>();
    // Window calls synchronously dispatch resize/focus events on Windows.
    // reconcile() reads this state from those callbacks: never hold its mutex
    // across a window call, including queries that marshal to the UI thread.
    let has_saved = state.0.lock().map_err(|_| "Fullscreen state unavailable.")?.is_some();
    if has_saved {
        if window.is_fullscreen().unwrap_or(false) { return Ok(true); }
        state.0.lock().map_err(|_| "Fullscreen state unavailable.")?.take();
    }
    let displays = window.available_monitors().map_err(|e| e.to_string())?;
    let requested = monitor.as_deref().filter(|s| !s.is_empty() && *s != "primary");
    let target = displays.iter().enumerate().find(|(i,m)| {
        let id = m.name().cloned().unwrap_or_else(|| format!("display-{i}"));
        requested.is_some_and(|r| r == id)
    }).map(|(_,m)| m);
    let placement = Placement {
        position: window.outer_position().map_err(|e| e.to_string())?,
        size: window.inner_size().map_err(|e| e.to_string())?,
        maximized: window.is_maximized().unwrap_or(false),
        target: target.and_then(|m| m.name().cloned()),
    };
    if let Some(m) = target {
        window.unmaximize().map_err(|e| e.to_string())?;
        window.set_position(*m.position()).map_err(|e| e.to_string())?;
    }
    if let Err(e) = window.set_fullscreen(true) {
        let _ = window.set_position(placement.position);
        if placement.maximized { let _ = window.maximize(); }
        return Err(e.to_string());
    }
    window.show().map_err(|e| e.to_string())?;
    *state.0.lock().map_err(|_| "Fullscreen state unavailable.")? = Some(placement);
    let _ = window.emit("main_fullscreen_changed", true);
    Ok(true)
}

pub fn restore(window: &WebviewWindow) -> Result<(), String> {
    let state = window.state::<Fullscreen>();
    window.set_fullscreen(false).map_err(|e| e.to_string())?;
    let placement = state.0.lock().map_err(|_| "Fullscreen state unavailable.")?.take();
    if let Some(p) = placement {
        let displays = window.available_monitors().unwrap_or_default();
        let display = displays.iter().find(|m| {
            let a=m.work_area();
            p.position.x >= a.position.x && p.position.x < a.position.x+a.size.width as i32
                && p.position.y >= a.position.y && p.position.y < a.position.y+a.size.height as i32
        }).or_else(|| displays.first());
        let mut position=p.position;
        let mut size=p.size;
        if let Some(m)=display {
            let a=m.work_area();
            size.width=size.width.min(a.size.width).max(1);
            size.height=size.height.min(a.size.height.saturating_sub(40)).max(1);
            position.x=position.x.clamp(a.position.x,a.position.x+(a.size.width-size.width) as i32);
            position.y=position.y.clamp(a.position.y,a.position.y+(a.size.height-size.height) as i32);
        }
        let _=window.unmaximize();
        window.set_size(size).map_err(|e|e.to_string())?;
        window.set_position(position).map_err(|e|e.to_string())?;
        if p.maximized { window.maximize().map_err(|e|e.to_string())?; }
    }
    let _=window.emit("main_fullscreen_changed",false);
    Ok(())
}

pub fn reconcile(window:&WebviewWindow) {
    let target = {
        let state=window.state::<Fullscreen>();
        let Ok(saved)=state.0.lock() else { return };
        saved.as_ref().and_then(|p|p.target.clone())
    };
    let missing = target.is_some_and(|target|
        window.available_monitors().unwrap_or_default().iter().all(|m|m.name()!=Some(&target)));
    if missing { let _=restore(window); }
}

pub fn recover(app:&tauri::AppHandle) {
    if let Some(window)=app.get_webview_window("main") {
        if window.is_fullscreen().unwrap_or(false) { let _=restore(&window); }
    }
}
