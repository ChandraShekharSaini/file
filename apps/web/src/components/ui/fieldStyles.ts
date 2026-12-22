/** Shared field surface: every text-like control sits inside one soft filled wrapper; the native element is borderless. */
export const surface =
  "group flex w-full items-center gap-3 rounded-full border border-line bg-ground px-4 shadow-xs " +
  "transition-all duration-150 hover:border-field " +
  "focus-within:border-brand focus-within:bg-card focus-within:ring-4 focus-within:ring-brand/12 " +
  "has-aria-invalid:border-danger has-aria-invalid:bg-card has-aria-invalid:focus-within:ring-danger/15 " +
  "has-disabled:opacity-60 has-disabled:hover:border-line has-read-only:bg-line/40";

export const icon =
  "size-[1.125rem] shrink-0 text-muted-foreground transition-colors group-focus-within:text-brand group-has-aria-invalid:text-danger";

export const bare =
  "min-h-10 min-w-0 flex-1 bg-transparent outline-none! placeholder:text-muted-foreground/70 read-only:text-muted-foreground disabled:cursor-not-allowed";

/** Multi-line fields keep a generous radius: a full pill looks wrong around several lines. */
export const surfaceArea = surface.replace("rounded-full", "rounded-3xl");
