//! Markset: folders that no document command may read, write or grant
//! (security review 7 Dec 2026).
//!
//! The capability (capabilities/default.json) denies these folders to the fs
//! plugin, but the app's own Rust commands (write_file_atomic,
//! read_document_file, allow_fs_scope, ...) never consult that scope. And the
//! plugin compares text: on Windows a path in other letter case, a
//! `\\localhost\c$\...` share, an 8.3 short name or a junction names the same
//! folder with different text.
//!
//! This guard reads the same deny list from default.json and compares by file
//! identity (volume and file id), so every spelling of a denied folder is
//! caught. A denied folder that does not exist yet (no `.aws` folder) is
//! matched through its nearest existing parent plus the missing names.

use std::path::{Component, Path, PathBuf};

use same_file::Handle;
use tauri::Manager;

const CAPABILITY: &str = include_str!("../capabilities/default.json");

/// The deny entries of the `fs:scope` permission in default.json, without a
/// trailing `/**`, plus the WebView data folder (fs:deny-webview-data-windows).
pub fn deny_entries() -> Vec<String> {
    let v: serde_json::Value = serde_json::from_str(CAPABILITY).expect("capabilities/default.json is JSON");
    let mut out = vec!["$APPLOCALDATA/EBWebView".to_string()];
    for p in v["permissions"].as_array().into_iter().flatten() {
        if p.get("identifier").and_then(|i| i.as_str()) != Some("fs:scope") {
            continue;
        }
        for d in p["deny"].as_array().into_iter().flatten() {
            let s = d.as_str().or_else(|| d.get("path").and_then(|x| x.as_str()));
            if let Some(s) = s {
                out.push(s.trim_end_matches("/**").trim_end_matches("/*").to_string());
            }
        }
    }
    out.sort();
    out.dedup();
    out
}

/// A denied folder: its nearest existing folder, and the names below it that
/// do not exist (yet).
struct Root {
    anchor: Handle,
    rest: Vec<String>,
}

/// One file or folder name as Windows compares it: any case, without the
/// trailing dots and spaces Win32 drops.
fn name_key(name: &std::ffi::OsStr) -> String {
    let s = name.to_string_lossy();
    if cfg!(windows) {
        s.trim_end_matches(['.', ' ']).to_lowercase()
    } else if cfg!(target_os = "macos") {
        s.to_lowercase()
    } else {
        s.into_owned()
    }
}

/// The names of `path`, or None for a path we refuse to judge: relative, or
/// with `..` (which could climb out of a folder that does not exist).
fn names(path: &Path) -> Option<Vec<std::ffi::OsString>> {
    if !path.is_absolute() {
        return None;
    }
    let mut out = Vec::new();
    for c in path.components() {
        match c {
            Component::ParentDir => return None,
            Component::Normal(n) => out.push(n.to_os_string()),
            _ => {}
        }
    }
    Some(out)
}

/// The path without its last `n` names (its root and prefix kept).
fn ancestor(path: &Path, n: usize) -> PathBuf {
    let mut p = path.to_path_buf();
    for _ in 0..n {
        p.pop();
    }
    p
}

/// Every existing ancestor of `path` (the path itself first), each with the
/// names below it.
fn existing_ancestors(path: &Path) -> Option<Vec<(Handle, Vec<String>)>> {
    let all = names(path)?;
    let mut out = Vec::new();
    for below in 0..=all.len() {
        let dir = ancestor(path, below);
        if let Ok(h) = Handle::from_path(&dir) {
            let rest = all[all.len() - below..].iter().map(|n| name_key(n)).collect();
            out.push((h, rest));
        }
    }
    Some(out)
}

fn roots<R: tauri::Runtime, M: Manager<R>>(app: &M) -> Vec<Root> {
    let mut out = Vec::new();
    for entry in deny_entries() {
        let Ok(path) = app.path().parse(&entry) else { continue };
        let Some(all) = names(&path) else { continue };
        // The nearest existing folder of the denied path.
        for below in 0..=all.len() {
            if let Ok(anchor) = Handle::from_path(ancestor(&path, below)) {
                let rest = all[all.len() - below..].iter().map(|n| name_key(n)).collect();
                out.push(Root { anchor, rest });
                break;
            }
        }
    }
    out
}

fn is_denied_in(roots: &[Root], path: &Path) -> bool {
    let Some(chain) = existing_ancestors(path) else { return true };
    for (handle, rest) in &chain {
        for root in roots {
            if *handle == root.anchor && rest.len() >= root.rest.len() && rest[..root.rest.len()] == root.rest[..] {
                return true;
            }
        }
    }
    false
}

