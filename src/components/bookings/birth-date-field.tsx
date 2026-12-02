"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import dayjs, { type Dayjs } from "dayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";

/** "YYYY-MM-DD" for a picked date, or "" when the field is empty or not a real date yet. */
export function isoOfDay(d: Dayjs | null): string {
  return d && d.isValid() ? d.format("YYYY-MM-DD") : "";
}

/** The typed order, shown in the hint so 04/12/1995 is never read the other way round. */
export const BIRTH_DATE_FORMAT = "MM/DD/YYYY";

/**
 * A birth date as a calendar date picker (Material UI DatePicker). Typed month / day / year
 * (MM/DD/YYYY), the common order in the Philippines and the one a native date input shows, or
 * picked from the calendar, which opens on the year first because a birthday is decades back,
 * then the month, then the day. Future dates and years before 1900 are not offered. The value
 * handed out stays "YYYY-MM-DD", so validation and the booking store are unchanged.
 *
 * Accessible name: MUI's focusable part is a role="group" of spinbuttons, not the input the
 * <label for> points at (that one is aria-hidden), so the group is labelled by the Field's label
 * (`labelId`) and described by its error and hint (`describedBy`).
 */
export function BirthDateField({
  id,
  labelId,
  describedBy,
  invalid,
  value,
  today,
  autoComplete,
  firstRef,
  onChange,
  onBlur,
}: {
  id: string;
  /** The visible label's id (Field renders it as `${id}-label`). */
  labelId: string;
  describedBy?: string;
  invalid?: boolean;
  value: string;
  /** "YYYY-MM-DD" in Asia/Manila: the latest date offered. */
  today: string;
  autoComplete?: string;
  /** The field's wrapper, so a submit error can move focus into it. */
  firstRef?: Ref<HTMLDivElement>;
  onChange: (iso: string) => void;
  onBlur: (iso: string) => void;
}) {
  // The picker's own value, kept here so a half-edited date (one part deleted) keeps its other
  // parts: the parent only ever sees "" for it, which would otherwise clear the whole field.
  const [draft, setDraft] = useState<Dayjs | null>(() => (value ? dayjs(value) : null));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    // The parent changed the value itself (a reset): follow it unless it is what we already hold.
    setSeen(value);
    if (value !== isoOfDay(draft)) setDraft(value ? dayjs(value) : null);
  }
  // Latest draft for onClose/onBlur, which can fire before React re-renders with the new value.
  const latest = useRef<Dayjs | null>(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);

  return (
    <div ref={firstRef} className="birth-date">
      <DatePicker
        value={draft}
        onChange={(d) => {
          latest.current = d;
          setDraft(d);
          onChange(isoOfDay(d));
        }}
        onClose={() => {
          if (latest.current) onBlur(isoOfDay(latest.current));
        }}
        format={BIRTH_DATE_FORMAT}
        openTo="year"
        views={["year", "month", "day"]}
        minDate={dayjs("1900-01-01")}
        maxDate={dayjs(today)}
        disableFuture
        slotProps={{
          textField: {
            id,
            fullWidth: true,
            size: "small",
            required: true,
            error: Boolean(invalid),
            onBlur: () => onBlur(isoOfDay(latest.current)),
            slotProps: {
              // The focusable role="group": its name, and its error and hint.
              input: { "aria-labelledby": labelId, "aria-describedby": describedBy },
              // The hidden input MUI keeps in step with the typed parts (and reads autofill from).
              htmlInput: { autoComplete },
            },
          },
          openPickerButton: { "aria-label": "Choose birth date from a calendar" },
        }}
      />
    </div>
  );
}
