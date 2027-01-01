# SPDX-License-Identifier: MPL-2.0
"""Reference implementation of the encryption of Scholion projects.

Written only from the document docs/tech/encryption.md ("the spec" below), to be read beside it:
the functions stand in the order of its sections, and the comments name them. It shows that the
document is complete enough to open an encrypted project without Scholion.

It is made for reading and checking, not for daily use: it holds whole files in memory, does not
erase keys, and does not replace the app's own rules for changing or merging key files.

As a program it decrypts a project folder into another folder; see README.md.
"""

from __future__ import annotations

import argparse
import contextlib
import getpass
import hashlib
import hmac
import json
import os
import re
import sys
import unicodedata
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
from pathlib import Path

from argon2.exceptions import HashingError
from argon2.low_level import ARGON2_VERSION, Type, hash_secret_raw
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.kdf.hkdf import HKDF


class ScholionError(Exception):
    """Something was refused. `code` names the check that failed, the message explains it."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


# ------------------------------------------------------------------------------------------------
# Building blocks used by several sections
# ------------------------------------------------------------------------------------------------

LARGEST_NUMBER = 2**32 - 1  # the epoch, revisions and Argon2id parameters are 4 bytes each


def four_bytes(number: int) -> bytes:
    """A number as 4 bytes. All numbers of the format are unsigned and big-endian."""
    return number.to_bytes(4, "big")


def with_lengths(*fields: bytes) -> bytes:
    """Fields one after the other, each behind its length in 2 bytes.

    The lengths keep two different lists of fields from giving the same bytes.
    """
    return b"".join(len(field).to_bytes(2, "big") + field for field in fields)


def hkdf_sha256(key: bytes, salt: bytes, info: str) -> bytes:
    """HKDF-SHA-256 (RFC 5869) with 32 bytes of output."""
    return HKDF(algorithm=SHA256(), length=32, salt=salt, info=info.encode("ascii")).derive(key)


def hmac_sha256(key: bytes, message: bytes) -> bytes:
    return hmac.digest(key, message, "sha256")


def check_plain_text(text: str) -> bytes:
    """A project ID or logical name as bytes, if it has only the characters allowed for them.

    Spec, "File format (suite 1)", below the table of kinds.
    """
    if not re.fullmatch(r"[A-Za-z0-9._/-]{1,255}", text):
        raise ScholionError("bad-name", "a project ID or file name has characters it cannot have")
    return text.encode("ascii")


# ------------------------------------------------------------------------------------------------
# Spec, "From the typed passphrase to bytes"
# ------------------------------------------------------------------------------------------------

# Step 1: characters that show nothing and that one keyboard has and another lacks.
INVISIBLE_RANGES = (
    (0x00AD, 0x00AD),
    (0x061C, 0x061C),
    (0x200B, 0x200F),
    (0x202A, 0x202E),
    (0x2060, 0x2060),
    (0x2066, 0x2069),
    (0xFEFF, 0xFEFF),
    (0x180B, 0x180D),
    (0x180F, 0x180F),
    (0xFE00, 0xFE0F),
    (0xE0100, 0xE01EF),
)


def is_invisible(character: str) -> bool:
    return any(first <= ord(character) <= last for first, last in INVISIBLE_RANGES)


def join_halves(text: str) -> str:
    """Two halves of a surrogate pair that stand together become the character that they are.

    In the strings of a browser that is so by itself; Python keeps them apart. A half without its
    other half stays.
    """
    return text.encode("utf-16-le", "surrogatepass").decode("utf-16-le", "surrogatepass")


def passphrase_bytes(typed: str) -> bytes:
    """The bytes that Argon2id gets for an entered passphrase."""
    # 1. Remove the invisible characters. Two halves that this brings together are one character
    #    from here on, also for the normalization in step 3.
    text = "".join(c for c in join_halves(typed) if not is_invisible(c))
    text = join_halves(text)
    # 2. Every space character becomes U+0020.
    text = "".join(" " if unicodedata.category(c) == "Zs" else c for c in text)
    # 3. Normalization form C.
    text = unicodedata.normalize("NFC", text)
    # 4. Runs of U+0020 become one, none stay at the ends. Only U+0020: a tab is not a space here.
    text = re.sub(" +", " ", text).strip(" ")
    if not text:
        raise ScholionError("empty-passphrase", "nothing is left of the passphrase")
    # 5. UTF-8. Half of a surrogate pair has no form of its own and becomes U+FFFD.
    text = re.sub("[\ud800-\udfff]", "\ufffd", text)
    return text.encode("utf-8")


# ------------------------------------------------------------------------------------------------
# Spec, "Argon2id in detail"
# ------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Argon2idParameters:
    memory_kib: int
    passes: int
    lanes: int
    salt: bytes


def check_argon2id_limits(parameters: Argon2idParameters) -> None:
    """The "limits on unlock". A tampered key file could otherwise make the derivation endless."""
    within_limits = (
        parameters.memory_kib == 128 * 1024
        and parameters.lanes == 1
        and 3 <= parameters.passes <= 16
        and len(parameters.salt) == 16
    )
    if not within_limits:
        raise ScholionError(
            "argon2id-limits",
            f"the key file asks for Argon2id with {parameters.memory_kib} KiB, "
            f"{parameters.passes} passes and {parameters.lanes} lanes, which is not allowed",
        )


def argon2id_key(passphrase: bytes, parameters: Argon2idParameters) -> bytes:
    """The wrapping key that belongs to a passphrase: 32 bytes of Argon2id, version 0x13."""
    check_argon2id_limits(parameters)
    try:
        return hash_secret_raw(
            secret=passphrase,
            salt=parameters.salt,
            time_cost=parameters.passes,
            memory_cost=parameters.memory_kib,
            parallelism=parameters.lanes,
            hash_len=32,
            type=Type.ID,
            version=ARGON2_VERSION,  # 0x13
        )
    except HashingError as error:
        # For example no memory for it. This must never look like a wrong passphrase.
        raise ScholionError("argon2id-failed", f"Argon2id cannot run here: {error}") from error


# ------------------------------------------------------------------------------------------------
# Spec, "Key files"
# ------------------------------------------------------------------------------------------------

LARGEST_KEY_FILE = 65_536
DEEPEST_NESTING = 32
KEY_FILE_FORMAT = "scholion-keys"
KEY_FILE_VERSION = 1

PASSPHRASE = "passphrase"
RECOVERY_KEY = "recovery-key"


@dataclass(frozen=True)
class Entry:
    """The project key, wrapped by one method."""

    method: str  # PASSPHRASE or RECOVERY_KEY
    parameters: Argon2idParameters | None  # only for the passphrase
    revision: int
    nonce: bytes
    wrapped_key: bytes


@dataclass(frozen=True)
class KeyFile:
    epoch: int
    passphrase: Entry
    recovery_key: Entry
    mac: bytes


def recovery_wrapping_key(recovery_key: bytes) -> bytes:
    """The wrapping key that belongs to a recovery key (32 bytes, not its text)."""
    return hkdf_sha256(recovery_key, salt=b"", info="SCHL/1/recovery-key")


def wrapped_key_associated_data(project_id: str, epoch: int, entry: Entry) -> bytes:
    """The "associated data": six fields that tie a wrapped key to its place and parameters.

    Uses everything of the entry except its nonce and wrapped key.
    """
    parameters = b""
    if entry.parameters is not None:
        parameters = (
            four_bytes(entry.parameters.memory_kib)
            + four_bytes(entry.parameters.passes)
            + four_bytes(entry.parameters.lanes)
            + entry.parameters.salt
        )
    return with_lengths(
        b"SCHL/1/wrapped-key",
        check_plain_text(project_id),
        four_bytes(epoch),
        entry.method.encode("ascii"),
        four_bytes(entry.revision),
        parameters,
    )


def wrap_project_key(
    project_key: bytes, wrapping_key: bytes, nonce: bytes, associated_data: bytes
) -> bytes:
    """`wrappedKey`: 32 bytes of ciphertext and the 16 bytes of the tag."""
    return AESGCM(wrapping_key).encrypt(nonce, project_key, associated_data)


def unwrap_project_key(
    wrapped_key: bytes, wrapping_key: bytes, nonce: bytes, associated_data: bytes
) -> bytes:
    try:
        return AESGCM(wrapping_key).decrypt(nonce, wrapped_key, associated_data)
    except InvalidTag:
        # "Opening": a wrong secret and a changed entry look the same.
        raise ScholionError(
            "does-not-open",
            "the passphrase or recovery key does not fit, or the key file was changed",
        ) from None


def open_with_passphrase(key_file: KeyFile, project_id: str, typed: str) -> bytes:
    """The project key, by the passphrase as it was typed."""
    entry = key_file.passphrase
    assert entry.parameters is not None  # read_key_file always sets them for this entry
    wrapping_key = argon2id_key(passphrase_bytes(typed), entry.parameters)
    associated_data = wrapped_key_associated_data(project_id, key_file.epoch, entry)
    return unwrap_project_key(entry.wrapped_key, wrapping_key, entry.nonce, associated_data)


def open_with_recovery_key(key_file: KeyFile, project_id: str, recovery_key: bytes) -> bytes:
    """The project key, by the 32 bytes of the recovery key."""
    entry = key_file.recovery_key
    wrapping_key = recovery_wrapping_key(recovery_key)
    associated_data = wrapped_key_associated_data(project_id, key_file.epoch, entry)
    return unwrap_project_key(entry.wrapped_key, wrapping_key, entry.nonce, associated_data)


def key_file_mac(
    project_key: bytes, project_id: str, epoch: int, passphrase: Entry, recovery_key: Entry
) -> bytes:
    """`mac`: whoever wrote the file knew the project key and vouches for both entries."""
    message = with_lengths(
        wrapped_key_associated_data(project_id, epoch, passphrase),
        passphrase.nonce,
        passphrase.wrapped_key,
        wrapped_key_associated_data(project_id, epoch, recovery_key),
        recovery_key.nonce,
        recovery_key.wrapped_key,
    )
    return hmac_sha256(hkdf_sha256(project_key, salt=b"", info="SCHL/1/key-file"), message)


def mac_fits(key_file: KeyFile, project_id: str, project_key: bytes) -> bool:
    """False means "the file is damaged": the entry that did not open is probably dead."""
    expected = key_file_mac(
        project_key, project_id, key_file.epoch, key_file.passphrase, key_file.recovery_key
    )
    return hmac.compare_digest(expected, key_file.mac)


def make_entry(
    project_key: bytes, wrapping_key: bytes, project_id: str, epoch: int, entry: Entry
) -> Entry:
    """The entry with its wrapped key, which it does not have yet (for the vectors and tests).

    Whoever writes real key files takes a new random nonce for every wrapping.
    """
    associated_data = wrapped_key_associated_data(project_id, epoch, entry)
    wrapped_key = wrap_project_key(project_key, wrapping_key, entry.nonce, associated_data)
    return replace(entry, wrapped_key=wrapped_key)


def make_key_file(
    project_key: bytes, project_id: str, epoch: int, passphrase: Entry, recovery_key: Entry
) -> KeyFile:
    """A key file from two finished entries (for the vectors and tests)."""
    mac = key_file_mac(project_key, project_id, epoch, passphrase, recovery_key)
    return KeyFile(epoch, passphrase, recovery_key, mac)


def key_file_content(key_file: KeyFile) -> dict[str, object]:
    """The JSON object of a key file (for the vectors and tests)."""
    parameters = key_file.passphrase.parameters
    assert parameters is not None
    return {
        "format": KEY_FILE_FORMAT,
        "formatVersion": KEY_FILE_VERSION,
        "epoch": key_file.epoch,
        "passphrase": {
            "memoryKiB": parameters.memory_kib,
            "passes": parameters.passes,
            "lanes": parameters.lanes,
            "salt": parameters.salt.hex(),
            "revision": key_file.passphrase.revision,
            "nonce": key_file.passphrase.nonce.hex(),
            "wrappedKey": key_file.passphrase.wrapped_key.hex(),
        },
        "recoveryKey": {
            "revision": key_file.recovery_key.revision,
            "nonce": key_file.recovery_key.nonce.hex(),
            "wrappedKey": key_file.recovery_key.wrapped_key.hex(),
        },
        "mac": key_file.mac.hex(),
    }


# "Several key files": only names of exactly this form count.

KEY_FILE_NAME = re.compile(r"(0|[1-9][0-9]{0,9})-([0-9a-f]{16})\.json")


def key_file_name(epoch: int, identifier: str) -> str:
    """The name inside `.scholion/keys/`."""
    return f"{epoch}-{identifier[:16]}.json"


def parse_key_file_name(name: str) -> tuple[int, str] | None:
    """Epoch and first 16 characters of the key identifier, or None for any other name."""
    match = KEY_FILE_NAME.fullmatch(name)
    if match is None or int(match[1]) > LARGEST_NUMBER:
        return None
    return int(match[1]), match[2]


# "Reading".


def refuse_constant(name: str) -> float:
    raise ValueError(f"{name} is not JSON")


def parse_json(text: str) -> object:
    """JSON (RFC 8259); of two members with the same name the last one counts.

    Every number becomes a float, because numbers count by their value: `3.0` is 3.
    """
    return json.loads(text, parse_int=float, parse_constant=refuse_constant)


def nesting_levels(value: object) -> int:
    """How deep objects and lists are nested in parsed JSON; the outermost one is level 1.

    Goes down one level at a time instead of calling itself, so that no depth is too much for it.
    """
    levels = 0
    containers = [value]
    while containers := [each for each in containers if isinstance(each, (dict, list))]:
        levels += 1
        containers = [
            member
            for container in containers
            for member in (container.values() if isinstance(container, dict) else container)
        ]
    return levels


def read_member(container: dict[str, object], name: str) -> object:
    if name not in container:
        raise ScholionError("key-file-member", f"the key file lacks {name!r}")
    return container[name]


def read_object(container: dict[str, object], name: str) -> dict[str, object]:
    value = read_member(container, name)
    if not isinstance(value, dict):
        raise ScholionError("key-file-member", f"{name!r} in the key file is not an object")
    return value


def read_number(container: dict[str, object], name: str, smallest: int = 0) -> int:
    value = read_member(container, name)
    if not isinstance(value, float) or not value.is_integer():
        raise ScholionError("key-file-member", f"{name!r} in the key file is not a whole number")
    if not smallest <= value <= LARGEST_NUMBER:
        raise ScholionError("key-file-member", f"{name!r} in the key file is out of range")
    return int(value)


def read_bytes(container: dict[str, object], name: str, length: int) -> bytes:
    value = read_member(container, name)
    if not isinstance(value, str) or not re.fullmatch(f"[0-9a-f]{{{2 * length}}}", value):
        raise ScholionError(
            "key-file-member",
            f"{name!r} in the key file is not {length} bytes in lower-case hexadecimal",
        )
    return bytes.fromhex(value)


def check_key_file_version(content: dict[str, object]) -> None:
    """A higher version is refused by its name, however large; anything else must be 1."""
    version = read_member(content, "formatVersion")
    if isinstance(version, float) and version > KEY_FILE_VERSION:
        name = int(version) if version.is_integer() else version
        raise ScholionError(
            "key-file-version", f"the key file has version {name}; only version 1 is known"
        )
    read_number(content, "formatVersion", smallest=KEY_FILE_VERSION)


def read_key_file(data: bytes) -> KeyFile:
    """Read the content of a key file. Members this version does not know are ignored.

    The spec gives the order: size, JSON, `format`, `formatVersion`, everything else, because
    another version may have other members and more levels.
    """
    if len(data) > LARGEST_KEY_FILE:
        raise ScholionError("key-file-too-large", "the key file has more than 65,536 bytes")
    try:
        # A byte order mark is skipped.
        content = parse_json(data.decode("utf-8").removeprefix("\ufeff"))
    except ValueError as error:  # also what is raised for text that is not UTF-8
        raise ScholionError("key-file-not-json", f"the key file is not JSON: {error}") from error
    except RecursionError as error:
        # Python's parser gives up at some thousand levels (3.14 much later), far above the 32 that
        # are allowed. Then nothing of the file is known, not even its version.
        raise ScholionError("key-file-too-deep", "the key file has far too many levels") from error
    if not isinstance(content, dict) or content.get("format") != KEY_FILE_FORMAT:
        raise ScholionError("key-file-format", "this is not a Scholion key file")
    check_key_file_version(content)
    # What a later member of the same name replaced is gone here, so its levels do not count.
    if nesting_levels(content) > DEEPEST_NESTING:
        raise ScholionError("key-file-too-deep", "the key file has more than 32 levels")
    passphrase = read_object(content, "passphrase")
    recovery_key = read_object(content, "recoveryKey")
    return KeyFile(
        epoch=read_number(content, "epoch"),
        passphrase=Entry(
            method=PASSPHRASE,
            # Only their form counts here. The "limits on unlock" concern only the passphrase:
            # the recovery key still opens the file. So argon2id_key checks them.
            parameters=Argon2idParameters(
                memory_kib=read_number(passphrase, "memoryKiB"),
                passes=read_number(passphrase, "passes"),
                lanes=read_number(passphrase, "lanes"),
                salt=read_bytes(passphrase, "salt", 16),
            ),
            revision=read_number(passphrase, "revision", smallest=1),
            nonce=read_bytes(passphrase, "nonce", 12),
            wrapped_key=read_bytes(passphrase, "wrappedKey", 48),
        ),
        recovery_key=Entry(
            method=RECOVERY_KEY,
            parameters=None,
            revision=read_number(recovery_key, "revision", smallest=1),
            nonce=read_bytes(recovery_key, "nonce", 12),
            wrapped_key=read_bytes(recovery_key, "wrappedKey", 48),
        ),
        mac=read_bytes(content, "mac", 32),
    )


# ------------------------------------------------------------------------------------------------
# Spec, "Recovery key"
# ------------------------------------------------------------------------------------------------

CROCKFORD_BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

# Unicode property White_Space. Python's str.isspace() is not the same: it has U+001C to U+001F too.
WHITE_SPACE = frozenset(
    "\u0009\u000a\u000b\u000c\u000d\u0020\u0085\u00a0\u1680"
    "\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
    "\u2028\u2029\u202f\u205f\u3000"
)


def recovery_key_checksum(recovery_key: bytes) -> bytes:
    return hashlib.sha256(recovery_key).digest()[:3]


def recovery_key_text(recovery_key: bytes) -> str:
    """The recovery key as the user sees it: 14 groups of four characters."""
    # 32 + 3 bytes are 280 bits, which are 56 characters of 5 bits, the first bits first.
    bits = int.from_bytes(recovery_key + recovery_key_checksum(recovery_key), "big")
    characters = "".join(CROCKFORD_BASE32[(bits >> shift) & 31] for shift in range(275, -1, -5))
    return "-".join(characters[start : start + 4] for start in range(0, 56, 4))


def is_ignored_in_recovery_key(character: str) -> bool:
    """White space, dashes and invisible format characters."""
    return (
        character in WHITE_SPACE
        or character == "\u2212"
        or unicodedata.category(character) in ("Pd", "Cf")
    )


def recovery_key_from_text(typed: str) -> bytes:
    """The 32 bytes of a recovery key that was typed or pasted."""
    text = unicodedata.normalize("NFKC", typed).upper()
    text = "".join(character for character in text if not is_ignored_in_recovery_key(character))
    text = text.replace("I", "1").replace("L", "1").replace("O", "0")
    if len(text) != 56 or any(character not in CROCKFORD_BASE32 for character in text):
        raise ScholionError("recovery-key-typo", "a recovery key has 56 letters and digits")
    bits = 0
    for character in text:
        bits = bits << 5 | CROCKFORD_BASE32.index(character)
    data = bits.to_bytes(35, "big")
    recovery_key, checksum = data[:32], data[32:]
    if checksum != recovery_key_checksum(recovery_key):
        raise ScholionError("recovery-key-typo", "the recovery key has a typing error")
    return recovery_key


# ------------------------------------------------------------------------------------------------
# Spec, "Key identifier and attachment names"
# ------------------------------------------------------------------------------------------------


def key_identifier(project_key: bytes, epoch: int, project_id: str) -> str:
    subkey = hkdf_sha256(project_key, salt=b"", info="SCHL/1/key-identifier")
    return hmac_sha256(subkey, four_bytes(epoch) + check_plain_text(project_id)).hex()


def attachment_name(project_key: bytes, content: bytes) -> str:
    """The name of an attachment's file in `blobs/`."""
    subkey = hkdf_sha256(project_key, salt=b"", info="SCHL/1/attachment-name")
    return hmac_sha256(subkey, hashlib.sha256(content).digest()).hex()


