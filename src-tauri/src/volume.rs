//! Dual of `web/js/volume.mjs` — keep goldens in both suites.
//! `input keyevent` VOLUME_* does not move STREAM_MUSIC on this HY300.

pub const STREAM_MUSIC: i32 = 3;
pub const VOLUME_MIN: i32 = 0;
pub const VOLUME_MAX: i32 = 15;

/// Clamp STREAM_MUSIC to the HY300 0–15 range.
///
/// ```
/// use hy300_remoto::volume::clamp_volume;
/// assert_eq!(clamp_volume(16), 15);
/// ```
pub fn clamp_volume(n: i32) -> i32 {
    n.clamp(VOLUME_MIN, VOLUME_MAX)
}

/// Parse `cmd media_session volume --get` stdout.
///
/// ```
/// use hy300_remoto::volume::parse_get;
/// assert_eq!(parse_get("[V] volume is 10 in range [0..15]\n").unwrap(), 10);
/// ```
pub fn parse_get(raw: &str) -> Result<i32, String> {
    let err = || format!("volume {raw:?}; expected volume is N in range 0–15");
    let marker = "volume is ";
    let Some(at) = raw.to_ascii_lowercase().find(marker) else {
        return Err(err());
    };
    let rest = &raw[at + marker.len()..];
    let num: String = rest
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '-')
        .collect();
    let n: i32 = num.parse().map_err(|_| err())?;
    if n < VOLUME_MIN || n > VOLUME_MAX {
        return Err(err());
    }
    Ok(n)
}

/// Pad id → `cmd media_session volume --adj`.
///
/// ```
/// use hy300_remoto::volume::adj_from_pad;
/// assert_eq!(adj_from_pad("vol_down"), Some("lower"));
/// ```
pub fn adj_from_pad(id: &str) -> Option<&'static str> {
    match id {
        "vol_down" => Some("lower"),
        "vol_up" => Some("raise"),
        _ => None,
    }
}

/// `raise|lower|same` from the Tauri command.
///
/// ```
/// use hy300_remoto::volume::parse_adj;
/// assert_eq!(parse_adj("lower"), Some("lower"));
/// ```
pub fn parse_adj(value: &str) -> Option<&'static str> {
    match value {
        "lower" => Some("lower"),
        "raise" => Some("raise"),
        "same" => Some("same"),
        _ => None,
    }
}

pub fn invalid_adj(value: &str) -> String {
    format!("ajuste de volume {value} não é raise|lower|same")
}

/// `adb -s host shell cmd media_session volume --stream 3 --show --adj`.
/// Never `input keyevent 25`.
///
/// ```
/// use hy300_remoto::volume::volume_args;
/// let args = volume_args("192.168.15.4:3268", "lower");
/// assert_eq!(args[10], "lower");
/// ```
pub fn volume_args(host: &str, adj: &str) -> Vec<String> {
    vec![
        "-s".into(),
        host.into(),
        "shell".into(),
        "cmd".into(),
        "media_session".into(),
        "volume".into(),
        "--stream".into(),
        STREAM_MUSIC.to_string(),
        "--show".into(),
        "--adj".into(),
        adj.into(),
    ]
}

/// `adb -s host shell cmd media_session volume --stream 3 --get`.
/// Never `input keyevent`.
///
/// ```
/// use hy300_remoto::volume::volume_get_args;
/// let args = volume_get_args("192.168.15.4:3268");
/// assert_eq!(args[8], "--get");
/// ```
pub fn volume_get_args(host: &str) -> Vec<String> {
    vec![
        "-s".into(),
        host.into(),
        "shell".into(),
        "cmd".into(),
        "media_session".into(),
        "volume".into(),
        "--stream".into(),
        STREAM_MUSIC.to_string(),
        "--get".into(),
    ]
}

