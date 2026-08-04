"use client";

import { useEffect, useRef, useState } from "react";
import { LEVELS } from "@/game/levels";
import type { QuestionPrompt } from "@/game/engine";

export default function QuestionModal({
  question,
  onAnswer,
  onDismiss,
}: {
  question: QuestionPrompt;
  /** @returns true if the answer was accepted. */
  onAnswer: (value: string) => boolean;
  onDismiss: () => void;
}) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // GameCanvas keys this component on the question index, so a different
  // question remounts it and the box starts empty without an effect.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Listen on the window rather than the dialog: Escape must dismiss even if
  // focus has left the input. The engine never sees it -- InputController
  // ignores key events from text fields, and ignores Escape while a question
  // is open -- so this is the only handler.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDismiss]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    // On a correct answer the engine clears `question` and this unmounts, so
    // only the rejection path needs handling here.
    if (!onAnswer(value)) {
      setValue("");
      inputRef.current?.focus();
    }
  };

  const levelName = LEVELS.find((l) => l.id === question.level)?.name ?? "";

  return (
    <div
      className="absolute inset-0 z-10 flex items-center justify-center overflow-y-auto bg-background/90 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="question-clue"
    >
      <div className="w-full max-w-sm rounded-lg border border-border bg-surface p-5 shadow-2xl">
        <div className="text-[11px] uppercase tracking-wider text-muted mb-2">
          {levelName} · {question.length} letters
        </div>

        <p id="question-clue" className="text-base leading-relaxed mb-4">
          {question.clue}
        </p>

        <form onSubmit={submit}>
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="Your answer"
            aria-label="Your answer"
            className={`w-full rounded-md border bg-background px-3 py-2 text-sm uppercase tracking-wide outline-none transition-colors ${
              question.attempts > 0
                ? "border-red-500/70 focus:border-red-400"
                : "border-border focus:border-accent"
            }`}
          />

          <div
            className="mt-2 h-4 text-xs text-red-400"
            aria-live="polite"
            role="status"
          >
            {question.attempts > 0 && (
              <>
                Not quite{question.lastWrong ? ` — “${question.lastWrong}”` : ""}. Try again.
              </>
            )}
          </div>

          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted hover:text-foreground hover:border-muted"
            >
              Walk away
            </button>
            <button
              type="submit"
              disabled={!value.trim()}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-background disabled:opacity-40"
            >
              Answer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
