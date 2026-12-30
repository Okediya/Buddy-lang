"""Prepare the optional on-device speech assets. No pip dependencies."""
import argparse
import hashlib
import io
from pathlib import Path
import tarfile
import urllib.request
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument('--output', type=Path, default=Path('site-dist/voice'))
parser.add_argument('--cache', type=Path, help='Optional input directory for previously downloaded files')
parser.add_argument('--ort', type=Path, help='Existing Buddy3D build or ORT asset directory')
args = parser.parse_args()
out = args.output
out.mkdir(parents=True, exist_ok=True)
kitten = 'https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8/resolve/84781d74e29ee25217551556398b42f80593a813/'
microsoft = 'https://raw.githubusercontent.com/microsoft/onnxruntime/v1.22.0/'


def verify(name, data, sha):
    if hashlib.sha256(data).hexdigest() != sha:
        raise ValueError('Invalid download for ' + name)
    return data


def read(name, url, sha):
    if args.cache and (args.cache / name).is_file():
        data = (args.cache / name).read_bytes()
    else:
        print('Downloading', name)
        with urllib.request.urlopen(url, timeout=180) as response:
            data = response.read(32 * 1024 * 1024)
    return verify(name, data, sha)


model = 'kitten_tts_nano_v0_8.onnx'
(out / 'nano-08.onnx').write_bytes(read(model, kitten + model, 'f7b0afcbee92870b32b8e0276d855b954dc25470c9f051b376ac7eee537c76fc'))
pack = read('voices.npz', kitten + 'voices.npz', '8aa7cee235abb0739cb51e6559685f65a4dacd95568833d05699b1633f519b3f')
# Fixed, verified NPY v1 arrays. Retain the rows indexed by allowed text lengths.
with zipfile.ZipFile(io.BytesIO(pack)) as bank:
    for i, pair in enumerate([('bella','jasper'),('luna','bruno'),('rosie','hugo'),('kiki','leo')],2):
        for alias, suffix in zip(pair, 'fm'):
            data = bank.read(f'expr-voice-{i}-{suffix}.npy')
            if len(data) != 409728 or b'(400, 256)' not in data[:128] or b'<f4' not in data[:128]:
                raise ValueError('Unexpected voice array')
            (out / (alias+'.bin')).write_bytes(data[128:128+161*1024])

phones = read('phone.tgz','https://registry.npmjs.org/phonemizer/-/phonemizer-1.2.1.tgz','12f9f3582f8b5d557a0577180d83ff0458a4a5c15b2efb625ee71c3ebbee22e9')
with tarfile.open(fileobj=io.BytesIO(phones),mode='r:gz') as archive:
    (out / 'phonemizer.mjs').write_bytes(archive.extractfile('package/dist/phonemizer.js').read())
    (out / 'Apache-2.0.txt').write_bytes(archive.extractfile('package/LICENSE').read())

runtime = {
    'ort.wasm.min.js':'65e09376df69107e881b5c34d2d37aed333a366b6d941073ec518168e269b87d',
    'ort-wasm-simd-threaded.mjs':'30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8',
    'ort-wasm-simd-threaded.wasm':'71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4',
}
def write_runtime(name, data):
    verify(name, data, runtime[name])
    if name == 'ort.wasm.min.js':
        name = 'ort.mjs'
        data += b'\nexport default ort;\n'
    (out / name).write_bytes(data)

if args.ort:
    for name in runtime:
        folder = args.ort if (args.ort / name).exists() else args.ort / 'package/dist'
        write_runtime(name, (folder / name).read_bytes())
else:
    with urllib.request.urlopen('https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0.tgz', timeout=180) as stream:
        with tarfile.open(fileobj=stream,mode='r|gz') as archive:
            found = set()
            for entry in archive:
                name = entry.name.removeprefix('package/dist/')
                if name in runtime and entry.isfile():
                    write_runtime(name,archive.extractfile(entry).read())
                    found.add(name)
                    if found == set(runtime):
                        break
            if found != set(runtime):
                raise ValueError('Incomplete runtime')
for file, remote, sha in [
    ('ORT-LICENSE.txt','LICENSE','2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c'),
    ('ORT-NOTICES.txt','ThirdPartyNotices.txt','e9e90971a8e75a9a8ac0c6412e29c1202d079998389915aa485f46c816c3b4cc'),
]:
    data = verify(file,(args.ort/file).read_bytes(),sha) if args.ort else read(file,microsoft+remote,sha)
    (out / file).write_bytes(data)
for file in ['VOICE-NOTICES.txt','GPL-3.txt']:
    (out / file).write_bytes((Path(__file__).parent/file).read_bytes())
print('Ready in', out)
