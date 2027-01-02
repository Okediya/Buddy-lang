"""Reproducible free-GPU Nano XL experiment; preserves files in the chosen run directory."""
import argparse
import hashlib
import json
import re
import subprocess
import urllib.request
from pathlib import Path

from huggingface_hub import hf_hub_download, list_repo_files

REPO = Path(__file__).resolve().parents[1]
DATA = "HuggingFaceTB/cosmopedia-100k"
REV = "8fdb6dada238c1d46dd8cf61da2fb4f9c36f654d"
FILES = {
    "train-00000-of-00002.parquet": "fe285ca4164b581ccd268962027c7d100c2d2df35dab41784c8f92d08c51dce7",
    "train-00001-of-00002.parquet": "187fbbe2b128a18d36733065456d0f68f0e331c4cb1943e1b369f087fae4db84",
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("--positions", type=int, default=30_000_000)
    args = parser.parse_args()
    work = args.work.resolve()
    work.mkdir(parents=True, exist_ok=True)

    def run(*command):
        subprocess.run([str(x) for x in command], cwd=work, check=True)

    def node(script, *values):
        run("node", REPO / "scripts" / script, *values)

    base = work / "nano-base.json"
    if not base.exists():
        request = urllib.request.Request("https://getbuddyai.app/model-a-nano/", headers={"User-Agent":"Mozilla/5.0 BuddyNanoTraining"})
        html = urllib.request.urlopen(request, timeout=90).read().decode("utf-8")
        match = re.search(r'<script[^>]*id="model"[^>]*>(.*?)</script>', html, re.S)
        if not match:
            raise RuntimeError("Buddy tokenizer source not found")
        model = json.loads(match.group(1))
        del model["weights"]
        base.write_text(json.dumps(model))
    node("nano-xl-vocab.mjs", "nano-base.json", "vocabulary-xl.json")

    paths = []
    available = list_repo_files(DATA, repo_type="dataset", revision=REV)
    for filename, expected in FILES.items():
        candidates = [name for name in available if Path(name).name == filename]
        if len(candidates) != 1:
            raise RuntimeError(f"Missing or ambiguous dataset file: {filename}")
        path = Path(hf_hub_download(DATA, candidates[0], repo_type="dataset", revision=REV))
        with path.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != expected:
                raise RuntimeError(f"Unexpected dataset checksum: {filename}")
        paths.append(path)

    if not (work / "xl-meta.json").exists():
        run("python", "-u", REPO / "scripts/nano-modern-text.py", "documents.jsonl", *paths, "--sample-modulus", "2", "--limit-per-file", "25000")
        node("nano-stream-prepare.mjs", "vocabulary-xl.json", "documents.jsonl", "xl.bin", "xl-meta.json", args.positions)
    if not (work / "xl-metrics.json").exists():
        opts = ["--fresh"]
        if (work / "xl.f32.partial").exists():
            opts += ["--resume", "xl.f32.partial"]
        run("python", "-u", REPO / "python/train_nano_gpu.py", "xl.bin", "xl.f32", "xl-metrics.json", *opts, "--tokens", "2048", "--log-every", "100", "--save-every", "500")
    node("nano-gpu-export.mjs", "xl-meta.json", "xl.f32", "xl-metrics.json", "xl.json", "fresh")
    print("XL_PRETRAIN_COMPLETE", flush=True)

if __name__ == "__main__":
    main()
