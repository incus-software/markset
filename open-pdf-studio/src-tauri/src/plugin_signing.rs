//! Markset: signed plugin packages.
//!
//! A package (.oppx) may carry `oppx-signature.json` in its root:
//! `{ "payload": "<base64url JSON>", "sig": "<base64url Ed25519>" }`. The
//! payload is `{ v: 1, id, version, files: { "<path>": "<sha256 hex>" } }` and
//! lists every file of the package except the signature file; the signature is
//! Ed25519 over the text `OPPXSIG1.<payload>`. Incus Software signs its
//! packages with the private key that belongs to [`TRUSTED_KEYS`]
//! (markset-setup: pro/plugin/signing.mjs).
//!
//! The check runs when a package is installed (on the bytes in the ZIP), when
//! the installed plugins are listed at startup (on the files on disk: none may
//! be changed, added or missing) and on every file a plugin loads
//! (`read_plugin_file`, `read_plugin_asset`). A plugin whose id starts with
//! `markset-` must be signed; an unsigned plugin of another author still
//! installs, but a signature that is present must be right.

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use ring::signature::{UnparsedPublicKey, ED25519};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

/// File name of the signature in a package and an installed plugin folder.
pub const SIGNATURE_FILE: &str = "oppx-signature.json";
const PREFIX: &str = "OPPXSIG1";
const MAX_SIGNATURE_FILE: u64 = 1024 * 1024;

/// Raw Ed25519 public keys (base64url) whose signatures Markset trusts.
/// Incus Software's plugin key, made 2026-12-07 by pro/plugin/signing.mjs.
pub const TRUSTED_KEYS: &[&str] = &["4D40rtSre79nG0ZAWG3887cb6QIKA32njd-uPTYIBHg"];

#[cfg(test)]
thread_local! {
    /// Extra keys a test trusts on its own thread (never in a build).
    pub static TEST_KEYS: std::cell::RefCell<Vec<&'static str>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// The keys to check against: [`TRUSTED_KEYS`] (and, in tests, `TEST_KEYS`).
pub fn keys() -> Vec<&'static str> {
    #[allow(unused_mut)]
    let mut k = TRUSTED_KEYS.to_vec();
    #[cfg(test)]
    TEST_KEYS.with(|t| k.extend(t.borrow().iter().copied()));
    k
}

