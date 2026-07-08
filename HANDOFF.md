# Guitar / Viola Fretboard — Project Handoff

**File:** `guitar-fretboard.html` (single-file, ~8 000 lines, 135 JS functions)  
**Stack:** Vanilla HTML/CSS/JS + Web Audio API. Zero dependencies, no build step.  
**Output path:** `/mnt/user-data/outputs/guitar-fretboard.html`

---

## What This Is

An interactive music theory app with a fully generative ambient music engine.
Two instruments: **Guitar** (6-string) and **Viola** (4-string, classical theme).

### The UI has four tabs (bottom panel)

| Tab | Contents |
|-----|----------|
| **Controls** | Root note, scale, chord, capo, fret count, tuning |
| **Chord Progression** | Diatonic chord display |
| **Practice** | Note/chord/scale quiz with hearts & combo scoring |
| **Effects** | XY pad FX chain (Tone / Mod / Space) |

### Breathe Mode (the generative engine)

Toggle via the switch in the header (or **Space bar**).  
When on, a constellation of glowing dots appears on the fretboard canvas,
each dot = a scale/chord tone. Three synchronized engines run together:

- **Melody** — autonomous star-spawning note sequencer
- **Lo-Fi Beat** — Web Audio drum machine
- **Synth Pad** — 80s chord pad (Juno / DX7 / OB-X modes)

---

## Architecture — Key Objects & State

```js
// Shared harmony (single source of truth)
harmonyState = { rootSt, rootNote, intervals, quality, degreeIdx, barCount, ... }

// Shared timing (single bar clock)
masterClock  = { barStart, barDur, beat, barStartRAF, barDurMs, pendingClick }

// Melody state
melodyState  = { noteHistory, phrasePos, phraseLen, direction, dirStreak,
                 lastInterval, lastLeapDirection, stepStreak, leapDebt,
                 riff, riffCooldown, pedalDotIdx, pedalCountdown, pedalBudget }

// Period memory (4/8/12/16 bar musical arc)
periodState  = { totalBars, barIndex, firstHalf[], replayPos, inReplay, pedalPitch }

// Keyboard focus
kbState      = { focusIdx, recentClicks[] }

// Beat engine
lofi         = { on, bpm, swing, volume, complexity, vibe, bassOn, step, ... }

// Synth pad
synth        = { on, sound, voicing, complexity, chordMode, chordType, degreeIdx, ... }
```

---

## Timing Architecture (critical — easy to break)

**Problem solved:** RAF ms ≠ Web Audio seconds. They have different zero-points.

**Solution:** `masterClock` maintains two parallel time domains:

```
Audio domain:  masterClock.barStart    (audioCtx.currentTime, seconds)
RAF domain:    masterClock.barStartRAF (performance.now(), ms)
```

`barStartRAF` is calibrated once on the first `constellationLoop` frame:
```js
masterClock.barStartRAF = ts + (masterClock.barStart - audioCtx.currentTime) * 1000;
```

`masterClockAdvance(barTime)` is called by `lofiScheduler` at every `step === 0`,
advancing both domains by one bar.

All melody spawn decisions use **RAF domain only** (`masterClockNextBarRAF`).  
Beat scheduling uses **audio domain only** (`lofi.nextStepTime`).  
**Never mix them.** The conversion is done once at calibration and never again.

---

## Key Functions Reference

