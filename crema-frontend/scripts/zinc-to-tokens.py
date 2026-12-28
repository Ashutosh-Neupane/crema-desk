"""Raw zinc light/dark pairs in one class string -> the theme's semantic utilities (bg-surface-*, text-ink*, border-outline*).
A pair is only replaced when both halves sit in the same string literal, so dark mode never loses its value.
usage (from crema-frontend/): python3 scripts/zinc-to-tokens.py [--write] files..."""
import re, sys, collections

# (light, [dark options], token): the light class sets the position; any one dark option completes the pair
PAIRS = [
    ("text-zinc-900", ["dark:text-zinc-100", "dark:text-zinc-50"], "text-ink"),
    ("text-zinc-800", ["dark:text-zinc-100", "dark:text-zinc-200"], "text-ink"),
    ("text-zinc-600", ["dark:text-zinc-400", "dark:text-zinc-300"], "text-ink-muted"),
    ("text-zinc-500", ["dark:text-zinc-400"], "text-ink-muted"),
    ("hover:text-zinc-900", ["dark:hover:text-zinc-100", "dark:hover:text-zinc-50"], "hover:text-ink"),
    ("border-zinc-200", ["dark:border-zinc-800"], "border-outline"),
    ("border-zinc-200", ["dark:border-zinc-700"], "border-outline-strong"),
    ("border-zinc-300", ["dark:border-zinc-700", "dark:border-zinc-600"], "border-outline-strong"),
    ("border-zinc-100", ["dark:border-zinc-800"], "border-outline"),
    ("divide-zinc-100", ["dark:divide-zinc-800"], "divide-outline"),
    ("divide-zinc-200", ["dark:divide-zinc-800"], "divide-outline"),
    ("bg-white", ["dark:bg-zinc-900"], "bg-surface-raised"),
    ("bg-zinc-50", ["dark:bg-zinc-950", "dark:bg-zinc-900"], "bg-surface-base"),
    ("hover:bg-zinc-100", ["dark:hover:bg-zinc-800"], "hover:bg-surface-hover"),
    ("hover:bg-zinc-50", ["dark:hover:bg-zinc-800", "dark:hover:bg-zinc-800/50", "dark:hover:bg-zinc-900"], "hover:bg-surface-hover"),
]
# a light class alone whose value already matches the token closely in both themes (zinc-500 alone was 3.9:1 in dark)
SINGLES = {"text-zinc-500": "text-ink-muted"}

# single-line literals only: a backtick string spanning lines may be two templates with code between them
LIT = re.compile(r'"[^"\n]*zinc-[^"\n]*"|`[^`\n]*zinc-[^`\n]*`|\'[^\'\n]*zinc-[^\'\n]*\'')

def convert(lit, stats):
    q, body = lit[0], lit[1:-1]
    toks = re.split(r'(\s+|\$\{[^}]*\})', body)  # whitespace and ${...} are kept as their own parts, untouched
    def idx(c):
        return [i for i, t in enumerate(toks) if t == c]
    removed = []
    changed = False
    for light, darks, token in PAIRS:
        for i in idx(light):
            for d in darks:
                j = idx(d)
                if j:
                    toks[i] = token; toks[j[0]] = None; removed.append(j[0]); stats[f"{light} {d}"] += 1; changed = True
                    break
    for light, token in SINGLES.items():
        for i in idx(light):
            # alone: no dark:text-* in the same string that would fight the token
            if not any(t and t.startswith("dark:text-") for t in toks):
                toks[i] = token; stats[f"{light} (alone)"] += 1; changed = True
    if not changed:
        return lit
    # a dropped class takes one neighbouring space with it (the one before it, else the one after), nothing more:
    # the literal's own leading / trailing spaces (string concatenation) stay as they were
    for j in removed:
        if j > 0 and toks[j - 1] is not None and toks[j - 1].isspace():
            toks[j - 1] = None
        elif j + 1 < len(toks) and toks[j + 1] is not None and toks[j + 1].isspace():
            toks[j + 1] = None
    return q + "".join(t for t in toks if t is not None) + q

write = "--write" in sys.argv
stats = collections.Counter()
for path in [a for a in sys.argv[1:] if a != "--write"]:
    src = open(path).read()
    new = LIT.sub(lambda m: convert(m.group(0), stats), src)
    if new != src and write:
        open(path, "w").write(new)
for k, v in stats.most_common():
    print(f"{v:5d}  {k}")
print("total", sum(stats.values()))
