"""The shrinking, on a made-up model and tokenizer in the form of the real ones. No download is needed."""

import copy
import hashlib
import json
import pathlib

import numpy as np
import onnx
import onnxruntime
import pytest
from onnx import TensorProto, helper, numpy_helper
from tokenizers import Tokenizer

import shrink_tagger as shrink

SPACE, NON_JOINER, JOINER = "\u2581", "\u200c", "\u200d"
SPECIAL = ["<pad>", "<eos>", "<bos>", "<unk>", "<unused0>", "\n", "\n\n", SPACE * 2]
# As in the real one, the tab has no byte piece, only a piece as a character.
BYTES = [f"<0x{byte:02X}>" for byte in range(256) if byte != 9]
HINDI = "\u0915\u0916\u0924\u0930\u0947\u094d\u093e\u0902\u0964\u0966\u0967\u096b"
ONE_PIECE = [*"0123456789", "\u20b9", *HINDI, NON_JOINER, JOINER]
KEPT_CHARS = [SPACE, "\t", *"RsINabdeit.,:/-@", *ONE_PIECE, "\u00e9", "\U0001f389"]
TAMIL, CHINESE, ARABIC = "\u0ba4\u0bae\u0bbf\u0bb4\u0bcd", "\u8d26\u6237", "\u0645"
CUT_CHARS = [*TAMIL, *CHINESE, ARABIC, "\u0be7", "\u0301"]
MERGES = [
    "\n \n",
    "R s",
    f"{CHINESE[0]} {CHINESE[1]}",
    f"{SPACE} Rs",
    f"{TAMIL[0]} {TAMIL[1]}",
    f"R {TAMIL[0]}",
    "d e",
    "b i",
    f"{HINDI[0]} {HINDI[5]}",
    "bi t",
    "de bit",
    f"{SPACE} de",
    f"{SPACE}de bit",
    f"{SPACE} debit",
    "0 0",
    "00 0",
]


def made_up_tokenizer():
    pieces = [*SPECIAL, *BYTES]
    pieces += [m.replace(" ", "") for m in MERGES if m.replace(" ", "") not in pieces]
    pieces += [*KEPT_CHARS, *CUT_CHARS]
    # Two merges lead to the same piece.
    vocab = {piece: number for number, piece in enumerate(dict.fromkeys(pieces))}
    template = [
        {"SpecialToken": {"id": "<bos>", "type_id": 0}},
        {"Sequence": {"id": "A", "type_id": 0}},
        {"SpecialToken": {"id": "<eos>", "type_id": 0}},
    ]
    plain = dict.fromkeys(["single_word", "lstrip", "rstrip", "normalized"], False)
    return {
        "version": "1.0",
        "truncation": None,
        "padding": None,
        "added_tokens": [
            {"id": vocab[piece], "content": piece, **plain, "special": piece[0] == "<"}
            for piece in SPECIAL
        ],
        "normalizer": {"type": "Replace", "pattern": {"String": " "}, "content": SPACE},
        "pre_tokenizer": {"type": "Metaspace", "replacement": SPACE, "add_prefix_space": True},
        "post_processor": {
            "type": "TemplateProcessing",
            "single": template,
            "pair": [*template, {"Sequence": {"id": "B", "type_id": 0}}],
            "special_tokens": {
                name: {"id": name, "ids": [vocab[name]], "tokens": [name]}
                for name in ("<bos>", "<eos>")
            },
        },
        "decoder": {
            "type": "Sequence",
            "decoders": [
                {"type": "Replace", "pattern": {"String": SPACE}, "content": " "},
                {"type": "ByteFallback"},
                {"type": "Fuse"},
            ],
        },
        "model": {
            "type": "BPE",
            "dropout": None,
            "unk_token": "<unk>",
            "continuing_subword_prefix": None,
            "end_of_word_suffix": None,
            "fuse_unk": True,
            "byte_fallback": True,
            "ignore_merges": False,
            "vocab": vocab,
            "merges": MERGES,
        },
    }


