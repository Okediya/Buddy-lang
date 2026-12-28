"""Optional PyTorch backend. Import from a trusted checkout with Node.js available."""
import json
import math
import subprocess
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F

ROOT = Path(__file__).resolve().parents[1]


def _buddy(command, text):
    if not isinstance(text, str) or len(text) > 4_194_304:
        raise ValueError("Expected bounded text")
    result = subprocess.run(
        ["node", str(ROOT / "bin/buddy.js"), command, "-"],
        input=text, capture_output=True, text=True, encoding="utf-8", timeout=15, check=False,
    )
    if result.returncode:
        raise ValueError(result.stderr[:1024])
    return json.loads(result.stdout)


def accelerator():
    if torch.cuda.is_available():
        return "cuda"
    if torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def from_dense(text, device=None):
    """Import a JSON artifact produced by buddy train. No pickle or dynamic imports."""
    if not isinstance(text, str) or len(text) > 4_194_304:
        raise ValueError("Expected a bounded model artifact")
    model = json.loads(text)
    widths = [model["inputs"]]
    layers = model["layers"]
    if model["format"] != "buddy.dense.v1" or not 1 <= len(layers) <= 9:
        raise ValueError("Expected buddy.dense.v1")
    widths.extend(layer["units"] for layer in layers)
    if any(type(w) is not int or not 1 <= w <= 256 for w in widths):
        raise ValueError("Invalid dimensions")
    if sum((a+1)*b for a, b in zip(widths, widths[1:])) > 100_000:
        raise ValueError("Too many parameters")
    ops = []
    for i, layer in enumerate(layers):
        a, b = widths[i:i+2]
        weights = layer["weights"]
        act = layer["activation"]
        allowed = ("linear", "softmax") if i == len(layers)-1 else ("relu", "tanh", "sigmoid")
        if act not in allowed or (act == "softmax" and b < 2):
            raise ValueError("Invalid activation")
        if len(weights) != (a+1)*b or any(type(w) not in (float, int) or not abs(w) <= 1e6 for w in weights):
            raise ValueError("Invalid weight tensor")
        data = torch.tensor(weights, dtype=torch.float64).view(b, a+1)
        linear = nn.Linear(a, b, dtype=torch.float64)
        with torch.no_grad():
            linear.weight.copy_(data[:, :a])
            linear.bias.copy_(data[:, a])
        ops.append(linear)
        if act != "linear":
            ops.append({"softmax": nn.Softmax(-1), "relu": nn.ReLU(), "sigmoid": nn.Sigmoid(), "tanh": nn.Tanh()}[act])
    device = device or accelerator()
    return nn.Sequential(*ops).to(device, dtype=torch.float32 if str(device).startswith("mps") else torch.float64).eval()


class Tokens(nn.Module):
    def __init__(self, vocabulary, width, context):
        super().__init__()
        self.embedding = nn.Embedding(vocabulary, width)
        self.positions = nn.Parameter(torch.randn(context, width)*0.02)

    def forward(self, x):
        if x.ndim != 2 or x.size(1) > len(self.positions):
            raise ValueError("Expected batch × tokens within the declared context")
        return self.embedding(x) + self.positions[:x.size(1)]


