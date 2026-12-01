/*
 * Remorse Chess: the link between two browsers for online play.
 * Uses PeerJS (WebRTC, browser to browser; PeerJS's free public server only introduces the two).
 * This file only carries messages; ui.js decides what they mean.
 *
 *   RemorseNet.host(id, handlers)  - open a game under this id (null = make a new id)
 *   RemorseNet.join(id, handlers)  - connect to the host with this id
 *   RemorseNet.send(msg)           - send a message to the other browser
 *   RemorseNet.close()             - leave
 * handlers: {id(peerId), connected(), message(msg), status(text, ok)}
 */
(function () {
  'use strict';
  const PREFIX = 'rcbsv01-';
  const RETRY_MS = 3000;
  let peer = null, conn = null, role = null, hostId = null, h = {}, retryTimer = null, closed = true;

  const available = () => typeof window.Peer === 'function';
  const newId = () => PREFIX + Math.random().toString(36).slice(2, 10);
  const status = (text, ok) => h.status && h.status(text, !!ok);

  function close() {
    closed = true;
    clearTimeout(retryTimer);
    if (conn) try { conn.close(); } catch (e) { /* already closed */ }
    if (peer) try { peer.destroy(); } catch (e) { /* already gone */ }
    peer = conn = role = hostId = null;
  }

  function wire(c) {
    c.on('open', () => {
      if (conn && conn !== c) try { conn.close(); } catch (e) { /* replaced */ }
      conn = c;
      status('Connected.', true);
      h.connected && h.connected();
    });
    c.on('data', (msg) => { if (c === conn && h.message) h.message(msg); });
    c.on('close', () => {
      if (c !== conn || closed) return;
      conn = null;
      if (role === 'host') status('Your friend left. Waiting for them to open the link again…');
      else { status('Connection lost. Reconnecting…'); retryTimer = setTimeout(connectToHost, RETRY_MS); }
    });
    c.on('error', () => {});
  }

  function makePeer(id, onOpen) {
    peer = id ? new window.Peer(id) : new window.Peer();
    peer.on('open', onOpen);
    if (role === 'host') peer.on('connection', wire);
    peer.on('disconnected', () => { if (!closed && peer && !peer.destroyed) peer.reconnect(); });
    peer.on('error', (err) => {
      if (closed) return;
      if (err.type === 'unavailable-id') {
        // After a reload the old id can stay registered for a little while.
        status('Reopening the game…');
        try { peer.destroy(); } catch (e) { /* gone */ }
        retryTimer = setTimeout(() => makePeer(id, onOpen), RETRY_MS);
      } else if (err.type === 'peer-unavailable') {
        status('The host is not online. Retrying…');
        retryTimer = setTimeout(connectToHost, RETRY_MS);
      } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        status('Cannot reach the connection server. Retrying…');
      } else status('Connection problem: ' + err.type + '.');
    });
  }

  function host(id, handlers) {
    close();
    closed = false;
    h = handlers || {};
    role = 'host';
    hostId = id || newId();
    status('Opening the game…');
    makePeer(hostId, () => {
      h.id && h.id(hostId);
      status(conn ? 'Connected.' : 'Waiting for your friend to open the link…', !!conn);
    });
    return hostId;
  }

  function connectToHost() {
    if (closed || !peer || peer.destroyed) return;
    if (peer.disconnected) { peer.reconnect(); retryTimer = setTimeout(connectToHost, RETRY_MS); return; }
    wire(peer.connect(hostId, { reliable: true }));
  }

  function join(id, handlers) {
    close();
    closed = false;
    h = handlers || {};
    role = 'guest';
    hostId = id;
    status('Connecting to the host…');
    makePeer(null, () => connectToHost());
  }

  function send(msg) {
    if (conn && conn.open) { conn.send(msg); return true; }
    return false;
  }

  window.RemorseNet = {
    available, host, join, send, close,
    connected: () => !!(conn && conn.open),
    role: () => role,
  };
})();
