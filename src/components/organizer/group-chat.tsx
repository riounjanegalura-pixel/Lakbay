"use client";

import { groupChannel, repo, threadMessages, type Package } from "@/lib/db/repo";
import { shortName } from "@/components/account/session";
import { Composer, MessageList } from "@/components/messages/chat";
import type { OrgCtx } from "./kit";

/**
 * The departure's group chat from the organizer's chair: the same log and
 * composer joiners use on their group page. Joiners appear as first name +
 * last initial (what they see of each other); the organizer is "You".
 */
export function DepartureGroupChat({ ctx, pkg, canPost, sendVariant }: { ctx: OrgCtx; pkg: Package; canPost: boolean; sendVariant: "primary" | "secondary" }) {
  const channel = groupChannel(pkg.id);
  const msgs = threadMessages(ctx.db, channel);
  return (
    <section aria-labelledby="gc-h" className="mt-8">
      <h2 id="gc-h" className="text-xl font-bold">
        Group chat <span className="font-mono text-base font-semibold tabular text-ink-3">{msgs.length}</span>
      </h2>
      <p className="mb-4 mt-1 max-w-[62ch] text-sm text-ink-3">
        Confirmed joiners read and post here from their group page. Use announcements for news everyone must see; they also notify.
      </p>
      <MessageList
        messages={msgs}
        viewerId={ctx.user.id}
        label="Group chat"
        author={(m) => {
          const a = msgs.find((x) => x.id === m.id)?.author;
          return { name: shortName(a?.name ?? "Joiner"), tag: m.authorId === pkg.organizerId ? "Organizer" : undefined };
        }}
        empty={<p>No messages yet. Say hello, or share how to find the meeting point.</p>}
      />
      {canPost ? (
        <Composer
          // Not sticky: this page is more than the chat, and a floating box covered the joiners.
          sticky={false}
          label="Message to the group"
          hint="Every confirmed joiner can read it"
          sendVariant={sendVariant}
          onSend={(text) => repo.sendMessage({ channel, authorId: ctx.user.id, text })}
        />
      ) : (
        <p className="mt-3 text-sm text-ink-3">This departure was cancelled, so the chat is closed.</p>
      )}
    </section>
  );
}
