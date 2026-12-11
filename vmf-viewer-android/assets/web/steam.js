// Anonymous Steam connection: just enough to read the TF2 dedicated server's depot.
// The connection manager (CM) speaks protobuf messages over a WebSocket; content comes from the CDN over HTTPS.
// `net` supplies the transport: {WebSocket, http(url) -> Promise<Uint8Array>, cmList() -> Promise<[host:port]>,
// optional cmUrl(host:port) -> WebSocket URL (the app's local relay: CMs refuse a WebSocket that carries a page's Origin)}.

import { pbDecode, pbEncode, pb, gunzip, unzipFirst, parseManifest } from './steamproto.js';
import { parseKeyValues } from './vmf.js';

export const TF2_SERVER_APP = 232250;
export const TF2_SERVER_DEPOT = 232250; // the depot with tf/, hl2/ and platform/ content

const EMSG = { Multi: 1, ServiceMethodResponse: 147, ServiceMethodCallFromClient: 151, ClientHeartBeat: 703, ClientLogOff: 706,
  ClientLogOnResponse: 751, ClientLoggedOff: 757, ClientGetDepotDecryptionKey: 5438, ClientGetDepotDecryptionKeyResponse: 5439,
  ClientLogon: 5514, ClientPICSProductInfoRequest: 8903, ClientPICSProductInfoResponse: 8904 };
const PROTO = 0x80000000;
const PROTOCOL_VERSION = 65580;
// anonymous user: universe Public (1), account type AnonUser (10)
const ANON_STEAMID = (1n << 56n) | (10n << 52n);
const NO_JOB = 0xffffffffffffffffn;

export class SteamSession {
  constructor(net) {
    this.net = net;
    this.ws = null;
    this.steamid = ANON_STEAMID;
    this.session = 0;
    this.jobs = new Map(); // jobid -> {resolve, reject, emsg}
    this.waits = [];       // [{emsg, resolve}] for replies without a job id
    this.nextJob = 1n;
    this.heartbeat = null;
    this.closed = false;
  }

