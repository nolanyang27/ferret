"""Trains Ferret's network from scratch on the plans practice.ts wrote down. CPU only.

    python3 train/fit.py <weights out.json> <passes> <folder> [folder ...] [--from weights.json]

Needs numpy and jax. Nothing here is used when Ferret runs.
"""
import base64
import glob
import json
import sys
import time

import jax
import jax.numpy as jnp
import numpy as np

ORDERS, RULES, ACCOUNTS = (8, 14), (5, 15), (3, 6)
TOTAL = 28
ROW = 8 * 14 + 5 * 15 + 3 * 6 + TOTAL + 1
WIDE = 64
LAYERS = [
    ("order1", 14, WIDE), ("order2", WIDE, WIDE), ("rule1", 15, 32), ("rule2", 32, 32), ("account1", 6, 24), ("account2", 24, 24),
    ("head1", TOTAL + 2 * (WIDE + 32 + 24), 128), ("head2", 128, 64), ("head3", 64, 1),
]


def begin(key):
    net = {}
    for name, n, out in LAYERS:
        key, k = jax.random.split(key)
        net[name] = (jax.random.normal(k, (n, out)) * np.sqrt(2 / n), jnp.zeros(out))
    return net


def dense(layer, x):
    return x @ layer[0] + layer[1]


def look(net, x):
    at, parts = 0, []
    for name, (room, size) in (("order", ORDERS), ("rule", RULES), ("account", ACCOUNTS)):
        items = x[:, at:at + room * size].reshape(-1, room, size)
        at += room * size
        there = jnp.any(items != 0, axis=2, keepdims=True)
        z = jax.nn.relu(dense(net[name + "2"], jax.nn.relu(dense(net[name + "1"], items)))) * there
        parts += [z.sum(1), z.max(1)]
    h = jnp.concatenate([x[:, at:at + TOTAL], *parts], axis=1)
    h = jax.nn.relu(dense(net["head1"], h))
    h = jax.nn.relu(dense(net["head2"], h))
    return dense(net["head3"], h)[:, 0]


def aim(y):
    """Thefts from $1 to hundreds of dollars matter about equally on this scale."""
    return jnp.log1p(y * 50)


def loss(net, x, y):
    d = jnp.abs(look(net, x) - aim(y))
    return jnp.mean(jnp.where(d < 0.5, d * d, d - 0.25))


@jax.jit
def step(net, m, v, t, x, y, rate):
    l, g = jax.value_and_grad(loss)(net, x, y)
    m = jax.tree.map(lambda a, b: 0.9 * a + 0.1 * b, m, g)
    v = jax.tree.map(lambda a, b: 0.999 * a + 0.001 * b * b, v, g)
    net = jax.tree.map(lambda p, a, b: p - rate * (a / (1 - 0.9 ** t)) / (jnp.sqrt(b / (1 - 0.999 ** t)) + 1e-8), net, m, v)
    return net, m, v, l


def save(net, path):
    flat = np.concatenate([np.concatenate([np.asarray(net[n][0]).ravel(), np.asarray(net[n][1])]) for n, _, _ in LAYERS]).astype("<f2")
    json.dump({"layers": LAYERS, "data": base64.b64encode(flat.tobytes()).decode()}, open(path, "w"))
    return flat.size


def load(path):
    d = json.load(open(path))
    flat, net, at = np.frombuffer(base64.b64decode(d["data"]), "<f2").astype("<f4"), {}, 0
    for name, n, out in d["layers"]:
        net[name] = (jnp.array(flat[at:at + n * out].reshape(n, out)), jnp.array(flat[at + n * out:at + n * out + out]))
        at += n * out + out
    return net


if __name__ == "__main__":
    args = sys.argv[1:]
    start = args[args.index("--from") + 1] if "--from" in args else None
    if start:
        del args[args.index("--from"):args.index("--from") + 2]
    out, passes, folders = args[0], int(args[1]), args[2:]
    files = sorted(f for d in folders for f in glob.glob(d + "/*.bin"))
    rows = np.concatenate([np.fromfile(f, "<f4").reshape(-1, ROW) for f in files])
    # Whole stores are held out: the last file or two is never trained on.
    held = np.concatenate([np.fromfile(f, "<f4").reshape(-1, ROW) for f in files[-2:]])
    rows = rows[: len(rows) - len(held)]
    print(f"{len(rows):,} plans to learn from, {len(held):,} held back", flush=True)
    net = load(start) if start else begin(jax.random.PRNGKey(7))
    m = jax.tree.map(jnp.zeros_like, net)
    v = jax.tree.map(jnp.zeros_like, net)
    rng = np.random.default_rng(7)
    size, t = 1024, 0
    steps = passes * (len(rows) // size)
    began = time.time()
    check = jax.jit(loss)
    for p in range(passes):
        order = rng.permutation(len(rows))
        total = 0.0
        for i in range(len(rows) // size):
            t += 1
            b = rows[np.sort(order[i * size:(i + 1) * size])]
            rate = 2e-3 * min(1, t / 200) * (0.5 + 0.5 * np.cos(np.pi * t / steps)) + 1e-5
            net, m, v, l = step(net, m, v, t, b[:, :-1], b[:, -1], rate)
            total += float(l)
        print(f"pass {p + 1}: {total / (i + 1):.4f}, held back {float(check(net, held[:, :-1], held[:, -1])):.4f}, {time.time() - began:.0f} s", flush=True)
    print(f"{save(net, out):,} weights written to {out}")
