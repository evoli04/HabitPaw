# HabitPaw UI sounds (task 50)

Fully synthesized by `art/sfx/synth.py` (numpy only, no samples, no downloads). Tonal centre C major pentatonic,
one shared small-room reverb for the whole family. 44.1 kHz mono 16-bit WAV, sample peak at most -1 dBFS
(the 12 non-`complete` files sit at -1.0 .. -2.4 dBFS), loudness matched within ~1.3 dB;
`complete` is 2 dB quieter on purpose (most frequently played, peaks -3 .. -5 dBFS). Details: `levels.txt`.
Regenerate: `python3 art/sfx/synth.py` (numpy; add matplotlib via `uv run --no-project --with numpy --with matplotlib` for the PNG).

| file | length | recipe |
| --- | --- | --- |
| `complete_A.wav` | 0.28 s | Glass-bell ding-ding: G5 then C6 (up a fourth) 70 ms apart, soft chime partials, short tail. |
| `complete_B.wav` | 0.26 s | Wooden marimba tap-tap: D5 then A5 (up a fifth) 60 ms apart, felt-mallet thump, dry and warm. |
| `complete_C.wav` | 0.20 s | Bubble pop: sine blooping up an octave (C5 to C6) in 30 ms with a faint E6 twinkle, the shortest and cutest. |
| `coin_A.wav` | 0.46 s | Classic ka-ching: metallic click, G6 then ringing C7 with inharmonic coin partials and a faint G7 sheen. |
| `coin_B.wav` | 0.46 s | Glass twinkle coin: three-note upward flick G6-C7-E7 on glockenspiel partials, detuned twins for sparkle. |
| `coin_C.wav` | 0.40 s | Coin clink: two metal-on-metal hits (G6, C7) made of short inharmonic partials, then a quick C7+G7 ring. |
| `streak_A.wav` | 0.66 s | Warm whoosh sweeping 220 Hz up to 1.9 kHz, then a rising G5-C6-E6 chime that rings out. |
| `streak_B.wav` | 0.64 s | Flame: breathy noise swell with ember crackle and a rising G4-to-G5 glide that ignites into a C6 bell. |
| `streak_C.wav` | 0.62 s | Marimba run C5-E5-G5-C6 (65 ms steps) on a soft airy breath, last note sustains - woody and hopeful. |
| `badge_A.wav` | 0.78 s | Glockenspiel arpeggio C6-E6-G6-C7-E7 (75 ms steps), glassy detuned twins and a roomy shimmering tail. |
| `badge_B.wav` | 0.78 s | Harp strum C5-G5-C6-E6-G6 (50 ms steps) with a soft C-major pad bloom and a C7 twinkle - warm and gentle. |
| `badge_C.wav` | 0.78 s | Bell triad G5-C6-E6 struck almost together over a C5 base, sprinkled with random pentatonic twinkles above C7. |
| `celebrate_A.wav` | 1.60 s | Toy-brass fanfare: da-da-da C5-E5-G5 then a held C6 with a C-major chord, a glock C7 and sparkle dust. |
| `celebrate_B.wav` | 1.60 s | Cascade: 7-note C-major marimba+glock run up to C7 (65 ms steps) blooming into a full bell chord and sparkles. |
| `celebrate_C.wav` | 1.50 s | Party popper: bang + confetti rustle, a G5-C6-E6 marimba motif and a shining C-major chord with twinkles. |

Also: `<name>_<A|B|C>.m4a` (AAC), `_preview_all.wav` (all variants, 0.6 s apart), `levels.txt`, `waveforms.png`.
