import type { Metadata } from "next";
import { AdminOrganizers } from "@/components/admin/organizers";

export const metadata: Metadata = { title: "Organizer verification" };

export default function Page() {
  return <AdminOrganizers />;
}
