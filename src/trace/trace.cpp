// Offline CPU backend for Buddy worlds. One process renders one sample in time.
#include "caustics.h"
#include "filter.h"
#include <atomic>
#include <cstdio>
#include <cstring>
#include <stdexcept>
#include <thread>

namespace buddy {
template <typename T> T read() {
    T value;
    if (std::fread(&value, sizeof(T), 1, stdin) != 1) throw std::runtime_error("Short input");
    return value;
}
float number() {
    const float n = read<float>();
    if (!std::isfinite(n)) throw std::runtime_error("Non-finite scene data");
    return n;
}
int integer(int max) {
    float x = number();
    if (x < 0 || x > max || x != std::floor(x)) throw std::runtime_error("Invalid count");
    return int(x);
}
Vec vec() {
    return {number(), number(), number()};
}

struct World {
    int width, height, samples;
    float frame, focus, distance, aperture;
    bool perspective, filter;
    Vec right, up, back, sky, sun, irradiance;
    float radius;
    Geometry geo;
    Caustics caustics;
    std::vector<Material> objects;

    void load() {
        width = integer(4096);
        height = integer(4096);
        samples = integer(512);
        if (!width || !height || !samples || int64_t(width) * height * samples > 536870912)
            throw std::runtime_error("Invalid dimensions");
        frame = number();
        focus = number();
        distance = number();
        perspective = integer(1);
        aperture = number();
        right = vec();
        up = vec();
        back = vec();
        sky = vec();
        Vec tint = vec();
        irradiance = tint * (number() * 3.1f);
        sun = unit(vec());
        radius = number();
        bool photons = integer(1);
        filter = integer(1);
        const int count = integer(180);
        Bounds all, volume;
        int total = 0;
        for (int id = 0; id < count; ++id) {
            Material m;
            m.type = Type(integer(3));
            m.color = vec();
            m.ior = number();
            m.roughness = number();
            m.grain = number();
            m.emission = number();
            m.opacity = number();
            auto absorb = [](float c) { return -std::log(std::max(c, 1e-8f)); };
            m.absorption = {absorb(m.color.x), absorb(m.color.y), absorb(m.color.z)};
            objects.push_back(m);
            const int size = integer(65535);
            Bounds box;
            if (!size) {
                Primitive sphere{};
                sphere.id = id;
                sphere.a = vec();
                sphere.radius = number();
                box = sphere.bounds();
                geo.add(sphere);
            } else {
                const int count = integer(131070);
                total += count;
                if (total > 1610000) throw std::runtime_error("Geometry budget");
                std::vector<Vertex> vertices(size);
                for (auto &v : vertices) {
                    v = {vec(), vec()};
                    box.include(v.p);
                }
                for (int j = 0; j < count; j++) {
                    auto a = vertices.at(read<uint16_t>());
                    auto b = vertices.at(read<uint16_t>());
                    auto c = vertices.at(read<uint16_t>());
                    geo.add({id, a.p, b.p - a.p, c.p - a.p, a.n, b.n, c.n});
                }
            }
            all.include(box);
            if (m.type == glass) volume.include(box);
        }
        geo.build();
        if (photons && dot(irradiance, irradiance) > 0)
            caustics.build(geo, objects, volume, all, sun, radius,
                           std::clamp(width * height * std::min(samples, 16) / 4, 4096, 2200000),
                           frame);
    }

    Ray camera(int x, int y, RNG &rng, bool label = false) const {
        const float dx = label ? .5f : rng.next();
        const float dy = label ? .5f : rng.next();
        const Vec offset = right * ((x + dx - width * .5f) * frame / height) +
                           up * ((height * .5f - y - dy) * frame / height);
        const Vec center = Vec{0, focus, 0} + back * distance;
        if (!perspective) return {center + offset, -back};
        const Vec lens = !label && aperture > 0 ? Basis(back).disk(rng) * aperture : Vec{};
        return {center + lens, unit(offset - lens - back * distance)};
    }

