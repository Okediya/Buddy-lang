import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np
import torch
from train_nano_gpu import Nano, read_stream, tensors

ROOT = Path(__file__).resolve().parents[1]


class NanoGpuTests(unittest.TestCase):
    def test_parameter_layout_and_causality(self):
        torch.manual_seed(9)
        model = Nano(24, 3, 2, 260, 2048)
        raw = model.flat()
        copy = Nano(24, 3, 2, 260, 2048)
        copy.load_flat(raw)
        self.assertTrue(np.array_equal(raw, copy.flat()))
        ids = torch.tensor([[1, 21, 2, 31, 3, 0, 0], [1, 21, 2, 31, 4, 5, 6]])
        logits = copy(ids)
        torch.testing.assert_close(logits[0,:4], logits[1,:4], atol=1e-5, rtol=1e-5)

    def test_native_stream_and_browser_export(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            js = """
import fs from 'node:fs'
import { trainingInput } from './bin/train-network.js'
import { quantize } from './src/chat/quantize.js'
const dir = process.argv[1]
const source = 'network "Tiny" tokens 40\\nembedding 260 24\\ntransformer 3 1\\nlinear 260\\n'
for (const [name,data] of Object.entries({
  chat: {train:[['hi','Hello','why','yes'],['hey','Hello']],valid:[['hello','Hello']]},
  text: {objective:'causal-text',train:['A bright day.','The cat ran.'],valid:['Rain is falling.']}
})) {
  data.training={batch:64,epochs:2,rate:.003,seed:19,bits:8}
  const { meta } = trainingInput(source,data)
  const weights = Float32Array.from({length:meta.parameters},(_,i)=>Math.sin(i*.37)*.05)
  const model = {...meta,weights:quantize(weights,8)}
  const input = trainingInput(source,data,{initialModel:model,initialWeights:weights})
  fs.writeFileSync(dir+'/'+name+'.bin',input.bytes)
  fs.writeFileSync(dir+'/'+name+'.json',JSON.stringify(input.meta))
}
"""
            subprocess.run(["node","--input-type=module","-e",js,str(base)],cwd=ROOT,check=True)
            for name, expected in (("chat",5.52558279),("text",5.86770630)):
                config, train, valid, flat = read_stream(base/f"{name}.bin")
                model = Nano(*config[:5])
                model.load_flat(flat)
                self.assertTrue(np.array_equal(flat,model.flat()))
                x,y = tensors(valid,torch.device("cpu"))
                loss = torch.nn.functional.cross_entropy(model(x,y),y[y>=0]).item()
                self.assertAlmostEqual(loss,expected,places=5)
                raw = base/f"{name}.f32"
                flat.tofile(raw)
                metrics = base/f"{name}.metrics"
                metrics.write_text(json.dumps({"best":loss,"history":[]}))
                out=base/f"{name}.model.json"
                subprocess.run(["node","scripts/nano-gpu-export.mjs",str(base/f"{name}.json"),str(raw),str(metrics),str(out)],cwd=ROOT,check=True)
                result=subprocess.check_output(["node","bin/buddy.js","ask",str(out),"hi"],cwd=ROOT,text=True)
                self.assertIn("text",json.loads(result))


if __name__ == "__main__":
    unittest.main()
