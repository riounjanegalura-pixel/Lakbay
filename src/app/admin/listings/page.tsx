import type { Metadata } from "next";
import { AdminListings } from "@/components/admin/listings";

export const metadata: Metadata = { title: "Listing review" };

export default function Page() {
  return <AdminListings />;
}
