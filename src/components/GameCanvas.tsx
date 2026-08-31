"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GameEngine, emptySnapshot, type GameSnapshot } from "@/game/engine";
import type { Direction } from "@/game/constants";
import { formatDuration } from "@/lib/time";
import BadgeCase from "./BadgeCase";
import CheatModal from "./CheatModal";
import Hud from "./Hud";
import StageCleared, { type RewardChoice } from "./StageCleared";
import StageProgress from "./StageProgress";
import QuestionModal, { type SpeedBonusReward } from "./QuestionModal";
import TitleScreen from "./TitleScreen";
import TouchControls from "./TouchControls";
import { useElapsedMs } from "./useElapsedMs";

/**
 * Always-visible run clock, pinned over the game view itself rather than
 * living only in the `Hud` sidebar -- on a phone the sidebar sits below the
 * fold while playing, so the sidebar's own "Time" stat alone would leave the
 * player with no clock in view during the run. `pointer-events-none` so it
 * never intercepts a click meant for the canvas underneath; a modest z-index
 * so any modal (QuestionModal, StageCleared, CheatModal) still lands on top
 * of it instead of the two competing for the same corner.
 */
function TimerBadge({ getElapsedMs }: { getElapsedMs: () => number }) {
  const ms = useElapsedMs(getElapsedMs);
  return (
    <div className="pointer-events-none absolute left-3 top-3 z-[5] rounded-md bg-background/80 px-2.5 py-1 text-sm font-semibold tabular-nums text-foreground shadow-lg">
      ⏱ {formatDuration(ms)}
    </div>
  );
}

