"use client";

/**
 * "Your change was not saved": a change made in this tab that newer shared data
 * refused during sync (for example the last seat went to someone else first).
 * Mounted once from the root layout, so it shows on every page for every role.
 * The same stack holds the offline and storage-full warning (save-problem.tsx).
 * Floats above the phone tab bar (and the Book/Pay submit bar), bottom right
 * from 768px. Nothing on the server or with nothing to say.
 */
import { useRef } from "react";
import { repo, useSyncNotices } from "@/lib/db/repo";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/surface";
import { useSaveProblem } from "@/lib/db/store";
import { SaveProblemNotice } from "./save-problem";

export function SyncNotices() {
  const notices = useSyncNotices();
  const problem = useSaveProblem();
  const list = useRef<HTMLDivElement>(null);
  if (!notices.length && !problem) return null;

  /** Keep keyboard focus in place: on the next notice's Dismiss button, else on the page's main content. */
  function dismiss(id: number) {
    const at = notices.findIndex((n) => n.id === id);
    const next = notices[at + 1] ?? notices[at - 1];
    const button = next ? list.current?.querySelector<HTMLButtonElement>(`[data-notice="${next.id}"] button`) : null;
    const main = document.getElementById("main");
    if (button) button.focus();
    else if (main) {
      if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1"); // so it can take focus
      main.focus();
    }
    repo.dismissNotice(id);
  }

  return (
    <div ref={list} className="sync-notices">
      {notices.map((n) => (
        <div key={n.id} role="alert" data-notice={n.id}>
          <Notice tone="danger" icon="alert" title="Your change was not saved" className="shadow-lift">
            <p>{n.reason}</p>
            <div className="mt-2">
              <Button size="sm" variant="secondary" onClick={() => dismiss(n.id)}>
                Dismiss
              </Button>
            </div>
          </Notice>
        </div>
      ))}
      <SaveProblemNotice />
    </div>
  );
}
