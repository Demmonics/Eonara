//! Opt-in experimental Windows live-audio captioning fallback architecture.
//! Strict provenance isolation: generated segments are never cached as authentic
//! lyrics, never bypass DRM (PUMA silence detection), and require Windows 10
//! Build 20348+ per-process loopback plus user-supplied local ASR weights.

use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

pub const MIN_PROCESS_LOOPBACK_BUILD: u32 = 20348;
pub const DRM_SILENCE_DBFS_THRESHOLD: f32 = -75.0;
pub const DRM_SILENCE_TRIGGER_MS: u64 = 2_500;
pub const DRM_SILENCE_MESSAGE: &str =
    "Live audio capture unavailable (protected audio stream or muted output)";
pub const GENERATED_CAPTION_BADGE: &str = "Generated Captions · Local AI";

pub const VAD_MIN_PROB: f32 = 0.35;
pub const MIN_AVG_LOGPROB: f32 = -1.15;
pub const MAX_NO_SPEECH_PROB: f32 = 0.65;
pub const MAX_COMPRESSION_RATIO: f32 = 2.4;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CaptionStatusState {
    Idle,
    Listening,
    Active,
    DrmSilent,
    Unsupported,
    ModelMissing,
    Error,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveCaptionStatus {
    pub enabled: bool,
    pub state: CaptionStatusState,
    pub target_process: Option<String>,
    pub target_pid: Option<u32>,
    pub message: String,
    pub model_available: bool,
    pub min_windows_build_supported: bool,
    pub os_build: u32,
    pub drm_silence_detected: bool,
}

impl Default for LiveCaptionStatus {
    fn default() -> Self {
        let os_build = windows_build_number();
        Self {
            enabled: false,
            state: CaptionStatusState::Idle,
            target_process: None,
            target_pid: None,
            message: "Live audio fallback is disabled (opt-in only).".to_string(),
            model_available: false,
            min_windows_build_supported: is_process_loopback_supported_build(os_build),
            os_build,
            drm_silence_detected: false,
        }
    }
}

impl LiveCaptionStatus {
    pub fn record_audio_probe(
        &mut self,
        samples: &[f32],
        sample_rate: u32,
        playing: bool,
        elapsed_silent_ms: &mut u64,
    ) -> bool {
        let silent = detect_digital_silence(samples, sample_rate, playing, elapsed_silent_ms);
        self.drm_silence_detected = silent;
        if silent {
            self.state = CaptionStatusState::DrmSilent;
            self.message = DRM_SILENCE_MESSAGE.to_string();
        }
        silent
    }

    pub fn provenance_badge(&self) -> Option<&'static str> {
        if self.enabled && matches!(self.state, CaptionStatusState::Active) {
            Some(GENERATED_CAPTION_BADGE)
        } else {
            None
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveCaptionSegment {
    pub id: u64,
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
    pub avg_logprob: f32,
    pub no_speech_prob: f32,
    pub compression_ratio: f32,
    pub vad_prob: f32,
    pub timing_quality: String,
}

#[derive(Default)]
pub struct Captions(Mutex<LiveCaptionStatus>);

#[cfg(windows)]
#[repr(C)]
struct OsVersionInfoW {
    os_version_info_size: u32,
    major_version: u32,
    minor_version: u32,
    build_number: u32,
    platform_id: u32,
    sz_csd_version: [u16; 128],
}

#[cfg(windows)]
#[link(name = "ntdll")]
extern "system" {
    fn RtlGetVersion(lp_version_information: *mut OsVersionInfoW) -> i32;
}

pub fn windows_build_number() -> u32 {
    #[cfg(windows)]
    {
        let mut info = OsVersionInfoW {
            os_version_info_size: std::mem::size_of::<OsVersionInfoW>() as u32,
            major_version: 0,
            minor_version: 0,
            build_number: 0,
            platform_id: 0,
            sz_csd_version: [0; 128],
        };
        // Safety: info has its exact byte size initialized cleanly before calling RtlGetVersion.
        let status = unsafe { RtlGetVersion(&mut info) };
        if status == 0 {
            return info.build_number;
        }
        0
    }
    #[cfg(not(windows))]
    {
        0
    }
}

pub fn is_process_loopback_supported_build(build: u32) -> bool {
    build >= MIN_PROCESS_LOOPBACK_BUILD
}

pub fn rms_dbfs(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return -120.0;
    }
    let mut sum_sq = 0.0_f64;
    let mut count = 0_usize;
    for &sample in samples {
        if sample.is_finite() {
            let s = f64::from(sample);
            sum_sq += s * s;
            count += 1;
        }
    }
    if count == 0 {
        return -120.0;
    }
    let rms = (sum_sq / (count as f64)).sqrt();
    if rms <= 1e-6 {
        -120.0
    } else {
        (20.0 * rms.log10()).clamp(-120.0, 0.0) as f32
    }
}

/// Detects sustained digital silence (> 2.5 s at < -75 dBFS) only while playback is active,
/// matching Windows PUMA DRM loopback zero-fill behavior without misclassifying paused audio.
pub fn detect_digital_silence(
    samples: &[f32],
    sample_rate: u32,
    playing: bool,
    elapsed_silent_ms: &mut u64,
) -> bool {
    if !playing {
        *elapsed_silent_ms = 0;
        return false;
    }
    let db = rms_dbfs(samples);
    if db < DRM_SILENCE_DBFS_THRESHOLD {
        let chunk_ms = (samples.len() as u64).saturating_mul(1000) / u64::from(sample_rate.max(1));
        *elapsed_silent_ms = elapsed_silent_ms.saturating_add(chunk_ms);
        *elapsed_silent_ms > DRM_SILENCE_TRIGGER_MS
    } else {
        *elapsed_silent_ms = 0;
        false
    }
}

/// Gates Silero VAD & Whisper/Moonshine confidence metrics to drop non-speech
/// and hallucinated lyric loops under heavy instrumental percussion.
pub fn filter_caption_segment(seg: &LiveCaptionSegment) -> bool {
    if seg.timing_quality != "generated-asr" {
        return false;
    }
    if seg.text.trim().is_empty() || seg.end_ms <= seg.start_ms {
        return false;
    }
    if !seg.vad_prob.is_finite()
        || !seg.avg_logprob.is_finite()
        || !seg.no_speech_prob.is_finite()
        || !seg.compression_ratio.is_finite()
    {
        return false;
    }
    seg.vad_prob >= VAD_MIN_PROB
        && seg.avg_logprob >= MIN_AVG_LOGPROB
        && seg.no_speech_prob <= MAX_NO_SPEECH_PROB
        && seg.compression_ratio <= MAX_COMPRESSION_RATIO
}

pub fn infer_process_executable(app_user_model_id: &str) -> Option<String> {
    let trimmed = app_user_model_id.trim();
    if trimmed.is_empty() {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.contains("spotify") {
        return Some("Spotify.exe".to_string());
    }
    if lower.contains("apple") && lower.contains("music") {
        return Some("AppleMusic.exe".to_string());
    }
    if lower.contains("chrome") {
        return Some("chrome.exe".to_string());
    }
    if lower.contains("msedge") || lower.contains("edge") {
        return Some("msedge.exe".to_string());
    }
    if lower.contains("firefox") {
        return Some("firefox.exe".to_string());
    }
    if lower.contains("vlc") {
        return Some("vlc.exe".to_string());
    }
    if lower.contains("foobar2000") {
        return Some("foobar2000.exe".to_string());
    }
    if lower.ends_with(".exe")
        && trimmed.len() <= 64
        && trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    {
        return Some(trimmed.to_string());
    }
    None
}

fn detect_local_asr_model(app: &AppHandle) -> bool {
    let Ok(dir) = app.path().app_local_data_dir() else {
        return false;
    };
    let models_dir = dir.join("models");
    let Ok(entries) = std::fs::read_dir(models_dir) else {
        return false;
    };
    for entry in entries.take(64).flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        let lower = name.to_ascii_lowercase();
        let recognized = ((lower.starts_with("ggml-") || lower.starts_with("whisper-"))
            && lower.ends_with(".bin"))
            || (lower.starts_with("moonshine-") && lower.ends_with(".onnx"));
        if recognized
            && entry
                .metadata()
                .map(|m| m.len() >= 1_048_576)
                .unwrap_or(false)
        {
            return true;
        }
    }
    false
}

#[tauri::command]
pub fn get_caption_status(app: AppHandle, state: State<'_, Captions>) -> LiveCaptionStatus {
    let os_build = windows_build_number();
    let model_available = detect_local_asr_model(&app);
    let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
    guard.os_build = os_build;
    guard.min_windows_build_supported = is_process_loopback_supported_build(os_build);
    guard.model_available = model_available;
    guard.clone()
}

#[tauri::command]
pub fn set_live_captions_enabled(
    app: AppHandle,
    state: State<'_, Captions>,
    enabled: bool,
    target_source: Option<String>,
) -> Result<LiveCaptionStatus, String> {
    let os_build = windows_build_number();
    let min_windows_build_supported = is_process_loopback_supported_build(os_build);
    let model_available = detect_local_asr_model(&app);
    let target_process = target_source.as_deref().and_then(infer_process_executable);

    let next = {
        let mut guard = state
            .0
            .lock()
            .map_err(|_| "Live caption status lock is unavailable.".to_string())?;
        guard.enabled = enabled;
        guard.os_build = os_build;
        guard.min_windows_build_supported = min_windows_build_supported;
        guard.model_available = model_available;
        guard.target_process = target_process;
        guard.target_pid = None;
        guard.drm_silence_detected = false;

        if !enabled {
            guard.state = CaptionStatusState::Idle;
            guard.message = "Live audio fallback is disabled (opt-in only).".to_string();
        } else if !min_windows_build_supported {
            guard.state = CaptionStatusState::Unsupported;
            guard.message =
                "Per-process audio capture requires Windows 10 Build 20348 or later.".to_string();
        } else if !model_available {
            guard.state = CaptionStatusState::ModelMissing;
            guard.message = "Local caption model weights not installed (optional Whisper/Moonshine pack required in local app models folder).".to_string();
        } else {
            guard.state = CaptionStatusState::Listening;
            guard.message =
                "Ready for opt-in local audio fallback when authentic lyrics are unavailable."
                    .to_string();
        }
        guard.clone()
    };

    let _ = app.emit("captions_status", &next);
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_segment() -> LiveCaptionSegment {
        LiveCaptionSegment {
            id: 1,
            start_ms: 1_000,
            end_ms: 2_600,
            text: "Walking through the midnight rain".to_string(),
            avg_logprob: -0.42,
            no_speech_prob: 0.12,
            compression_ratio: 1.35,
            vad_prob: 0.88,
            timing_quality: "generated-asr".to_string(),
        }
    }

    #[test]
    fn default_status_is_strictly_opt_in_disabled() {
        let status = LiveCaptionStatus::default();
        assert!(!status.enabled);
        assert_eq!(status.state, CaptionStatusState::Idle);
        assert!(!status.drm_silence_detected);
        assert!(status.target_pid.is_none());
        assert!(status.provenance_badge().is_none());
    }

    #[test]
    fn windows_build_guard_enforces_20348_boundary() {
        assert!(!is_process_loopback_supported_build(19045));
        assert!(!is_process_loopback_supported_build(20347));
        assert!(is_process_loopback_supported_build(20348));
        assert!(is_process_loopback_supported_build(22631));
        assert!(is_process_loopback_supported_build(26100));
    }

    #[test]
    fn rms_dbfs_and_drm_silence_detection_behave_accurately() {
        assert_eq!(rms_dbfs(&[]), -120.0);
        assert_eq!(rms_dbfs(&[0.0; 512]), -120.0);
        assert_eq!(rms_dbfs(&[f32::NAN, f32::INFINITY]), -120.0);
        assert!((rms_dbfs(&[0.5, -0.5, 0.5, -0.5]) - (-6.0206)).abs() < 0.05);

        let silent_1s = vec![0.0_f32; 16_000];
        let mut silent_ms = 0_u64;
        let mut status = LiveCaptionStatus {
            enabled: true,
            state: CaptionStatusState::Listening,
            ..Default::default()
        };
        assert!(!status.record_audio_probe(&silent_1s, 16_000, true, &mut silent_ms));
        assert!(!status.record_audio_probe(&silent_1s, 16_000, true, &mut silent_ms));
        assert_eq!(silent_ms, 2_000);
        assert!(status.record_audio_probe(&silent_1s, 16_000, true, &mut silent_ms));
        assert_eq!(status.state, CaptionStatusState::DrmSilent);
        assert_eq!(status.message, DRM_SILENCE_MESSAGE);
        assert!(status.drm_silence_detected);

        // Pausing resets silence accumulation immediately so paused tracks don't alert.
        assert!(!detect_digital_silence(&silent_1s, 16_000, false, &mut silent_ms));
        assert_eq!(silent_ms, 0);

        // Audible audio (-20 dBFS = 0.1 amplitude) clears prior silence counter.
        silent_ms = 2_200;
        let audible = vec![0.1_f32; 4_000];
        assert!(!detect_digital_silence(&audible, 16_000, true, &mut silent_ms));
        assert_eq!(silent_ms, 0);

        status.state = CaptionStatusState::Active;
        assert_eq!(status.provenance_badge(), Some(GENERATED_CAPTION_BADGE));
    }

    #[test]
    fn hallucination_filter_rejects_low_confidence_vad_or_loops() {
        assert!(filter_caption_segment(&sample_segment()));

        let mut bad_vad = sample_segment();
        bad_vad.vad_prob = 0.34;
        assert!(!filter_caption_segment(&bad_vad));

        let mut bad_logprob = sample_segment();
        bad_logprob.avg_logprob = -1.16;
        assert!(!filter_caption_segment(&bad_logprob));

        let mut bad_nospeech = sample_segment();
        bad_nospeech.no_speech_prob = 0.66;
        assert!(!filter_caption_segment(&bad_nospeech));

        let mut bad_comp = sample_segment();
        bad_comp.compression_ratio = 2.45;
        assert!(!filter_caption_segment(&bad_comp));

        let mut empty = sample_segment();
        empty.text = "   ".to_string();
        assert!(!filter_caption_segment(&empty));

        let mut wrong_origin = sample_segment();
        wrong_origin.timing_quality = "word".to_string();
        assert!(!filter_caption_segment(&wrong_origin));
    }

    #[test]
    fn infer_process_executable_normalizes_known_players() {
        assert_eq!(
            infer_process_executable("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"),
            Some("Spotify.exe".to_string())
        );
        assert_eq!(
            infer_process_executable("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App"),
            Some("AppleMusic.exe".to_string())
        );
        assert_eq!(
            infer_process_executable("chrome.exe"),
            Some("chrome.exe".to_string())
        );
        assert_eq!(infer_process_executable(""), None);
    }
}
