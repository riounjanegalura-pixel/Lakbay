"use client";

import { useState } from "react";
import { repo } from "@/lib/db/repo";
import { lakbayMoney } from "@/lib/db/reporting";
import { Button } from "@/components/ui/button";
import { Field, Input, SelectField } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Money, Notice } from "@/components/ui/surface";
import { Facts, PageHead, errorText, useFlash } from "@/components/organizer/kit";
import { AdminScreen, type AdminCtx } from "./admin-screen";

/** The money Lakbay holds, and the accounts refunds are sent from. */
export function AdminBilling() {
  return <AdminScreen title="Billing">{(ctx) => <Billing ctx={ctx} />}</AdminScreen>;
}

function Billing({ ctx }: { ctx: AdminCtx }) {
  const money = lakbayMoney(ctx.db, ctx.now);
  const accounts = ctx.db.sendingAccounts ?? [];
  const flash = useFlash();
  const [kind, setKind] = useState<"gcash" | "bank">("gcash");
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      repo.saveSendingAccount({ actorId: ctx.user.id, kind, name, number });
      flash.show(<>Added {name.trim()}.</>);
      setName("");
      setNumber("");
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <>
      <PageHead title="Billing">Lakbay holds every payment. Here is what it holds, and the accounts you send refunds from.</PageHead>
      <p className="mb-4 text-sm font-semibold text-ink-2">Test mode: no real money moves</p>
      {flash.node}

      <Facts items={[["Held by Lakbay", <Money key="held" amount={money.held} />]]} />

      <h2 className="mt-8 text-xl font-bold">Sending accounts</h2>
      <p className="mt-1 text-ink-2">Pick one of these as &quot;Send from&quot; when you process a refund.</p>
      {accounts.length ? (
        <ul className="mt-3 space-y-2">
          {accounts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-card px-4 py-3">
              <span>
                <span className="font-semibold">{a.name}</span>
                <span className="block text-sm text-ink-2">
                  {a.kind === "gcash" ? "GCash" : "Bank account"} <span className="font-mono tabular">{a.number}</span>
                </span>
              </span>
              <Button
                variant="secondary"
                onClick={() => {
                  try {
                    repo.removeSendingAccount({ actorId: ctx.user.id, id: a.id });
                    flash.show(<>Removed {a.name}.</>);
                  } catch (err) {
                    setError(errorText(err));
                  }
                }}
              >
                <Icon name="x" size={18} />
                Remove<span className="sr-only"> {a.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-ink-2">No sending accounts yet.</p>
      )}

      <form onSubmit={add} className="mt-6 max-w-md space-y-4" aria-label="Add a sending account">
        <h3 className="text-lg font-bold">Add an account</h3>
        <SelectField label="Type" value={kind} onChange={(e) => setKind(e.target.value as "gcash" | "bank")}>
          <option value="gcash">GCash</option>
          <option value="bank">Bank account</option>
        </SelectField>
        <Field label="Account name">{(ids) => <Input {...ids} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label={kind === "gcash" ? "GCash number" : "Account number"} hint={kind === "gcash" ? "A mobile number like 0917 123 4567." : undefined}>
          {(ids) => <Input {...ids} inputMode={kind === "gcash" ? "tel" : "text"} value={number} onChange={(e) => setNumber(e.target.value)} />}
        </Field>
        {error ? (
          <div role="alert">
            <Notice tone="danger" icon="alert" title="Not saved">
              {error}
            </Notice>
          </div>
        ) : null}
        <Button type="submit" variant="primary">
          <Icon name="check" size={18} />
          Add account
        </Button>
      </form>
    </>
  );
}