ORIGINAL = made_up_tokenizer()
VOCAB = ORIGINAL["model"]["vocab"]
ALWAYS = len(SPECIAL) + len(BYTES) + len(KEPT_CHARS)


def load(tokenizer):
    return Tokenizer.from_str(json.dumps(tokenizer))


@pytest.fixture(params=[ALWAYS, ALWAYS + 4, 32000], ids=["no merges", "four merges", "all merges"])
def cut(request):
    return shrink.cut_tokenizer(ORIGINAL, request.param)


@pytest.mark.parametrize(
    "text",
    [
        "Rs 500.00 debit",
        f"{TAMIL} Rs 500",
        f"{CHINESE}{CHINESE} 5",
        "\U0001f389 Rs 5\U0001f389",
        # A family and a flag, neither of which has a piece, joined by a joiner.
        "\U0001f468\u200d\U0001f469 \U0001f1ee\U0001f1f3",
        f"{HINDI} {HINDI[0]}{HINDI[5]}{JOINER} {HINDI[0]}{HINDI[5]}{NON_JOINER}",
        f"e\u0301\u00e9 {ARABIC} \u0be7\u00bd",
        "a\tb\r",
        "\x00\x7f",
        "  two  spaces  ",
    ],
)
def test_text_in_any_script_comes_back(cut, text):
    small, before = load(cut[0]), load(ORIGINAL)
    # The tokenizer itself puts a space in front of a text that has none there.
    spaced = text if text.startswith(" ") else f" {text}"
    assert small.decode(small.encode(text).ids) == spaced == before.decode(before.encode(text).ids)
    assert "<unk>" not in small.encode(text).tokens


def test_a_text_with_line_breaks_comes_back_as_with_the_original(cut):
    text = f"Rs 5\n\n{TAMIL}\ndebit"
    before, after = load(ORIGINAL), load(cut[0])
    assert after.decode(after.encode(text).ids) == before.decode(before.encode(text).ids)


@pytest.mark.parametrize("char", ONE_PIECE, ids=lambda char: f"U+{ord(char):04X}")
def test_digits_the_rupee_sign_devanagari_and_joiners_stay_one_piece(cut, char):
    assert load(cut[0]).encode(char).tokens == ["<bos>", SPACE, char, "<eos>"]


def test_other_scripts_go_through_their_bytes(cut):
    vocab = cut[0]["model"]["vocab"]
    assert not set(CUT_CHARS) & set(vocab)
    # Also not as a part of a longer piece.
    assert all(shrink.is_kept(char) for piece in vocab if piece not in SPECIAL for char in piece)
    tokens = load(cut[0]).encode(TAMIL[0]).tokens
    assert tokens == ["<bos>", SPACE, "<0xE0>", "<0xAE>", "<0xA4>", "<eos>"]


def test_kept_merges_are_closed(cut):
    vocab, merges = cut[0]["model"]["vocab"], cut[0]["model"]["merges"]
    for merge in merges:
        left, right = merge.split(" ")
        assert {left, right, left + right} <= set(vocab)
    # And none is missing that could stay, in the old order.
    could = [m for m in MERGES if {*m.split(" "), m.replace(" ", "")} <= set(vocab)]
    assert merges == could


def test_special_and_byte_pieces_stay(cut):
    assert {*SPECIAL, *BYTES, "\t"} <= set(cut[0]["model"]["vocab"])


def test_the_earliest_merges_stay():
    small, _ = shrink.cut_tokenizer(ORIGINAL, ALWAYS + 4)
    longer = [p for p in small["model"]["vocab"] if p not in SPECIAL + BYTES and len(p) > 1]
    # The two with other scripts are passed over.
    assert sorted(longer) == sorted(["Rs", f"{SPACE}Rs", "de", "bi"])
    assert len(small["model"]["vocab"]) == ALWAYS + 4


