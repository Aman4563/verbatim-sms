"""
Makes a smaller copy of altslate small that a page could load: fewer pieces, and weights in 8 bits. Nothing is trained.

Usage: python shrink_tagger.py <in> <out> [--max-tokens 32000]
  <in>   the model's own files: onnx/model.onnx, tokenizer.json, config.json and tokenizer_config.json
  <out>  a folder for the changed copy, with its licence, its credit and size.json

Which pieces stay was decided before any model ran, and docs/method.md says why:
1. All fixed pieces such as <bos> and line breaks, and all byte pieces.
2. Single characters: Latin, Devanagari, digits and symbols. Other scripts go through their bytes.
3. The earliest merges made of those characters alone, up to --max-tokens.
A merge stays only if both its parts and its result do.
"""

import argparse
import copy
import hashlib
import json
import pathlib
import re
import shutil
import unicodedata

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

LICENCE = pathlib.Path(__file__).resolve().parent.parent / "LICENSE"
SOURCE = "https://huggingface.co/altslate/indian-sms-transaction-parser-small"
BYTE = re.compile(r"<0x[0-9A-F]{2}>")
# Hindi text uses both to say how two letters are written together.
JOINERS = "\u200c\u200d"
# The tokenizer has a piece for every byte but the tab, which has one as a character.
TAB = "\t"
BLOCK = 128


def is_kept(char: str) -> bool:
    """Latin, Devanagari, a digit, or a symbol: punctuation, symbols, spaces, the tab and the two joiners."""
    name = unicodedata.name(char, "")
    return (
        name.startswith(("LATIN ", "DEVANAGARI "))
        or char in "0123456789"
        or unicodedata.category(char)[0] in "PSZ"
        or char in JOINERS + TAB
    )


def check_form(tokenizer: dict) -> None:
    model = tokenizer["model"]
    if model["type"] != "BPE" or not model["byte_fallback"]:
        raise ValueError("the tokenizer has another form than expected")
    for byte in range(256):
        name = f"<0x{byte:02X}>"
        if name not in model["vocab"] and not (byte == ord(TAB) and TAB in model["vocab"]):
            raise ValueError(f"the tokenizer has no piece for the byte {name[1:-1]}")


def cut_tokenizer(tokenizer: dict, max_tokens: int) -> tuple[dict, list[int]]:
    """The tokenizer with at most `max_tokens` pieces, and for each of them its number in the original."""
    check_form(tokenizer)
    vocab, merges = tokenizer["model"]["vocab"], tokenizer["model"]["merges"]
    fixed = {token["content"] for token in tokenizer["added_tokens"]}
    kept = {
        piece
        for piece in vocab
        if piece in fixed or BYTE.fullmatch(piece) or (len(piece) == 1 and is_kept(piece))
    }
    if len(kept) > max_tokens:
        raise ValueError(f"{len(kept)} pieces always stay, which is more than {max_tokens}")
    # In the order of the tokenizer, which is the order in which it joins them.
    parts = [tuple(merge.split(" ")) for merge in merges]
    for left, right in parts:
        if len(kept) == max_tokens:
            break
        if left in kept and right in kept and all(map(is_kept, left + right)):
            kept.add(left + right)

    old = sorted(vocab[piece] for piece in kept)
    new = {number: place for place, number in enumerate(old)}
    small = copy.deepcopy(tokenizer)
    small["model"]["vocab"] = {
        piece: new[number]
        for piece, number in sorted(vocab.items(), key=lambda item: item[1])
        if piece in kept
    }
    small["model"]["merges"] = [
        merge
        for merge, (left, right) in zip(merges, parts, strict=True)
        if {left, right, left + right} <= kept
    ]
    for token in small["added_tokens"]:
        token["id"] = new[token["id"]]
    for mark in small["post_processor"]["special_tokens"].values():
        mark["ids"] = [new[number] for number in mark["ids"]]
    return small, old


def in_8_bits(weights: np.ndarray, axis: int) -> tuple[np.ndarray, np.ndarray]:
    """Whole numbers from -127 to 127, and the scale that makes them the weights again."""
    scale = np.abs(weights).max(axis=axis, keepdims=True) / 127
    scale[scale == 0] = 1
    return np.rint(weights / scale).astype(np.int8), scale.astype(np.float32)


