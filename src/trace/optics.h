#pragma once
#include "geometry.h"

namespace buddy {
constexpr int maxDepth = 20;
struct RNG {
    uint32_t state;
    // Independent streams keep a changing path length from reshuffling all
    // subsequent samples and making stationary areas flicker between frames.
    static RNG sample(uint32_t index) {
        uint32_t v = (index + 1u) * 0x7feb352du;
        v = (v ^ (v >> 16)) * 0x846ca68bu;
        return {v ^ (v >> 15)};
    }
    uint32_t bits() {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        return state;
    }
    float next() { return (bits() >> 8) * (1.f / 16777216); }
};

struct Basis {
    Vec x, y;
    explicit Basis(Vec z) {
        x = unit(cross(std::abs(z.x) < .9f ? Vec{1, 0, 0} : Vec{0, 1, 0}, z));
        y = cross(z, x);
    }
    Vec disk(RNG &rng) const {
        const float angle = 2 * pi * rng.next(), radius = std::sqrt(rng.next());
        return x * (radius * std::cos(angle)) + y * (radius * std::sin(angle));
    }
};

enum Type { matte, glass, metal, lacquer };
struct Material {
    Type type = matte;
    Vec color;
    float ior = 1, roughness = 0, grain = 0, emission = 0, opacity = 1;
    Vec absorption;
};

// Unpolarized power reflectance at a smooth interface. A value of one
// includes total internal reflection. The caller supplies the incident cosine.
inline float fresnel(float from, float to, float cosine, float &transmitted) {
    if (from == to) {
        transmitted = cosine;
        return 0;
    }
    const float ratio = from / to;
    const float sine2 = ratio * ratio * std::max(0.f, 1 - cosine * cosine);
    if (sine2 >= 1) {
        transmitted = 0;
        return 1;
    }
    transmitted = std::sqrt(1 - sine2);
    const float s = (from * cosine - to * transmitted) / (from * cosine + to * transmitted);
    const float p = (to * cosine - from * transmitted) / (to * cosine + from * transmitted);
    return .5f * (s * s + p * p);
}
inline Vec transmittance(Vec absorption, float t) {
    return {std::exp(-absorption.x * t), std::exp(-absorption.y * t), std::exp(-absorption.z * t)};
}
inline Vec reflect(Vec d, Vec n) {
    return d - n * (2 * dot(d, n));
}

// The camera and sun start in air. Each solid boundary toggles membership.
// Earlier Buddy nodes displace later ones in overlapping volumes, so water can
// meet glass without an air gap or numerically coincident surfaces.
struct Media {
    int count = 0;
    std::array<int, maxDepth> active{};
    int current() const { return count ? active[0] : -1; }
    void toggle(int id) {
        int i = 0;
        while (i < count && active[i] < id) i++;
        if (i < count && active[i] == id) {
            for (int j = i + 1; j < count; ++j) active[j - 1] = active[j];
            count--;
        } else {
            for (int j = count; j > i; --j) active[j] = active[j - 1];
            active[i] = id;
            count++;
        }
    }
    Vec through(Vec direction, const Hit &hit, const std::vector<Material> &objects, RNG &rng) {
        const int before = current();
        toggle(hit.id);
        const int after = current();
        if (before == after) return direction;
        const float from = before < 0 ? 1 : objects[before].ior;
        const float to = after < 0 ? 1 : objects[after].ior;
        if (from == to) return direction;
        Vec normal = hit.normal;
        const float rough = objects[hit.id].roughness;
        if (rough > 0) {
            Vec micro = unit(normal + Basis(normal).disk(rng) * (rough * rough));
            if (dot(direction, micro) < 0) normal = micro;
        }
        const float c = -dot(direction, normal);
        float ct;
        if (rng.next() < fresnel(from, to, c, ct)) {
            toggle(hit.id);
            Vec out = reflect(direction, normal);
            return dot(out, hit.face) > 0 ? unit(out) : reflect(direction, hit.face);
        }
        const float eta = from / to;
        Vec out = unit(direction * eta + normal * (eta * c - ct));
        return dot(out, hit.face) < 0 ? out : direction;
    }
};

inline float noise(int x, int y, int z) {
    uint32_t bits = uint32_t(x) * 73856093u ^ uint32_t(y) * 19349663u ^ uint32_t(z) * 83492791u;
    bits = (bits ^ (bits >> 16)) * 0x7feb352du;
    bits = (bits ^ (bits >> 15)) * 0x846ca68bu;
    return ((bits ^ (bits >> 16)) >> 8) * (1.f / 16777216) - .5f;
}
inline float texture(Vec p) {
    int x = int(std::floor(p.x)), y = int(std::floor(p.y)), z = int(std::floor(p.z));
    auto smooth = [](float v) { return v * v * (3 - 2 * v); };
    const float a = smooth(p.x - x), b = smooth(p.y - y), c = smooth(p.z - z);
    auto row = [&](int j, int k) { return (1 - a) * noise(x, j, k) + a * noise(x + 1, j, k); };
    return (1 - c) * ((1 - b) * row(y, z) + b * row(y + 1, z)) +
           c * ((1 - b) * row(y, z + 1) + b * row(y + 1, z + 1));
}
inline Vec stone(Vec color, Vec p, float grain) {
    if (!grain) return color;
    const float fleck = texture(p * 121);
    const float detail = .18f * texture(p * 2) + .2f * texture(p * 13) + .27f * texture(p * 44) +
                         .39f * fleck + .5f * std::min(0.f, 4 * fleck + 1.08f);
    return color * (1 + detail * grain);
}
} // namespace buddy
