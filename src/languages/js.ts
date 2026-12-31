/** @prose
 * # JS, TS and JSON
 *
 * Colours the tokens [lexer.ts](../lexer.ts) finds. The parser trusts the same tokens for its
 * comments, so a string or a regex is never coloured as code, nor code as a string.
 *
 * A name's colour comes from the tokens beside it, as shiki's grammar would give it.
 *
 * - A name before `(` is a function, and one before `.` is an object, coloured as a constant.
 * - A name declared with `const`, or written in capitals, is a constant.
 * - A capitalised name is a type or a class, coloured as a function.
 * - A name after `.` is a property. So `map.get(x)` reads `get` as a call, not a keyword.
 *
 * What it can't see is what only the grammar knows. A `<` in a generic type is read as an
 * operator, for example.
 */
import { lexJs, type Token } from "../lexer.js";
import { type Colour, shift, type Span } from "./scan.js";

const KEYWORDS = new Set(
  (
    "abstract accessor as async await break case catch class const continue debugger declare " +
    "default delete do else enum export extends finally for from function get if implements " +
    "import in infer instanceof interface is keyof let namespace new of override private " +
    "protected public readonly return satisfies set static switch throw try type typeof var void " +
    "while with yield"
  ).split(" "),
);
const CONSTANTS = new Set(["true", "false", "null", "undefined", "NaN", "Infinity", "this"]);
/** The built-in objects and classes, which shiki colours as constants, as it does `length`. */
const BUILTINS = new Set(
  (
    "Array Boolean Date Error JSON Map Math Number Object Promise Proxy Reflect RegExp Set String " +
    "Symbol WeakMap WeakSet console document globalThis process window length"
  ).split(" "),
);
const PRIMITIVES = new Set(
  "any bigint boolean never number object string symbol unknown".split(" "),
);
const OPERATORS = new Set([..."=+-*/%<>!&|^~?:".split(""), "++", "--"]);
/** Names that can be a keyword in one place and a property or a variable in another. */
const CONTEXTUAL = new Set(["as", "from", "get", "of", "set", "type", "is", "infer", "keyof"]);

/** The tokens, with what each name or operator needs to know of the ones beside it. */
class Tokens {
  readonly list: Token[];
  readonly #source: string;

  constructor(source: string) {
    this.#source = source;
    this.list = lexJs(source);
  }

  /** The text of the token at `k`, or `""` past either end. */
  text(k: number): string {
    const t = this.list[k];
    return t ? this.#source.slice(t.start, t.end) : "";
  }

  /** Whether nothing sits between the token at `k` and the one after it. */
  touches(k: number): boolean {
    return this.list[k] !== undefined && this.list[k].end === this.list[k + 1]?.start;
  }

  /** Whether `=` at `k` and `>` after it make one `=>`. */
  arrowAt(k: number): boolean {
    return this.text(k) === "=" && this.text(k + 1) === ">" && this.touches(k);
  }

  /** Whether the value starting at `k` is a function: `function`, or an arrow's parameters. */
  functionAt(k: number): boolean {
    if (this.text(k) === "async") k++;
    if (this.text(k) === "function") return true;
    if (this.list[k]?.kind === "name") return this.arrowAt(k + 1);
    if (this.text(k) !== "(") return false;
    let depth = 0;
    for (let j = k; j < this.list.length && j < k + 200; j++) {
      const t = this.text(j);
      if (t === "(") depth++;
      else if (t === ")" && --depth === 0) return this.#arrowAfter(j);
    }
    return false;
  }

  /** Whether an arrow follows the `)` at `k`. A return type may sit between them. */
  #arrowAfter(k: number): boolean {
    for (let a = k + 1; a < k + 30 && a < this.list.length; a++) {
      if (this.arrowAt(a)) return true;
      if (this.text(a) === ";" || this.text(a) === "{") return false;
    }
    return false;
  }

  /** Whether the chain of names starting at `k`, like `log.push`, ends in a call. */
  callsAt(k: number): boolean {
    while (this.list[k]?.kind === "name") {
      if (this.text(k + 1) === "(") return true;
      if (this.text(k + 1) === "?" && this.text(k + 2) === ".") k += 3;
      else if (this.text(k + 1) === ".") k += 2;
      else return false;
    }
    return false;
  }

  /** Whether the `.` at `k` is one of the three in `...`. */
  spreadAt(k: number): boolean {
    return [k - 2, k - 1, k].some((j) => [j, j + 1, j + 2].every((d) => this.text(d) === "."));
  }
}

