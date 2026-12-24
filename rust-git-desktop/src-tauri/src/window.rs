//! Window placement is global. Saved coordinates are physical pixels and may
//! be negative on a secondary display. Fit to a current work area on startup.
use crate::{desktop::Desktop, git::GitResult};
use serde::{Deserialize, Serialize};
use tauri::{PhysicalPosition, PhysicalSize, WebviewWindow};

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
pub struct Frame {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    maximized: bool,
}
#[derive(Clone, Copy)]
struct Screen {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    scale: f64,
}
impl From<tauri::Monitor> for Screen {
    fn from(m: tauri::Monitor) -> Self {
        let area = m.work_area();
        Self {
            x: area.position.x,
            y: area.position.y,
            width: area.size.width,
            height: area.size.height,
            scale: m.scale_factor(),
        }
    }
}
impl Frame {
    fn overlap(self, screen: Screen) -> u64 {
        fn axis(x: i32, w: u32, s: i32, d: u32) -> u64 {
            let right = (i64::from(x) + i64::from(w)).min(i64::from(s) + i64::from(d));
            (right - i64::from(x.max(s))).max(0) as u64
        }
        axis(self.x, self.width, screen.x, screen.width)
            * axis(self.y, self.height, screen.y, screen.height)
    }
    fn fit(mut self, screens: &[Screen], fallback: Screen) -> Self {
        let screen = screens
            .iter()
            .copied()
            .filter(|s| s.width > 0 && s.height > 0)
            .max_by_key(|s| self.overlap(*s))
            .filter(|s| self.overlap(*s) > 0);
        let detached = screen.is_none();
        let s = screen.unwrap_or(fallback);
        self.width = self.width.max((480. * s.scale).ceil() as u32).min(s.width);
        self.height = self
            .height
            .max((500. * s.scale).ceil() as u32)
            .min(s.height);
        let place = |value: i32, origin: i32, space: u32| {
            if detached {
                origin.saturating_add_unsigned(space / 2)
            } else {
                value.clamp(origin, origin.saturating_add_unsigned(space))
            }
        };
        self.x = place(self.x, s.x, s.width - self.width);
        self.y = place(self.y, s.y, s.height - self.height);
        self
    }
}

fn capture(window: &WebviewWindow) -> tauri::Result<Frame> {
    let pos = window.outer_position()?;
    let size = window.inner_size()?;
    Ok(Frame {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
        maximized: false,
    })
}

pub fn restore(window: &WebviewWindow, desktop: &Desktop) -> tauri::Result<()> {
    let screens: Vec<Screen> = window
        .available_monitors()?
        .into_iter()
        .map(Into::into)
        .collect();
    let Some(primary) = window
        .primary_monitor()?
        .map(Screen::from)
        .or_else(|| screens.first().copied())
    else {
        return Ok(());
    };
    if primary.width == 0 || primary.height == 0 {
        return Ok(());
    }
    let saved = desktop.store().ok().and_then(|s| s.frame().ok().flatten());
    let current = capture(window)?;
    let rect = saved.unwrap_or(current).fit(&screens, primary);
    window.set_position(PhysicalPosition::new(rect.x, rect.y))?;
    window.set_size(PhysicalSize::new(rect.width, rect.height))?;
    if rect.maximized {
        window.maximize()?;
    }
    Ok(())
}

pub fn save(window: &WebviewWindow, desktop: &Desktop) -> GitResult<()> {
    if desktop.store()?.degraded_reason.is_some()
        || window.is_minimized().unwrap_or(true)
        || window.is_fullscreen().unwrap_or(true)
    {
        return Ok(());
    }
    let maximized = window.is_maximized().map_err(|_| "storage_unavailable")?;
    let Some(mut frame) = capture(window).ok().filter(|f| f.width > 0 && f.height > 0) else {
        return Ok(());
    };
    let mut store = desktop.store()?;
    let old = store.frame()?;
    if maximized {
        frame = old.unwrap_or(frame);
        frame.maximized = true;
    }
    if Some(frame) != old {
        store.save_frame(frame)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace::{Settings, Store};
    #[test]
    fn negative_coordinates_dpi_and_a_missing_screen_are_handled() {
        let primary = Screen {
            x: 0,
            y: 0,
            width: 1600,
            height: 900,
            scale: 1.5,
        };
        let secondary = Screen {
            x: -1920,
            y: -12,
            width: 1920,
            height: 1060,
            scale: 1.,
        };
        let saved = Frame {
            x: -1550,
            y: 12,
            width: 1200,
            height: 810,
            maximized: true,
        };
        assert_eq!(saved.fit(&[primary, secondary], primary), saved);
        assert_eq!(
            saved.fit(&[primary], primary),
            Frame {
                x: 200,
                y: 45,
                ..saved
            }
        );
        let large = Frame {
            width: u32::MAX,
            height: u32::MAX,
            ..saved
        }
        .fit(&[primary], primary);
        assert_eq!(
            (large.width, large.height, large.x, large.y),
            (1600, 900, 0, 0)
        );
        let small = Frame {
            x: 1550,
            y: 800,
            width: 300,
            height: 250,
            ..saved
        }
        .fit(&[primary], primary);
        assert_eq!(
            (small.x, small.y, small.width, small.height),
            (880, 150, 720, 750)
        );
        let mut db = Store::temporary().unwrap();
        assert_eq!(db.frame().unwrap(), None);
        db.save_frame(saved).unwrap();
        db.apply(&Settings::default()).unwrap();
        assert_eq!(db.frame().unwrap(), Some(saved));
    }
}
