//! A native macOS host for the local board. No commands are exposed to the webview.

use objc2::MainThreadMarker;
use objc2_app_kit::{NSAlert, NSAlertFirstButtonReturn};
use objc2_foundation::NSString;
use std::{
    io::{BufRead, BufReader},
    path::PathBuf,
    process::{ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicU16, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{
    webview::NewWindowResponse, AppHandle, Manager, RunEvent, Url, WebviewUrl,
    WebviewWindowBuilder, WindowEvent,
};

#[derive(Default)]
struct Service {
    pipe: Option<ChildStdin>,
    quitting: bool,
    prompting: bool,
}

fn alert(title: &str, detail: &str, action: &str, cancel: &str) -> bool {
    let alert = NSAlert::new(MainThreadMarker::new().expect("dialog on main thread"));
    alert.setMessageText(&NSString::from_str(title));
    alert.setInformativeText(&NSString::from_str(detail));
    alert.addButtonWithTitle(&NSString::from_str(action));
    alert.addButtonWithTitle(&NSString::from_str(cancel));
    alert.runModal() == NSAlertFirstButtonReturn
}

#[derive(Debug, PartialEq)]
enum QuitAction {
    Stay,
    Exit,
    WaitForService,
}

fn request_quit(service: &Mutex<Service>, keep_running: impl FnOnce() -> bool) -> QuitAction {
    {
        let mut state = service.lock().unwrap();
        if state.quitting || state.prompting {
            return QuitAction::Stay;
        }
        if state.pipe.is_none() {
            return QuitAction::Exit;
        }
        state.prompting = true;
    }
    // A modal dialog can dispatch another close event. Do not hold the lock here.
    let cancelled = keep_running();
    let mut state = service.lock().unwrap();
    state.prompting = false;
    if cancelled {
        return QuitAction::Stay;
    }
    state.quitting = true;
    // EOF asks Python to finish runs and close shells before the app exits.
    state.pipe.take();
    QuitAction::WaitForService
}

fn quit(app: &AppHandle) {
    let service = app.state::<Mutex<Service>>();
    let action = request_quit(&service, || {
        alert(
            "Quit Agent Supervisor?",
            "This will stop the local service, interrupt active runs and close task shells. \
             Uncommitted files will remain in the worktrees.",
            "Keep Running",
            "Quit",
        )
    });
    match action {
        QuitAction::Stay => {}
        QuitAction::Exit => app.exit(0),
        QuitAction::WaitForService => {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title("Agent Supervisor — Shutting down…");
                let _ = window.set_enabled(false);
            }
        }
    }
}

fn python() -> std::io::Result<PathBuf> {
    Ok(std::env::current_exe()?
        .parent()
        .unwrap()
        .join("../Resources/runtime/bin/python3"))
}

fn parse(line: &str) -> Result<(bool, u16), String> {
    match line.trim().split_once(' ') {
        Some(("error", message)) => Err(message.to_owned()),
        Some((mode @ ("attached" | "owned"), value)) => value
            .parse::<u16>()
            .ok()
            .filter(|port| *port != 0)
            .map(|port| (mode == "owned", port))
            .ok_or_else(|| "Invalid board port.".into()),
        _ => Err(
            "The bundled service failed to start. Check the installation and configuration.".into(),
        ),
    }
}

// Older releases allowed WebKit to cache "/" across app upgrades.
fn board_url(port: u16, now: SystemTime) -> Url {
    let launch = now
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    format!("http://127.0.0.1:{port}/?launch={launch}")
        .parse()
        .unwrap()
}

fn run_service(app: &AppHandle, allowed: &AtomicU16) -> Result<(), String> {
    let mut child = Command::new(python().map_err(|e| e.to_string())?)
        .args(["-I", "-B", "-m", "agent_supervisor.desktop"])
        .current_dir(std::env::home_dir().ok_or("Cannot locate your home directory.")?)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Cannot start bundled Python: {e}"))?;
    let service = app.state::<Mutex<Service>>();
    service.lock().unwrap().pipe = child.stdin.take();
    let mut output = BufReader::new(child.stdout.take().unwrap());
    let mut line = String::new();
    let result: Result<bool, String> = (|| {
        output.read_line(&mut line).map_err(|e| e.to_string())?;
        let (owned, port) = parse(&line)?;
        if !owned {
            service.lock().unwrap().pipe.take();
        }
        if service.lock().unwrap().quitting {
            return Ok(false);
        }
        allowed.store(port, Ordering::Release);
        let window = app.get_webview_window("main").ok_or("Window closed.")?;
        let title = if owned {
            "Agent Supervisor"
        } else {
            "Agent Supervisor — Existing service"
        };
        window.set_title(title).map_err(|e| e.to_string())?;
        window
            .navigate(board_url(port, SystemTime::now()))
            .map_err(|e| e.to_string())?;
        Ok(owned)
    })();
    if result.is_err() {
        service.lock().unwrap().pipe.take();
    }
    let _ = std::io::copy(&mut output, &mut std::io::sink());
    let status = child.wait().map_err(|e| e.to_string())?;
    service.lock().unwrap().pipe.take();
    if result? || !status.success() {
        return Err("The local service stopped unexpectedly.".into());
    }
    Ok(())
}

fn start(app: AppHandle, port: Arc<AtomicU16>) {
    thread::spawn(move || {
        let result = run_service(&app, &port);
        let next = app.clone();
        let _ = app.run_on_main_thread(move || {
            if next.state::<Mutex<Service>>().lock().unwrap().quitting {
                next.exit(0);
            } else if let Err(reason) = result {
                port.store(0, Ordering::Release);
                if alert("Unable to open your workspace", &reason, "Retry", "Quit") {
                    start(next, port);
                } else {
                    next.exit(1);
                }
            }
        });
    });
}

fn permitted(url: &Url, port: u16) -> bool {
    if port == 0 {
        return url.scheme() == "tauri" && url.host_str() == Some("localhost");
    }
    url.scheme() == "http"
        && url.host_str() == Some("127.0.0.1")
        && url.port_or_known_default() == Some(port)
        && url.path() == "/"
}

// Leave room for window chrome on small displays. Tauri expects logical pixels.
fn initial_size(work_area: Option<(u32, u32, f64)>) -> (f64, f64) {
    let Some((width, height, scale)) = work_area else {
        return (1280., 820.);
    };
    (
        (width as f64 / scale - 32.).clamp(690., 1520.),
        (height as f64 / scale - 64.).clamp(480., 960.),
    )
}

fn main() {
    tauri::Builder::default()
        .manage(Mutex::new(Service::default()))
        .setup(|app| {
            let port = Arc::new(AtomicU16::new(0));
            let allowed = port.clone();
            let area = app.primary_monitor().ok().flatten().map(|monitor| {
                let size = monitor.work_area().size;
                (size.width, size.height, monitor.scale_factor())
            });
            let (width, height) = initial_size(area);
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Agent Supervisor")
                .inner_size(width, height)
                .center()
                .min_inner_size(690., 480.)
                .on_navigation(move |url| permitted(url, allowed.load(Ordering::Acquire)))
                .on_new_window(|url, _| {
                    if matches!(url.scheme(), "https" | "http") {
                        let _ = Command::new("/usr/bin/open").arg(url.as_str()).status();
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            start(app.handle().clone(), port);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("desktop initialization failed")
        .run(|app, event| match event {
            RunEvent::WindowEvent {
                event: WindowEvent::CloseRequested { api, .. },
                ..
            } => {
                api.prevent_close();
                quit(app);
            }
            RunEvent::ExitRequested {
                api, code: None, ..
            } => {
                api.prevent_exit();
                quit(app);
            }
            _ => {}
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fits_the_logical_work_area_and_caps_large_displays() {
        assert_eq!(initial_size(Some((2880, 1800, 2.))), (1408., 836.));
        assert_eq!(initial_size(Some((1920, 1080, 1.))), (1520., 960.));
        assert_eq!(initial_size(Some((1280, 720, 1.))), (1248., 656.));
        assert_eq!(initial_size(None), (1280., 820.));
    }

    #[test]
    fn attached_window_exits_without_prompting() {
        let service = Mutex::new(Service::default());
        assert_eq!(request_quit(&service, || panic!()), QuitAction::Exit);
    }

    #[test]
    fn close_then_quit_signals_the_owned_service_only_after_confirmation() {
        let mut child = Command::new("/bin/cat")
            .stdin(Stdio::piped())
            .spawn()
            .unwrap();
        let service = Mutex::new(Service {
            pipe: child.stdin.take(),
            ..Service::default()
        });
        let cancelled = request_quit(&service, || {
            assert_eq!(request_quit(&service, || panic!()), QuitAction::Stay);
            true
        });
        assert_eq!(cancelled, QuitAction::Stay);
        assert!(service.lock().unwrap().pipe.is_some());
        assert_eq!(request_quit(&service, || false), QuitAction::WaitForService);
        assert!(service.lock().unwrap().pipe.is_none());
        assert_eq!(request_quit(&service, || panic!()), QuitAction::Stay);
        assert!(child.wait().unwrap().success());
    }

    #[test]
    fn launches_skip_the_cached_root_without_changing_origin() {
        let first = board_url(8765, UNIX_EPOCH);
        let next = board_url(8765, UNIX_EPOCH + std::time::Duration::from_secs(1));
        assert_ne!(first, next);
        assert_eq!(next.origin(), first.origin());
        assert_eq!(next.path(), "/");
        assert!(permitted(&next, 8765));
        assert!(!permitted(&next, 8766));
    }

    #[test]
    fn restricts_navigation_to_the_selected_board() {
        for (address, port, allowed) in [
            ("tauri://localhost/", 0, true),
            ("tauri://localhost/", 8765, false),
            ("http://127.0.0.1:8765/#/settings", 8765, true),
            ("http://127.0.0.1:8766/", 8765, false),
            ("http://127.0.0.1:8765/api/tasks", 8765, false),
            ("https://example.com/", 8765, false),
        ] {
            assert_eq!(permitted(&address.parse().unwrap(), port), allowed);
        }
    }

    #[test]
    fn accepts_only_explicit_ownership_and_valid_ports() {
        assert_eq!(parse("owned 8765\n"), Ok((true, 8765)));
        assert_eq!(parse("attached 8888"), Ok((false, 8888)));
        for invalid in [
            "",
            "owned 0",
            "attached 65536",
            "owned https://example.com",
            "unknown 1234",
        ] {
            assert!(parse(invalid).is_err());
        }
    }
}