/** What the tokens so far have opened, which a name's colour depends on. */
interface Open {
  /** Inside `import { … }`, whose names stay plain. */
  importing: boolean;
  /** The depth of the brackets a `const { … }` pattern opened. Its defaults stay plain. */
  pattern: number;
  /** How many `<` of type arguments are open. */
  generics: number;
}

/** @prose
 * # Colouring each token
 *
 * A comment, a string and a regex are coloured from their own text. A name and an operator also
 * need the tokens beside them, and what's open around them.
 */
export function js(source: string): Span[] {
  const tokens = new Tokens(source);
  const open: Open = { importing: false, pattern: 0, generics: 0 };
  const spans: Span[] = [];
  tokens.list.forEach(({ kind, start, end }, i) => {
    const word = tokens.text(i);
    if (kind === "comment") spans.push(...shift(comment(word), start));
    else if (kind === "string") spans.push(...shift(string(word), start));
    else if (kind === "regex") spans.push(...shift(regex(word), start));
    else {
      const colour =
        kind === "number"
          ? "constant"
          : kind === "name"
            ? name(tokens, i, open)
            : punct(tokens, i, open);
      if (colour) spans.push({ colour, start, end });
    }
  });
  return spans;
}

/** A doc comment's tags, like `@param` or `@prose`, are keywords, as shiki colours them. */
function comment(word: string): Span[] {
  const spans: Span[] = [];
  let at = 0;
  if (word.startsWith("/**")) {
    for (const tag of word.matchAll(/(?<=^|[\s*{])@[\w-]+/g)) {
      const end = tag.index + tag[0].length;
      spans.push({ colour: "comment", start: at, end: tag.index });
      spans.push({ colour: "keyword", start: tag.index, end });
      at = end;
    }
  }
  spans.push({ colour: "comment", start: at, end: word.length });
  return spans;
}

/** A template's `${` and the `}` that closes it are coloured as keywords, as shiki does. */
function string(word: string): Span[] {
  const start = word.startsWith("}") ? 1 : 0;
  const end = word.length - (word.endsWith("${") ? 2 : 0);
  const spans: Span[] = [{ colour: "string", start, end }];
  if (start) spans.unshift({ colour: "keyword", start: 0, end: start });
  if (end < word.length) spans.push({ colour: "keyword", start: end, end: word.length });
  return spans;
}

/** A regex is a string, but its operators, anchors and flags are keywords, as shiki colours
 *  them. `\b` is an anchor too. */
function regex(word: string): Span[] {
  const spans: Span[] = [];
  const close = word.lastIndexOf("/");
  let inClass = false;
  let at = 0;
  for (let k = 1; k < close; k++) {
    const c = word[k]!;
    const length = inClass ? 0 : regexKeyword(word, k);
    if (length) {
      if (k > at) spans.push({ colour: "string", start: at, end: k });
      at = k + length;
      spans.push({ colour: "keyword", start: k, end: at });
      k = at - 1;
    } else if (c === "\\") k++;
    else if (c === "[") inClass = true;
    else if (c === "]") inClass = false;
  }
  spans.push({ colour: "string", start: at, end: close + 1 });
  if (close + 1 < word.length) {
    spans.push({ colour: "keyword", start: close + 1, end: word.length });
  }
  return spans;
}

const REGEX_KEYWORD = /\\[bB]|[$^*+?|]|\{\d+(?:,\d*)?\}/y;

/** The length of the operator, anchor or quantifier at `k`, outside a class, or 0. */
function regexKeyword(word: string, k: number): number {
  REGEX_KEYWORD.lastIndex = k;
  return REGEX_KEYWORD.exec(word)?.[0].length ?? 0;
}

function punct(tokens: Tokens, i: number, open: Open): Colour | null {
  const word = tokens.text(i);
  // A `<` right after a name opens type arguments, like `Set<string>`. Those brackets stay
  // plain, as shiki leaves them, where a comparison's `<` is an operator.
  if (word === "<" && tokens.touches(i - 1) && tokens.list[i - 1]!.kind === "name") {
    open.generics++;
    return null;
  }
  if (word === ">" && open.generics > 0 && !tokens.arrowAt(i - 1)) {
    open.generics--;
    return null;
  }
  if (word === "." && tokens.spreadAt(i)) return "keyword";
  // The `?` of `?.` is part of the access, not an operator.
  if (word === "?" && tokens.text(i + 1) === "." && tokens.touches(i)) {
    return tokens.callsAt(i + 2) ? "function" : null;
  }
  if (word === "{" || word === "[") {
    if (open.pattern) open.pattern++;
    else if (tokens.text(i - 1) === "const") open.pattern = 1;
  }
  if ((word === "}" || word === "]") && open.pattern) open.pattern--;
  if (word === ";") open.importing = false;
  if (OPERATORS.has(word)) return "keyword";
  if (word === ",") return "punctuation";
  // Each `.` of a chain that ends in a call is part of the call, as shiki colours it.
  return word === "." && tokens.callsAt(i + 1) ? "function" : null;
}

function name(tokens: Tokens, i: number, open: Open): Colour | null {
  const word = tokens.text(i);
  const before = tokens.text(i - 1);
  const after = tokens.text(i + 1);
  if (word === "import" && before !== ".") open.importing = true;
  if (word === "from") open.importing = false;
  if (before === "." && tokens.text(i - 2) !== ".") {
    if (after === "(") return "function";
    return after === "." || BUILTINS.has(word) ? "constant" : null;
  }
  if (word === "void" && /^[:<|]$/.test(before)) return "constant";
  if (isKeyword(tokens, i)) return "keyword";
  if (open.importing) return null;
  if (isFunction(tokens, i)) return "function";
  // A built-in given type arguments, like `Set<string>`, is a type.
  if (BUILTINS.has(word) && after === "<") return "function";
  if (isConstant(tokens, i, open)) return "constant";
  return /^[A-Z]/.test(word) ? "function" : null;
}

function isKeyword(tokens: Tokens, i: number): boolean {
  const word = tokens.text(i);
  if (!KEYWORDS.has(word)) return false;
  if (word === "from" && tokens.list[i + 1]?.kind !== "string") return false;
  return !(CONTEXTUAL.has(word) && /^[.:,)=(]$/.test(tokens.text(i + 1)));
}

/** A name that's called, or that names a function where it's declared or set. */
function isFunction(tokens: Tokens, i: number): boolean {
  const before = tokens.text(i - 1);
  const after = tokens.text(i + 1);
  if (after === "(" || before === "function") return true;
  const named = /^(?:const|let|var)$/.test(before) || after === ":" || after === "=";
  return named && !tokens.arrowAt(i + 1) && tokens.functionAt(i + 2);
}

function isConstant(tokens: Tokens, i: number, open: Open): boolean {
  const word = tokens.text(i);
  const before = tokens.text(i - 1);
  const after = tokens.text(i + 1);
  return (
    CONSTANTS.has(word) ||
    BUILTINS.has(word) ||
    before === "const" ||
    (open.pattern === 1 && before !== "=" && before !== ":") ||
    /^[A-Z][A-Z0-9_]+$/.test(word) ||
    after === "." ||
    (after === "?" && tokens.text(i + 2) === ".") ||
    (PRIMITIVES.has(word) && /^[:<|&,]$/.test(before))
  );
}

/** JSON and JSONC: a key is coloured as a keyword, as shiki does, and other strings as strings. */
export function json(source: string): Span[] {
  const tokens = lexJs(source);
  return tokens.flatMap((token, i): Span[] => {
    const word = source.slice(token.start, token.end);
    const next = tokens[i + 1];
    const isKey = next && source.slice(next.start, next.end) === ":";
    const colour =
      token.kind === "comment"
        ? "comment"
        : token.kind === "string"
          ? isKey
            ? "keyword"
            : "string"
          : token.kind === "number" || token.kind === "name"
            ? "constant"
            : word === ":" || word === ","
              ? "punctuation"
              : null;
    return colour ? [{ colour, start: token.start, end: token.end }] : [];
  });
}