export default function GameCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [snapshot, setSnapshot] = useState<GameSnapshot>(emptySnapshot);
  const [started, setStarted] = useState(false);
  const [dismissedSeq, setDismissedSeq] = useState(0);

  // Badge Case: a passive view, so it gets its own open/closed flag rather
  // than an engine snapshot field -- opening it never suspends or otherwise
  // touches the simulation.
  const [badgeCaseOpen, setBadgeCaseOpen] = useState(false);

  const [dismissedNotice, setDismissedNotice] = useState(0);

  // Derived, not stored: the banner is visible whenever a word has been
  // uncovered that the timer below has not yet dismissed.
  const toast = snapshot.revealSeq > dismissedSeq ? snapshot.lastFound : null;
  const notice = snapshot.noticeSeq > dismissedNotice ? snapshot.notice : null;
  const clearedStage =
    snapshot.stageCleared === null
      ? null
      : (snapshot.stages.find((s) => s.id === snapshot.stageCleared) ?? null);
  const clearedStageIsFinal = clearedStage !== null && clearedStage.id === snapshot.stages.length;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // A fresh engine per mount. React StrictMode mounts twice in development,
    // and two live rAF loops would run the game at double speed.
    // Constructed paused: it loads and renders the first frame behind the title
    // screen, so Start drops the player straight into a live map.
    const engine = new GameEngine(canvas, setSnapshot);
    engineRef.current = engine;

    // Size the viewport before the first frame, then track the box. The engine
    // rebuilds its buffer so the art is never scaled -- a wider window shows
    // more of the map rather than a blown-up picture of the same corner.
    const stage = stageRef.current;
    const measure = () => {
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) engine.resize(rect.width, rect.height);
    };
    measure();
    void engine.start();

    const observer = stage ? new ResizeObserver(measure) : null;
    if (stage && observer) observer.observe(stage);

    return () => {
      observer?.disconnect();
      engine.stop();
      engineRef.current = null;
    };
  }, []);

  // Announce each newly uncovered word, then dismiss it.
  const revealSeq = snapshot.revealSeq;
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setDismissedSeq(revealSeq), 2200);
    return () => clearTimeout(timer);
  }, [toast, revealSeq]);

  const noticeSeq = snapshot.noticeSeq;
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setDismissedNotice(noticeSeq), 3200);
    return () => clearTimeout(timer);
  }, [notice, noticeSeq]);

  // The final region's clear is the one StageCleared screen that ends the
  // run rather than handing control back to the same map, so leaving it
  // returns to the title screen instead of just dismissing the banner.
  const handleAcknowledgeStage = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (clearedStageIsFinal) {
      engine.returnToTitle();
      setStarted(false);
    } else {
      engine.acknowledgeStage();
    }
  }, [clearedStageIsFinal]);

  const handleStart = useCallback(() => {
    setStarted(true);
    engineRef.current?.begin();
  }, []);

  const handleTouch = useCallback((dir: Direction, pressed: boolean) => {
    engineRef.current?.input.setTouch(dir, pressed);
  }, []);

  // Stable identities: QuestionModal registers a window listener keyed on
  // onDismiss, so an inline arrow would re-subscribe on every render.
  const handleAnswer = useCallback(
    (value: string) => engineRef.current?.answerQuestion(value) ?? false,
    [],
  );
  const handleDismiss = useCallback(() => engineRef.current?.dismissQuestion(), []);
  const handleHint = useCallback(() => {
    engineRef.current?.takeHint();
  }, []);

  // Stable identities, same reasoning as handleAnswer above: QuestionModal's
  // polling effect restarts its rAF loop whenever either of these changes.
  const getQuestionRemainingMs = useCallback(
    () => engineRef.current?.getQuestionRemainingMs() ?? null,
    [],
  );
  const getLockoutRemainingMs = useCallback(
    () => engineRef.current?.getLockoutRemainingMs() ?? null,
    [],
  );
  const getElapsedMs = useCallback(() => engineRef.current?.getElapsedMs() ?? 0, []);
  const handleUseInventoryHint = useCallback(() => {
    engineRef.current?.useInventoryHint();
  }, []);
  const handleUseTimeBoost = useCallback(() => {
    engineRef.current?.useTimeBoost();
  }, []);
  const handleUseSkipToken = useCallback(() => {
    engineRef.current?.useSkipToken();
  }, []);
  const handleChooseSpeedBonus = useCallback((reward: SpeedBonusReward) => {
    engineRef.current?.chooseSpeedBonus(reward);
  }, []);
  const handleClaimGift = useCallback((choice: RewardChoice) => {
    engineRef.current?.claimGift(choice);
  }, []);

  const handleCheat = useCallback(
    (password: string) => engineRef.current?.submitCheat(password) ?? false,
    [],
  );
  const handleCheatDismiss = useCallback(() => {
    engineRef.current?.closeCheatPrompt();
  }, []);

  // Stable identities for the same reason as handleDismiss above: BadgeCase
  // keys its Escape-to-close listener on `onClose`.
  const handleOpenBadgeCase = useCallback(() => setBadgeCaseOpen(true), []);
  const handleCloseBadgeCase = useCallback(() => setBadgeCaseOpen(false), []);

  const { status, progress, error, paused } = snapshot;

  return (
    <div className="flex flex-col lg:flex-row gap-4 items-start">
      <div className="w-full lg:flex-1 min-w-0">
        <div className="relative rounded-lg border border-border bg-surface p-2 overflow-hidden">
          <div ref={stageRef} className="game-stage grid place-items-center">
            <canvas ref={canvasRef} className="game-canvas" />
          </div>

          {started && status === "ready" && <TimerBadge getElapsedMs={getElapsedMs} />}

          {status === "loading" && (
            <Overlay>
              <p className="text-sm text-muted mb-3">Loading sprites…</p>
              <div className="h-1 w-48 rounded-full bg-border overflow-hidden">
                <div
                  className="h-full bg-accent transition-[width] duration-150"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            </Overlay>
          )}

          {status === "error" && (
            <Overlay>
              <p className="text-sm text-red-400 max-w-xs text-center">{error}</p>
            </Overlay>
          )}

          {status === "ready" && snapshot.question && (
            <QuestionModal
              key={snapshot.question.index}
              question={snapshot.question}
              onAnswer={handleAnswer}
              onHint={handleHint}
              onDismiss={handleDismiss}
              getQuestionRemainingMs={getQuestionRemainingMs}
              getLockoutRemainingMs={getLockoutRemainingMs}
              inventoryHints={snapshot.inventoryHints}
              inventoryTimeBoosts={snapshot.inventoryTimeBoosts}
              inventorySkipTokens={snapshot.inventorySkipTokens}
              onUseInventoryHint={handleUseInventoryHint}
              onUseTimeBoost={handleUseTimeBoost}
              onUseSkipToken={handleUseSkipToken}
              speedBonusAvailable={snapshot.speedBonusPending}
              onChooseSpeedBonus={handleChooseSpeedBonus}
            />
          )}

          {status === "ready" && snapshot.cheatPrompt && (
            <CheatModal onSubmit={handleCheat} onDismiss={handleCheatDismiss} />
          )}

          {started && status === "ready" && paused && !snapshot.question && (
            <Overlay>
              <p className="text-lg font-semibold mb-1">Paused</p>
              <p className="text-xs text-muted">Press Esc or P to resume</p>
            </Overlay>
          )}

          {status === "ready" && clearedStage && (
            <StageCleared
              stage={clearedStage}
              score={snapshot.score}
              bestStreak={snapshot.bestStreak}
              isFinal={clearedStageIsFinal}
              cheated={snapshot.cheat}
              onDismiss={handleAcknowledgeStage}
              onClaimGift={handleClaimGift}
              runBadgeTier={snapshot.runBadgeTier ?? undefined}
              bestBadgeTier={snapshot.bestBadgeTier}
              timeMs={snapshot.stageClearedTimeMs}
              bestTimeMs={snapshot.bestTimeMs}
            />
          )}

          {toast && (
            <div className="absolute left-1/2 top-4 -translate-x-1/2 rounded-md bg-accent-dim px-3 py-1.5 text-sm font-semibold text-accent shadow-lg">
              {toast}
            </div>
          )}

          {notice && (
            <div className="absolute left-1/2 bottom-4 -translate-x-1/2 max-w-[90%] rounded-md border border-red-500/40 bg-background/95 px-3 py-1.5 text-center text-xs font-medium text-red-300 shadow-lg">
              {notice}
            </div>
          )}

          {/* Last, so it stacks over every other overlay. */}
          {!started && status !== "error" && (
            <TitleScreen
              ready={status === "ready"}
              progress={progress}
              onStart={handleStart}
            />
          )}

          {/* z-40 in BadgeCase itself, strictly above QuestionModal (z-10),
              StageCleared/TitleScreen (z-20) and CheatModal (z-30), so it is
              always reachable and never collides with whichever of those
              also happens to be mounted. */}
          {badgeCaseOpen && (
            <BadgeCase
              bestTier={snapshot.bestBadgeTier}
              bestTimeMs={snapshot.bestTimeMs}
              onClose={handleCloseBadgeCase}
            />
          )}
        </div>

        {/* Directly under the canvas: on a phone anything below the controls
            row falls under the fold and cannot be reached while playing. */}
        <TouchControls onPress={handleTouch} />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <StageProgress
            stages={snapshot.stages}
            current={snapshot.level}
            disabled={status !== "ready" || !started}
            onWarp={(id) => engineRef.current?.warpTo(id)}
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              aria-pressed={snapshot.muted}
              title={snapshot.muted ? "Turn sound on" : "Turn sound off"}
              className="rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted hover:text-foreground hover:border-muted"
            >
              {snapshot.muted ? "🔇 Sound off" : "🔊 Sound on"}
            </button>
            <button
              type="button"
              disabled={status !== "ready" || !started}
              onClick={() => engineRef.current?.togglePause()}
              className="rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted hover:text-foreground hover:border-muted disabled:opacity-40"
            >
              {paused ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              disabled={status !== "ready" || !started}
              onClick={() => engineRef.current?.reset()}
              className="rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted hover:text-foreground hover:border-muted disabled:opacity-40"
            >
              Restart
            </button>
            {/* No status/started gate, matching Mute: a passive view, safe to
                open from the title screen or mid-run alike. Disabled while a
                question is open, though -- QuestionModal's own Escape
                listener fires on `inQuestion` regardless of what else is
                mounted, so letting BadgeCase open at the same time would make
                closing it (Escape) also silently dismiss the open question. */}
            <button
              type="button"
              disabled={!!snapshot.question}
              onClick={handleOpenBadgeCase}
              title="View earned badges"
              className="rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted hover:text-foreground hover:border-muted disabled:opacity-40"
            >
              🏅 Badges
            </button>
          </div>
        </div>

        <p className="mt-3 text-xs text-muted">
          <kbd className="font-mono">WASD</kbd> or arrow keys to move ·{" "}
          <kbd className="font-mono">M</kbd> toggles the map ·{" "}
          <kbd className="font-mono">Esc</kbd> / <kbd className="font-mono">P</kbd> to
          pause. Walk into a gate to be asked what is written underneath it. Answer
          correctly and that word&rsquo;s tiles unlock — then walk through them to
          reveal the letters. Solve every word in a region to open the sealed door
          onward.
        </p>
      </div>

      <Hud
        snapshot={snapshot}
        inventoryHints={snapshot.inventoryHints}
        inventoryTimeBoosts={snapshot.inventoryTimeBoosts}
        inventorySkipTokens={snapshot.inventorySkipTokens}
        getElapsedMs={getElapsedMs}
      />
    </div>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-background/85">
      {children}
    </div>
  );
}
