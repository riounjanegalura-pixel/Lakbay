import type { Metadata } from "next";
import { Suspense } from "react";
import { SignupForm } from "@/components/account/auth-forms";

export const metadata: Metadata = { title: "Create an account" };

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupForm />
    </Suspense>
  );
}
