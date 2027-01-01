import argparse
import hashlib
import json
import re
import random
import time
import urllib.request
from pathlib import Path

BOOKS = [
    (1661, "The Adventures of Sherlock Holmes", "Arthur Conan Doyle", "train"),
    (37134, "The Elements of Style", "William Strunk Jr.", "train"),
    (35, "The Time Machine", "H. G. Wells", "train"),
    (1342, "Pride and Prejudice", "Jane Austen", "train"),
    (74, "The Adventures of Tom Sawyer", "Mark Twain", "train"),
    (55, "The Wonderful Wizard of Oz", "L. Frank Baum", "train"),
    (27378, "The Story of the Heavens", "Robert Stawell Ball", "train"),
    (64601, "Elementary Botany", "George Francis Atkinson", "train"),
    (14264, "The Practice and Science of Drawing", "Harold Speed", "train"),
    (11, "Alice's Adventures in Wonderland", "Lewis Carroll", "valid"),
    (2397, "The Story of My Life", "Helen Keller", "valid"),
]

def prepare(directory, epochs):
    directory = Path(directory)
    sources = directory / "sources"
    sources.mkdir(parents=True, exist_ok=True)
    split = {"train": [], "valid": []}
    manifest = []
    for number, title, author, part in BOOKS:
        url = f"https://www.gutenberg.org/cache/epub/{number}/pg{number}.txt"
        path = sources / f"{number}.txt"
        if not path.exists():
            request = urllib.request.Request(url, headers={"User-Agent": "BuddyNanoResearch/1.0"})
            with urllib.request.urlopen(request, timeout=60) as response:
                raw = response.read(5_000_001)
            if len(raw) > 5_000_000:
                raise ValueError(f"Unexpected source size {number}")
            path.write_bytes(raw)
            time.sleep(1)
        raw = path.read_bytes()
        text = raw.decode("utf-8-sig")
        match = re.search(r"\*\*\* START OF THE PROJECT GUTENBERG EBOOK[^\n]*\n(.*?)\*\*\* END OF THE PROJECT GUTENBERG EBOOK", text, re.S)
        if not match:
            raise ValueError(f"Source boundaries not found: {number}")
        words = re.sub(r"\s+", " ", match[1]).strip().split()
        rng = random.Random(number)
        chunks, pos = [], 0
        while pos < len(words):
            length = rng.choice([160, 300, 500, 680, 780])
            chunk = " ".join(words[pos:pos+length])
            pos += length
            if len(chunk) >= 300:
                chunks.append(chunk)
        rng.shuffle(chunks)
        limit = 340_000 if part == "train" else 120_000
        selected, count = [], 0
        for chunk in chunks:
            size = len(chunk.encode("utf-16-le"))//2
            if count+size <= limit:
                selected.append(chunk)
                count += size
        split[part].extend(selected)
        manifest.append(dict(id=number, title=title, author=author, split=part, source=url, sha256=hashlib.sha256(raw).hexdigest(), documents=len(selected), characters=count))
    for part in split:
        split[part] = list(dict.fromkeys(split[part]))
    if set(split["train"]) & set(split["valid"]):
        raise ValueError("Duplicate train and validation documents")
    split.update(objective="causal-text", training=dict(batch=2048, epochs=epochs, rate=.00035, seed=198, bits=6))
    (directory/"pretrain.json").write_text(json.dumps(split))
    (directory/"sources.json").write_text(json.dumps(manifest, indent=2))
    print({part: (len(split[part]), sum(map(len, split[part]))) for part in ("train","valid")})

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory")
    parser.add_argument("--epochs", type=int, default=3)
    args = parser.parse_args()
    prepare(args.directory, args.epochs)
