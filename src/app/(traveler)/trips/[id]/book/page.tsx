import type { Metadata } from "next";
import { Suspense } from "react";
import { BookRequest, BookSkeleton } from "@/components/bookings/book-request";

export const metadata: Metadata = { title: "Request to join" };

export default function BookPage({ params }: PageProps<"/trips/[id]/book">) {
  return (
    <div className="page-read">
      <Suspense fallback={<BookSkeleton />}>
        {params.then(({ id }) => (
          <BookRequest id={id} />
        ))}
      </Suspense>
    </div>
  );
}
