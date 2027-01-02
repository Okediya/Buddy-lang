// Buddy chat engine. One instance per model, fixed upper bounds from chat.js.
// No file access, dynamic allocation, or calls to a machine learning framework.
// The same translation unit runs on a host CPU and as embedded WebAssembly.
#ifdef __wasm__
#define expf buddy_exp
#define logf buddy_log
__attribute__((import_module("math"), import_name("exp"))) extern float expf(float);
__attribute__((import_module("math"), import_name("log"))) extern float logf(float);
#define sqrtf __builtin_sqrtf
#define isfinite __builtin_isfinite
#else
#include <math.h>
#endif

#if defined(NANO_XL)
enum { D = 512, T = 2048, H = 8, L = 8, V = 4096, MAX_PARAMS = 34000000 };
#elif defined(NANO_LONG)
enum { D = 384, T = 2048, H = 8, L = 4, V = 4096, MAX_PARAMS = 16000000 };
#elif defined(NANO)
// Separate inference-only build. Legacy chat/Wasm limits are unchanged.
enum { D = 384, T = 124, H = 6, L = 4, V = 3712,
       MAX_PARAMS = 10000000 };
#else
enum { D = 128, T = 96, H = 8, L = 4, V = 2048, N = 2048,
       MAX_PARAMS = (V + T)*D + L*(12*D*D + 13*D) + V*(D+1) };
#endif

typedef struct { int w, b, in, out; } Layer;
typedef struct { Layer norm, qkv, project, ff_norm, expand, reduce; } Block;
typedef struct {
    float normalized[D], inv;
} Stats;
typedef struct {
    Stats first, second;
    float input[D], qkv[3*D], attention[H][T], mix[D], mid[D];
    float pre[4*D], hidden[4*D];
} Tape;

static int d, heads, layers, vocab, offset, count, position;
static float param[MAX_PARAMS];
static int ids[T+1];
static Block blocks[L];
static Layer output;
#ifdef NANO_LONG
static int context;
static Tape scratch;
static float keys[L][T][D], values[L][T][D];
#else
static Tape cache[L][T];
#endif
static float confidence;

float *weights(void) { return param; }
int *tokens(void) { return ids; }
float score(void) { return confidence; }

static Layer reserve(int in, int out) {
    Layer a = { count, count + in*out, in, out };
    count = a.b + out;
    return a;
}

// Serialized order is buddy.chat.v1, including biases and absolute positions.
int configure(int width, int h, int depth, int v, int start
#ifdef NANO_LONG
    , int ctx
#endif
) {
#ifdef NANO_LONG
    if (width<8 || width>D || h<1 || h>H || width%h || depth<1 || depth>L ||
        v<260 || v>V || start!=4 || ctx<4 || ctx>T) return 0;
    if ((v+ctx)*width+depth*(12*width*width+13*width)+v*(width+1)>MAX_PARAMS) return 0;
    context = ctx;
#elif defined(NANO)
    if (width!=D || h!=H || depth!=L || v!=V || start!=4) return 0;
#else
    if (width < 8 || width > D || h < 1 || h > H || width%h ||
        depth < 1 || depth > L || v > V || start < 5 || start >= v) return 0;
#endif
    d = width; heads = h; layers = depth; vocab = v; offset = start;
    position = v*d;
#ifdef NANO_LONG
    count = position + context*d;
#else
    count = position + T*d;
#endif
    for (int l = 0; l < layers; l++) {
        Block *b = &blocks[l];
        b->norm = reserve(1, d);
        b->qkv = reserve(d, 3*d);
        b->project = reserve(d, d);
        b->ff_norm = reserve(1, d);
        b->expand = reserve(d, 4*d);
        b->reduce = reserve(4*d, d);
    }
    output = reserve(d, vocab);
    return count;
}

