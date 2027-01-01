"""Build the offline noun graph from the pinned WordNet 3.0 database."""
import gzip
import hashlib
import json
from pathlib import Path
import sys
import tarfile

archive = Path(sys.argv[1])
if hashlib.sha256(archive.read_bytes()).hexdigest() != '658b1ba191f5f98c2e9bae3e25c186013158f30ef779f191d2a44e5d25046dc8':
    raise SystemExit('Unexpected WordNet archive')

# Reference definitions already shipped in the base file by lemma and sense.
entries = json.loads(gzip.decompress(Path('model-a/english-v1.bin').read_bytes()))['entries']
rows = []
ids = {}
with tarfile.open(archive, 'r:gz') as source:
    for raw in source.extractfile('dict/data.noun'):
        if raw.startswith(b' '):
            continue
        meta, gloss = raw.decode('ascii').split('|', 1)
        fields = meta.split()
        end = 4 + 2 * int(fields[3], 16)
        names = [name.replace('_', ' ') for name in fields[4:end:2]]
        parents = [fields[i+1] for i in range(end+1, end+1+int(fields[end])*4, 4)
                   if fields[i] in ('@', '@i') and fields[i+2] == 'n']
        definition = gloss.split('; "')[0].strip()
        for n, name in enumerate(names):
            senses = entries.get(name.lower(), [])
            ref = next((j for j, row in enumerate(senses)
                        if row[0] == 'noun' and row[1] == definition), None)
            if ref is not None:
                definition = n * 5 + ref
                break
        ids[fields[0]] = len(rows)
        rows.append([names, parents, definition])
    # Prefer senses in WordNet frequency order rather than file order.
    senses = {}
    for raw in source.extractfile('dict/index.noun'):
        if raw.startswith(b' '):
            continue
        fields = raw.decode('ascii').split()
        count = int(fields[2])
        if count > 1:
            senses[fields[0].replace('_', ' ')] = [ids[offset] for offset in fields[-count:]]
for row in rows:
    row[1] = [ids[offset] for offset in row[1]]
data = {'format':'buddy.nouns.v1', 'rows':rows, 'senses':senses}
body = json.dumps(data, separators=(',', ':')).encode()
encoded = gzip.compress(body, compresslevel=9, mtime=0)
Path('model-a/nouns-v1.bin').write_bytes(encoded)
print(len(rows), 'concepts,', sum(len(row[1]) for row in rows), 'connections,',
      len(set(name.lower() for row in rows for name in row[0])), 'names,', len(encoded), 'bytes')