def test_numbers_follow_the_old_order_without_a_gap(cut):
    small, rows = cut
    vocab = small["model"]["vocab"]
    assert sorted(vocab.values()) == list(range(len(vocab)))
    assert rows == sorted(rows)
    assert all(rows[number] == VOCAB[piece] for piece, number in vocab.items())
    assert all(token["id"] == vocab[token["content"]] for token in small["added_tokens"])
    for name, mark in small["post_processor"]["special_tokens"].items():
        assert mark["ids"] == [vocab[name]]


def test_the_original_is_left_alone():
    before = copy.deepcopy(ORIGINAL)
    shrink.cut_tokenizer(ORIGINAL, ALWAYS)
    assert before == ORIGINAL


def test_what_cannot_be_cut_is_refused():
    with pytest.raises(ValueError, match="always stay"):
        shrink.cut_tokenizer(ORIGINAL, ALWAYS - 1)
    for change in ({"byte_fallback": False}, {"type": "WordPiece"}):
        other = {**ORIGINAL, "model": {**ORIGINAL["model"], **change}}
        with pytest.raises(ValueError, match="another form"):
            shrink.cut_tokenizer(other, 32000)
    without = {piece: number for piece, number in VOCAB.items() if piece != "<0xE0>"}
    with pytest.raises(ValueError, match="0xE0"):
        shrink.cut_tokenizer({**ORIGINAL, "model": {**ORIGINAL["model"], "vocab": without}}, 32000)


WIDTH, LABELS = 48, 3


def made_up_model():
    """Two inputs, an embedding, a layer whose width is no multiple of a block, a product of two results, a head."""
    random = np.random.default_rng(3)
    weights = {
        "table": random.normal(0, 0.05, (len(VOCAB), WIDTH)),
        "layer": random.normal(0, 0.1, (WIDTH, 200)),
        "head": random.normal(0, 0.1, (200, LABELS)),
        "bias": random.normal(0, 0.1, (LABELS,)),
    }
    nodes = [
        helper.make_node("Gather", ["table", "input_ids"], ["x"], name="embed"),
        helper.make_node("MatMul", ["x", "layer"], ["wide"], name="layer"),
        helper.make_node("Transpose", ["wide"], ["turned"], perm=[0, 2, 1]),
        helper.make_node("MatMul", ["wide", "turned"], ["score"], name="two results"),
        helper.make_node("Softmax", ["score"], ["share"], axis=-1),
        helper.make_node("MatMul", ["share", "wide"], ["mixed"], name="two results again"),
        helper.make_node("MatMul", ["mixed", "head"], ["raw"], name="head"),
        helper.make_node("Add", ["raw", "bias"], ["biased"]),
        helper.make_node("Cast", ["attention_mask"], ["mask"], to=TensorProto.FLOAT),
        helper.make_node("Unsqueeze", ["mask", "last"], ["mask3"]),
        helper.make_node("Mul", ["biased", "mask3"], ["logits"]),
    ]
    inputs = [
        helper.make_tensor_value_info(name, TensorProto.INT64, ["batch", "length"])
        for name in ("input_ids", "attention_mask")
    ]
    logits = helper.make_tensor_value_info("logits", TensorProto.FLOAT, ["batch", "length", LABELS])
    tensors = [numpy_helper.from_array(w.astype(np.float32), n) for n, w in weights.items()]
    tensors.append(numpy_helper.from_array(np.array([2], np.int64), "last"))
    graph = helper.make_graph(nodes, "tagger", inputs, [logits], tensors)
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
    model.ir_version = 8
    return model


def answer(model, ids):
    session = onnxruntime.InferenceSession(model.SerializeToString())
    ids = np.array([ids], np.int64)
    return session.run(None, {"input_ids": ids, "attention_mask": np.ones_like(ids)})[0][0]


