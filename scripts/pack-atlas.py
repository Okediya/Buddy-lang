"""Build Model A's local factual index with Python 3 and the standard library.

See model-a/atlas-sources.txt for credits and licenses. A directory containing
the original downloads is the only input. Never read messages or attachments.
"""
import bz2
import csv
import datetime
import gzip
import hashlib
import io
import json
import re
import sys
import zipfile
from pathlib import Path

directory = Path(sys.argv[1])
target = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("model-a/atlas-v1.bin")
hashes = {
    "cities.zip": "00f26d4f0e87784054345585b8b1a181435eb43a575712e7139e4bee3efb83f5",
    "countries.txt": "79f8f59ea01cbb40438bf1856dd6c2ff201f03f8fc72d0530b2646aaf603ef04",
    "elements.json": "72172d545a82477cc17e8055182ee3c98ed786361def98fe6c42b98c398015a6",
    "people.bz2": "11962cce36e2928fbf868b4b1b686bfc9abe7a72b9ded49e35ea4d50b432c662",
    "regions.txt": "f8f097f17c62ce2d751a235be3cae5ca5d099c5794d8eab3afb0385f08f05813",
}
for file, digest in hashes.items():
    if hashlib.sha256((directory / file).read_bytes()).hexdigest() != digest:
        raise ValueError(f"Review changes in {file} before updating the source digest")


def read_tsv(file):
    with (directory / file).open(encoding="utf8") as rows:
        for line in rows:
            if line.strip() and not line.startswith("#"):
                yield [v.strip() for v in line.split("\t")]


# GeoNames lists one main capital. Preserve multiple seats of government
# separately in the reader. Omit retired codes and fix older place names.
capitals = {"KZ": "Astana", "US": "Washington, D.C.", "PW": "Ngerulmud",
            "LK": "Sri Jayawardenepura Kotte", "BR": "Brasília"}
countries = {}
for r in read_tsv("countries.txt"):
    iso = r[0]
    if iso in {"CS", "AN"}:
        continue
    languages = list(dict.fromkeys(s.split("-")[0] for s in r[15].split(",") if s))
    countries[iso] = [r[4], capitals.get(iso, r[5]), r[8], r[10], languages,
                      int(r[7] or 0), float(r[6] or 0), r[17], r[12]]

regions = {r[0]: r[1] for r in read_tsv("regions.txt")}
cities = []
with zipfile.ZipFile(directory / "cities.zip") as archive:
    with archive.open("cities15000.txt") as raw:
        for line in io.TextIOWrapper(raw, encoding="utf8"):
            r = line.split("\t")
            if r[8] not in countries or r[7] in {"PPLQ", "PPLH"}:
                continue
            region = regions.get(r[8] + "." + r[10], "")
            cities.append([r[1], r[8], region, int(r[14]), r[17], r[2] if r[2] != r[1] else ""])
cities.sort(key=lambda v: (v[1], v[2], -v[3]))

# Store occupation categories, not sensitive labels, personal contacts or accounts.
skip = {"", "INSPIRATION", "COMPANION", "EXTREMIST", "MAFIOSO", "PORNOGRAPHIC ACTOR"}
rename = {"SNOOKER": "snooker player", "GO PLAYER": "Go player", "YOUTUBER": "YouTuber",
          "SOCCER PLAYER": "footballer (soccer)", "MARTIAL ARTS": "martial artist",
          "MILITARY PERSONNEL": "military figure", "AMERICAN FOOTBALL PLAYER": "American football player"}
people = []


def stamp(row, prefix):
    """Store calendar dates where defensible, signed years for older accounts."""
    raw = row[prefix + "date"]
    year = int(row[prefix + "year"] or 0)
    if raw and re.fullmatch(r"\d{4}-\d{2}-\d{2}", raw):
        try:
            date = datetime.date.fromisoformat(raw)
        except ValueError:
            return year
        if year >= 1500 and abs(date.year - year) <= 1:
            return int(raw.replace("-", ""))
    return year


with bz2.open(directory / "people.bz2", "rt", encoding="utf8") as data:
    for row in csv.DictReader(data):
        name, job = row["name"].strip(), row["occupation"]
        if row["is_group"] != "FALSE" or job in skip or not (1 < len(name) < 110):
            continue
        birth, death = stamp(row, "birth"), stamp(row, "death")
        year = birth // 10000 if birth > 10000 else birth
        end = death // 10000 if death > 10000 else death
        if not year or year > 2007 or year < -4000:
            continue
        if end and (end < year or end - year > 125 or end > 2025):
            continue
        if birth > 10000 and death > 10000 and death < birth:
            continue
        city, country = row["bplace_name"].strip(), row["bplace_country"].strip()
        place = city
        if country and country not in city.split(", "):
            place = (city + ", " if city else "") + country
        people.append([name, rename.get(job, job.lower()), birth, death, place])
people.sort(key=lambda v: (v[1], v[4], v[0]))

# Only selected factual fields from the PubChem periodic table.
table = json.loads((directory / "elements.json").read_text(encoding="utf8"))["Table"]
columns = table["Columns"]["Column"]
elements = []
for row in table["Row"]:
    entry = dict(zip(columns, row["Cell"]))
    elements.append([entry[key] for key in ("Name", "Symbol", "AtomicNumber", "AtomicWeight",
                                           "ElectronConfiguration", "MeltingPoint", "BoilingPoint",
                                           "GroupBlock", "YearDiscovered", "StandardState")])
if [int(r[2]) for r in elements] != list(range(1, 119)):
    raise ValueError("Incomplete periodic table")

records = {"people": people, "countries": countries, "cities": cities, "elements": elements}
print({k: len(v) for k, v in records.items()})
payload = json.dumps({"format": "buddy.atlas.v1", **records}, ensure_ascii=False, separators=(",", ":"))
with target.open("wb") as f:
    with gzip.GzipFile(fileobj=f, mode="wb", filename="", mtime=0, compresslevel=9) as stream:
        stream.write(payload.encode())
print(target, target.stat().st_size, "bytes", hashlib.sha256(target.read_bytes()).hexdigest())
