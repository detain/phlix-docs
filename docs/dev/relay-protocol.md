---
title: Relay Protocol Specification
description: The shipped relay wire contract — rewritten against the FrameCodec and RelayFrameType single source of truth in phlix-shared
---

# Relay Protocol Specification

**Version:** 1.1
**Status:** Implemented — matches shipped code
**Audience:** Developers working on the relay tunnel

**Revision note (2026-11-27):** this page was rewritten against the shipped
wire SSOT — `Phlix\Shared\Relay\FrameCodec` and `Phlix\Shared\Relay\RelayFrameType`
in [`detain/phlix-shared`](https://github.com/detain/phlix-shared). The previous
1.0 text described a pre-implementation sketch (leading type byte, four-byte
length field, a `PING`/`PONG` pair, a `REGISTER` frame) that never shipped.

---

## Overview — Relay Protocol

The relay tunnel enables remote clients to reach a `phlix-server` instance that is behind a NAT or firewall without any port forwarding on the server side.

The server opens a **persistent WebSocket connection** to the Hub's relay endpoint. The Hub multiplexes inbound HTTP requests from remote clients over this tunnel and proxies responses back.

This is the same pattern as `frp`, `ngrok`, or `cloudflared` but implemented in PHP/Workerman.

**Key distinction from heartbeat:** The heartbeat connection is a periodic HTTPS POST call from the server to the Hub (60-second interval, `PHLIX_HUB_HEARTBEAT_INTERVAL`). The relay tunnel is a persistent WebSocket connection initiated by the server to the Hub, used to carry arbitrary HTTP traffic bidirectionally.

---

## Architecture

```text
Client (remote)                    Hub                       Server (behind NAT)
     |                              |                              |
     |  HTTPS request to           |                              |
     |  https://<id>.phlix.media/* |                              |
     | ---------------------------->                              |
     |                              |  HTTP_REQUEST frame        |
     |                              | ---------------------------->
     |                              |                              |
     |                              |  HTTP_RESPONSE chunks       |
     |                              | <----------------------------
     |  HTTPS response             |                              |
     | <------------------------------                             |
```

The Hub terminates server tunnels on a dedicated relay listener
(`Phlix\Hub\Relay\RelayWorker`, port `:8802` by default; plaintext `ws://`
unless TLS is enabled on both sides) and faces remote clients on the client
relay listener (`:8803`). See [architecture-hub.md](architecture-hub.md) for
the port map.

---

## Connection Lifecycle

### Server initiates

1. Server starts `RelayApplication` when `PHLIX_RELAY_ENABLED=true` and a stored enrollment (`hub-enrollment.json`) is present.
2. `RelayConsumer` dials the Hub relay endpoint. The URL is normally derived from the enrollment's `hub_base_url` plus port `8802` (`config/relay.php` `hub_relay_ws_url` overrides it). With `PHLIX_RELAY_TLS=1` (and `HUB_RELAY_TLS=true` on the Hub) the dial is `wss://`; `PHLIX_RELAY_REQUIRE_TLS=1` refuses plaintext dials outright.
3. Immediately after the WebSocket upgrade, the server sends a `hello` message as **JSON text** carrying its enrollment JWT (this handshake is not binary-framed):

   ```json
   {"type":"hello","enrollment_jwt":"<jwt>","server_id":"<server-uuid>"}
   ```

4. The Hub validates the JWT and associates the connection with the server's `relay_session` DB record, then answers with a `hello_ack` JSON-text message:

   ```json
   {"type":"hello_ack","relay_session_id":"<uuid>","tunnel_id":"<uuid>"}
   ```

5. Only after `hello_ack` does the tunnel enter **binary frame mode**. A missing, garbage, or late ack closes the connection and schedules a reconnect (the server enforces a bounded HELLO-ACK deadline — see `RelayConsumer::HELLO_ACK_TIMEOUT_SECONDS`).

### Normal operation

1. Hub receives an inbound HTTPS request for `https://<id>.phlix.media/...`.
2. Hub emits an `HTTP_REQUEST` frame (0x10) on the server's tunnel. The 4-byte header field carries a **per-request id** (it is a channel tag, not a counter; see Wire Format).
3. Server decodes the `RelayHttpRequest` envelope, dispatches it locally through its `Router`, and streams the answer back as one or more `HTTP_RESPONSE` frames (0x11), each carrying a single tagged chunk (HEAD, BODY×n, END).
4. Hub proxies the reassembled response back to the client.
5. A client hanging up mid-request makes the Hub emit `HTTP_CANCEL` (0x12) with an empty payload and the same request id, so the server can abandon the in-flight dispatch.

### Keep-alive

- Both sides send `HEARTBEAT` frames (0x06): empty payload, tunnel-scoped (channel field 0).
- The server sends on the `PHLIX_RELAY_PING_INTERVAL` cadence (default 30 s). Silence judged against one Hub heartbeat cycle plus `PHLIX_RELAY_PING_TIMEOUT` (default 10 s) marks the connection dead.
- Server auto-reconnects starting at `PHLIX_RELAY_RECONNECT_DELAY` seconds (default 5) with exponential backoff up to `PHLIX_RELAY_RECONNECT_MAX_DELAY` (default 300 s) and ±`PHLIX_RELAY_RECONNECT_JITTER_FACTOR` (default 0.3) jitter.

---

## Wire Format

All binary frames share the same structure — all integers big-endian,
7 bytes of header + payload (canonical encoder:
`Phlix\Shared\Relay\FrameCodec::encode()`):

```text
[4B channel id (uint32)][1B frame type][2B payload length (uint16)][payload bytes]
```

- Maximum payload: **65 535 bytes** (`FrameCodec::MAX_PAYLOAD_LENGTH`). A larger payload throws `InvalidArgumentException` at encode time — never a silently truncated frame.
- The 4-byte leading field is named `seq` in code (historical alias from the pre-multiplexing sketch); its settled wire meaning is a **channel id** for client-scoped frames. The Hub allocates channel ids (1, 2, 3, …) per client at `CLIENT_CONNECT` time:
  - `CLIENT_CONNECT` / `CLIENT_DISCONNECT` / `DATA` — channel id of the owning client.
  - `HEARTBEAT` / `DISCONNECTED` / `ERROR` — tunnel-scoped, channel id 0.
  - `HTTP_REQUEST` / `HTTP_RESPONSE` / `HTTP_CANCEL` — the field carries a per-request id, not a client channel.
  - A `$seq` value outside 0..0xFFFFFFFF is rejected with `InvalidArgumentException` (fail-fast guard in `FrameCodec::encode()` — the field could not be encoded otherwise).
- `HELLO` and `HELLO_ACK` are **not** binary-framed: they are JSON text exchanged in the handshake before binary mode is entered.

### Frame Types

Values are the `Phlix\Shared\Relay\RelayFrameType` enum cases (single source of truth; `phlix-shared/tests/Relay/FrameCodecTest.php` pins the documented table against the enum):

| Byte | Name | Direction | Payload |
| ---- | ---- | --------- | ------- |
| `0x01` | `HELLO` | Server → Hub | — (JSON text, pre-binary mode: `{"type","enrollment_jwt","server_id"}`) |
| `0x02` | `HELLO_ACK` | Hub → Server | — (JSON text, pre-binary mode: `{"type","relay_session_id","tunnel_id"}`) |
| `0x03` | `CLIENT_CONNECT` | Hub → Server | JSON `{"client_id","session_id"}` (observability only — routing is keyed on the channel id) |
| `0x04` | `CLIENT_DISCONNECT` | Hub → Server | JSON `{"client_id"}` |
| `0x05` | `DATA` | Client ↔ Hub ↔ Server | Raw tunneled bytes |
| `0x06` | `HEARTBEAT` | Either ↔ Either | Empty |
| `0x07` | `DISCONNECTED` | Hub → Client | JSON `{"reason"}` — the server-side tunnel closed; the client should reconnect |
| `0x08` | `ERROR` | Hub ↔ Server / Client | JSON `{"code","message"}` |
| `0x09`–`0x0F` | *retired federation wire types* | — | Decode-compat only (`@deprecated` 0.49.1 era) — never emitted on this lane |
| `0x10` | `HTTP_REQUEST` | Hub → Server | JSON `RelayHttpRequest` envelope, or one tagged chunk: HEAD / BODY / END (see below) |
| `0x11` | `HTTP_RESPONSE` | Server → Hub | One tagged chunk: HEAD / BODY / END (see below) |
| `0x12` | `HTTP_CANCEL` | Hub → Server | Empty — same request id as the `HTTP_REQUEST` being abandoned |

### HTTP Request payload (`HTTP_REQUEST`, 0x10)

Carried by `Phlix\Shared\Relay\RelayHttpRequest`. The body is base64-encoded so arbitrary bytes survive the JSON text encoding; everything else is plain JSON:

```json
{
  "method": "GET",
  "path": "/api/v1/libraries",
  "query": "limit=20&offset=0",
  "headers": { "Accept": "application/json" },
  "body": ""
}
```

That single-frame form is the small-request case (empty body, or a whole
encoded envelope of at most 65 535 bytes). A larger request is **chunked,
never rejected**: the hub splits it into tagged `HTTP_REQUEST` chunks via
`Phlix\Shared\Relay\RelayHttpRequestCodec` — the same head/body/end mechanic
as the response side below. Each chunk is one `HTTP_REQUEST` frame whose
payload begins with a tag byte, and every chunk of a request shares the one
request id:

| Tag | Meaning | Chunk data |
| --- | ------- | ---------- |
| `0x01` HEAD | exactly one, first | JSON `RelayHttpRequestHead`: `{"method","path","query","headers"}` — no body; `Content-Length` carries the full body size |
| `0x02` BODY | zero or more | Raw body slice (≤ 65 534 bytes after the tag byte; streamed bodies skip the envelope's base64 encoding) |
| `0x03` END | exactly one, last | Empty — the request is complete (bytes after the tag are malformed and rejected) |

The 65 535-byte limit is therefore a **per-frame** law (`encode()` throws
past it, as above), not a bound on the request envelope as a whole. The only
413 on the relay request path is **consumer-side at the server**:
`RelayConsumer` reassembles the chunks under a 25 MiB cap
(`MAX_REASSEMBLED_REQUEST_BODY = 26214400`) — an accumulator that would grow
past it is discarded and the request answered
`413 "relay request body too large"`. The producer (hub) has no size-based
rejection. The trust gate runs on the RECONSTITUTED envelope: the head alone
is shape-parsed only (`RelayHttpRequestHead::fromJsonGated()` exists for
consumers holding just a head); the server calls `assertSafe()` when the
accumulated HEAD+BODY stream is reassembled into `RelayHttpRequest` before
dispatch.

`HTTP_REQUEST` crosses a trust boundary: the method allowlist, path
traversal/encoding denylist, control-byte screen, and stripped-header set live
in `RelayHttpRequest` alone (`fromJson()` ends in `assertSafe()`), and every
consumer deserializing untrusted wire bytes inherits them.

### HTTP Response payload (`HTTP_RESPONSE`, 0x11)

Each frame's payload is one chunk tagged by a leading byte, defined by
`Phlix\Shared\Relay\RelayHttpResponseCodec` (the tag sits inside the payload —
the binary framer sees opaque bytes):

| Tag | Meaning | Chunk data |
| --- | ------- | ---------- |
| `0x01` HEAD | exactly one, first | JSON `RelayHttpResponseHead`: `{"status":200,"headers":{...},"bodyLength":27\|null}` |
| `0x02` BODY | zero or more | Raw body slice (≤ 65 534 bytes after the tag byte) |
| `0x03` END | exactly one, last | Empty — the sole completion signal when `bodyLength` is null (streaming) |

A response larger than one frame streams across several `HTTP_RESPONSE`
frames without buffering the whole body in a single payload.

---

## Handshake messages (text mode)

Exact shapes from `FrameCodec::encodeHello()` / `encodeHelloAck()`
(JSON-encoded with `JSON_THROW_ON_ERROR`; sent as WebSocket **text** messages
before binary mode, both on channel 0):

```json
{"type":"hello","enrollment_jwt":"<jwt>","server_id":"<server-uuid>"}
{"type":"hello_ack","relay_session_id":"<relay-session-uuid>","tunnel_id":"<tunnel-uuid>"}
```

There is no `REGISTER` frame — that was sketch-era vocabulary, never shipped.

---

## Server-side Components

### `Phlix\Shared\Relay\FrameCodec` — the wire SSOT

Pure-static canonical codec in the shared package. `phlix-server`'s framer
delegates its encode legs here byte-for-byte since shared v0.56.0.

```php
use Phlix\Shared\Relay\FrameCodec;
use Phlix\Shared\Relay\RelayFrameType;

$bytes  = FrameCodec::encode(RelayFrameType::DATA, $channelId, $payload);
$hello  = FrameCodec::encodeHello($enrollmentJwt, $serverId);
$ack    = FrameCodec::encodeHelloAck($relaySessionId, $tunnelId);
```

`decode()` is deliberately **not** unified in `FrameCodec` (the server's
skip-oracle and the hub's throw-on-unknown semantics stay per-repo — see the
class docblock). `FrameCodecWireAdapter` wraps the statics into the
`RelayWireCodecInterface` object seam for injection; its `decode()` fails
loudly because the repo decoder owning the connection's buffer is the right
decoder for inbound bytes.

### `Phlix\Hub\RelayMessageFramer` (in phlix-server)

The server's WS binary framer (`src/Hub/RelayMessageFramer.php`), implements
`RelayWireCodecInterface`; every encode leg delegates to `FrameCodec`.

```php
$framer = new RelayMessageFramer();
$bytes  = $framer->encode(RelayFrameType::DATA, $channelId, $payload);
$frame  = $framer->decode($bufferBytes);  // RelayFrame | null

// null from decode() is ambiguous ("incomplete" vs "unknown type"):
$skipLen = $framer->unknownFrameLength($bufferBytes, $skippedTypeByte);
// $skipLen > 0  => a complete frame with an unrecognized type byte sits at
// the buffer head; consume exactly $skipLen bytes and keep draining.
```

### `Phlix\Hub\RelayConsumer`

Maintains the WSS connection: dial, hello/hello-ack ceremony, binary-mode frame
dispatch (locally via `Router`), heartbeat emission/tracking, and bounded
exponential-backoff reconnect.

### `Phlix\Hub\RelayApplication`

Workerman Worker wrapper providing the timer context.

### `Phlix\Hub\RelayConfig`

Configuration from `config/relay.php` / environment variables.

### Hub side

The Hub's streaming decoder/encoder are `Phlix\Hub\Relay\FrameDecoder` /
`FrameEncoder` — see [docs/dev/relay/frame-decoder.md](relay/frame-decoder.md).

---

## Error Handling

| Scenario | Behavior |
| -------- | -------- |
| Connection drop | `RelayConsumer` schedules a reconnect with exponential backoff (base `PHLIX_RELAY_RECONNECT_DELAY`) |
| `hello` rejected / `hello_ack` missing, garbage, or past the deadline | Connection closed, reconnect scheduled |
| Local router throws | `RelayConsumer` returns HTTP 500 over the tunnel |
| Incomplete binary frame | Buffer retained until more data arrives |
| Unknown frame type (server) | `decode()` yields null; `unknownFrameLength()` lets the consumer skip the complete unknown frame — logged and discarded, tunnel keeps draining (forward-compat) |
| Unknown frame type (hub) | `InvalidFrameTypeException` (code 1011) — the tunnel/connection is closed cleanly |
| Payload over 65 535 bytes | `InvalidArgumentException` raised by `encode()` before any byte hits the socket |
| `seq` outside 0..0xFFFFFFFF | `InvalidArgumentException` raised by `encode()` / `RelayFrame` (fail-fast) |

---

## Database

Hub-side `relay_sessions` table (`migrations/004_relay_sessions.sql`) tracks one row per open tunnel:

- `id` — UUID of the relay session (also echoed in `hello_ack` as `relay_session_id`)
- `server_id` — FK to `servers.id`
- `worker_node` — which Hub worker terminates this WebSocket (multi-node deployments)
- `opened_at` / `closed_at` — DATETIME bounds; `close_reason` populated on disconnect
- `last_frame_at` — Unix timestamp of last activity (added by `migrations/012_enrolled_at_and_last_frame_at.sql`)
- `bytes_in` / `bytes_out` — byte counters

---

## See Also

- [docs/dev/relay/frame-decoder.md](relay/frame-decoder.md) — Hub-side streaming decoder / encoder reference
- [docs/dev/architecture-hub.md](architecture-hub.md) — Hub listeners and port map
- [docs/dev/pairing-protocol.md](pairing-protocol.md) — Pairing and enrollment (source of the JWT)
- `config/relay.php` — Configuration reference
- `docs/reference/env-vars.md` — Environment variable reference
