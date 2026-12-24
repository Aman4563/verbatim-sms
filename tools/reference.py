"""
What the package `tokenizers` and the code on an author's page make of a text, to check our adapters against them. No
model runs here. scripts/check-pieces.ts says what to do and compares the answers.

Usage: python tools/reference.py <tasks.json> <answers.json>
  Each task names one of the functions in TASKS and what it takes. The answers come in the same order.
"""

import copy
import json
import pathlib
import re
import sys
import types

from tokenizers import Tokenizer

import shrink_tagger
from card_answers import Listed, NoGradient, code_on_card

# How the author of IndicFin-Edge v2 splits a text into words, for training as well as for reading. This is the pattern
# of the demo page (MIT), read as Python reads it, where \d is a digit of any script.
WORD = re.compile(
    r"[A-Za-z0-9._-]+@[A-Za-z0-9.-]+"
    r"|\d+(?:,\d+)*(?:\.\d+)?"
    r"|[\u0900-\u0963\u0966-\u097F]+"
    r"|[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*"
    r"|\S"
)


def opened(tokenizer: str, length: int | None = None) -> Tokenizer:
    """The author's own file. Nothing is filled up, so that only real pieces are compared."""
    file = Tokenizer.from_file(tokenizer)
    file.no_padding()
    if length is None:
        file.no_truncation()
    else:
        file.enable_truncation(length)
    return file


def pieces(tokenizer: str, length: int, texts: list[str]) -> list:
    """The pieces of whole texts, each with its place."""
    file = opened(tokenizer, length)
    return [[found.ids, found.offsets] for found in map(file.encode, texts)]


def words(tokenizer: str, length: int, texts: list[str]) -> list:
    """The words of each text, their pieces, and the word of each piece. A text without a word is one empty piece."""
    file = opened(tokenizer, length)
    answers = []
    for text in texts:
        own = WORD.findall(text)
        found = file.encode(own or ["[PAD]"], is_pretokenized=True)
        answers.append([own, found.ids, found.word_ids])
    return answers


def excerpt(tokenizer: str, texts: list[str]) -> dict[str, int]:
    """The part of the vocabulary that can matter for these texts: every piece that stands anywhere in them."""
    file = opened(tokenizer)
    vocabulary = file.get_vocab()
    kept = {"[PAD]", "[UNK]", "[CLS]", "[SEP]"}
    for word in {word for text in texts for word in WORD.findall(text)}:
        for part, _ in file.pre_tokenizer.pre_tokenize_str(file.normalizer.normalize_str(word)):
            for start in range(len(part)):
                for end in range(start + 1, len(part) + 1):
                    kept.add(("##" if start > 0 else "") + part[start:end])
    return dict(sorted(((piece, vocabulary[piece]) for piece in kept & vocabulary.keys()), key=lambda one: one[1]))


def decoding(folder: str, cases: list[dict]) -> list[dict]:
    """What the Python code on the card of altslate small makes of made-up labels."""
    config = json.loads((pathlib.Path(folder) / "config.json").read_text(encoding="utf-8"))
    given: dict = {}

    class Labels:
        def argmax(self, _: int) -> Listed:
            return Listed(given["labels"])

    def model(**_: object) -> types.SimpleNamespace:
        return types.SimpleNamespace(logits=[Labels()])

    model.config = types.SimpleNamespace(id2label={int(n): name for n, name in config["id2label"].items()})
    names = {
        "tok": lambda _, **__: {"offset_mapping": [Listed(map(tuple, given["offsets"]))]},
        "model": model,
        "torch": types.SimpleNamespace(no_grad=NoGradient),
    }
    exec(code_on_card((pathlib.Path(folder) / "README.md").read_text(encoding="utf-8")), names)
    answers = []
    for case in cases:
        given.update(case)
        answers.append(names["parse"](case["text"]))
    return answers


def shares(tokenizer: str, texts: list[str]) -> list[dict[str, int]]:
    """
    How many of the original's pieces come out unchanged, for the two ways to cut its vocabulary to 32,000 pieces that
    docs/method.md compares: with the single characters of four kinds, and with all of them.
    """
    original = json.loads(pathlib.Path(tokenizer).read_text(encoding="utf-8"))
    every = copy.deepcopy(original)
    # A fixed piece always stays. The merges are of the four kinds either way.
    every["added_tokens"] += [
        {"id": number, "content": piece}
        for piece, number in original["model"]["vocab"].items()
        if len(piece) == 1 and not shrink_tagger.is_kept(piece)
    ]
    whole = Tokenizer.from_str(json.dumps(original))
    answers = []
    for source in (original, every):
        small, _ = shrink_tagger.cut_tokenizer(source, 32_000)
        small["added_tokens"] = small["added_tokens"][: len(original["added_tokens"])]
        part = Tokenizer.from_str(json.dumps(small))
        same = of = 0
        for text in texts:
            before, after = ({*zip(cut.tokens, cut.offsets)} for cut in (whole.encode(text), part.encode(text)))
            same += len(before & after)
            of += len(before)
        answers.append({"same": same, "of": of})
    return answers


TASKS = {"pieces": pieces, "words": words, "excerpt": excerpt, "decoding": decoding, "shares": shares}


def main(tasks: pathlib.Path, answers: pathlib.Path) -> None:
    wanted = json.loads(tasks.read_text(encoding="utf-8"))
    done = [TASKS[task.pop("do")](**task) for task in wanted]
    answers.write_text(json.dumps(done, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main(*map(pathlib.Path, sys.argv[1:]))
