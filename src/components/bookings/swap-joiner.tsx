"use client";

import { useRef, useState, type FormEvent } from "react";
import { repo, swapRefusal, type BookingView, type DbState } from "@/lib/db/repo";
import { ReceiptUpload, type Receipt } from "@/components/bookings/receipt-upload";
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
  const [idFile, setIdFile] = useState<Receipt | null>(null);
  const [idError, setIdError] = useState<string | null>(null);
  const idRef = useRef<HTMLInputElement>(null);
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

  /** The ID is only needed to decide, so it never outlives the sheet. */
  const close = () => {
    setIdFile(null);
    setIdError(null);
    setOpen(false);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!idFile?.data) {
      // Name and birth date come first, as the rules check them; the ID is asked for once they look right.
      if (name.trim().length < 2) setError("Enter the new joiner's full name.");
      else if (!birthdate) setError("Enter the new joiner's birth date.");
      else {
        setError(null);
        setIdError("Upload the new joiner's ID.");
        idRef.current?.focus();
      }
      return;
    }
    try {
      repo.requestSwap({ bookingId: b.id, travelerId: userId, index, name, birthdate, idFile: { name: idFile.name, data: idFile.data } });
      setName("");
      setBirthdate("");
      setError(null);
      close();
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
      <Sheet open={open} onClose={close} title="Change a joiner" description="Your price and payments stay the same. The organizer approves the change." dismiss="closerequest">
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
          <ReceiptUpload
            label="New joiner's ID"
            what="ID"
            hint="A photo (JPG, PNG, WEBP) up to 10 MB, or a PDF under 300 KB, of a government ID that shows the name and birth date. The organizer checks it, then it is deleted. This data is not private yet, so use a sample ID, not a real one."
            value={idFile}
            onChange={(f) => {
              setIdFile(f);
              if (f) setIdError(null);
            }}
            error={idError}
            onError={setIdError}
            inputRef={idRef}
          />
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
