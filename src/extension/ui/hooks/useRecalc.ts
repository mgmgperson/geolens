import { useCallback, useState } from "react";
import { log } from "../../../core/logger";
import { recalcAllStats } from "../../../storage/migrations";

export type RecalcState = "idle" | "running" | "done";

export function useRecalc(onAfterRecalc?: () => Promise<void> | void) {
  const [recalcState, setRecalcState] = useState<RecalcState>("idle");

  const handleRecalc = useCallback(async () => {
    if (recalcState === "running") return;
    setRecalcState("running");
    try {
      await recalcAllStats();
      await onAfterRecalc?.();
      setRecalcState("done");
      setTimeout(() => setRecalcState("idle"), 2000);
    } catch (e) {
      log.error("Recalc failed:", e);
      setRecalcState("idle");
    }
  }, [recalcState, onAfterRecalc]);

  return { recalcState, handleRecalc };
}