/// `adb -s host shell cmd media_session volume --stream 3 --show --set INDEX`.
/// Never `input keyevent`.
///
/// ```
/// use hy300_remoto::volume::volume_set_args;
/// let args = volume_set_args("192.168.15.4:3268", 10);
/// assert_eq!(args[10], "10");
/// ```
pub fn volume_set_args(host: &str, index: i32) -> Vec<String> {
    vec![
        "-s".into(),
        host.into(),
        "shell".into(),
        "cmd".into(),
        "media_session".into(),
        "volume".into(),
        "--stream".into(),
        STREAM_MUSIC.to_string(),
        "--show".into(),
        "--set".into(),
        clamp_volume(index).to_string(),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use fake::Fake;

    #[test]
    fn vol_down_lowers_stream_music_not_keycode() {
        assert_eq!(STREAM_MUSIC, 3);
        assert_eq!(adj_from_pad("vol_down"), Some("lower"));
        assert_eq!(adj_from_pad("vol_up"), Some("raise"));
        let junk: String = (6..12).fake();
        assert_eq!(adj_from_pad(&junk), None);
        assert_eq!(parse_adj("lower"), Some("lower"));
        assert_eq!(parse_adj("raise"), Some("raise"));
        assert_eq!(parse_adj(&junk), None);
        assert!(invalid_adj("tap").contains("tap"));
        let host = format!("192.168.15.{}:3268", (2u8..250u8).fake::<u8>());
        let args = volume_args(&host, "lower");
        assert_eq!(
            args,
            vec![
                "-s".into(),
                host,
                "shell".into(),
                "cmd".into(),
                "media_session".into(),
                "volume".into(),
                "--stream".into(),
                "3".into(),
                "--show".into(),
                "--adj".into(),
                "lower".into(),
            ]
        );
        assert!(
            args.iter().all(|a| a != "keyevent" && a != "input"),
            "{args:?}"
        );
    }

    #[test]
    fn stream_music_index_is_0_to_15() {
        assert_eq!(STREAM_MUSIC, 3);
        assert_eq!(VOLUME_MIN, 0);
        assert_eq!(VOLUME_MAX, 15);
        assert_eq!(clamp_volume(-1), 0);
        assert_eq!(clamp_volume(16), 15);
        let n: i32 = (0i32..=15i32).fake();
        assert_eq!(clamp_volume(n), n);
    }

    #[test]
    fn parse_reads_volume_is_n_from_media_session() {
        let n: i32 = (0i32..=15i32).fake();
        let raw = format!("[V] volume is {n} in range [0..15]\n");
        assert_eq!(parse_get(&raw).unwrap(), n);
    }

    #[test]
    fn parse_rejects_stdout_without_index_and_cites_it() {
        let junk: String = (4..10).fake();
        let err = parse_get(&junk).unwrap_err();
        assert!(err.contains(&junk), "{err}");
        assert!(err.contains("0–15"), "{err}");
    }

    #[test]
    fn get_and_set_slider_use_media_session_not_keyevent() {
        let host = format!("192.168.15.{}:3268", (2u8..250u8).fake::<u8>());
        let index: i32 = (0i32..=15i32).fake();
        let get = volume_get_args(&host);
        assert_eq!(
            get,
            vec![
                "-s".into(),
                host.clone(),
                "shell".into(),
                "cmd".into(),
                "media_session".into(),
                "volume".into(),
                "--stream".into(),
                "3".into(),
                "--get".into(),
            ]
        );
        let set = volume_set_args(&host, index);
        assert_eq!(
            set,
            vec![
                "-s".into(),
                host,
                "shell".into(),
                "cmd".into(),
                "media_session".into(),
                "volume".into(),
                "--stream".into(),
                "3".into(),
                "--show".into(),
                "--set".into(),
                index.to_string(),
            ]
        );
        assert!(
            get.iter().all(|a| a != "keyevent" && a != "input"),
            "{get:?}"
        );
        assert!(
            set.iter().all(|a| a != "keyevent" && a != "input"),
            "{set:?}"
        );
    }
}
