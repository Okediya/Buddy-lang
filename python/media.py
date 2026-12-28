"""Tiny next-byte experiments. Each model learns from fixed-size 64-byte records."""
from pathlib import Path

import torch
from buddy_torch import build, byte_pairs, fit, generate


def encode(modality, sample):
    if modality == "text":
        data = sample.encode("utf-8")
    else:
        shape = {"image": (8, 8), "audio": (64,), "video": (4, 4, 4)}[modality]
        if tuple(sample.shape) != shape or sample.dtype != torch.uint8:
            raise ValueError(f"Expected uint8 {shape}")
        data = bytes(sample.flatten().tolist())
    if len(data) != 64:
        raise ValueError("Expected a 64-byte example")
    return data


def train_and_sample(modality, samples, epochs=30):
    """Use 0 as a start token. The result is text or an unsigned-byte tensor."""
    source = (Path(__file__).resolve().parents[1] / "examples/ml/tokens.buddy").read_text()
    x, y = byte_pairs([b"\0"+encode(modality, sample) for sample in samples])
    model = build(source)
    losses = fit(model, x, y, task="tokens", epochs=epochs, rate=.01)
    data = generate(model, b"\0", 64, temperature=.3)
    if modality == "text":
        result = data.decode("utf-8", errors="replace")
    else:
        result = torch.tensor(list(data), dtype=torch.uint8).view_as(samples[0])
    return model, losses, result


if __name__ == "__main__":
    torch.set_num_threads(1)
    # Simple test patterns, including a short nonmusical impulse and a moving dot.
    records = {
        "text": ["tiny fox"*8],
        "image": [torch.eye(8, dtype=torch.uint8)*255],
        "audio": [torch.tensor([128]*16+[255, 0]+[128]*46, dtype=torch.uint8)],
        "video": [torch.eye(4, dtype=torch.uint8)[:, None, :].repeat(1, 4, 1)*255],
    }
    for name, items in records.items():
        _, loss, result = train_and_sample(name, items)
        assert loss[-1] < loss[0]
        print(name, round(loss[0], 4), round(loss[-1], 4), result if name == "text" else tuple(result.shape))
