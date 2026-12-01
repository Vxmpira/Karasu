// Connects to aisstream.io and keeps the Fleet current.
// The key stays on the server: aisstream does not allow browsers to connect directly.
//
// The service is free and makes no uptime promise. It fails in four ways, and each one is handled here:
//   it does not answer the handshake      -> the handshake times out and we try again
//   it refuses new connections (HTTP 429) -> we wait longer before the next try, so we are not part of the problem
//   it connects and then says nothing     -> the watchdog drops the socket after `quietMs` and starts again
//   it stops mid-stream                   -> the same watchdog
// This file never invents a position. When the feed is down it says so, and the rest of the server decides
// what to show from the real positions already received.
import WebSocket from "ws";

const URL_DEFAULT = "wss://stream.aisstream.io/v0/stream";
const DAY = 86_400_000;

export function startAis(fleet, {
  key, url = URL_DEFAULT, boxes = [[[-90, -180], [90, 180]]], log = console.log, now = Date.now,
  quietMs = 45_000,      // a world-wide subscription sends many messages a second, so this long with none means the stream is dead
  firstDelay = 5_000,    // wait before the first retry; it doubles up to maxDelay
  maxDelay = 60_000,
  limitedDelay = 120_000, // wait at least this long after the provider says we are connecting too often
  steadyMs = 60_000,     // data has to flow this long before the retry wait goes back to firstDelay
  watchEvery = 5_000,
  onDown = null,         // called once each time a live feed stops, so the last picture can be saved
} = {}) {
  const state = { live: false, reason: key ? "connecting" : "no key", why: null, connects: 0, lastError: null, lastData: 0, liveSince: 0, downSince: 0, retryAt: 0, drops: [], stop, status };
  let ws = null, timer = null, sweep = null, watch = null, stopped = false, delay = firstDelay;
  if (!key) return state;

  function connect() {
    if (stopped) return;
    state.connects++; state.retryAt = 0;
    let opened = 0, heard = 0, got = 0, limited = false, silent = false;
    const sock = ws = new WebSocket(url, { perMessageDeflate: true, handshakeTimeout: 15000 });
    sock.heardAt = () => heard; sock.quiet = () => { silent = true; };
    sock.on("open", () => {
      // The subscription must arrive within 3 seconds of connecting or the service closes the socket.
      sock.send(JSON.stringify({ APIKey: key, BoundingBoxes: boxes, FilterMessageTypes: ["PositionReport", "ShipStaticData"] }));
      opened = heard = now();
      if (!state.live) state.reason = "subscribed, waiting for data"; // `why` keeps the last failure until positions arrive
    });
    sock.on("message", (raw) => {
      heard = now();
      let env; try { env = JSON.parse(raw.toString()); } catch { return; }
      if (env.error || env.Error) { state.lastError = String(env.error || env.Error); state.reason = state.lastError; log("[ais] service said:", state.lastError); return; }
      if (!fleet.apply(env)) return;
      state.lastData = heard; if (!got) got = heard;
      if (!state.live) { state.live = true; state.liveSince = heard; state.reason = "live"; state.why = null; log("[ais] live: ship positions are arriving"); }
      if (delay !== firstDelay && heard - got >= steadyMs) delay = firstDelay;
    });
    sock.on("error", (e) => { state.lastError = e.message; if (/\b429\b/.test(e.message)) limited = true; });
    sock.on("close", (code) => {
      const t = now();
      if (state.live) { state.live = false; state.downSince = t; state.drops = state.drops.filter((d) => t - d < DAY); state.drops.push(t); if (onDown && !stopped) { try { onDown(); } catch { /* saving is best effort */ } } }
      if (stopped) return;
      const why = limited ? "the provider is limiting new connections"
        : !opened ? "the provider did not answer"
        : !got ? "the provider connected and sent no positions"
        : silent ? "the provider stopped sending positions" : "the provider closed the connection";
      const waitMs = Math.round((limited ? Math.max(delay, limitedDelay) : delay) * (1 + Math.random() * 0.2));
      state.reason = "reconnecting"; state.why = why; state.retryAt = t + waitMs;
      log(`[ais] ${why}${code && code !== 1006 ? ` (code ${code})` : ""}${opened ? ` after ${Math.round((t - opened) / 1000)}s` : ""}, trying again in ${Math.round(waitMs / 1000)}s`);
      timer = setTimeout(connect, waitMs); delay = Math.min(delay * 2, maxDelay);
    });
  }

  /** Drops a socket that is open and has gone quiet. Closing it sends the code down the one reconnect path. */
  function check() {
    if (stopped || !ws || ws.readyState !== WebSocket.OPEN) return;
    const heard = ws.heardAt();
    if (heard && now() - heard > quietMs) { ws.quiet(); ws.terminate(); }
  }

  /** What the admin page shows. */
  function status(t = now()) {
    state.drops = state.drops.filter((d) => t - d < DAY);
    return { live: state.live, reason: state.reason, why: state.why, connects: state.connects, lastData: state.lastData || null,
      liveSince: state.live ? state.liveSince : null, downSince: state.live ? null : state.downSince || null,
      retryAt: state.live ? null : state.retryAt || null, drops24: state.drops.length, lastError: state.lastError };
  }

  function stop() { stopped = true; clearTimeout(timer); clearInterval(sweep); clearInterval(watch); try { ws && ws.terminate(); } catch { /* already closed */ } }
  sweep = setInterval(() => fleet.prune(), 15 * 60 * 1000); sweep.unref();
  watch = setInterval(check, watchEvery); watch.unref();
  connect();
  return state;
}
