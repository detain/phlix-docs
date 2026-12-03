---
title: FrameDecoder / FrameEncoder
description: Low-level binary framing classes on the Hub relay — the streaming decoder and the facade encoder around the shared codec
---

# FrameDecoder / FrameEncoder

**Applies to:** Hub (phlix-hub)

Low-level binary framing for Hub relay messages. `FrameDecoder` is a
streaming decoder (with the canonical encoder behind the
`RelayWireCodecInterface`); `FrameEncoder` is the ergonomic facade with
per-type factories. The wire contract itself is owned by
[`relay-protocol.md`](../relay-protocol.md) and the SSOT codec
`Phlix\Shared\Relay\FrameCodec` in
[`detain/phlix-shared`](https://github.com/detain/phlix-shared).

**Revision note (2026-11-27):** rewritten against the shipped classes. The
previous text described a sketch API (an `append()` method, a
`FrameEncoder::hello($seq, ...)` factory, int error codes) that never shipped.

## Wire Format

```text
[4B channel id (uint32)][1B frame type][2B length (uint16)][payload]
```

| Field | Size | Description |
|---|---|---|
| `channel id` | 4 bytes | Big-endian uint32, named `seq` in code (historical alias). The Hub allocates per-client channel ids (1, 2, 3, …) at `CLIENT_CONNECT` time; client-scoped frames (`CLIENT_CONNECT`, `CLIENT_DISCONNECT`, `DATA`) carry the owning client's channel id. Tunnel-scoped frames (`HEARTBEAT`, `DISCONNECTED`, `ERROR`) use 0. The HTTP lane re-uses the field as a per-request id. It is **not** a send counter — the tunnel runs over one reliable WebSocket, so nothing is acknowledged or reordered here. |
| `type` | 1 byte | Frame type identifier — a `RelayFrameType` enum case (see below). |
| `length` | 2 bytes | Big-endian uint16. Payload byte length (0–65535). |
| `payload` | `length` bytes | Frame-specific data. |

Total overhead per frame: **7 bytes** + payload. Payloads above 65 535 bytes
and `seq` values outside 0..0xFFFFFFFF throw `InvalidArgumentException` at
encode time.

`HELLO` / `HELLO_ACK` never appear in binary framing — they are JSON text
messages exchanged before binary mode is entered (see
[`relay-protocol.md`](../relay-protocol.md)).

## Frame Types

Bytes are `Phlix\Shared\Relay\RelayFrameType` cases (the shared enum is the
single source of truth; `phlix-shared` pins this documented table against it
in `tests/Relay/FrameCodecTest.php`):

| Byte | Name | Direction | Payload |
|---|---|---|---|
| `0x01` | `HELLO` | Server → Hub | JSON text handshake (pre-binary mode): `{type:"hello", enrollment_jwt, server_id}` |
| `0x02` | `HELLO_ACK` | Hub → Server | JSON text handshake (pre-binary mode): `{type:"hello_ack", relay_session_id, tunnel_id}` |
| `0x03` | `CLIENT_CONNECT` | Hub → Server | JSON `{client_id, session_id}` (observability; routing keys on the channel id) |
| `0x04` | `CLIENT_DISCONNECT` | Hub → Server | JSON `{client_id}` |
| `0x05` | `DATA` | Client ↔ Hub ↔ Server | Raw tunneled bytes |
| `0x06` | `HEARTBEAT` | Either ↔ Either | Empty |
| `0x07` | `DISCONNECTED` | Hub → Client | JSON `{reason}` — server tunnel closed, client should reconnect |
| `0x08` | `ERROR` | Hub ↔ Server / Client | JSON `{code, message}` (string code) |
| `0x09`–`0x0F` | *retired federation types* | — | Decode-compat only (`@deprecated` 0.49.1 era) — accepted by `isValid()`, never emitted on this lane |
| `0x10` | `HTTP_REQUEST` | Hub → Server | JSON `RelayHttpRequest` envelope (4B field = per-request id) |
| `0x11` | `HTTP_RESPONSE` | Server → Hub | One tagged chunk (HEAD `0x01` / BODY `0x02` / END `0x03`) per `RelayHttpResponseCodec` |
| `0x12` | `HTTP_CANCEL` | Hub → Server | Empty; same per-request id as the request being abandoned |

## FrameDecoder

`Phlix\Hub\Relay\FrameDecoder` — implements `RelayWireCodecInterface`.

Call `decode()` as bytes arrive; it appends them to an internal buffer and
returns one complete frame, or `null` when the buffer holds only an
incomplete frame (keep calling as more data arrives):

```php
use Phlix\Hub\Relay\FrameDecoder;

$decoder = new FrameDecoder();

while (($frame = $decoder->decode($chunkFromSocket)) !== null) {
    // $frame is Phlix\Shared\Relay\RelayFrame: {type, seq (channel id), payload}
    process($frame);
}
```

One WebSocket message can batch several frames — `decode()` drains at most
one frame per call, so a message-delimited consumer should use
`decodeAll(string $bytes): list<RelayFrame>` to pull every complete frame in
wire order (leftover partial bytes stay buffered for the next message).

```php
$frames = $decoder->decodeAll($wsMessageBytes);
```

### Reset on new connection

```php
$decoder->reset();       // drop the internal buffer
$decoder->getBufferSize(); // bytes currently buffered
```

Call `reset()` when the underlying transport closes or a new connection
begins.

### Buffer ceiling

`FrameDecoder::MAX_BUFFER_SIZE` (131 072 bytes — 2× the maximum frame) caps
the internal buffer. A dribbling or lying peer that grows the buffer past the
ceiling without completing a frame triggers `FrameBufferOverflowException`
(buffer dropped, tunnel closed by the consumer). `decodeAll()` additionally
bounds per-message work at `MAX_FRAMES_PER_MESSAGE` (4 096); batching past
that is treated as a protocol violation.

### Invalid type handling

Any type byte that is not a `RelayFrameType` case (the retired `0x09`–`0x0F`
values **are** accepted for decode-compat) throws
`InvalidFrameTypeException` with code **1011** — the consumer closes the
tunnel/connection with that WebSocket status. The decoder's buffer is cleared
before the throw; the instance is safe to reuse on a fresh connection, but
the canonical flow is to discard it and create a new one.

## FrameEncoder

`Phlix\Hub\Relay\FrameEncoder`

Every byte it emits is produced by the canonical encoder leg of
`FrameDecoder` (the repo's single byte-emitting path, pinned byte-identical
with the server twin and the shared `FrameCodec` corpus).

```php
use Phlix\Hub\Relay\FrameEncoder;
use Phlix\Shared\Relay\RelayFrameType;

$encoder = new FrameEncoder();

// Generic binary frame:
$bytes = $encoder->encode(RelayFrameType::DATA, $channelId, "\x00\x01\x02\x03");

// Handshake (JSON TEXT — sent before binary mode, no seq argument):
$hello = $encoder->encodeHello($enrollmentJwt, $serverId);
$ack   = $encoder->encodeHelloAck($relaySessionId, $tunnelId);
```

### Available per-type statics

| Method | Type byte | Payload |
|---|---|---|
| `FrameEncoder::data(int $seq, string $payload)` | `0x05` | Raw bytes |
| `FrameEncoder::clientConnect(int $seq, string $clientId, string $sessionId)` | `0x03` | JSON `{client_id, session_id}` |
| `FrameEncoder::clientDisconnect(int $seq, string $clientId)` | `0x04` | JSON `{client_id}` |
| `FrameEncoder::heartbeat(int $seq)` | `0x06` | Empty |
| `FrameEncoder::disconnected(int $seq, string $reason)` | `0x07` | JSON `{reason}` |
| `FrameEncoder::error(int $seq, string $code, string $message)` | `0x08` | JSON `{code, message}` |

The handshake JSON-text helpers are also available statically as
`FrameEncoder::encodeHelloStatic(...)` / `encodeHelloAckStatic(...)`, and
`FrameEncoder::decode(string $bytes): ?RelayFrame` exists as a one-shot
convenience (it runs a throwaway decoder).

All binary factories take `$seq` (the channel id / request id for the frame
class they emit) as the first argument; channel ids are caller-managed and
allocated by the Hub at `CLIENT_CONNECT` time.

## Complete example

```php
use Phlix\Hub\Relay\FrameDecoder;
use Phlix\Hub\Relay\FrameEncoder;
use Phlix\Shared\Relay\RelayFrameType;

$decoder = new FrameDecoder();

foreach ($decoder->decodeAll($wsMessageBytes) as $frame) {
    match ($frame->type) {
        RelayFrameType::DATA => handleData($frame),
        RelayFrameType::HEARTBEAT => $tunnel->send(FrameEncoder::heartbeat(0)),
        RelayFrameType::DISCONNECTED, RelayFrameType::ERROR => handleTunnelSignal($frame),
        default => $tunnel->close(1011, 'unhandled frame type'),
    };
}

// Send a DATA frame on a client's channel:
$out = FrameEncoder::data($clientChannelId, "\x00\x01\x02\x03");
```
