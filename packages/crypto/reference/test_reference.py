# SPDX-License-Identifier: MPL-2.0
"""What the reference implementation must open, and above all what it must refuse.

Run with `python3 -m unittest test_reference` in this folder. The fixed vectors are checked by
check_vectors.py; everything here is made with the module's own functions, whose results those
vectors confirm.
"""

from __future__ import annotations

import contextlib
import copy
import io
import json
import math
import os
import random
import subprocess
import sys
import tempfile
import unittest
from collections.abc import Callable
from dataclasses import replace
from pathlib import Path
from typing import Any
from unittest import mock

import scholion_reference as reference
from argon2.exceptions import HashingError
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from scholion_reference import Argon2idParameters, Entry, KeyFile, ScholionError

PROJECT_KEY = bytes(range(32))
OTHER_KEY = bytes(range(1, 33))
PROJECT_ID = "prj-0000test"
OTHER_PROJECT_ID = "prj-0001test"
PASSPHRASE = "Unter der Linde sitzt ein Übersetzer"
RECOVERY_KEY = bytes(range(100, 132))
PARAMETERS = Argon2idParameters(memory_kib=131072, passes=3, lanes=1, salt=b"0123456789abcdef")

FILE_SALT = bytes(range(64, 96))
NONCE_PREFIX = b"prefix7"
NAME = "changes/chg-0000test.json"


def sealed(content: bytes, name: str = NAME, epoch: int = 0, salt: bytes = FILE_SALT) -> bytes:
    return reference.seal_file(
        PROJECT_KEY, epoch, PROJECT_ID, name, content, salt, NONCE_PREFIX
    )


def opened(data: bytes, name: str = NAME) -> bytes:
    return reference.open_file(PROJECT_KEY, 0, PROJECT_ID, name, data)


def split(data: bytes) -> tuple[bytes, list[bytes]]:
    """Header and encrypted segments of a file."""
    segments = reference.cut(data[reference.HEADER_LENGTH :], reference.SEALED_SEGMENT_LENGTH)
    return data[: reference.HEADER_LENGTH], segments


def new_key_file(epoch: int = 0, project_key: bytes = PROJECT_KEY) -> KeyFile:
    """A key file for PASSPHRASE and RECOVERY_KEY. Runs Argon2id once."""
    by_passphrase = reference.make_entry(
        project_key,
        reference.argon2id_key(reference.passphrase_bytes(PASSPHRASE), PARAMETERS),
        PROJECT_ID,
        epoch,
        Entry(reference.PASSPHRASE, PARAMETERS, revision=2, nonce=b"p" * 12, wrapped_key=b""),
    )
    by_recovery_key = reference.make_entry(
        project_key,
        reference.recovery_wrapping_key(RECOVERY_KEY),
        PROJECT_ID,
        epoch,
        Entry(reference.RECOVERY_KEY, None, revision=5, nonce=b"r" * 12, wrapped_key=b""),
    )
    return reference.make_key_file(
        project_key, PROJECT_ID, epoch, by_passphrase, by_recovery_key
    )


def as_bytes(content: object) -> bytes:
    return json.dumps(content).encode("utf-8")


def flipped(data: bytes, position: int, bit: int = 0) -> bytes:
    changed = bytearray(data)
    changed[position] ^= 1 << bit
    return bytes(changed)


class ReferenceTest(unittest.TestCase):
    def assert_refused(self, code: str, call: Callable[..., object], *arguments: Any) -> None:
        with self.assertRaises(ScholionError) as caught:
            call(*arguments)
        self.assertEqual(caught.exception.code, code)


class TypedPassphrase(ReferenceTest):
    def test_the_same_text_from_different_keyboards_gives_the_same_bytes(self) -> None:
        for typed in (
            "Müller und Söhne",
            "Mu\u0308ller und So\u0308hne",
            " Müller\u00a0und  Söhne ",
            "\ufeffMül\u00adler\u200b und\u2003Söhne\u2060",
        ):
            self.assertEqual(reference.passphrase_bytes(typed), "Müller und Söhne".encode())

    def test_everything_else_counts(self) -> None:
        for typed in ("MÜLLER", "a\tb", "a\n", "„a“", "Ａ", "\u3164", "\u0378"):
            self.assertEqual(reference.passphrase_bytes(typed), typed.encode())

    def test_an_entered_passphrase_is_refused_only_if_nothing_is_left(self) -> None:
        for typed in ("", "  ", "\u3000\u200b\ufe0f"):
            self.assert_refused("empty-passphrase", reference.passphrase_bytes, typed)

    def test_halves_of_surrogate_pairs(self) -> None:
        for typed, text in (
            ("\ud83d", "\ufffd"),
            ("\ude42\ud83d", "\ufffd\ufffd"),  # the wrong way round
            ("a\ud83d \ude42b", "a\ufffd \ufffdb"),
            # Together, as Python's getpass gives them on Windows, or brought together by step 1,
            # they are one character.
            ("Tee \ud83d\ude42", "Tee \U0001f642"),
            ("\ud83d\u200b\ufe0f\ude42", "\U0001f642"),
            ("\ud83d\ud83d\u200b\ude42", "\ufffd\U0001f642"),
            # Step 1 sees it if the typed text has it (a variation selector, U+E0100) ...
            ("a\udb40\udd00b", "ab"),
            # ... and step 3 in any case: U+11099 and U+110BA are composed to U+1109A.
            ("\ud804\u200b\udc99\U000110ba", "\U0001109a"),
            ("\ud804\u200b\udc99\ud804\u200b\udcba", "\U0001109a"),
        ):
            with self.subTest(ascii(typed)):
                self.assertEqual(reference.passphrase_bytes(typed), text.encode())


