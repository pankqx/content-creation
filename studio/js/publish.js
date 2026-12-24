// Everything needed at the YouTube upload screen: title, description, hashtags and credits.
import { app, mediaOf } from "./model.js";
import { keywords } from "./auto.js";

const captionText = (p) => p.items.filter((i) => i.type === "caption").flatMap((c) => c.words.filter((w) => !w.hide)).map((w) => w.w).join(" ");
const tagOf = (s) => `#${s.replace(/^#/, "").replace(/[^\p{L}\p{M}\p{N}_]/gu, "")}`;

/** Credit lines the licences ask for, collected from every picture that is actually on the timeline. */
export function creditLines(p = app.project) { return [...new Set(p.items.map((i) => mediaOf(i, p)?.credit).filter(Boolean))]; }

export function suggestPost(p = app.project) {
  const text = captionText(p), first = text.match(/^.*?[.!?।](\s|$)/)?.[0]?.trim() || text.split(" ").slice(0, 16).join(" ");
  const title = (p.post.title || first || p.name).slice(0, 90).trim();
  const tags = [...new Set(["#shorts", ...(p.post.tags ? p.post.tags.split(/[,\s]+/) : keywords(text, 4)).filter(Boolean).map(tagOf)])].filter((t) => t.length > 2).slice(0, 6);
  return { title, description: [first && first !== title ? first : "", "What do you think? Tell me in the comments."].filter(Boolean).join("\n\n"), tags: tags.join(" "), credits: p.post.credits || "" };
}
export function fullDescription(p = app.project) {
  const lines = creditLines(p), mine = p.post.credits.trim();
  const credits = [mine, ...lines].filter(Boolean);
  return [p.post.description.trim(), credits.length ? `Credits:\n${credits.join("\n")}` : "", p.post.tags.trim()].filter(Boolean).join("\n\n");
}
