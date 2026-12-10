import re, html as htmllib
raw = open("datasets/raw_cosing/cdph_mercury.html", encoding="utf-8", errors="ignore").read()
imgs = re.findall(r'<img[^>]+src=["\']([^"\']*PublishingImages[^"\']+)["\'][^>]*>', raw, re.I)
for i, s in enumerate(sorted(set(htmllib.unescape(x) for x in imgs))):
    print(i + 1, s.rsplit("/", 1)[-1])