class Argon2idLimits(ReferenceTest):
    def test_parameters_outside_the_limits_are_refused_before_any_derivation(self) -> None:
        outside = [{"passes": passes} for passes in (0, 1, 2, 17, 2**32 - 1)]
        outside += [{"memory_kib": memory} for memory in (0, 8, 65536, 131071, 131073, 2**32 - 1)]
        outside += [{"lanes": lanes} for lanes in (0, 2, 2**32 - 1)]
        outside += [{"salt": bytes(length)} for length in (0, 15, 17)]
        with mock.patch.object(reference, "hash_secret_raw") as derivation:
            for change in outside:
                with self.subTest(change):
                    parameters = replace(PARAMETERS, **change)
                    self.assert_refused(
                        "argon2id-limits", reference.argon2id_key, b"x", parameters
                    )
            derivation.assert_not_called()

    def test_the_limits_themselves_are_allowed(self) -> None:
        with mock.patch.object(reference, "hash_secret_raw") as derivation:
            for passes in (3, 16):
                reference.argon2id_key(b"x", replace(PARAMETERS, passes=passes))
        self.assertEqual(derivation.call_count, 2)

    def test_no_memory_is_not_a_wrong_passphrase(self) -> None:
        with mock.patch.object(reference, "hash_secret_raw", side_effect=HashingError("memory")):
            self.assert_refused("argon2id-failed", reference.argon2id_key, b"x", PARAMETERS)


class OpeningKeyFiles(ReferenceTest):
    key_file: KeyFile

    @classmethod
    def setUpClass(cls) -> None:
        cls.key_file = new_key_file()

    def assert_opens_nothing(self, key_file: KeyFile, project_id: str = PROJECT_ID) -> None:
        """Neither secret opens the file. For entries that were changed in both methods."""
        self.assert_refused(
            "does-not-open",
            reference.open_with_passphrase,
            key_file,
            project_id,
            PASSPHRASE,
        )
        self.assert_refused(
            "does-not-open",
            reference.open_with_recovery_key,
            key_file,
            project_id,
            RECOVERY_KEY,
        )

    def test_both_secrets_open_it(self) -> None:
        read = reference.read_key_file(as_bytes(reference.key_file_content(self.key_file)))
        self.assertEqual(read, self.key_file)
        by_passphrase = reference.open_with_passphrase(read, PROJECT_ID, PASSPHRASE + " ")
        by_recovery_key = reference.open_with_recovery_key(read, PROJECT_ID, RECOVERY_KEY)
        self.assertEqual((by_passphrase, by_recovery_key), (PROJECT_KEY, PROJECT_KEY))
        self.assertTrue(reference.mac_fits(read, PROJECT_ID, PROJECT_KEY))

    def test_wrong_secrets_do_not(self) -> None:
        self.assert_refused(
            "does-not-open",
            reference.open_with_passphrase,
            self.key_file,
            PROJECT_ID,
            PASSPHRASE.lower(),
        )
        self.assert_refused(
            "does-not-open",
            reference.open_with_recovery_key,
            self.key_file,
            PROJECT_ID,
            flipped(RECOVERY_KEY, 31),
        )

    def test_another_project_or_epoch(self) -> None:
        self.assert_opens_nothing(self.key_file, OTHER_PROJECT_ID)
        self.assert_opens_nothing(replace(self.key_file, epoch=1))

    def test_changed_revision_nonce_or_wrapped_key(self) -> None:
        for change in (
            lambda entry: {"revision": entry.revision + 1},
            lambda entry: {"nonce": flipped(entry.nonce, 0)},
            lambda entry: {"wrapped_key": flipped(entry.wrapped_key, 0)},
            lambda entry: {"wrapped_key": flipped(entry.wrapped_key, 47)},
        ):
            by_passphrase, by_recovery_key = self.key_file.passphrase, self.key_file.recovery_key
            changed = replace(
                self.key_file,
                passphrase=replace(by_passphrase, **change(by_passphrase)),
                recovery_key=replace(by_recovery_key, **change(by_recovery_key)),
            )
            self.assert_opens_nothing(changed)

    def test_changed_parameters_within_the_limits(self) -> None:
        for change in ({"passes": 4}, {"salt": flipped(PARAMETERS.salt, 0)}):
            entry = replace(self.key_file.passphrase, parameters=replace(PARAMETERS, **change))
            self.assert_refused(
                "does-not-open",
                reference.open_with_passphrase,
                replace(self.key_file, passphrase=entry),
                PROJECT_ID,
                PASSPHRASE,
            )

    def test_the_associated_data_protects_every_field_by_itself(self) -> None:
        """Even with the right wrapping key, so not only because Argon2id gives another one."""
        entry = replace(self.key_file.passphrase, wrapped_key=b"")
        key = bytes(32)
        wrapped_key = reference.make_entry(PROJECT_KEY, key, PROJECT_ID, 0, entry).wrapped_key
        others = [
            (OTHER_PROJECT_ID, 0, entry),
            (PROJECT_ID, 1, entry),
            (PROJECT_ID, 0, replace(entry, method=reference.RECOVERY_KEY)),
            (PROJECT_ID, 0, replace(entry, revision=3)),
            (PROJECT_ID, 0, replace(entry, parameters=None)),
        ]
        for change in ({"memory_kib": 8}, {"passes": 1}, {"lanes": 2}, {"salt": bytes(16)}):
            changed = replace(entry, parameters=replace(PARAMETERS, **change))
            others.append((PROJECT_ID, 0, changed))
        right = reference.wrapped_key_associated_data(PROJECT_ID, 0, entry)
        self.assertEqual(
            reference.unwrap_project_key(wrapped_key, key, entry.nonce, right), PROJECT_KEY
        )
        for other in others:
            with self.subTest(other):
                self.assert_refused(
                    "does-not-open",
                    reference.unwrap_project_key,
                    wrapped_key,
                    key,
                    entry.nonce,
                    reference.wrapped_key_associated_data(*other),
                )

    def test_an_entry_of_the_other_method(self) -> None:
        """Someone who knows the recovery wrapping key cannot offer its entry as the other one."""
        moved = replace(self.key_file.recovery_key, method=reference.PASSPHRASE)
        self.assert_refused(
            "does-not-open",
            reference.open_with_recovery_key,
            replace(self.key_file, recovery_key=moved),
            PROJECT_ID,
            RECOVERY_KEY,
        )

    def test_bad_parameters_do_not_keep_the_recovery_key_from_opening(self) -> None:
        content = reference.key_file_content(self.key_file)
        content["passphrase"]["passes"] = 2**32 - 1
        key_file = reference.read_key_file(as_bytes(content))
        self.assert_refused(
            "argon2id-limits", reference.open_with_passphrase, key_file, PROJECT_ID, PASSPHRASE
        )
        project_key = reference.open_with_recovery_key(key_file, PROJECT_ID, RECOVERY_KEY)
        self.assertEqual(project_key, PROJECT_KEY)
        self.assertFalse(reference.mac_fits(key_file, PROJECT_ID, project_key))

    def test_a_damaged_mac_or_other_entry_is_noticed(self) -> None:
        entry = self.key_file.passphrase
        for damaged in (
            replace(self.key_file, mac=flipped(self.key_file.mac, 0)),
            replace(self.key_file, mac=flipped(self.key_file.mac, 31)),
            replace(self.key_file, passphrase=replace(entry, revision=9)),
            replace(self.key_file, passphrase=replace(entry, nonce=bytes(12))),
            replace(self.key_file, passphrase=replace(entry, wrapped_key=bytes(48))),
        ):
            project_key = reference.open_with_recovery_key(damaged, PROJECT_ID, RECOVERY_KEY)
            self.assertEqual(project_key, PROJECT_KEY)
            self.assertFalse(reference.mac_fits(damaged, PROJECT_ID, project_key))


