"use client";

import { useState, type FormEvent } from "react";
import { MAX_SEATS, repo, type BookingView } from "@/lib/db/repo";
import { formatPeso } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { Money, Notice } from "@/components/ui/surface";
import { errorText } from "./kit";

const pesos = (v: string) => (v.trim() === "" ? 0 : Number(v.replace(/[,\s₱]/g, "")));
const EMPTY = { names: [""], births: [""], phone: "", emergencyName: "", emergencyPhone: "", paid: "" };

function Problem({ text }: { text: string | null }) {
  return text ? (
    <div role="alert">
      <Notice tone="danger" icon="alert" title="Not saved">
        {text}
      </Notice>
    </div>
  ) : null;
}

/** Add someone who booked in person or by chat. */
export function AddWalkIn({
  packageId,
  organizerId,
  pricePerSeat,
  slotsLeft,
  onAdded,
}: {
  packageId: string;
  organizerId: string;
  pricePerSeat: number;
  slotsLeft: number;
  onAdded: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const max = Math.min(MAX_SEATS, slotsLeft);
  const total = pricePerSeat * form.names.length;
  const setAt = (key: "names" | "births", i: number, v: string) => setForm((f) => ({ ...f, [key]: f[key].map((x, k) => (k === i ? v : x)) }));
  const resize = (n: number) =>
    setForm((f) => ({ ...f, names: Array.from({ length: n }, (_, i) => f.names[i] ?? ""), births: Array.from({ length: n }, (_, i) => f.births[i] ?? "") }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    try {
      repo.addWalkInBooking({
        packageId,
        organizerId,
        travelerNames: form.names,
        travelerBirthdates: form.births,
        phone: form.phone,
        emergencyContact: { name: form.emergencyName, phone: form.emergencyPhone },
        amountPaid: pesos(form.paid),
      });
      onAdded(form.names[0].trim());
      setForm(EMPTY);
      setError(null);
      setOpen(false);
    } catch (err) {
      setError(errorText(err));
    }
  };

  if (slotsLeft < 1) return null;
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Icon name="plus" size={16} />
        Add walk-in booking
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Add walk-in booking" description="For someone who booked in person or by chat." dismiss="closerequest">
        <form onSubmit={submit} noValidate aria-label="Walk-in booking" className="space-y-4">
          <Field label="Joiners" hint={`${slotsLeft} ${slotsLeft === 1 ? "slot" : "slots"} left.`}>
            {(ids) => (
              <Select {...ids} value={form.names.length} onChange={(e) => resize(Number(e.target.value))}>
                {Array.from({ length: max }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {form.names.map((name, i) => (
            <div key={i} className="grid gap-3 sm:grid-cols-2">
              <Field label={`Joiner ${i + 1} name`}>{(ids) => <Input {...ids} value={name} maxLength={80} autoComplete="off" onChange={(e) => setAt("names", i, e.target.value)} />}</Field>
              <Field label={`Joiner ${i + 1} birth date (optional)`}>{(ids) => <Input {...ids} type="date" value={form.births[i]} onChange={(e) => setAt("births", i, e.target.value)} />}</Field>
            </div>
          ))}
          <Field label="Phone number">{(ids) => <Input {...ids} type="tel" value={form.phone} maxLength={24} autoComplete="off" onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />}</Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Emergency contact (optional)">{(ids) => <Input {...ids} value={form.emergencyName} maxLength={80} autoComplete="off" onChange={(e) => setForm((f) => ({ ...f, emergencyName: e.target.value }))} />}</Field>
            <Field label="Emergency phone (optional)">{(ids) => <Input {...ids} type="tel" value={form.emergencyPhone} maxLength={24} autoComplete="off" onChange={(e) => setForm((f) => ({ ...f, emergencyPhone: e.target.value }))} />}</Field>
          </div>
          <Field label="Amount received (PHP)" hint={`Total is ${formatPeso(total)}. Leave empty if nothing is paid yet.`}>
            {(ids) => <Input {...ids} inputMode="numeric" className="font-mono tabular" value={form.paid} onChange={(e) => setForm((f) => ({ ...f, paid: e.target.value }))} />}
          </Field>
          <Problem text={error} />
          <div className="flex justify-end gap-2">
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Close
            </Button>
            <Button type="submit" variant="primary">
              Add booking
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}

/** Money and cancelling for a booking the organizer typed in: the joiner has no app to do it from. */
export function WalkInActions({ v, organizerId }: { v: BookingView; organizerId: string }) {
  const [sheet, setSheet] = useState<"pay" | "cancel" | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const b = v.booking;
  const close = () => {
    setSheet(null);
    setError(null);
  };
  const run = (fn: () => void) => (e: FormEvent) => {
    e.preventDefault();
    try {
      fn();
      setAmount("");
      setReason("");
      close();
    } catch (err) {
      setError(errorText(err));
    }
  };
  if (b.status !== "confirmed") return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
      {v.remaining > 0 ? (
        <Button variant="secondary" size="sm" onClick={() => setSheet("pay")} aria-haspopup="dialog">
          <Icon name="wallet" size={16} />
          Record payment<span className="sr-only"> from {b.travelerNames[0]}</span>
        </Button>
      ) : null}
      <Button variant="quiet" size="sm" onClick={() => setSheet("cancel")} aria-haspopup="dialog">
        <Icon name="ban" size={16} />
        Cancel booking<span className="sr-only"> of {b.travelerNames[0]}</span>
      </Button>

      <Sheet open={sheet === "pay"} onClose={close} title="Record payment" description={b.travelerNames.join(", ")} dismiss="closerequest">
        <form noValidate aria-label="Record payment" className="space-y-4" onSubmit={run(() => repo.recordWalkInPayment({ bookingId: b.id, organizerId, amount: pesos(amount) }))}>
          <Field label="Amount received (PHP)" hint={`Still owed: ${formatPeso(v.remaining)}.`}>
            {(ids) => <Input {...ids} inputMode="numeric" className="font-mono tabular" value={amount} onChange={(e) => setAmount(e.target.value)} />}
          </Field>
          <Problem text={error} />
          <Button type="submit" variant="primary" block>
            Record payment
          </Button>
        </form>
      </Sheet>

      <Sheet open={sheet === "cancel"} onClose={close} title="Cancel this booking?" description={b.travelerNames.join(", ")} dismiss="closerequest">
        <form noValidate aria-label="Cancel booking" className="space-y-4" onSubmit={run(() => repo.cancelWalkInBooking({ bookingId: b.id, organizerId, reason, refund }))}>
          <Field label="Reason">{(ids) => <Input {...ids} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />}</Field>
          {v.paid > 0 ? (
            <label className="flex min-h-11 cursor-pointer items-start gap-3">
              <input type="checkbox" className="mt-1 size-[1.125rem] flex-none" checked={refund} onChange={(e) => setRefund(e.target.checked)} />
              <span>
                I will return <Money amount={v.paid} className="font-semibold" />. Leave unticked if you keep it: the seats then stay empty and are not sold again.
              </span>
            </label>
          ) : null}
          <Problem text={error} />
          <Button type="submit" variant="danger" block>
            Cancel booking
          </Button>
        </form>
      </Sheet>
    </div>
  );
}

/** A traveler wants someone else to take a seat: the organizer decides. */
export function SwapReview({ v, organizerId }: { v: BookingView; organizerId: string }) {
  const [error, setError] = useState<string | null>(null);
  const b = v.booking;
  const swap = b.swap;
  if (!swap || b.status !== "confirmed") return null;
  const decide = (approve: boolean) => {
    try {
      repo.decideSwap({ bookingId: b.id, organizerId, approve });
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <div className="mt-3 rounded-md border border-sun/40 bg-sun-wash/50 p-3">
      <p className="text-sm text-ink">
        <strong>Joiner change to review.</strong> {b.travelerNames[swap.index]} to <strong>{swap.name}</strong>.
      </p>
      <Problem text={error} />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => decide(true)}>
          <Icon name="check" size={16} />
          Approve change
        </Button>
        <Button variant="quiet" size="sm" onClick={() => decide(false)}>
          Decline
        </Button>
      </div>
    </div>
  );
}
