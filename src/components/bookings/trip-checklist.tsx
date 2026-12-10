"use client";

import { useState, type FormEvent } from "react";
import { checklistOf, repo, type BookingView, type ChecklistItem } from "@/lib/db/repo";
import { formatPeso, formatTime } from "@/lib/format";
import { errorText } from "@/components/organizer/kit";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";

const GROUPS: { id: ChecklistItem["group"]; title: string }[] = [
  { id: "bring", title: "Pack and bring" },
  { id: "budget", title: "Not included, so budget for" },
  { id: "own", title: "My reminders" },
];

/** Trip preparation on an accepted booking: tick things off and add your own reminders. */
/** `showMeet` is off when the Meet-up card above already says where and when to meet. */
export function TripChecklist({ v, userId, showMeet = true }: { v: BookingView; userId: string; showMeet?: boolean }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const b = v.booking;
  const c = v.trip.c;
  const items = checklistOf(b, c);
  const done = items.filter((i) => i.done).length;
  const ids = { bookingId: b.id, travelerId: userId };

  const add = (e: FormEvent) => {
    e.preventDefault();
    try {
      repo.addChecklistItem({ ...ids, text });
      setText("");
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <section aria-labelledby="prep-h" className="rounded-lg border border-line bg-card p-5 shadow-paper sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="prep-h" className="text-xl font-bold">
          Trip checklist
        </h2>
        <p className="font-mono text-sm font-semibold tabular text-ink-2">
          {done} of {items.length} done
        </p>
      </div>
      {showMeet || c.extraCostPerSeat ? (
        <p className="mt-1 text-ink-2">
          {showMeet ? (
            <>
              Meet at {c.meetingPoint}
              {c.callTime ? `. Call time ${formatTime(c.callTime)}` : ""}.
            </>
          ) : null}
          {c.extraCostPerSeat ? `${showMeet ? " " : ""}The organizer suggests about ${formatPeso(c.extraCostPerSeat)} extra per joiner.` : ""}
        </p>
      ) : null}

      {c.inclusions.length ? (
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-ink-3">Already included, no need to bring or pay</h3>
          <ul className="mt-1 space-y-1">
            {c.inclusions.map((x) => (
              <li key={x} className="flex gap-2.5">
                <Icon name="check" size={18} className="mt-0.5 flex-none text-ok" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{x}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {GROUPS.map((g) => {
        const rows = items.filter((i) => i.group === g.id);
        if (!rows.length) return null;
        return (
          <fieldset key={g.id} className="mt-4">
            <legend className="text-sm font-semibold text-ink-3">{g.title}</legend>
            <ul className="mt-1">
              {rows.map((i) => (
                <li key={i.key} className="flex items-center gap-2">
                  <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-[1.125rem] flex-none"
                      checked={i.done}
                      onChange={(e) => repo.setChecklistItem({ ...ids, key: i.key, done: e.target.checked })}
                    />
                    <span className={i.done ? "min-w-0 text-ink-3 line-through [overflow-wrap:anywhere]" : "min-w-0 [overflow-wrap:anywhere]"}>{i.text}</span>
                  </label>
                  {i.group === "own" ? (
                    <Button variant="quiet" size="sm" onClick={() => repo.removeChecklistItem({ ...ids, id: i.key.slice("own:".length) })}>
                      <Icon name="x" size={16} />
                      <span className="sr-only">Remove {i.text}</span>
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </fieldset>
        );
      })}

      <form onSubmit={add} className="mt-4 border-t border-line pt-4">
        {/* The button shares the control's row, so the hint and error sit under both and never move it. */}
        <Field label="Add a reminder" hint="For example: withdraw cash, charge the power bank." error={error ?? undefined}>
          {(f) => (
            <div className="flex gap-2">
              <Input {...f} className="min-w-0 flex-1" value={text} maxLength={120} onChange={(e) => setText(e.target.value)} />
              <Button type="submit" variant="secondary" className="flex-none">
                <Icon name="plus" size={18} />
                Add
              </Button>
            </div>
          )}
        </Field>
      </form>
    </section>
  );
}
