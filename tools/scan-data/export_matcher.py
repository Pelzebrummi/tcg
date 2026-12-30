"""Converts the card matcher of the CardCorpus Scanner to ONNX, the format the app can run.

    python export_matcher.py matcher.safetensors matcher.onnx

matcher.safetensors: models/ of https://huggingface.co/cardcorpus/pokemon-card-scanner (DINOv3 License).
Needs torch, safetensors, numpy and onnxruntime; done with torch 2.x and opset 17.

The network is DINOv3 ViT-S/16 (12 blocks, width 384, 6 heads, 4 register tokens, rotary positions) with a linear layer
to 512 values. Its description calls the result the class token, but the published fingerprints only come out with the
mean of the 196 picture tokens. Input `x`: n x 3 x 224 x 224, RGB with the ImageNet mean and deviation. Output `out0`:
n x 512, each of length 1.
"""

import math
import os
import sys

# Without this onnxruntime reports to Microsoft. It has to be set before the library is loaded.
os.environ["ORT_DISABLE_TELEMETRY"] = "1"

import numpy as np
import onnxruntime
import torch
import torch.nn.functional as F
from safetensors.torch import load_file

BLOCKS, WIDTH, HEADS, GRID, SPECIAL = 12, 384, 6, 14, 5  # SPECIAL: class token and 4 registers


def rotary_positions():
    """Sine and cosine per picture token and value of a head, for the row and the column of the token."""
    size = WIDTH // HEADS // 4
    frequency = 100.0 ** (-torch.arange(size, dtype=torch.float64) / size)
    place = (torch.arange(GRID, dtype=torch.float64) + 0.5) / GRID * 2 - 1
    row, column = torch.meshgrid(place, place, indexing="ij")
    angle = 2 * math.pi * torch.cat([row.reshape(-1, 1) * frequency, column.reshape(-1, 1) * frequency], 1)
    angle = torch.cat([angle, angle], 1)
    return angle.sin().float(), angle.cos().float()


class Matcher(torch.nn.Module):
    def __init__(self, weights):
        super().__init__()
        for name, value in weights.items():
            self.register_buffer(name.replace(".", "_"), value)
        sine, cosine = rotary_positions()
        self.register_buffer("sine", sine)
        self.register_buffer("cosine", cosine)

    def weight(self, name):
        return getattr(self, name.replace(".", "_"))

    def linear(self, x, name):
        return F.linear(x, self.weight(f"{name}.weight"), self.weight(f"{name}.bias"))

    def norm(self, x, name):
        return F.layer_norm(x, (WIDTH,), self.weight(f"{name}.weight"), self.weight(f"{name}.bias"), 1e-5)

    def rotate(self, x):
        special, picture = x[:, :, :SPECIAL], x[:, :, SPECIAL:]
        a, b = picture.chunk(2, -1)
        return torch.cat([special, picture * self.cosine + torch.cat([-b, a], -1) * self.sine], 2)

    def forward(self, x):
        n = x.shape[0]
        embed = "backbone.patch_embed.proj"
        tokens = F.conv2d(x, self.weight(f"{embed}.weight"), self.weight(f"{embed}.bias"), stride=16)
        t = torch.cat(
            [
                self.weight("backbone.cls_token").expand(n, -1, -1),
                self.weight("backbone.reg_token").expand(n, -1, -1),
                tokens.flatten(2).transpose(1, 2),
            ],
            1,
        )
        count = GRID * GRID + SPECIAL
        for i in range(BLOCKS):
            block = f"backbone.blocks.{i}"
            y = self.norm(t, f"{block}.norm1")
            qkv = F.linear(y, self.weight(f"{block}.attn.qkv.weight"))  # the only layer without a bias
            q, k, v = qkv.reshape(n, count, 3, HEADS, WIDTH // HEADS).permute(2, 0, 3, 1, 4).unbind(0)
            attention = self.rotate(q) @ self.rotate(k).transpose(-2, -1) / math.sqrt(WIDTH // HEADS)
            y = (torch.softmax(attention, -1) @ v).transpose(1, 2).reshape(n, count, WIDTH)
            t = t + self.linear(y, f"{block}.attn.proj") * self.weight(f"{block}.gamma_1")
            y = self.norm(t, f"{block}.norm2")
            y = self.linear(F.gelu(self.linear(y, f"{block}.mlp.fc1")), f"{block}.mlp.fc2")
            t = t + y * self.weight(f"{block}.gamma_2")
        t = self.norm(t, "backbone.norm")
        fingerprint = F.linear(t[:, SPECIAL:].mean(1), self.weight("proj.weight"))
        return fingerprint / fingerprint.norm(dim=1, keepdim=True)


def allow_export_without_onnx_package():
    """torch only needs the package `onnx` here to add custom functions, and this network has none."""
    import torch.onnx._internal.torchscript_exporter.onnx_proto_utils as utils

    utils._add_onnxscript_fn = lambda model, _functions: model


def main(source, target):
    matcher = Matcher(load_file(source)).eval()
    sample = torch.randn(5, 3, 224, 224)
    allow_export_without_onnx_package()
    torch.onnx.export(
        matcher,
        (sample,),
        target,
        opset_version=17,
        input_names=["x"],
        output_names=["out0"],
        dynamic_axes={"x": {0: "n"}, "out0": {0: "n"}},
        dynamo=False,
    )
    with torch.inference_mode():
        expected = matcher(sample).numpy()
    session = onnxruntime.InferenceSession(target, providers=["CPUExecutionProvider"])
    got = session.run(None, {"x": sample.numpy()})[0]
    similarity = float(np.sum(expected * got, axis=1).min())
    print(f"lowest similarity between torch and ONNX: {similarity:.6f}")
    if similarity < 0.9999:
        raise SystemExit("The exported model gives other results")


if __name__ == "__main__":
    main(*sys.argv[1:3])
