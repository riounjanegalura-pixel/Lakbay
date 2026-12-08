"use client";

import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { repo } from "@/lib/db/repo";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/surface";
import { OrganizerScreen, PageHead, VERIFICATION, VerificationChip, errorText, useFlash, type OrgCtx } from "./kit";

export function OrganizerSettings() {
  return <OrganizerScreen title="Business settings">{(ctx) => <Settings ctx={ctx} />}</OrganizerScreen>;
}

function Settings({ ctx }: { ctx: OrgCtx }) {
  const flash = useFlash();
  const needsDocs = ctx.org.verification === "unverified" || ctx.org.verification === "rejected";
  return (
    <>
      <PageHead title="Business settings">
        Your{" "}
        <Link href={`/organizers/${ctx.user.id}`} className="font-semibold text-harbor-ink underline">
          public profile
        </Link>
        , where Lakbay can send your money, and your verification documents.
      </PageHead>
      {flash.node}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start">
        <ProfileForm ctx={ctx} primary={!needsDocs} onSaved={() => flash.show("Profile saved.")} />
        <Verification ctx={ctx} onSent={() => flash.show("Documents sent. An admin will check them; you can keep drafting meanwhile.")} />
      </div>
    </>
  );
}

function ProfileForm({ ctx, primary, onSaved }: { ctx: OrgCtx; primary: boolean; onSaved: () => void }) {
  const o = ctx.org;
  const [brand, setBrand] = useState(o.brand);
  const [bio, setBio] = useState(o.bio);
  const [gcash, setGcash] = useState(o.gcashNumber);
  const [bank, setBank] = useState(o.bankDetails);
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const brandRef = useRef<HTMLInputElement>(null);
  const brandErr = (touched || tried) && !brand.trim() ? "Enter your business or brand name." : undefined;
  const gcashErr = gcash.trim() && !/^(\+?63|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}$/.test(gcash.trim()) ? "Enter a mobile number like 0917 123 4567." : undefined;
  const [gcashTouched, setGcashTouched] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setGcashTouched(true);
    if (!brand.trim()) return brandRef.current?.focus();
    if (gcashErr) return document.getElementById("f-gcash")?.focus();
    try {
      repo.updateOrganizerProfile({ organizerId: ctx.user.id, brand, bio, gcashNumber: gcash, bankDetails: bank });
      setError(null);
      onSaved();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <section aria-labelledby="pr-h" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
      <h2 id="pr-h" className="text-xl font-bold">
        Profile and payment details
      </h2>
      <form noValidate onSubmit={submit} className="mt-4 space-y-5">
        <Field label="Business or brand name" error={brandErr}>
          {(ids) => (
            <Input {...ids} ref={brandRef} required autoComplete="organization" maxLength={60} value={brand} onChange={(e) => setBrand(e.target.value)} onBlur={() => setTouched(true)} />
          )}
        </Field>
        <Field label="About you (optional)" hint="Shown on your organizer page. What trips you run and since when.">
          {(ids) => <Textarea {...ids} rows={4} maxLength={600} value={bio} onChange={(e) => setBio(e.target.value)} />}
        </Field>
        <Field id="f-gcash" label="GCash number (optional)" hint="Where your released money would go. Travelers pay Lakbay, not this number." error={gcashTouched ? gcashErr : undefined}>
          {(ids) => (
            <Input {...ids} type="tel" inputMode="tel" autoComplete="tel" value={gcash} onChange={(e) => setGcash(e.target.value)} onBlur={() => setGcashTouched(true)} className="font-mono tabular" />
          )}
        </Field>
        <Field label="Bank transfer details (optional)" hint="Bank, account name and account number.">
          {(ids) => <Textarea {...ids} rows={3} maxLength={300} value={bank} onChange={(e) => setBank(e.target.value)} />}
        </Field>
        {error ? (
          <div role="alert">
            <Notice tone="danger" icon="alert" title="Not saved">
              {error}
            </Notice>
          </div>
        ) : null}
        <Button type="submit" variant={primary ? "primary" : "secondary"} className="max-sm:w-full">
          Save profile
        </Button>
      </form>
    </section>
  );
}

