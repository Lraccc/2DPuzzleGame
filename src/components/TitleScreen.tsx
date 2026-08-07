"use client";

import type { ReactNode } from "react";

import { LEVELS } from "@/game/levels";

/**
 * The screen before the game.
 *
 * It covers the canvas rather than replacing it, so the engine can load its
 * sprites and build its tile art behind the panel while the player reads. The
 * Start button stays disabled until that finishes, which also means the click
 * that dismisses this screen is a real user gesture -- the one thing the audio
 * context needs before a browser will let it make a sound.
 *
 * Everything here is sized off `vh` rather than fixed rem, because the box this
 * sits in is `min(100vh - 19rem, 960px)` tall. Scaling type, tiles and gaps with
 * the viewport is what fits the whole screen on one page. The `overflow-y-auto`
 * is only a floor for a phone small enough that even the scaled-down layout runs
 * past the box -- clipping the Start button off the bottom would be worse.
 */

/** The wordmark. Both words are nine letters and both carry an R in the
 *  eighth slot, so the two rows can cross there the way the map's words do. */
const TOP = "CROSSWORD";
const BOTTOM = "ADVENTURE";
const CROSS = 7;

/** One letter of the wordmark, dropped in on a per-tile delay. */
function LetterTile({
  letter,
  index,
  row,
  crossing,
}: {
  letter: string;
  index: number;
  row: number;
  crossing: boolean;
}) {
  return (
    <span
      className={[
        "grid size-[clamp(1.35rem,min(6.2vw,5vh),2.6rem)] place-items-center",
        "rounded-[3px] border text-[clamp(0.7rem,min(3.1vw,2.5vh),1.3rem)] font-bold leading-none",
        crossing
          ? "title-cross border-accent bg-accent text-background"
          : "title-tile border-border bg-surface text-foreground",
      ].join(" ")}
      style={{ animationDelay: `${(row * BOTTOM.length + index) * 45}ms` }}
    >
      {letter}
    </span>
  );
}

/** The loop the game runs on, one card per beat. */
const STEPS = [
  { verb: "Walk", text: "Pale flagstone only. The corridor is one tile wide." },
  { verb: "Answer", text: "A gate asks for the word sealed beneath it." },
  { verb: "Uncover", text: "Walk an unlocked word to reveal its letters." },
  { verb: "Open", text: "Clear every word in a region and its door unseals." },
];

/** The colour each region reads as on the map. */
const REGION_TINT = [
  "border-sky-400/35 bg-sky-400/5 text-sky-200/90",
  "border-orange-400/35 bg-orange-400/5 text-orange-200/90",
  "border-emerald-400/35 bg-emerald-400/5 text-emerald-200/90",
];

export default function TitleScreen({
  ready,
  progress,
  onStart,
}: {
  ready: boolean;
  progress: number;
  onStart: () => void;
}) {
  return (
    <div className="absolute inset-0 z-20 overflow-y-auto bg-background/95">
      {/* Decoration only -- pinned behind the content, never in the a11y tree. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="title-grid absolute inset-0" />
        <div className="absolute -top-1/4 left-1/2 h-[70%] w-[120%] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(242,180,92,0.16),transparent_65%)]" />
        <div className="absolute -bottom-1/3 left-1/2 h-[70%] w-[110%] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(120,80,190,0.16),transparent_65%)]" />
      </div>

      <div className="relative flex min-h-full flex-col justify-center gap-[clamp(0.5rem,2.1vh,1.25rem)] px-[clamp(1rem,4vw,2.5rem)] py-[clamp(0.75rem,2.5vh,2rem)]">
        {/* --- Wordmark ------------------------------------------------ */}
        <div className="title-float">
          <p className="text-[11px] uppercase tracking-[0.3em] text-muted">
            A crossword-reveal maze
          </p>

          <h2 className="sr-only">Crossword Adventure</h2>
          <div aria-hidden className="mt-2 space-y-1.5">
            {[TOP, BOTTOM].map((word, row) => (
              <div key={word} className="flex gap-1.5">
                {word.split("").map((c, i) => (
                  <LetterTile
                    key={i}
                    letter={c}
                    index={i}
                    row={row}
                    crossing={i === CROSS}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* --- Story --------------------------------------------------- */}
        <div className="flex items-center gap-3">
          <div
            aria-hidden
            className="title-warrior hidden size-[clamp(2.5rem,7vh,3.75rem)] shrink-0 sm:block"
          />
          <p className="border-l-2 border-accent-dim pl-3 text-[clamp(0.75rem,1.7vh,0.9rem)] leading-snug text-foreground/90">
            The princess is sealed at the far end of{" "}
            <span className="font-medium text-accent">The Overgrowth</span>, and
            every road to her is buried under stone.
          </p>
        </div>

        {/* --- The loop ------------------------------------------------ */}
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STEPS.map((step, i) => (
            <li
              key={step.verb}
              className="rounded-md border border-border/70 bg-surface/60 p-2.5 backdrop-blur-sm"
            >
              <div className="flex items-center gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-[3px] border border-accent-dim bg-background font-mono text-[10px] font-bold text-accent">
                  {i + 1}
                </span>
                <span className="text-xs font-semibold tracking-wide">
                  {step.verb}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-muted">
                {step.text}
              </p>
            </li>
          ))}
        </ol>

        {/* --- The route ----------------------------------------------- */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {LEVELS.map((l, i) => (
            <span key={l.id} className="flex items-center gap-2">
              {i > 0 && (
                <span aria-hidden className="text-xs text-muted">
                  →
                </span>
              )}
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide ${REGION_TINT[i]}`}
              >
                {l.name}
              </span>
            </span>
          ))}
        </div>

        {/* --- Start --------------------------------------------------- */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <button
            type="button"
            onClick={onStart}
            disabled={!ready}
            className="title-start group rounded-md bg-gradient-to-b from-accent to-[#d99435] px-6 py-2.5 text-sm font-bold tracking-wide text-background transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-progress disabled:from-border disabled:to-border disabled:text-muted"
          >
            {ready ? (
              <>
                Start the rescue
                <span
                  aria-hidden
                  className="ml-2 inline-block transition-transform group-hover:translate-x-1"
                >
                  →
                </span>
              </>
            ) : (
              "Loading…"
            )}
          </button>

          {ready ? (
            <p className="text-[11px] text-muted">
              <Key>WASD</Key> <Key>↑↓←→</Key> move · <Key>M</Key> map ·{" "}
              <Key>Esc</Key> pause
            </p>
          ) : (
            <div className="flex items-center gap-3">
              <div className="h-1.5 w-32 overflow-hidden rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-150"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              <span className="font-mono text-xs tabular-nums text-muted">
                {Math.round(progress * 100)}%
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** A keycap. Styled as a crossword tile so the whole screen speaks one language. */
function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-[3px] border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-foreground/80">
      {children}
    </kbd>
  );
}
