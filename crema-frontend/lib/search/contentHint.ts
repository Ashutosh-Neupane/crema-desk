/** a global-search row's content ("Subject : X ||| Customer : Y", HTML allowed) as "Subject: X · Customer: Y" */
export function contentHint(content: string | undefined): string {
  if (!content) return "";
  return content
    .replace(/<[^>]+>/g, "")
    .split("|||")
    .map((part) => part.trim().replace(/\s*:\s*/, ": "))
    .filter(Boolean)
    .join(" · ");
}