| Function | Purpose |
|----------|---------|
| `buildFretboard()` | Redraws all fretboard elements |
| `pickMelodicDot(dots, activeIdxs)` | Selects next melody note (S2+S3 scoring) |
| `advanceMelodyState(idx, dots)` | Updates stepStreak, leapDebt, dirStreak, riff |
| `getDotPositions()` | Returns `[{x,y,r,pitch,role,string,fret}]` |
| `masterClockInit()` | Called in startBreathe(); sets barStart + barStartRAF |
| `masterClockAdvance(barTime)` | Called by lofiScheduler step=0; advances both domains |
| `masterClockNextBarRAF(ts)` | Returns next bar in RAF ms |
| `lofiScheduler()` | Beat scheduler — 80ms lookahead Web Audio |
| `triggerSynthChord(ctx, freqs, when, barDur)` | Fires synth with voicing/comping |
| `getSynthChordFreqs()` | Returns chord frequencies from harmonyState |
| `harmonyUpdateFromSynth()` | Pushes Synth chord into harmonyState |
| `buildBassLine()` | Returns 16-step bass pattern from harmonyState |
| `buildPattern()` | Returns full drum pattern (kick/snare/hh/perc/bass) |
| `spawnUserStar(dotIdx, dots)` | User click → gold star + melody seed |
| `handleFretboardClick(e)` | Click handler; queues pendingClick for downbeat |
| `playStringViola(freq, role, vol)` | Physical bowed-string synthesis (viola mode) |
| `periodAdvanceBar()` | Advances 4-16 bar period; handles first/second half |
| `periodGetReplayPitch()` | Returns pitch to echo from first half, or null |

---

## Melody Engine — Voice Leading Rules

`pickMelodicDot` scores each candidate dot:

1. **Harmonic fit** (+6 root on strong beat, −2.5 non-chord on strong beat)
2. **Contour** (arch/wave/ascend/descend) — push toward target register
3. **Interval scoring** — R&B tapping style, pentatonic biased:
   - Unison: −4.0
   - m3 (3st): +4.5 ← pentatonic gold
   - M3 (4st): +5.0 ← tapping signature
   - P4 (5st): +4.0
   - Chromatic: +2.5 (lower than steps)
4. **Leap Debt** — after leap ≥5st, `leapDebt=2` hard-blocks next 2 leaps (−5.0)
5. **Post-leap resolution** — step back opposite direction: +5.0
6. **Neighbor note** — CT→step→CT: +2.0
7. **Approach note** — 1-2st below chord tone on weak beat: +1.5
8. **Direction streak** — after 3+ steps same direction: increasing penalty
9. **Pitch repetition** — unison: −4, prev−2: −2.5

Softmax temperature: **0.55** on strong beats (deterministic), **1.5** on weak beats.

### Musicality upgrades (2026-07)

- **Drift-free rhythm:** `nextRhythmStep` schedules from the previous *scheduled* time (not the late RAF frame); spawn loop uses a 90ms lookahead and passes an exact audio-clock `when` to `playString` — notes land sample-accurate on the 16th grid
- **Bar-based phrases:** `melodyState.phraseProgress` driven by a RAF phrase clock (`melodySettings.phrase` bars), so contours/resolutions align with the bar grid; `phrasePos` (note count) kept for `adaptiveRegisterMelody`
- **Dynamics:** velocity = `beatStrength(step16)` accent × phrase swell (crescendo to phrase peak); velocity also maps to lowpass brightness in `playString`
- **Riffs keep their rhythm:** `melodyState.rhythmHistory` recorded per note; captured riffs replay their own `[onB,offB]` steps and match by true pitch distance (not pitch class)
- **Phrase-final notes** sustain 2.5× instead of tapping off
- **Chord anticipation:** `nextChordInfo()` predicts next bar's chord; beat 4 scores approach/landing on its tones
- **Pattern switches only at period boundaries** (`breatheRhythm.patternSwitchArmed`, set by `periodAdvanceBar`)
- **Weak beats allow repeated notes** (unison penalty −1 weak / −4 strong)

---

## Synth Pad Engine

**Voicing modes** (all with humanization H() = ±15ms):

| Mode | Description |
|------|-------------|
| `block` | 4 comping patterns per bar (normal/anticipation/offbeat/split) |
| `arp-up` | Ascending, alternates direction each bar + swing |
| `arp-down` | Descending |
| `arp-updown` | R→3→5→7→R8va→7→5→3, velocity peaks at octave root |
| `strum` | 18–35ms spread per string, velocity tapers, alternates up/down |

