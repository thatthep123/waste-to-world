# Waste to World (CMU Baby Elephant Edition) — Audio Asset Manifest

All audio files in `public/audio/` are **original, bespoke studio-mastered 16-bit PCM `.wav` assets** synthesized specifically for the Chiang Mai / CMU Baby Elephant cozy eco-game aesthetic (warm wooden *Ranat Ek* marimba, thumb-piano kalimba, delicate *Rakhang* temple bells, gentle Lanna C-major pentatonic melodies, and tactile organic foley).

- **License / Copyright**: `CC0 1.0 Universal (Public Domain Dedication)` — 100% original procedural DSP synthesis authored for this project. Zero third-party copyright risk, safe for offline bundling and public demos.
- **Format**: Uncompressed standard RIFF/WAVE 16-bit signed PCM (`AudioFormat = 1`), DC-offset removed, soft-limited (no clipping), smooth micro fade-in/out (zero clicks), and cyclic wrap-around boundary smoothing on the BGM loop (`edgeDelta = 0.0000`).

---

## 1. File-Backed Signature Assets (`public/audio/*.wav`)

| File | Sound ID / Role | Duration | Format | Size | Cozy Tone & Design |
|---|---|---:|---|---:|---|
| `bgm_cozy_cmu.wav` | BGM (`bgm_cozy_cmu`) | 15.36 s | 22.05 kHz Mono 16-bit PCM | ~661.5 KB | Seamless 8-bar (125 BPM) zero-click loop in C major pentatonic: Chiang Mai wooden *Ranat Ek* marimba melody, flowing kalimba arpeggios, warm wooden bass, soft bamboo pad, delicate temple wind-chimes, and gentle brush groove. |
| `mascot_elephant_cheer.wav` | `mascot_elephant_cheer` | 0.46 s | 22.05 kHz Stereo 16-bit PCM | ~39.7 KB | Adorable stylized cartoon baby elephant joyful playful trumpet-chirp (warm nasal-brass formant sweep with cute flutter vibrato) + tiny kalimba twinkle. |
| `passport_stamp.wav` | `passport_stamp` | 0.75 s | 22.05 kHz Stereo 16-bit PCM | ~64.6 KB | Authentic crisp wooden/rubber ink stamp thud onto paper (`0–130 ms`) followed by a delicate bright Chiang Mai temple bell (*Rakhang*) stereo shimmer chime (`135–750 ms`). |
| `reward_ep_gain.wav` | `reward_ep_gain` | 0.70 s | 22.05 kHz Stereo 16-bit PCM | ~60.3 KB | Cozy glittering gold coin double-ring layered with a warm ascending wooden marimba pentatonic chime fanfare + high kalimba sparkle. |
| `spin_win_jackpot.wav` | `spin_win_jackpot` | 1.28 s | 22.05 kHz Mono 16-bit PCM | ~55.2 KB | Joyful celebratory mini-fanfare: bouncy marimba/kalimba victory riff, triumphant warm Cmaj9 resolve, and cascading temple-bell sparkles. |
| `spin_tick.wav` | `spin_tick` | 0.085 s | 44.1 kHz Stereo 16-bit PCM | ~14.7 KB | Crisp warm maple-wood peg tick tuned for smooth rapid prize-wheel rotation without ear fatigue. |
| `world_place.wav` | `world_place` | 0.23 s | 44.1 kHz Stereo 16-bit PCM | ~39.7 KB | Cozy wooden block "pop-thump" with marimba knock + soft stereo organic leaf rustle. |
| `world_expand.wav` | `world_expand` | 0.88 s | 22.05 kHz Stereo 16-bit PCM | ~75.8 KB | Warm ascending cozy eco-island chord (`C4–G4–D5–E5–G5–C6`) + gentle Chiang Mai mountain breeze swell + temple bell shimmer. |
| `world_snapshot.wav` | `world_snapshot` | 0.18 s | 44.1 kHz Stereo 16-bit PCM | ~31.1 KB | Cute two-stage soft mechanical leaf-shutter click + subtle kalimba glint. |
| `card_upgrade.wav` | `card_upgrade` | 0.56 s | 22.05 kHz Stereo 16-bit PCM | ~48.3 KB | Sparkling ascending 4-note marimba + octave kalimba level-up arpeggio (`C5→E5→G5→C6`) with bell overtone. |
| `quest_claim.wav` | `quest_claim` | 0.52 s | 22.05 kHz Stereo 16-bit PCM | ~44.8 KB | Satisfying bouncy checkmark pop followed by a warmly strummed Cmaj9 marimba/kalimba resolve. |
| `account_welcome.wav` | `account_welcome` | 0.80 s | 22.05 kHz Stereo 16-bit PCM | ~68.9 KB | Warm welcoming 5-note CMU Lanna pentatonic jingle (`C5→D5→E5→G5→C6`) over gentle wooden bass and bell sparkle. |

---

## 2. Real-Time Cozy Web Audio Synth Sounds (Hybrid Engine in `src/soundManager.ts`)

All 18 snappy UI/interaction sounds are synthesized in real time via the Web Audio API with zero network latency (and all 11 file-backed SFX also include matching real-time Web Audio fallbacks if triggered before decoding finishes):

| Category | Sound IDs | Synthesized Timbre |
|---|---|---|
| **Core UI (6)** | `ui_tap`, `ui_confirm`, `ui_switch`, `ui_modal_open`, `ui_modal_close`, `ui_error` | Soft wooden tap, warm 2-note marimba confirm, crisp kalimba toggle click, airy rising/falling modal whoosh + chime, gentle rounded low-wood double-bonk error (non-harsh). |
| **World 3D (4 synth + 3 file)** | `world_move`, `world_rotate`, `world_store`, `world_paint` | Soft wooden slide pop, crisp 60° wooden click-turn, descending storage tuck-in plop, playful watercolor brush swish + pastel chime. |
| **Scan & Reward (2 synth + 2 file)** | `scan_rec_start`, `scan_rec_stop` | Gentle upward studio camera-beep ready chime, warm downward recording-complete confirm chime. |
| **Spin Wheel (1 synth + 2 file)** | `spin_win_normal` | Cheerful 3-note warm marimba prize win chime (`E5→G5→C6`). |
| **Cards (2 synth + 1 file)** | `card_buy`, `card_preview` | Crisp coin-clink + wooden marimba receipt chime, soft silky card flip/inspect shimmer. |
| **Quests / Notif / Passport (1 synth + 2 file)** | `notif_ping` | Delicate soft Chiang Mai wind-chime notification ping. |
| **Bin Finder / Social / Account (2 synth + 1 file)** | `map_pin_tap`, `social_visit` | Crisp map wooden pin pop, warm airy friendly travel chime (`G4→C5→E5`). |

---

## 3. Optional Custom `.mp3` / `.wav` Overrides

The hybrid engine (`src/soundManager.ts`) supports optional runtime overrides without triggering 404 fetches when no override is present:

- Drop any custom `/audio/<id>.mp3` (or `.wav`/`.ogg`) file into `public/audio/` and call `registerAudioOverride(id, '/audio/<id>.mp3')` (or define `window.__W2W_AUDIO_OVERRIDES__ = { [id]: '/audio/<id>.mp3' }` before init).