static float dot(const float *x, const float *y, int n) {
    // Independent sums let vectorizing compilers use SIMD without fast-math.
    float a = 0, b = 0, c = 0, e = 0;
    int i = 0;
    for (; i+3 < n; i+=4) {
        a += x[i]*y[i]; b += x[i+1]*y[i+1];
        c += x[i+2]*y[i+2]; e += x[i+3]*y[i+3];
    }
    for (; i < n; i++) a += x[i]*y[i];
    return (a+b) + (c+e);
}
static void linear(Layer a, const float *x, float *y) {
    for (int j = 0; j < a.out; j++)
        y[j] = param[a.b+j] + dot(x, param+a.w+j*a.in, a.in);
}
static void normalize(Layer a, const float *x, float *y, Stats *s) {
    float mean = 0, variance = 0;
    for (int i = 0; i < d; i++) mean += x[i];
    mean /= d;
    for (int i = 0; i < d; i++) variance += (x[i]-mean)*(x[i]-mean);
    s->inv = 1/sqrtf(variance/d + 1e-5f);
    for (int i = 0; i < d; i++) {
        s->normalized[i] = (x[i]-mean)*s->inv;
        y[i] = param[a.w+i]*s->normalized[i]+param[a.b+i];
    }
}
// Normal CDF via the Abramowitz-Stegun approximation to erf.
static float cdf(float x) {
    float t = 1/(1+0.23164189f*__builtin_fabsf(x));
    float tail = (((((1.061405429f*t-1.453152027f)*t+1.421413741f)*t
                    -0.284496736f)*t+0.254829592f)*t)*expf(-0.5f*x*x);
    return x < 0 ? 0.5f*tail : 1-0.5f*tail;
}
static void attend(int l, int t) {
#ifdef NANO_LONG
    Tape *s = &scratch;
    for (int i=0;i<d;i++) { keys[l][t][i]=s->qkv[d+i]; values[l][t][i]=s->qkv[2*d+i]; }
#else
    Tape *s = &cache[l][t];
#endif
    int n = d/heads;
    float scale = 1/sqrtf(n);
    for (int h = 0; h < heads; h++) {
        int base = h*n;
        float *a = s->attention[h], top = -__builtin_inff(), sum = 0;
        for (int p = 0; p <= t; p++) {
#ifdef NANO_LONG
            a[p] = dot(s->qkv+base, keys[l][p]+base, n)*scale;
#else
            a[p] = dot(s->qkv+base, cache[l][p].qkv+d+base, n)*scale;
#endif
            if (a[p] > top) top = a[p];
        }
        for (int p = 0; p <= t; p++) sum += (a[p] = expf(a[p]-top));
        for (int i = base; i < base+n; i++) s->mix[i] = 0;
        for (int p = 0; p <= t; p++) {
            a[p] /= sum;
#ifdef NANO_LONG
            const float *value = values[l][p];
#else
            const float *value = cache[l][p].qkv+2*d;
#endif
            for (int i = base; i < base+n; i++) s->mix[i] += a[p]*value[i];
        }
    }
}

// Advance one token. Earlier cached K/V rows are shared by all later queries.
static void forward(int t, float *x) {
    for (int i = 0; i < d; i++)
        x[i] = param[ids[t]*d+i] + param[position+t*d+i];
    for (int l = 0; l < layers; l++) {
        Block b = blocks[l];
#ifdef NANO_LONG
        Tape *s = &scratch;
#else
        Tape *s = &cache[l][t];
#endif
        normalize(b.norm, x, s->input, &s->first);
        linear(b.qkv, s->input, s->qkv);
        attend(l, t);
        float delta[D];
        linear(b.project, s->mix, delta);
        for (int i = 0; i < d; i++) x[i] += delta[i];
        normalize(b.ff_norm, x, s->mid, &s->second);
        linear(b.expand, s->mid, s->pre);
        for (int i = 0; i < 4*d; i++) s->hidden[i] = s->pre[i]*cdf(s->pre[i]);
        linear(b.reduce, s->hidden, delta);
        for (int i = 0; i < d; i++) x[i] += delta[i];
    }
}
#ifdef NANO
// The caller supplies one ID at a time. Skip the output projection for
// history, and apply the parameter-free final norm used by batch.c.
float *step(int t, int token, int predict) {
    static float logits[V];
#ifdef NANO_LONG
    if (!count || t<0 || t>=context || token<1 || token>=vocab) return 0;
#else
    if (count!=MAX_PARAMS || t<0 || t>=T || token<1 || token>=V) return 0;
#endif
    ids[t]=token;
    float x[D];
    forward(t,x);
    if (predict) {
        float mean=0, var=0;
        for (int i=0;i<D;i++) mean+=x[i];
        mean/=D;
        for (int i=0;i<D;i++) { x[i]-=mean; var+=x[i]*x[i]; }
        float inv=1/sqrtf(var/D+1e-5f);
        for (int i=0;i<D;i++) x[i]*=inv;
        linear(output,x,logits);
    }
    return logits;
}
#else
static int valid_prompt(int n) {
    if (!count || n < 3 || n > T || ids[0] != 1 || ids[n-1] != 2) return 0;
    for (int i = 1; i < n-1; i++) if (ids[i] < 4 || ids[i] >= offset) return 0;
    return 1;
}
// Return number of generated tokens, including EOS when present.
int generate(int n) {
    if (!valid_prompt(n)) return -1;
    float x[D], logits[V];
    confidence = 1;
    for (int t = 0; t < T; t++) {
        forward(t, x);
        if (t+1 < n) continue;
        linear(output, x, logits);
        int best = 3;
        for (int i = offset; i < vocab; i++) if (logits[i] > logits[best]) best = i;
        float sum = expf(logits[3]-logits[best]);
        for (int i = offset; i < vocab; i++) sum += expf(logits[i]-logits[best]);
        if (!isfinite(sum)) return -1;
        if (1/sum < confidence) confidence = 1/sum;
        ids[t+1] = best;
        if (best == 3) return t+2-n;
    }
    return T+1-n;
}