/// True when `path` lies in (or is) a denied folder, or cannot be judged
/// (relative, or with `..`).
pub fn is_denied<R: tauri::Runtime, M: Manager<R>>(app: &M, path: &Path) -> bool {
    is_denied_in(&roots(app), path)
}

/// Err with a short message when `path` may not be read, written or granted.
pub fn check<R: tauri::Runtime, M: Manager<R>>(app: &M, path: impl AsRef<Path>) -> Result<(), String> {
    let path = path.as_ref();
    if is_denied(app, path) {
        return Err(format!("This location is not available to Markset documents: {}", path.display()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn root(dir: &Path, rest: &[&str]) -> Root {
        Root { anchor: Handle::from_path(dir).unwrap(), rest: rest.iter().map(|s| s.to_string()).collect() }
    }

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("markset-path-guard-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn the_deny_list_comes_from_the_capability() {
        let e = deny_entries();
        assert!(e.contains(&"$HOME/.ssh".to_string()), "{e:?}");
        assert!(e.contains(&"$LOCALDATA/OpenPDFStudio/plugins".to_string()));
        assert!(e.contains(&"$APPLOCALDATA/EBWebView".to_string()));
        // Linux: WebKitGTK keeps localStorage, IndexedDB and cookies in $APPLOCALDATA itself.
        for linux in ["$APPLOCALDATA/localstorage", "$APPLOCALDATA/databases", "$APPLOCALDATA/storage", "$APPLOCALDATA/cookies"] {
            assert!(e.contains(&linux.to_string()), "{linux}");
        }
        assert!(e.iter().all(|x| x.starts_with('$') && !x.ends_with("/**")), "{e:?}");
    }

    #[test]
    fn an_existing_denied_folder_is_caught_in_any_spelling() {
        let base = tmp("existing");
        let secret = base.join("Secret");
        std::fs::create_dir_all(secret.join("inner")).unwrap();
        let roots = vec![root(&secret, &[])];
        assert!(is_denied_in(&roots, &secret));
        assert!(is_denied_in(&roots, &secret.join("inner").join("key")));
        assert!(is_denied_in(&roots, &secret.join("new-file.txt")));
        assert!(!is_denied_in(&roots, &base.join("Other").join("a.pdf")));
        assert!(!is_denied_in(&roots, &base.join("Secret2")));
        if cfg!(windows) {
            let upper = PathBuf::from(secret.to_string_lossy().to_uppercase());
            assert!(is_denied_in(&roots, &upper.join("x.bat")), "other letter case");
            assert!(is_denied_in(&roots, &base.join("secret.").join("x.bat")), "trailing dot");
        }
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn a_denied_folder_that_does_not_exist_yet_is_caught_through_its_parent() {
        let base = tmp("missing");
        let roots = vec![root(&base, &[".aws"])];
        assert!(is_denied_in(&roots, &base.join(".aws").join("credentials")));
        assert!(is_denied_in(&roots, &base.join(".aws")));
        assert!(!is_denied_in(&roots, &base.join(".awsx").join("credentials")));
        assert!(!is_denied_in(&roots, &base.join("docs").join(".aws")));
        if cfg!(windows) {
            assert!(is_denied_in(&roots, &base.join(".AWS").join("credentials")));
        }
        // Created later: still caught (by its parent and name).
        std::fs::create_dir_all(base.join(".aws")).unwrap();
        assert!(is_denied_in(&roots, &base.join(".aws").join("config")));
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn relative_paths_and_parent_steps_are_refused() {
        let base = tmp("dots");
        let roots = vec![root(&base, &["denied"])];
        assert!(is_denied_in(&roots, Path::new("relative/file.pdf")));
        assert!(is_denied_in(&roots, &base.join("ok").join("..").join("file.pdf")));
        assert!(!is_denied_in(&roots, &base.join("ok").join("file.pdf")));
        let _ = std::fs::remove_dir_all(&base);
    }

    #[cfg(windows)]
    #[test]
    fn a_loopback_admin_share_is_the_same_folder() {
        let base = tmp("unc");
        std::fs::create_dir_all(base.join("Secret")).unwrap();
        let roots = vec![root(&base.join("Secret"), &[])];
        let s = dunce::canonicalize(&base).unwrap().to_string_lossy().into_owned();
        // C:\... -> \\localhost\C$\...
        if let Some((drive, rest)) = s.split_once(":\\") {
            let unc = PathBuf::from(format!("\\\\localhost\\{drive}$\\{rest}"));
            if unc.exists() {
                assert!(is_denied_in(&roots, &unc.join("Secret").join("x.bat")));
                assert!(is_denied_in(&roots, &unc.join("secret").join("new").join("x.bat")));
            }
        }
        let _ = std::fs::remove_dir_all(&base);
    }
}
