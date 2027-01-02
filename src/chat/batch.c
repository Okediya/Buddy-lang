// Minibatch CPU training for Buddy token networks. All tensors use the same
// row-major order as chat-inference.js. BLAS only computes matrix products.
// Input is a private host-order stream produced by bin/train-network.js.
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#ifdef SCIPY_BLAS
#define cblas_sgemm scipy_cblas_sgemm
#endif
extern void cblas_sgemm(int, int, int, int, int, int, float, const float *, int, const float *, int,
                        float, float *, int);

typedef struct {
    int in, out;
    float *w, *b, *dw, *db;
} Linear;
typedef struct {
    float *unit, *inv, *y;
} Norm;
typedef struct {
    Norm n1, n2;
    Linear first, qkv, proj, second, up, down;
    float *q, *a, *mix, *pre, *hid;
} Block;
typedef struct {
    int n;
    int *token;
} Row;
static int D, H, L, V, T, B, P, used, N;
static unsigned rng;
static float *w, *grad, *moment, *variance;
static int *token, *pos, *target;
static Block layers[12];
static Norm final;
static Linear head;
static float *x, *dx, *tmp, *big, *logits;

static void require(int ok) {
    if (!ok) {
        fputs("Invalid training stream or numeric failure\n", stderr);
        exit(1);
    }
}
static void *allocate(size_t n, size_t s) {
    void *p = calloc(n, s);
    require(p != NULL);
    return p;
}
static float *floats(size_t n) {
    return allocate(n, sizeof(float));
}
static void read32(void *dst, size_t n) {
    require(fread(dst, 4, n, stdin) == n);
}
static unsigned random32(void) {
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return rng;
}
static float uniform(void) {
    return (random32() >> 8) * (1.0f / 8388608) - 1;
}
static void normal(float *p, int n, float sd) {
    for (int i = 0; i < n;) {
        float a = uniform(), b = uniform(), s = a * a + b * b;
        if (s <= 0 || s >= 1)
            continue;
        float z = sd * sqrtf(-2 * logf(s) / s);
        p[i++] = a * z;
        if (i < n)
            p[i++] = b * z;
    }
}
static Linear linear(int in, int out, float sd) {
    int base = used, bias = base + in * out;
    used = bias + out;
    require(used <= P);
    if (sd)
        normal(w + base, in * out, sd);
    else
        for (int i = 0; i < out; i++)
            w[base + i] = 1;
    return (Linear){in, out, w + base, w + bias, grad + base, grad + bias};
}
static Norm norm(void) {
    return (Norm){floats(B * D), floats(B), floats(B * D)};
}
static void init(void) {
    w = floats(P);
    grad = floats(P);
    moment = floats(P);
    variance = floats(P);
    used = (V + T) * D;
    require(used < P);
    normal(w, V * D, .035f);
    normal(w + V * D, T * D, .010f);
    float scale = .40f / sqrtf(D), res = scale / sqrtf(2 * L);
    for (int l = 0; l < L; l++) {
        Block *b = layers + l;
        b->first = linear(1, D, 0);
        b->qkv = linear(D, 3 * D, scale);
        b->proj = linear(D, D, res);
        b->second = linear(1, D, 0);
        b->up = linear(D, 4 * D, scale);
        b->down = linear(4 * D, D, res);
        b->n1 = norm();
        b->n2 = norm();
        b->q = floats(B * 3 * D);
        b->a = floats(B * H * T);
        b->mix = floats(B * D);
        b->pre = floats(B * 4 * D);
        b->hid = floats(B * 4 * D);
    }
    head = linear(D, V, scale);
    require(used == P);
    final = norm();
    x = floats(B * D);
    dx = floats(B * D);
    tmp = floats(B * D);
    big = floats(B * 4 * D);
    logits = floats(B * V);
    token = allocate(B, 4);
    pos = allocate(B, 4);
    target = allocate(B, 4);
}
static void project(Linear a, const float *in, float *out, int residual, int rows) {
    cblas_sgemm(101, 111, 112, rows, a.out, a.in, 1, in, a.in, a.w, a.in, residual, out, a.out);
    for (int t = 0; t < rows; t++)
        for (int j = 0; j < a.out; j++)
            out[t * a.out + j] += a.b[j];
}
static void back(Linear a, const float *in, const float *dy, float *out, int rows) {
    cblas_sgemm(101, 112, 111, a.out, a.in, rows, 1, dy, a.out, in, a.in, 0, a.dw, a.in);
    cblas_sgemm(101, 111, 111, rows, a.in, a.out, 1, dy, a.out, a.w, a.in, 0, out, a.in);
    memset(a.db, 0, a.out * 4);
    for (int t = 0; t < rows; t++)
        for (int i = 0; i < a.out; i++)
            a.db[i] += dy[t * a.out + i];
}
static void normalize(Norm s, const Linear *a) {
    for (int t = 0; t < N; t++) {
        int r = t * D;
        float mu = 0, v = 0;
        for (int i = 0; i < D; i++)
            mu += x[r + i];
        mu /= D;
        for (int i = 0; i < D; i++) {
            float u = x[r + i] - mu;
            v += u * u;
        }
        s.inv[t] = 1 / sqrtf(v / D + 1e-5f);
        for (int i = 0; i < D; i++) {
            float z = s.unit[r + i] = (x[r + i] - mu) * s.inv[t];
            s.y[r + i] = a ? z * a->w[i] + a->b[i] : z;
        }
    }
}
static void norm_back(Norm s, Linear *a) {
    if (a)
        memset(a->dw, 0, 2 * D * 4);
    for (int t = 0; t < N; t++) {
        int r = t * D;
        float mu = 0, c = 0;
        for (int i = 0; i < D; i++) {
            float u = tmp[r + i], z = s.unit[r + i];
            if (a) {
                a->dw[i] += u * z;
                a->db[i] += u;
                u *= a->w[i];
            }
            mu += u;
            c += u * z;
        }
        mu /= D;
        c /= D;
        for (int i = 0; i < D; i++) {
            float u = tmp[r + i] * (a ? a->w[i] : 1);
            dx[r + i] += (u - mu - c * s.unit[r + i]) * s.inv[t];
        }
    }
}
static float dot(const float *a, const float *b, int n) {
    float v = 0;
    for (int i = 0; i < n; i++)
        v += a[i] * b[i];
    return v;
}
// pos resets at the start of every packed example. Attention can never see
// a different example, including in the backward pass.
static void attention(Block *b, int backward) {
    int hsize = D / H;
    float scale = 1 / sqrtf(hsize);
    if (backward)
        memset(big, 0, N * 3 * D * 4);
    else
        memset(b->mix, 0, N * D * 4);
    for (int t = 0; t < N; t++)
        for (int h = 0; h < H; h++) {
            int u = t * 3 * D + h * hsize, r = t * D + h * hsize, start = t - pos[t];
            float *a = b->a + (t * H + h) * T;
            const float *q = b->q + u;
            if (!backward) {
                float peak = -1e30f, sum = 0;
                for (int j = 0; j <= pos[t]; j++) {
                    a[j] = scale * dot(q, b->q + ((start + j) * 3 + 1) * D + h * hsize, hsize);
                    if (a[j] > peak)
                        peak = a[j];
                }
                for (int j = 0; j <= pos[t]; j++)
                    sum += (a[j] = expf(a[j] - peak));
                for (int j = 0; j <= pos[t]; j++) {
                    const float *v = b->q + ((start + j) * 3 + 2) * D + h * hsize;
                    float p = a[j] /= sum;
                    for (int i = 0; i < hsize; i++)
                        b->mix[r + i] += p * v[i];
                }
            } else {
                float mean = dot(tmp + r, b->mix + r, hsize);
                for (int j = 0; j <= pos[t]; j++) {
                    int k = ((start + j) * 3 + 1) * D + h * hsize;
                    float ds = a[j] * scale * (dot(tmp + r, b->q + k + D, hsize) - mean);
                    for (int i = 0; i < hsize; i++) {
                        big[u + i] += ds * b->q[k + i];
                        big[k + i] += ds * q[i];
                        big[k + D + i] += a[j] * tmp[r + i];
                    }
                }
            }
        }
}
static float cdf(float z) {
    float t = 1 / (1 + 0.23164189f * fabsf(z));
    float tail = (((((1.330274429f * t - 1.821255978f) * t + 1.781477937f) * t - 0.356563782f) * t +
                   0.319381530f) *
                  t) *
                 0.3989422804f * expf(-.5f * z * z);
    return z < 0 ? tail : 1 - tail;
}
static double batch(int train, int *predictions) {
    for (int t = 0; t < N; t++)
        for (int i = 0; i < D; i++)
            x[t * D + i] = w[token[t] * D + i] + w[(V + pos[t]) * D + i];
    for (int l = 0; l < L; l++) {
        Block *b = layers + l;
        normalize(b->n1, &b->first);
        project(b->qkv, b->n1.y, b->q, 0, N);
        attention(b, 0);
        project(b->proj, b->mix, x, 1, N);
        normalize(b->n2, &b->second);
        project(b->up, b->n2.y, b->pre, 0, N);
        for (int i = 0; i < 4 * N * D; i++)
            b->hid[i] = b->pre[i] * cdf(b->pre[i]);
        project(b->down, b->hid, x, 1, N);
    }
    // Project only supervised positions. A fixed, non-affine layer norm
    // stabilizes logits without adding a second set of output parameters.
    normalize(final, NULL);
    int rows = 0;
    for (int t = 0; t < N; t++)
        if (target[t] >= 0)
            memcpy(x + D * rows++, final.y + t * D, D * 4);
    require(rows > 0);
    *predictions += rows;
    project(head, x, logits, 0, rows);
    double loss = 0;
    int j = 0;
    for (int t = 0; t < N; t++)
        if (target[t] >= 0) {
            float *y = logits + V * j++;
            float peak = y[0], sum = 0;
            for (int i = 1; i < V; i++)
                if (y[i] > peak)
                    peak = y[i];
            float correct = y[target[t]];
            for (int i = 0; i < V; i++)
                sum += (y[i] = expf(y[i] - peak));
            loss += logf(sum) + peak - correct;
            for (int i = 0; i < V; i++)
                y[i] /= sum;
            y[target[t]] -= 1;
        }
    if (!train)
        return loss;
    back(head, x, logits, big, rows);
    memset(tmp, 0, N * D * 4);
    memset(dx, 0, N * D * 4);
    j = 0;
    for (int t = 0; t < N; t++)
        if (target[t] >= 0)
            memcpy(tmp + t * D, big + D * j++, D * 4);
    norm_back(final, NULL);
    for (int l = L - 1; l >= 0; l--) {
        Block *b = layers + l;
        back(b->down, b->hid, dx, big, N);
        for (int i = 0; i < 4 * N * D; i++) {
            float z = b->pre[i];
            big[i] *= cdf(z) + z * 0.3989422804f * expf(-.5f * z * z);
        }
        back(b->up, b->n2.y, big, tmp, N);
        norm_back(b->n2, &b->second);
        back(b->proj, b->mix, dx, tmp, N);
        attention(b, 1);
        back(b->qkv, b->n1.y, big, tmp, N);
        norm_back(b->n1, &b->first);
    }
    memset(grad, 0, (V + T) * D * 4);
    for (int t = 0; t < N; t++)
        for (int i = 0; i < D; i++) {
            grad[token[t] * D + i] += dx[t * D + i];
            grad[(V + pos[t]) * D + i] += dx[t * D + i];
        }
    return loss;
}
static int finite_float(float z) {
    uint32_t bits;
    memcpy(&bits, &z, 4);
    return (bits & 0x7f800000) != 0x7f800000;
}
static void adam(int step, float lr, int rows) {
    float sq = dot(grad, grad, P);
    require(finite_float(sq));
    float scale = 1 / fmaxf(rows, sqrtf(sq));
    const float a = 1 / (1 - powf(.9f, step)), b = 1 / (1 - powf(.98f, step));
    for (int i = 0; i < P; i++) {
        float g = grad[i] * scale;
        float m = moment[i] = .9f * moment[i] + .1f * g;
        float v = variance[i] = .98f * variance[i] + .02f * g * g;
        w[i] -= lr * (m * a / (sqrtf(v * b) + 1e-8f) + .01f * w[i]);
    }
}
static int pack(Row *data, int first, int end) {
    N = 0;
    while (first < end && N + data[first].n <= B) {
        Row row = data[first++];
        int causal = row.token[0] == 0;
        int answer = 0;
        for (int j = 0; j < row.n; j++) {
            int id = row.token[j], next = row.token[j + 1];
            if (id == 2)
                answer = 1;
            if (id == 3)
                answer = 0;
            token[N] = id;
            pos[N] = j;
            target[N++] = causal || answer ? next : -1;
        }
    }
    return first;
}
static double evaluate(Row *data, int n) {
    int count = 0;
    double loss = 0;
    for (int i = 0; i < n;) {
        i = pack(data, i, n);
        loss += batch(0, &count);
    }
    return loss / count;
}
int main(int argc, char **argv) {
    int initialize = argc == 2 && strcmp(argv[1], "--initialize") == 0;
    require(argc == 1 || initialize);
    int h[12];
    read32(h, 12);
    D = h[0];
    H = h[1];
    L = h[2];
    V = h[3];
    T = h[4];
    P = h[5];
    B = h[6];
    int train = h[7], valid = h[8], epochs = h[9];
    float rate;
    memcpy(&rate, &h[10], 4);
    rng = h[11];
    require(D >= 8 && D <= 512 && H >= 1 && H <= 16 && D % H == 0 && L >= 1 && L <= 12);
    require(V >= 8 && V <= 4096 && T >= 4 && T <= 2048 && B >= 4 && B <= 2048 && P > 0 && P <= 16000000);
    require(T <= 256 || (D <= 384 && H <= 8 && L <= 4));
    require(train > 0 && train <= 200000 && valid > 0 && valid <= 20000 && epochs > 0 && epochs <= 200);
    require(rng && finite_float(rate) && rate > 0 && rate <= .1f);
    Row *data = allocate(train + valid, sizeof(Row));
    int total = 0;
    for (int i = 0; i < train + valid; i++) {
        Row *r = data + i;
        read32(&r->n, 1);
        require(r->n >= 2 && r->n <= T && r->n <= B);
        r->token = allocate(r->n + 1, 4);
        read32(r->token, r->n + 1);
        require(r->n >= 3 || r->token[0] == 0);
        for (int j = 0; j <= r->n; j++)
            require(r->token[j] >= 0 && r->token[j] < V);
        if (i < train)
            total += r->n;
    }
    init();
    if (initialize) {
        read32(w, P);
        for (int i = 0; i < P; i++) require(finite_float(w[i]));
    }
    double baseline = evaluate(data + train, valid);
    fprintf(stderr, "Initial validation %.5f\n", baseline);
    int step = 0;
    // Approximate packing loss from the final (unfilled) part of each batch.
    int steps = epochs * (total / (B - fminf(16.f, B * .5f)) + 1);
    int warm = steps / 15 + 1;
    if (warm > 60)
        warm = 60;
    for (int ep = 1; ep <= epochs; ep++) {
        for (int i = train - 1; i > 0; i--) {
            int j = random32() % (i + 1);
            Row swap = data[i];
            data[i] = data[j];
            data[j] = swap;
        }
        int count = 0, seen = 0;
        double loss = 0;
        for (int i = 0; i < train;) {
            i = pack(data, i, train);
            int before = count;
            loss += batch(1, &count);
            seen += N;
            step++;
            float progress =
                fminf(1, fmaxf(0, (step - warm) / (float)(steps > warm ? steps - warm : 1)));
            float lr = rate * (step <= warm ? (float)step / warm
                                            : .1f + .9f * .5f * (1 + cosf(progress * 3.14159265f)));
            adam(step, lr, count - before);
            if (step == 1 || step % 50 == 0)
                fprintf(stderr, "epoch %d step %d  %d/%d tokens  loss %.4f  lr %.6f  CPU %.1fs\n", ep,
                        step, seen, total, loss / count, lr, (double)clock() / CLOCKS_PER_SEC);
        }
        double test = evaluate(data + train, valid);
        require(finite_float(loss / count) && finite_float(test));
        fprintf(stderr, "epoch %d  train %.5f  validation %.5f  supervised %d\n", ep, loss / count,
                test, count);
        float metrics[5] = {baseline, loss / count, test, step, count};
        require(fwrite(metrics, 4, 5, stdout) == 5 && fwrite(w, 4, P, stdout) == (size_t)P);
        fflush(stdout);
    }
}