  async connect() {
    const list = await this.net.cmList();
    let lastErr;
    for (const addr of list.slice(0, 4)) {
      try { await this._open(addr); break; } catch (err) { lastErr = err; }
    }
    if (!this.ws) throw lastErr || new Error('Steam 서버에 접속하지 못했습니다');
    const reply = this._wait(EMSG.ClientLogOnResponse, 15000);
    this._send(EMSG.ClientLogon, pbEncode([[1, 'varint', PROTOCOL_VERSION], [3, 'varint', 0], [6, 'string', 'english'], [7, 'varint', 16]]));
    const { header, body } = await reply;
    const m = pbDecode(body), eresult = pb.num(m, 1, 2);
    if (eresult !== 1) throw new Error('Steam 익명 로그인 실패 (결과 ' + eresult + ')');
    this.steamid = pb.big(header, 1, this.steamid);
    this.session = Number(BigInt.asIntN(32, pb.big(header, 2))); // int32 on the wire
    const beat = Math.max(9, pb.num(m, 3) || pb.num(m, 2) || 9);
    this.heartbeat = setInterval(() => this._send(EMSG.ClientHeartBeat, pbEncode([])), beat * 1000);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.heartbeat);
    try { if (this.ws && this.ws.readyState === 1) this._send(EMSG.ClientLogOff, pbEncode([])); } catch { /* closing anyway */ }
    try { this.ws && this.ws.close(); } catch { /* already closed */ }
    const err = new Error('Steam 연결이 끊어졌습니다');
    for (const j of this.jobs.values()) j.reject(err);
    for (const w of this.waits) w.reject(err);
    this.jobs.clear(); this.waits = [];
  }

  async _open(addr) {
    const url = this.net.cmUrl ? await this.net.cmUrl(addr) : `wss://${addr}/cmsocket/`;
    return new Promise((resolve, reject) => {
      const ws = new this.net.WebSocket(url);
      ws.binaryType = 'arraybuffer';
      const t = setTimeout(() => { try { ws.close(); } catch { /* */ } reject(new Error('Steam 서버 응답 없음')); }, 10000);
      ws.onopen = () => { clearTimeout(t); this.ws = ws; resolve(); };
      ws.onerror = () => { clearTimeout(t); reject(new Error('Steam 서버에 접속하지 못했습니다')); };
      ws.onclose = () => { if (this.ws === ws) this.close(); };
      ws.onmessage = (e) => this._receive(new Uint8Array(e.data)).catch(() => { /* a broken message: ignore it */ });
    });
  }

  _send(emsg, body, { job, jobName } = {}) {
    const header = pbEncode([[1, 'fixed64', this.steamid], [2, 'varint', this.session || undefined],
      [10, 'fixed64', job], [12, 'string', jobName]]);
    const out = new Uint8Array(8 + header.length + body.length), dv = new DataView(out.buffer);
    dv.setUint32(0, (emsg | PROTO) >>> 0, true); dv.setUint32(4, header.length, true);
    out.set(header, 8); out.set(body, 8 + header.length);
    this.ws.send(out);
  }

  async _receive(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const raw = dv.getUint32(0, true);
    if (!(raw & PROTO)) return; // only protobuf messages matter to us
    const emsg = raw & ~PROTO, hlen = dv.getUint32(4, true);
    const header = pbDecode(u8.subarray(8, 8 + hlen)), body = u8.subarray(8 + hlen);
    if (emsg === EMSG.Multi) {
      const m = pbDecode(body);
      let data = pb.bytes(m, 2) || new Uint8Array(0);
      if (pb.num(m, 1) > 0) data = await gunzip(data);
      const ddv = new DataView(data.buffer, data.byteOffset, data.byteLength);
      for (let p = 0; p + 4 <= data.length;) { const n = ddv.getUint32(p, true); await this._receive(data.slice(p + 4, p + 4 + n)); p += 4 + n; }
      return;
    }
    if (emsg === EMSG.ClientLoggedOff) { this.close(); return; }
    const target = pb.big(header, 11, NO_JOB);
    if (target !== NO_JOB && this.jobs.has(target)) {
      const j = this.jobs.get(target); this.jobs.delete(target);
      j.resolve({ emsg, header, body });
      return;
    }
    const i = this.waits.findIndex((w) => w.emsg === emsg);
    if (i >= 0) { const [w] = this.waits.splice(i, 1); w.resolve({ emsg, header, body }); }
  }

  _wait(emsg, ms) {
    return new Promise((resolve, reject) => {
      const w = { emsg, resolve, reject };
      this.waits.push(w);
      setTimeout(() => { const i = this.waits.indexOf(w); if (i >= 0) { this.waits.splice(i, 1); reject(new Error('Steam 응답 시간 초과')); } }, ms);
    });
  }

  _call(emsg, body, jobName, ms = 20000) {
    const job = this.nextJob++;
    return new Promise((resolve, reject) => {
      this.jobs.set(job, { resolve, reject });
      setTimeout(() => { if (this.jobs.delete(job)) reject(new Error('Steam 응답 시간 초과')); }, ms);
      this._send(emsg, body, { job, jobName });
    });
  }

  async service(method, body) {
    const r = await this._call(EMSG.ServiceMethodCallFromClient, body, method);
    const eresult = pb.num(r.header, 13, 2);
    if (eresult !== 1) throw new Error(`${method} 실패 (결과 ${eresult})`);
    return pbDecode(r.body);
  }

  /** The app's info (text KeyValues), e.g. depots and their public manifest ids. */
  async appInfo(appid) {
    const req = pbEncode([[2, 'bytes', pbEncode([[1, 'varint', appid]])], [7, 'bool', true]]);
    const r = await this._call(EMSG.ClientPICSProductInfoRequest, req);
    const m = pbDecode(r.body);
    const app = pb.msgs(m, 1).find((a) => pb.num(a, 1) === appid);
    if (!app) throw new Error('앱 정보를 받지 못했습니다');
    let buf = pb.bytes(app, 5);
    if (!buf) throw new Error('앱 정보가 비어 있습니다');
    const text = new TextDecoder().decode(buf).replace(/\0+$/, '');
    return parseKeyValues(text).children[0];
  }

  async depotKey(appid, depot) {
    const r = await this._call(EMSG.ClientGetDepotDecryptionKey, pbEncode([[1, 'varint', depot], [2, 'varint', appid]]));
    const m = pbDecode(r.body), eresult = pb.num(m, 1, 2);
    if (eresult !== 1) throw new Error('디포 키를 받지 못했습니다 (결과 ' + eresult + ')');
    return pb.bytes(m, 3).slice();
  }

  async manifestCode(appid, depot, gid) {
    const m = await this.service('ContentServerDirectory.GetManifestRequestCode#1',
      pbEncode([[1, 'varint', appid], [2, 'varint', depot], [3, 'varint', BigInt(gid)], [4, 'string', 'public']]));
    return String(pb.big(m, 1));
  }

  /** CDN hosts, best first: [{host, vhost}] (https only). */
  async contentServers() {
    const m = await this.service('ContentServerDirectory.GetServersForSteamPipe#1', pbEncode([[1, 'varint', 0], [2, 'varint', 20]]));
    return pb.msgs(m, 1)
      .filter((s) => /^(SteamCache|CDN)$/.test(pb.str(s, 1)) && pb.str(s, 12) !== 'none' && !pb.num(s, 10) && !pb.num(s, 7))
      .sort((a, b) => pb.num(a, 5) - pb.num(b, 5))
      .map((s) => ({ host: pb.str(s, 8), vhost: pb.str(s, 9) || pb.str(s, 8) }));
  }
}

/** Public manifest id of a depot from the app info. */
export function publicManifest(appinfo, depot) {
  const depots = appinfo.children.find((c) => c.name.toLowerCase() === 'depots');
  const d = depots && depots.children.find((c) => c.name === String(depot));
  const man = d && d.children.find((c) => c.name.toLowerCase() === 'manifests');
  const pub = man && (man.children.find((c) => c.name.toLowerCase() === 'public'));
  if (pub) return pub.kv.gid;
  return man && man.kv.public;
}

/** Download and parse a depot manifest. */
export async function fetchManifest(net, servers, depot, gid, code, key) {
  let lastErr;
  for (const s of servers.slice(0, 4)) {
    try {
      const zip = await net.http(`https://${s.host}/depot/${depot}/manifest/${gid}/5/${code}`);
      return parseManifest(await unzipFirst(zip), key);
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error('매니페스트를 받지 못했습니다');
}