def test_the_small_model_answers_like_the_original():
    model = made_up_model()
    small, rows = shrink.cut_tokenizer(ORIGINAL, ALWAYS + 4)
    changed = shrink.shrink_model(model, rows)
    new = list(range(len(rows)))
    before, after = answer(model, rows), answer(changed, new)
    assert after.shape == (len(rows), LABELS)
    assert np.abs(after - before).mean() < 0.02 * np.abs(before).mean()
    # Each weight is there once, in 8 bits. Only the scales and the bias are left as they were.
    kinds = {t.name: t.data_type for t in changed.graph.initializer if np.prod(t.dims) > 600}
    assert set(kinds.values()) <= {TensorProto.INT8, TensorProto.UINT8}
    assert len(kinds) == 3
    onnx.checker.check_model(changed)


def test_a_model_without_the_table_is_refused():
    model = made_up_model()
    model.graph.node[0].input[1] = "other"
    with pytest.raises(ValueError, match="embedding"):
        shrink.shrink_model(model, [0, 1])
    with pytest.raises(ValueError, match="embedding"):
        shrink.shrink_model(made_up_model(), [0, len(VOCAB)])


@pytest.fixture
def source(tmp_path):
    folder = tmp_path / "in"
    (folder / "onnx").mkdir(parents=True)
    onnx.save(made_up_model(), folder / "onnx" / "model.onnx")
    (folder / "tokenizer.json").write_text(json.dumps(ORIGINAL), encoding="utf-8")
    config = {"vocab_size": len(VOCAB), "id2label": {"0": "O"}}
    (folder / "config.json").write_text(json.dumps(config), encoding="utf-8")
    (folder / "tokenizer_config.json").write_text('{"model_max_length": 8192}', encoding="utf-8")
    return folder


def files(folder: pathlib.Path):
    return {path.name: path.read_bytes() for path in sorted(folder.iterdir())}


def test_the_whole_way(source, tmp_path, capsys):
    out = tmp_path / "out"
    limit = ALWAYS + 4
    shrink.main([str(source), str(out), "--max-tokens", str(limit)])
    made = files(out)
    assert set(made) == {
        "LICENSE",
        "README.md",
        "config.json",
        "model_int8.onnx",
        "size.json",
        "tokenizer.json",
        "tokenizer_config.json",
    }
    size = json.loads(made["size.json"])
    assert size["original"] == {
        "modelBytes": (source / "onnx" / "model.onnx").stat().st_size,
        "tokenizerBytes": (source / "tokenizer.json").stat().st_size,
        "pieces": len(VOCAB),
        "merges": len(MERGES),
    }
    small = json.loads(made["tokenizer.json"])
    assert size["shrunk"] == {
        "modelBytes": len(made["model_int8.onnx"]),
        "tokenizerBytes": len(made["tokenizer.json"]),
        "pieces": limit,
        "merges": len(small["model"]["merges"]),
    }
    # What data/models.lock.json pins, so that every machine must make the same copy.
    assert size["files"] == [
        {"path": name, "bytes": len(made[name]), "sha256": hashlib.sha256(made[name]).hexdigest()}
        for name in ("model_int8.onnx", "tokenizer.json", "config.json")
    ]
    assert json.loads(made["config.json"])["vocab_size"] == limit
    assert str(size["shrunk"]["modelBytes"]) in capsys.readouterr().out
    # The licence asks for its text, the credit, and a clear note in what was changed.
    readme = made["README.md"].decode("utf-8")
    for part in ("changed copy", "altslate/indian-sms-transaction-parser-small", "Apache-2.0"):
        assert part in readme
    assert "Apache License" in made["LICENSE"].decode("utf-8")
    model = onnx.load_from_string(made["model_int8.onnx"])
    assert "changed" in model.doc_string.lower()
    # The same input gives the same bytes, so that anybody can compare a hash.
    again = tmp_path / "again"
    shrink.main([str(source), str(again), "--max-tokens", str(limit)])
    assert files(again) == made
