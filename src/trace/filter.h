#pragma once
#include "geometry.h"

namespace buddy {
// Variance of the sample mean guides a multiscale edge-aware filter.
// Keep high-frequency surface pigment separate from the noisy illumination.
struct Pixel {
    Vec sum, normal;
    float second = 0, pigment = 0;
    void add(Vec value, Vec n, float tint) {
        sum = sum + value;
        normal = normal + n;
        pigment += tint;
        second += dot(value, value);
    }
    void resolve(int samples) {
        pigment /= samples;
        normal = normal * (1.f / samples);
        sum = sum * (1.f / samples);
        second = std::max(0.f, second / samples - dot(sum, sum)) / std::max(1, samples - 1);
        second /= pigment * pigment;
        sum = sum * (1 / pigment);
    }
};

inline void denoise(std::vector<Pixel> &pixels, int w, int h) {
    std::vector<Vec> buffer(pixels.size());
    for (int step : {1, 2, 4, 8}) {
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++) {
                const auto &p = pixels[y * w + x];
                Vec total = p.sum;
                float weights = 1;
                const float variance = p.second * (step == 1 ? 6.f : 1.5f / step);
                for (int dy = -2; dy <= 2; dy++)
                    for (int dx = -2; dx <= 2; dx++) {
                        if (!dx && !dy) continue;
                        int i = x + dx * step, j = y + dy * step;
                        if (i < 0 || i >= w || j < 0 || j >= h) continue;
                        const auto &q = pixels[j * w + i];
                        Vec nd = p.normal - q.normal;
                        const float angle = dot(nd, nd);
                        if (angle > .15f) continue;
                        Vec delta = p.sum - q.sum;
                        float sigma = variance + q.second * (step == 1 ? 6.f : 1.5f / step) + .0001f;
                        float edge = dot(delta, delta) / sigma;
                        float k = 1 / (1 + edge + edge * edge + angle * 55);
                        float weight = k / ((1 + .6f * dx * dx) * (1 + .6f * dy * dy));
                        weights += weight;
                        total = total + q.sum * weight;
                    }
                buffer[y * w + x] = total * (1 / weights);
            }
        for (size_t i = 0; i < pixels.size(); i++) pixels[i].sum = buffer[i];
    }
}
} // namespace buddy
