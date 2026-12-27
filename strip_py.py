import io
import pathlib
import tokenize

SKIP = {".venv", "__pycache__", ".cache", "node_modules"}

for f in pathlib.Path("services/ai").rglob("*.py"):
    if SKIP & set(f.parts):
        continue
    src = f.read_text(encoding="utf8")
    lines = src.splitlines(keepends=True)
    comments = [t for t in tokenize.generate_tokens(io.StringIO(src).readline) if t.type == tokenize.COMMENT]
    for t in reversed(comments):
        row, col = t.start
        kept = lines[row - 1][:col].rstrip()
        lines[row - 1] = (kept + "\n") if kept else None
    f.write_text("".join(l for l in lines if l is not None), encoding="utf8")
    print("cleaned", f)