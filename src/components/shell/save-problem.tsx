"use client";

import { dismissSaveProblem, useSaveProblem, type SaveProblem } from "@/lib/db/store";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/surface";

const TEXT: Record<SaveProblem, { title: string; body: string }> = {
  offline: { title: "Not saved for others yet", body: "The shared data can't be reached. Keep this page open and it will retry." },
  full: { title: "This browser's storage is full", body: "Recent changes may be lost if you reload." },
};

/**
 * Says so when something the person did may not have been kept. Shown inside the SyncNotices stack,
 * which places it; a change that was refused is listed there with its reason.
 */
export function SaveProblemNotice() {
  const problem = useSaveProblem();
  if (!problem) return null;
  return (
    <div role="alert" className="rounded-lg bg-card shadow-lift">
      <Notice tone="warn" icon="alert" title={TEXT[problem].title}>
        {TEXT[problem].body}
        <Button variant="quiet" size="sm" className="mt-1 block" onClick={dismissSaveProblem}>
          Dismiss
        </Button>
      </Notice>
    </div>
  );
}
