/**
 * Keeps a list pager at the bottom of the screen whatever the list length (2026-12-22 user
 * decision). `mt-auto` pushes it down on short lists, `sticky` holds it there on long ones.
 * Every ancestor up to the page `main` must be a growing flex column, and `-mb-6` cancels that
 * main's `py-6` so the bar rests on the screen edge. The matching `scroll-padding-bottom` in
 * app/globals.css keeps keyboard focus from hiding behind the bar.
 */
export const PINNED_PAGER_CLASS = 'sticky bottom-0 z-10 mt-auto -mb-6 border-t border-border bg-background py-3';
