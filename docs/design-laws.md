# Design laws (to apply to Lakbay when asked)

Saved from the user's paste on 2026-12-07. Not applied yet. The user will say which to use.

## Mobile and touch
- Inputs: `font-size: 16px` or more on every input, select and textarea, so iPhones don't zoom in when tapped.
- Tap flash: `-webkit-tap-highlight-color: transparent`, and give links and buttons their own `:active` state.
- Number fields: `inputmode="numeric"`, so phones open the number pad.
- Hover styles: put them inside `@media (hover: hover)`, so they don't get stuck after a tap.
- Verification codes: `autocomplete="one-time-code"` on the input, so the code from a text autofills.
- Popups and sheets: `overscroll-behavior: contain`, so scrolling them never scrolls the page behind.
- Email fields: `type="email"`, so the keyboard starts lowercase and has the @ key.
- Buttons: `touch-action: manipulation`, so tapping quickly doesn't zoom the page.
- Chat inputs: `enterkeyhint="send"`, so the return key says send.
- Carousels: `scroll-snap-type: x mandatory` on the track and `scroll-snap-align: start` on each card.

## Radius
- Button radius = card radius - border - padding. Example: 12 - 1 - 4 = 7.
- With a lot of padding, never go below half the card's radius.

## UX principles
- Visual hierarchy: the eye goes to the biggest thing first, so make that the thing that matters.
- Hick's law: more choices means slower picking, so cut buttons and links down (two buttons and four links became one button and three links).
- Von Restorff effect: the one thing that looks different is the one remembered, so use the accent color only on one or two things.
- Zeigarnik effect: unfinished things stick in the head (the cursor only uncovers part of the helmet).
- Goal-gradient effect: people lean in when the finish looks close (five start lights filling up instead of a spinner).
- Peak-end rule: people judge an experience by its best moment and its last one (the scroll ends inside the helmet).

## Motion
- Buttons: scale to 0.97 on `:active`.
- Entrances: start at scale 0.95 with opacity 0, never at scale 0.
- Tooltips: once one is open, show the next with no delay and no animation.
- Popovers: set `transform-origin` to the button that opens them (Radix and Base UI give a CSS variable for it).
- Speed: keep UI animations under 300ms. A 180ms select feels faster than a 400ms one.
- Keyboard: no animation on anything the arrow keys move.
- Things people use all day: skip the hover animation.
- Hover flicker: move a child on hover, not the hovered element itself.
- Tap targets: at least 44px, with a `::before` hit area round a smaller icon.
- Things entering or leaving: ease-out, never ease-in.
- Things moving on screen: ease-in-out.
- Touch screens: put hover effects inside `@media (hover: hover) and (pointer: fine)`.
- Easing: custom curves like `cubic-bezier(0.645, 0.045, 0.355, 1)` over the built-in ones.
- Crossfades that still feel off: add 2px of `filter: blur()`.
- Groups: stagger them (Motion's `stagger(0.07)`) instead of animating them as one.
- Swapping one element for another: `AnimatePresence mode="popLayout"`, so the new one takes its place right away.
- Things that travel: move them on an arc, not a straight line. At the arc's peak, scale up to 1.3 and grow the shadow.
- Numbers: roll the digits like an odometer instead of swapping them.
- Shaky animations: `will-change: transform`, so the element stays on the GPU.

## Forms, layout and polish
- Buttons: disable a submit button while its request runs, and change its label, so a double click can't send it twice.
- Hit areas: give small icon buttons a 44px hit area with a pseudo-element (`position: absolute; inset: -10px`).
- Dark mode: set the theme in a blocking script in the `<head>`, so the page never flashes the wrong theme on refresh.
- Images: set `aspect-ratio` (or width and height) on every image, so the page doesn't jump as they load.
- Forms: wrap inputs in a `<form>` with `onSubmit`, so Enter submits.
- Anchor links: give anything with an id `scroll-margin-top` the height of the sticky header.
- Validation: validate on blur or submit, not on every keystroke. Only re-check as they type once a field has shown an error.
- Errors: when a request fails, show what happened and a retry button, never a spinner that runs forever or a blank screen.
- Toasts: pause the timer on hover and while the tab is hidden.
- Sharing: add an Open Graph image (1200x630), so a shared link shows a preview.
