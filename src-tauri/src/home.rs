//! Dual of `web/js/home.mjs` — keep goldens in both suites.
//! TXCZ settings ignores KEYCODE_HOME (3); launch Casa instead.

/// Preferred Android HOME on this HY300.
pub const HOME_COMPONENT: &str = "com.lifetv.app/.CasaActivity";

/// `adb -s host shell am start -n` Casa. Never `input keyevent 3`.
///
/// ```
/// use hy300_remoto::home::{home_args, HOME_COMPONENT};
/// let args = home_args("192.168.15.4:3268");
/// assert_eq!(args[6], HOME_COMPONENT);
/// ```
pub fn home_args(host: &str) -> Vec<String> {
    vec![
        "-s".into(),
        host.into(),
        "shell".into(),
        "am".into(),
        "start".into(),
        "-n".into(),
        HOME_COMPONENT.into(),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use fake::Fake;

    #[test]
    fn home_launches_casa_not_keycode_home() {
        assert_eq!(HOME_COMPONENT, "com.lifetv.app/.CasaActivity");
        let host = format!("192.168.15.{}:3268", (2u8..250u8).fake::<u8>());
        let args = home_args(&host);
        assert_eq!(
            args,
            vec![
                "-s".into(),
                host,
                "shell".into(),
                "am".into(),
                "start".into(),
                "-n".into(),
                HOME_COMPONENT.into(),
            ]
        );
        assert!(
            args.iter().all(|a| a != "keyevent" && a != "input"),
            "{args:?}"
        );
    }
}
