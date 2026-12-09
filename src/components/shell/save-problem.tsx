"use client";

import { dismissSaveProblem, useSaveProblem, type SaveProblem } from "@/lib/db/store";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/surface";

const TEXT: Record<SaveProblem, { title: string; body: string }> = {
  dropped: { title: "A change was not saved", body: "Someone else changed the same thing first. Check the page and try again." },
  offline: { title: "Not saved for others yet", body: "The shared data can't be reached. Keep this page open and it will retry." },
  full: { title: "This browser's storage is full", body: "Recent changes may be lost if you reload." },
};

/** Says so when something the person did may not have been kept. */
export function SaveProblemNotice() {
  const problem = useSaveProblem();
  if (!problem) return null;
  return (
    <div role="alert" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-lg bg-card shadow-lift">
      <Notice tone="warn" icon="alert" title={TEXT[problem].title}>
        {TEXT[problem].body}
        <Button variant="quiet" size="sm" className="mt-1 block" onClick={dismissSaveProblem}>
          Dismiss
        </Button>
      </Notice>
    </div>
  );
}
