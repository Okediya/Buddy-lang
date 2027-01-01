// Test-only harness. Exercise the exact packed training implementation.
#define main train_main
#include "../src/chat/batch.c"
#undef main

static double loss(void) {
    int count = 0;
    return batch(0, &count);
}

static void check_range(int begin, int end, float epsilon) {
    int k = begin;
    for (int i = begin; i < end; i++)
        if (fabsf(grad[i]) > fabsf(grad[k]))
            k = i;
    float old = w[k], analytic = grad[k];
    w[k] = old + epsilon;
    double plus = loss();
    w[k] = old - epsilon;
    double minus = loss();
    w[k] = old;
    double estimate = (plus - minus) / (2 * epsilon);
    if (!isfinite(analytic) || fabs(analytic - estimate) > .003 + .025 * fabs(estimate)) {
        fprintf(stderr, "gradient %d: %g vs %g\n", k, analytic, estimate);
        exit(1);
    }
}

int main(void) {
    T = 16;
    D = 12;
    V = 20;
    L = 2;
    H = 3;
    B = 32;
    rng = 4321;
    P = (V + T) * D + L * (12 * D * D + 13 * D) + V * (D + 1);
    init();
    int first[] = {1, 4, 5, 2, 7, 8, 3, 1, 11, 2, 12, 3}, second[] = {1, 9, 2, 19, 3};
    Row data[] = {{11, first}, {4, second}};
    pack(data, 0, 1);
    double singles = loss();
    pack(data, 1, 2);
    singles += loss();
    pack(data, 0, 2);
    int supervised = 0;
    double both = batch(1, &supervised);
    // Five targets from the first conversation plus two from the second.
    require(supervised == 7 && fabs(singles - both) < .0001);
    check_range(0, V * D, .0001f);
    check_range(V * D, (V + T) * D, .0001f);
    int index = (V + T) * D;
    for (int i = 0; i <= L; i++) {
        Block b = layers[i < L ? i : 0];
        Linear parts[] = {b.first, b.qkv, b.proj, b.second, b.up, b.down, head};
        for (int j = i == L ? 6 : 0; j < (i == L ? 7 : 6); j++) {
            Linear a = parts[j];
            int mid = index + a.in * a.out;
            check_range(index, mid, .001f);
            check_range(mid, mid + a.out, .001f);
            index = mid + a.out;
        }
    }
    require(index == P);
    return 0;
}
