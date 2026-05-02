from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any


def parse_json_objects(text: str) -> Iterator[dict[str, Any]]:
    """Parse a stream of concatenated JSON objects.

    HGM writes pretty-printed JSON snapshots one after another to
    `hgm_metadata.jsonl`, so this is object-stream parsing rather than normal
    line-delimited JSON.
    """

    decoder = json.JSONDecoder()
    index = 0
    length = len(text)
    while index < length:
        while index < length and text[index].isspace():
            index += 1
        if index >= length:
            break
        value, end = decoder.raw_decode(text, index)
        if not isinstance(value, dict):
            raise ValueError(f"Expected JSON object at offset {index}")
        yield value
        index = end

