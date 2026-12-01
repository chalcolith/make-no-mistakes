# Atlas Embedded Storage Engine Plan DAG

Authoritative two-level development plan organized into strictly nested
architectural layers (`R0`–`R2`), viewed live by `make-no-mistakes`.

Current wave: Wave 2 (R1 Core Storage & Query Engine)

## Status

### Wave 2 Snapshot

- **Layer `R0` sealed (`3/3` done):** framing codecs and WAL crash recovery verified and merged.
- **`R1-01` verified:** memtable & SSTable builder passed full coverage and `1x -> 8x` scaling checks; queued to land.
- **`R1-02` under review:** `@auditor` verifying leveled compaction merge invariants.
- **`R1-03` active:** `@worker-query` implementing the multi-source range merge iterator.

> Next milestone once `R1-01`–`R1-03` seal: `R1-04` end-to-end embedded CLI & crash-recovery differential suite.

## Rings

| Ring | Title |
|---|---|
| R0 | Foundation & Framing |
| R1 | Core Embedded Engine |
| R2 | Replication & Tooling |

## Items by level

| Level | Id | Title | Size | Hard | Needs | Files |
|---|---|---|---|---|---|---|
| 0 | R0-01 | Done: Workspace layout, lint configuration, and CI checks | S | no | none | `Cargo.toml`, `.github/` |
| 1 | R0-02 | Done: Binary framing, CRC32C checksums, and varint codecs | M | no | R0-01 | `crates/atlas-codec/` |
| 1 | R0-03 | Done: Append-only write-ahead log and crash recovery replay | M | yes | R0-01 | `crates/atlas-wal/` |
| 2 | R1-01 | Verified: Lock-free memtable and sorted-string table (SST) builder | L | yes | R0-02, R0-03 | `crates/atlas-sstable/` |
| 2 | R1-02 | Verifying [auditor]: Leveled compaction scheduler and manifest store | L | yes | R0-02, R0-03 | `crates/atlas-compact/` |
| 2 | R1-03 | Active [worker-query]: Point-lookup, range-scan, and snapshot iterator API | M | no | R0-02 | `crates/atlas-query/` |
| 3 | R1-04 | End-to-end embedded engine CLI and crash-recovery differential suite | M | no | R1-01, R1-02, R1-03 | `crates/atlas-cli/` |
| 4 | R2-01 | Raft consensus replication log and leader election | L | yes | R1-04 | `crates/atlas-raft/` |
| 4 | R2-02 | Prometheus metrics exporter and live inspection CLI | S | no | R1-04 | `crates/atlas-ops/` |

## Module sub-DAGs

| Parent | Id | Title | Needs | Files |
|---|---|---|---|---|
| R0-02 | varint | Done: Unsigned and zigzag LEB128 varint encoders | none | `crates/atlas-codec/src/varint.rs` |
| R0-02 | crc | Done: Hardware-accelerated CRC32C frame checksums | none | `crates/atlas-codec/src/crc.rs` |
| R0-02 | frame | Done: Length-prefixed binary record framing | varint, crc | `crates/atlas-codec/src/frame.rs` |
| R0-03 | segment | Done: Fixed-size append-only WAL segment writer | none | `crates/atlas-wal/src/segment.rs` |
| R0-03 | index | Done: Sparse LSN-to-offset block index | segment | `crates/atlas-wal/src/index.rs` |
| R0-03 | recover | Done: Torn-write detection and deterministic replay | index | `crates/atlas-wal/src/recover.rs` |
| R1-01 | memtable | Done: Arena-backed ordered skip-list memtable | none | `crates/atlas-sstable/src/memtable.rs` |
| R1-01 | bloom | Done: Partitioned ribbon filter block builder | none | `crates/atlas-sstable/src/bloom.rs` |
| R1-01 | writer | Done: Prefix-compressed SSTable block writer | memtable, bloom | `crates/atlas-sstable/src/writer.rs` |
| R1-01 | reader | Verified: Binary-search SSTable reader and cache | writer | `crates/atlas-sstable/src/reader.rs` |
| R1-02 | manifest | Done: Versioned LSM level manifest log | none | `crates/atlas-compact/src/manifest.rs` |
| R1-02 | picker | Done: Size-tiered and leveled overlap score picker | manifest | `crates/atlas-compact/src/picker.rs` |
| R1-02 | merge | Verifying [auditor]: K-way streaming merge-compaction runner | picker | `crates/atlas-compact/src/merge.rs` |
| R1-03 | snapshot | Done: MVCC sequence-number snapshot pin registry | none | `crates/atlas-query/src/snapshot.rs` |
| R1-03 | merge-iter | Active [worker-query]: Heap-backed multi-source range iterator | snapshot | `crates/atlas-query/src/merge_iter.rs` |
| R1-03 | api | Public get, scan, and batch-write engine facade | merge-iter | `crates/atlas-query/src/lib.rs` |

## Completion log

### R0-01 — 2026-11-27T17:20Z

Repository layout, strict lint configuration, and CI verification checks sealed (`18/18` tests passing, `98.4%` line coverage, `1x -> 8x` build-check scaling `7.3x`). Resolved an intermittent relative-path mismatch between local runs and fresh checkouts.

### R0-02 — 2026-11-28T14:45Z

Binary framing, hardware-accelerated CRC32C checksums, and unsigned/zigzag LEB128 varint codecs complete (`64/64` tests passing, `97.9%` lines / `100%` functions, `1x -> 8x` scaling `7.82x` work / `8.04x` heap bytes). Caught and fixed a truncated-frame boundary bug where 10-byte varints overflowed without returning an explicit decode error.

### R0-03 — 2026-11-29T19:10Z

Append-only write-ahead log, sparse LSN block index, and torn-write crash recovery replay sealed (`92/92` tests passing, `96.8%` lines / `98.5%` functions, `1x -> 8x` replay scaling `8.11x` work / `7.95x` heap bytes). Fixed a partial-tail recovery corner case where a torn CRC header overlapped a segment boundary during sequential replay.
