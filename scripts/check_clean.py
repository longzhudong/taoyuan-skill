"""查一个文件夹或文件里有没有和 Mossmere 源码相同的代码。

用法：
    python check_clean.py <Mossmere 的 src 文件夹> <要查的文件或文件夹> [更多文件或文件夹]

做法：把 Mossmere 每个源文件里的空白全部去掉，连成一个长字符串。
要查的 .js / .mjs / .glsl 文件逐行去掉空白，长度不少于 MIN 个字符的行，如果是那个长字符串的一段，就算相同。
要查的 .md 文件只看代码块里的行和行内代码（反引号里的内容）。
注释行（// 开头）和 import 行不算。
最后打印每个文件的相同行数；有相同行时退出码是 1。

它只能查出一字不差的片段（不管空白和换行）。改过变量名的改写查不出来，要靠人读。
"""
import re
import sys
from pathlib import Path

MIN = 24
CODE = {'.js', '.mjs', '.glsl', '.ts'}
SKIP = re.compile(r'^(//|import\b|\*|/\*)')


def squeeze(s):
    return re.sub(r'\s+', '', s)


def corpus(src):
    parts = []
    for f in sorted(Path(src).rglob('*')):
        if f.suffix in CODE and 'node_modules' not in f.parts:
            parts.append(squeeze(f.read_text(encoding='utf-8', errors='ignore')))
    return '\n'.join(parts)


def candidates(path):
    text = path.read_text(encoding='utf-8', errors='ignore')
    if path.suffix == '.md':
        inside = False
        for no, line in enumerate(text.splitlines(), 1):
            if line.lstrip().startswith('```'):
                inside = not inside
                continue
            if inside:
                yield no, line
            else:
                for span in re.findall(r'`([^`]+)`', line):
                    yield no, span
    else:
        for no, line in enumerate(text.splitlines(), 1):
            yield no, line


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    moss = corpus(sys.argv[1])
    files = []
    for arg in sys.argv[2:]:
        p = Path(arg)
        if p.is_dir():
            files += [f for f in sorted(p.rglob('*')) if f.is_file() and f.suffix in CODE | {'.md'} and 'node_modules' not in f.parts]
        else:
            files.append(p)
    total = 0
    for f in files:
        hits = []
        for no, line in candidates(f):
            raw = line.strip()
            if SKIP.match(raw):
                continue
            s = squeeze(raw)
            if len(s) >= MIN and s in moss:
                hits.append((no, raw))
        total += len(hits)
        print(f'{f}: {len(hits)} 行相同')
        for no, raw in hits:
            print(f'    {no}: {raw[:110]}')
    print(f'合计 {total} 行相同')
    return 1 if total else 0


if __name__ == '__main__':
    sys.exit(main())
