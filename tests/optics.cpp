#include "../src/trace/optics.h"
#include <cassert>
using namespace buddy;

int main() {
    float ct;
    // At normal incidence, 1.50 glass reflects 4% of incident power in air.
    assert(std::abs(fresnel(1, 1.5, 1, ct) - .04f) < 1e-6f);
    assert(ct == 1);
    assert(fresnel(1, 1, 0.1f, ct) == 0);
    // 60 degrees inside 1.5 glass exceeds its critical angle in air.
    assert(fresnel(1.5, 1, .5f, ct) == 1);
    assert(ct == 0);
    // Snell's law at 30 degrees from air to water.
    fresnel(1, 1.333f, std::sqrt(.75f), ct);
    assert(std::abs(std::sqrt(1 - ct * ct) - .5f / 1.333f) < 1e-6f);
    Vec tint = transmittance({std::log(2.f), 0, 0}, 2);
    assert(std::abs(tint.x - .25f) < 1e-6f && tint.y == 1 && tint.z == 1);
    // The overlapping region of the water and glass is occupied by the glass.
    Media media;
    for (int id : {0, 1}) media.toggle(id);
    assert(media.current() == 0);
    media.toggle(0);
    assert(media.current() == 1);
    media.toggle(1);
    assert(media.current() == -1);
    // Reflection must leave the active medium unchanged.
    std::vector<Material> objects(1);
    objects[0].ior = 1.5;
    media.toggle(0);
    RNG rng{17};
    Vec normal{0, 1, 0};
    const Vec out = media.through({std::sqrt(.75f), -.5f, 0}, {1, 0, normal, normal}, objects, rng);
    assert(out.y > 0 && media.current() == 0);
}
