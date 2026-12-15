// Host and guest pairing over PeerJS. The reference module from docs/STUN-p2p-spec.md, which
// says why each rule below is there, with the relay fallback from docs/CFTURN-p2p-spec.md: a
// guest whose direct attempt is unreachable tries once more with Cloudflare's relay servers,
// fetched at run time from api/turn.js. The page itself never holds a relay URL or key.
// Plain script: this project does not use ES modules, so exports go on window.P2P.
// In step with the app's flutter/lib/sync/peer.dart.
(function () {
  const PEERJS_URL = "https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js";
  const PEER_PREFIX = "sgbus-sync-";
  const CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXYZ23456789";
  const CODE_LENGTH = 6;
  const PROTOCOL_VERSION = 1;
  const CONNECT_TIMEOUT_MS = 15000;

  // Supplying `config` replaces PeerJS's default, which includes PeerJS's own
  // public relay. STUN only, unless a guest's relay attempt adds Cloudflare's.
  const STUN_SERVERS = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
  ];
  const TURN_ENDPOINT = "/api/turn";
  const TURN_FETCH_TIMEOUT_MS = 5000;
  const RELAY_TIMEOUT_MS = 20000; // the relay's allocation adds a little time

  // Every new Peer goes through this.
  function peerOptions(iceServers = STUN_SERVERS) {
    return { debug: 0, config: { iceServers } };
  }

  const BROKER_ERRORS = new Set([
    "network", "server-error", "socket-error", "socket-closed", "disconnected",
  ]);

  /* ---- codes ---- */

  function generateCode() {
    // Bytes at or above this would make some characters likelier than others.
    const limit = 256 - (256 % CODE_ALPHABET.length);
    let code = "";
    while (code.length < CODE_LENGTH) {
      const [byte] = crypto.getRandomValues(new Uint8Array(1));
      if (byte < limit) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
    }
    return code;
  }

  function normaliseCode(input) {
    return String(input || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);
  }

  function isValidCode(input) {
    const code = normaliseCode(input);
    return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));
  }

  /* ---- library ---- */

  // Loaded only when somebody starts a sync, so the rest of the app never waits on it.
  let peerLibrary = null;

  function loadPeerJs() {
    if (peerLibrary) return Promise.resolve(peerLibrary);
    if (window.Peer) return Promise.resolve((peerLibrary = window.Peer));

    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = PEERJS_URL;
      script.async = true;
      script.onload = () =>
        window.Peer ? resolve((peerLibrary = window.Peer)) : reject(new Error("PeerJS did not define Peer"));
      script.onerror = () => reject(new Error(I18n.t('p2p.noPeerjs', 'Could not load PeerJS')));
      document.head.appendChild(script);
    });
  }

  function describePeerError(error) {
    switch (error?.type) {
      case "peer-unavailable":
        return I18n.t('p2p.nobody', 'Nobody is showing that code. Check it and try again.');
      case "unavailable-id":
        return I18n.t('p2p.inUse', 'That code is already in use. Generate a new one.');
      case "network":
      case "server-error":
      case "socket-error":
      case "socket-closed":
        return I18n.t('p2p.noService', 'Cannot reach the pairing service. Everything else still works.');
      case "browser-incompatible":
        return I18n.t('p2p.noP2p', 'This browser cannot make peer-to-peer connections.');
      default:
        return I18n.t('p2p.failed', 'The connection failed.');
    }
  }

  /* ---- relay ---- */

  let relayCache = null; // { iceServers, expiresAt }, in memory only: never localStorage

  function hasTurn(iceServers) {
    return iceServers.some((s) => s && [].concat(s.urls).some((u) => /^turns?:/.test(String(u))));
  }

  // STUN plus Cloudflare's relay servers, or null if the relay is unavailable for any
  // reason (switched off, rate limited, offline, a bad answer).
  async function getRelayIceServers() {
    if (relayCache && Date.now() < relayCache.expiresAt) return relayCache.iceServers;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TURN_FETCH_TIMEOUT_MS);
    try {
      const r = await fetch(TURN_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        signal: controller.signal,
      });
      if (!r.ok) return null;
      const { iceServers, ttl } = await r.json();
      if (!Array.isArray(iceServers) || !hasTurn(iceServers)) return null;

      const list = [...STUN_SERVERS, ...iceServers];
      // Reused until 10 minutes before they expire.
      relayCache = { iceServers: list, expiresAt: Date.now() + Math.max(0, (Number(ttl) || 0) - 600) * 1000 };
      return list;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // Whether a link's chosen path goes through a relay, on either side.
  async function isRelayed(link) {
    const pc = link?.peerConnection;
    if (!pc) return false;
    try {
      const stats = await pc.getStats();
      let pair = null;
      stats.forEach((s) => {
        if (s.type === "transport" && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId);
      });
      if (!pair) {
        stats.forEach((s) => {
          if (s.type === "candidate-pair" && s.nominated && s.state === "succeeded") pair = s;
        });
      }
      if (!pair) return false;
      const local = stats.get(pair.localCandidateId);
      const remote = stats.get(pair.remoteCandidateId);
      return local?.candidateType === "relay" || remote?.candidateType === "relay";
    } catch {
      return false;
    }
  }

  /* ---- shared ---- */

  class Connection extends EventTarget {
    constructor() {
      super();
      this.peer = null;
      this.status = "idle";
    }

    setStatus(status, detail = {}) {
      this.status = status;
      this.dispatchEvent(new CustomEvent("status", { detail: { status, ...detail } }));
    }

    bindLink(link) {
      // A link that closes without ever opening never reached the other device.
      let everOpened = false;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        this.onLinkClosed(link, everOpened);
      };

      link.on("open", () => {
        everOpened = true;
        this.onLinkOpen(link);
      });
      link.on("data", (message) => {
        if (!message || typeof message !== "object" || typeof message.type !== "string") return;
        this.dispatchEvent(new CustomEvent("message", { detail: { message, from: link.peer } }));
      });
      link.on("close", finish);
      link.on("error", finish);
    }

    // The broker socket can drop while channels stay up. Re-register under the
    // same id, backing off while it keeps failing.
    watchBroker() {
      const peer = this.peer;
      let delay = 1000;
      peer.on("open", () => { delay = 1000; });
      peer.on("disconnected", () => {
        setTimeout(() => {
          if (this.peer === peer && !peer.destroyed && peer.disconnected) peer.reconnect();
        }, delay);
        delay = Math.min(delay * 2, 30000);
      });
    }

    destroyPeer() {
      // Cleared first, so the disconnect that destroy() causes is not retried.
      const peer = this.peer;
      this.peer = null;
      peer?.destroy();
    }
  }

  /* ---- host ---- */

  class Host extends Connection {
    constructor({ maxGuests = 1 } = {}) {
      super();
      this.maxGuests = maxGuests;
      this.links = new Map(); // guest peer id -> open link
    }

    async start(code) {
      const Peer = await loadPeerJs();
      this.code = code;
      this.setStatus("connecting");

      this.peer = new Peer(PEER_PREFIX + code, peerOptions());
      this.watchBroker();

      this.peer.on("open", () => this.refreshStatus());
      this.peer.on("connection", (link) => {
        if (this.maxGuests === 1) {
          // The newcomer replaces the incumbent.
          for (const old of [...this.links.values()]) this.drop(old);
        } else if (this.links.size >= this.maxGuests) {
          link.on("open", () => {
            link.send({ type: "full" });
            link.close({ flush: true });
          });
          return;
        }
        this.bindLink(link);
      });
      this.peer.on("error", (error) => {
        if (error?.type === "unavailable-id") {
          this.setStatus("error", { message: describePeerError(error), taken: true });
          return;
        }
        // Guests already attached do not need the broker.
        if (this.links.size > 0 && BROKER_ERRORS.has(error?.type)) return;
        this.setStatus("error", { message: describePeerError(error) });
      });
    }

    onLinkOpen(link) {
      this.links.set(link.peer, link);
      this.dispatchEvent(new CustomEvent("join", { detail: { id: link.peer, metadata: link.metadata } }));
      this.refreshStatus();
    }

    onLinkClosed(link) {
      // Links this end dropped, and links that never opened, are not in the map.
      if (this.links.get(link.peer) !== link) return;
      this.links.delete(link.peer);
      this.dispatchEvent(new CustomEvent("leave", { detail: { id: link.peer } }));
      this.refreshStatus();
    }

    // A guest that dropped and one that never came look the same from here.
    refreshStatus() {
      this.setStatus(this.links.size > 0 ? "connected" : "waiting");
    }

    // Removed before closing: close() emits "close" synchronously.
    drop(link) {
      this.links.delete(link.peer);
      link.close();
    }

    // To one guest when `to` is given, otherwise to all of them.
    send(message, to) {
      for (const [id, link] of this.links) {
        if (to && id !== to) continue;
        try {
          link.send(message);
        } catch {
          // Closed between the check and the send; its close handler reports it.
        }
      }
    }

    close() {
      for (const link of [...this.links.values()]) this.drop(link);
      this.destroyPeer();
      this.setStatus("idle");
    }
  }

  /* ---- guest ---- */

  class Guest extends Connection {
    constructor() {
      super();
      this.link = null;
      this.timer = null;
    }

    // `iceServers` left out is STUN only; the relay attempt passes getRelayIceServers()'s.
    async connect(code, metadata, { iceServers, timeoutMs = CONNECT_TIMEOUT_MS } = {}) {
      const Peer = await loadPeerJs();
      this.setStatus("connecting");

      this.peer = new Peer(peerOptions(iceServers));
      this.watchBroker();

      // Nothing errors when ICE cannot find a path; it just keeps trying.
      this.timer = setTimeout(() => {
        if (this.status !== "connecting") return;
        this.hangUp();
        this.setStatus("unreachable");
      }, timeoutMs);

      // once, not on: a broker reconnect fires "open" again.
      this.peer.once("open", () => {
        this.link = this.peer.connect(PEER_PREFIX + code, { reliable: true, metadata });
        this.bindLink(this.link);
      });
      this.peer.on("error", (error) => {
        if (this.status === "connected" && BROKER_ERRORS.has(error?.type)) return;
        this.hangUp();
        this.setStatus("error", { message: describePeerError(error) });
      });
    }

    onLinkOpen(link) {
      if (link !== this.link) return;
      clearTimeout(this.timer);
      this.setStatus("connected");
      this.send({ type: "hello", v: PROTOCOL_VERSION });
    }

    onLinkClosed(link, everOpened) {
      if (link !== this.link) return;
      this.link = null;
      this.setStatus(everOpened ? "dropped" : "unreachable");
    }

    send(message) {
      if (!this.link?.open) return;
      try {
        this.link.send(message);
      } catch {
        // As on the host.
      }
    }

    // Leaving on purpose: `bye` first, and a flushed close so it arrives.
    leave() {
      this.send({ type: "bye" });
      clearTimeout(this.timer);
      const link = this.link;
      const peer = this.peer;
      this.link = null;
      this.peer = null;
      link?.close({ flush: true });
      setTimeout(() => peer?.destroy(), 1000);
      this.setStatus("idle");
    }

    hangUp() {
      clearTimeout(this.timer);
      const link = this.link;
      this.link = null;
      link?.close();
      this.destroyPeer();
    }

    close() {
      this.hangUp();
      this.setStatus("idle");
    }
  }

  window.P2P = {
    Host, Guest, generateCode, normaliseCode, isValidCode, CODE_LENGTH, PROTOCOL_VERSION,
    getRelayIceServers, isRelayed, RELAY_TIMEOUT_MS,
  };
})();
