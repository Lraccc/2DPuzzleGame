"use client";

import { LEVELS } from "@/game/levels";

export default function LevelSelect({
  current,
  onWarp,
  disabled,
}: {
  current: number;
  onWarp: (levelId: number) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] uppercase tracking-wider text-muted mr-1">Warp to</span>
      {LEVELS.map((level) => (
        <button
          key={level.id}
          type="button"
          disabled={disabled}
          onClick={() => onWarp(level.id)}
          className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
            current === level.id
              ? "border-accent text-accent bg-accent-dim/30"
              : "border-border text-muted hover:text-foreground hover:border-muted"
          }`}
        >
          {level.name}
        </button>
      ))}
    </div>
  );
}
