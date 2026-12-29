"""Stamps index.html with a short hash of each script and style file.

Browsers keep files for a while, so without this a player can get the new page
with old scripts or styles. Run it after changing js/ or style.css:

    python stamp.py
"""
import hashlib, json, pathlib, re

root = pathlib.Path(__file__).parent
stamp = lambda f: f"{f}?v={hashlib.sha256((root / f).read_bytes()).hexdigest()[:10]}"

page = root / 'index.html'
html = page.read_text(encoding='utf8')
files = sorted(p.relative_to(root).as_posix() for p in (root / 'js').glob('*.js'))
imports = json.dumps({'imports': {f'./{f}': f'./{stamp(f)}' for f in files if f != 'js/ui.js'}}, indent=2)

for pattern, text in [
    (r'href="style\.css[^"]*"', f'href="{stamp("style.css")}"'),
    (r'src="js/ui\.js[^"]*"', f'src="{stamp("js/ui.js")}"'),
    (r'(?s)<script type="importmap">.*?</script>', f'<script type="importmap">\n{imports}\n</script>'),
]:
    html, n = re.subn(pattern, lambda _: text, html)
    assert n == 1, f'{pattern} matched {n} times'
page.write_text(html, encoding='utf8', newline='\n')
print('stamped', len(files) + 1, 'files')
