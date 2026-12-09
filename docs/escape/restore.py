#!/usr/bin/env python3
"""Recover the exact user-uploaded ESCAPE master without executing archived code."""
import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
def check(data, entry):
    if len(data) != entry["bytes"]:
        raise ValueError("Byte count mismatch: " + entry.get("file", entry.get("filename", "")))
    if hashlib.sha256(data).hexdigest() != entry["sha256"]:
        raise ValueError("SHA256 mismatch: " + entry.get("file", entry.get("filename", "")))
    header = b"blob " + str(len(data)).encode("ascii") + b"\x00"
    if hashlib.sha1(header + data).hexdigest() != entry["git_blob_sha1"]:
        raise ValueError("Git blob SHA1 mismatch")
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, help="Create exact master; refuses overwrite")
    args = parser.parse_args()
    chunks = []
    for entry in manifest["parts"]:
        data = (ROOT / entry["file"]).read_bytes()
        check(data, entry)
        chunks.append(data)
    master = b"".join(chunks)
    check(master, manifest)
    if args.out:
        with args.out.open("xb") as stream:
            stream.write(master)
        check(args.out.read_bytes(), manifest)
    print(json.dumps({"status":"PASS","parts":len(chunks),"bytes":len(master),"sha256":manifest["sha256"],"output":str(args.out) if args.out else None},indent=2))
if __name__ == "__main__":
    main()
