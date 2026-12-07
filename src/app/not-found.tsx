import type { Metadata } from "next";
import { NotFoundActions } from "@/components/shell/not-found-actions";
import { EmptyState } from "@/components/ui/surface";
import { Wordmark } from "@/components/shell/wordmark";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-10">
      <div className="mb-8 sm:flex sm:justify-center">
        <Wordmark />
      </div>
      <EmptyState as="h1" icon="compass" title="This page isn't here" action={<NotFoundActions />}>
        <p>The link may be old or mistyped.</p>
      </EmptyState>
    </main>
  );
}
