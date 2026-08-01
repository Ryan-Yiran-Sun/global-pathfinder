from pathlib import Path
import sys
import pdfplumber

source = Path(sys.argv[1])
selected = None
if len(sys.argv) > 2:
    selected = {int(value) for value in sys.argv[2].split(",")}
with pdfplumber.open(source) as document:
    for index, page in enumerate(document.pages, start=1):
        if selected is not None and index not in selected:
            continue
        print(f"\n--- PAGE {index} ---\n")
        print(page.extract_text(x_tolerance=2, y_tolerance=3) or "")
