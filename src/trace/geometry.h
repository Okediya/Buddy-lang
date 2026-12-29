#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>

namespace buddy {
constexpr float inf = 1e20f;
constexpr float epsilon = 0.000008f;
constexpr float pi = 3.14159265359f;

struct Vec {
    float x = 0, y = 0, z = 0;
    float operator[](int axis) const { return axis == 0 ? x : axis == 1 ? y : z; }
    Vec operator-() const { return {-x, -y, -z}; }
    Vec operator+(Vec v) const { return {x + v.x, y + v.y, z + v.z}; }
    Vec operator-(Vec v) const { return {x - v.x, y - v.y, z - v.z}; }
    Vec operator*(Vec v) const { return {x * v.x, y * v.y, z * v.z}; }
    Vec operator*(float s) const { return {x * s, y * s, z * s}; }
};
constexpr Vec white{1, 1, 1};
inline float dot(Vec a, Vec b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}
inline Vec cross(Vec a, Vec b) {
    return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
inline Vec unit(Vec a) {
    return a * (1 / std::sqrt(std::max(1e-30f, dot(a, a))));
}
inline Vec lower(Vec a, Vec b) {
    return {std::min(a.x, b.x), std::min(a.y, b.y), std::min(a.z, b.z)};
}
inline Vec upper(Vec a, Vec b) {
    return {std::max(a.x, b.x), std::max(a.y, b.y), std::max(a.z, b.z)};
}

struct Ray {
    Vec origin, dir;
};
struct Bounds {
    Vec lo = white * inf, hi = white * (-inf);
    void include(Vec p) {
        lo = lower(lo, p);
        hi = upper(hi, p);
    }
    void include(Bounds b) {
        include(b.lo);
        include(b.hi);
    }
    float area() const {
        const Vec d = hi - lo;
        return d.x * d.y + d.y * d.z + d.z * d.x;
    }
    bool intersects(Vec o, Vec inv, float limit) const {
        const Vec a = (lo - o) * inv, b = (hi - o) * inv;
        const Vec l = lower(a, b), h = upper(a, b);
        return std::max(std::max(l.x, l.y), std::max(l.z, 0.f)) <=
               std::min(std::min(h.x, h.y), std::min(h.z, limit));
    }
};

struct Hit {
    float distance = inf;
    int id = -1;
    Vec normal, face;
};

struct Vertex {
    Vec p, n;
};
struct Primitive {
    int id;
    Vec a, e1, e2, n0, n1, n2;
    float radius = 0;

    Bounds bounds() const {
        Bounds b;
        if (radius) {
            b.include(a - white * radius);
            b.include(a + white * radius);
        } else {
            b.include(a);
            b.include(a + e1);
            b.include(a + e2);
        }
        return b;
    }
    Vec center() const { return a + (e1 + e2) * (1.f / 3); }
    void intersect(Ray r, Hit &hit) const {
        const Vec s = r.origin - a;
        if (radius) {
            const float b = dot(s, r.dir);
            const float disc = radius * radius - dot(cross(s, r.dir), cross(s, r.dir));
            if (disc < 0) return;
            const float q = std::sqrt(disc);
            const float t = -b - q > epsilon ? -b - q : -b + q;
            if (t <= epsilon || t >= hit.distance) return;
            const Vec n = unit(s + r.dir * t);
            hit = {t, id, n, n};
            return;
        }
        const Vec h = cross(r.dir, e2);
        const float det = dot(e1, h);
        if (std::abs(det) < 1e-14f) return;
        const float u = dot(s, h) / det;
        if (u < 0 || u > 1) return;
        const Vec q = cross(s, e1);
        const float v = dot(r.dir, q) / det;
        if (v < 0 || u + v > 1) return;
        const float t = dot(e2, q) / det;
        if (t <= epsilon || t >= hit.distance) return;
        const Vec face = unit(cross(e1, e2));
        const Vec smooth = n0 * (1 - u - v) + n1 * u + n2 * v;
        hit = {t, id, dot(smooth, smooth) < 1e-12f ? face : unit(smooth), face};
    }
};

// Bounding volume hierarchy. Leaves contain at most four primitives.
// After 12 cost-driven levels, at most 19 median levels remain.
class Geometry {
    struct Node {
        Bounds box;
        int begin = 0, end = 0, left = 0, right = 0, axis = 0;
    };
    std::vector<Node> nodes;
    std::vector<Primitive> primitives;
    // Bin the longest axis by estimated traversal cost. Isolate large walls
    // from small subjects instead of testing a wall in every small leaf.
    int split(int begin, int end, Bounds centers, int axis, int depth) {
        const float lo = centers.lo[axis], span = centers.hi[axis] - lo;
        if (end - begin > 8 && span > epsilon && depth < 12) {
            constexpr int bins = 12;
            auto bucket = [&](const Primitive &p) {
                return std::clamp(int((p.center()[axis] - lo) / span * bins), 0, bins - 1);
            };
            Bounds box[bins];
            int counts[bins] = {};
            for (int i = begin; i < end; ++i) {
                int j = bucket(primitives[i]);
                box[j].include(primitives[i].bounds());
                counts[j]++;
            }
            int best = -1;
            float minCost = inf;
            for (int i = 0; i < bins - 1; ++i) {
                Bounds a, b;
                int n = 0;
                for (int j = 0; j < bins; ++j) {
                    if (!counts[j]) continue;
                    (j <= i ? a : b).include(box[j]);
                    if (j <= i) n += counts[j];
                }
                if (!n || n == end - begin) continue;
                float cost = a.area() * n + b.area() * (end - begin - n);
                if (cost < minCost) {
                    best = i;
                    minCost = cost;
                }
            }
            if (best >= 0) {
                auto pos = std::partition(primitives.begin() + begin, primitives.begin() + end,
                                          [&](const Primitive &p) { return bucket(p) <= best; });
                return int(pos - primitives.begin());
            }
        }
        const int mid = (begin + end) / 2;
        std::nth_element(primitives.begin() + begin, primitives.begin() + mid, primitives.begin() + end,
                         [&](const Primitive &a, const Primitive &b) {
                             return a.center()[axis] < b.center()[axis];
                         });
        return mid;
    }
    int partition(int begin, int end, int depth = 0) {
        Node n;
        Bounds centers;
        for (int i = begin; i < end; ++i) {
            n.box.include(primitives[i].bounds());
            centers.include(primitives[i].center());
        }
        const int index = int(nodes.size());
        nodes.emplace_back();
        if (end - begin <= 4) {
            n.begin = begin;
            n.end = end;
        } else {
            const Vec d = centers.hi - centers.lo;
            n.axis = d.x > d.y ? 0 : 1;
            if (d.z > d[n.axis]) n.axis = 2;
            const int mid = split(begin, end, centers, n.axis, depth);
            n.left = partition(begin, mid, depth + 1);
            n.right = partition(mid, end, depth + 1);
        }
        nodes[index] = n;
        return index;
    }

  public:
    void add(Primitive p) { primitives.push_back(p); }
    void build() {
        if (!primitives.empty()) partition(0, int(primitives.size()));
    }
    Hit trace(Ray r, bool shadow = false) const {
        Hit h;
        if (nodes.empty()) return h;
        auto reciprocal = [](float a) { return a == 0 ? inf : 1 / a; };
        const Vec inv{reciprocal(r.dir.x), reciprocal(r.dir.y), reciprocal(r.dir.z)};
        int stack[40] = {0}, top = 1;
        while (top) {
            const auto &n = nodes[stack[--top]];
            if (!n.box.intersects(r.origin, inv, h.distance)) continue;
            if (n.left) {
                const bool backward = r.dir[n.axis] < 0;
                stack[top++] = backward ? n.left : n.right;
                stack[top++] = backward ? n.right : n.left;
            } else {
                for (int i = n.begin; i < n.end; ++i) primitives[i].intersect(r, h);
                if (shadow && h.id >= 0) break;
            }
        }
        if (h.id >= 0) {
            if (dot(h.face, r.dir) > 0) h.face = -h.face;
            if (dot(h.normal, h.face) < 0) h.normal = -h.normal;
            if (dot(h.normal, r.dir) > 0) h.normal = h.face;
        }
        return h;
    }
};
} // namespace buddy