#endif

#ifndef INFERENCE_ONLY
// Gradients are summed across a minibatch before normalization and clipping.
static float grad[MAX_PARAMS], moment[MAX_PARAMS], variance[MAX_PARAMS];
static unsigned rng;
static float beta1_power, beta2_power;
static unsigned random_word(void) {
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return rng;
}
static float uniform(void) {
    return (random_word() >> 8)*(1.0f/8388608)-1;
}
// Match the reference distributions: normal token and position embeddings,
// uniform linear weights and biases. Polar sampling avoids a trig dependency.
static void normal(int begin, int end, float sigma) {
    for (int i = begin; i < end; ) {
        float a = uniform(), b = uniform(), r = a*a+b*b;
        if (r == 0 || r >= 1) continue;
        float scale = sigma*sqrtf(-2*logf(r)/r);
        param[i++] = a*scale;
        if (i < end) param[i++] = b*scale;
    }
}
static void init_linear(Layer a) {
    float radius = 1/sqrtf(a.in);
    for (int i = a.w; i < a.b + a.out; i++) param[i] = uniform()*radius;
}
void initialize(unsigned seed) {
    rng = seed + 1u;
    beta1_power = beta2_power = 1;
    for (int i = 0; i < count; i++) param[i] = moment[i] = variance[i] = 0;
    normal(0, position, 1);
    normal(position, position+T*d, .02f);
    for (int l = 0; l < layers; l++) {
        Block b = blocks[l];
        for (int i = 0; i < d; i++) param[b.norm.w+i] = param[b.ff_norm.w+i] = 1;
        init_linear(b.qkv); init_linear(b.project);
        init_linear(b.expand); init_linear(b.reduce);
    }
    init_linear(output);
}
static void zero(float *a, int n) {
    for (int i = 0; i < n; i++) a[i] = 0;
}
// dx accumulates because residual connections have multiple paths.
static void linear_grad(Layer a, const float *x, const float *dy, float *restrict dx) {
    for (int j = 0; j < a.out; j++) {
        const float v = dy[j];
        const float *w = param + a.w + j*a.in;
        float *g = grad + a.w + j*a.in;
        grad[a.b+j] += v;
        for (int i = 0; i < a.in; i++) {
            g[i] += v*x[i];
            dx[i] += v*w[i];
        }
    }
}
static void norm_grad(Layer a, Stats *s, const float *dy, float *dx) {
    float mean = 0, corr = 0;
    for (int i = 0; i < d; i++) {
        float v = param[a.w+i]*dy[i];
        mean += v;
        corr += v*s->normalized[i];
        grad[a.w+i] += dy[i]*s->normalized[i];
        grad[a.b+i] += dy[i];
    }
    mean /= d;
    corr /= d;
    for (int i = 0; i < d; i++)
        dx[i] += s->inv*(param[a.w+i]*dy[i]-mean-s->normalized[i]*corr);
}
// Each query contributes gradients to every earlier key and value.
// All contributions must arrive before differentiating the fused QKV layer.
static void attention_grad(int l, int t, float *dy, float dqkv[T][3*D]) {
#ifdef NANO_LONG
    Tape *s = &scratch;
    for (int i=0;i<d;i++) { keys[l][t][i]=s->qkv[d+i]; values[l][t][i]=s->qkv[2*d+i]; }
#else
    Tape *s = &cache[l][t];
#endif
    int n = d/heads;
    float scale = 1/sqrtf(n);
    for (int h = 0; h < heads; h++) {
        int base = h*n;
        float mean = dot(dy+base, s->mix+base, n);
        for (int p = 0; p <= t; p++) {
            float a = s->attention[h][p];
            const float *kv = cache[l][p].qkv;
            float ds = a * (dot(dy+base, kv+2*d+base, n)-mean) * scale;
            for (int i = base; i < base+n; i++) {
                dqkv[t][i] += ds*kv[d+i];
                dqkv[p][d+i] += ds*s->qkv[i];
                dqkv[p][2*d+i] += a*dy[i];
            }
        }
    }
}
static void backward(int length, float dx[T][D]) {
    static float dqkv[T][3*D];
    for (int l = layers-1; l >= 0; l--) {
        Block b = blocks[l];
        for (int t = 0; t < length; t++) zero(dqkv[t], 3*d);
        for (int t = 0; t < length; t++) {
            Tape *s = &cache[l][t];
            float dh[4*D], du[D], dm[D];
            zero(dh, 4*d); zero(du, d); zero(dm, d);
            linear_grad(b.reduce, s->hidden, dx[t], dh);
            for (int i = 0; i < 4*d; i++) {
                float z = s->pre[i];
                dh[i] *= cdf(z) + 0.39894228f*z*expf(-0.5f*z*z);
            }
            linear_grad(b.expand, s->mid, dh, du);
            norm_grad(b.ff_norm, &s->second, du, dx[t]);
            linear_grad(b.project, s->mix, dx[t], dm);
            attention_grad(l, t, dm, dqkv);
        }
        for (int t = 0; t < length; t++) {
            float du[D];
            zero(du, d);
            Tape *s = &cache[l][t];
            linear_grad(b.qkv, s->input, dqkv[t], du);
            norm_grad(b.norm, &s->first, du, dx[t]);
        }
    }
    for (int t = 0; t < length; t++)
        for (int i = 0; i < d; i++) {
            grad[ids[t]*d+i] += dx[t][i];
            grad[position+t*d+i] += dx[t][i];
        }
}
float *gradients(void) { return grad; }
void clear_grad(void) { zero(grad, count); }

