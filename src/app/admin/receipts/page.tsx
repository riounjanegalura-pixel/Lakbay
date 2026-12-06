import type { Metadata } from "next";
import { AdminReceipts } from "@/components/admin/receipts";

export const metadata: Metadata = { title: "Receipts to check" };

export default function Page() {
  return <AdminReceipts />;
}