/// An error as (code, message), turned into the caller's own error type.
pub type SignError = (&'static str, String);

/// Ids reserved for Incus Software: a plugin with such an id must be signed.
pub fn requires_signature(id: &str) -> bool {
    id.to_ascii_lowercase().starts_with("markset-")
}

/// What a checked signature says.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Signed {
    pub id: String,
    pub version: Option<String>,
    /// Path inside the package to its sha256 (hex, lower case).
    pub files: BTreeMap<String, String>,
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn invalid(message: impl Into<String>) -> SignError {
    ("SIGNATURE_INVALID", message.into())
}

/// Check the text of `oppx-signature.json` against the trusted keys and
/// return its payload. Only checks the signature, not the files.
pub fn verify_signature_file(text: &[u8], keys: &[&str]) -> Result<Signed, SignError> {
    let v: Value = serde_json::from_slice(text).map_err(|_| invalid("oppx-signature.json is not valid JSON"))?;
    let payload = v.get("payload").and_then(|x| x.as_str()).ok_or_else(|| invalid("oppx-signature.json has no payload"))?;
    let sig = v.get("sig").and_then(|x| x.as_str()).ok_or_else(|| invalid("oppx-signature.json has no sig"))?;
    let sig = URL_SAFE_NO_PAD.decode(sig).map_err(|_| invalid("the signature is not base64url"))?;
    let message = format!("{PREFIX}.{payload}");
    let trusted = keys.iter().any(|k| {
        URL_SAFE_NO_PAD
            .decode(k)
            .map(|raw| UnparsedPublicKey::new(&ED25519, raw).verify(message.as_bytes(), &sig).is_ok())
            .unwrap_or(false)
    });
    if !trusted {
        return Err(invalid("the package signature does not match a Markset signing key"));
    }
    let body = URL_SAFE_NO_PAD.decode(payload).map_err(|_| invalid("the signed payload is not base64url"))?;
    let p: Value = serde_json::from_slice(&body).map_err(|_| invalid("the signed payload is not JSON"))?;
    if p.get("v").and_then(|x| x.as_u64()) != Some(1) {
        return Err(invalid("unknown signature version"));
    }
    let id = p.get("id").and_then(|x| x.as_str()).ok_or_else(|| invalid("the signed payload has no id"))?.to_string();
    let version = p.get("version").and_then(|x| x.as_str()).map(String::from);
    let mut files = BTreeMap::new();
    for (name, hash) in p.get("files").and_then(|x| x.as_object()).ok_or_else(|| invalid("the signed payload has no files"))? {
        let hash = hash.as_str().ok_or_else(|| invalid("a file hash is not text"))?;
        files.insert(name.clone(), hash.to_ascii_lowercase());
    }
    Ok(Signed { id, version, files })
}

/// The id and version in the signature must be those of plugin.json.
fn check_identity(signed: &Signed, id: &str, version: Option<&str>) -> Result<(), SignError> {
    if signed.id != id {
        return Err(invalid(format!("the package was signed for \"{}\", not \"{id}\"", signed.id)));
    }
    if signed.version.as_deref() != version {
        return Err(invalid("the version in plugin.json is not the signed version"));
    }
    Ok(())
}

/// Check a whole package: `files` holds every file (path → sha256 hex) except
/// the signature file; `signature` is the text of the signature file, if any.
/// Returns whether the package is signed.
pub fn verify_package(
    id: &str,
    version: Option<&str>,
    signature: Option<&[u8]>,
    files: &BTreeMap<String, String>,
    keys: &[&str],
) -> Result<bool, SignError> {
    let Some(text) = signature else {
        if requires_signature(id) {
            return Err(("SIGNATURE_REQUIRED", format!("\"{id}\" is a Markset package and must be signed by Incus Software")));
        }
        return Ok(false);
    };
    let signed = verify_signature_file(text, keys)?;
    check_identity(&signed, id, version)?;
    for (name, hash) in files {
        match signed.files.get(name) {
            Some(h) if h == hash => {}
            Some(_) => return Err(invalid(format!("{name} was changed after the package was signed"))),
            None => return Err(invalid(format!("{name} is not part of the signed package"))),
        }
    }
    if let Some(name) = signed.files.keys().find(|n| !files.contains_key(*n)) {
        return Err(invalid(format!("{name} is missing from the package")));
    }
    Ok(true)
}

/// Every file under an installed plugin folder ("/" separated), except the
/// signature file and the installer's own `skip` file in the root.
pub fn folder_hashes(dir: &Path, skip: &str) -> Result<BTreeMap<String, String>, SignError> {
    fn walk(root: &Path, dir: &Path, skip: &str, out: &mut BTreeMap<String, String>) -> Result<(), SignError> {
        let entries = fs::read_dir(dir).map_err(|e| invalid(format!("cannot read the plugin folder: {e}")))?;
        for entry in entries.flatten() {
            let path = entry.path();
            let kind = entry.file_type().map_err(|e| invalid(format!("cannot read the plugin folder: {e}")))?;
            let rel = path
                .strip_prefix(root)
                .map_err(|_| invalid("unexpected path"))?
                .components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/");
            if kind.is_symlink() {
                return Err(invalid(format!("{rel} is a link")));
            }
            if kind.is_dir() {
                walk(root, &path, skip, out)?;
            } else if rel != SIGNATURE_FILE && rel != skip {
                let bytes = fs::read(&path).map_err(|e| invalid(format!("cannot read {rel}: {e}")))?;
                out.insert(rel, sha256_hex(&bytes));
            }
        }
        Ok(())
    }
    let mut out = BTreeMap::new();
    walk(dir, dir, skip, &mut out)?;
    Ok(out)
}

fn read_signature(dir: &Path) -> Result<Option<Vec<u8>>, SignError> {
    let path = dir.join(SIGNATURE_FILE);
    match fs::metadata(&path) {
        Err(_) => Ok(None),
        Ok(m) if m.len() > MAX_SIGNATURE_FILE => Err(invalid("oppx-signature.json is too large")),
        Ok(_) => fs::read(&path).map(Some).map_err(|e| invalid(format!("cannot read oppx-signature.json: {e}"))),
    }
}

/// Check an installed plugin folder as a whole (at startup).
pub fn verify_folder(dir: &Path, id: &str, version: Option<&str>, skip: &str, keys: &[&str]) -> Result<bool, SignError> {
    let signature = read_signature(dir)?;
    if signature.is_none() && !requires_signature(id) {
        return Ok(false);
    }
    let files = folder_hashes(dir, skip)?;
    verify_package(id, version, signature.as_deref(), &files, keys)
}

/// Check one file a plugin is about to load: `bytes` are exactly the bytes
/// that will be handed over. `was_signed`: the install record says the
/// package was signed, so a missing signature file means it was removed.
pub fn verify_loaded_file(dir: &Path, id: &str, rel: &str, bytes: &[u8], was_signed: bool, keys: &[&str]) -> Result<(), SignError> {
    let Some(text) = read_signature(dir)? else {
        if requires_signature(id) || was_signed {
            return Err(("SIGNATURE_REQUIRED", format!("the signature of \"{id}\" is missing")));
        }
        return Ok(());
    };
    let signed = verify_signature_file(&text, keys)?;
    if signed.id != id {
        return Err(invalid(format!("the package was signed for \"{}\", not \"{id}\"", signed.id)));
    }
    let rel = rel.replace('\\', "/");
    match signed.files.get(&rel) {
        Some(h) if *h == sha256_hex(bytes) => Ok(()),
        Some(_) => Err(invalid(format!("{rel} was changed after the package was signed"))),
        None => Err(invalid(format!("{rel} is not part of the signed package"))),
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use ring::rand::SystemRandom;
    use ring::signature::{Ed25519KeyPair, KeyPair};

    /// A throwaway key pair; returns (pair, public key as base64url).
    pub(crate) fn test_key() -> (Ed25519KeyPair, String) {
        let pkcs8 = Ed25519KeyPair::generate_pkcs8(&SystemRandom::new()).unwrap();
        let pair = Ed25519KeyPair::from_pkcs8(pkcs8.as_ref()).unwrap();
        let public = URL_SAFE_NO_PAD.encode(pair.public_key().as_ref());
        (pair, public)
    }

    /// The text of a signature file, as pro/plugin/signing.mjs writes it.
    pub(crate) fn sign(pair: &Ed25519KeyPair, id: &str, version: &str, files: &[(&str, &[u8])]) -> String {
        let hashes: serde_json::Map<String, Value> =
            files.iter().map(|(n, b)| (n.to_string(), Value::String(sha256_hex(b)))).collect();
        let payload = URL_SAFE_NO_PAD.encode(serde_json::json!({ "v": 1, "id": id, "version": version, "files": hashes }).to_string());
        let sig = URL_SAFE_NO_PAD.encode(pair.sign(format!("{PREFIX}.{payload}").as_bytes()).as_ref());
        serde_json::json!({ "payload": payload, "sig": sig }).to_string()
    }

    fn hashes(files: &[(&str, &[u8])]) -> BTreeMap<String, String> {
        files.iter().map(|(n, b)| (n.to_string(), sha256_hex(b))).collect()
    }

    const FILES: &[(&str, &[u8])] = &[("plugin.json", b"{\"id\":\"markset-pro\"}"), ("index.js", b"export const a = 1;")];

    #[test]
    fn a_signed_package_passes() {
        let (pair, public) = test_key();
        let sig = sign(&pair, "markset-pro", "1.0.0", FILES);
        assert_eq!(verify_package("markset-pro", Some("1.0.0"), Some(sig.as_bytes()), &hashes(FILES), &[&public]), Ok(true));
    }

    #[test]
    fn a_changed_added_or_missing_file_is_refused() {
        let (pair, public) = test_key();
        let sig = sign(&pair, "markset-pro", "1.0.0", FILES);
        let mut changed = hashes(FILES);
        changed.insert("index.js".into(), sha256_hex(b"export const a = 2;"));
        assert!(verify_package("markset-pro", Some("1.0.0"), Some(sig.as_bytes()), &changed, &[&public]).is_err());
        let mut added = hashes(FILES);
        added.insert("extra.js".into(), sha256_hex(b"x"));
        assert!(verify_package("markset-pro", Some("1.0.0"), Some(sig.as_bytes()), &added, &[&public]).is_err());
        let mut missing = hashes(FILES);
        missing.remove("index.js");
        assert!(verify_package("markset-pro", Some("1.0.0"), Some(sig.as_bytes()), &missing, &[&public]).is_err());
    }

    #[test]
    fn another_key_id_or_version_is_refused() {
        let (pair, _) = test_key();
        let (_, other) = test_key();
        let sig = sign(&pair, "markset-pro", "1.0.0", FILES);
        assert!(verify_package("markset-pro", Some("1.0.0"), Some(sig.as_bytes()), &hashes(FILES), &[&other]).is_err());
        let (pair, public) = test_key();
        let sig = sign(&pair, "markset-pro", "1.0.0", FILES);
        assert!(verify_package("markset-pro", Some("1.0.1"), Some(sig.as_bytes()), &hashes(FILES), &[&public]).is_err());
        let sig = sign(&pair, "someone-else", "1.0.0", FILES);
        assert!(verify_package("markset-pro", Some("1.0.0"), Some(sig.as_bytes()), &hashes(FILES), &[&public]).is_err());
    }

    #[test]
    fn a_tampered_payload_is_refused() {
        let (pair, public) = test_key();
        let sig = sign(&pair, "markset-pro", "1.0.0", FILES);
        let mut v: Value = serde_json::from_str(&sig).unwrap();
        let p = v["payload"].as_str().unwrap().to_string();
        v["payload"] = Value::String(format!("{}A", &p[..p.len() - 1]));
        assert!(verify_signature_file(v.to_string().as_bytes(), &[&public]).is_err());
    }

    #[test]
    fn markset_ids_must_be_signed_others_may_not_be() {
        let (_, public) = test_key();
        assert_eq!(
            verify_package("markset-pro", Some("1.0.0"), None, &hashes(FILES), &[&public]).unwrap_err().0,
            "SIGNATURE_REQUIRED"
        );
        assert_eq!(verify_package("Markset-Pro", None, None, &hashes(FILES), &[&public]).unwrap_err().0, "SIGNATURE_REQUIRED");
        assert_eq!(verify_package("nl.voorbeeld.kozijnen", None, None, &hashes(FILES), &[&public]), Ok(false));
    }

    #[test]
    fn a_loaded_file_must_match_its_signed_hash() {
        let (pair, public) = test_key();
        let dir = std::env::temp_dir().join(format!("opds-sign-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        for (n, b) in FILES {
            fs::write(dir.join(n), b).unwrap();
        }
        fs::write(dir.join(SIGNATURE_FILE), sign(&pair, "markset-pro", "1.0.0", FILES)).unwrap();
        fs::write(dir.join(".opds-installatie.json"), "{}").unwrap();
        assert_eq!(verify_folder(&dir, "markset-pro", Some("1.0.0"), ".opds-installatie.json", &[&public]), Ok(true));
        assert!(verify_loaded_file(&dir, "markset-pro", "index.js", b"export const a = 1;", true, &[&public]).is_ok());
        assert!(verify_loaded_file(&dir, "markset-pro", "index.js", b"export const a = 2;", true, &[&public]).is_err());
        fs::write(dir.join("index.js"), b"export const a = 2;").unwrap();
        assert!(verify_folder(&dir, "markset-pro", Some("1.0.0"), ".opds-installatie.json", &[&public]).is_err());
        fs::remove_file(dir.join(SIGNATURE_FILE)).unwrap();
        assert!(verify_loaded_file(&dir, "markset-pro", "index.js", b"export const a = 2;", false, &[&public]).is_err());
        assert!(verify_loaded_file(&dir, "nl.voorbeeld", "index.js", b"x", true, &[&public]).is_err(), "signed at install, signature removed");
        assert!(verify_loaded_file(&dir, "nl.voorbeeld", "index.js", b"x", false, &[&public]).is_ok());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_trusted_key_is_a_valid_ed25519_key() {
        for k in TRUSTED_KEYS {
            assert_eq!(URL_SAFE_NO_PAD.decode(k).unwrap().len(), 32);
        }
    }
}
