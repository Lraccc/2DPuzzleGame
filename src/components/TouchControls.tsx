"use client";

import { useEffect, useState } from "react";
import type { Direction } from "@/game/constants";

const BUTTONS: { dir: Direction; label: string; cell: string }[] = [
  { dir: "up", label: "▲", cell: "col-start-2 row-start-1" },
  { dir: "left", label: "◀", cell: "col-start-1 row-start-2" },
  { dir: "right", label: "▶", cell: "col-start-3 row-start-2" },
  { dir: "down", label: "▼", cell: "col-start-2 row-start-3" },
];

/** On-screen d-pad. The Java game is keyboard-only, so this is new. */
export default function TouchControls({
  onPress,
}: {
  onPress: (dir: Direction, pressed: boolean) => void;
}) {
  const [coarse, setCoarse] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const sync = () => setCoarse(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  if (!coarse) return null;

  return (
    <div className="grid grid-cols-3 grid-rows-3 gap-2 w-44 no-select mx-auto mt-4">
      {BUTTONS.map(({ dir, label, cell }) => (
        <button
          key={dir}
          type="button"
          aria-label={`Move ${dir}`}
          className={`${cell} h-13 rounded-lg border border-border bg-surface text-lg text-foreground active:bg-accent-dim active:text-accent`}
          // Pointer events cover mouse, pen and touch, and pointercancel is what
          // fires when the browser steals the gesture for a scroll.
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onPress(dir, true);
          }}
          onPointerUp={() => onPress(dir, false)}
          onPointerCancel={() => onPress(dir, false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
