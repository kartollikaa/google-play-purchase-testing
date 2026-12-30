"""Links, anchors, case numbers and the llms.txt index must match the files."""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = "https://raw.githubusercontent.com/kartollikaa/google-play-purchase-testing/main/"
PAGES = [path for path in ROOT.rglob("*.md") if "private" not in path.relative_to(ROOT).parts]


def prose(path):
    return re.sub(r"```.*?```", "", path.read_text(encoding="utf-8"), flags=re.S)


def anchors(path):
    titles = re.findall(r"^#+ (.*)$", prose(path), re.M)
    return {re.sub(r"[^\w\- ]", "", title.replace("`", "").lower()).strip().replace(" ", "-") for title in titles}


def broken_links(path):
    text = prose(path)
    links = re.findall(r"\]\(([^)\s]+)\)", text) + re.findall(r'src="([^"]+)"', text)
    for link in links:
        if link.startswith("http"):
            continue
        name, _, anchor = link.partition("#")
        target = (path.parent / name).resolve() if name else path
        if not target.exists() or anchor and anchor not in anchors(target):
            yield f"{path.relative_to(ROOT)}: {link}"


class DocsTest(unittest.TestCase):
    def test_local_links_and_anchors_exist(self):
        self.assertEqual([problem for page in PAGES for problem in broken_links(page)], [])

    def test_site_links_exist(self):
        text = (ROOT / "docs" / "index.html").read_text(encoding="utf-8")
        site = "https://kartollikaa.github.io/google-play-purchase-testing/"
        guide = re.findall(re.escape(RAW.replace("raw.githubusercontent.com", "github.com").replace("/main/", "/blob/main/")) + r'([^"#]+)', text)
        files = [f"docs/{name}" for name in re.findall(re.escape(site) + r'([^"#]+)', text) + re.findall(r'<script src="([^"]+)"', text)]
        self.assertTrue(guide and files)
        self.assertEqual([name for name in guide + files if not (ROOT / name).exists()], [])
        self.assertEqual([name for name in re.findall(r'href="#([^"]+)"', text) if f'id="{name}"' not in text], [])

    def test_case_numbers_have_no_gaps(self):
        for name, prefix, last in (("cases", "", 18), ("native", "N", 9), ("twa", "T", 7), ("subscriptions", "S", 15)):
            text = (ROOT / "docs" / f"{name}.md").read_text(encoding="utf-8")
            numbers = [int(n) for n in re.findall(rf"^\| {prefix}(\d+) \|", text, re.M)]
            self.assertEqual(numbers, list(range(1, last + 1)), name)

    def test_index_for_agents_lists_every_document(self):
        listed = set(re.findall(re.escape(RAW) + r"([^)\s]+)", (ROOT / "llms.txt").read_text(encoding="utf-8")))
        self.assertEqual([name for name in listed if not (ROOT / name).exists()], [])
        documents = {str(path.relative_to(ROOT)) for path in PAGES if path.name != "CLAUDE.md"}
        self.assertEqual(documents - listed, set())


if __name__ == "__main__":
    unittest.main()
