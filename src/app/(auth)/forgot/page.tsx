import type { Metadata } from "next";
import { ForgotForm } from "@/components/account/auth-forms";

export const metadata: Metadata = { title: "Can't sign in?" };

export default function ForgotPage() {
  return <ForgotForm />;
}