# ------------------------------------------------------------------------------------------------
# Spec, "File format (suite 1)"
# ------------------------------------------------------------------------------------------------

MAGIC = b"SCHL"
FORMAT_VERSION = 1
SUITE_PLAIN = 0
SUITE_ENCRYPTED = 1

START_LENGTH = 6  # magic, format version, suite: the same in every suite
COMMITTED_LENGTH = 49  # the header without the key commitment
HEADER_LENGTH = 81

SEGMENT_LENGTH = 65_536
TAG_LENGTH = 16
SEALED_SEGMENT_LENGTH = SEGMENT_LENGTH + TAG_LENGTH

# The first folder of a file's path inside `.scholion/` gives its kind.
KIND_OF_FOLDER = {
    "sync": "update",
    "snapshots": "snapshot",
    "blobs": "attachment",
    "changes": "change-set",
    "mirror": "mirror-map",
    "cache": "search-index",
}


def file_kind(logical_name: str) -> str:
    folder, slash, _ = logical_name.partition("/")
    if not slash or folder not in KIND_OF_FOLDER:
        raise ScholionError("unknown-kind", "no kind of file belongs in this place")
    return KIND_OF_FOLDER[folder]


def file_key(project_key: bytes, file_salt: bytes) -> bytes:
    """The AES-256-GCM key of one file."""
    return hkdf_sha256(project_key, salt=file_salt, info="SCHL/1/file-key")