// Inputs: BOS, question, boundary, answer. Predict the answer and EOS.
// Cross-entropy excludes prompt targets, even though they receive gradients
// through attention. Match the original emphasis on the first three tokens.
float learn(int prompt, int length) {
    if (!valid_prompt(prompt) || length <= prompt || length > T) return -1;
    for (int i = prompt; i < length; i++) if (ids[i] < offset || ids[i] >= vocab) return -1;
    static float dx[T][D];
    float loss = 0;
    for (int t = 0; t < length; t++) {
        float x[D], logits[V];
        forward(t, x);
        zero(dx[t], d);
        if (t < prompt-1) continue;
        int target = t+1 == length ? 3 : ids[t+1];
        float importance = t < prompt+2 ? 5 : 1;
        linear(output, x, logits);
        float max = logits[0], sum = 0;
        for (int i = 1; i < vocab; i++) if (logits[i] > max) max = logits[i];
        float gap = max-logits[target];
        for (int i = 0; i < vocab; i++) sum += (logits[i] = expf(logits[i]-max));
        loss += importance*(gap+logf(sum));
        for (int i = 0; i < vocab; i++) logits[i] *= importance/sum;
        logits[target] -= importance;
        linear_grad(output, x, logits, dx[t]);
    }
    backward(length, dx);
    return loss;
}

static void update(float rate, float mass) {
    // Global gradient norm clipping at 1, then bias-corrected AdamW.
    double squared = 0;
    for (int i = 0; i < count; i++) squared += (double)grad[i]*grad[i];
    float scale = squared > mass*mass ? 1/(float)__builtin_sqrt(squared) : 1/mass;
    beta1_power *= 0.9f;
    beta2_power *= 0.999f;
    float c1 = rate/(1-beta1_power), c2 = 1/(1-beta2_power);
    for (int i = 0; i < count; i++) {
        float g = grad[i]*scale;
        float m = moment[i] = 0.9f*moment[i]+0.1f*g;
        float v = variance[i] = 0.999f*variance[i]+0.001f*g*g;
        param[i] = param[i]*(1-rate*0.01f) - c1*m/(sqrtf(v*c2)+1e-8f);
    }
}

typedef struct { int prefix, length, seq[T]; } Row;
static Row examples[N];
Row *rows(void) { return examples; }
float epoch(int size, float rate) {
    if (size < 1 || size > N || !(rate > 0 && rate <= 0.1f)) return -1;
    int order[N];
    for (int i = 0; i < size; i++) {
        int j = random_word() % (i+1);
        order[i] = i;
        order[i] = order[j];
        order[j] = i;
    }
    double total = 0;
    for (int start = 0; start < size; start += 32) {
        int end = start+32 < size ? start+32 : size;
        float batch = 0, mass = 0;
        clear_grad();
        for (int i = start; i < end; i++) {
            const Row *r = &examples[order[i]];
            if (r->length > T || r->length < 4) return -1;
            for (int t = 0; t < r->length; t++) ids[t] = r->seq[t];
            float value = learn(r->prefix, r->length);
            if (!(value >= 0) || !isfinite(value)) return -1;
            batch += value;
            int targets = r->length-r->prefix+1;
            mass += targets + 4*(targets < 3 ? targets : 3);
        }
        update(rate, mass);
        total += (end-start)*(batch/mass);
    }
    return (float)(total/size);
}
#endif
