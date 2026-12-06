/**
 * Minimal MQTT 3.1.1 client for «Dueño a distancia» on the Worker.
 *
 * The Vercel version uses the «mqtt» package, which needs Node. Workers have no Node sockets, but
 * they can open a TCP/TLS connection (`connect()` from "cloudflare:sockets", free plan). This file
 * speaks just enough MQTT over that connection: connect, subscribe (to read the retained summary),
 * publish with QoS 1 (and «retain»), disconnect.
 */
export type ByteStream = {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  close(): Promise<void> | void;
};

const enc = new TextEncoder();
const dec = new TextDecoder();

function remainingLength(n: number): number[] {
  const out: number[] = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return out;
}

function str(s: string): number[] {
  const b = enc.encode(s);
  return [b.length >> 8, b.length & 0xff, ...b];
}

function packet(type: number, body: number[] | Uint8Array): Uint8Array {
  const arr = Array.from(body);
  return new Uint8Array([type, ...remainingLength(arr.length), ...arr]);
}

export type Incoming = { type: number; flags: number; body: Uint8Array };

export class MqttLite {
  private writer: WritableStreamDefaultWriter<Uint8Array>;
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private buf = new Uint8Array(0);
  private nextId = 1;
  onPublish: (topic: string, payload: Uint8Array) => void = () => {};

  constructor(private io: ByteStream) {
    this.writer = io.writable.getWriter();
    this.reader = io.readable.getReader();
  }

  private send(p: Uint8Array) {
    return this.writer.write(p);
  }

  /** Next whole packet from the broker (null if the connection closed). */
  private async read(): Promise<Incoming | null> {
    for (;;) {
      if (this.buf.length >= 2) {
        let mult = 1;
        let len = 0;
        let i = 1;
        let complete = false;
        for (; i < this.buf.length && i <= 4; i++) {
          len += (this.buf[i] & 0x7f) * mult;
          mult *= 128;
          if ((this.buf[i] & 0x80) === 0) {
            complete = true;
            i++;
            break;
          }
        }
        if (complete && this.buf.length >= i + len) {
          const p = { type: this.buf[0] & 0xf0, flags: this.buf[0] & 0x0f, body: this.buf.slice(i, i + len) };
          this.buf = this.buf.slice(i + len);
          return p;
        }
      }
      const { value, done } = await this.reader.read();
      if (done || !value) return null;
      const merged = new Uint8Array(this.buf.length + value.length);
      merged.set(this.buf);
      merged.set(value, this.buf.length);
      this.buf = merged;
    }
  }

  /** Reads packets until `want` returns a value; PUBLISH packets go to onPublish (and are acked). */
  private async until<T>(want: (p: Incoming) => T | undefined): Promise<T> {
    for (;;) {
      const p = await this.read();
      if (!p) throw new Error("conexión cerrada");
      if (p.type === 0x30) {
        const tlen = (p.body[0] << 8) | p.body[1];
        const topic = dec.decode(p.body.slice(2, 2 + tlen));
        const qos = (p.flags >> 1) & 3;
        let off = 2 + tlen;
        if (qos > 0) {
          await this.send(new Uint8Array([0x40, 2, p.body[off], p.body[off + 1]])); // PUBACK
          off += 2;
        }
        this.onPublish(topic, p.body.slice(off));
      }
      const v = want(p);
      if (v !== undefined) return v;
    }
  }

  async connect(clientId: string, keepAlive = 30): Promise<void> {
    const body = [...str("MQTT"), 4, 0x02, keepAlive >> 8, keepAlive & 0xff, ...str(clientId)];
    await this.send(packet(0x10, body));
    await this.until((p) => {
      if (p.type !== 0x20) return undefined;
      if (p.body[1] !== 0) throw new Error(`el broker rechazó la conexión (${p.body[1]})`);
      return true;
    });
  }

  private id(): number {
    const id = this.nextId;
    this.nextId = (this.nextId % 65535) + 1;
    return id;
  }

  async subscribe(topic: string, qos = 1): Promise<void> {
    const id = this.id();
    await this.send(packet(0x82, [id >> 8, id & 0xff, ...str(topic), qos]));
    await this.until((p) => {
      if (p.type !== 0x90 || ((p.body[0] << 8) | p.body[1]) !== id) return undefined;
      if (p.body[2] === 0x80) throw new Error("suscripción rechazada");
      return true;
    });
  }

  /** Waits for PUBLISH packets (delivered to onPublish) for up to `ms`, or until stop() resolves. */
  async listen(ms: number, stop: Promise<unknown>): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((r) => (timer = setTimeout(r, ms)));
    const loop = this.until(() => undefined).catch(() => undefined);
    await Promise.race([timeout, stop, loop]);
    clearTimeout(timer);
  }

  async publish(topic: string, payload: string, retain: boolean): Promise<void> {
    const id = this.id();
    const body = [...str(topic), id >> 8, id & 0xff, ...enc.encode(payload)];
    await this.send(packet(0x32 | (retain ? 1 : 0), body)); // QoS 1
    await this.until((p) => (p.type === 0x40 && ((p.body[0] << 8) | p.body[1]) === id ? true : undefined));
  }

  async end(): Promise<void> {
    try {
      await this.send(new Uint8Array([0xe0, 0]));
    } catch {
      /* ignore */
    }
    try {
      this.reader.releaseLock();
      this.writer.releaseLock();
    } catch {
      /* ignore */
    }
    try {
      await this.io.close();
    } catch {
      /* ignore */
    }
  }
}
