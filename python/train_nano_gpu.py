import argparse
import json
import math
import os
import random
import struct
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F


class Block(nn.Module):
    def __init__(self, d, h):
        super().__init__()
        self.d, self.h = d, h
        self.norm = nn.LayerNorm(d)
        self.qkv = nn.Linear(d, 3*d)
        self.proj = nn.Linear(d, d)
        self.ff_norm = nn.LayerNorm(d)
        self.up = nn.Linear(d, 4*d)
        self.down = nn.Linear(4*d, d)

    def forward(self, x):
        b, t, d = x.shape
        q, k, v = self.qkv(self.norm(x)).reshape(b, t, 3, self.h, d//self.h).permute(2, 0, 3, 1, 4)
        attention = F.scaled_dot_product_attention(q, k, v, is_causal=True)
        x = x + self.proj(attention.transpose(1, 2).reshape(b, t, d))
        return x + self.down(F.gelu(self.up(self.ff_norm(x)), approximate="none"))


class Nano(nn.Module):
    def __init__(self, d, h, l, v, t):
        super().__init__()
        self.embedding = nn.Embedding(v, d)
        self.position = nn.Embedding(t, d)
        self.blocks = nn.ModuleList(Block(d, h) for _ in range(l))
        self.head = nn.Linear(d, v)
        self.d = d
        with torch.no_grad():
            self.embedding.weight.normal_(std=.035)
            self.position.weight.normal_(std=.010)
            scale = .40 / math.sqrt(d)
            for block in self.blocks:
                for layer in (block.qkv, block.up):
                    layer.weight.normal_(std=scale)
                    layer.bias.zero_()
                for layer in (block.proj, block.down):
                    layer.weight.normal_(std=scale / math.sqrt(2*l))
                    layer.bias.zero_()
            self.head.weight.normal_(std=scale)
            self.head.bias.zero_()

    def forward(self, ids, targets=None):
        x = self.embedding(ids) + self.position.weight[:ids.shape[1]]
        for block in self.blocks:
            x = block(x)
        x = F.layer_norm(x, (self.d,), eps=1e-5)
        if targets is not None:
            x = x[targets >= 0]
        return self.head(x)

    def load_flat(self, flat):
        if len(flat) != sum(p.numel() for p in self.parameters()) or not np.isfinite(flat).all():
            raise ValueError("Incorrect or nonfinite checkpoint")
        offset = 0
        with torch.no_grad():
            for parameter in self.parameters():
                count = parameter.numel()
                parameter.copy_(torch.from_numpy(flat[offset:offset+count].copy()).reshape(parameter.shape))
                offset += count
        if offset != len(flat):
            raise ValueError("Incorrect checkpoint layout")

    def flat(self):
        return torch.cat([p.detach().float().cpu().reshape(-1) for p in self.parameters()]).numpy().astype("<f4", copy=False)


def read_stream(path):
    with open(path, "rb") as f:
        header = f.read(48)
        d, h, l, v, t, p, budget, nt, nv, epochs, _, seed = struct.unpack("<12i", header)
        rate = struct.unpack_from("<f", header, 40)[0]
        if not (8 <= d <= 512 and 1 <= h <= 16 and d % h == 0 and 1 <= l <= 12 and 260 <= v <= 4096 and 4 <= t <= 2048 and 0 < p <= 34000000 and 4 <= budget <= 2048 and 0 < nt <= 200000 and 0 < nv <= 20000 and 0 < epochs <= 200 and 0 < rate <= .1):
            raise ValueError("Invalid header")
        if p > 16000000 and (d,h,l,t) != (512,8,8,2048):
            raise ValueError("Unsupported XL dimensions")
        rows = []
        for _ in range(nt+nv):
            n, = struct.unpack("<i", f.read(4))
            if not 1 <= n <= min(t, budget):
                raise ValueError("Invalid row length")
            ids = np.frombuffer(f.read(4*(n+1)), dtype="<i4")
            if len(ids) != n+1 or (ids < 0).any() or (ids >= v).any():
                raise ValueError("Invalid token IDs")
            y = ids[1:].copy()
            if ids[0] != 0:
                answer = False
                for i, token in enumerate(ids[:-1]):
                    if token == 2:
                        answer = True
                    elif token == 3:
                        answer = False
                    if not answer:
                        y[i] = -100
            if not (y >= 0).any():
                raise ValueError("No supervised tokens")
            rows.append((ids[:-1], y))
        flat = np.frombuffer(f.read(), dtype="<f4")
        if len(flat) not in (0, p) or not np.isfinite(flat).all():
            raise ValueError("Invalid weight stream")
    return (d,h,l,v,t,p,epochs,rate,seed), rows[:nt], rows[nt:], flat


def batches(rows, budget, rng=None):
    order = list(range(len(rows)))
    if rng:
        rng.shuffle(order)
    for start in range(0, len(order), 128):
        group = sorted(order[start:start+128], key=lambda i: len(rows[i][0]))
        batch = []
        for i in group:
            n = len(rows[i][0])
            if batch and n*(len(batch)+1) > budget:
                yield [rows[j] for j in batch]
                batch = []
            batch.append(i)
        if batch:
            yield [rows[j] for j in batch]


def tensors(batch, device):
    t = max(len(x) for x, _ in batch)
    x = np.zeros((len(batch), t), dtype=np.int64)
    y = np.full_like(x, -100)
    for i, (ids, target) in enumerate(batch):
        x[i,:len(ids)] = ids
        y[i,:len(ids)] = target
    return torch.from_numpy(x).to(device), torch.from_numpy(y).to(device)


def save_flat(path, model):
    path = Path(path)
    temp = path.with_suffix(path.suffix+".tmp")
    model.flat().tofile(temp)
    os.replace(temp, path)


def train(args):
    (d,h,l,v,t,p,epochs,rate,seed), train_rows, valid_rows, flat = read_stream(args.input)
    torch.manual_seed(seed)
    device = torch.device(args.device)
    if device.type == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("No CUDA GPU attached. Select a GPU runtime in Colab.")
    model = Nano(d,h,l,v,t)
    if sum(a.numel() for a in model.parameters()) != p:
        raise ValueError("Parameter count differs from Buddy")
    if len(flat) and not args.fresh:
        model.load_flat(flat)
    if args.resume:
        model.load_flat(np.fromfile(args.resume, dtype="<f4"))
    model.to(device)
    dtype = torch.bfloat16 if device.type == "cuda" and torch.cuda.is_bf16_supported() else torch.float16
    mixed = device.type == "cuda"
    optimizer = torch.optim.AdamW(model.parameters(), lr=rate, weight_decay=.01)
    scaler = torch.amp.GradScaler("cuda", enabled=mixed and dtype == torch.float16)

    def evaluate(rows):
        model.eval()
        total, count = 0., 0
        with torch.no_grad():
            for batch in batches(rows, args.tokens):
                x,y = tensors(batch, device)
                selected = y[y >= 0]
                with torch.autocast(device_type=device.type, dtype=dtype, enabled=mixed):
                    loss = F.cross_entropy(model(x,y).float(), selected, reduction="sum")
                total += loss.item()
                count += selected.numel()
        return total/count

    initial = evaluate(valid_rows)
    best = initial
    history = []
    save_flat(args.output, model)
    print(json.dumps(dict(device=torch.cuda.get_device_name() if mixed else str(device), parameters=p, initial=initial)), flush=True)
    for epoch in range(epochs):
        model.train()
        start = time.monotonic()
        total, count, input_tokens, updates = 0., 0, 0, 0
        for batch in batches(train_rows, args.tokens, random.Random(seed+epoch)):
            x,y = tensors(batch, device)
            selected = y[y >= 0]
            optimizer.zero_grad(set_to_none=True)
            with torch.autocast(device_type=device.type, dtype=dtype, enabled=mixed):
                loss = F.cross_entropy(model(x,y).float(), selected)
            if not torch.isfinite(loss):
                raise RuntimeError("Nonfinite training loss")
            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1., error_if_nonfinite=not scaler.is_enabled())
            scaler.step(optimizer)
            scaler.update()
            n = selected.numel()
            total += loss.item()*n
            count += n
            input_tokens += sum(len(row[0]) for row in batch)
            updates += 1
            if args.log_every and updates % args.log_every == 0:
                print(json.dumps(dict(epoch=epoch+1, step=updates, input_tokens=input_tokens, training=total/count, tokens_per_second=input_tokens/max(time.monotonic()-start,.01))), flush=True)
            if args.save_every and updates % args.save_every == 0:
                save_flat(args.output+".partial", model)
        validation = evaluate(valid_rows)
        if not math.isfinite(validation):
            raise RuntimeError("Nonfinite validation loss")
        record = dict(epoch=epoch+1, initial=initial, training=total/count, validation=validation, step=updates, supervised=count, input_tokens=input_tokens, tokens_per_second=input_tokens/max(time.monotonic()-start, .01))
        history.append(record)
        if validation < best:
            best = validation
            save_flat(args.output, model)
        save_flat(args.output+".latest", model)
        Path(args.metrics).write_text(json.dumps(dict(best=best, history=history), indent=2))
        print(json.dumps(record), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("input")
    parser.add_argument("output")
    parser.add_argument("metrics")
    parser.add_argument("--device", default="cuda", choices=["cuda","cpu"])
    parser.add_argument("--tokens", type=int, default=4096)
    parser.add_argument("--fresh", action="store_true")
    parser.add_argument("--resume")
    parser.add_argument("--log-every", type=int, default=100)
    parser.add_argument("--save-every", type=int, default=0)
    args = parser.parse_args()
    if args.log_every < 0 or args.save_every < 0:
        parser.error("Invalid logging or partial checkpoint interval")
    if not 1 <= args.tokens <= 65536:
        parser.error("Invalid token budget")
    train(args)
