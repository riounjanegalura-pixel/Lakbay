"use client";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";

/** 09171234567 shown as 0917 123 4567. */
export function formatGcashNumber(n: string) {
  return n.length === 11 ? `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}` : n;
}

/**
 * Asked before a refund number is saved, so a typo is caught while it can still be fixed.
 * `number` is the normalised 09XXXXXXXXX form.
 */
export function ConfirmNumberDialog({
  open,
  number,
  busy,
  onYes,
  onChange,
}: {
  open: boolean;
  number: string;
  busy?: boolean;
  onYes: () => void;
  /** Close the dialog and go back to the field. */
  onChange: () => void;
}) {
  return (
    <Sheet open={open} onClose={onChange} dismiss="closerequest" title={`Send the refund to ${formatGcashNumber(number)}?`} description="Check the number. Lakbay sends the cash refund to this GCash number.">
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onChange}>
          Change number
        </Button>
        <Button type="button" variant="primary" loading={busy} onClick={onYes}>
          Yes, send here
        </Button>
      </div>
    </Sheet>
  );
}