class Block(nn.Module):
    """Pre-normalized causal attention. PyTorch selects a fused kernel when supported."""
    def __init__(self, width, heads):
        super().__init__()
        self.heads = heads
        self.norm = nn.LayerNorm(width)
        self.qkv = nn.Linear(width, 3*width)
        self.proj = nn.Linear(width, width)
        self.ff = nn.Sequential(nn.LayerNorm(width), nn.Linear(width, 4*width), nn.GELU(), nn.Linear(4*width, width))

    def forward(self, x):
        b, t, d = x.shape
        q, k, v = self.qkv(self.norm(x)).view(b, t, 3, self.heads, d//self.heads).permute(2, 0, 3, 1, 4)
        out = F.scaled_dot_product_attention(q, k, v, is_causal=True)
        x = x + self.proj(out.transpose(1, 2).reshape(b, t, d))
        return x + self.ff(x)


def build(source, *, device=None, seed=42):
    """Build a validated .buddy network. Input shape excludes the batch dimension."""
    nodes = _buddy("parse", source)
    if nodes[0]["kind"] != "network":
        raise ValueError("Expected a network program")
    torch.manual_seed(seed)
    ops, shape = [], nodes[0]["shape"][:]
    for n in nodes[1:]:
        op = n["kind"]
        if op == "embedding":
            ops.append(Tokens(n["vocabulary"], n["width"], shape[0]))
            shape.append(n["width"])
        elif op == "transformer":
            ops.extend(Block(shape[-1], n["heads"]) for _ in range(n["depth"]))
        elif op == "linear":
            ops.append(nn.Linear(shape[-1], n["units"]))
            shape[-1] = n["units"]
        elif op == "conv2d":
            c, h, w = shape
            k = n["kernel"]
            ops.append(nn.Conv2d(c, n["channels"], k))
            shape = [n["channels"], h-k+1, w-k+1]
        elif op == "pool2d":
            k = n["kernel"]
            ops.append(nn.MaxPool2d(k))
            shape = [shape[0], shape[1]//k, shape[2]//k]
        elif op == "flatten":
            ops.append(nn.Flatten())
            shape = [math.prod(shape)]
        else:
            ops.append({"relu": nn.ReLU, "sigmoid": nn.Sigmoid, "tanh": nn.Tanh}[op]())
    return nn.Sequential(*ops).to(device or accelerator())


# NormalFloat4 levels. Store two codes per byte and one scale per 64 values.
_NF4 = [-1., -.696193, -.525073, -.394917, -.284441, -.184773, -.091050, 0.,
        .079580, .160930, .246112, .337915, .440710, .562617, .722957, 1.]


class Adapter(nn.Module):
    def __init__(self, base, rank, quantized):
        super().__init__()
        w = base.weight.detach()
        self.shape = w.shape
        self.register_buffer("bias", None if base.bias is None else base.bias.detach())
        self.down = nn.Linear(w.size(1), rank, bias=False, device=w.device, dtype=w.dtype)
        self.up = nn.Linear(rank, w.size(0), bias=False, device=w.device, dtype=w.dtype)
        nn.init.zeros_(self.up.weight)
        if quantized:
            levels = w.new_tensor(_NF4)
            blocks = F.pad(w.flatten(), (0, -w.numel() % 64)).view(-1, 64)
            scale = blocks.abs().amax(-1, keepdim=True).clamp_min(torch.finfo(w.dtype).tiny)
            codes = torch.bucketize(blocks/scale, (levels[:-1]+levels[1:])/2).to(torch.uint8)
            self.register_buffer("packed", (codes[:, ::2] << 4) | codes[:, 1::2])
            self.register_buffer("scales", scale)
            self.register_buffer("levels", levels)
        else:
            self.register_buffer("base", w)

    def forward(self, x):
        if hasattr(self, "packed"):
            codes = torch.stack((self.packed >> 4, self.packed & 15), dim=-1).reshape(-1, 64)
            w = (self.levels[codes.long()]*self.scales).flatten()[:math.prod(self.shape)].reshape(self.shape)
        else:
            w = self.base
        return F.linear(x, w, self.bias) + self.up(self.down(x))


def adapt(model, mode="full", rank=4):
    """In-place, once per fresh base. Full updates or rank-r residuals with scale 1."""
    if any(isinstance(m, Adapter) for m in model.modules()):
        raise ValueError("Start with a fresh base model")
    if mode == "full":
        return model.requires_grad_(True)
    if mode not in ("lora", "qlora") or type(rank) is not int or not 1 <= rank <= 128:
        raise ValueError("Use full, lora or qlora and rank 1–128")
    targets = [(m, k, child) for m in model.modules() for k, child in m.named_children() if isinstance(child, nn.Linear)]
    if not targets:
        raise ValueError("Expected a model with linear children")
    model.requires_grad_(False)
    for parent, key, child in targets:
        setattr(parent, key, Adapter(child, rank, mode == "qlora"))
    return model


def fit(model, x, y, *, task="classification", epochs=20, batch=32, rate=.003, seed=42, mixed=False):
    """Seeded minibatches. Classification and next-token training take raw logits."""
    if isinstance(model, nn.Sequential) and isinstance(model[-1], nn.Softmax):
        raise ValueError("Use raw logits for training. Remove the final softmax first.")
    if task not in ("classification", "regression", "tokens") or len(x) != len(y) or not len(x):
        raise ValueError("Provide a supported task and paired data")
    if not 1 <= epochs <= 10000 or not 1 <= batch <= 65536 or not 0 < rate <= 1:
        raise ValueError("Invalid training settings")
    device = next(model.parameters()).device
    if mixed and (device.type != "cuda" or not torch.cuda.is_bf16_supported()):
        raise ValueError("Mixed precision needs a BF16-capable CUDA device")
    x, y = x.to(device), y.to(device)
    rng = torch.Generator().manual_seed(seed)
    optimizer = torch.optim.AdamW((p for p in model.parameters() if p.requires_grad), lr=rate)
    model.train()
    history = []
    for _ in range(epochs):
        total = torch.zeros((), device=device)
        for ids in torch.randperm(len(x), generator=rng).to(device).split(batch):
            optimizer.zero_grad(set_to_none=True)
            with torch.autocast(device_type=device.type, enabled=mixed, dtype=torch.bfloat16):
                out, target = model(x[ids]), y[ids]
                if task == "regression":
                    if out.shape != target.shape:
                        raise ValueError("Regression target shape differs from output")
                    loss = F.mse_loss(out, target)
                else:
                    if out.shape[:-1] != target.shape:
                        raise ValueError("Expected one class per output vector")
                    loss = F.cross_entropy(out.flatten(0, -2), target.flatten())
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1., error_if_nonfinite=True)
            optimizer.step()
            total += loss.detach()*len(ids)
        history.append(total.item()/len(x))
    model.eval()
    return history


def finetune(model, x, y, *, mode="lora", rank=4, **options):
    return fit(adapt(model, mode, rank), x, y, **options)


@torch.inference_mode()
def generate(model, prefix, count, *, temperature=1., seed=42):
    """Sample a byte stream on the host from a trained causal byte network."""
    if not prefix or not 1 <= count <= 65536 or not 0 < temperature <= 10:
        raise ValueError("Invalid sampling parameters")
    model.eval()
    context = len(model[0].positions)
    device = next(model.parameters()).device
    rng = torch.Generator().manual_seed(seed)
    ids = list(prefix[-context:])
    result = bytearray()
    for _ in range(count):
        logits = model(torch.tensor([ids[-context:]], device=device))[0, -1]
        if len(logits) != 256:
            raise ValueError("Choose a 256-byte output vocabulary")
        token = torch.multinomial((logits.float().cpu()/temperature).softmax(0), 1, generator=rng).item()
        ids.append(token)
        result.append(token)
    return bytes(result)


def byte_pairs(records, context=64):
    """Uniform, pre-tokenized bytes. Each record supplies its own next-token labels."""
    if not 1 <= context <= 1024 or not records or any(len(r) != context+1 for r in records):
        raise ValueError("Each record must have context + 1 bytes")
    data = torch.tensor([list(r) for r in records], dtype=torch.long)
    return data[:, :-1], data[:, 1:]


@torch.no_grad()
def kmeans(x, k, iterations=30, seed=42):
    if x.ndim != 2 or not 1 <= k <= len(x) or not 1 <= iterations <= 10000 or not torch.isfinite(x).all():
        raise ValueError("Expected finite rows, a valid cluster count and a bounded iteration count")
    centers = x[torch.randperm(len(x), generator=torch.Generator().manual_seed(seed))[:k]]
    for _ in range(iterations):
        labels = torch.cdist(x, centers).argmin(1)
        sums = torch.zeros_like(centers).index_add_(0, labels, x)
        counts = torch.bincount(labels, minlength=k).unsqueeze(1)
        centers = torch.where(counts > 0, sums / counts.clamp_min(1), centers)
    return centers, torch.cdist(x, centers).argmin(1)


def reinforce(policy, env, episodes=100, horizon=32, discount=.98, seed=42):
    """On-policy REINFORCE for a trusted host environment with discrete actions."""
    if not 1 <= episodes <= 10000 or not 1 <= horizon <= 4096 or not 0 <= discount <= 1:
        raise ValueError("Invalid horizon, discount or episode count")
    torch.manual_seed(seed)
    optimizer = torch.optim.Adam(policy.parameters(), lr=.03)
    device = next(policy.parameters()).device
    totals = []
    policy.train()
    for _ in range(episodes):
        state = env.reset()
        logps, rewards = [], []
        for _ in range(horizon):
            logits = policy(torch.as_tensor(state, dtype=torch.float32, device=device))
            dist = torch.distributions.Categorical(logits=logits)
            action = dist.sample()
            state, reward, done = env.step(action.item())
            if not math.isfinite(reward):
                raise ValueError("Nonfinite reward")
            logps.append(dist.log_prob(action))
            rewards.append(reward)
            if done:
                break
        value, loss = 0., 0.
        for logp, reward in reversed(list(zip(logps, rewards))):
            value = reward + discount * value
            loss = loss - logp * value
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        totals.append(sum(rewards))
    policy.eval()
    return totals


def optimize(model, *, compile_graph=False):
    """Optional graph compilation for repeat inference. Run before serving trusted models."""
    model.eval()
    if compile_graph:
        return torch.compile(model)
    return model


@torch.inference_mode()
def infer(model, batches):
    """Stream CPU tensors one batch at a time, including for CNNs and policies."""
    model.eval()
    device = next(model.parameters()).device
    for batch in batches:
        yield model(batch.to(device)).cpu()
