import type { Metadata } from "next";
import { Suspense } from "react";
import { MessagesView } from "@/components/messages/messages-view";
import { Loading, Skeleton } from "@/components/ui/surface";

export const metadata: Metadata = { title: "Messages" };

export default function MessagesPage() {
  return (
    <div className="page-read">
      <Suspense
        fallback={
          <Loading label="Loading messages">
            <Skeleton className="h-9 w-44" />
          </Loading>
        }
      >
        <MessagesView />
      </Suspense>
    </div>
  );
}
