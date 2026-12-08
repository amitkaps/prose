/** @prose
 * # Style
 *
 * Where a text's sentences, summaries and tasks break the agent rules' plain style. Each is a
 * warning, so `prose check` fails on it, as on any other ([warnings.ts](warnings.ts)).
 *
 * They were advice once, from a command that always passed, since a count of words seemed too
 * rough to fail on. Agents passed over it. A private repository held 390 suggestions, every one on
 * a line written after its agents were told to take them, so the advice now fails like the rest
 * ([lessons](../docs/lessons.md#silence-is-the-failure)).
 *
 * It's conservative, so a warning is worth a rewrite. An agent acts on what it's shown, and can't
 * tell a right warning from a wrong one. A wrong one makes it rewrite a good sentence. A miss costs
 * less, since the agent rules still say how to write. So a form that's often fine, like a colon
 * before an explanation, isn't flagged, though some are joins. The easy dodge of a long sentence,
 * joining its clauses with a semicolon or colon, is flagged too.
 *
 * Only paragraphs are read, wherever they sit, like in a list or a quote. Headings, code, tables
 * and metadata aren't sentences. Inline code counts as one word, and a link's text counts as its
 * words.
 */
import { NONE, type Document, type NodeId } from "@amitkaps/markz";
import type { Found } from "./warnings.js";

/** Its codes, each with a row in [usage](../docs/usage.md#how-the-text-reads) that a test holds
 *  it to. */
export const STYLE_CODES = [
  "long-summary",
  "long-sentence",
  "joining-semicolon",
  "joining-colon",
  "parenthetical-aside",
  "ticked-task",
  "long-task",
] as const;
export type StyleCode = (typeof STYLE_CODES)[number];

/** A finding at an offset in the text it was found in, with what to write instead. */
type Finding = Found<StyleCode> & { instead: string };

/** @prose
 * # The limits
 *
 * The rules state each limit as the number checked. A summary and an open task each hold 60
 * words at most, since a reader scans both, in the outline and in the plan. A sentence holds 35.
 *
 * A limit of 40 words, three lines of the page's measure, would have failed 1,085 summaries
 * across five repositories. prose, markz and base held none past 60, so 60 is the line their
 * writing already kept.
 */
const MAP_WORDS = 60;
const SENTENCE_WORDS = 35;
/** A parenthesis this short names or glosses something, like `(default 1234)`, and isn't an aside. */
const GLOSS_WORDS = 3;
/** Items this short, in a run, are a list's, like "an id, classes and key-value pairs". */
const SERIES_WORDS = 5;

// Stand-ins in a paragraph's flat text: inline code, where a link opens and closes, and where
// emphasis closes, so a bold label's colon (`**Stories:** one page`) sits apart from what follows.
const CODE = "\uE000";
const LINK_OPEN = "\uE001";
const LINK_CLOSE = "\uE002";
const EMPHASIS_CLOSE = "\uE003";

/** A paragraph as one string, with each character's offset in the source. */
interface Flat {
  text: string;
  at: number[];
}

function flatten(doc: Document, node: NodeId, flat: Flat): void {
  for (const child of doc.children(node)) {
    const type = doc.type(child);
    const start = doc.start(child);
    if (type === "text") {
      const { value } = doc.data(child, "text");
      const end = doc.end(child);
      for (let i = 0; i < value.length; i++) {
        flat.text += value[i];
        flat.at.push(Math.min(start + i, end - 1));
      }
    } else if (type === "link") {
      flat.text += LINK_OPEN;
      flat.at.push(start);
      flatten(doc, child, flat);
      flat.text += LINK_CLOSE;
      flat.at.push(doc.end(child) - 1);
    } else if (type === "emphasis" || type === "strong" || type === "delete") {
      flatten(doc, child, flat);
      flat.text += EMPHASIS_CLOSE;
      flat.at.push(doc.end(child) - 1);
    } else if (type === "break") {
      flat.text += " ";
      flat.at.push(start);
    } else if (doc.firstChild(child) !== NONE && type !== "image") {
      flatten(doc, child, flat);
    } else {
      // Inline code, an image, math or an expression: one word, with no punctuation of its own.
      flat.text += CODE;
      flat.at.push(start);
    }
  }
}

