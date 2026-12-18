import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { formatDate } from "@/lib/format";

/** What the Lakbay credit chip shows: "Lakbay credit ₱X" and the soonest day a credit runs out. */
export type CreditInfo = { label: string; expires: string | null };

/**
 * The traveler's Lakbay credit as an orange chip linking to the wallet. White on sun is 4.7:1 (AA),
 * and on the dark sidebar the chip stands out as the one warm thing in the footer.
 */
export function CreditChip({ credit, onOpen, className = "" }: { credit: CreditInfo; onOpen?: () => void; className?: string }) {
  return (
    <Link
      href="/wallet"
      onClick={onOpen}
      className={`flex min-h-11 items-center gap-2.5 rounded-lg bg-sun px-3 py-2 text-white no-underline hover:bg-sun-ink ${className}`}
    >
      <Icon name="refund" size={20} className="flex-none" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold leading-tight">{credit.label}</span>
        {credit.expires ? (
          <span className="block text-xs leading-tight">Expires {formatDate(credit.expires)}</span>
        ) : null}
      </span>
      <Icon name="chevron-right" size={18} className="flex-none" />
    </Link>
  );
}