class ReadingKeyFiles(ReferenceTest):
    content: dict[str, Any]

    @classmethod
    def setUpClass(cls) -> None:
        entry = Entry(reference.PASSPHRASE, PARAMETERS, 1, bytes(12), bytes(48))
        cls.content = reference.key_file_content(
            KeyFile(0, entry, replace(entry, method=reference.RECOVERY_KEY), bytes(32))
        )

    def changed(self, path: str, value: object) -> bytes:
        """The key file with another value at a path such as `passphrase.passes`."""
        content = copy.deepcopy(self.content)
        *parents, member = path.split(".")
        place = content
        for parent in parents:
            place = place[parent]
        if value is None:
            del place[member]
        else:
            place[member] = value
        return as_bytes(content)

    def test_size(self) -> None:
        data = as_bytes(self.content)
        reference.read_key_file(data.ljust(65_536))
        self.assert_refused("key-file-too-large", reference.read_key_file, data.ljust(65_537))

    def nested(self, levels: int, version: int = 1) -> bytes:
        """A key file in which this many levels stand below its own object, which is the first."""
        text = json.dumps(self.content | {"formatVersion": version, "new": "HERE"})
        lists, objects = levels // 2, levels - levels // 2
        deep = "[" * lists + '{"in":' * objects + "0" + "}" * objects + "]" * lists
        return text.replace('"HERE"', deep).encode()

    def test_nesting(self) -> None:
        plain = reference.read_key_file(as_bytes(self.content))
        self.assertEqual(reference.read_key_file(self.nested(31)), plain)
        self.assert_refused("key-file-too-deep", reference.read_key_file, self.nested(32))
        # Brackets in a text are no levels.
        reference.read_key_file(self.changed("new", '\\"' + "[{" * 100))

    def test_levels_in_a_replaced_member_do_not_count(self) -> None:
        plain = reference.read_key_file(as_bytes(self.content))
        deep = self.nested(33)
        self.assertEqual(reference.read_key_file(deep[:-1] + b', "new": 0}'), plain)
        # The other way round the last one counts too.
        shallow = b'{"new": 0, ' + deep[1:]
        self.assert_refused("key-file-too-deep", reference.read_key_file, shallow)

    def test_no_depth_crashes_the_reader(self) -> None:
        for levels in (900, 5_000, 9_000, 20_000):
            file = self.nested(1).replace(b'{"in":0}', b"[" * levels + b"]" * levels)
            self.assert_refused("key-file-too-deep", reference.read_key_file, file)
        # Cut short, so not even JSON. Python up to 3.13 gives up before it gets that far.
        for file in (b"[" * 65_536, b'{"a":' * 13_000):
            with self.assertRaises(ScholionError) as caught:
                reference.read_key_file(file)
            self.assertIn(caught.exception.code, ("key-file-not-json", "key-file-too-deep"))

    def test_what_is_not_a_key_file(self) -> None:
        for data in (b"", b"{", b"\xff", b'{"a": NaN}', b"{} {}", "{}".encode("utf-16")):
            self.assert_refused("key-file-not-json", reference.read_key_file, data)
        for data in (b"{}", b"[]", b"null", b'"scholion-keys"', self.changed("format", "other")):
            self.assert_refused("key-file-format", reference.read_key_file, data)

    def test_a_higher_version_is_named_however_large(self) -> None:
        for version in (2, 4711, 2**32, 2**53, 10**20):
            with self.assertRaises(ScholionError) as caught:
                reference.read_key_file(self.changed("formatVersion", version))
            self.assertEqual(caught.exception.code, "key-file-version")
            self.assertIn(f"version {version};", str(caught.exception))
        huge = self.changed("formatVersion", 10**400)
        self.assert_refused("key-file-version", reference.read_key_file, huge)

    def test_other_values_of_the_version_are_not_valid(self) -> None:
        for version in (0, -1, 0.5, "2", True, [2], None):
            data = self.changed("formatVersion", version)
            self.assert_refused("key-file-member", reference.read_key_file, data)

    def test_the_order_is_size_json_format_version_and_then_everything_else(self) -> None:
        newer = {"format": "scholion-keys", "formatVersion": 2}
        for code, data in (
            ("key-file-too-large", b"{" * 65_537),
            ("key-file-not-json", as_bytes(newer)[:-1]),
            ("key-file-format", as_bytes(newer | {"format": "other"})),
            ("key-file-version", as_bytes(newer)),  # other members
            ("key-file-version", self.nested(32, version=2)),  # more levels
            ("key-file-version", self.nested(3_000, version=2)),
            ("key-file-member", self.nested(32, version=0)),
        ):
            with self.subTest(code, data=data[:80]):
                self.assert_refused(code, reference.read_key_file, data)

    def test_missing_members_and_other_types_and_lengths(self) -> None:
        paths = ["formatVersion", "epoch", "passphrase", "recoveryKey", "mac"]
        numbers = ["epoch", "passphrase.revision", "recoveryKey.revision"]
        numbers += [f"passphrase.{name}" for name in ("memoryKiB", "passes", "lanes")]
        byte_strings = ["mac", "passphrase.salt"]
        for method in ("passphrase", "recoveryKey"):
            byte_strings += [f"{method}.nonce", f"{method}.wrappedKey"]
        wrong = [(path, None) for path in {*paths, *numbers, *byte_strings}]
        wrong += [(path, value) for path in paths for value in ("", [], True)]
        for path in numbers:
            wrong += [(path, value) for value in (-1, 3.5, 2**32, 2**32 + 3, 10**400, "3", False)]
        wrong += [("passphrase.revision", 0), ("recoveryKey.revision", 0)]
        for path in byte_strings:
            member = path.split(".")[-1]
            length = {"mac": 32, "salt": 16, "nonce": 12, "wrappedKey": 48}[member]
            for text in ("00" * (length - 1), "00" * (length + 1), "0" * (2 * length - 1)):
                wrong.append((path, text))
            wrong += [(path, "0g" * length), (path, "AB" * length), (path, "0" * 2 * length + "\n")]
            wrong += [(path, [0] * length), (path, 0)]
        for path, value in wrong:
            with self.subTest(path=path, value=repr(value)[:40]):
                self.assert_refused(
                    "key-file-member", reference.read_key_file, self.changed(path, value)
                )

    def test_another_epoch_than_in_the_name_is_refused_before_any_derivation(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "1-0123456789abcdef.json"
            path.write_bytes(as_bytes(self.content))
            unlock = mock.Mock()
            self.assert_refused(
                "key-file-name", reference.open_key_file, path, PROJECT_ID, unlock
            )
            unlock.assert_not_called()

    def test_what_is_tolerated(self) -> None:
        plain = reference.read_key_file(as_bytes(self.content))
        text = json.dumps(self.content)
        for same in (
            "\ufeff" + text,  # a byte order mark
            text.replace('"passes": 3', '"passes": 3.0'),
            text.replace('"passes": 3', '"passes": 9, "passes": 3'),  # the last one counts
            text[:-1] + ', "passkeys": [{"new": [1.5, null]}], "big": ' + "9" * 5000 + "}",
        ):
            self.assertEqual(reference.read_key_file(same.encode()), plain)


class RecoveryKeys(ReferenceTest):
    def test_text(self) -> None:
        text = reference.recovery_key_text(RECOVERY_KEY)
        self.assertRegex(text, r"\A([0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}\Z")
        for key in (RECOVERY_KEY, bytes(32), b"\xff" * 32, bytes(31) + b"\1"):
            self.assertEqual(
                reference.recovery_key_from_text(reference.recovery_key_text(key)), key
            )

    def test_typed_sloppily(self) -> None:
        key = bytes([1] * 32)
        text = reference.recovery_key_text(key)
        self.assertLessEqual({"0", "1"}, set(text))  # the digits that letters are mistaken for
        full_width = "".join(chr(ord(c) + 0xFEE0) for c in text)  # U+FF01 to U+FF5E
        for typed in (
            text.lower(),
            text.replace("-", ""),
            text.replace("-", " "),
            text.replace("-", "\u2013\u2009"),
            text.replace("-", "\u2212"),
            text.replace("-", "\n"),
            "\ufeff\t" + "\u200b".join(text) + "\u00a0\r\n",
            text.replace("0", "O").replace("1", "I"),
            text.replace("0", "o").replace("1", "l"),
            full_width,
            full_width.lower(),
        ):
            with self.subTest(typed):
                self.assertEqual(reference.recovery_key_from_text(typed), key)

    def test_a_wrong_character_is_a_typing_error(self) -> None:
        text = reference.recovery_key_text(RECOVERY_KEY).replace("-", "")
        wrong = ["", text[:-1], text + "0", text[1:] + text[0], text.replace("4", "U", 1)]
        wrong += ["\u001c" + text]  # white space for Python, but not in Unicode
        wrong += [text.replace("4", other, 1) for other in ("*", "ß", "\u001c", "٤", "_")]
        for position in range(56):
            character = "7" if text[position] != "7" else "8"
            wrong.append(text[:position] + character + text[position + 1 :])
        for position in range(55):  # two neighbours swapped
            pair = text[position : position + 2]
            if pair[0] != pair[1]:
                wrong.append(text[:position] + pair[::-1] + text[position + 2 :])
        for typed in wrong:
            with self.subTest(typed):
                self.assert_refused(
                    "recovery-key-typo", reference.recovery_key_from_text, typed
                )


class Names(ReferenceTest):
    def test_the_key_identifier_depends_on_key_epoch_and_project(self) -> None:
        inputs = [
            (PROJECT_KEY, 0, PROJECT_ID),
            (OTHER_KEY, 0, PROJECT_ID),
            (PROJECT_KEY, 1, PROJECT_ID),
            (PROJECT_KEY, 0, OTHER_PROJECT_ID),
        ]
        self.assertEqual(len({reference.key_identifier(*each) for each in inputs}), 4)

    def test_only_names_of_exactly_the_form_count(self) -> None:
        name = reference.key_file_name(12, "0123456789abcdef" + "0" * 48)
        self.assertEqual(name, "12-0123456789abcdef.json")
        self.assertEqual(reference.parse_key_file_name(name), (12, "0123456789abcdef"))
        self.assertIsNotNone(reference.parse_key_file_name("4294967295-0123456789abcdef.json"))
        for other in (
            "012-0123456789abcdef.json",
            "4294967296-0123456789abcdef.json",
            "1\u0662-0123456789abcdef.json",
            "12-0123456789ABCDEF.json",
            "12-0123456789abcde.json",
            "12-0123456789abcdef (1).json",
            "12-0123456789abcdef.json\n",
            "12-0123456789abcdef.json.tmp",
            "-0123456789abcdef.json",
        ):
            self.assertIsNone(reference.parse_key_file_name(other), other)

    def test_project_ids_and_logical_names_have_few_characters(self) -> None:
        self.assertEqual(reference.check_plain_text("aZ09._-/"), b"aZ09._-/")
        reference.check_plain_text("a" * 255)
        for text in ("", "a" * 256, "a b", "ä", "a\\b", "a\n", "a:b"):
            self.assert_refused("bad-name", reference.check_plain_text, text)


class Padding(ReferenceTest):
    def test_padme_as_the_spec_writes_it(self) -> None:
        for length in (*range(8, 5000), 65_535, 65_536, 65_537, 10**6 + 1, 2**33 + 1):
            e = math.floor(math.log2(length))
            z = e - (math.floor(math.log2(e)) + 1)
            padded = reference.padded_length(length)
            self.assertEqual(padded, math.ceil(length / 2**z) * 2**z)
            self.assertLessEqual(padded, length * 1.12)


class OpeningFiles(ReferenceTest):
    def test_round_trip_at_the_segment_boundaries(self) -> None:
        source = random.Random(1)
        for length in (0, 1, 2, 65_527, 65_528, 65_529, 131_064, 131_065, 200_000):
            content = source.randbytes(length)
            data = sealed(content)
            self.assertEqual(opened(data), content)
            padded = reference.padded_length(8 + length)
            self.assertEqual(len(data), 81 + padded + 16 * math.ceil(padded / 65_536))

    def test_every_changed_bit_of_a_short_file(self) -> None:
        data = sealed(b"Der Kern des Streits")

        def expected(position: int, bit: int) -> str:
            if position < 4:
                return "not-a-data-file"
            if position == 4:
                return "unknown-version"
            if position == 5:
                return "not-encrypted" if bit == 0 else "unknown-suite"
            if position < 10:
                return "other-epoch"
            return "key-commitment" if position < 81 else "segment"

        for position in range(len(data)):
            for bit in range(8):
                with self.subTest(position=position, bit=bit):
                    self.assert_refused(
                        expected(position, bit), opened, flipped(data, position, bit)
                    )

    def test_a_file_cut_short_at_every_length(self) -> None:
        data = sealed(b"Der Kern des Streits")
        for length in range(len(data)):
            code = "segment"
            if length < 6:
                code = "not-a-data-file"
            elif length < 81:
                code = "short-header"
            elif length <= 81 + 16:
                code = "short-segment"
            with self.subTest(length):
                self.assert_refused(code, opened, data[:length])

    def test_a_file_that_was_extended(self) -> None:
        data = sealed(bytes(20))
        for more in (b"\0", bytes(16), bytes(17), data[81:], data):
            self.assert_refused("segment", opened, data + more)
        full = sealed(bytes(65_528))  # exactly one full segment
        self.assert_refused("short-segment", opened, full + bytes(16))
        self.assert_refused("segment", opened, full + bytes(17))

    def test_segments_dropped_swapped_repeated_or_from_another_file(self) -> None:
        source = random.Random(2)
        content = source.randbytes(3 * 65_536 - 8)
        header, (first, second, third) = split(sealed(content))
        # The same place and key, written another time.
        _, (_, other_second, _) = split(sealed(content, salt=bytes(32)))
        self.assertEqual(opened(b"".join((header, first, second, third))), content)
        for segments in (
            (second, third),
            (first, third),
            (first, second),
            (first,),
            (third,),
            (second, first, third),
            (first, third, second),
            (first, first, second, third),
            (first, second, second, third),
            (first, second, third, third),
            (first, other_second, third),
        ):
            self.assert_refused("segment", opened, header + b"".join(segments))
        self.assert_refused("short-segment", opened, header)

    def test_another_place_project_epoch_or_key(self) -> None:
        data = sealed(b"content")
        self.assert_refused("segment", opened, data, "changes/chg-0001test.json")
        self.assert_refused("segment", opened, data, "mirror/chg-0000test.json")
        for code, arguments in (
            ("segment", (PROJECT_KEY, 0, OTHER_PROJECT_ID, NAME)),
            ("other-epoch", (PROJECT_KEY, 1, PROJECT_ID, NAME)),
            ("key-commitment", (OTHER_KEY, 0, PROJECT_ID, NAME)),
            ("bad-name", (PROJECT_KEY, 0, PROJECT_ID, "changes/chg (1).json")),
            ("unknown-kind", (PROJECT_KEY, 0, PROJECT_ID, "changes")),
            ("unknown-kind", (PROJECT_KEY, 0, PROJECT_ID, "notes/chg-0000test.json")),
        ):
            with self.subTest(arguments[1:]):
                self.assert_refused(code, reference.open_file, *arguments, data)

    def test_the_kind_is_part_of_what_is_authenticated(self) -> None:
        header = sealed(b"")[:81]
        kinds = set(reference.KIND_OF_FOLDER.values())
        self.assertEqual(
            len({reference.segment_associated_data(header, "p", kind, "n") for kind in kinds}), 6
        )

    def test_the_first_failing_check_counts(self) -> None:
        data = sealed(b"content")
        for code, file in (
            ("not-a-data-file", b""),
            ("not-a-data-file", b"SCHL\1"),
            ("not-a-data-file", b"schl\1\1"),
            ("unknown-version", b"SCHL\2\0"),
            ("unknown-version", b"SCHL\0\7"),
            ("unknown-suite", b"SCHL\1\2"),
            ("not-encrypted", b"SCHL\1\0"),
            ("not-encrypted", b"SCHL\1\0" + data),
            ("short-header", b"SCHL\1\1"),
            ("short-header", data[:6] + b"\7" * 74),
            ("other-epoch", data[:6] + b"\7" * 75),
            ("key-commitment", data[:10] + b"\7" * 71),
        ):
            with self.subTest(code, file=file[:12]):
                self.assert_refused(code, opened, file)

    def test_an_unknown_version_and_suite_are_named(self) -> None:
        for file, name in ((b"SCHL\x63\1", "version 99"), (b"SCHL\1\x63", "suite 99")):
            with self.assertRaisesRegex(ScholionError, name):
                opened(file)

    def test_wrong_padding_and_content_length_from_someone_with_the_key(self) -> None:
        def length(number: int) -> bytes:
            return number.to_bytes(8, "big")

        content = b"0123456789"  # 18 bytes with the length, which Padmé leaves as they are
        for code, plaintext in (
            ("padding", length(9) + content),
            ("padding", length(25) + bytes(25) + b"\1\0\0"),
            ("padding", length(25) + bytes(25) + b"\0\0\1"),
            ("content-length", length(8) + content),
            ("content-length", length(11) + content),
            ("content-length", length(2**64 - 1) + content),
            ("content-length", length(10) + content + bytes(2)),  # more padding than needed
            ("content-length", length(9) + content[:9]),  # no padding where there must be some
            ("content-length", length(10)[:7]),  # not even a whole length
            ("content-length", b"\0"),
        ):
            data = reference.seal_plaintext(
                PROJECT_KEY, 0, PROJECT_ID, NAME, plaintext, FILE_SALT, NONCE_PREFIX
            )
            with self.subTest(code, plaintext=plaintext):
                self.assert_refused(code, opened, data)

    def test_an_empty_last_segment_from_someone_with_the_key(self) -> None:
        header, _ = split(sealed(b""))
        associated_data = reference.segment_associated_data(header, PROJECT_ID, "change-set", NAME)
        cipher = AESGCM(reference.file_key(PROJECT_KEY, FILE_SALT))
        plaintext = reference.pad(bytes(65_528))
        first = cipher.encrypt(NONCE_PREFIX + bytes(5), plaintext, associated_data)
        empty = cipher.encrypt(NONCE_PREFIX + b"\0\0\0\1\1", b"", associated_data)
        self.assert_refused("short-segment", opened, header + first + empty)


# ------------------------------------------------------------------------------------------------
# The command line
# ------------------------------------------------------------------------------------------------

PROGRAM = Path(reference.__file__)


class CommandLine(ReferenceTest):
    key_name: str
    key_content: dict[str, object]
    contents: dict[str, bytes]

    @classmethod
    def setUpClass(cls) -> None:
        key_file = new_key_file()
        identifier = reference.key_identifier(PROJECT_KEY, 0, PROJECT_ID)
        cls.key_name = reference.key_file_name(0, identifier)
        cls.key_content = reference.key_file_content(key_file)
        pdf = b"%PDF-1.7 " + bytes(70_000)
        cls.contents = {
            "sync/dev-0000test/12345-1.loro": b"an update",
            "sync/dev-0000test/12345-2.loro": b"",
            "snapshots/dev-0000test-20261224T080000.000Z.loro": random.Random(3).randbytes(1000),
            f"blobs/{reference.attachment_name(PROJECT_KEY, pdf)}": pdf,
            "changes/chg-0000test.json": b"{}",
            "mirror/dev-0000test.json": b"[]",
            "cache/index.bin": b"index",
        }

    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.folder = Path(temporary.name).resolve()
        self.project = self.folder / "Projekt mit Ä"
        self.data = self.project / ".scholion"
        self.keys = self.data / "keys"
        self.output = self.folder / "output"
        self.keys.mkdir(parents=True)
        (self.project / "README.md").write_text("This folder is an encrypted Scholion project")
        scholion = {"format": "scholion", "projectId": PROJECT_ID, "encryption": {"suite": 1}}
        (self.project / "scholion.json").write_bytes(as_bytes(scholion))
        (self.keys / self.key_name).write_bytes(as_bytes(self.key_content))
        for name, content in self.contents.items():
            path = self.data / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(sealed(content, name))

    def files(self, folder: Path) -> dict[str, bytes]:
        return {
            path.relative_to(folder).as_posix(): path.read_bytes()
            for path in folder.rglob("*")
            if path.is_file()
        }

    def run_program(
        self, *options: str, secret: str = PASSPHRASE, output: Path | None = None
    ) -> subprocess.CompletedProcess[str]:
        """Run it as a user does, and make sure that it left the project alone."""
        before = self.files(self.project)
        # With -B, Python writes no cache next to the program.
        folders = [str(self.project), str(output or self.output)]
        result = subprocess.run(
            [sys.executable, "-B", str(PROGRAM), *folders, *options],
            input=f"{secret}\nnot read\n",
            capture_output=True,
            encoding="utf-8",
            timeout=60,
        )
        self.assertNotIn("Traceback", result.stderr)
        self.assertEqual(self.files(self.project), before)
        return result

    def run_by_recovery_key(self) -> subprocess.CompletedProcess[str]:
        """Without Argon2id, so faster."""
        text = reference.recovery_key_text(RECOVERY_KEY)
        return self.run_program("--recovery-key", secret=text)

    def run_in_terminal(self) -> tuple[int, str]:
        """In this process, by the recovery key: exit code and standard output."""
        text = reference.recovery_key_text(RECOVERY_KEY)
        self.addCleanup(os.umask, os.umask(0o022))
        with (
            mock.patch.object(sys, "stdin") as stdin,
            mock.patch.object(reference.getpass, "getpass", return_value=text),
            contextlib.redirect_stdout(io.StringIO()) as output,
            contextlib.redirect_stderr(io.StringIO()),
        ):
            stdin.isatty.return_value = True
            code = reference.main([str(self.project), str(self.output), "--recovery-key"])
        return code, output.getvalue()

    def codes(self, result: subprocess.CompletedProcess[str] | str) -> dict[str, str]:
        text = result if isinstance(result, str) else result.stdout
        lines = (line.split("\t") for line in text.splitlines())
        return {name: code for code, name in lines}

    def link(self, link: Path, target: Path) -> None:
        try:
            link.symlink_to(target, target_is_directory=target.is_dir())
        except OSError:  # Windows without the right to make links
            self.skipTest("no symbolic links here")

    def test_with_the_passphrase(self) -> None:
        result = self.run_program()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.codes(result), dict.fromkeys(self.contents, "ok"))
        self.assertEqual(self.files(self.output), self.contents)
        warnings = [line for line in result.stderr.splitlines() if "warning" in line]
        self.assertEqual(len(warnings), 1)
        self.assertIn("the decrypted copy is not protected", warnings[0])

    def test_with_the_recovery_key_into_an_empty_folder(self) -> None:
        self.output.mkdir()
        text = reference.recovery_key_text(RECOVERY_KEY).lower().replace("-", " ")
        result = self.run_program("--recovery-key", secret=f"{text}\r")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.files(self.output), self.contents)

    def test_a_wrong_secret_writes_nothing(self) -> None:
        wrong_key = reference.recovery_key_text(bytes(32))
        for code, options, secret in (
            ("does-not-open", (), "wrong"),
            ("empty-passphrase", (), " "),
            ("does-not-open", ("--recovery-key",), wrong_key),
            ("recovery-key-typo", ("--recovery-key",), wrong_key[:-1] + "0"),
        ):
            result = self.run_program(*options, secret=secret)
            self.assertEqual((result.returncode, result.stdout), (2, ""))
            self.assertIn(code, result.stderr)
            self.assertFalse(self.output.exists())

    def test_what_does_not_open_does_not_keep_the_others_from_being_written(self) -> None:
        tampered = "changes/chg-0000test.json"
        path = self.data / tampered
        path.write_bytes(flipped(path.read_bytes(), -1))
        (self.data / "mirror" / "plain.json").write_bytes(b"SCHL\1\0plain")
        (self.data / "mirror" / "dev (1).json").write_bytes(sealed(b"x", "mirror/dev-1.json"))
        (self.data / "mirror" / "note\n.txt").write_bytes(b"a note")
        (self.data / "lost.loro").write_bytes(sealed(b"x"))
        later = reference.seal_file(
            OTHER_KEY, 1, PROJECT_ID, "mirror/later.json", b"x", FILE_SALT, NONCE_PREFIX
        )
        (self.data / "mirror" / "later.json").write_bytes(later)
        result = self.run_by_recovery_key()
        self.assertEqual(result.returncode, 1)
        expected = dict.fromkeys(self.contents, "ok") | {
            tampered: "segment",
            "mirror/plain.json": "not-encrypted",
            "mirror/dev (1).json": "bad-name",
            "mirror/note\\n.txt": "not-a-data-file",
            "mirror/later.json": "other-epoch",
            "lost.loro": "unknown-kind",
        }
        self.assertEqual(self.codes(result), expected)
        written = {name: content for name, content in self.contents.items() if name != tampered}
        self.assertEqual(self.files(self.output), written)
        self.assertFalse((self.output / "changes").exists())

    def test_a_huge_file_does_not_keep_the_others_from_being_written(self) -> None:
        foreign, genuine = "mirror/foreign.json", "mirror/genuine.json"
        by_another_key = reference.seal_file(
            OTHER_KEY, 0, PROJECT_ID, foreign, b"x", FILE_SALT, NONCE_PREFIX
        )
        (self.data / foreign).write_bytes(by_another_key)
        (self.data / genuine).write_bytes(sealed(b"x", genuine))
        read = reference.read_regular_file

        def read_with_little_memory(path: Path, limit: int = -1) -> bytes:
            if limit == -1 and path.name in ("foreign.json", "genuine.json"):
                # One that another key wrote must not even be read whole.
                self.assertEqual(path.name, "genuine.json")
                raise MemoryError
            return read(path, limit)

        with mock.patch.object(reference, "read_regular_file", read_with_little_memory):
            code, output = self.run_in_terminal()
        self.assertEqual(code, 1)
        expected = {foreign: "key-commitment", genuine: "no-memory"}
        self.assertEqual(self.codes(output), dict.fromkeys(self.contents, "ok") | expected)
        self.assertEqual(self.files(self.output), self.contents)

    @unittest.skipIf(os.name == "nt", "Windows has other permissions")
    def test_only_the_user_can_read_the_output(self) -> None:
        for exists in (False, True):
            with self.subTest(exists=exists):
                if exists:
                    self.output = self.folder / "was there"
                    self.output.mkdir()
                    self.output.chmod(0o755)
                self.assertEqual(self.run_by_recovery_key().returncode, 0)
                for path in (self.output, *self.output.rglob("*")):
                    self.assertEqual(path.stat().st_mode & 0o077, 0, path)

    def test_symbolic_links_are_not_followed(self) -> None:
        name = "sync/dev-0000test/12345-3.loro"
        outside = self.folder / "outside"
        (outside / "dev-0001test").mkdir(parents=True)
        (outside / "file").write_bytes(sealed(b"from outside", name))
        inner = "sync/dev-0001test/1-1.loro"
        (outside / "dev-0001test" / "1-1.loro").write_bytes(sealed(b"from outside", inner))
        self.link(self.data / name, outside / "file")
        self.link(self.data / "sync" / "dev-0001test", outside / "dev-0001test")
        result = self.run_by_recovery_key()
        self.assertEqual(result.returncode, 1)
        links = {name: "symbolic-link", "sync/dev-0001test": "symbolic-link"}
        self.assertEqual(self.codes(result), dict.fromkeys(self.contents, "ok") | links)
        self.assertEqual(self.files(self.output), self.contents)

    def test_key_files_and_folders_behind_symbolic_links_do_not_count(self) -> None:
        moved = self.folder / "moved"
        for path, code in (
            (self.keys / self.key_name, "unreadable"),
            (self.keys, "no-key-file"),
            (self.data, "no-key-file"),
            (self.project / "scholion.json", "unreadable"),
        ):
            with self.subTest(path.name):
                path.rename(moved)
                self.link(path, moved)
                result = self.run_by_recovery_key()
                self.assertEqual((result.returncode, result.stdout), (2, ""))
                self.assertIn(code, result.stderr)
                path.unlink()
                moved.rename(path)

    def test_an_output_folder_that_is_not_empty_or_not_a_folder(self) -> None:
        self.output.mkdir()
        (self.output / "thesis.txt").write_text("mine")
        result = self.run_program()
        self.assertEqual((result.returncode, result.stdout), (2, ""))
        self.assertIn("output-folder", result.stderr)
        self.assertEqual(self.files(self.output), {"thesis.txt": b"mine"})
        result = self.run_program(output=self.output / "thesis.txt")
        self.assertEqual(result.returncode, 2)
        self.assertIn("output-folder", result.stderr)
        self.assertEqual(self.files(self.output), {"thesis.txt": b"mine"})

    def test_an_output_folder_that_is_a_symbolic_link(self) -> None:
        empty = self.folder / "empty"
        empty.mkdir()
        self.link(self.output, empty)
        result = self.run_program()
        self.assertEqual(result.returncode, 2)
        self.assertIn("output-folder", result.stderr)
        self.assertEqual(self.files(empty), {})

    def test_an_output_folder_in_the_project(self) -> None:
        self.link(self.folder / "link", self.project)
        for output in (
            self.project,
            self.project / "output",
            self.data / "a" / "b",
            self.output / ".." / self.project.name / "output",
            self.folder / "link" / "output",
        ):
            result = self.run_program(output=output)
            self.assertEqual(result.returncode, 2)
            self.assertIn("output-folder", result.stderr)

    def test_a_damaged_key_file_is_reported_but_opens(self) -> None:
        self.key_content = self.key_content | {"mac": "00" * 32}
        (self.keys / self.key_name).write_bytes(as_bytes(self.key_content))
        result = self.run_by_recovery_key()
        self.assertEqual(result.returncode, 0)
        self.assertIn("mac does not fit", result.stderr)
        self.assertEqual(self.files(self.output), self.contents)

    def test_several_key_files(self) -> None:
        content = as_bytes(self.key_content)
        # Not the form of a name; a higher epoch that does not open; two with the same epoch.
        (self.keys / self.key_name.replace(".json", " (conflict).json")).write_bytes(content)
        (self.keys / "7-0123456789abcdef.json").write_bytes(content)
        (self.keys / "0-0000000000000000.json").write_bytes(content)
        result = self.run_by_recovery_key()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("ignored, not the name of a key file", result.stderr)
        self.assertIn("keys/7-0123456789abcdef.json: key-file-name", result.stderr)
        self.assertIn("keys/0-0000000000000000.json: key-file-name", result.stderr)
        self.assertIn("higher epoch did not open", result.stderr)
        self.assertIn("several key files have the epoch 0", result.stderr)

    def test_the_key_with_the_highest_epoch_counts(self) -> None:
        identifier = reference.key_identifier(OTHER_KEY, 10, PROJECT_ID)
        newer = reference.key_file_content(new_key_file(10, OTHER_KEY))
        (self.keys / reference.key_file_name(10, identifier)).write_bytes(as_bytes(newer))
        (self.keys / "9-0123456789abcdef.json").write_bytes(b"{}")
        result = self.run_by_recovery_key()
        self.assertEqual(result.returncode, 1)
        self.assertEqual(self.codes(result), dict.fromkeys(self.contents, "other-epoch"))
        self.assertNotIn("warning", result.stderr)

    def test_eight_key_files_at_a_time(self) -> None:
        for epoch in range(1, 9):
            (self.keys / f"{epoch}-0123456789abcdef.json").write_bytes(b"{}")
        result = self.run_by_recovery_key()
        self.assertEqual((result.returncode, result.stdout), (2, ""))
        self.assertIn("1 more key files were not tried", result.stderr)
        # In a terminal it asks.
        for answer, code in (("n", 2), ("y", 0)):
            with mock.patch("builtins.input", return_value=answer) as question:
                self.assertEqual(self.run_in_terminal()[0], code)
                question.assert_called_once()
        self.assertEqual(self.files(self.output), self.contents)

    def test_a_project_without_its_parts(self) -> None:
        (self.keys / self.key_name).unlink()
        result = self.run_by_recovery_key()
        self.assertEqual(result.returncode, 2)
        self.assertIn("no-key-file", result.stderr)
        padded = as_bytes({"projectId": PROJECT_ID}) + b" " * 1_000_000
        for data in (b"", b"[]", b"{}", b'{"projectId": 7}', b"[" * 100_000, padded):
            (self.project / "scholion.json").write_bytes(data)
            result = self.run_by_recovery_key()
            self.assertEqual(result.returncode, 2)
            self.assertIn("project-file", result.stderr)

    @unittest.skipIf(not hasattr(os, "geteuid") or os.geteuid() == 0, "root may read everything")
    def test_a_file_without_permission(self) -> None:
        name = "changes/chg-0000test.json"
        (self.data / name).chmod(0)
        self.addCleanup((self.data / name).chmod, 0o600)
        with contextlib.redirect_stderr(io.StringIO()):
            self.assert_refused("unreadable", reference.read_regular_file, self.data / name)


if __name__ == "__main__":
    unittest.main()
