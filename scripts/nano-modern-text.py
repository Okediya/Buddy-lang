import argparse
import hashlib
import json
import re
import unicodedata
from pathlib import Path

import pyarrow.parquet as pq

REVISION = "8fdb6dada238c1d46dd8cf61da2fb4f9c36f654d"
SOURCE = "https://huggingface.co/datasets/HuggingFaceTB/cosmopedia-100k"
PII = re.compile(r"\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:\d[ -]?){10,}\b", re.I)
RISK = re.compile(r"\b(?:weapon|explosive|malware|credit card number|social security number|self.harm|suicide|pornograph\w*|rape|kill myself|medical diagnosis|prescription)\b", re.I)
def prepare(files, output, limit, sample_modulus):
    seen, written = set(), 0
    counts = {"train":0,"valid":0}
    with open(output,"w",encoding="utf-8") as sink:
        for path in files:
            f = pq.ParquetFile(path)
            count = 0
            for batch in f.iter_batches(batch_size=256, columns=["text"]):
                for text in batch.column(0).to_pylist():
                    if not isinstance(text,str):
                        continue
                    text = re.sub(r"\s+"," ",unicodedata.normalize("NFKC",text)).strip()
                    if not 300 <= len(text) <= 65535 or PII.search(text) or RISK.search(text):
                        continue
                    digest = hashlib.sha256(text.encode()).hexdigest()
                    if int(digest[:8],16)%sample_modulus != 0 or digest in seen:
                        continue
                    key = hashlib.sha256(text[:500].casefold().encode()).hexdigest()
                    if key in seen:
                        continue
                    seen.update((digest,key))
                    split="valid" if int(key[:8],16)%50==0 else "train"
                    sink.write(json.dumps({"split":split,"text":text,"sha256":digest},ensure_ascii=False)+"\n")
                    counts[split]+=1
                    written+=1
                    count+=1
                    if count>=limit:
                        break
                if count>=limit:
                    break
    print(json.dumps({"dataset":SOURCE,"revision":REVISION,"license":"Apache-2.0","generated_by":"Mixtral-8x7B-Instruct-v0.1 (text only; no weights)","documents":counts,"sample_modulus":sample_modulus,"input_files":[str(file) for file in files]}))

if __name__ == "__main__":
    p=argparse.ArgumentParser()
    p.add_argument("output")
    p.add_argument("files",nargs="+")
    p.add_argument("--limit-per-file",type=int,default=10000)
    p.add_argument("--sample-modulus",type=int,default=5)
    args=p.parse_args()
    if args.sample_modulus < 1 or args.limit_per_file < 1:
        p.error("Sampling and document limits must be positive")
    prepare(args.files,args.output,args.limit_per_file,args.sample_modulus)
