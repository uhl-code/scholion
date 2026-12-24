# Scholion reference decryptor

Opens an encrypted Scholion project without Scholion. It was written only from the public description of the format (`docs/tech/encryption.md`) and is meant to be read next to it.

You need the project folder (the one with `scholion.json` and the hidden folder `.scholion`), its passphrase or recovery key, and Python 3.12 to 3.15. An archive or backup is a ZIP file: unpack it first.

Install the libraries once, in the folder of this file (`requirements.txt` names each version with its checksum). Do not copy this file into the project folder: whoever can write there could put a file of their own beside it.

```
python3 -m venv venv
venv/bin/pip install -r requirements.txt
```

Decrypt into a new folder on this computer that no cloud or backup service copies:

```
venv/bin/python3 -I scholion_reference.py "/path/to/My project" "/path/to/a local folder"
```

It asks for the passphrase, which stays invisible while you type. With the recovery key instead:

```
venv/bin/python3 -I scholion_reference.py "/path/to/My project" "/path/to/a local folder" --recovery-key
```

On Windows, write `py` for `python3` in the first command and `venv\Scripts\` for `venv/bin/` (there `python` without the 3).

**What comes out:** every file of `.scholion/` under the same path, but readable. `blobs/` holds your attachments (PDFs, images) without their names; `changes/` holds JSON. `sync/` and `snapshots/` hold the text and its history in the app's own data format, without the six bytes that begin a plain file of Scholion (`docs/tech/storage-sync.md`). The new folder is **not protected**: delete it when you are done. That does not remove copies that something else has made of it, nor all traces on the disk.

**What it says:** one line for each file, `ok` or the reason why it did not open. The exit code is 0 only if every file opened, 1 if some did not, 2 if it could not start or had to stop. The project folder is never changed.

**What it does not do:** recover a forgotten passphrase, turn the data into a document, notice that a file is missing or was replaced by an older version, open files of an earlier key, or change a project.

To check it against the fixed vectors, and to run its tests (`pnpm crypto:reference` does both, and has it open a project that the app's code has just encrypted):

```
venv/bin/python3 check_vectors.py ../../../fixtures/crypto
venv/bin/python3 -m unittest test_reference
```
