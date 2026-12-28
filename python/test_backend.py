import json
import unittest
import torch
import buddy_torch as b

torch.set_num_threads(1)


def source(name):
    return (b.ROOT / "examples/ml" / (name+".buddy")).read_text()


class BackendTests(unittest.TestCase):
    def test_dense_interop(self):
        artifact = b._buddy("train", source("xor"))
        network = b.from_dense(json.dumps(artifact), device="cpu")
        result = b._buddy("run", source("xor"))
        for row in result["predictions"]:
            values = network(torch.tensor(row["x"], dtype=torch.float64))
            torch.testing.assert_close(values, torch.tensor(row["probabilities"], dtype=torch.float64))
        artifact["layers"][0]["weights"].pop()
        with self.assertRaises(ValueError):
            b.from_dense(json.dumps(artifact))

    def test_cnn(self):
        model = b.build(source("digits"))
        x = torch.zeros(12, 1, 8, 8)
        x[::2, :, 2] = 1
        x[1::2, :, :, 3] = 1
        y = torch.arange(len(x)) % 2
        h = b.fit(model, x, y, epochs=20, rate=.03)
        self.assertLess(h[-1], h[0]/10)
        predictions = torch.cat(list(b.infer(b.optimize(model), x.split(4))))
        self.assertTrue(torch.equal(predictions.argmax(1), y))

    def test_causal_and_adapters(self):
        x, y = b.byte_pairs([b"buddy"*13]*3)
        for mode in ["full", "lora", "qlora"]:
            model = b.build(source("tokens"), device="cpu")
            torch.testing.assert_close(model(x)[:, :4], model(x[:, :4]), atol=1e-5, rtol=1e-5)
            h = b.finetune(model, x, y, mode=mode, task="tokens", epochs=6, rate=.01)
            self.assertLess(h[-1], h[0])
            if mode != "full":
                self.assertFalse(model[0].embedding.weight.requires_grad)
            if mode == "qlora":
                self.assertEqual(model[-1].packed.dtype, torch.uint8)
            self.assertEqual(len(b.generate(model, b"b", 8)), 8)

    def test_groups(self):
        x = torch.tensor([[0., 0.], [.1, 0.], [10., 10.], [10., 11.]])
        _, ids = b.kmeans(x, 2)
        self.assertEqual(ids[0], ids[1])
        self.assertEqual(ids[2], ids[3])
        self.assertNotEqual(ids[1], ids[2])

    def test_policy(self):
        class RewardRight:
            def reset(self):
                return [1., 0.]

            def step(self, action):
                return self.reset(), 1 if action == 1 else -1, True

        policy = b.build(source("policy"), device="cpu")
        totals = b.reinforce(policy, RewardRight())
        self.assertGreater(sum(totals[-20:]), 14)

if __name__ == "__main__":
    unittest.main()
