"""
The answers of altslate small as the Python code on its own card works them out, to check our adapter against them.
That code is run as it stands there. It is written for torch, so small stand-ins give it what ONNX Runtime says.

Usage: python tools/card_answers.py <model folder> <texts.json> <answers.json>
"""

import json
import pathlib
import re
import sys
import types

import numpy as np
import onnxruntime
from tokenizers import Tokenizer

# As on the card.
MOST_PIECES = 192


class Listed(list):
    """A list with the one method of a tensor that the code calls."""

    def tolist(self) -> list:
        return [list(item) if isinstance(item, tuple) else item for item in self]


class Scores:
    def __init__(self, scores: np.ndarray) -> None:
        self.scores = scores

    def argmax(self, _: int) -> Listed:
        return Listed(self.scores.argmax(-1).tolist())


class NoGradient:
    def __enter__(self) -> None:
        pass

    def __exit__(self, *_: object) -> None:
        pass


def code_on_card(card: str) -> str:
    """The function `parse` from the first block of code, without the lines around it that load the model."""
    block = re.search(r"```python\n(.*?)```", card, re.DOTALL)
    if block is None or "def parse(sms):" not in block[1]:
        raise ValueError("the card has another form")
    return block[1][block[1].index("def parse(sms):") : block[1].index('\nparse("')]


def main(folder: pathlib.Path, texts: pathlib.Path, answers: pathlib.Path) -> None:
    config = json.loads((folder / "config.json").read_text(encoding="utf-8"))
    tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
    tokenizer.enable_truncation(MOST_PIECES)
    session = onnxruntime.InferenceSession(str(folder / "onnx" / "model.onnx"))

    class Model:
        config = types.SimpleNamespace(id2label={})

        def __call__(self, **inputs: np.ndarray) -> types.SimpleNamespace:
            return types.SimpleNamespace(logits=[Scores(session.run(["logits"], inputs)[0][0])])

    Model.config.id2label = {int(number): name for number, name in config["id2label"].items()}

    def tok(sms: str, **_: object) -> dict:
        pieces = tokenizer.encode(sms)
        ids = np.array([pieces.ids], np.int64)
        return {
            "input_ids": ids,
            "attention_mask": np.ones_like(ids),
            "offset_mapping": [Listed(pieces.offsets)],
        }

    names: dict = {
        "tok": tok,
        "model": Model(),
        "torch": types.SimpleNamespace(no_grad=NoGradient),
    }
    exec(code_on_card((folder / "README.md").read_text(encoding="utf-8")), names)
    read = [names["parse"](text) for text in json.loads(texts.read_text(encoding="utf-8"))]
    answers.write_text(json.dumps(read, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main(*map(pathlib.Path, sys.argv[1:]))
