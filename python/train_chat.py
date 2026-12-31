"""CPU training backend for Buddy chat. The source has no executable Python."""
import array
import base64
import json
import sys

import torch
from torch.nn import functional as F

import buddy_torch


def fit(plan):
    torch.set_num_threads(2)
    cfg = plan["config"]
    seed = cfg["seed"]
    net = buddy_torch.build(plan["network"], device="cpu", seed=seed)
    offset = 4 + len(plan["inputs"])
    sequences = []
    for pair in plan["rows"]:
        prompt = [1] + [4 + t for t in pair["q"]] + [2]
        answer = [offset + t for t in pair["a"]] + [3]
        sequences.append((prompt + answer[:-1], [-100] * (len(prompt) - 1) + answer))

    # Pad only to the longest sequence in a minibatch. Never optimize prompt tokens.
    def step(rows):
        width = max(len(x) for x, _ in rows)
        x = torch.tensor([x + [0] * (width - len(x)) for x, _ in rows])
        y = torch.tensor([y + [-100] * (width - len(y)) for _, y in rows])
        mask = y != -100
        # Avoid projecting padding or prompt positions to the whole vocabulary.
        logits = net[-1](net[:-1](x)[mask])
        loss = F.cross_entropy(logits, y[mask], reduction="none")
        # Give the first few decisions the same attention as the longer replies.
        weights = (1.0 + 4.0 * (mask.cumsum(1) <= 3).float())[mask]
        return (loss * weights).sum() / weights.sum()

    net.train()
    optim = torch.optim.AdamW(net.parameters(), lr=cfg["rate"])
    epochs = cfg["epochs"]
    history = []
    for epoch in range(epochs):
        total = 0.
        order = torch.randperm(len(sequences)).tolist()
        for group in optim.param_groups:
            group["lr"] = cfg["rate"] * max(.12, min(1., 2. * (1 - epoch / epochs)))
        for start in range(0, len(order), 32):
            batch = [sequences[i] for i in order[start:start+32]]
            loss = step(batch)
            if not torch.isfinite(loss):
                raise ValueError("Training diverged. Try a lower rate.")
            optim.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 1.)
            optim.step()
            total += loss.item() * len(batch)
        history.append(round(total / len(sequences), 6))
        if epoch == 0 or (epoch + 1) % 10 == 0 or epoch + 1 == epochs:
            print(f'Epoch {epoch + 1}/{epochs}   training loss {history[-1]}', file=sys.stderr, flush=True)

    # Explicit order for portable incremental inference. No pickle or executable payload.
    parts = [net[0].embedding.weight, net[0].positions]
    for block in list(net)[1:-1]:
        for mod in [block.norm, block.qkv, block.proj, block.ff[0], block.ff[1], block.ff[3]]:
            parts.extend([mod.weight, mod.bias])
    parts.extend([net[-1].weight, net[-1].bias])
    data = array.array('f', torch.cat([p.detach().flatten() for p in parts]).tolist())
    if len(data) != plan["parameters"] or data.itemsize != 4:
        raise ValueError("Unexpected Buddy tensor dimensions")
    if sys.byteorder != "little":
        data.byteswap()
    result = {k: plan[k] for k in ["config", "network", "inputs", "outputs", "parameters"]}
    result.update(format="buddy.chat.bpe.v1" if "bytepair" in cfg else "buddy.chat.v1", examples=len(sequences),
                  loss=history, weights=base64.b64encode(data).decode("ascii"))
    return result


if __name__ == "__main__":
    json.dump(fit(json.load(sys.stdin)), sys.stdout, ensure_ascii=False, allow_nan=False)
