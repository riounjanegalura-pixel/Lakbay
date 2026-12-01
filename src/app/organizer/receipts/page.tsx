import type { Metadata } from "next";
import { OrganizerReceipts } from "@/components/organizer/receipts";

export const metadata: Metadata = { title: "Receipts to check" };

export default function Page() {
  return <OrganizerReceipts />;
}
