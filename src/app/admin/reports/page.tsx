import type { Metadata } from "next";
import { AdminReports } from "@/components/admin/reports";

export const metadata: Metadata = { title: "Reports and disputes" };

export default function Page() {
  return <AdminReports />;
}