/** Words, counting inline code as one, and not a dash or a bare stand-in. */
function words(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}\uE000]/u.test(w)).length;
}

/** @prose
 * # Sentences
 *
 * A sentence ends at `.`, `!` or `?` before a space. It needn't be a capital that follows, since
 * names like prose's own are written lowercase. So `prose.amitkaps.com` doesn't end one, and
 * neither does an abbreviation like `e.g.`.
 */
const SENTENCE_END = /[.!?]["'”’)\uE002\uE003]*\s+/gu;
const ABBREVIATION = /\b(?:e\.g|i\.e|etc|vs|cf)\.$/i;

function sentences(text: string): { start: number; text: string }[] {
  const found: { start: number; text: string }[] = [];
  let start = 0;
  for (const match of text.matchAll(SENTENCE_END)) {
    const end = match.index + match[0].length;
    if (ABBREVIATION.test(text.slice(start, match.index + 1))) continue;
    found.push({ start, text: text.slice(start, end) });
    start = end;
  }
  if (start < text.length) found.push({ start, text: text.slice(start) });
  return found;
}

/** @prose
 * # Joined ideas
 *
 * A semicolon in a paragraph joins two ideas, and is flagged unless it does something else.
 *
 * - A list of clauses. A sentence with two or more semicolons, or one with "and" or "or" after it,
 *   separates items that hold commas of their own.
 * - A citation. A semicolon inside a parenthesis is part of it, as in
 *   ``(grammar: table; `table-columns`)``.
 *
 * A colon more often leads into a list or an explanation than joins two clauses, as in "three
 * settings: the cooldown, `allowBuilds` and the override". So a colon is flagged only when a
 * clause plainly follows it in the same sentence. Either a subject opens it, like "it" or "they",
 * or a verb from a short list comes within its first four words, as in "markz doesn't". A verb
 * after "that" or "what" is an inner clause's, as in "no element that runs script", and doesn't
 * count. The list holds the verbs that most often start a clause, and isn't meant to be complete. A colon that
 * leads into a list or a code block ends its paragraph. One right after a link, code or bold, as in
 * `- [a.ts](a.ts): what it does`, is a list item's label, and one inside a parenthesis is part of
 * it.
 *
 * A parenthesis is flagged unless it holds a link, opens with an example word like "like", or is a
 * short gloss. A citation like `(grammar: link)`, a series, or one that is mostly inline code is an
 * example or a gloss too.
 */
const EXAMPLE = /^(?:like|e\.g\.|for example|such as|as in|say)\b/i;
/** A label and its colon, like `grammar:` in `(grammar: link)`. */
const LABEL = /^[\p{L}\p{N}-]+:\s/u;
/** A subject that opens a clause. */
const SUBJECT = /^(?:it|it['’]s|they|they['’]re|there|there['’]s|we|you|nothing)$/u;
/** Verbs that, near a clause's start, mark it as one. */
const VERB =
  /^(?:is|are|was|were|isn['’]t|aren['’]t|wasn['’]t|doesn['’]t|don['’]t|didn['’]t|can|can['’]t|cannot|will|won['’]t|would|should|must|has|have|had|does|do|did|keeps|reads|makes|stays|takes|gets|needs|runs|fails|goes|comes|means)$/u;

/** A word that opens a clause inside a phrase, as in "no element that runs script". */
const RELATIVE = /^(?:that|what|which|where|when|who|whose|how|if|whether)$/u;

/** Whether the words after a colon plainly open a clause. A verb after a relative word belongs to
 *  that inner clause, so the search stops there. */
function isClause(text: string): boolean {
  const opening = text
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .map((w) => w.replace(/[^\p{L}'’]/gu, "").toLowerCase());
  if (SUBJECT.test(opening[0] ?? "")) return true;
  for (const [i, word] of opening.entries()) {
    if (RELATIVE.test(word)) return false;
    if (i > 0 && VERB.test(word)) return true;
  }
  return false;
}

/** A run of short items, joined by commas, "and" or "or". */
function isSeries(text: string): boolean {
  const items = text
    .trim()
    .replace(/[.!?]$/, "")
    .split(/,\s*|\s+(?:and|or)\s+/)
    .filter((item) => item.trim());
  return items.length >= 2 && items.every((item) => words(item) <= SERIES_WORDS);
}

/** At least half inline code, like ``(`&#169;` → `©`, `\*` → `*`)``. */
function isCode(text: string): boolean {
  const count = words(text);
  return count > 0 && (text.match(/\uE000/g)?.length ?? 0) * 2 >= count;
}

/** Whether each offset is inside a parenthesis, at any depth. */
function inParentheses(text: string): boolean[] {
  const inside: boolean[] = [];
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ")" && depth > 0) depth--;
    inside.push(depth > 0);
    if (text[i] === "(") depth++;
  }
  return inside;
}

function isAside(inside: string): boolean {
  return (
    !inside.includes(LINK_OPEN) &&
    !EXAMPLE.test(inside) &&
    words(inside) > GLOSS_WORDS &&
    !LABEL.test(inside) &&
    !isCode(inside) &&
    !isSeries(inside)
  );
}

function parentheticals(text: string): number[] {
  const found: number[] = [];
  let open = -1;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") {
      if (depth++ === 0) open = i;
    } else if (text[i] === ")" && depth > 0 && --depth === 0) {
      if (isAside(text.slice(open + 1, i).trim())) found.push(open);
    }
  }
  return found;
}

function paragraphFindings(flat: Flat): Finding[] {
  const found: Finding[] = [];
  const { text, at } = flat;
  const spans = sentences(text);
  const sentenceAt = (i: number) => spans.findLast((sentence) => sentence.start <= i)!;
  const parenthesized = inParentheses(text);
  for (const sentence of spans) {
    const count = words(sentence.text);
    if (count > SENTENCE_WORDS) {
      found.push({
        code: "long-sentence",
        message: `sentence of ${count} words`,
        instead: `one idea a sentence, in ${SENTENCE_WORDS} words at most`,
        start: at[sentence.start + sentence.text.search(/\S/)]!,
      });
    }
  }
  for (const match of text.matchAll(/;/g)) {
    if (parenthesized[match.index]) continue;
    const sentence = sentenceAt(match.index);
    const listed = (sentence.text.match(/;/g)?.length ?? 0) >= 2;
    if (listed || /^\s+(?:and|or)\s/.test(text.slice(match.index + 1))) continue;
    found.push({
      code: "joining-semicolon",
      message: "semicolon joining two ideas",
      instead: "two sentences",
      start: at[match.index]!,
    });
  }
  for (const match of text.matchAll(/(?<![\uE000\uE002\uE003]):\s+(?=\p{Ll})/gu)) {
    if (parenthesized[match.index]) continue;
    const sentence = sentenceAt(match.index);
    if (!isClause(sentence.text.slice(match.index - sentence.start + 1))) continue;
    found.push({
      code: "joining-colon",
      message: "colon joining two ideas",
      instead: "two sentences",
      start: at[match.index]!,
    });
  }
  for (const open of parentheticals(text)) {
    found.push({
      code: "parenthetical-aside",
      message: "aside in parentheses",
      instead: "its own sentence, or cut it",
      start: at[open]!,
    });
  }
  return found;
}

/** @prose
 * # The summary
 *
 * A text's first paragraph is its summary, when nothing but headings comes before it. That's a
 * doc's, a README's or a prose comment's. A text that opens with a list or code has no summary to
 * measure.
 */
function summary(doc: Document): NodeId | undefined {
  for (const block of doc.children(doc.root)) {
    const type = doc.type(block);
    if (type === "paragraph") return block;
    if (type !== "heading" && type !== "metadata" && type !== "comment") return undefined;
  }
  return undefined;
}

/** @prose
 * # Tasks
 *
 * A task is a list item with a checkbox, `- [ ]` or `- [x]`, in any file. It's a thing to do, so
 * it says what's left, and the design and the rules it builds live in the doc it links. That's
 * [the current plan](../docs/usage.md#current-plan). Two forms of a task are flagged.
 *
 * - A ticked task with no open task under it is done. What it built belongs in the doc that states
 *   it, and the task leaves. Only the outermost is noted, since its ticked sub-tasks go with it.
 * - An open task over `MAP_WORDS` holds its design, not only what's left.
 *
 * Only a task's own paragraphs count, not the tasks under it.
 *
 * Both read the checkbox, not the words. A note in a task of what's done, like "the gate is built",
 * isn't flagged on its own. Matching such phrases guessed wrong on about one in eight of a
 * private repository's, like "a key is not built from a field". The note leaves with its task when
 * the task is ticked.
 */
/** The words in a task's own paragraphs, leaving out the lists under it. */
function ownWords(doc: Document, item: NodeId): number {
  return doc
    .children(item)
    .filter((child) => doc.type(child) === "paragraph")
    .reduce((sum, child) => {
      const flat: Flat = { text: "", at: [] };
      flatten(doc, child, flat);
      return sum + words(flat.text);
    }, 0);
}

/** Whether a task open under `item`, at any depth, still has work in it. */
function hasOpenTask(doc: Document, item: NodeId): boolean {
  return doc
    .children(item)
    .some(
      (child) =>
        (doc.type(child) === "listItem" && doc.data(child, "listItem").checked === false) ||
        hasOpenTask(doc, child),
    );
}

function taskFindings(doc: Document, item: NodeId, inTicked: boolean): Finding[] {
  const found: Finding[] = [];
  const { checked } = doc.data(item, "listItem");
  if (checked && !inTicked && !hasOpenTask(doc, item)) {
    found.push({
      code: "ticked-task",
      message: "a task that's done",
      instead: "what it built in the doc that states it, and remove the task",
      start: doc.start(item),
    });
  }
  const count = ownWords(doc, item);
  if (!checked && count > MAP_WORDS) {
    found.push({
      code: "long-task",
      message: `open task of ${count} words`,
      instead: "what's left, with a link to where its design lives",
      start: doc.start(item),
    });
  }
  return found;
}

/** Every finding on a parsed text, in the order it occurs. */
export function textStyle(doc: Document): Finding[] {
  const found: Finding[] = [];
  const first = summary(doc);
  const visit = (node: NodeId, inTicked = false): void => {
    for (const child of doc.children(node)) {
      const type = doc.type(child);
      if (type === "listItem" && doc.data(child, "listItem").checked !== null) {
        found.push(...taskFindings(doc, child, inTicked));
        visit(child, inTicked || doc.data(child, "listItem").checked === true);
      } else if (type === "paragraph") {
        const flat: Flat = { text: "", at: [] };
        flatten(doc, child, flat);
        if (child === first) {
          const count = words(flat.text);
          if (count > MAP_WORDS) {
            found.push({
              code: "long-summary",
              message: `first paragraph of ${count} words`,
              instead: `a summary of ${MAP_WORDS} words at most, with detail below it`,
              start: doc.start(child),
            });
          }
        }
        found.push(...paragraphFindings(flat));
      } else if (type !== "heading" && type !== "code" && type !== "table") visit(child, inTicked);
    }
  };
  visit(doc.root);
  return found.sort((a, b) => a.start - b.start);
}
