import type { Metadata } from "next";
import { SavedView } from "@/components/trips/saved-view";

export const metadata: Metadata = { title: "Saved trips" };

export default function SavedPage() {
  return <SavedView />;
}
