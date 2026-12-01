import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/surface";
import { Wordmark } from "@/components/shell/wordmark";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-10">
      <Wordmark className="mb-8" />
      <EmptyState
        as="h1"
        icon="compass"
        title="This page isn't here"
        action={
          <>
            <ButtonLink href="/trips" variant="primary">
              Browse trips
            </ButtonLink>
            <ButtonLink href="/bookings" variant="secondary">
              My bookings
            </ButtonLink>
          </>
        }
      >
        <p>The link may be wrong, or the page is part of a later build phase.</p>
      </EmptyState>
    </main>
  );
}
