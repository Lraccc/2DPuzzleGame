"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The cheat prompt, opened with the G key.
 *
 * The engine has already suspended the simulation by the time this mounts, so
 * the player is not walking into a gate while typing. It owns the password
 * check only in the sense of passing the text along -- `onSubmit` is the
 * engine's, and a wrong word never leaves this component in a different state
 * than a right one leaves the game.
 */
export default function CheatModal({
  onSubmit,
  onDismiss,
}: {
  /** @returns true if the password was accepted. */
  onSubmit: (password: string) => boolean;
  onDismiss: () => void;
}) {
  const [value, setValue] = useState("");
  const [wrong, setWrong] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // On the window, not the dialog: Escape has to close this even after a click
  // has taken focus off the input. InputController ignores keys from text
  // fields, and the engine refuses to pause while this is open, so nothing
  // downstream sees it either.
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
    // A correct password clears `cheatPrompt` on the engine and this unmounts,
    // so only the rejection needs handling here.
    if (!onSubmit(value)) {
      setWrong(true);
      setValue("");
      inputRef.current?.focus();
    }
  };

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-background/90 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cheat-title"
    >
      <div className="w-full max-w-xs rounded-lg border border-border bg-surface p-5 shadow-2xl">
        <div className="text-[11px] uppercase tracking-wider text-muted mb-1">
          Developer
        </div>
        <h2 id="cheat-title" className="text-base font-semibold mb-1">
          Enter the cheat password
        </h2>
        <p className="text-xs leading-relaxed text-muted mb-4">
          Unlocks every tile on the map — walls, gates and sealed doors all stop
          blocking, and you can walk straight to the princess.
        </p>

        <form onSubmit={submit}>
          <input
            ref={inputRef}
            type="password"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setWrong(false);
            }}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Password"
            aria-label="Cheat password"
            className={`w-full rounded-md border bg-background px-3 py-2 text-sm tracking-widest outline-none transition-colors ${
              wrong
                ? "border-red-500/70 focus:border-red-400"
                : "border-border focus:border-accent"
            }`}
          />

          <div className="mt-2 h-4 text-xs text-red-400" aria-live="polite" role="status">
            {wrong && "Wrong password."}
          </div>

          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted hover:text-foreground hover:border-muted"
            >
              Never mind
            </button>
            <button
              type="submit"
              disabled={!value.trim()}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-background disabled:opacity-40"
            >
              Unlock
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
