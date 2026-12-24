// Lose It! has no address that searches for a food, as far as anyone has published: loseit:// only
// opens the app. So a recipe can have its own link, and otherwise its name is copied to paste there.
export const LOSE_IT = "loseit://";

/** The link in what Lose It!'s Share button gave you, null if there's none, or "" for an empty box. */
export function loseItLink(text: string): string | null {
  if (!text.trim()) return "";
  const [found] = text.match(/(?:https|loseit):\/\/[^\s"'<>]+/i) ?? [];
  return found && URL.canParse(found) ? found : null;
}