    Vec trace(Ray ray, RNG &rng, Vec &normal, float &pigment) const {
        Vec light, weight = white;
        Media media;
        int diffuse = 0;
        bool specular = true;
        for (int k = 0; k < maxDepth; k++) {
            Hit h = geo.trace(ray);
            if (h.id < 0) {
                Vec env = sky * (.76f + .32f * ray.dir.y);
                if (specular && radius > 0 && dot(ray.dir, sun) > 1 / std::sqrt(1 + radius * radius))
                    env = env + irradiance * (1 / (pi * radius * radius));
                light = light + weight * env;
                break;
            }
            if (k == 0) normal = h.normal;
            Vec p = ray.origin + ray.dir * h.distance;
            if (media.count)
                weight = weight * transmittance(objects[media.current()].absorption, h.distance);
            const auto &m = objects[h.id];
            if (m.type == glass) {
                ray.dir = media.through(ray.dir, h, objects, rng);
                ray.origin = p + h.face * (dot(ray.dir, h.face) > 0 ? epsilon : -epsilon);
                continue;
            }
            if (m.opacity < 1 && rng.next() > m.opacity) {
                ray.origin = p - h.face * epsilon;
                continue;
            }
            float grain = stone(white, p, m.grain).x;
            Vec albedo = m.color * grain;
            if (k == 0) pigment = grain;
            light = light + weight * albedo * m.emission;
            if (m.emission >= 1) break;
            ray.origin = p + h.face * epsilon;
            const Vec n = h.normal;
            if (m.type == metal ||
                (m.type == lacquer && rng.next() < .04f + .96f * std::pow(1 + dot(ray.dir, n), 5.f))) {
                const Vec mirror = reflect(ray.dir, n);
                ray.dir = unit(mirror + Basis(mirror).disk(rng) * (m.roughness * m.roughness));
                if (dot(ray.dir, h.face) <= 0) ray.dir = reflect(ray.dir, h.face);
                if (m.type == metal) weight = weight * albedo;
                continue;
            }
            weight = weight * albedo;
            // One explicit sample of the solar disc, plus focused sunlight.
            Vec L = unit(sun + Basis(sun).disk(rng) * radius);
            float direct = std::max(0.f, dot(n, L));
            if (direct > 0 && geo.trace({ray.origin, L}, true).id >= 0) direct = 0;
            light = light + weight * irradiance * (white * direct + caustics.lookup(p, h)) * (1 / pi);
            // Cosine-weighted indirect transport. Do not count sunlight again
            // when the next bounce reaches the sky via a glass surface.
            if (++diffuse >= 4) break;
            specular = false;
            Vec disk = Basis(n).disk(rng);
            ray.dir = disk + n * std::sqrt(std::max(0.f, 1 - dot(disk, disk)));
            if (dot(ray.dir, h.face) < 0) break;
        }
        return light;
    }
};

// Shoulder compression before conversion from linear values to sRGB.
uint8_t display(float c) {
    c = std::max(0.f, c * .56f);
    c = std::clamp(c * (2.51f * c + .03f) / (c * (2.43f * c + .59f) + .14f), 0.f, 1.f);
    c = c < .0031308f ? 12.92f * c : 1.055f * std::pow(c, 1.f / 2.4f) - .055f;
    return uint8_t(255 * c + .5f);
}

int render(bool annotate) {
    World w;
    w.load();
    const int stride = 3 * w.width + 1;
    std::vector<uint8_t> pixels(stride * w.height);
    const int labels = annotate ? w.width * w.height : 0;
    std::vector<uint8_t> ids(labels);
    std::vector<float> distances(labels);
    std::vector<Pixel> result(w.width * w.height);
    std::atomic<int> row{0};
    auto worker = [&] {
        for (;;) {
            int y = row.fetch_add(1);
            if (y >= w.height) return;
            for (int x = 0; x < w.width; x++) {
                const int offset = (y * w.width + x) * w.samples;
                auto &pixel = result[y * w.width + x];
                if (annotate) {
                    RNG rng = RNG::sample(0);
                    const Hit hit = w.geo.trace(w.camera(x, y, rng, true));
                    if (hit.id >= 0) {
                        ids[y * w.width + x] = hit.id + 1;
                        distances[y * w.width + x] = hit.distance;
                    }
                }
                for (int i = 0; i < w.samples; i++) {
                    RNG rng = RNG::sample(offset + i);
                    const Ray ray = w.camera(x, y, rng);
                    Vec normal;
                    float pigment = 1;
                    Vec value = lower(w.trace(ray, rng, normal, pigment), white * 24);
                    pixel.add(value, normal, pigment);
                }
                pixel.resolve(w.samples);
            }
        }
    };
    std::vector<std::thread> pool;
    const unsigned threads = std::clamp(std::thread::hardware_concurrency(), 1u, 8u);
    for (unsigned i = 1; i < threads; i++) pool.emplace_back(worker);
    worker();
    for (auto &t : pool) t.join();
    if (w.filter && w.samples > 1) denoise(result, w.width, w.height);
    for (int y = 0; y < w.height; y++)
        for (int x = 0; x < w.width; x++) {
            const auto &p = result[y * w.width + x];
            for (int j = 0; j < 3; j++)
                pixels[y * stride + 1 + 3 * x + j] = display(p.sum[j] * p.pigment);
        }
    if (std::fwrite(pixels.data(), 1, pixels.size(), stdout) != pixels.size()) return 1;
    if (annotate && (std::fwrite(ids.data(), 1, ids.size(), stdout) != ids.size() ||
                     std::fwrite(distances.data(), sizeof(float), distances.size(), stdout) != distances.size()))
        return 1;
    return 0;
}
} // namespace buddy

int main(int argc, char **argv) {
    try {
        return buddy::render(argc == 2 && std::strcmp(argv[1], "--labels") == 0);
    } catch (const std::exception &) {
        return 1;
    }
}