def commitment_key(project_key: bytes) -> bytes:
    return hkdf_sha256(project_key, salt=b"", info="SCHL/1/key-commitment")


def key_commitment(project_key: bytes, committed_header: bytes) -> bytes:
    """Allows only one project key per file. Covers bytes 0 to 48 of the header."""
    return hmac_sha256(commitment_key(project_key), committed_header)


def file_header(project_key: bytes, epoch: int, file_salt: bytes, nonce_prefix: bytes) -> bytes:
    """All 81 bytes in front of the segments."""
    if len(file_salt) != 32 or len(nonce_prefix) != 7:
        raise ValueError("the file salt has 32 bytes, the nonce prefix 7")
    committed = (
        MAGIC
        + bytes([FORMAT_VERSION, SUITE_ENCRYPTED])
        + four_bytes(epoch)
        + file_salt
        + nonce_prefix
    )
    return committed + key_commitment(project_key, committed)


def padded_length(length: int) -> int:
    """Padmé: `length` (8 bytes and the content, so at least 8) rounded up to a multiple of 2^z."""
    e = length.bit_length() - 1  # the floor of log2(length)
    s = (e.bit_length() - 1) + 1  # the floor of log2(e), plus 1
    multiple = 2 ** (e - s)
    return -(-length // multiple) * multiple


def pad(content: bytes) -> bytes:
    """The "plaintext": content length, content, zero bytes up to the padded length."""
    plaintext = len(content).to_bytes(8, "big") + content
    return plaintext.ljust(padded_length(len(plaintext)), b"\0")


def unpad(plaintext: bytes) -> bytes:
    """The content of a plaintext, if its length and padding are those that `pad` gives."""
    content_length = int.from_bytes(plaintext[:8], "big")
    if len(plaintext) < 8 or padded_length(8 + content_length) != len(plaintext):
        raise ScholionError("content-length", "the content length does not fit the file")
    content, padding = plaintext[8 : 8 + content_length], plaintext[8 + content_length :]
    if padding.count(0) != len(padding):
        raise ScholionError("padding", "the padding is not zero")
    return content


def segment_nonce(nonce_prefix: bytes, number: int, is_last: bool) -> bytes:
    """The number keeps segments in their order, the last byte shows a missing end."""
    return nonce_prefix + four_bytes(number) + (b"\1" if is_last else b"\0")


def segment_associated_data(header: bytes, project_id: str, kind: str, logical_name: str) -> bytes:
    """Ties every segment to the header and to the place of the file."""
    return header + with_lengths(
        check_plain_text(project_id), kind.encode("ascii"), check_plain_text(logical_name)
    )


def cut(data: bytes, length: int) -> list[bytes]:
    """Pieces of the given length; only the last one may be shorter, and it is never empty."""
    return [data[start : start + length] for start in range(0, len(data), length)]


def seal_plaintext(
    project_key: bytes,
    epoch: int,
    project_id: str,
    logical_name: str,
    plaintext: bytes,
    file_salt: bytes,
    nonce_prefix: bytes,
) -> bytes:
    """Encrypt a plaintext that `pad` has made (or, in a test, a wrong one)."""
    header = file_header(project_key, epoch, file_salt, nonce_prefix)
    associated_data = segment_associated_data(
        header, project_id, file_kind(logical_name), logical_name
    )
    cipher = AESGCM(file_key(project_key, file_salt))
    segments = cut(plaintext, SEGMENT_LENGTH)
    sealed = [header]
    for number, segment in enumerate(segments):
        nonce = segment_nonce(nonce_prefix, number, is_last=number == len(segments) - 1)
        sealed.append(cipher.encrypt(nonce, segment, associated_data))
    return b"".join(sealed)


def seal_file(
    project_key: bytes,
    epoch: int,
    project_id: str,
    logical_name: str,
    content: bytes,
    file_salt: bytes,
    nonce_prefix: bytes,
) -> bytes:
    """A file of suite 1. Whoever writes real files takes a new random salt and prefix for each."""
    return seal_plaintext(
        project_key, epoch, project_id, logical_name, pad(content), file_salt, nonce_prefix
    )


def read_header(project_key: bytes, epoch: int, data: bytes) -> bytes:
    """The header of a file of suite 1, if this project key wrote it. Its first 81 bytes are enough.

    The numbers are those of "Reading" in the spec: it stops at the first check that fails.
    """
    # 1. Six bytes that start with the magic.
    if len(data) < START_LENGTH or not data.startswith(MAGIC):
        raise ScholionError("not-a-data-file", "this is not a data file of Scholion")
    # 2. The format version, then the suite.
    version, suite = data[4], data[5]
    if version != FORMAT_VERSION:
        raise ScholionError("unknown-version", f"the file has the unknown version {version}")
    if suite not in (SUITE_PLAIN, SUITE_ENCRYPTED):
        raise ScholionError("unknown-suite", f"the file has the unknown suite {suite}")
    # 3. Suite 0. Otherwise a plain file of someone else could take the place of an encrypted one.
    if suite == SUITE_PLAIN:
        raise ScholionError("not-encrypted", "the file is not encrypted; anyone can have made it")
    # 4. The whole header, then the key epoch.
    if len(data) < HEADER_LENGTH:
        raise ScholionError("short-header", "the file ends within its header")
    header = data[:HEADER_LENGTH]
    file_epoch = int.from_bytes(header[6:10], "big")
    if file_epoch != epoch:
        raise ScholionError("other-epoch", f"the file has key epoch {file_epoch}, not {epoch}")
    # 5. The key commitment.
    committed, commitment = header[:COMMITTED_LENGTH], header[COMMITTED_LENGTH:]
    if not hmac.compare_digest(key_commitment(project_key, committed), commitment):
        raise ScholionError("key-commitment", "another key, or the header was changed")
    return header


def open_file(
    project_key: bytes, epoch: int, project_id: str, logical_name: str, data: bytes
) -> bytes:
    """The content of a file of suite 1."""
    header = read_header(project_key, epoch, data)
    file_salt, nonce_prefix = header[10:42], header[42:49]
    # 6. That there is a segment and that the last one has more than its tag, then every segment.
    #    Their number follows from the size of the file.
    segments = cut(data[HEADER_LENGTH:], SEALED_SEGMENT_LENGTH)
    if not segments or len(segments[-1]) <= TAG_LENGTH:
        raise ScholionError("short-segment", "the last segment is missing or has no content")
    associated_data = segment_associated_data(
        header, project_id, file_kind(logical_name), logical_name
    )
    cipher = AESGCM(file_key(project_key, file_salt))
    plaintext = []
    for number, segment in enumerate(segments):
        nonce = segment_nonce(nonce_prefix, number, is_last=number == len(segments) - 1)
        try:
            plaintext.append(cipher.decrypt(nonce, segment, associated_data))
        except InvalidTag:
            raise ScholionError(
                "segment", f"segment {number} was changed, or the file belongs to another place"
            ) from None
    #    Then the content length and the padding. Only now does any content leave this function.
    return unpad(b"".join(plaintext))


# ------------------------------------------------------------------------------------------------
# A project folder: spec, "Encrypted project folder" and "Several key files"
# ------------------------------------------------------------------------------------------------

DATA_FOLDER = ".scholion"
KEY_FOLDER = "keys"
KEY_FILES_AT_A_TIME = 8
LARGEST_PROJECT_FILE = 1_000_000  # not from the spec; a real one has a few hundred bytes

# Opens a key file with what the user entered: (key file, project ID) -> project key.
Unlock = Callable[[KeyFile, str], bytes]


@dataclass(frozen=True)
class OpenedKey:
    name: str  # of the key file in `.scholion/keys/`
    epoch: int
    project_key: bytes
    mac_fits: bool


def printable(name: str) -> str:
    """A file name that cannot send control characters to the terminal."""
    return ascii(name)[1:-1]


def note(text: str) -> None:
    """What the user should know besides the list of files goes to standard error."""
    print(text, file=sys.stderr)


def read_regular_file(path: Path, limit: int = -1) -> bytes:
    """The bytes of a file (at most `limit`), but never those behind a symbolic link."""

    def without_links(name: str, flags: int) -> int:
        # Refuses a link that took the file's place since the check above (not on Windows).
        return os.open(name, flags | getattr(os, "O_NOFOLLOW", 0))

    try:
        if path.is_symlink() or not path.is_file():
            raise ScholionError(
                "unreadable", f"{printable(path.name)} is missing or not a plain file"
            )
        with open(path, "rb", opener=without_links) as file:
            return file.read(limit)
    except OSError as error:
        raise ScholionError(
            "unreadable", f"{printable(path.name)} cannot be read: {error.strerror}"
        ) from error


def read_data_file(path: Path, key: OpenedKey) -> bytes:
    """The bytes of a data file.

    One that this key did not write is refused by its header, however large it is: whoever can
    write to the folder could otherwise use up the memory and so keep the other files closed.
    """
    read_header(key.project_key, key.epoch, read_regular_file(path, HEADER_LENGTH))
    return read_regular_file(path)


def read_project_id(project: Path) -> str:
    """`projectId` of `scholion.json`, prefix included."""
    data = read_regular_file(project / "scholion.json", LARGEST_PROJECT_FILE + 1)
    if len(data) > LARGEST_PROJECT_FILE:
        raise ScholionError("project-file", "scholion.json is far too large")
    try:
        content = parse_json(data.decode("utf-8").removeprefix("\ufeff"))
    except (ValueError, RecursionError) as error:
        raise ScholionError("project-file", "scholion.json is not JSON") from error
    project_id = content.get("projectId") if isinstance(content, dict) else None
    if not isinstance(project_id, str):
        raise ScholionError("project-file", "scholion.json has no projectId")
    check_plain_text(project_id)
    return project_id


def list_key_files(project: Path) -> list[tuple[int, str]]:
    """(epoch, name) of the key files, from the highest epoch downwards, then by name."""
    folder = project / DATA_FOLDER / KEY_FOLDER
    for part in (project / DATA_FOLDER, folder):
        if part.is_symlink() or not part.is_dir():
            raise ScholionError("no-key-file", f"{part.name} is missing or not a plain folder")
    found = []
    for name in sorted(os.listdir(folder)):
        parts = parse_key_file_name(name)
        if parts is None:
            note(f"ignored, not the name of a key file: {KEY_FOLDER}/{printable(name)}")
        else:
            found.append((parts[0], name))
    if not found:
        raise ScholionError("no-key-file", "the project has no key file")
    return sorted(found, key=lambda epoch_and_name: -epoch_and_name[0])


def open_key_file(path: Path, project_id: str, unlock: Unlock) -> OpenedKey:
    """Open one key file. It counts only if its key has the epoch and identifier in its name."""
    parts = parse_key_file_name(path.name)
    assert parts is not None  # list_key_files gives no other names
    epoch, identifier = parts
    # One byte more than allowed is enough to see that a file is too large.
    key_file = read_key_file(read_regular_file(path, LARGEST_KEY_FILE + 1))
    if key_file.epoch != epoch:  # refused at once, before Argon2id runs
        raise ScholionError("key-file-name", "the key file has another epoch than its name")
    project_key = unlock(key_file, project_id)
    if key_identifier(project_key, epoch, project_id)[:16] != identifier:
        raise ScholionError("key-file-name", "the key file holds another key than its name says")
    return OpenedKey(path.name, epoch, project_key, mac_fits(key_file, project_id, project_key))


def find_project_key(
    project: Path, project_id: str, unlock: Unlock, go_on: Callable[[int], bool]
) -> OpenedKey:
    """What a device does that knows no key: try the key files from the highest epoch downwards.

    The first that opens counts. After every eight, unreadable ones included, it stops: `go_on`
    gets the number of those left and decides whether they are tried.
    """
    key_files = list_key_files(project)
    epochs = [epoch for epoch, _ in key_files]
    for index, (epoch, name) in enumerate(key_files):
        if index > 0 and index % KEY_FILES_AT_A_TIME == 0 and not go_on(len(key_files) - index):
            break
        try:
            opened = open_key_file(project / DATA_FOLDER / KEY_FOLDER / name, project_id, unlock)
        except ScholionError as error:
            note(f"not opened: {KEY_FOLDER}/{name}: {error.code}: {error}")
            continue
        if epochs[0] > epoch:
            note("warning: a key file with a higher epoch did not open; this key may be outdated")
        if epochs.count(epoch) > 1:
            note(f"warning: several key files have the epoch {epoch}; check that this is your key")
        return opened
    raise ScholionError("no-key", "no key file opened")


def list_data_files(project: Path) -> list[tuple[str, str | None]]:
    """(logical name, error code or None) of all that is in `.scholion/` except the key files.

    Everything there is encrypted; whatever else turns up is reported, as the spec asks.
    """
    root = project / DATA_FOLDER
    found: list[tuple[str, str | None]] = []
    folders = [""]
    while folders:
        prefix = folders.pop()
        try:
            for entry in os.scandir(root / prefix):
                name = prefix + entry.name
                if name == KEY_FOLDER:
                    continue
                if entry.is_symlink() or entry.is_junction():
                    found.append((name, "symbolic-link"))
                elif entry.is_dir(follow_symlinks=False):
                    folders.append(name + "/")
                elif entry.is_file(follow_symlinks=False):
                    found.append((name, None))
                else:
                    found.append((name, "not-a-file"))
        except OSError:
            found.append((prefix, "unreadable"))
    return sorted(found)


def write_new_file(path: Path, content: bytes) -> None:
    """Write a file that does not exist yet, or nothing."""
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        file = open(path, "xb")
    except OSError as error:
        raise ScholionError("not-written", f"cannot be written: {error.strerror}") from error
    try:
        with file:
            file.write(content)
    except OSError as error:
        path.unlink(missing_ok=True)
        raise ScholionError("not-written", f"cannot be written: {error.strerror}") from error


def decrypt_data_files(project: Path, project_id: str, key: OpenedKey, output: Path) -> bool:
    """Decrypt every file into the output folder, with one line for each. True if all opened."""
    files = list_data_files(project)
    opened = 0
    for name, problem in files:
        try:
            if problem is not None:
                raise ScholionError(problem, "this is not a plain file")
            data = read_data_file(project / DATA_FOLDER / name, key)
            content = open_file(key.project_key, key.epoch, project_id, name, data)
            write_new_file(output / name, content)
        except ScholionError as error:
            print(f"{error.code}\t{printable(name)}")
        except MemoryError:
            print(f"no-memory\t{printable(name)}")
        else:
            opened += 1
            print(f"ok\t{printable(name)}")
    note(f"{opened} of {len(files)} files opened")
    if opened > 0:
        note(
            "warning: the decrypted copy is not protected; "
            "keep it out of every folder that a cloud or backup service copies"
        )
    return opened == len(files)


# ------------------------------------------------------------------------------------------------
# Command line
# ------------------------------------------------------------------------------------------------


def check_folders(project: Path, output: Path) -> None:
    if not project.is_dir():
        raise ScholionError("no-project", "the project folder does not exist")
    # Compares the folders themselves, not their names, which may differ in case or through links.
    place = output.resolve()
    for folder in (place, *place.parents):
        if folder.exists() and folder.samefile(project):
            raise ScholionError("output-folder", "the output folder is inside the project folder")
    if output.is_symlink():
        raise ScholionError("output-folder", "the output folder is a symbolic link")
    if output.exists() and not output.is_dir():
        raise ScholionError("output-folder", "the output folder is a file")
    if output.exists() and any(output.iterdir()):
        raise ScholionError("output-folder", "the output folder is not empty")


def read_secret(prompt: str) -> str:
    """One line from standard input, or a question that does not show what is typed."""
    if sys.stdin.isatty():
        return getpass.getpass(prompt)
    line = sys.stdin.buffer.readline().removesuffix(b"\n").removesuffix(b"\r")
    try:
        return line.decode("utf-8")
    except UnicodeDecodeError as error:
        raise ScholionError("not-utf-8", "standard input is not UTF-8") from error


def ask_to_go_on(left: int) -> bool:
    if not sys.stdin.isatty():
        note(f"{left} more key files were not tried; start the program in a terminal to go on")
        return False
    return input(f"None of them opened. Try more of the other {left} key files? [y/N] ") == "y"


def unlock_from_input(with_recovery_key: bool) -> Unlock:
    if with_recovery_key:
        recovery_key = recovery_key_from_text(read_secret("Recovery key: "))
        return lambda key_file, project_id: open_with_recovery_key(
            key_file, project_id, recovery_key
        )
    typed = read_secret("Passphrase: ")
    passphrase_bytes(typed)  # refuses an empty one at once, not once for every key file
    return lambda key_file, project_id: open_with_passphrase(key_file, project_id, typed)


def main(arguments: Sequence[str] | None = None) -> int:
    """0: every file opened. 1: some did not. 2: it could not start or had to stop."""
    parser = argparse.ArgumentParser(
        prog="scholion_reference.py",
        description="Decrypt an encrypted Scholion project into another folder.",
    )
    parser.add_argument("project", type=Path, help="the project folder, with scholion.json in it")
    parser.add_argument("output", type=Path, help="a folder that is empty or does not exist yet")
    parser.add_argument(
        "--recovery-key", action="store_true", help="ask for the recovery key, not the passphrase"
    )
    options = parser.parse_args(arguments)
    project, output = options.project, options.output
    try:
        check_folders(project, output)
        project_id = read_project_id(project)
        unlock = unlock_from_input(options.recovery_key)
        key = find_project_key(project, project_id, unlock, ask_to_go_on)
        note(f"opened: {KEY_FOLDER}/{key.name}")
        if not key.mac_fits:
            other = "passphrase" if options.recovery_key else "recovery key"
            note("warning: the key file is damaged: its mac does not fit")
            note(f"         the {other} probably does not open the project any more")
        # What comes out is no longer protected, so at least keep other users of this computer out,
        # also of a folder that was there before. Some file systems know no permissions.
        os.umask(0o077)
        output.mkdir(parents=True, exist_ok=True)
        with contextlib.suppress(OSError):
            output.chmod(0o700)
        return 0 if decrypt_data_files(project, project_id, key, output) else 1
    except ScholionError as error:
        note(f"error: {error.code}: {error}")
    except OSError as error:
        note(f"error: {error}")
    except MemoryError:
        note("error: not enough memory")
    return 2


if __name__ == "__main__":
    sys.exit(main())
