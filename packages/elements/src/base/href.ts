/** Navigation URLs are limited to web, relative and fragment destinations. */
export function webHref(value: string): boolean {
  try { return ["http:", "https:"].includes(new URL(value, "https://aster.invalid/").protocol); }
  catch { return false; }
}
