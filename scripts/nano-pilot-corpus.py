import json, re, hashlib, random
from pathlib import Path
base=Path.cwd()
sources=[
    ('1661','The Adventures of Sherlock Holmes','Arthur Conan Doyle (1859–1930)','train',80),
    ('37134','The Elements of Style, original edition','William Strunk (1869–1946)','train',60),
    ('35','The Time Machine','H. G. Wells (1866–1946)','train',80),
    ('11',"Alice’s Adventures in Wonderland",'Lewis Carroll (1832–1898)','valid',25),
]
splits={'train':[],'valid':[]}
manifest=[]
for sid,title,author,split,quota in sources:
    path=base/'sources'/f'{sid}.txt'
    raw=path.read_bytes()
    text=raw.decode('utf-8-sig')
    match=re.search(r'\*\*\* START OF THE PROJECT GUTENBERG EBOOK[^\n]*\n(.*?)\*\*\* END OF THE PROJECT GUTENBERG EBOOK',text,re.S)
    if not match: raise ValueError(f'No source boundaries {sid}')
    words=re.sub(r'\s+',' ',match[1]).strip().split()
    chunks=[' '.join(words[i:i+90]) for i in range(30,len(words)-90,90)]
    rng=random.Random(int(sid))
    chosen=rng.sample(chunks,min(quota,len(chunks)))
    splits[split].extend(chosen)
    manifest.append(dict(id=sid,title=title,author=author,split=split,documents=len(chosen),url=f'https://www.gutenberg.org/ebooks/{sid}',sha256=hashlib.sha256(raw).hexdigest(),source=f'https://www.gutenberg.org/cache/epub/{sid}/pg{sid}.txt'))
for split in splits: splits[split]=list(dict.fromkeys(splits[split]))
assert not set(splits['train'])&set(splits['valid'])
splits['training']={'batch':512,'epochs':1,'rate':0.00005,'seed':198,'bits':6}
splits['objective']='causal-text'
(base/'pilot-pretrain.json').write_text(json.dumps(splits))
(base/'sources.json').write_text(json.dumps(manifest,indent=2))
print({k:(len(v),sum(map(len,v))) for k,v in splits.items() if isinstance(v,list)})
