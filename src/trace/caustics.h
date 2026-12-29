#pragma once
#include "optics.h"
#include <unordered_map>

namespace buddy {
// A sparse irradiance estimate from paths sun -> glass -> diffuse surface.
// Project each receiving patch onto the plane most parallel to its face.
// Bucket by object and depth as well, to limit leakage across nearby folds.
class Caustics {
    struct Key {
        int u, v, z, id;
        bool operator==(Key b) const { return u == b.u && v == b.v && z == b.z && id == b.id; }
    };
    struct Hash {
        size_t operator()(Key k) const {
            return k.u * 73856093u ^ k.v * 19349663u ^ k.z * 83492791u ^ k.id * 92837111u;
        }
    };
    float cell = 1;
    std::unordered_map<Key, Vec, Hash> grid;

    template <class Visit> void interpolate(Vec p, const Hit &h, Visit f) const {
        const Vec a = upper(h.face, -h.face);
        int axis = a.x > a.y ? 0 : 1;
        if (a.z > a[axis]) axis = 2;
        const float u = p[(axis + 1) % 3] / cell, v = p[(axis + 2) % 3] / cell;
        const int x = int(std::floor(u)), y = int(std::floor(v));
        const int z = int(std::round(p[axis] / (8 * cell)));
        for (int i = 0; i <= 1; ++i)
            for (int j = 0; j <= 1; ++j) {
                const float w = (1 - std::abs(u - x - i)) * (1 - std::abs(v - y - j));
                f(Key{x + i, y + j, z, h.id * 3 + axis}, w, a[axis]);
            }
    }

  public:
    void build(const Geometry &geo, const std::vector<Material> &objects, Bounds volume, Bounds all,
               Vec sun, float radius, int budget, float frame) {
        if (volume.lo.x > volume.hi.x) return;
        const Basis plane(sun);
        const Vec center = (volume.lo + volume.hi) * .5f, extents = (volume.hi - volume.lo) * .5f;
        auto span = [&](Vec axis) { return dot(upper(axis, -axis), extents); };
        const float w = 2 * span(plane.x), h = 2 * span(plane.y);
        if (w * h < 1e-10f) return;
        cell = std::max(frame / 270.f, std::sqrt(w * h * 12 / budget));
        const float area = w * h / budget;
        const Vec reach = all.hi - all.lo;
        const float distance = std::sqrt(dot(reach, reach)) + 1;
        for (int i = 0; i < budget; i++) {
            RNG rng = RNG::sample(93751u + i);
            // Aim the beam at the projected bounds of the transmitting objects.
            Vec aim = center + plane.x * ((rng.next() - .5f) * w) + plane.y * ((rng.next() - .5f) * h);
            Vec dir = unit(sun + plane.disk(rng) * radius);
            Ray ray{aim + dir * distance, -dir};
            Vec power = white * (area / (cell * cell));
            Media media;
            for (int k = 0; k < maxDepth; ++k) {
                Hit hit = geo.trace(ray);
                if (hit.id < 0) break;
                Vec p = ray.origin + ray.dir * hit.distance;
                if (media.count)
                    power = power * transmittance(objects[media.current()].absorption, hit.distance);
                const auto &mat = objects[hit.id];
                if (mat.type != glass) {
                    if (k > 0 && mat.type != metal && grid.size() < 1000000)
                        interpolate(p, hit, [&](Key key, float weight, float projection) {
                            Vec &value = grid[key];
                            value = value + power * (weight * projection);
                        });
                    break;
                }
                ray.dir = media.through(ray.dir, hit, objects, rng);
                ray.origin = p + hit.face * (dot(ray.dir, hit.face) > 0 ? epsilon : -epsilon);
            }
        }
    }

    Vec lookup(Vec p, const Hit &h) const {
        Vec sum;
        if (!grid.empty())
            interpolate(p, h, [&](Key key, float weight, float) {
                auto pos = grid.find(key);
                if (pos != grid.end()) sum = sum + pos->second * weight;
            });
        return sum;
    }
};
} // namespace buddy