def shrink_model(model: onnx.ModelProto, rows: list[int]) -> onnx.ModelProto:
    """Only the given rows of the table of pieces, and all large weights in 8 bits. The rest stays as it is."""
    model = copy.deepcopy(model)
    graph = model.graph
    weights = {tensor.name: tensor for tensor in graph.initializer}
    tables = [n for n in graph.node if n.op_type == "Gather" and n.input[1] == "input_ids"]
    if len(tables) != 1 or tables[0].input[0] not in weights:
        raise ValueError("the model has no embedding that is looked up by input_ids")
    table = numpy_helper.to_array(weights[tables[0].input[0]])
    if max(rows) >= len(table):
        raise ValueError("the embedding has fewer rows than the tokenizer has pieces")

    nodes, small = [], []

    def add(name: str, array: np.ndarray) -> str:
        small.append(numpy_helper.from_array(array, name))
        return name

    for node in graph.node:
        if node is tables[0] or node == tables[0]:
            name = node.input[0]
            numbers, scale = in_8_bits(table[rows], axis=1)
            nodes += [
                helper.make_node(
                    "Gather", [add(f"{name}_int8", numbers), "input_ids"], [f"{name}_row"]
                ),
                helper.make_node("Cast", [f"{name}_row"], [f"{name}_float"], to=TensorProto.FLOAT),
                helper.make_node(
                    "Gather", [add(f"{name}_scale", scale), "input_ids"], [f"{name}_factor"]
                ),
                helper.make_node(
                    "Mul", [f"{name}_float", f"{name}_factor"], node.output, name=node.name
                ),
            ]
        elif node.op_type == "MatMul" and node.input[1] in weights:
            name = node.input[1]
            matrix = numpy_helper.to_array(weights[name])
            width, height = matrix.shape
            # One scale for every 128 weights that are added up together.
            filled = np.pad(matrix.T, ((0, 0), (0, -width % BLOCK))).reshape(height, -1, BLOCK)
            numbers, scale = in_8_bits(filled, axis=2)
            # This operator stores them from 0 to 255, with 128 for 0.
            stored = (numbers.astype(np.int16) + 128).astype(np.uint8)
            nodes.append(
                helper.make_node(
                    "MatMulNBits",
                    [node.input[0], add(f"{name}_int8", stored), add(f"{name}_scale", scale.ravel())],
                    node.output,
                    name=node.name,
                    domain="com.microsoft",
                    K=width,
                    N=height,
                    bits=8,
                    block_size=BLOCK,
                )
            )
        else:
            nodes.append(node)

    used = {name for node in nodes for name in node.input}
    small += [tensor for tensor in graph.initializer if tensor.name in used]
    del graph.node[:], graph.initializer[:], graph.value_info[:]
    graph.node.extend(nodes)
    # A weight that two layers share is stored once.
    graph.initializer.extend({tensor.name: tensor for tensor in small}.values())
    if all(opset.domain != "com.microsoft" for opset in model.opset_import):
        model.opset_import.append(helper.make_opsetid("com.microsoft", 1))
    model.doc_string = (
        f"Changed copy of {SOURCE} (Apache-2.0): fewer pieces, and weights in 8 bits. "
        "Not made by the author of the original."
    )
    return model


def readme(size: dict) -> str:
    before, after = size["original"], size["shrunk"]
    return f"""# altslate small, shrunk: a changed copy

This is a changed copy of [altslate/indian-sms-transaction-parser-small]({SOURCE}). The author of the original didn't
make this copy, and mistakes in it may be ours.

What we changed, with `tools/shrink_tagger.py` of the verbatim-sms project:

- `model_int8.onnx`, from `onnx/model.onnx`: the weights are rounded to 8 bits, and the table of pieces has only the rows
  of the pieces that stayed. It has {after["modelBytes"]:,} bytes instead of {before["modelBytes"]:,}.
- `tokenizer.json`: {after["pieces"]:,} of {before["pieces"]:,} pieces, and {after["merges"]:,} of {before["merges"]:,} merges. Latin and
  Devanagari letters, digits and symbols stayed. Other scripts are read byte by byte, and nobody chose the pieces with them
  in mind.
- `config.json`: the number of pieces.

Nothing was trained.

Licence: Apache-2.0, like the original. The text is in `LICENSE`.
Credit: altslate, for the original. It was fine-tuned from
[jhu-clsp/mmBERT-small](https://huggingface.co/jhu-clsp/mmBERT-small) (MIT).
"""


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Make a smaller copy of altslate small.")
    parser.add_argument("source", type=pathlib.Path, metavar="in")
    parser.add_argument("out", type=pathlib.Path)
    parser.add_argument("--max-tokens", type=int, default=32000)
    options = parser.parse_args(arguments)
    source, out = options.source, options.out

    before = json.loads((source / "tokenizer.json").read_text(encoding="utf-8"))
    after, rows = cut_tokenizer(before, options.max_tokens)
    model = shrink_model(onnx.load(source / "onnx" / "model.onnx"), rows)
    onnx.checker.check_model(model)
    config = json.loads((source / "config.json").read_text(encoding="utf-8"))
    config["vocab_size"] = len(rows)

    out.mkdir(parents=True, exist_ok=True)
    (out / "model_int8.onnx").write_bytes(model.SerializeToString(deterministic=True))
    text = json.dumps(after, ensure_ascii=False, separators=(",", ":"))
    (out / "tokenizer.json").write_text(text, encoding="utf-8")
    (out / "config.json").write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
    shutil.copyfile(source / "tokenizer_config.json", out / "tokenizer_config.json")
    shutil.copyfile(LICENCE, out / "LICENSE")

    def measure(model_file: pathlib.Path, tokenizer_file: pathlib.Path, tokenizer: dict) -> dict:
        return {
            "modelBytes": model_file.stat().st_size,
            "tokenizerBytes": tokenizer_file.stat().st_size,
            "pieces": len(tokenizer["model"]["vocab"]),
            "merges": len(tokenizer["model"]["merges"]),
        }

    size = {
        "original": measure(source / "onnx" / "model.onnx", source / "tokenizer.json", before),
        "shrunk": measure(out / "model_int8.onnx", out / "tokenizer.json", after),
        # As data/models.lock.json pins them.
        "files": [
            {"path": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
            for name in ("model_int8.onnx", "tokenizer.json", "config.json")
            for data in [(out / name).read_bytes()]
        ],
    }
    (out / "size.json").write_text(json.dumps(size, indent=2) + "\n", encoding="utf-8")
    (out / "README.md").write_text(readme(size), encoding="utf-8")
    print(json.dumps(size, indent=2))


if __name__ == "__main__":
    main()
