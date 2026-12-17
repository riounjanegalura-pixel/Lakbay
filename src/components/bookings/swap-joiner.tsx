"use client";

import { useState, type FormEvent } from "react";
import { repo, swapRefusal, type BookingView, type DbState } from "@/lib/db/repo";
import { errorText } from "@/components/organizer/kit";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { Notice } from "@/components/ui/surface";

/** Give a seat to someone else instead of losing it. The organizer approves. */
export function SwapJoiner({ db, v, userId }: { db: DbState; v: BookingView; userId: string }) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [name, setName] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const b = v.booking;
  if (swapRefusal(db, b.id) !== null) return null;
  if (b.swap) {
    return (
      <p className="mt-2 flex gap-2 text-sm text-ink-2" role="status">
        <Icon name="clock" size={16} className="mt-0.5 flex-none text-warn" />
        <span>
          Waiting for {v.trip.organizer.brand} to approve: {b.travelerNames[b.swap.index]} to {b.swap.name}.
        </span>
      </p>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    try {
      repo.requestSwap({ bookingId: b.id, travelerId: userId, index, name, birthdate });
      setName("");
      setBirthdate("");
      setError(null);
      setOpen(false);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <>
      <Button variant="quiet" size="sm" className="mt-2" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Icon name="users" size={16} />
        Someone else going instead?
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Change a joiner" description="Your price and payments stay the same. The organizer approves the change." dismiss="closerequest">
        <form noValidate onSubmit={submit} aria-label="Change a joiner" className="space-y-4">
          <Field label="Who can't go?">
            {(ids) => (
              <Select {...ids} value={index} onChange={(e) => setIndex(Number(e.target.value))}>
                {b.travelerNames.map((n, i) => (
                  <option key={`${n}-${i}`} value={i}>
                    {n}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="New joiner's full name" hint="As on a government ID.">
            {(ids) => <Input {...ids} placeholder="Juan Dela Cruz" value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Field label="New joiner's birth date">{(ids) => <Input {...ids} type="date" value={birthdate} onChange={(e) => setBirthdate(e.target.value)} />}</Field>
          {error ? (
            <div role="alert">
              <Notice tone="danger" icon="alert" title="Not sent">
                {error}
              </Notice>
            </div>
          ) : null}
          <Button type="submit" variant="primary" block>
            Ask the organizer
          </Button>
        </form>
      </Sheet>
    </>
  );
}