function Verification({ ctx, onSent }: { ctx: OrgCtx; onSent: () => void }) {
  const o = ctx.org;
  const m = VERIFICATION[o.verification];
  const needsDocs = o.verification === "unverified" || o.verification === "rejected";
  const [idDoc, setIdDoc] = useState<string | null>(null);
  const [permit, setPermit] = useState<string | null>(null);
  const [dot, setDot] = useState<string | null>(null);
  const [errs, setErrs] = useState<{ id?: string; permit?: string }>({});
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = { id: idDoc ? undefined : "Choose your government ID.", permit: permit ? undefined : "Choose your business permit (DTI or mayor's permit)." };
    setErrs(next);
    if (next.id) return document.getElementById("f-doc-id")?.focus();
    if (next.permit) return document.getElementById("f-doc-permit")?.focus();
    try {
      repo.submitVerificationDocs({ organizerId: ctx.user.id, idDocName: idDoc!, permitDocName: permit!, dotDocName: dot || undefined });
      setError(null);
      onSent();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    // Documents still to send are the urgent job, so on a phone they come before the profile.
    <section id="verification" aria-labelledby="vf-h" className={cx("scroll-mt-6 rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5", needsDocs && "max-lg:order-first")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="vf-h" className="text-xl font-bold">
          Verification
        </h2>
        <VerificationChip status={o.verification} />
      </div>
      <p className="mt-2 text-ink-2">{m.detail}</p>
      {o.verification === "rejected" && o.verificationNote ? (
        <blockquote className="mt-3 rounded-md border border-danger/25 bg-danger-wash px-3.5 py-2.5">
          <p className="text-sm font-semibold text-danger">Admin note</p>
          <p>{o.verificationNote}</p>
        </blockquote>
      ) : null}

      {o.idDocName || o.permitDocName || o.dotDocName ? (
        <dl className="mt-4 space-y-2 rounded-md bg-paper-2 px-3.5 py-3 text-sm">
          <div>
            <dt className="text-ink-3">Government ID</dt>
            <dd className="font-semibold [overflow-wrap:anywhere]">{o.idDocName ?? "Not sent"}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Business permit (DTI or mayor&apos;s permit)</dt>
            <dd className="font-semibold [overflow-wrap:anywhere]">{o.permitDocName ?? "Not sent"}</dd>
          </div>
          <div>
            <dt className="text-ink-3">DOT accreditation (optional)</dt>
            <dd className="font-semibold [overflow-wrap:anywhere]">{o.dotDocName ?? "Not sent"}</dd>
          </div>
        </dl>
      ) : null}

      {needsDocs ? (
        <form noValidate onSubmit={submit} className="mt-5 space-y-5">
          <DocPick id="f-doc-id" label="Government ID" value={idDoc} onChange={(v) => { setIdDoc(v); setErrs((x) => ({ ...x, id: undefined })); }} error={errs.id} />
          <DocPick id="f-doc-permit" label="Business permit (DTI or mayor's permit)" value={permit} onChange={(v) => { setPermit(v); setErrs((x) => ({ ...x, permit: undefined })); }} error={errs.permit} />
          <DocPick
            id="f-doc-dot"
            label="DOT accreditation (optional)"
            hint="If the Department of Tourism accredited you. A photo or PDF, up to 10 MB."
            value={dot}
            onChange={setDot}
          />
          <p className="text-sm text-ink-3">In this demo only the file names are kept, so an admin can match them. No file leaves your device.</p>
          {error ? (
            <div role="alert">
              <Notice tone="danger" icon="alert" title="Not sent">
                {error}
              </Notice>
            </div>
          ) : null}
          <Button type="submit" variant="primary" className="max-sm:w-full">
            <Icon name="shield" size={18} />
            Send for verification
          </Button>
        </form>
      ) : null}
    </section>
  );
}

const OK_TYPES = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;

/** A real file input under a large label. Only the file name is kept. */
function DocPick({
  id,
  label,
  hint = "A photo or PDF, up to 10 MB.",
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string | null;
  onChange: (name: string | null) => void;
  error?: string;
}) {
  const hintId = useId();
  const errId = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [localErr, setLocalErr] = useState<string | null>(null);
  const shownErr = localErr ?? error;

  const pick = (f: File | undefined) => {
    if (!f) return;
    const okType = OK_TYPES.test(f.type) || /\.(pdf|jpe?g|png|webp|heic)$/i.test(f.name);
    if (!okType) {
      setLocalErr("Choose a photo (JPG, PNG, WEBP) or a PDF.");
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      setLocalErr("Choose a file under 10 MB.");
      return;
    }
    setLocalErr(null);
    onChange(f.name);
  };

  return (
    <div>
      <p className="field-label" id={`${id}-label`}>
        {label}
      </p>
      <p id={hintId} className="-mt-1 mb-2 text-sm text-ink-3">
        {hint}
      </p>
      <label
        className={cx(
          "file-pick flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed bg-card px-4 py-3",
          shownErr ? "border-danger bg-danger-wash/40" : value ? "border-line-2" : "border-line-3 hover:border-harbor",
        )}
      >
        <input
          ref={ref}
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,application/pdf,.pdf"
          className="sr-only"
          aria-labelledby={`${id}-label ${id}-cta`}
          aria-describedby={[shownErr ? errId : null, hintId].filter(Boolean).join(" ")}
          aria-invalid={shownErr ? true : undefined}
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Icon name={value ? "file" : "upload"} size={22} className="flex-none text-harbor" />
        <span id={`${id}-cta`} className="min-w-0 flex-1">
          {value ? (
            <>
              <span className="block font-semibold [overflow-wrap:anywhere]">{value}</span>
              <span className="block text-sm text-ink-3">Chosen. Pick again to replace.</span>
            </>
          ) : (
            <span className="font-semibold text-harbor-ink">Choose a file</span>
          )}
        </span>
      </label>
      {value ? (
        <Button
          size="sm"
          variant="quiet"
          className="mt-1"
          onClick={() => {
            onChange(null);
            requestAnimationFrame(() => ref.current?.focus());
          }}
        >
          Remove<span className="sr-only"> {label}</span>
        </Button>
      ) : null}
      {shownErr ? (
        <p id={errId} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger">
          <Icon name="alert" size={16} className="mt-0.5" />
          {shownErr}
        </p>
      ) : null}
    </div>
  );
}
