import type { Metadata } from "next";
import { Styleguide } from "@/components/styleguide/styleguide";

export const metadata: Metadata = { title: "Styleguide" };

export default function StyleguidePage() {
  return <Styleguide />;
}
