/**
 * Runs before first paint (inline in the root layout), so the shell never jumps:
 *
 * - `html[data-auth]`: "out" when the saved demo store has nobody signed in. The store
 *   (`src/lib/db/store.ts`, key below) loads only after hydration, so without this a
 *   signed-out visitor would see the app rail flash before the website top bar (or the
 *   reverse). No saved store means the seed, which signs in the demo traveler: "in".
 *   AppShell corrects the attribute once the store loads (sign in / sign out included).
 * - `html[data-rail]`: "collapsed" or "expanded". The person's saved choice
 *   (localStorage RAIL_KEY), else expanded from 1536px and collapsed below.
 *
 * React never renders these attributes, so they cause no hydration mismatch.
 */
export const DB_STORAGE_KEY = "tripmate.db.v1";
export const RAIL_KEY = "lakbay.rail.v1";
export const RAIL_WIDE_QUERY = "(min-width: 96rem)";

export const SHELL_BOOT_SCRIPT = `(function(){var d=document.documentElement;try{var r=localStorage.getItem(${JSON.stringify(
  DB_STORAGE_KEY,
)});d.dataset.auth=r&&/"sessionUserId":null/.test(r)?"out":"in"}catch(e){}var p=null;try{p=localStorage.getItem(${JSON.stringify(
  RAIL_KEY,
)})}catch(e){}d.dataset.rail=p==="expanded"||p==="collapsed"?p:matchMedia(${JSON.stringify(
  RAIL_WIDE_QUERY,
)}).matches?"expanded":"collapsed"})();`;