**Pad sustain:** Block+Pad mode only re-triggers when chord changes or after random 2–4 bar hold (`synth._holdBars`). Attack: 3.5s slow swell. Filter: 280Hz→2200Hz sweep.

**Scale mode:** Reads `DIATONIC_SCALES[scale]` → correct chord quality per degree.
Harmonic rhythm from `HARMONIC_RHYTHM_PATTERNS` — chords hold 1–2 bars before advancing.

---

## Beat Engine

**Physical drum synthesis:**
- **Kick:** Sub sine (180→45Hz) + 8ms click noise burst + 55Hz membrane ring
- **Snare:** Dual-band noise (180Hz + 3.5kHz) + snap body oscillator + ghost room tail
- **Hi-hat:** 6 inharmonic square oscillators [320,539,654,843,1212,1678Hz] + noise shimmer
- **Bass:** Sine fundamental + triangle harmonic + pitch slide glide

**Pattern density:** Minimal lo-fi (chill/bounce/sleepy). No hh2/perc by default.
Quarter-note hi-hat only. Kick on 1 (+ 3 in bounce). Snare on 2&4.

**Bass toggle:** `lofi.bassOn` — individual on/off.

**Step bypass:** `stepBypassed[track][stepIdx]` — click any grid cell to toggle mute.

---

## Period Memory System

4/8/12/16 bar musical arcs (randomly chosen each period):

- **First half:** Free melody, all notes recorded into `periodState.firstHalf[]`
- **Second half:** `periodGetReplayPitch()` returns stored pitches; `pickMelodicDot` finds nearest matching dot (circular pitch distance ≤ 6st)
- After replaying all notes: 60% loop again, 40% break out to free melody
- Period end: reset, 40% chance change pedal tone, choose next period length

---

## Keyboard Controls

| Key | Action |
|-----|--------|
| `Space` | Toggle Breathe on/off |
| `↑↓←→` | Move keyboard focus to adjacent dot (directional nearest-neighbor) |
| `Enter` | Play focused dot + seed melody from that note |
| Fast triple Enter (< 1.5s) | Capture 3-note motif → reset Period, replay from bar 1 |

Focused dot shows purple outline ring (`.kb-focus` CSS class).

---

## Fretboard Click (Interactive)

Click anywhere on fretboard while Breathe is ON:
1. Find nearest dot (≤ 80px)
2. If next bar < 80ms away → **fire immediately** (ripple animation)
3. Otherwise → show **gold pulsing indicator** (`.user-click-waiting`)
4. `lofiScheduler` fires `masterClock.pendingClick` exactly on next bar step=0
5. `spawnUserStar()` seeds melody; next spawn aligned to next bar boundary

---

## Known Issues / Technical Debt

- `pickMelodicDot` is called twice (once wrapped for period, once original) due to patching pattern — consolidate into single function
- `buildPattern()` is also wrapped (`_origBuildPattern`) — step bypass could be integrated more cleanly
- `playString` is wrapped for viola mode — if instrument switching is expanded, consider a dispatch table instead of wrapping chain
- Period replay only does pitch-class matching (circular), not exact position — on sparse scales this can create duplicate dot selections
- `barStartRAF` calibration assumes stable RAF timing; on tab-switch (browser throttling) the timing may drift — add a re-calibration check when `document.visibilityState` returns to `visible`

---

## Files

```
guitar-fretboard.html    — entire app, single file
HANDOFF.md               — this document
```

---

## Suggested Next Steps

1. **Re-calibrate on tab focus** — `document.addEventListener('visibilitychange', ...)` to reset `barStartRAF` when tab comes back
2. **MIDI output** — Web MIDI API to route notes to external synths
3. **Export / record** — capture Web Audio output via `MediaRecorder`
4. **Chord progression UI** — visual timeline showing where Period is, which chord is active
5. **Mobile touch polish** — two-finger swipe to scroll fretboard, tap-hold for note info
