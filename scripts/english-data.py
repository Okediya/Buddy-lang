"""Read two pinned public archives in memory. No extraction, network calls or downloads."""
import hashlib
import json
from pathlib import Path
import re
import sys
import tarfile
import zipfile

root = Path(sys.argv[1])
for filename, digest in [
    ('wordnet.tgz', '658b1ba191f5f98c2e9bae3e25c186013158f30ef779f191d2a44e5d25046dc8'),
    ('prose.zip', '2d3c3ab548c653944310f37f536443ec85d0a0ad855fcae217a0c9efdce2d611'),
]:
    if hashlib.sha256((root / filename).read_bytes()).hexdigest() != digest:
        raise SystemExit('Wrong archive version for '+filename)

# Split by book before constructing the vocabulary. No chapters are shared.
training = ['austen-emma', 'austen-sense', 'bryant-stories', 'burgess-busterbrown',
            'chesterton-ball', 'chesterton-brown', 'edgeworth-parents', 'melville-moby_dick']
development = ['austen-persuasion']
test = ['carroll-alice', 'chesterton-thursday']
def books(titles):
    with zipfile.ZipFile(root / 'prose.zip') as archive:
        for title in titles:
            raw = archive.read('gutenberg/'+title+'.txt').decode('latin-1')
            paragraphs = re.split(r'\n\s*\n', raw.replace('\r',''))
            for para in paragraphs:
                line = ' '.join(para.split())
                if line and not line.startswith('['):
                    yield line

definitions = {}
glosses = []
with tarfile.open(root / 'wordnet.tgz','r:gz') as archive:
    for pos in ['noun','verb','adj','adv']:
        data = archive.extractfile('dict/data.'+pos).read().decode('ascii').splitlines()
        notice = '\n'.join(re.sub(r'^\s*\d+ ?', '', row).rstrip() for row in data[:29]) + '\n'
        lookup = {}
        for row in data[29:]:
            meta, gloss = row.split('|',1)
            parts = meta.split()
            names = [s.split('(')[0].replace('_',' ') for s in parts[4:4+2*int(parts[3],16):2]]
            gloss = gloss.strip()
            glosses.append(', '.join(names)+' — '+gloss)
            lookup[parts[0]] = (gloss.split('; "')[0].strip(), names)
        for row in archive.extractfile('dict/index.'+pos):
            if row.startswith(b' '):
                continue
            parts = row.decode('ascii').split()
            word = parts[0]
            if not re.fullmatch('[a-z]{3,24}',word):
                continue
            senses = int(parts[2])
            tagged = int(parts[-senses-1])
            for rank,offset in enumerate(parts[-senses:][:4]):
                gloss, synonyms = lookup[offset]
                if not gloss or len(gloss)>220:
                    continue
                related = [s for s in synonyms if s.lower()!=word and len(s)<28][:3]
                definitions.setdefault(word,[]).append((rank>=tagged,rank,pos,gloss,related))
for word,rows in definitions.items():
    rows.sort(key=lambda x:x[:2])
    definitions[word] = [row[2:] for row in rows[:5]]
json.dump(dict(notice=notice, entries=definitions,
               train='\n'.join(books(training))+'\n'+'\n'.join(glosses),
               dev='\n'.join(books(development)), test='\n'.join(books(test))),
          sys.stdout, ensure_ascii=False)
