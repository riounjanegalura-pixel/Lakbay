# Sharing data through Supabase (optional)

Without these steps the app keeps its data in each browser, as before. With them, every device
using the app sees the same data.

## Set up

1. Create a project at supabase.com (region: Singapore).
2. Open **SQL Editor**, paste everything in `schema.sql`, and click **Run**.
3. Give the app two values from the project: the **Project URL** and the **publishable key**
   (older projects call it the `anon` key).

   - On your computer, in a file named `.env.local` in the project folder:

     ```
     NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
     NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
     ```

   - On Vercel: **Settings > Environment Variables**, add the same two names, then **redeploy**.
     `.env.local` is never pushed to GitHub, so Vercel needs its own copy.

4. Restart `npm run dev`, open the app, and check **Table Editor > lakbay_state**: there should be one row.

Never use the **secret** or `service_role` key: it would be readable by every visitor.

## How it behaves

- All data is one row. Each device saves its changes right away and looks for others' every 3 seconds.
- Who is signed in stays per device. The demo clock and **Reset data** affect everyone.
- If two people save at once, the second change is redone on the newer data. If it is no longer allowed
  (for example the last seat is taken) it is dropped without a message.
- Offline changes are sent when the connection returns, as long as the page was not reloaded.

## Limits

Demo only. There is no real login, and anyone with the public key can read and change everything,
including names, birth dates and receipt images. Use made-up data.
