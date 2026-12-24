# SPDX-License-Identifier: MPL-2.0
"""Compute every value in the fixed vectors with the reference implementation and compare them.

    check_vectors.py <folder of the fixtures> [--strict]

The README beside the vectors says what each value is. Exits with 0 if all of them are the same,
otherwise with 1 after naming each that differs.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import unicodedata
from collections.abc import Callable
from pathlib import Path
from typing import Any

import scholion_reference as reference
from scholion_reference import Argon2idParameters, Entry, ScholionError


class Comparison:
    """Counts the values that are the same and keeps the names of those that are not."""

    def __init__(self) -> None:
        self.same = 0
        self.different: list[str] = []

    def compare(self, name: str, computed: object, expected: object) -> None:
        if computed == expected:
            self.same += 1
        else:
            self.different.append(name)
            print(f"differs: {name}\n  computed: {computed!r:.200}\n  expected: {expected!r:.200}")

    def compare_all(self, name: str, computed: dict[str, object], vector: dict[str, Any]) -> None:
        """Compare all members of a vector, so that none can be there without being checked."""
        for member in computed.keys() | vector.keys():
            self.compare(f"{name}: {member}", computed.get(member), vector.get(member))


# ------------------------------------------------------------------------------------------------
# suite-1.json
# ------------------------------------------------------------------------------------------------


def content_of(description: dict[str, Any]) -> bytes:
    if "counting" in description:
        counting = bytes(range(251))
        length = description["counting"]
        return (counting * (length // 251 + 1))[:length]
    return bytes.fromhex(description["hex"])


def check_suite_1(vector: dict[str, Any], result: Comparison) -> None:
    where = f"suite-1.json, {vector['comment']!r}"
    project_key = bytes.fromhex(vector["projectKey"])
    epoch, project_id, name = vector["epoch"], vector["projectId"], vector["name"]
    file_salt, nonce_prefix = bytes.fromhex(vector["salt"]), bytes.fromhex(vector["noncePrefix"])
    content = content_of(vector["content"])

    header = reference.file_header(project_key, epoch, file_salt, nonce_prefix)
    kind = reference.file_kind(name)
    file = reference.seal_file(
        project_key, epoch, project_id, name, content, file_salt, nonce_prefix
    )
    segments = reference.cut(file[reference.HEADER_LENGTH :], reference.SEALED_SEGMENT_LENGTH)
    last = len(segments) - 1
    computed: dict[str, object] = {
        "comment": vector["comment"],
        "projectKey": project_key.hex(),
        "epoch": epoch,
        "salt": file_salt.hex(),
        "noncePrefix": nonce_prefix.hex(),
        "projectId": project_id,
        "name": name,
        "content": vector["content"],
        "kind": kind,
        "commitmentKey": reference.commitment_key(project_key).hex(),
        "commitment": reference.key_commitment(project_key, header[:49]).hex(),
        "fileKey": reference.file_key(project_key, file_salt).hex(),
        "paddedLength": reference.padded_length(8 + len(content)),
        "associatedData": reference.segment_associated_data(header, project_id, kind, name).hex(),
        "segments": len(segments),
        "firstNonce": reference.segment_nonce(nonce_prefix, 0, is_last=last == 0).hex(),
        "lastNonce": reference.segment_nonce(nonce_prefix, last, is_last=True).hex(),
        "fileLength": len(file),
        "fileSha256": hashlib.sha256(file).hexdigest(),
    }
    if "file" in vector:  # only of short files
        computed["file"] = file.hex()
    result.compare_all(where, computed, vector)

    # The way back, from the bytes in the vector where it has them.
    given = bytes.fromhex(vector["file"]) if "file" in vector else file
    try:
        opened = reference.open_file(project_key, epoch, project_id, name, given)
    except ScholionError as error:
        result.compare(f"{where}: opening", error.code, "ok")
    else:
        result.compare(f"{where}: opening", opened == content, True)


# ------------------------------------------------------------------------------------------------
# passphrase.json
# ------------------------------------------------------------------------------------------------


def unicode_tables() -> dict[str, object]:
    """Count and SHA-256 of the two lists that the README describes."""
    assigned, normalized = [], []
    for number in range(sys.maxunicode + 1):
        character = chr(number)
        if unicodedata.category(character) in ("Cn", "Cs"):  # not assigned, surrogates
            continue
        assigned.append(f"{number:x}")
        nfc = unicodedata.normalize("NFC", character)
        nfd = unicodedata.normalize("NFD", character)
        if unicodedata.combining(character) or nfc != character or nfd != character:
            forms = (" ".join(f"{ord(c):x}" for c in form) for form in (nfc, nfd))
            normalized.append("=".join((f"{number:x}", *forms)))
    tables: dict[str, object] = {"version": unicodedata.unidata_version}
    for name, lines in (("assigned", assigned), ("normalized", normalized)):
        digest = hashlib.sha256("\n".join(lines).encode("ascii")).hexdigest()
        tables[name] = {"count": len(lines), "sha256": digest}
    return tables


def bytes_or_nothing(typed: str) -> bytes:
    """The vectors write a passphrase of which nothing is left as no bytes; it is refused."""
    try:
        return reference.passphrase_bytes(typed)
    except ScholionError as error:
        if error.code != "empty-passphrase":
            raise
        return b""


def check_passphrases(vectors: dict[str, Any], strict: bool, result: Comparison) -> None:
    needed = vectors["unicode"]["version"]
    if unicodedata.unidata_version == needed:
        result.compare_all("passphrase.json, unicode", unicode_tables(), vectors["unicode"])
    else:
        print(
            f"The Unicode tables need Unicode {needed} (Python 3.13); "
            f"this Python has {unicodedata.unidata_version}, so they were left out."
        )
        if strict:
            result.different.append("passphrase.json, unicode: not checked")
    for vector in vectors["normalization"]:
        result.compare(
            f"passphrase.json, normalization, {vector['comment']!r}",
            bytes_or_nothing(vector["typed"]).hex(),
            vector["utf8"],
        )
    for vector in vectors["argon2id"]:
        where = f"passphrase.json, argon2id, {vector['comment']!r}"
        parameters = Argon2idParameters(
            vector["memoryKiB"], vector["passes"], vector["lanes"], bytes.fromhex(vector["salt"])
        )
        passphrase = reference.passphrase_bytes(vector["typed"])
        result.compare(f"{where}: utf8", passphrase.hex(), vector["utf8"])
        key = reference.argon2id_key(passphrase, parameters)
        result.compare(f"{where}: key", key.hex(), vector["key"])


# ------------------------------------------------------------------------------------------------
# key-files.json
# ------------------------------------------------------------------------------------------------


def check_key_file(vector: dict[str, Any], result: Comparison) -> None:
    where = f"key-files.json, {vector['comment']!r}"
    project_id, project_key = vector["projectId"], bytes.fromhex(vector["projectKey"])
    recovery_key = bytes.fromhex(vector["recoveryKey"])
    # What else is an input stands in the key file itself: parameters, revisions and nonces.
    given = vector["keyFile"]["content"]
    epoch = given["epoch"]
    by_passphrase, by_recovery_key = given["passphrase"], given["recoveryKey"]
    parameters = Argon2idParameters(
        by_passphrase["memoryKiB"],
        by_passphrase["passes"],
        by_passphrase["lanes"],
        bytes.fromhex(by_passphrase["salt"]),
    )

    passphrase = reference.passphrase_bytes(vector["passphrase"])
    passphrase_wrapping = reference.argon2id_key(passphrase, parameters)
    recovery_wrapping = reference.recovery_wrapping_key(recovery_key)
    entry_by_passphrase = Entry(
        method=reference.PASSPHRASE,
        parameters=parameters,
        revision=by_passphrase["revision"],
        nonce=bytes.fromhex(by_passphrase["nonce"]),
        wrapped_key=b"",
    )
    entry_by_recovery_key = Entry(
        method=reference.RECOVERY_KEY,
        parameters=None,
        revision=by_recovery_key["revision"],
        nonce=bytes.fromhex(by_recovery_key["nonce"]),
        wrapped_key=b"",
    )
    key_file = reference.make_key_file(
        project_key,
        project_id,
        epoch,
        reference.make_entry(
            project_key, passphrase_wrapping, project_id, epoch, entry_by_passphrase
        ),
        reference.make_entry(
            project_key, recovery_wrapping, project_id, epoch, entry_by_recovery_key
        ),
    )
    identifier = reference.key_identifier(project_key, epoch, project_id)
    attachment = bytes.fromhex(vector["attachment"]["content"])
    computed: dict[str, object] = {
        "comment": vector["comment"],
        "projectId": project_id,
        "projectKey": project_key.hex(),
        # The passphrase stands there in its normalized form.
        "passphrase": passphrase.decode("utf-8"),
        "passphraseKey": passphrase_wrapping.hex(),
        "recoveryKey": recovery_key.hex(),
        "recoveryKeyText": reference.recovery_key_text(recovery_key),
        "recoveryWrappingKey": recovery_wrapping.hex(),
        "associatedData": {
            "passphrase": reference.wrapped_key_associated_data(
                project_id, epoch, key_file.passphrase
            ).hex(),
            "recoveryKey": reference.wrapped_key_associated_data(
                project_id, epoch, key_file.recovery_key
            ).hex(),
        },
        "keyFile": {
            "name": f"{reference.KEY_FOLDER}/{reference.key_file_name(epoch, identifier)}",
            "content": reference.key_file_content(key_file),
        },
        "keyIdentifier": identifier,
        "attachment": {
            "content": attachment.hex(),
            "name": reference.attachment_name(project_key, attachment),
        },
    }
    result.compare_all(where, computed, vector)

    # The way back, from the content in the vector.
    read = reference.read_key_file(json.dumps(given).encode("utf-8"))
    result.compare(f"{where}: reading", read, key_file)
    result.compare(
        f"{where}: opening with the passphrase",
        opening(lambda: reference.open_with_passphrase(read, project_id, vector["passphrase"])),
        project_key.hex(),
    )
    result.compare(
        f"{where}: opening with the recovery key",
        opening(
            lambda: reference.open_with_recovery_key(
                read, project_id, reference.recovery_key_from_text(vector["recoveryKeyText"])
            )
        ),
        project_key.hex(),
    )
    result.compare(
        f"{where}: checking the mac", reference.mac_fits(read, project_id, project_key), True
    )


def opening(open_it: Callable[[], bytes]) -> str:
    try:
        return open_it().hex()
    except ScholionError as error:
        return error.code


# ------------------------------------------------------------------------------------------------


def main() -> int:
    parser = argparse.ArgumentParser(description="Check the reference against the fixed vectors.")
    parser.add_argument("fixtures", type=Path, help="the folder with the vectors")
    parser.add_argument(
        "--strict", action="store_true", help="fail if this Python has another Unicode version"
    )
    options = parser.parse_args()

    def load(name: str) -> Any:
        return json.loads((options.fixtures / name).read_text(encoding="utf-8"))

    result = Comparison()
    files, passphrases, key_files = (
        load("suite-1.json"),
        load("passphrase.json"),
        load("key-files.json"),
    )
    for vector in files:
        check_suite_1(vector, result)
    check_passphrases(passphrases, options.strict, result)
    for vector in key_files:
        check_key_file(vector, result)

    print(
        f"{len(files)} files, {len(passphrases['normalization'])} typed passphrases, "
        f"{len(passphrases['argon2id'])} Argon2id keys and {len(key_files)} key files: "
        f"{result.same} values are the same, {len(result.different)} differ"
    )
    for name in result.different:
        print(f"  {name}")
    return 1 if result.different else 0


if __name__ == "__main__":
    sys.exit(main())
