"""Parse a sitemap supplied on stdin and return its kind and locations."""
import json
import sys
from xml.etree import ElementTree


namespace = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
document = sys.stdin.buffer.read(52_428_801)
if len(document) > 52_428_800 or b"<!DOCTYPE" in document.upper() or b"\0" in document:
    raise ValueError("Expected a sitemap with no DTD, at most 50 MB")

root = ElementTree.fromstring(document)
rules = {namespace + "urlset": "url", namespace + "sitemapindex": "sitemap"}
entry_tag = namespace + rules[root.tag]
if not len(root) or len(root) > 50_000:
    raise ValueError("Expected 1 to 50,000 sitemap entries")

locations = []
for entry in root:
    matching = entry.findall(namespace + "loc")
    if entry.tag != entry_tag or len(matching) != 1 or len(matching[0]) or not matching[0].text:
        raise ValueError("Each entry must have one location")
    locations.append(matching[0].text.strip())

print(json.dumps({"kind": rules[root.tag], "locations": locations}))
